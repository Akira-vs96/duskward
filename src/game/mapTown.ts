import { BuildingId, RoomSizePreset } from './types';

export const MAP_BASE_WIDTH = 1344;
export const MAP_BASE_HEIGHT = 756;
export const WORLD_SCALE = 2;
export const WORLD_WIDTH = MAP_BASE_WIDTH * WORLD_SCALE; // 2688
export const WORLD_HEIGHT = MAP_BASE_HEIGHT * WORLD_SCALE; // 1512

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface BuildingDef {
  id: BuildingId;
  name: string;
  shortName: string;
  bounds: Rect;
  interior: Rect;
  door: { x: number; y: number; w: number; h: number };
  spawnPoint: { x: number; y: number };
  outsidePoint: { x: number; y: number };
  talismanPos: { x: number; y: number };
  baseBeds: number;
  minPreset: RoomSizePreset;
}

export interface InteractableDef {
  id: string;
  kind: 'generator' | 'radio' | 'council' | 'kitchen' | 'medbay' | 'jail' | 'farway_tree' | 'talisman';
  label: string;
  x: number;
  y: number;
  radius: number;
  buildingId: BuildingId | null;
}

export const BUILDINGS: Record<BuildingId, BuildingDef> = {
  colony_house: {
    id: 'colony_house',
    name: 'Дом Колонии',
    shortName: 'Колония',
    bounds: { x: 1024, y: 476, w: 640, h: 520 },
    interior: { x: 1068, y: 552, w: 552, h: 392 },
    door: { x: 1300, y: 940, w: 88, h: 68 },
    spawnPoint: { x: 1344, y: 760 },
    outsidePoint: { x: 1344, y: 1052 },
    talismanPos: { x: 1344, y: 580 },
    baseBeds: 10,
    minPreset: 'small',
  },
  sheriff_station: {
    id: 'sheriff_station',
    name: 'Участок Шерифа',
    shortName: 'Участок',
    bounds: { x: 520, y: 300, w: 432, h: 348 },
    interior: { x: 558, y: 364, w: 356, h: 238 },
    door: { x: 668, y: 598, w: 72, h: 60 },
    spawnPoint: { x: 700, y: 510 },
    outsidePoint: { x: 704, y: 696 },
    talismanPos: { x: 616, y: 396 },
    baseBeds: 6,
    minPreset: 'medium',
  },
  diner: {
    id: 'diner',
    name: 'Закусочная',
    shortName: 'Закусочная',
    bounds: { x: 520, y: 828, w: 432, h: 336 },
    interior: { x: 558, y: 882, w: 356, h: 244 },
    door: { x: 716, y: 1120, w: 72, h: 54 },
    spawnPoint: { x: 730, y: 1000 },
    outsidePoint: { x: 752, y: 1214 },
    talismanPos: { x: 620, y: 906 },
    baseBeds: 6,
    minPreset: 'medium',
  },
  clinic: {
    id: 'clinic',
    name: 'Медпункт',
    shortName: 'Медпункт',
    bounds: { x: 1828, y: 320, w: 428, h: 328 },
    interior: { x: 1864, y: 380, w: 356, h: 224 },
    door: { x: 2002, y: 598, w: 72, h: 60 },
    spawnPoint: { x: 2036, y: 506 },
    outsidePoint: { x: 2038, y: 696 },
    talismanPos: { x: 1906, y: 408 },
    baseBeds: 6,
    minPreset: 'full',
  },
  generator_depot: {
    id: 'generator_depot',
    name: 'Генераторная и Радиовышка',
    shortName: 'Генератор',
    bounds: { x: 1748, y: 820, w: 508, h: 364 },
    interior: { x: 1784, y: 878, w: 436, h: 266 },
    door: { x: 1962, y: 1138, w: 92, h: 58 },
    spawnPoint: { x: 2008, y: 1044 },
    outsidePoint: { x: 2008, y: 1236 },
    talismanPos: { x: 1830, y: 912 },
    baseBeds: 4,
    minPreset: 'small',
  },
};

export const BUILDING_LIST: BuildingDef[] = Object.values(BUILDINGS);

export const FARWAY_TREE = {
  x: 132,
  y: 784,
  radius: 76,
};

export const JAIL_CELL_POINT = { x: 846, y: 446 };

export const ROAD_LOOP = {
  minX: 296,
  maxX: 2396,
  minY: 188,
  maxY: 1316,
};

