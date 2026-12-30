import crypto from 'crypto';
import type { Server as SocketIOServer, Socket } from 'socket.io';
import { prisma } from '@/lib/prisma';
import {
  BuildingId,
  BuildingRuntimeState,
  BunkerDossier,
  ChatMessage,
  DawnReport,
  DeltaPacket,
  DossierFieldKey,
  EntityRuntimeState,
  Faction,
  LootNodeState,
  NightAnomalyId,
  Phase,
  PlayerStatus,
  PositionDelta,
  PublicPlayerSnapshot,
  RoomSettings,
  RoomStateSnapshot,
  SelfPlayerPrivate,
  TrapState,
} from './types';
import { getProfession, PROFESSIONS } from './professions';
import { getItem, LOOTABLE_ITEMS } from './items';
import { generateBunkerDossier } from './bunkerCards';
import {
  BUILDING_LIST,
  BUILDINGS,
  ENTITY_SPAWN_RING,
  FARWAY_TREE,
  findGridPath,
  GENERATOR_POS,
  getBuildingAt,
  getDistributedSpawnPoint,
  getScaledBedCapacity,
  getSafeTeleportDestination,
  isBuildingActiveForPreset,
  JAIL_CELL_POINT,
  LOOT_SPAWN_POINTS,
  pushOutOfClosedDoor,
  RADIO_TOWER_POS,
  resolveWorldMovement,
  WORLD_WIDTH,
} from './mapTown';
import {
  BotBrain,
  chooseDayTarget,
  chooseNightShelter,
  createBotBrain,
  pickBotLine,
  pickBotName,
} from './bots';

const ANOMALIES: Array<{ id: NightAnomalyId; name: string; desc: string }> = [
  { id: 'BLOOD_MOON', name: 'Кровавая луна', desc: 'Сущности двигаются быстрее и чаще стучат в окна.' },
  { id: 'WHISPERING_FOG', name: 'Шепчущий туман', desc: 'Рации передают помехи и обрывки шёпота.' },
  { id: 'GENERATOR_GLITCH', name: 'Сбой генератора', desc: 'Свет в убежищах периодически гаснет и мерцает.' },
  { id: 'FARWAY_OPEN', name: 'Далёкое дерево открыто', desc: 'В лесу можно рискнуть телепортироваться через дупло.' },
  { id: 'DOUBLE_KNOCK', name: 'Двойной стук', desc: 'Сущности имитируют голоса и цитаты живых игроков.' },
];

const RECONNECT_GRACE_MS = 45_000;
const TICK_INTERVAL_MS = 60; // ~16.6 Hz
const SNAPSHOT_INTERVAL_MS = 400; // Full/metadata sync 2.5 Hz
const DAY_CHAT_MEMORY_LIMIT = 40;

function sanitizeText(raw: string, maxLen = 180): string {
  return raw
    .replace(/[<>]/g, '')
    .replace(/[\u0000-\u001F\u007F]/g, '')
    .trim()
    .slice(0, maxLen);
}

function makeRoomCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let out = '';
  for (let i = 0; i < 6; i++) out += chars[Math.floor(Math.random() * chars.length)];
  return out;
}

