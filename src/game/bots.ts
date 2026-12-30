import { BuildingId, Phase } from './types';
import {
  BUILDING_LIST,
  BUILDINGS,
  CENTRAL_SQUARE_SPAWNS,
  GENERATOR_POS,
  RADIO_TOWER_POS,
} from './mapTown';

const BOT_FIRST_NAMES = [
  'Артём', 'Ольга', 'Максим', 'Дарья', 'Кирилл', 'Елена', 'Иван', 'Анна',
  'Сергей', 'Наталья', 'Дмитрий', 'Мария', 'Павел', 'Юлия', 'Николай', 'Светлана',
  'Роман', 'Виктория', 'Андрей', 'Полина', 'Егор', 'Ксения', 'Тимур', 'Вера',
  'Владимир', 'Алина', 'Глеб', 'Ирина', 'Фёдор', 'Людмила',
];

const SURVIVOR_LINES = [
  'Я иду к Генератору, кто со мной?',
  'У кого есть канистра топлива или шестерня?',
  'Проверьте Талисман у входа!',
  'Слышал шаги со стороны леса...',
  'Давайте не расходиться по одному до заката.',
  'В Закусочной есть припасы, загляну туда.',
  'Кто видел, куда пошёл Шериф?',
  'Нам нужно довести радиовышку до 100%!',
  'Окно у Медпункта надо заколотить.',
  'На совете раскрою свой навык.',
  'В рации на 1 канале сильные помехи.',
  'Бежим в укрытия, скоро сирена!',
];

const INFECTED_BLUFF_LINES = [
  'Я только что чинил Генератор, всё чисто.',
  'Не верьте тем, кто сидит в Доме Колонии.',
  'Я видел подозрительное движение у Закусочной.',
  'У меня всё в порядке, давайте работать тише.',
];

export function pickBotName(usedNames: Set<string>, index: number): string {
  for (let i = 0; i < BOT_FIRST_NAMES.length; i++) {
    const candidate = BOT_FIRST_NAMES[(index + i) % BOT_FIRST_NAMES.length];
    if (!usedNames.has(candidate)) {
      usedNames.add(candidate);
      return candidate;
    }
  }
  const fallback = `Выживший-${index + 1}`;
  usedNames.add(fallback);
  return fallback;
}

export interface BotBrain {
  targetX: number;
  targetY: number;
  path: Array<{ x: number; y: number }>;
  lastProgressX: number;
  lastProgressY: number;
  lastProgressAt: number;
  nextDecisionAt: number;
  nextChatAt: number;
  preferredBuilding: BuildingId;
}

export function createBotBrain(seed: number, activeBuildings: BuildingId[]): BotBrain {
  const pickB = activeBuildings[seed % activeBuildings.length] ?? 'colony_house';
  const b = BUILDINGS[pickB];
  const pts = b.spawnPoints?.length ? b.spawnPoints : [b.spawnPoint];
  const pt = pts[seed % pts.length];
  const now = Date.now();
  return {
    targetX: pt.x,
    targetY: pt.y,
    path: [],
    lastProgressX: pt.x,
    lastProgressY: pt.y,
    lastProgressAt: now,
    nextDecisionAt: now + 1200 + Math.random() * 2500,
    nextChatAt: now + 5000 + Math.random() * 14000,
    preferredBuilding: pickB,
  };
}

export function pickBotLine(isInfected: boolean, phase: Phase): string | null {
  if (phase === 'NIGHT') {
    return Math.random() < 0.35 ? 'Тихо... кто-то стучит в окно.' : null;
  }
  if (phase !== 'DAY') return null;
  if (isInfected && Math.random() < 0.5) {
    return INFECTED_BLUFF_LINES[Math.floor(Math.random() * INFECTED_BLUFF_LINES.length)];
  }
  return SURVIVOR_LINES[Math.floor(Math.random() * SURVIVOR_LINES.length)];
}

export function chooseDayTarget(
  activeBuildings: BuildingId[],
  _isInfected: boolean
): { x: number; y: number; buildingId: BuildingId | null } {
  const roll = Math.random();
  if (roll < 0.25 && activeBuildings.includes('generator_depot')) {
    return {
      x: GENERATOR_POS.x + 64,
      y: GENERATOR_POS.y,
      buildingId: 'generator_depot',
    };
  }
  if (roll < 0.35) {
    return {
      x: RADIO_TOWER_POS.x - 110,
      y: RADIO_TOWER_POS.y,
      buildingId: null,
    };
  }
  if (roll < 0.8) {
    const bid = activeBuildings[Math.floor(Math.random() * activeBuildings.length)] ?? 'colony_house';
    const b = BUILDINGS[bid];
    const pts = b.spawnPoints?.length ? b.spawnPoints : [b.spawnPoint];
    const pt = pts[Math.floor(Math.random() * pts.length)];
    return {
      x: pt.x,
      y: pt.y,
      buildingId: bid,
    };
  }
  const sq = CENTRAL_SQUARE_SPAWNS[Math.floor(Math.random() * CENTRAL_SQUARE_SPAWNS.length)];
  return {
    x: sq.x,
    y: sq.y,
    buildingId: null,
  };
}

export function chooseNightShelter(activeBuildings: BuildingId[], preferred: BuildingId): { x: number; y: number; buildingId: BuildingId } {
  const bid = activeBuildings.includes(preferred) ? preferred : (activeBuildings[0] ?? BUILDING_LIST[0].id);
  const b = BUILDINGS[bid];
  const pts = b.spawnPoints?.length ? b.spawnPoints : [b.spawnPoint];
  const pt = pts[Math.floor(Math.random() * pts.length)];
  return {
    x: pt.x,
    y: pt.y,
    buildingId: bid,
  };
}