export const INTERACTABLES: InteractableDef[] = [
  { id: 'int_generator', kind: 'generator', label: 'Генератор', x: 1886, y: 980, radius: 96, buildingId: 'generator_depot' },
  { id: 'int_radio', kind: 'radio', label: 'Радиовышка SOS', x: 2132, y: 954, radius: 96, buildingId: 'generator_depot' },
  { id: 'int_council', kind: 'council', label: 'Стол Совета', x: 1344, y: 632, radius: 105, buildingId: 'colony_house' },
  { id: 'int_kitchen', kind: 'kitchen', label: 'Кухня Закусочной', x: 742, y: 930, radius: 88, buildingId: 'diner' },
  { id: 'int_medbay', kind: 'medbay', label: 'Койки Медпункта', x: 2088, y: 468, radius: 92, buildingId: 'clinic' },
  { id: 'int_jail', kind: 'jail', label: 'Карцер', x: 846, y: 446, radius: 76, buildingId: 'sheriff_station' },
  { id: 'int_farway', kind: 'farway_tree', label: 'Далёкое дерево', x: FARWAY_TREE.x, y: FARWAY_TREE.y, radius: 84, buildingId: null },
  ...BUILDING_LIST.map((b) => ({
    id: `int_talisman_${b.id}`,
    kind: 'talisman' as const,
    label: `Талисман (${b.shortName})`,
    x: b.talismanPos.x,
    y: b.talismanPos.y,
    radius: 72,
    buildingId: b.id,
  })),
];

export const LOOT_SPAWN_POINTS: Array<{ x: number; y: number; buildingId: BuildingId | null }> = [
  // Colony house
  { x: 1126, y: 620, buildingId: 'colony_house' },
  { x: 1554, y: 620, buildingId: 'colony_house' },
  { x: 1130, y: 862, buildingId: 'colony_house' },
  { x: 1550, y: 862, buildingId: 'colony_house' },
  // Sheriff station
  { x: 604, y: 486, buildingId: 'sheriff_station' },
  { x: 762, y: 420, buildingId: 'sheriff_station' },
  // Diner
  { x: 610, y: 1054, buildingId: 'diner' },
  { x: 844, y: 1020, buildingId: 'diner' },
  { x: 844, y: 920, buildingId: 'diner' },
  // Clinic
  { x: 1924, y: 540, buildingId: 'clinic' },
  { x: 2152, y: 540, buildingId: 'clinic' },
  { x: 1954, y: 430, buildingId: 'clinic' },
  // Generator depot
  { x: 1836, y: 1096, buildingId: 'generator_depot' },
  { x: 2130, y: 1096, buildingId: 'generator_depot' },
  // Yard & Forest
  { x: 1344, y: 1136, buildingId: null },
  { x: 1020, y: 1120, buildingId: null },
  { x: 1680, y: 1120, buildingId: null },
  { x: 1010, y: 400, buildingId: null },
  { x: 1680, y: 400, buildingId: null },
  { x: 1344, y: 310, buildingId: null },
  { x: 380, y: 740, buildingId: null },
  { x: 2300, y: 740, buildingId: null },
  { x: 390, y: 1210, buildingId: null },
  { x: 2300, y: 1210, buildingId: null },
];

export const ENTITY_SPAWN_RING: Array<{ x: number; y: number }> = [
  { x: 340, y: 240 },
  { x: 2340, y: 240 },
  { x: 340, y: 1260 },
  { x: 2340, y: 1260 },
  { x: 1344, y: 160 },
  { x: 1344, y: 1350 },
  { x: 220, y: 750 },
  { x: 2460, y: 750 },
];

export function isBuildingActiveForPreset(buildingId: BuildingId, preset: RoomSizePreset): boolean {
  if (preset === 'full') return true;
  if (preset === 'medium') {
    return (
      buildingId === 'colony_house' ||
      buildingId === 'sheriff_station' ||
      buildingId === 'diner' ||
      buildingId === 'generator_depot'
    );
  }
  // small: Colony House + yard + Generator/Radio
  return buildingId === 'colony_house' || buildingId === 'generator_depot';
}

export function getScaledBedCapacity(buildingId: BuildingId, playerCount: number): number {
  const base = BUILDINGS[buildingId].baseBeds;
  if (playerCount <= 8 && buildingId === 'colony_house') return Math.max(playerCount, 8);
  if (playerCount <= 16) return base + 2;
  return base + 2;
}

export function getBuildingAt(x: number, y: number): BuildingId | null {
  for (const b of BUILDING_LIST) {
    if (
      x >= b.interior.x &&
      x <= b.interior.x + b.interior.w &&
      y >= b.interior.y &&
      y <= b.interior.y + b.interior.h
    ) {
      return b.id;
    }
  }
  return null;
}

export function pointInRect(x: number, y: number, r: Rect): boolean {
  return x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h;
}

const WALL_THICKNESS = 22;