function shuffle<T>(arr: T[]): T[] {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

interface InternalPlayer {
  idx: number;
  id: string;
  sessionToken: string;
  socketId: string | null;
  name: string;
  isBot: boolean;
  isHost: boolean;
  connected: boolean;
  disconnectedAt: number | null;
  aiTakeover: boolean;
  x: number;
  y: number;
  dir: number;
  moving: boolean;
  sprinting: boolean;
  inputDx: number;
  inputDy: number;
  status: PlayerStatus;
  faction: Faction;
  trueProfessionId: string;
  displayProfessionId: string;
  dossier: BunkerDossier;
  hp: number;
  maxHp: number;
  stamina: number;
  maxStamina: number;
  inventory: string[];
  maxInventory: number;
  currentBuilding: BuildingId | null;
  lastRoomTag: string;
  abilityCooldownUntil: number;
  abilityUsedToday: boolean;
  abilityUsedMatch: boolean;
  sabotagedLastNight: boolean;
  whispered: boolean;
  radioChannel: number;
  flashlightOn: boolean;
  tornMapCount: number;
  paranoidEscaped: boolean;
  witnessClue?: { names: [string, string]; ids: [string, string] };
  speechBubble?: { text: string; expiresAt: number; kind?: 'normal' | 'radio' | 'entity' };
  nominationTargetId: string | null;
  voteTargetId: string | null;
  chatTimestamps: number[];
  lastActionAt: number;
  lastMovedAt: number;
  botBrain?: BotBrain;
}

interface InternalRoom {
  code: string;
  dbRoomId?: string;
  settings: RoomSettings;
  phase: Phase;
  phaseEndsAt: number;
  day: number;
  hostId: string;
  generatorProgress: number;
  radioProgress: number;
  cablesCut: boolean;
  foodStock: number;
  sirenActive: boolean;
  nightAnomaly: { id: NightAnomalyId; name: string; desc: string } | null;
  farwayTreeOpen: boolean;
  buildings: Record<BuildingId, BuildingRuntimeState>;
  lootNodes: LootNodeState[];
  traps: TrapState[];
  entities: EntityRuntimeState[];
  players: InternalPlayer[];
  spectators: Map<string, { socketId: string; name: string; sessionToken: string }>;
  nominees: string[];
  councilLog: string[];
  dawnReport: DawnReport | null;
  winner: RoomStateSnapshot['winner'];
  dayChatMemory: Array<{ name: string; text: string }>;
  footprints: Array<{ x: number; y: number; ts: number }>;
  lastSnapshotAt: number;
  lastTickAt: number;
  dirtySnapshot: boolean;
  tickHandle: NodeJS.Timeout | null;
  flareRepelUntil: number;
  dawnSavedIds: Set<string>;
}

const rooms = new Map<string, InternalRoom>();
const socketToRoom = new Map<string, { roomCode: string; playerId: string; isSpectator: boolean }>();

function defaultSettings(preset: RoomSettings['preset'] = 'full'): RoomSettings {
  const maxPlayers = preset === 'small' ? 6 : preset === 'medium' ? 14 : 24;
  return {
    preset,
    maxPlayers,
    fastMode: false,
    neutralsOn: preset === 'full',
    exileCount: 1,
  };
}

function createInitialBuildings(preset: RoomSettings['preset'], playerCount: number): Record<BuildingId, BuildingRuntimeState> {
  const map = {} as Record<BuildingId, BuildingRuntimeState>;
  for (const b of BUILDING_LIST) {
    const active = isBuildingActiveForPreset(b.id, preset);
    map[b.id] = {
      id: b.id,
      name: b.name,
      active,
      talismanActive: active,
      talismanReinforced: false,
      talismanProgress: 0,
      barricades: active ? 2 : 0,
      maxBarricades: 4,
      doorLocked: false,
      doorOpen: true,
      bedCapacity: getScaledBedCapacity(b.id, playerCount),
      occupantsCount: 0,
      breached: false,
      knocking: false,
      lightsOn: true,
    };
  }
  return map;
}

function spawnLootNodes(preset: RoomSettings['preset']): LootNodeState[] {
  const pool = shuffle(LOOTABLE_ITEMS);
  const nodes: LootNodeState[] = [];
  let idx = 0;
  for (const sp of LOOT_SPAWN_POINTS) {
    if (sp.buildingId && !isBuildingActiveForPreset(sp.buildingId, preset)) continue;
    const itemId = sp.preferredItem ?? pool[idx % pool.length];
    nodes.push({
      id: `loot_${idx}_${Date.now()}`,
      x: sp.x,
      y: sp.y,
      itemId,
      buildingId: sp.buildingId,
      picked: false,
    });
    idx++;
  }
  return nodes;
}

function createInternalPlayer(params: {
  idx: number;
  name: string;
  sessionToken: string;
  socketId: string | null;
  isBot: boolean;
  isHost: boolean;
  professionId: string;
  activeBuildings: BuildingId[];
}): InternalPlayer {
  const prof = getProfession(params.professionId);
  const dossier = generateBunkerDossier(prof, params.idx + 1);
  const sp = getDistributedSpawnPoint(params.idx, params.activeBuildings);
  const spawnX = sp.x;
  const spawnY = sp.y;
  const maxInv = prof.id === 'driver' ? 5 : 3;
  const startInv: string[] = [dossier.hobbyItemId];
  if (prof.id === 'sheriff' && !startInv.includes('handcuffs')) startInv.push('handcuffs');
  if (prof.id === 'programmer' && !startInv.includes('walkie_talkie')) startInv.push('walkie_talkie');
  if (!startInv.includes('flashlight') && startInv.length < maxInv) startInv.push('flashlight');

  return {
    idx: params.idx,
    id: crypto.randomUUID(),
    sessionToken: params.sessionToken,
    socketId: params.socketId,
    name: params.name,
    isBot: params.isBot,
    isHost: params.isHost,
    connected: !params.isBot,
    disconnectedAt: null,
    aiTakeover: false,
    x: Math.round(spawnX),
    y: Math.round(spawnY),
    dir: 0,
    moving: false,
    sprinting: false,
    inputDx: 0,
    inputDy: 0,
    status: 'ALIVE',
    faction: 'SURVIVOR',
    trueProfessionId: prof.id,
    displayProfessionId: prof.id,
    dossier,
    hp: 100,
    maxHp: 100,
    stamina: dossier.phobiaId === 'asthma' ? 75 : 100,
    maxStamina: dossier.phobiaId === 'asthma' ? 75 : 100,
    inventory: startInv.slice(0, maxInv),
    maxInventory: maxInv,
    currentBuilding: sp.buildingId,
    lastRoomTag: sp.buildingId ? BUILDINGS[sp.buildingId].name : 'Центральная площадь',
    abilityCooldownUntil: 0,
    abilityUsedToday: false,
    abilityUsedMatch: false,
    sabotagedLastNight: false,
    whispered: false,
    radioChannel: 1,
    flashlightOn: true,
    tornMapCount: 0,
    paranoidEscaped: false,
    nominationTargetId: null,
    voteTargetId: null,
    chatTimestamps: [],
    lastActionAt: 0,
    lastMovedAt: Date.now(),
    botBrain: params.isBot ? createBotBrain(params.idx, params.activeBuildings) : undefined,
  };
}

function getActiveBuildingIds(room: InternalRoom): BuildingId[] {
  return BUILDING_LIST.filter((b) => room.buildings[b.id].active).map((b) => b.id);
}

function getFoodNeeded(room: InternalRoom): number {
  const alive = room.players.filter((p) => p.status !== 'DEAD' && p.status !== 'EXILED').length;
  return Math.max(1, alive - Math.ceil(alive * 0.25));
}

function getTotalBeds(room: InternalRoom): number {
  return Object.values(room.buildings)
    .filter((b) => b.active)
    .reduce((acc, b) => acc + b.bedCapacity, 0);
}

function buildPublicPlayer(p: InternalPlayer): PublicPlayerSnapshot {
  const prof = getProfession(p.displayProfessionId);
  const revealed = p.dossier.revealedFields;
  const revealedDossier: PublicPlayerSnapshot['revealedDossier'] = {};
  let count = 0;

  if (revealed.profession) {
    revealedDossier.profession = prof.name;
    count++;
  }
  if (revealed.skill) {
    revealedDossier.skill = p.dossier.skill;
    count++;
  }
  if (revealed.phobia) {
    revealedDossier.phobia = p.dossier.phobia;
    count++;
  }
  if (revealed.secret) {
    revealedDossier.secret = p.dossier.secret;
    count++;
  }
  if (revealed.hobbyLuggage) {
    revealedDossier.hobbyLuggage = p.dossier.hobbyLuggage;
    revealedDossier.hobbyItemId = p.dossier.hobbyItemId;
    count++;
  }
  if (revealed.ageHealth) {
    revealedDossier.ageHealth = `${p.dossier.age} лет • ${p.dossier.healthText}`;
    count++;
  }
  if (revealed.dayHistory) {
    revealedDossier.dayHistory = p.dossier.dayHistory.slice(-5);
    count++;
  }

  return {
    idx: p.idx,
    id: p.id,
    name: p.name,
    isBot: p.isBot,
    isHost: p.isHost,
    connected: p.connected,
    x: p.x,
    y: p.y,
    dir: p.dir,
    moving: p.moving,
    status: p.status,
    currentBuilding: p.currentBuilding,
    spritePack: prof.spritePack,
    spriteRow: prof.spriteRow,
    badgeColor: prof.color,
    revealedProfession: revealed.profession ? prof.name : undefined,
    revealedDossier,
    revealedCount: count,
    hasWalkie: p.inventory.includes('walkie_talkie'),
    radioChannel: p.radioChannel,
    flashlightOn: p.flashlightOn,
    isNominated: false,
    nominationVotes: 0,
    voteCount: 0,
    hasVoted: Boolean(p.voteTargetId || p.nominationTargetId),
    usedAbilityThisCycle: p.abilityUsedToday,
    speechBubble: p.speechBubble && p.speechBubble.expiresAt > Date.now() ? p.speechBubble : undefined,
    lastRoomTag: p.lastRoomTag,
  };
}

function buildSelfPrivate(room: InternalRoom, p: InternalPlayer): SelfPlayerPrivate {
  const isInfected = p.faction === 'INFECTED';
  const infectedPeers = isInfected
    ? room.players
        .filter((other) => other.id !== p.id && other.faction === 'INFECTED')
        .map((other) => ({ id: other.id, name: other.name }))
    : [];

  return {
    id: p.id,
    idx: p.idx,
    faction: p.faction,
    trueProfessionId: p.trueProfessionId,
    displayProfessionId: p.displayProfessionId,
    dossier: {
      ...p.dossier,
      profession: getProfession(p.displayProfessionId).name,
    },
    hp: p.hp,
    maxHp: p.maxHp,
    stamina: Math.round(p.stamina),
    maxStamina: p.maxStamina,
    inventory: [...p.inventory],
    maxInventory: p.maxInventory,
    abilityCooldownUntil: p.abilityCooldownUntil,
    abilityUsedToday: p.abilityUsedToday,
    abilityUsedMatch: p.abilityUsedMatch,
    infectedPeers,
    witnessClue: p.witnessClue,
    tornMapCount: p.tornMapCount,
    paranoidEscaped: p.paranoidEscaped,
    whispered: p.whispered,
    radioChannel: p.radioChannel,
    flashlightOn: p.flashlightOn,
    isSpectator: false,
    footprintTargets:
      p.trueProfessionId === 'detective' ? room.footprints.slice(-30) : undefined,
    brokenCables:
      p.trueProfessionId === 'electrician' && room.cablesCut
        ? [GENERATOR_POS, RADIO_TOWER_POS]
        : undefined,
  };
}

function buildSnapshotFor(room: InternalRoom, viewer: InternalPlayer | null): RoomStateSnapshot {
  // Compute nomination and vote tallies
  const nomCounts = new Map<string, number>();
  const voteCounts = new Map<string, number>();
  for (const pl of room.players) {
    if (pl.nominationTargetId) {
      nomCounts.set(pl.nominationTargetId, (nomCounts.get(pl.nominationTargetId) ?? 0) + 1);
    }
    if (pl.voteTargetId && pl.voteTargetId !== 'SKIP') {
      voteCounts.set(pl.voteTargetId, (voteCounts.get(pl.voteTargetId) ?? 0) + 1);
    }
  }

  const players = room.players.map((p) => {
    const pub = buildPublicPlayer(p);
    pub.isNominated = room.nominees.includes(p.id);
    pub.nominationVotes = nomCounts.get(p.id) ?? 0;
    pub.voteCount = voteCounts.get(p.id) ?? 0;
    // In lobby, only host badge and names; during game show revealed profession only
    if (room.phase === 'LOBBY') {
      pub.revealedProfession = undefined;
    }
    return pub;
  });

  // Update building occupants count dynamically for all 10 buildings
  const counts = Object.fromEntries(BUILDING_LIST.map((b) => [b.id, 0])) as Record<BuildingId, number>;
  for (const p of room.players) {
    if (p.currentBuilding && p.status !== 'DEAD' && p.status !== 'EXILED') {
      counts[p.currentBuilding]++;
    }
  }
  const buildings = Object.values(room.buildings).map((b) => ({
    ...b,
    occupantsCount: counts[b.id] ?? 0,
  }));

  return {
    code: room.code,
    settings: { ...room.settings },
    phase: room.phase,
    phaseEndsAt: room.phaseEndsAt,
    day: room.day,
    hostId: room.hostId,
    generatorProgress: Math.round(room.generatorProgress),
    radioProgress: Math.round(room.radioProgress),
    cablesCut: room.cablesCut,
    foodStock: room.foodStock,
    foodNeeded: getFoodNeeded(room),
    totalBeds: getTotalBeds(room),
    sirenActive: room.sirenActive,
    nightAnomaly: room.nightAnomaly,
    farwayTreeOpen: room.farwayTreeOpen,
    buildings,
    lootNodes: room.lootNodes.filter((n) => !n.picked),
    traps: room.traps.filter((t) => !t.triggered),
    entities: room.entities.map((e) => ({
      ...e,
      speechBubble: e.speechBubble && e.speechBubble.expiresAt > Date.now() ? e.speechBubble : undefined,
    })),
    players,
    nominees: [...room.nominees],
    councilLog: room.councilLog.slice(-16),
    dawnReport: room.dawnReport,
    winner: room.winner,
    self: viewer ? buildSelfPrivate(room, viewer) : null,
    spectatorCount: room.spectators.size,
  };
}

function broadcastSnapshot(io: SocketIOServer, room: InternalRoom) {
  room.lastSnapshotAt = Date.now();
  room.dirtySnapshot = false;
  for (const p of room.players) {
    if (p.socketId && p.connected) {
      io.to(p.socketId).emit('room:state', buildSnapshotFor(room, p));
    }
  }
  for (const spec of room.spectators.values()) {
    io.to(spec.socketId).emit('room:state', buildSnapshotFor(room, null));
  }
}

function broadcastDelta(io: SocketIOServer, room: InternalRoom) {
  const pDeltas: PositionDelta[] = [];
  for (const p of room.players) {
    let flags = 0;
    if (p.moving) flags |= 1;
    if (p.flashlightOn) flags |= 2;
    if (p.whispered) flags |= 4;
    if (p.status === 'DEAD' || p.status === 'EXILED') flags |= 8;
    if (p.status === 'JAILED') flags |= 16;
    pDeltas.push([p.idx, p.x, p.y, p.dir, flags]);
  }
  const packet: DeltaPacket = {
    t: Date.now(),
    p: pDeltas,
  };
  if (room.entities.length > 0) {
    packet.e = room.entities.map((e, i) => [
      i,
      Math.round(e.x),
      Math.round(e.y),
      (e.shadowForm ? 1 : 0) | (e.glitchOverlay ? 2 : 0) | (e.knocking ? 4 : 0),
    ]);
  }
  io.to(room.code).emit('room:delta', packet);
}

function emitChatToAuthorized(io: SocketIOServer, room: InternalRoom, msg: ChatMessage, sender?: InternalPlayer) {
  if (msg.channel === 'system') {
    io.to(room.code).emit('chat:message', msg);
    return;
  }

  if (msg.channel === 'infected') {
    for (const p of room.players) {
      if (p.socketId && p.connected && p.faction === 'INFECTED') {
        io.to(p.socketId).emit('chat:message', msg);
      }
    }
    return;
  }

  if (msg.channel === 'dead') {
    for (const p of room.players) {
      if (p.socketId && p.connected && (p.status === 'DEAD' || p.status === 'EXILED')) {
        io.to(p.socketId).emit('chat:message', msg);
      }
    }
    for (const spec of room.spectators.values()) {
      io.to(spec.socketId).emit('chat:message', msg);
    }
    return;
  }

  if (msg.channel === 'radio1' || msg.channel === 'radio2' || msg.channel === 'radio3') {
    const ch = msg.channel === 'radio1' ? 1 : msg.channel === 'radio2' ? 2 : 3;
    const isFog = room.nightAnomaly?.id === 'WHISPERING_FOG' && room.phase === 'NIGHT';
    for (const p of room.players) {
      if (!p.socketId || !p.connected) continue;
      if (p.inventory.includes('walkie_talkie') && p.radioChannel === ch) {
        const out = isFog && Math.random() < 0.45
          ? { ...msg, text: `…пшш… ${msg.text.slice(0, 12)}… шшш…`, distorted: true }
          : msg;
        io.to(p.socketId).emit('chat:message', out);
      }
    }
    for (const spec of room.spectators.values()) {
      io.to(spec.socketId).emit('chat:message', msg);
    }
    return;
  }

  // Proximity chat (radius 520px world space, or whole Council during Council phases)
  const isCouncil =
    room.phase === 'COUNCIL_NOMINATE' ||
    room.phase === 'COUNCIL_DEFEND' ||
    room.phase === 'COUNCIL_VOTE' ||
    room.phase === 'LOBBY' ||
    room.phase === 'DAWN';

  for (const p of room.players) {
    if (!p.socketId || !p.connected) continue;
    if (isCouncil || !sender) {
      io.to(p.socketId).emit('chat:message', msg);
      continue;
    }
    const dist = Math.hypot(p.x - sender.x, p.y - sender.y);
    if (dist <= 520 || p.id === sender.id) {
      io.to(p.socketId).emit('chat:message', msg);
    }
  }
  for (const spec of room.spectators.values()) {
    io.to(spec.socketId).emit('chat:message', msg);
  }
}

function addSystemMessage(io: SocketIOServer, room: InternalRoom, text: string) {
  emitChatToAuthorized(io, room, {
    id: crypto.randomUUID(),
    channel: 'system',
    senderId: 'system',
    senderName: 'ГОРОДОК',
    text,
    ts: Date.now(),
  });
}

function cleanupOldDbRoomsAsync() {
  if (!prisma) return;
  const cutoff = new Date(Date.now() - 24 * 60 * 60 * 1000);
  prisma.room
    .deleteMany({
      where: {
        OR: [{ finishedAt: { lt: cutoff } }, { updatedAt: { lt: cutoff } }],
      },
    })
    .catch(() => undefined);
}

function saveMatchHistoryAsync(room: InternalRoom) {
  if (!prisma || !room.winner) return;
  prisma.matchHistory
    .create({
      data: {
        roomCode: room.code,
        preset: room.settings.preset,
        playerCount: room.players.length,
        botCount: room.players.filter((p) => p.isBot).length,
        winner: room.winner.faction,
        daysPlayed: room.day,
        genProgress: Math.round(room.generatorProgress),
        radioProg: Math.round(room.radioProgress),
        summary: room.winner.reason,
      },
    })
    .catch(() => undefined);
}

function getAlivePlayers(room: InternalRoom): InternalPlayer[] {
  return room.players.filter((p) => p.status !== 'DEAD' && p.status !== 'EXILED');
}

function assignRolesAndProfessions(room: InternalRoom) {
  const n = room.players.length;
  const shuffledProfs = shuffle(PROFESSIONS);
  const shuffledPlayers = shuffle(room.players);

  // Assign unique professions without duplicates
  shuffledPlayers.forEach((p, i) => {
    const prof = shuffledProfs[i % shuffledProfs.length];
    p.trueProfessionId = prof.id;
    p.displayProfessionId = prof.id;
    p.dossier = generateBunkerDossier(prof, p.idx + 1);
    p.maxInventory = prof.id === 'driver' ? 5 : 3;
    p.inventory = [p.dossier.hobbyItemId];
    if (prof.id === 'sheriff' && !p.inventory.includes('handcuffs')) p.inventory.push('handcuffs');
    if (prof.id === 'programmer' && !p.inventory.includes('walkie_talkie')) p.inventory.push('walkie_talkie');
    if (p.inventory.length < p.maxInventory && !p.inventory.includes('flashlight')) p.inventory.push('flashlight');
    p.faction = 'SURVIVOR';
  });

  // Dynamic infected count
  const infectedCount = n <= 6 ? 1 : n <= 10 ? 2 : n <= 16 ? 3 : n <= 22 ? 4 : n <= 26 ? 5 : 6;
  const roleOrder = shuffle(room.players);
  const infectedIds: string[] = [];

  for (let i = 0; i < Math.min(infectedCount, Math.max(1, n - 2)); i++) {
    const imp = roleOrder[i];
    imp.faction = 'INFECTED';
    // Fake display profession from unused professions or random survivor one
    const fakeProf = shuffledProfs[(i + n) % shuffledProfs.length];
    imp.displayProfessionId = fakeProf.id;
    imp.dossier.profession = fakeProf.name;
    imp.dossier.professionId = fakeProf.id;
    if (!imp.inventory.includes('wire_cutters') && imp.inventory.length < imp.maxInventory) {
      imp.inventory.push('wire_cutters');
    }
    infectedIds.push(imp.id);
  }

  // Optional neutral roles for 12+ players
  if (room.settings.neutralsOn && n >= 12) {
    const paranoid = roleOrder[infectedCount];
    if (paranoid) {
      paranoid.faction = 'PARANOID';
    }
    const witness = roleOrder[infectedCount + 1];
    if (witness && infectedIds.length > 0) {
      witness.faction = 'WITNESS';
      const trueImp = room.players.find((x) => x.id === infectedIds[0]);
      const innocent = roleOrder[infectedCount + 2];
      if (trueImp && innocent) {
        const pair = Math.random() < 0.5 ? [trueImp, innocent] : [innocent, trueImp];
        witness.witnessClue = {
          names: [pair[0].name, pair[1].name],
          ids: [pair[0].id, pair[1].id],
        };
      }
    }
  }
}

function phaseDurationMs(room: InternalRoom, phase: Phase): number {
  const f = room.settings.fastMode;
  switch (phase) {
    case 'DAY':
      return f ? 22_000 : 100_000;
    case 'COUNCIL_NOMINATE':
      return f ? 16_000 : 35_000;
    case 'COUNCIL_DEFEND':
      return f ? 14_000 : 20_000;
    case 'COUNCIL_VOTE':
      return f ? 16_000 : 25_000;
    case 'NIGHT':
      return f ? 20_000 : 60_000;
    case 'DAWN':
      return f ? 7_000 : 10_000;
    default:
      return 0;
  }
}

function checkWinConditions(io: SocketIOServer, room: InternalRoom): boolean {
  if (room.phase === 'LOBBY' || room.phase === 'ENDED') return false;

  // Paranoid solo escape
  const escapedParanoid = room.players.find((p) => p.faction === 'PARANOID' && p.paranoidEscaped);
  if (escapedParanoid) {
    room.winner = {
      faction: 'PARANOID',
      title: 'ПОБЕДА ПАРАНОИКА-ОДИНОЧКИ',
      reason: `${escapedParanoid.name} собрал 3 фрагмента карты и сбежал через Далёкое дерево!`,
    };
    enterPhase(io, room, 'ENDED');
    return true;
  }

  // Survivors repair victory
  if (room.generatorProgress >= 100 && room.radioProgress >= 100) {
    room.winner = {
      faction: 'SURVIVOR',
      title: 'ПОБЕДА ВЫЖИВШИХ!',
      reason: 'Генератор и Радиовышка SOS работают на 100% — спасатели услышали сигнал!',
    };
    enterPhase(io, room, 'ENDED');
    return true;
  }

  const alive = getAlivePlayers(room);
  const aliveInfected = alive.filter((p) => p.faction === 'INFECTED');
  const aliveOthers = alive.filter((p) => p.faction !== 'INFECTED');

  if (aliveInfected.length === 0) {
    room.winner = {
      faction: 'SURVIVOR',
      title: 'ПОБЕДА ВЫЖИВШИХ!',
      reason: 'Все Заражённые в городке выявлены и нейтрализованы.',
    };
    enterPhase(io, room, 'ENDED');
    return true;
  }

  if (aliveOthers.length <= aliveInfected.length || room.day > 6) {
    room.winner = {
      faction: 'INFECTED',
      title: 'ПОБЕДА ЗАРАЖЁННЫХ И СУЩНОСТЕЙ',
      reason:
        room.day > 6
          ? 'Городок не успел подать сигнал SOS за 6 дней.'
          : 'Заражённые получили численное превосходство над Выжившими.',
    };
    enterPhase(io, room, 'ENDED');
    return true;
  }

  return false;
}

function spawnNightEntities(room: InternalRoom) {
  room.entities = [];
  const count = room.settings.preset === 'small' ? 3 : room.settings.preset === 'medium' ? 5 : 6;
  const active = getActiveBuildingIds(room);
  for (let i = 0; i < count; i++) {
    const sp = ENTITY_SPAWN_RING[i % ENTITY_SPAWN_RING.length];
    const targetB = active[i % active.length];
    room.entities.push({
      id: `ent_${i}`,
      x: sp.x,
      y: sp.y,
      dir: 0,
      spriteCol: i % 6,
      shadowForm: false,
      glitchOverlay: false,
      targetBuilding: targetB,
      knocking: false,
    });
  }
}

function resolveNightAndCreateDawn(io: SocketIOServer, room: InternalRoom) {
  const diedNames: string[] = [];
  const savedNames: string[] = [];
  const talismanBrokenBuildings: string[] = [];
  let brokenWindows = 0;
  const notes: string[] = [];

  const activeIds = getActiveBuildingIds(room);

  // Check if buildings were breached (talisman broken or door left open)
  for (const bid of activeIds) {
    const b = room.buildings[bid];
    if (!b.talismanActive) {
      talismanBrokenBuildings.push(b.name);
      b.breached = true;
      brokenWindows++;
      const inside = getAlivePlayers(room).filter((p) => p.currentBuilding === bid);
      if (inside.length > 0 && Date.now() > room.flareRepelUntil) {
        const victim = inside[Math.floor(Math.random() * inside.length)];
        if (room.dawnSavedIds.has(victim.id)) {
          savedNames.push(victim.name);
          notes.push(`Хирург спас ${victim.name} после прорыва в «${b.name}».`);
        } else {
          victim.status = 'DEAD';
          victim.dossier.healthText = 'Мёртв';
          victim.hp = 0;
          diedNames.push(victim.name);
          notes.push(`Сущности прорвались в «${b.name}» и убили ${victim.name}.`);
        }
      }
    } else if (b.knocking && Math.random() < 0.35) {
      b.barricades = Math.max(0, b.barricades - 1);
      brokenWindows++;
    }
  }

  // Players caught outside at night without flare protection
  if (Date.now() > room.flareRepelUntil) {
    const outside = getAlivePlayers(room).filter((p) => p.currentBuilding === null && !p.isBot);
    for (const p of outside.slice(0, 1)) {
      p.hp = Math.max(20, p.hp - 35);
      p.status = 'INJURED';
      p.dossier.healthText = 'Ранен';
      notes.push(`${p.name} едва выжил на улице ночью (Ранен).`);
    }
  }

  // Food check
  const foodNeeded = getFoodNeeded(room);
  const foodShortage = room.foodStock < foodNeeded;
  room.foodStock = Math.max(0, room.foodStock - foodNeeded);
  if (foodShortage) {
    notes.push('Нехватка еды! Часть жителей получила Истощение.');
    for (const p of getAlivePlayers(room).slice(0, 2)) {
      if (p.status === 'ALIVE') {
        p.status = 'EXHAUSTED';
        p.dossier.healthText = 'Истощён';
      }
    }
  }

  // Reset daily flags & add botanist daily food
  for (const p of room.players) {
    p.abilityUsedToday = false;
    p.whispered = false;
    if (p.status !== 'DEAD' && p.status !== 'EXILED' && p.trueProfessionId === 'botanist') {
      room.foodStock += 1;
    }
  }

  room.dawnReport = {
    day: room.day,
    diedNames,
    savedNames,
    exiledNames: [],
    brokenWindows,
    talismanBrokenBuildings,
    foodShortage,
    genProgress: Math.round(room.generatorProgress),
    radioProgress: Math.round(room.radioProgress),
    anomalyName: room.nightAnomaly?.name,
    notes: notes.length > 0 ? notes : ['Ночь прошла напряжённо, но все убежища выстояли.'],
  };

  room.dawnSavedIds.clear();
  room.entities = [];
  for (const bid of activeIds) {
    room.buildings[bid].knocking = false;
    room.buildings[bid].lightsOn = true;
    room.buildings[bid].breached = false;
  }
}

function finalizeCouncilVote(io: SocketIOServer, room: InternalRoom) {
  const counts = new Map<string, number>();
  let skipVotes = 0;

  for (const p of getAlivePlayers(room)) {
    if (p.status === 'JAILED') continue;
    if (!p.voteTargetId || p.voteTargetId === 'SKIP') {
      skipVotes++;
    } else {
      counts.set(p.voteTargetId, (counts.get(p.voteTargetId) ?? 0) + 1);
    }
  }

  let topId: string | null = null;
  let topVotes = 0;
  let tie = false;

  for (const [targetId, cnt] of counts.entries()) {
    if (cnt > topVotes) {
      topVotes = cnt;
      topId = targetId;
      tie = false;
    } else if (cnt === topVotes && cnt > 0) {
      tie = true;
    }
  }

  if (tie || !topId || topVotes <= skipVotes) {
    const msg = tie
      ? 'Ничья на голосовании! Никто не изгнан.'
      : 'Совет решил воздержаться — никто не изгнан.';
    room.councilLog.push(msg);
    addSystemMessage(io, room, msg);
  } else {
    const victim = room.players.find((p) => p.id === topId);
    if (victim) {
      victim.status = 'EXILED';
      victim.dossier.healthText = 'Изгнан';
      const roleNote = victim.faction === 'INFECTED' ? ' (Заражённый!)' : ' (Выживший)';
      const msg = `Совет изгнал ${victim.name}${roleNote}.`;
      room.councilLog.push(msg);
      addSystemMessage(io, room, msg);
    }
  }

  for (const p of room.players) {
    p.voteTargetId = null;
    p.nominationTargetId = null;
  }
  room.nominees = [];
}

function finalizeNominations(io: SocketIOServer, room: InternalRoom) {
  const counts = new Map<string, number>();
  for (const p of getAlivePlayers(room)) {
    if (p.nominationTargetId) {
      counts.set(p.nominationTargetId, (counts.get(p.nominationTargetId) ?? 0) + 1);
    }
  }

  const sorted = [...counts.entries()].sort((a, b) => b[1] - a[1]);
  let nominees = sorted.slice(0, 3).map(([id]) => id);

  // If nobody nominated, pick top 2 alive for fast testing flow
  if (nominees.length === 0) {
    nominees = getAlivePlayers(room)
      .slice(0, 2)
      .map((p) => p.id);
  }

  room.nominees = nominees;

  // Auto-reveal 1 random unrevealed dossier field for each nominee
  const fieldOrder: DossierFieldKey[] = ['skill', 'phobia', 'secret', 'hobbyLuggage', 'ageHealth', 'dayHistory'];
  for (const nid of nominees) {
    const pl = room.players.find((p) => p.id === nid);
    if (!pl) continue;
    const unrevealed = fieldOrder.find((f) => !pl.dossier.revealedFields[f]);
    if (unrevealed) {
      pl.dossier.revealedFields[unrevealed] = true;
    }
  }

  const names = nominees
    .map((id) => room.players.find((p) => p.id === id)?.name)
    .filter(Boolean)
    .join(', ');
  const msg = `Выдвинуты подозреваемые: ${names}. У каждого раскрыта 1 карта досье.`;
  room.councilLog.push(msg);
  addSystemMessage(io, room, msg);
}

function enterPhase(io: SocketIOServer, room: InternalRoom, nextPhase: Phase) {
  room.phase = nextPhase;
  room.sirenActive = false;
  room.phaseEndsAt = Date.now() + phaseDurationMs(room, nextPhase);
  room.dirtySnapshot = true;

  if (nextPhase === 'DAY') {
    room.nightAnomaly = null;
    room.farwayTreeOpen = false;
    room.entities = [];
    // Replenish a few loot items each new day
    if (room.day > 1) {
      room.lootNodes.forEach((n) => {
        if (n.picked && Math.random() < 0.45) n.picked = false;
      });
    }
    addSystemMessage(io, room, `☀️ День ${room.day}. Чините Генератор и Радиовышку SOS!`);
  } else if (nextPhase === 'COUNCIL_NOMINATE') {
    room.nominees = [];
    room.players.forEach((p) => {
      p.nominationTargetId = null;
      p.voteTargetId = null;
    });
    // Gather everyone safely inside Colony House for Council visual
    const chInt = BUILDINGS.colony_house.interior;
    room.players.forEach((p, i) => {
      if (p.status === 'DEAD' || p.status === 'EXILED') return;
      const col = i % 10;
      const row = Math.floor(i / 10);
      p.x = Math.round(chInt.x + 128 + col * 46);
      p.y = Math.round(chInt.y + 116 + row * 48);
      p.currentBuilding = 'colony_house';
    });
    addSystemMessage(io, room, '⚖️ Мега-Совет «Бункера»: Этап 1 — Выдвижение подозреваемых.');
  } else if (nextPhase === 'COUNCIL_DEFEND') {
    finalizeNominations(io, room);
    addSystemMessage(io, room, '🛡 Этап 2 — Защита кандидатов. Изучите раскрытые досье!');
  } else if (nextPhase === 'COUNCIL_VOTE') {
    addSystemMessage(io, room, '🗳 Финальное голосование Совета открыто!');
  } else if (nextPhase === 'NIGHT') {
    room.farwayTreeOpen = room.settings.preset === 'full';
    // Trigger Night Anomaly from Day 2 (or Day 1 in fastMode)
    if (room.day >= 2 || room.settings.fastMode) {
      room.nightAnomaly = ANOMALIES[Math.floor(Math.random() * ANOMALIES.length)];
      if (room.nightAnomaly.id === 'FARWAY_OPEN') {
        room.farwayTreeOpen = true;
      }
      addSystemMessage(io, room, `🌙 Ночь ${room.day}. Аномалия: ${room.nightAnomaly.name} — ${room.nightAnomaly.desc}`);
    } else {
      addSystemMessage(io, room, `🌙 Ночь ${room.day}. Укройтесь в домах с активным Талисманом!`);
    }
    spawnNightEntities(room);
    // Whisper effect for infected overlay demo
    room.players.forEach((p) => {
      if (p.faction === 'INFECTED') p.whispered = true;
    });
  } else if (nextPhase === 'DAWN') {
    resolveNightAndCreateDawn(io, room);
    addSystemMessage(io, room, `🌅 Рассвет после ночи ${room.day}. Проверьте сводку потерь.`);
  } else if (nextPhase === 'ENDED') {
    room.phaseEndsAt = 0;
    room.entities = [];
    saveMatchHistoryAsync(room);
    if (room.winner) {
      addSystemMessage(io, room, `🏁 ${room.winner.title}: ${room.winner.reason}`);
    }
  }

  broadcastSnapshot(io, room);
}

function advancePhase(io: SocketIOServer, room: InternalRoom) {
  if (checkWinConditions(io, room)) return;
  const aliveCount = getAlivePlayers(room).length;

  if (room.phase === 'DAY') {
    if (aliveCount > 12) {
      enterPhase(io, room, 'COUNCIL_NOMINATE');
    } else {
      enterPhase(io, room, 'COUNCIL_VOTE');
    }
  } else if (room.phase === 'COUNCIL_NOMINATE') {
    enterPhase(io, room, 'COUNCIL_DEFEND');
  } else if (room.phase === 'COUNCIL_DEFEND') {
    enterPhase(io, room, 'COUNCIL_VOTE');
  } else if (room.phase === 'COUNCIL_VOTE') {
    finalizeCouncilVote(io, room);
    if (!checkWinConditions(io, room)) {
      enterPhase(io, room, 'NIGHT');
    }
  } else if (room.phase === 'NIGHT') {
    enterPhase(io, room, 'DAWN');
  } else if (room.phase === 'DAWN') {
    room.day += 1;
    if (!checkWinConditions(io, room)) {
      enterPhase(io, room, 'DAY');
    }
  }
}

function stepBots(io: SocketIOServer, room: InternalRoom, now: number) {
  const activeIds = getActiveBuildingIds(room);

  for (const p of room.players) {
    if ((!p.isBot && !p.aiTakeover) || p.status === 'DEAD' || p.status === 'EXILED' || p.status === 'JAILED') {
      continue;
    }

    if (!p.botBrain) p.botBrain = createBotBrain(p.idx, activeIds);
    const brain = p.botBrain;

    // Council bot actions
    if (room.phase === 'COUNCIL_NOMINATE' && !p.nominationTargetId && now > brain.nextDecisionAt) {
      const candidates = getAlivePlayers(room).filter((o) => o.id !== p.id);
      if (candidates.length > 0) {
        p.nominationTargetId = candidates[Math.floor(Math.random() * candidates.length)].id;
        room.dirtySnapshot = true;
      }
      brain.nextDecisionAt = now + 4000;
    }
    if (room.phase === 'COUNCIL_VOTE' && !p.voteTargetId && now > brain.nextDecisionAt) {
      const pool =
        room.nominees.length > 0
          ? room.nominees.filter((id) => id !== p.id)
          : getAlivePlayers(room)
              .filter((o) => o.id !== p.id)
              .map((o) => o.id);
      if (pool.length > 0 && Math.random() < 0.72) {
        p.voteTargetId = pool[Math.floor(Math.random() * pool.length)];
      } else {
        p.voteTargetId = 'SKIP';
      }
      room.dirtySnapshot = true;
      brain.nextDecisionAt = now + 5000;
    }

    // Movement goals with A* navigation through doorways
    if (room.phase === 'DAY' || room.phase === 'NIGHT') {
      const stuck = now - brain.lastProgressAt > 1200 && Math.hypot(p.x - brain.lastProgressX, p.y - brain.lastProgressY) < 12;
      if (now >= brain.nextDecisionAt || stuck) {
        if (room.phase === 'NIGHT') {
          const shelter = chooseNightShelter(activeIds, brain.preferredBuilding);
          brain.targetX = shelter.x;
          brain.targetY = shelter.y;
        } else {
          const dest = chooseDayTarget(activeIds, p.faction === 'INFECTED');
          brain.targetX = dest.x;
          brain.targetY = dest.y;
        }
        brain.path = findGridPath(p.x, p.y, brain.targetX, brain.targetY);
        brain.lastProgressX = p.x;
        brain.lastProgressY = p.y;
        brain.lastProgressAt = now;
        brain.nextDecisionAt = now + 4500 + Math.random() * 5500;

        // Subtle bot progress on Generator/Radio
        if (room.phase === 'DAY' && p.currentBuilding === 'generator_depot') {
          if (p.faction === 'INFECTED' && Math.random() < 0.25) {
            room.generatorProgress = Math.max(0, room.generatorProgress - 2);
            p.sabotagedLastNight = true;
          } else if (p.faction !== 'INFECTED') {
            room.generatorProgress = Math.min(100, room.generatorProgress + 1.5);
            room.radioProgress = Math.min(100, room.radioProgress + 1.2);
          }
          room.dirtySnapshot = true;
        }
      }

      if (Math.hypot(p.x - brain.lastProgressX, p.y - brain.lastProgressY) >= 16) {
        brain.lastProgressX = p.x;
        brain.lastProgressY = p.y;
        brain.lastProgressAt = now;
      }

      while (brain.path.length > 0 && Math.hypot(brain.path[0].x - p.x, brain.path[0].y - p.y) <= 22) {
        brain.path.shift();
      }
      const nextWp = brain.path[0] ?? { x: brain.targetX, y: brain.targetY };
      const dx = nextWp.x - p.x;
      const dy = nextWp.y - p.y;
      const dist = Math.hypot(dx, dy);
      if (dist > 14) {
        p.inputDx = dx / dist;
        p.inputDy = dy / dist;
      } else {
        p.inputDx = 0;
        p.inputDy = 0;
      }
    } else {
      p.inputDx = 0;
      p.inputDy = 0;
    }

    // Contextual Russian chat bubbles for immersion & entity distorted quotes
    if (now >= brain.nextChatAt) {
      brain.nextChatAt = now + 11000 + Math.random() * 18000;
      const line = pickBotLine(p.faction === 'INFECTED', room.phase);
      if (line) {
        p.speechBubble = { text: line, expiresAt: now + 4500, kind: 'normal' };
        if (room.phase === 'DAY') {
          room.dayChatMemory.push({ name: p.name, text: line });
          if (room.dayChatMemory.length > DAY_CHAT_MEMORY_LIMIT) room.dayChatMemory.shift();
        }
        emitChatToAuthorized(
          io,
          room,
          {
            id: crypto.randomUUID(),
            channel: 'proximity',
            senderId: p.id,
            senderName: p.name,
            text: line,
            ts: now,
          },
          p
        );
      }
    }
  }
}

function stepEntities(room: InternalRoom, dt: number, now: number) {
  if (room.phase !== 'NIGHT') return;
  const speedMult = room.nightAnomaly?.id === 'BLOOD_MOON' ? 1.45 : 1;
  const repelled = now < room.flareRepelUntil;

  for (const e of room.entities) {
    const bid = e.targetBuilding ?? 'colony_house';
    const b = BUILDINGS[bid];
    const target = repelled ? { x: e.x < WORLD_WIDTH / 2 ? 180 : WORLD_WIDTH - 180, y: e.y } : b.outsidePoint;
    const dx = target.x - e.x;
    const dy = target.y - e.y;
    const dist = Math.hypot(dx, dy);

    if (dist > 34) {
      const spd = 92 * speedMult;
      e.x += (dx / dist) * spd * dt;
      e.y += (dy / dist) * spd * dt;
      e.knocking = false;
      e.shadowForm = dist < 240;
    } else if (!repelled) {
      e.knocking = true;
      e.shadowForm = true;
      e.glitchOverlay = room.nightAnomaly?.id === 'DOUBLE_KNOCK';
      room.buildings[bid].knocking = true;
      if (!e.speechBubble || e.speechBubble.expiresAt < now) {
        const mem = room.dayChatMemory[Math.floor(Math.random() * room.dayChatMemory.length)];
        const text = mem
          ? `«${mem.text.slice(0, 26)}…»`
          : 'Откройте... я свой...';
        e.speechBubble = { text, expiresAt: now + 4500 };
      }
    }
  }
}

function startRoomTicker(io: SocketIOServer, room: InternalRoom) {
  if (room.tickHandle) return;
  room.lastTickAt = Date.now();
  room.tickHandle = setInterval(() => {
    const now = Date.now();
    const dt = Math.min(0.12, (now - room.lastTickAt) / 1000);
    room.lastTickAt = now;

    // 45s reconnect timeout -> AI takeover
    for (const p of room.players) {
      if (!p.isBot && !p.connected && p.disconnectedAt && !p.aiTakeover) {
        if (now - p.disconnectedAt >= RECONNECT_GRACE_MS) {
          p.aiTakeover = true;
          p.botBrain = createBotBrain(p.idx, getActiveBuildingIds(room));
          room.dirtySnapshot = true;
        }
      }
    }
    stopRoomIfEmpty(room);
    if (!rooms.has(room.code)) return;

    // Sunset siren warning (15s before Day ends)
    if (room.phase === 'DAY' && room.phaseEndsAt - now <= 15_000 && !room.sirenActive) {
      room.sirenActive = true;
      room.dirtySnapshot = true;
      addSystemMessage(io, room, '🚨 Сирена заката! У вас 15 секунд до Совета и Ночи!');
    }

    // Phase timer transition
    if (room.phase !== 'LOBBY' && room.phase !== 'ENDED' && room.phaseEndsAt > 0 && now >= room.phaseEndsAt) {
      advancePhase(io, room);
    }

    // Step AI bots & night entities
    if (room.phase !== 'LOBBY' && room.phase !== 'ENDED') {
      stepBots(io, room, now);
      stepEntities(room, dt, now);
    }

    // Move all players with collision & road wrap
    const doorState = Object.fromEntries(
      BUILDING_LIST.map((b) => [b.id, { open: room.buildings[b.id].doorOpen, locked: room.buildings[b.id].doorLocked }])
    ) as Record<BuildingId, { open: boolean; locked: boolean }>;

    for (const p of room.players) {
      if (p.status === 'DEAD' || p.status === 'EXILED' || p.status === 'JAILED') {
        p.moving = false;
        continue;
      }
      const mag = Math.hypot(p.inputDx, p.inputDy);
      if (mag > 0.05) {
        const nx = p.inputDx / Math.max(1, mag);
        const ny = p.inputDy / Math.max(1, mag);
        let speed = 195;
        if (p.trueProfessionId === 'scout' && room.phase === 'DAY') speed *= 1.15;
        if (p.dossier.phobiaId === 'bad_knee') speed *= 0.88;
        if (p.status === 'EXHAUSTED') speed *= 0.8;

        if (p.sprinting && p.stamina > 2) {
          speed *= 1.42;
          p.stamina = Math.max(0, p.stamina - 28 * dt);
        } else {
          p.stamina = Math.min(p.maxStamina, p.stamina + 16 * dt);
        }

        const prevX = p.x;
        const prevY = p.y;
        const moved = resolveWorldMovement(
          prevX,
          prevY,
          prevX + nx * speed * dt,
          prevY + ny * speed * dt,
          doorState
        );
        p.x = moved.x;
        p.y = moved.y;
        p.moving = moved.x !== prevX || moved.y !== prevY;
        if (Math.abs(nx) > Math.abs(ny)) p.dir = nx > 0 ? 3 : 2;
        else p.dir = ny > 0 ? 0 : 1;

        if (p.moving && now - p.lastMovedAt > 450) {
          p.lastMovedAt = now;
          room.footprints.push({ x: p.x, y: p.y, ts: now });
          if (room.footprints.length > 80) room.footprints.shift();
        }

        const newB = getBuildingAt(p.x, p.y);
        if (newB !== p.currentBuilding) {
          p.currentBuilding = newB;
          if (newB) {
            const label = BUILDINGS[newB].name;
            p.lastRoomTag = label;
            if (!p.dossier.dayHistory.includes(label)) {
              p.dossier.dayHistory.push(`День ${room.day}: ${label}`);
            }
          }
        }
      } else {
        p.moving = false;
        p.stamina = Math.min(p.maxStamina, p.stamina + 18 * dt);
      }
    }

    // Cleanup old footprints (>15s)
    room.footprints = room.footprints.filter((f) => now - f.ts < 15_000);

    // Emit compact delta packet every tick during active play
    if (room.phase !== 'LOBBY' && room.phase !== 'ENDED') {
      broadcastDelta(io, room);
    }

    // Emit state snapshot when dirty or on interval
    if (room.dirtySnapshot || now - room.lastSnapshotAt >= SNAPSHOT_INTERVAL_MS * 3) {
      broadcastSnapshot(io, room);
    }
  }, TICK_INTERVAL_MS);
}

function stopRoomIfEmpty(room: InternalRoom, force = false) {
  const anyConnectedHuman = room.players.some((p) => !p.isBot && p.connected);
  if (anyConnectedHuman || room.spectators.size > 0) return;

  if (!force) {
    // Allow 45s reconnect grace period even for the sole human player (e.g. page reload)
    const now = Date.now();
    const stillWaitingReconnect = room.players.some(
      (p) => !p.isBot && p.disconnectedAt && now - p.disconnectedAt < RECONNECT_GRACE_MS
    );
    if (stillWaitingReconnect) return;
  }

  if (room.tickHandle) {
    clearInterval(room.tickHandle);
    room.tickHandle = null;
  }
  rooms.delete(room.code);
}

export function attachGameSocketHandlers(io: SocketIOServer) {
  io.on('connection', (socket: Socket) => {
    socket.on(
      'room:create',
      (
        payload: { name?: string; sessionToken?: string; preset?: RoomSettings['preset']; fastMode?: boolean },
        cb?: (res: { ok: boolean; code?: string; error?: string }) => void
      ) => {
        try {
          cleanupOldDbRoomsAsync();
          const name = sanitizeText(payload?.name || 'Игрок', 22) || 'Игрок';
          const sessionToken = sanitizeText(payload?.sessionToken || crypto.randomUUID(), 80);
          const preset = payload?.preset === 'small' || payload?.preset === 'medium' || payload?.preset === 'full'
            ? payload.preset
            : 'full';

          let code = makeRoomCode();
          while (rooms.has(code)) code = makeRoomCode();

          const settings = defaultSettings(preset);
          if (typeof payload?.fastMode === 'boolean') settings.fastMode = payload.fastMode;

          const buildings = createInitialBuildings(preset, 1);
          const activeIds = BUILDING_LIST.filter((b) => buildings[b.id].active).map((b) => b.id);
          const host = createInternalPlayer({
            idx: 0,
            name,
            sessionToken,
            socketId: socket.id,
            isBot: false,
            isHost: true,
            professionId: PROFESSIONS[0].id,
            activeBuildings: activeIds,
          });

          const room: InternalRoom = {
            code,
            settings,
            phase: 'LOBBY',
            phaseEndsAt: 0,
            day: 1,
            hostId: host.id,
            generatorProgress: 0,
            radioProgress: 0,
            cablesCut: false,
            foodStock: 6,
            sirenActive: false,
            nightAnomaly: null,
            farwayTreeOpen: false,
            buildings,
            lootNodes: spawnLootNodes(preset),
            traps: [],
            entities: [],
            players: [host],
            spectators: new Map(),
            nominees: [],
            councilLog: [],
            dawnReport: null,
            winner: null,
            dayChatMemory: [],
            footprints: [],
            lastSnapshotAt: 0,
            lastTickAt: Date.now(),
            dirtySnapshot: true,
            tickHandle: null,
            flareRepelUntil: 0,
            dawnSavedIds: new Set(),
          };

          rooms.set(code, room);
          socket.join(code);
          socketToRoom.set(socket.id, { roomCode: code, playerId: host.id, isSpectator: false });
          startRoomTicker(io, room);
          broadcastSnapshot(io, room);

          cb?.({ ok: true, code });
        } catch {
          cb?.({ ok: false, error: 'Не удалось создать комнату' });
        }
      }
    );

    socket.on(
      'room:join',
      (
        payload: { code?: string; name?: string; sessionToken?: string },
        cb?: (res: { ok: boolean; error?: string; spectator?: boolean; reconnected?: boolean }) => void
      ) => {
        const code = sanitizeText(payload?.code || '', 12).toUpperCase();
        const name = sanitizeText(payload?.name || 'Игрок', 22) || 'Игрок';
        const sessionToken = sanitizeText(payload?.sessionToken || crypto.randomUUID(), 80);

        const room = rooms.get(code);
        if (!room) {
          cb?.({ ok: false, error: 'Комната не найдена' });
          return;
        }

        // Duplicate tab or reconnect by sessionToken
        const existing = room.players.find((p) => !p.isBot && p.sessionToken === sessionToken);
        if (existing) {
          if (existing.socketId && existing.socketId !== socket.id) {
            socketToRoom.delete(existing.socketId);
            const oldSocket = io.sockets.sockets.get(existing.socketId);
            oldSocket?.emit('room:kicked_duplicate');
            oldSocket?.leave(code);
          }
          existing.socketId = socket.id;
          existing.connected = true;
          existing.disconnectedAt = null;
          existing.aiTakeover = false;
          socket.join(code);
          socketToRoom.set(socket.id, { roomCode: code, playerId: existing.id, isSpectator: false });
          room.dirtySnapshot = true;
          broadcastSnapshot(io, room);
          cb?.({ ok: true, reconnected: true });
          return;
        }

        // Join mid-match as Spectator
        if (room.phase !== 'LOBBY') {
          const specId = crypto.randomUUID();
          room.spectators.set(specId, { socketId: socket.id, name, sessionToken });
          socket.join(code);
          socketToRoom.set(socket.id, { roomCode: code, playerId: specId, isSpectator: true });
          socket.emit('room:state', buildSnapshotFor(room, null));
          room.dirtySnapshot = true;
          cb?.({ ok: true, spectator: true });
          return;
        }

        if (room.players.length >= room.settings.maxPlayers) {
          cb?.({ ok: false, error: 'Комната заполнена' });
          return;
        }

        const usedProfs = new Set(room.players.map((p) => p.trueProfessionId));
        const freeProf = PROFESSIONS.find((p) => !usedProfs.has(p.id)) ?? PROFESSIONS[room.players.length % PROFESSIONS.length];
        const player = createInternalPlayer({
          idx: room.players.length,
          name,
          sessionToken,
          socketId: socket.id,
          isBot: false,
          isHost: false,
          professionId: freeProf.id,
          activeBuildings: getActiveBuildingIds(room),
        });

        room.players.push(player);
        socket.join(code);
        socketToRoom.set(socket.id, { roomCode: code, playerId: player.id, isSpectator: false });
        room.dirtySnapshot = true;
        broadcastSnapshot(io, room);
        cb?.({ ok: true });
      }
    );

    socket.on('lobby:update_settings', (patch: Partial<RoomSettings>) => {
      const ref = socketToRoom.get(socket.id);
      if (!ref || ref.isSpectator) return;
      const room = rooms.get(ref.roomCode);
      if (!room || room.phase !== 'LOBBY' || room.hostId !== ref.playerId) return;

      if (patch.preset && (patch.preset === 'small' || patch.preset === 'medium' || patch.preset === 'full')) {
        room.settings.preset = patch.preset;
        room.settings.maxPlayers = patch.preset === 'small' ? 6 : patch.preset === 'medium' ? 14 : 30;
        room.buildings = createInitialBuildings(patch.preset, room.players.length);
        room.lootNodes = spawnLootNodes(patch.preset);
      }
      if (typeof patch.maxPlayers === 'number') {
        room.settings.maxPlayers = Math.max(4, Math.min(30, Math.round(patch.maxPlayers)));
      }
      if (typeof patch.fastMode === 'boolean') room.settings.fastMode = patch.fastMode;
      if (typeof patch.neutralsOn === 'boolean') room.settings.neutralsOn = patch.neutralsOn;
      if (patch.exileCount === 1 || patch.exileCount === 2) room.settings.exileCount = patch.exileCount;

      room.dirtySnapshot = true;
      broadcastSnapshot(io, room);
    });

    socket.on('lobby:fill_bots', (payload?: { targetCount?: number }) => {
      const ref = socketToRoom.get(socket.id);
      if (!ref || ref.isSpectator) return;
      const room = rooms.get(ref.roomCode);
      if (!room || room.phase !== 'LOBBY' || room.hostId !== ref.playerId) return;

      const target = Math.max(
        room.players.length,
        Math.min(30, Math.round(payload?.targetCount ?? room.settings.maxPlayers))
      );
      room.settings.maxPlayers = Math.max(room.settings.maxPlayers, target);

      const usedNames = new Set(room.players.map((p) => p.name));
      const activeIds = getActiveBuildingIds(room);

      while (room.players.length < target) {
        const idx = room.players.length;
        const botName = pickBotName(usedNames, idx);
        const prof = PROFESSIONS[idx % PROFESSIONS.length];
        room.players.push(
          createInternalPlayer({
            idx,
            name: botName,
            sessionToken: `bot_${room.code}_${idx}`,
            socketId: null,
            isBot: true,
            isHost: false,
            professionId: prof.id,
            activeBuildings: activeIds,
          })
        );
      }
      room.foodStock = Math.max(room.foodStock, getFoodNeeded(room) + 2);
      room.dirtySnapshot = true;
      broadcastSnapshot(io, room);
    });

    socket.on('lobby:clear_bots', () => {
      const ref = socketToRoom.get(socket.id);
      if (!ref || ref.isSpectator) return;
      const room = rooms.get(ref.roomCode);
      if (!room || room.phase !== 'LOBBY' || room.hostId !== ref.playerId) return;
      room.players = room.players.filter((p) => !p.isBot);
      room.players.forEach((p, i) => (p.idx = i));
      room.dirtySnapshot = true;
      broadcastSnapshot(io, room);
    });

    socket.on('lobby:start', (cb?: (res: { ok: boolean; error?: string }) => void) => {
      const ref = socketToRoom.get(socket.id);
      if (!ref || ref.isSpectator) return;
      const room = rooms.get(ref.roomCode);
      if (!room || room.phase !== 'LOBBY' || room.hostId !== ref.playerId) return;

      if (room.players.length < 4) {
        cb?.({ ok: false, error: 'Нужно минимум 4 игрока (или заполните AI-ботами)' });
        return;
      }

      // Auto-select preset scaling by actual player count
      if (room.players.length <= 8) room.settings.preset = 'small';
      else if (room.players.length <= 16) room.settings.preset = 'medium';
      else room.settings.preset = 'full';

      room.buildings = createInitialBuildings(room.settings.preset, room.players.length);
      room.lootNodes = spawnLootNodes(room.settings.preset);
      room.generatorProgress = 0;
      room.radioProgress = 0;
      room.cablesCut = false;
      room.foodStock = getFoodNeeded(room) + 4;
      room.day = 1;
      room.councilLog = [];
      room.dawnReport = null;
      room.winner = null;

      assignRolesAndProfessions(room);
      const activeIdsForStart = getActiveBuildingIds(room);
      room.players.forEach((pl, i) => {
        const sp = getDistributedSpawnPoint(i, activeIdsForStart);
        pl.x = sp.x;
        pl.y = sp.y;
        pl.currentBuilding = sp.buildingId;
        pl.lastRoomTag = sp.buildingId ? BUILDINGS[sp.buildingId].name : 'Центральная площадь';
        if (pl.isBot) pl.botBrain = createBotBrain(i, activeIdsForStart);
      });
      enterPhase(io, room, 'DAY');
      cb?.({ ok: true });
    });

    socket.on('player:input', (payload: { dx?: number; dy?: number; sprint?: boolean }) => {
      const ref = socketToRoom.get(socket.id);
      if (!ref || ref.isSpectator) return;
      const room = rooms.get(ref.roomCode);
      if (!room || room.phase === 'ENDED') return;
      const p = room.players.find((x) => x.id === ref.playerId);
      if (!p || p.status === 'DEAD' || p.status === 'EXILED' || p.status === 'JAILED') return;

      const dx = Number(payload?.dx ?? 0);
      const dy = Number(payload?.dy ?? 0);
      p.inputDx = Number.isFinite(dx) ? Math.max(-1, Math.min(1, dx)) : 0;
      p.inputDy = Number.isFinite(dy) ? Math.max(-1, Math.min(1, dy)) : 0;
      if (typeof payload?.sprint === 'boolean') {
        p.sprinting = payload.sprint;
      }
    });

    socket.on('player:toggle_flashlight', () => {
      const ref = socketToRoom.get(socket.id);
      if (!ref || ref.isSpectator) return;
      const room = rooms.get(ref.roomCode);
      if (!room) return;
      const p = room.players.find((x) => x.id === ref.playerId);
      if (!p || p.status === 'DEAD' || p.status === 'EXILED') return;
      p.flashlightOn = !p.flashlightOn;
      room.dirtySnapshot = true;
      broadcastSnapshot(io, room);
    });

    socket.on('player:ability', () => {
      const ref = socketToRoom.get(socket.id);
      if (!ref || ref.isSpectator) return;
      const room = rooms.get(ref.roomCode);
      if (!room || room.phase === 'LOBBY' || room.phase === 'ENDED') return;
      const p = room.players.find((x) => x.id === ref.playerId);
      if (!p || p.status === 'DEAD' || p.status === 'EXILED' || p.status === 'JAILED') return;

      const now = Date.now();
      if (now < p.abilityCooldownUntil) {
        const left = Math.ceil((p.abilityCooldownUntil - now) / 1000);
        socket.emit('toast', `Навык перезаряжается (${left}с)`);
        return;
      }

      p.abilityCooldownUntil = now + 15_000;
      p.abilityUsedToday = true;

      if (p.faction === 'INFECTED') {
        const nearGen = Math.hypot(p.x - GENERATOR_POS.x, p.y - GENERATOR_POS.y) <= 130;
        const nearRadio = Math.hypot(p.x - RADIO_TOWER_POS.x, p.y - RADIO_TOWER_POS.y) <= 130;
        const nearT = BUILDING_LIST.find((b) => Math.hypot(b.talismanPos.x - p.x, b.talismanPos.y - p.y) <= 120);
        if (nearGen) {
          room.generatorProgress = Math.max(0, room.generatorProgress - 8);
          room.cablesCut = true;
          p.sabotagedLastNight = true;
          socket.emit('toast', 'Саботаж: Генератор -8%');
        } else if (nearRadio) {
          room.radioProgress = Math.max(0, room.radioProgress - 8);
          p.sabotagedLastNight = true;
          socket.emit('toast', 'Саботаж: Радиовышка -8%');
        } else if (nearT && room.buildings[nearT.id].talismanActive) {
          const bs = room.buildings[nearT.id];
          bs.talismanProgress += bs.talismanReinforced ? 25 : 35;
          p.sabotagedLastNight = true;
          if (bs.talismanProgress >= 100) {
            bs.talismanActive = false;
            socket.emit('toast', `Талисман в «${nearT.shortName}» сломан!`);
          } else {
            socket.emit('toast', `Талисман повреждён (${bs.talismanProgress}%)`);
          }
        } else {
          p.stamina = Math.min(p.maxStamina, p.stamina + 40);
          socket.emit('toast', 'Теневой рывок: +40 стамины');
        }
      } else if (p.trueProfessionId === 'doctor' || p.trueProfessionId === 'nurse') {
        p.hp = Math.min(p.maxHp, p.hp + 30);
        if (p.status === 'INJURED') {
          p.status = 'ALIVE';
          p.dossier.healthText = 'Здоров';
        }
        socket.emit('toast', 'Первая помощь: +30 HP');
      } else if ((p.trueProfessionId === 'carpenter' || p.trueProfessionId === 'guard') && p.currentBuilding) {
        const b = room.buildings[p.currentBuilding];
        b.barricades = Math.min(b.maxBarricades, b.barricades + 1);
        socket.emit('toast', `Укреплена баррикада (${b.name}: ${b.barricades}/${b.maxBarricades})`);
      } else if (p.trueProfessionId === 'engineer' && Math.hypot(p.x - GENERATOR_POS.x, p.y - GENERATOR_POS.y) <= 130) {
        room.generatorProgress = Math.min(100, room.generatorProgress + 10);
        socket.emit('toast', 'Форсаж ремонта: Генератор +10%');
        checkWinConditions(io, room);
      } else if (p.trueProfessionId === 'programmer' && Math.hypot(p.x - RADIO_TOWER_POS.x, p.y - RADIO_TOWER_POS.y) <= 130) {
        room.radioProgress = Math.min(100, room.radioProgress + 10);
        socket.emit('toast', 'Усиление сигнала: SOS +10%');
        checkWinConditions(io, room);
      } else if (p.trueProfessionId === 'priest' && p.currentBuilding && room.buildings[p.currentBuilding].talismanActive) {
        room.buildings[p.currentBuilding].talismanReinforced = true;
        socket.emit('toast', 'Талисман усилен!');
      } else {
        p.stamina = Math.min(p.maxStamina, p.stamina + 35);
        socket.emit('toast', 'Прилив сил: +35 стамины');
      }

      room.dirtySnapshot = true;
      broadcastSnapshot(io, room);
    });

    socket.on('player:interact', () => {
      const ref = socketToRoom.get(socket.id);
      if (!ref || ref.isSpectator) return;
      const room = rooms.get(ref.roomCode);
      if (!room) return;
      const p = room.players.find((x) => x.id === ref.playerId);
      if (!p || p.status === 'DEAD' || p.status === 'EXILED' || p.status === 'JAILED') return;

      const now = Date.now();
      if (now - p.lastActionAt < 450) return;
      p.lastActionAt = now;

      // 1. Check nearby loot
      const loot = room.lootNodes.find((n) => !n.picked && Math.hypot(n.x - p.x, n.y - p.y) <= 84);
      if (loot && p.inventory.length < p.maxInventory) {
        loot.picked = true;
        p.inventory.push(loot.itemId);
        if (loot.itemId === 'torn_map') p.tornMapCount += 1;
        socket.emit('toast', `Подобрано: ${getItem(loot.itemId).name}`);
        room.dirtySnapshot = true;
        return;
      }

      // 2. Generator
      if (Math.hypot(p.x - GENERATOR_POS.x, p.y - GENERATOR_POS.y) <= 115 && room.phase === 'DAY') {
        if (p.faction === 'INFECTED' && p.inventory.includes('wire_cutters')) {
          room.generatorProgress = Math.max(0, room.generatorProgress - 10);
          room.cablesCut = true;
          p.sabotagedLastNight = true;
          socket.emit('toast', 'Вы тайно перерезали провода (-10%)');
        } else {
          let gain = 7;
          if (p.trueProfessionId === 'engineer') gain *= 2;
          if (p.trueProfessionId === 'electrician' && room.cablesCut) {
            room.cablesCut = false;
            gain += 10;
          }
          if (p.inventory.includes('fuel_can')) {
            gain += 18;
            p.inventory = p.inventory.filter((id, i, arr) => !(i === arr.indexOf('fuel_can')));
          } else if (p.inventory.includes('gear_part')) {
            gain += p.trueProfessionId === 'mechanic' ? 24 : 14;
            p.inventory = p.inventory.filter((id, i, arr) => !(i === arr.indexOf('gear_part')));
          }
          room.generatorProgress = Math.min(100, room.generatorProgress + gain);
          socket.emit('toast', `Генератор +${gain}%`);
        }
        room.dirtySnapshot = true;
        checkWinConditions(io, room);
        return;
      }

      // 3. Radio Tower
      if (Math.hypot(p.x - RADIO_TOWER_POS.x, p.y - RADIO_TOWER_POS.y) <= 115 && room.phase === 'DAY') {
        let gain = 7;
        if (p.trueProfessionId === 'programmer') gain *= 2;
        if (p.inventory.includes('radio_tube')) {
          gain += 20;
          p.inventory = p.inventory.filter((id, i, arr) => !(i === arr.indexOf('radio_tube')));
        }
        room.radioProgress = Math.min(100, room.radioProgress + gain);
        socket.emit('toast', `Радиовышка SOS +${gain}%`);
        room.dirtySnapshot = true;
        checkWinConditions(io, room);
        return;
      }

      // 4. Farway Tree Teleport
      if (Math.hypot(p.x - FARWAY_TREE.x, p.y - FARWAY_TREE.y) <= 105 && room.farwayTreeOpen) {
        if (p.faction === 'PARANOID' && p.tornMapCount >= 3) {
          p.paranoidEscaped = true;
          checkWinConditions(io, room);
          return;
        }
        const dest = getSafeTeleportDestination(room.settings.preset);
        p.x = dest.x;
        p.y = dest.y;
        p.currentBuilding = dest.buildingId;
        socket.emit('toast', `Далёкое дерево перенесло вас: ${dest.label}`);
        room.dirtySnapshot = true;
        return;
      }

      // 5. Door toggle for ANY doorway of the building (e.g. 3 doors in Motel)
      const nearB = BUILDING_LIST.find((b) =>
        b.doors.some((d) => Math.hypot(d.x + d.w / 2 - p.x, d.y + d.h / 2 - p.y) <= 84)
      );
      if (nearB) {
        const bs = room.buildings[nearB.id];
        bs.doorOpen = !bs.doorOpen;
        if (!bs.doorOpen) {
          for (const pl of room.players) {
            const pushed = pushOutOfClosedDoor(pl.x, pl.y, nearB.id);
            pl.x = pushed.x;
            pl.y = pushed.y;
          }
        }
        socket.emit('toast', bs.doorOpen ? `Дверь открыта: ${nearB.shortName}` : `Дверь закрыта: ${nearB.shortName}`);
        room.dirtySnapshot = true;
        return;
      }

      // 6. Talisman protect / break
      const nearT = BUILDING_LIST.find((b) => Math.hypot(b.talismanPos.x - p.x, b.talismanPos.y - p.y) <= 90);
      if (nearT) {
        const bs = room.buildings[nearT.id];
        if (p.faction === 'INFECTED' && bs.talismanActive) {
          bs.talismanProgress += bs.talismanReinforced ? 35 : 55;
          p.sabotagedLastNight = true;
          if (bs.talismanProgress >= 100) {
            bs.talismanActive = false;
            socket.emit('toast', `Талисман в «${nearT.shortName}» сломан!`);
          } else {
            socket.emit('toast', `Повреждение Талисмана: ${bs.talismanProgress}%`);
          }
        } else if (p.trueProfessionId === 'priest' && bs.talismanActive) {
          bs.talismanReinforced = true;
          socket.emit('toast', 'Вы благословили и усилили Талисман!');
        } else if (!bs.talismanActive && p.inventory.includes('blueprint_scroll')) {
          bs.talismanActive = true;
          bs.talismanProgress = 0;
          socket.emit('toast', 'Талисман восстановлен по чертежу!');
        }
        room.dirtySnapshot = true;
      }
    });

    socket.on('player:use_item', (payload: { itemId: string }) => {
      const ref = socketToRoom.get(socket.id);
      if (!ref || ref.isSpectator) return;
      const room = rooms.get(ref.roomCode);
      if (!room) return;
      const p = room.players.find((x) => x.id === ref.playerId);
      if (!p || !p.inventory.includes(payload.itemId)) return;

      const id = payload.itemId;
      if (id === 'flashlight' || id === 'oil_lantern') {
        p.flashlightOn = !p.flashlightOn;
      } else if (id === 'thermos_coffee') {
        p.stamina = p.maxStamina;
        p.inventory = p.inventory.filter((_, i, arr) => i !== arr.indexOf(id));
        socket.emit('toast', 'Стамина восстановлена до 100%!');
      } else if (id === 'food_ration') {
        room.foodStock += p.trueProfessionId === 'chef' && p.currentBuilding === 'diner' ? 2 : 1;
        if (p.status === 'EXHAUSTED') {
          p.status = 'ALIVE';
          p.dossier.healthText = 'Здоров';
        }
        p.inventory = p.inventory.filter((_, i, arr) => i !== arr.indexOf(id));
        socket.emit('toast', 'Рацион добавлен к запасам еды!');
      } else if (id === 'medkit' || id === 'bandage_roll' || id === 'antidote_syringe') {
        p.hp = p.maxHp;
        p.status = 'ALIVE';
        p.whispered = false;
        p.dossier.healthText = 'Здоров';
        p.inventory = p.inventory.filter((_, i, arr) => i !== arr.indexOf(id));
        socket.emit('toast', 'Состояние восстановлено!');
      } else if (id === 'signal_flare') {
        room.flareRepelUntil = Date.now() + 12_000;
        p.inventory = p.inventory.filter((_, i, arr) => i !== arr.indexOf(id));
        addSystemMessage(io, room, `🔥 ${p.name} запустил сигнальную ракету — Сущности отступают!`);
      } else if (id === 'barricade_planks' && p.currentBuilding) {
        const b = room.buildings[p.currentBuilding];
        b.barricades = Math.min(b.maxBarricades, b.barricades + (p.trueProfessionId === 'carpenter' ? 2 : 1));
        p.inventory = p.inventory.filter((_, i, arr) => i !== arr.indexOf(id));
        socket.emit('toast', `Баррикада укреплена: ${b.name}`);
      } else if (id === 'bear_trap') {
        room.traps.push({ id: crypto.randomUUID(), x: p.x, y: p.y, ownerId: p.id, triggered: false });
        p.inventory = p.inventory.filter((_, i, arr) => i !== arr.indexOf(id));
        socket.emit('toast', 'Капкан установлен!');
      } else if (id === 'clue_note') {
        const imp = room.players.find((o) => o.faction === 'INFECTED');
        socket.emit(
          'toast',
          imp ? `Улика: обратите внимание на район «${imp.lastRoomTag}».` : 'Улика: в доме было тихо.'
        );
        p.inventory = p.inventory.filter((_, i, arr) => i !== arr.indexOf(id));
      } else if (id === 'walkie_talkie') {
        p.radioChannel = (p.radioChannel % 3) + 1;
        socket.emit('toast', `Рация переключена на канал ${p.radioChannel}`);
      } else {
        socket.emit('toast', `${getItem(id).name}: ${getItem(id).shortDesc}`);
      }

      room.dirtySnapshot = true;
    });

    socket.on('player:set_radio', (payload: { channel: number }) => {
      const ref = socketToRoom.get(socket.id);
      if (!ref || ref.isSpectator) return;
      const room = rooms.get(ref.roomCode);
      if (!room) return;
      const p = room.players.find((x) => x.id === ref.playerId);
      if (!p) return;
      p.radioChannel = [1, 2, 3].includes(payload.channel) ? payload.channel : 1;
      room.dirtySnapshot = true;
    });

    socket.on('council:reveal', (payload: { field: DossierFieldKey }) => {
      const ref = socketToRoom.get(socket.id);
      if (!ref || ref.isSpectator) return;
      const room = rooms.get(ref.roomCode);
      if (!room) return;
      const p = room.players.find((x) => x.id === ref.playerId);
      if (!p || p.status === 'DEAD' || p.status === 'EXILED') return;

      const allowed: DossierFieldKey[] = [
        'profession', 'skill', 'phobia', 'secret', 'hobbyLuggage', 'ageHealth', 'dayHistory',
      ];
      if (!allowed.includes(payload.field)) return;
      p.dossier.revealedFields[payload.field] = true;
      room.councilLog.push(`${p.name} раскрыл поле досье.`);
      room.dirtySnapshot = true;
      broadcastSnapshot(io, room);
    });

    socket.on('council:nominate', (payload: { targetId: string }) => {
      const ref = socketToRoom.get(socket.id);
      if (!ref || ref.isSpectator) return;
      const room = rooms.get(ref.roomCode);
      if (!room || room.phase !== 'COUNCIL_NOMINATE') return;
      const p = room.players.find((x) => x.id === ref.playerId);
      const target = room.players.find((x) => x.id === payload.targetId);
      if (!p || !target || p.status === 'DEAD' || p.status === 'EXILED' || target.status === 'DEAD' || target.status === 'EXILED') {
        return;
      }
      if (p.nominationTargetId) return; // Prevent duplicate vote
      p.nominationTargetId = target.id;
      room.dirtySnapshot = true;
      broadcastSnapshot(io, room);
    });

    socket.on('council:vote', (payload: { targetId: string }) => {
      const ref = socketToRoom.get(socket.id);
      if (!ref || ref.isSpectator) return;
      const room = rooms.get(ref.roomCode);
      if (!room || room.phase !== 'COUNCIL_VOTE') return;
      const p = room.players.find((x) => x.id === ref.playerId);
      if (!p || p.status === 'DEAD' || p.status === 'EXILED' || p.status === 'JAILED') return;
      if (p.voteTargetId) return; // Server rejects duplicate vote

      if (payload.targetId === 'SKIP') {
        p.voteTargetId = 'SKIP';
      } else {
        const target = room.players.find((x) => x.id === payload.targetId);
        if (!target || target.status === 'DEAD' || target.status === 'EXILED') return;
        p.voteTargetId = target.id;
      }

      room.dirtySnapshot = true;
      broadcastSnapshot(io, room);
    });

    socket.on('council:ability', (payload: { targetId: string }) => {
      const ref = socketToRoom.get(socket.id);
      if (!ref || ref.isSpectator) return;
      const room = rooms.get(ref.roomCode);
      if (!room) return;
      const p = room.players.find((x) => x.id === ref.playerId);
      const target = room.players.find((x) => x.id === payload.targetId);
      if (!p || !target || p.abilityUsedMatch) return;

      if (p.trueProfessionId === 'journalist') {
        const fields: DossierFieldKey[] = ['skill', 'phobia', 'secret', 'hobbyLuggage', 'ageHealth'];
        const hidden = fields.find((f) => !target.dossier.revealedFields[f]);
        if (hidden) target.dossier.revealedFields[hidden] = true;
        p.abilityUsedMatch = true;
        addSystemMessage(io, room, `📰 Журналист ${p.name} раскрыл карту у ${target.name}!`);
      } else if (p.trueProfessionId === 'psychologist') {
        p.abilityUsedToday = true;
        socket.emit(
          'toast',
          target.sabotagedLastNight
            ? `Психолог: ${target.name} вёл себя тревожно — возможен след саботажа!`
            : `Психолог: у ${target.name} не видно следов ночного саботажа.`
        );
      } else if (p.trueProfessionId === 'sheriff') {
        target.status = 'JAILED';
        target.x = JAIL_CELL_POINT.x;
        target.y = JAIL_CELL_POINT.y;
        target.dossier.healthText = 'В карцере';
        p.abilityUsedMatch = true;
        addSystemMessage(io, room, `⛓ Шериф ${p.name} поместил ${target.name} в Карцер!`);
      }
      room.dirtySnapshot = true;
      broadcastSnapshot(io, room);
    });

    socket.on('chat:send', (payload: { channel?: ChatMessage['channel']; text?: string }) => {
      const ref = socketToRoom.get(socket.id);
      if (!ref) return;
      const room = rooms.get(ref.roomCode);
      if (!room) return;
      const text = sanitizeText(payload?.text || '', 220);
      if (!text) return;

      if (ref.isSpectator) {
        const spec = room.spectators.get(ref.playerId);
        emitChatToAuthorized(io, room, {
          id: crypto.randomUUID(),
          channel: 'dead',
          senderId: ref.playerId,
          senderName: `${spec?.name ?? 'Наблюдатель'} (зритель)`,
          text,
          ts: Date.now(),
        });
        return;
      }

      const p = room.players.find((x) => x.id === ref.playerId);
      if (!p) return;

      // Anti-flood: max 4 messages per 5s
      const now = Date.now();
      p.chatTimestamps = p.chatTimestamps.filter((t) => now - t < 5000);
      if (p.chatTimestamps.length >= 4) {
        socket.emit('toast', 'Не флудите: максимум 4 сообщения за 5 секунд.');
        return;
      }
      p.chatTimestamps.push(now);

      let channel: ChatMessage['channel'] = payload?.channel ?? 'proximity';
      // Enforce strict channel privacy
      if (p.status === 'DEAD' || p.status === 'EXILED') {
        channel = 'dead';
      } else if (channel === 'infected' && p.faction !== 'INFECTED') {
        channel = 'proximity';
      } else if (
        (channel === 'radio1' || channel === 'radio2' || channel === 'radio3') &&
        !p.inventory.includes('walkie_talkie')
      ) {
        channel = 'proximity';
      }

      const msg: ChatMessage = {
        id: crypto.randomUUID(),
        channel,
        senderId: p.id,
        senderName: p.name,
        text,
        ts: now,
      };

      if (channel === 'proximity') {
        p.speechBubble = { text, expiresAt: now + 5000, kind: 'normal' };
        if (room.phase === 'DAY') {
          room.dayChatMemory.push({ name: p.name, text });
          if (room.dayChatMemory.length > DAY_CHAT_MEMORY_LIMIT) room.dayChatMemory.shift();
        }
      } else if (channel.startsWith('radio')) {
        p.speechBubble = { text: `[${channel.toUpperCase()}] ${text}`, expiresAt: now + 4500, kind: 'radio' };
      }

      emitChatToAuthorized(io, room, msg, p);
    });

    socket.on('host:next_phase', () => {
      const ref = socketToRoom.get(socket.id);
      if (!ref || ref.isSpectator) return;
      const room = rooms.get(ref.roomCode);
      if (!room || room.hostId !== ref.playerId || room.phase === 'LOBBY' || room.phase === 'ENDED') return;
      advancePhase(io, room);
    });

    socket.on('disconnect', () => {
      const ref = socketToRoom.get(socket.id);
      if (!ref) return;
      socketToRoom.delete(socket.id);

      const room = rooms.get(ref.roomCode);
      if (!room) return;

      if (ref.isSpectator) {
        room.spectators.delete(ref.playerId);
        stopRoomIfEmpty(room);
        return;
      }

      const p = room.players.find((x) => x.id === ref.playerId);
      if (!p) return;

      p.connected = false;
      p.socketId = null;
      p.disconnectedAt = Date.now();
      p.inputDx = 0;
      p.inputDy = 0;

      // Host migration
      if (room.hostId === p.id) {
        const nextHost = room.players.find((x) => !x.isBot && x.connected);
        if (nextHost) {
          p.isHost = false;
          nextHost.isHost = true;
          room.hostId = nextHost.id;
          addSystemMessage(io, room, `Новый хост комнаты: ${nextHost.name}`);
        }
      }

      room.dirtySnapshot = true;
      broadcastSnapshot(io, room);
      stopRoomIfEmpty(room);
    });
  });
}
