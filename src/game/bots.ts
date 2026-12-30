import { BuildingId, Phase } from './types';
import { BUILDING_LIST, BUILDINGS } from './mapTown';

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
  nextDecisionAt: number;
  nextChatAt: number;
  preferredBuilding: BuildingId;
}

export function createBotBrain(seed: number, activeBuildings: BuildingId[]): BotBrain {
  const pickB = activeBuildings[seed % activeBuildings.length] ?? 'colony_house';
  const b = BUILDINGS[pickB];
  return {
    targetX: b.spawnPoint.x + Math.floor((Math.random() - 0.5) * 140),
    targetY: b.spawnPoint.y + Math.floor((Math.random() - 0.5) * 80),
    nextDecisionAt: Date.now() + 800 + Math.random() * 2500,
    nextChatAt: Date.now() + 5000 + Math.random() * 14000,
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
  isInfected: boolean
): { x: number; y: number; buildingId: BuildingId | null } {
  const roll = Math.random();
  if (roll < 0.35 && activeBuildings.includes('generator_depot')) {
    return {
      x: isInfected ? 1880 + (Math.random() - 0.5) * 80 : 1960 + (Math.random() - 0.5) * 180,
      y: 970 + (Math.random() - 0.5) * 80,
      buildingId: 'generator_depot',
    };
  }
  if (roll < 0.8) {
    const bid = activeBuildings[Math.floor(Math.random() * activeBuildings.length)] ?? 'colony_house';
    const b = BUILDINGS[bid];
    return {
      x: b.interior.x + 50 + Math.random() * Math.max(40, b.interior.w - 100),
      y: b.interior.y + 50 + Math.random() * Math.max(40, b.interior.h - 100),
      buildingId: bid,
    };
  }
  return {
    x: 700 + Math.random() * 1300,
    y: 660 + Math.random() * 520,
    buildingId: null,
  };
}

export function chooseNightShelter(activeBuildings: BuildingId[], preferred: BuildingId): { x: number; y: number; buildingId: BuildingId } {
  const bid = activeBuildings.includes(preferred) ? preferred : (activeBuildings[0] ?? BUILDING_LIST[0].id);
  const b = BUILDINGS[bid];
  return {
    x: b.interior.x + 60 + Math.random() * Math.max(40, b.interior.w - 120),
    y: b.interior.y + 60 + Math.random() * Math.max(40, b.interior.h - 120),
    buildingId: bid,
  };
}