export function resolveWorldMovement(
  prevX: number,
  prevY: number,
  nextX: number,
  nextY: number,
  doorState: Record<BuildingId, { open: boolean; locked: boolean }>,
  ignoreDoors = false
): { x: number; y: number; wrapped: boolean } {
  let x = Number.isFinite(nextX) ? nextX : prevX;
  let y = Number.isFinite(nextY) ? nextY : prevY;
  let wrapped = false;

  // Looped road wrap-around (edges of the town map)
  const pad = 40;
  if (x < pad) {
    x = WORLD_WIDTH - pad - 12;
    wrapped = true;
  } else if (x > WORLD_WIDTH - pad) {
    x = pad + 12;
    wrapped = true;
  }
  if (y < pad) {
    y = WORLD_HEIGHT - pad - 12;
    wrapped = true;
  } else if (y > WORLD_HEIGHT - pad) {
    y = pad + 12;
    wrapped = true;
  }

  // Building perimeter wall collision with doorway openings
  for (const b of BUILDING_LIST) {
    const insidePrev = pointInRect(prevX, prevY, b.interior);
    const inDoorPrev = pointInRect(prevX, prevY, b.door);
    const inDoorNext = pointInRect(x, y, b.door);
    const doorAllowed = ignoreDoors || doorState[b.id]?.open !== false;

    const topWall: Rect = { x: b.bounds.x, y: b.bounds.y, w: b.bounds.w, h: b.interior.y - b.bounds.y };
    const leftWall: Rect = { x: b.bounds.x, y: b.bounds.y, w: b.interior.x - b.bounds.x, h: b.bounds.h };
    const rightWall: Rect = {
      x: b.interior.x + b.interior.w,
      y: b.bounds.y,
      w: b.bounds.x + b.bounds.w - (b.interior.x + b.interior.w),
      h: b.bounds.h,
    };
    const bottomLeft: Rect = {
      x: b.bounds.x,
      y: b.interior.y + b.interior.h,
      w: Math.max(0, b.door.x - b.bounds.x),
      h: WALL_THICKNESS + 36,
    };
    const bottomRight: Rect = {
      x: b.door.x + b.door.w,
      y: b.interior.y + b.interior.h,
      w: Math.max(0, b.bounds.x + b.bounds.w - (b.door.x + b.door.w)),
      h: WALL_THICKNESS + 36,
    };

    const hitsSolid =
      pointInRect(x, y, topWall) ||
      pointInRect(x, y, leftWall) ||
      pointInRect(x, y, rightWall) ||
      pointInRect(x, y, bottomLeft) ||
      pointInRect(x, y, bottomRight);

    if (hitsSolid) {
      // Allow sliding on one axis
      const onlyX =
        !pointInRect(x, prevY, topWall) &&
        !pointInRect(x, prevY, leftWall) &&
        !pointInRect(x, prevY, rightWall) &&
        !pointInRect(x, prevY, bottomLeft) &&
        !pointInRect(x, prevY, bottomRight);
      const onlyY =
        !pointInRect(prevX, y, topWall) &&
        !pointInRect(prevX, y, leftWall) &&
        !pointInRect(prevX, y, rightWall) &&
        !pointInRect(prevX, y, bottomLeft) &&
        !pointInRect(prevX, y, bottomRight);

      if (onlyX) {
        y = prevY;
      } else if (onlyY) {
        x = prevX;
      } else {
        x = prevX;
        y = prevY;
      }
    }

    // Closed door check
    if (!doorAllowed && ((inDoorNext && !inDoorPrev) || (insidePrev !== pointInRect(x, y, b.interior) && !inDoorPrev))) {
      x = prevX;
      y = prevY;
    }
  }

  return { x: Math.round(x), y: Math.round(y), wrapped };
}

export function pushOutOfClosedDoor(x: number, y: number, buildingId: BuildingId): { x: number; y: number } {
  const b = BUILDINGS[buildingId];
  if (pointInRect(x, y, b.door)) {
    const midY = b.interior.y + b.interior.h;
    if (y <= midY) {
      return { x: b.door.x + b.door.w / 2, y: b.interior.y + b.interior.h - 24 };
    }
    return { x: b.outsidePoint.x, y: b.outsidePoint.y };
  }
  return { x, y };
}

export function getSafeTeleportDestination(preset: RoomSizePreset): { x: number; y: number; label: string; buildingId: BuildingId | null } {
  const candidates: Array<{ x: number; y: number; label: string; buildingId: BuildingId | null }> = BUILDING_LIST.filter((b) =>
    isBuildingActiveForPreset(b.id, preset)
  ).map((b) => ({
    x: b.spawnPoint.x + Math.floor((Math.random() - 0.5) * 80),
    y: b.spawnPoint.y + Math.floor((Math.random() - 0.5) * 40),
    label: b.name,
    buildingId: b.id,
  }));

  candidates.push(
    { x: 1344, y: 1180, label: 'Двор Дома Колонии', buildingId: null },
    { x: 400, y: 760, label: 'Лесная тропа у Дерева', buildingId: null },
    { x: 2280, y: 760, label: 'Восточная дорога', buildingId: null }
  );

  return candidates[Math.floor(Math.random() * candidates.length)];
}
