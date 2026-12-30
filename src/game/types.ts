export type RoomSizePreset = 'small' | 'medium' | 'full';

export type Phase =
  | 'LOBBY'
  | 'DAY'
  | 'COUNCIL_NOMINATE'
  | 'COUNCIL_DEFEND'
  | 'COUNCIL_VOTE'
  | 'NIGHT'
  | 'DAWN'
  | 'ENDED';

export type Faction = 'SURVIVOR' | 'INFECTED' | 'PARANOID' | 'WITNESS';

export type PlayerStatus = 'ALIVE' | 'INJURED' | 'EXHAUSTED' | 'JAILED' | 'EXILED' | 'DEAD';

export type BuildingId =
  | 'colony_house'
  | 'sheriff_station'
  | 'diner'
  | 'clinic'
  | 'post_office'
  | 'motel'
  | 'house_road'
  | 'house_forest'
  | 'chapel'
  | 'generator_depot';

export type NightAnomalyId =
  | 'BLOOD_MOON'
  | 'WHISPERING_FOG'
  | 'GENERATOR_GLITCH'
  | 'FARWAY_OPEN'
  | 'DOUBLE_KNOCK';

export type ProfessionCategory =
  | 'Медицина'
  | 'Инженерия'
  | 'Защита'
  | 'Выживание'
  | 'Быт и Социум'
  | 'Серые и Особые';

export type SpritePack = 1 | 2 | 3;

export interface ProfessionDef {
  id: string;
  name: string;
  category: ProfessionCategory;
  shortAbility: string;
  abilityId: string;
  spritePack: SpritePack;
  spriteRow: number; // 0..5
  color: string;
}

export type ItemCategory = 'protection' | 'light_comms' | 'repair_quest' | 'survival';

export interface ItemDef {
  id: string;
  name: string;
  shortDesc: string;
  category: ItemCategory;
  usable: boolean;
  consumable: boolean;
}

export type DossierFieldKey =
  | 'profession'
  | 'skill'
  | 'phobia'
  | 'secret'
  | 'hobbyLuggage'
  | 'ageHealth'
  | 'dayHistory';

export interface BunkerDossier {
  profession: string;
  professionId: string;
  skill: string;
  phobia: string;
  phobiaId: string;
  secret: string;
  hobbyLuggage: string;
  hobbyItemId: string;
  age: number;
  healthText: string;
  dayHistory: string[];
  revealedFields: Record<DossierFieldKey, boolean>;
}

export interface RoomSettings {
  preset: RoomSizePreset;
  maxPlayers: number;
  fastMode: boolean;
  neutralsOn: boolean;
  exileCount: 1 | 2;
}

export interface PublicPlayerSnapshot {
  idx: number;
  id: string;
  name: string;
  isBot: boolean;
  isHost: boolean;
  connected: boolean;
  x: number;
  y: number;
  dir: number; // 0:down 1:up 2:left 3:right
  moving: boolean;
  status: PlayerStatus;
  currentBuilding: BuildingId | null;
  spritePack: SpritePack;
  spriteRow: number;
  badgeColor: string;
  revealedProfession?: string;
  revealedDossier: Partial<{
    profession: string;
    skill: string;
    phobia: string;
    secret: string;
    hobbyLuggage: string;
    hobbyItemId: string;
    ageHealth: string;
    dayHistory: string[];
  }>;
  revealedCount: number;
  hasWalkie: boolean;
  radioChannel: number;
  flashlightOn: boolean;
  isNominated: boolean;
  nominationVotes: number;
  voteCount: number;
  hasVoted: boolean;
  usedAbilityThisCycle: boolean;
  speechBubble?: { text: string; expiresAt: number; kind?: 'normal' | 'radio' | 'entity' };
  lastRoomTag?: string;
}

export interface SelfPlayerPrivate {
  id: string;
  idx: number;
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
  abilityCooldownUntil: number;
  abilityUsedToday: boolean;
  abilityUsedMatch: boolean;
  infectedPeers: Array<{ id: string; name: string }>;
  witnessClue?: { names: [string, string]; ids: [string, string] };
  tornMapCount: number;
  paranoidEscaped: boolean;
  whispered: boolean;
  radioChannel: number;
  flashlightOn: boolean;
  isSpectator: boolean;
  footprintTargets?: Array<{ x: number; y: number; ts: number }>;
  brokenCables?: Array<{ x: number; y: number }>;
}

export interface BuildingRuntimeState {
  id: BuildingId;
  name: string;
  active: boolean;
  talismanActive: boolean;
  talismanReinforced: boolean;
  talismanProgress: number; // 0..100 (break progress)
  barricades: number;
  maxBarricades: number;
  doorLocked: boolean;
  doorOpen: boolean;
  bedCapacity: number;
  occupantsCount: number;
  breached: boolean;
  knocking: boolean;
  lightsOn: boolean;
}

export interface LootNodeState {
  id: string;
  x: number;
  y: number;
  itemId: string;
  buildingId: BuildingId | null;
  picked: boolean;
}

export interface EntityRuntimeState {
  id: string;
  x: number;
  y: number;
  dir: number;
  spriteCol: number; // 0..5
  shadowForm: boolean;
  glitchOverlay: boolean;
  targetBuilding: BuildingId | null;
  knocking: boolean;
  speechBubble?: { text: string; expiresAt: number };
}

export interface TrapState {
  id: string;
  x: number;
  y: number;
  ownerId: string;
  triggered: boolean;
}

export interface ChatMessage {
  id: string;
  channel: 'proximity' | 'radio1' | 'radio2' | 'radio3' | 'infected' | 'dead' | 'system';
  senderId: string;
  senderName: string;
  text: string;
  ts: number;
  distorted?: boolean;
}

export interface DawnReport {
  day: number;
  diedNames: string[];
  savedNames: string[];
  exiledNames: string[];
  brokenWindows: number;
  talismanBrokenBuildings: string[];
  foodShortage: boolean;
  genProgress: number;
  radioProgress: number;
  anomalyName?: string;
  notes: string[];
}

export interface RoomStateSnapshot {
  code: string;
  settings: RoomSettings;
  phase: Phase;
  phaseEndsAt: number;
  day: number;
  hostId: string;
  generatorProgress: number; // 0..100
  radioProgress: number; // 0..100
  cablesCut: boolean;
  foodStock: number;
  foodNeeded: number;
  totalBeds: number;
  sirenActive: boolean;
  nightAnomaly: { id: NightAnomalyId; name: string; desc: string } | null;
  farwayTreeOpen: boolean;
  buildings: BuildingRuntimeState[];
  lootNodes: LootNodeState[];
  traps: TrapState[];
  entities: EntityRuntimeState[];
  players: PublicPlayerSnapshot[];
  nominees: string[];
  councilLog: string[];
  dawnReport: DawnReport | null;
  winner: {
    faction: 'SURVIVOR' | 'INFECTED' | 'PARANOID' | 'NONE';
    title: string;
    reason: string;
  } | null;
  self: SelfPlayerPrivate | null;
  spectatorCount: number;
}

// Compact position delta: [playerIdx, x, y, dir, flags]
// flags bitmask: 1=moving, 2=flashlightOn, 4=whispered, 8=dead/exiled, 16=jailed
export type PositionDelta = [number, number, number, number, number];

export interface DeltaPacket {
  t: number;
  p: PositionDelta[];
  e?: Array<[number, number, number, number]>; // [entityIdx, x, y, flags]
}
