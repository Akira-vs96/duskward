import { BuildingId, RoomSizePreset } from './types';

export const TILE_SIZE = 32;
export const MAP_COLS = 100;
export const MAP_ROWS = 75;
export const WORLD_WIDTH = MAP_COLS * TILE_SIZE; // 3200
export const WORLD_HEIGHT = MAP_ROWS * TILE_SIZE; // 2400
export const PLAYER_RADIUS = 11;

export type TileKind =
  | 'grass'
  | 'grass_alt'
  | 'dirt'
  | 'road'
  | 'plaza'
  | 'wood_floor'
  | 'checker_floor'
  | 'clinic_floor'
  | 'concrete_floor'
  | 'wall_brick'
  | 'wall_stone'
  | 'window_glass'
  | 'window_boarded'
  | 'door_open'
  | 'jail_bars'
  | 'fence'
  | 'tree_pine'
  | 'tree_leaf'
  | 'farway_tree'
  | 'bunk_bed'
  | 'hospital_bed'
  | 'counter'
  | 'crate'
  | 'generator'
  | 'radio_tower';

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
  tileBounds: { tx: number; ty: number; tw: number; th: number };
  bounds: Rect;
  interior: Rect;
  door: Rect;
  doors: Rect[];
  spawnPoint: { x: number; y: number };
  outsidePoint: { x: number; y: number };
  talismanPos: { x: number; y: number };
  baseBeds: number;
  minPreset: RoomSizePreset;
  floorTile: TileKind;
  wallTile: TileKind;
  spawnPoints?: Array<{ x: number; y: number }>;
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

function tileRect(tx: number, ty: number, tw: number, th: number): Rect {
  return {
    x: tx * TILE_SIZE,
    y: ty * TILE_SIZE,
    w: tw * TILE_SIZE,
    h: th * TILE_SIZE,
  };
}

function tileCenter(tx: number, ty: number): { x: number; y: number } {
  return { x: tx * TILE_SIZE + TILE_SIZE / 2, y: ty * TILE_SIZE + TILE_SIZE / 2 };
}

function makeBuilding(def: {
  id: BuildingId;
  name: string;
  shortName: string;
  tx: number;
  ty: number;
  tw: number;
  th: number;
  doorTiles: Array<{ tx: number; ty: number; tw: number; th: number }>;
  outsidePoint: { x: number; y: number };
  talismanTile: { tx: number; ty: number };
  baseBeds: number;
  minPreset: RoomSizePreset;
  floorTile: TileKind;
  wallTile: TileKind;
  spawnTiles?: Array<{ tx: number; ty: number }>;
}): BuildingDef {
  const bounds = tileRect(def.tx, def.ty, def.tw, def.th);
  const interior = tileRect(def.tx + 1, def.ty + 1, def.tw - 2, def.th - 2);
  const doors = def.doorTiles.map((d) => tileRect(d.tx, d.ty, d.tw, d.th));
  const spawnPoints = def.spawnTiles?.map((s) => tileCenter(s.tx, s.ty));
  const defaultSpawn = spawnPoints?.[0] ?? {
    x: Math.round(interior.x + interior.w / 2),
    y: Math.round(interior.y + interior.h / 2),
  };
  return {
    id: def.id,
    name: def.name,
    shortName: def.shortName,
    tileBounds: { tx: def.tx, ty: def.ty, tw: def.tw, th: def.th },
    bounds,
    interior,
    door: doors[0],
    doors,
    spawnPoint: defaultSpawn,
    outsidePoint: def.outsidePoint,
    talismanPos: tileCenter(def.talismanTile.tx, def.talismanTile.ty),
    baseBeds: def.baseBeds,
    minPreset: def.minPreset,
    floorTile: def.floorTile,
    wallTile: def.wallTile,
    spawnPoints,
  };
}

export const BUILDINGS: Record<BuildingId, BuildingDef> = {
  colony_house: makeBuilding({
    id: 'colony_house',
    name: 'Дом Колонии',
    shortName: 'Колония',
    tx: 38,
    ty: 11,
    tw: 24,
    th: 13,
    doorTiles: [{ tx: 49, ty: 23, tw: 2, th: 1 }],
    outsidePoint: tileCenter(50, 25),
    talismanTile: { tx: 49, ty: 21 },
    baseBeds: 8,
    minPreset: 'small',
    floorTile: 'wood_floor',
    wallTile: 'wall_brick',
    spawnTiles: [
      { tx: 44, ty: 16 }, { tx: 47, ty: 16 }, { tx: 52, ty: 16 }, { tx: 55, ty: 16 },
      { tx: 45, ty: 19 }, { tx: 49, ty: 19 }, { tx: 54, ty: 19 },
    ],
  }),
  sheriff_station: makeBuilding({
    id: 'sheriff_station',
    name: 'Участок Шерифа',
    shortName: 'Участок',
    tx: 13,
    ty: 12,
    tw: 15,
    th: 11,
    doorTiles: [{ tx: 19, ty: 22, tw: 2, th: 1 }],
    outsidePoint: tileCenter(20, 24),
    talismanTile: { tx: 19, ty: 20 },
    baseBeds: 4,
    minPreset: 'small',
    floorTile: 'concrete_floor',
    wallTile: 'wall_stone',
    spawnTiles: [{ tx: 16, ty: 17 }, { tx: 19, ty: 17 }, { tx: 17, ty: 19 }],
  }),
  clinic: makeBuilding({
    id: 'clinic',
    name: 'Медпункт',
    shortName: 'Медпункт',
    tx: 72,
    ty: 12,
    tw: 15,
    th: 11,
    doorTiles: [{ tx: 78, ty: 22, tw: 2, th: 1 }],
    outsidePoint: tileCenter(79, 24),
    talismanTile: { tx: 78, ty: 20 },
    baseBeds: 4,
    minPreset: 'small',
    floorTile: 'clinic_floor',
    wallTile: 'wall_stone',
    spawnTiles: [{ tx: 76, ty: 17 }, { tx: 79, ty: 17 }, { tx: 82, ty: 17 }],
  }),
  diner: makeBuilding({
    id: 'diner',
    name: 'Закусочная',
    shortName: 'Закусочная',
    tx: 13,
    ty: 28,
    tw: 15,
    th: 10,
    doorTiles: [{ tx: 19, ty: 37, tw: 2, th: 1 }],
    outsidePoint: tileCenter(20, 39),
    talismanTile: { tx: 19, ty: 35 },
    baseBeds: 4,
    minPreset: 'small',
    floorTile: 'checker_floor',
    wallTile: 'wall_brick',
    spawnTiles: [{ tx: 16, ty: 33 }, { tx: 20, ty: 33 }, { tx: 24, ty: 33 }],
  }),
  chapel: makeBuilding({
    id: 'chapel',
    name: 'Часовня',
    shortName: 'Часовня',
    tx: 31,
    ty: 28,
    tw: 10,
    th: 10,
    doorTiles: [{ tx: 35, ty: 37, tw: 2, th: 1 }],
    outsidePoint: tileCenter(36, 39),
    talismanTile: { tx: 35, ty: 34 },
    baseBeds: 3,
    minPreset: 'medium',
    floorTile: 'wood_floor',
    wallTile: 'wall_stone',
    spawnTiles: [{ tx: 34, ty: 32 }, { tx: 37, ty: 32 }],
  }),
  house_road: makeBuilding({
    id: 'house_road',
    name: 'Дом у дороги',
    shortName: 'Дом №1',
    tx: 59,
    ty: 28,
    tw: 10,
    th: 10,
    doorTiles: [{ tx: 63, ty: 37, tw: 2, th: 1 }],
    outsidePoint: tileCenter(64, 39),
    talismanTile: { tx: 63, ty: 34 },
    baseBeds: 3,
    minPreset: 'medium',
    floorTile: 'wood_floor',
    wallTile: 'wall_brick',
    spawnTiles: [{ tx: 62, ty: 32 }, { tx: 65, ty: 32 }],
  }),
  post_office: makeBuilding({
    id: 'post_office',
    name: 'Почта и Радиоузел',
    shortName: 'Почта',
    tx: 72,
    ty: 28,
    tw: 13,
    th: 10,
    doorTiles: [{ tx: 77, ty: 37, tw: 2, th: 1 }],
    outsidePoint: tileCenter(78, 39),
    talismanTile: { tx: 77, ty: 34 },
    baseBeds: 3,
    minPreset: 'medium',
    floorTile: 'concrete_floor',
    wallTile: 'wall_brick',
    spawnTiles: [{ tx: 75, ty: 32 }, { tx: 79, ty: 32 }],
  }),
  motel: makeBuilding({
    id: 'motel',
    name: 'Мотель «Звёздная Магия»',
    shortName: 'Мотель',
    tx: 13,
    ty: 48,
    tw: 27,
    th: 12,
    doorTiles: [
      { tx: 17, ty: 48, tw: 2, th: 1 },
      { tx: 25, ty: 48, tw: 2, th: 1 },
      { tx: 34, ty: 48, tw: 2, th: 1 },
    ],
    outsidePoint: tileCenter(26, 46),
    talismanTile: { tx: 26, ty: 51 },
    baseBeds: 6,
    minPreset: 'full',
    floorTile: 'wood_floor',
    wallTile: 'wall_brick',
    spawnTiles: [
      { tx: 17, ty: 53 }, { tx: 19, ty: 56 },
      { tx: 25, ty: 53 }, { tx: 27, ty: 56 },
      { tx: 34, ty: 53 }, { tx: 36, ty: 56 },
    ],
  }),
  house_forest: makeBuilding({
    id: 'house_forest',
    name: 'Дом у леса',
    shortName: 'Дом №2',
    tx: 45,
    ty: 50,
    tw: 12,
    th: 11,
    doorTiles: [{ tx: 50, ty: 50, tw: 2, th: 1 }],
    outsidePoint: tileCenter(51, 48),
    talismanTile: { tx: 50, ty: 53 },
    baseBeds: 3,
    minPreset: 'full',
    floorTile: 'wood_floor',
    wallTile: 'wall_stone',
    spawnTiles: [{ tx: 48, ty: 55 }, { tx: 52, ty: 55 }],
  }),
  generator_depot: makeBuilding({
    id: 'generator_depot',
    name: 'Генераторная и Склад',
    shortName: 'Генератор',
    tx: 68,
    ty: 49,
    tw: 18,
    th: 12,
    doorTiles: [{ tx: 76, ty: 49, tw: 2, th: 1 }],
    outsidePoint: tileCenter(77, 47),
    talismanTile: { tx: 76, ty: 52 },
    baseBeds: 2,
    minPreset: 'small',
    floorTile: 'concrete_floor',
    wallTile: 'wall_stone',
    spawnTiles: [{ tx: 77, ty: 55 }, { tx: 81, ty: 55 }],
  }),
};

export const BUILDING_LIST: BuildingDef[] = Object.values(BUILDINGS);

export const FARWAY_TREE = {
  tx: 7,
  ty: 41,
  x: 7 * TILE_SIZE + TILE_SIZE / 2,
  y: 41 * TILE_SIZE + TILE_SIZE / 2,
  radius: 76,
};

export const GENERATOR_POS = tileCenter(73, 54);
export const RADIO_TOWER_POS = tileCenter(87, 32);
export const JAIL_CELL_POINT = tileCenter(24, 15);
export const COUNCIL_TABLE_POS = tileCenter(50, 15);

export const CENTRAL_SQUARE_SPAWNS: Array<{ x: number; y: number }> = [
  tileCenter(46, 39),
  tileCenter(50, 39),
  tileCenter(54, 39),
  tileCenter(46, 44),
  tileCenter(50, 44),
  tileCenter(54, 44),
];

export const ROAD_LOOP = {
  minX: 8 * TILE_SIZE,
  maxX: 91 * TILE_SIZE,
  minY: 7 * TILE_SIZE,
  maxY: 67 * TILE_SIZE,
};

export const HIGHWAY_WRAP_ROWS = { minTy: 40, maxTy: 43 };

export const TILE_GRID: TileKind[][] = Array.from({ length: MAP_ROWS }, () =>
  Array.from({ length: MAP_COLS }, () => 'grass')
);

export const SOLID_GRID: boolean[][] = Array.from({ length: MAP_ROWS }, () =>
  Array.from({ length: MAP_COLS }, () => false)
);

export const DOOR_TILE_MAP = new Map<string, BuildingId>();

function tileKey(tx: number, ty: number): string {
  return `${tx},${ty}`;
}

function setTile(tx: number, ty: number, kind: TileKind, solid: boolean) {
  if (tx < 0 || tx >= MAP_COLS || ty < 0 || ty >= MAP_ROWS) return;
  TILE_GRID[ty][tx] = kind;
  SOLID_GRID[ty][tx] = solid;
}

function fillTiles(tx: number, ty: number, tw: number, th: number, kind: TileKind, solid: boolean) {
  for (let y = ty; y < ty + th; y++) {
    for (let x = tx; x < tx + tw; x++) {
      setTile(x, y, kind, solid);
    }
  }
}

// Build static world map once on module load
(function buildTileMap() {
  // 1. Subtle grass variation
  for (let y = 0; y < MAP_ROWS; y++) {
    for (let x = 0; x < MAP_COLS; x++) {
      const hash = (x * 73856093) ^ (y * 19349663);
      if ((hash & 7) === 0) {
        TILE_GRID[y][x] = 'grass_alt';
      }
    }
  }

  // 2. Looping perimeter asphalt road & central crossroads
  fillTiles(8, 7, 84, 2, 'road', false); // North road
  fillTiles(8, 66, 84, 2, 'road', false); // South road
  fillTiles(8, 7, 2, 61, 'road', false); // West road
  fillTiles(90, 7, 2, 61, 'road', false); // East road
  fillTiles(0, 41, MAP_COLS, 2, 'road', false); // Looped east-west highway
  fillTiles(49, 24, 2, 26, 'road', false); // Central north-south road
  fillTiles(49, 61, 2, 6, 'road', false); // South connector to loop road

  // 3. Central Square plaza & dirt walkways
  fillTiles(43, 36, 14, 11, 'plaza', false);
  fillTiles(10, 24, 80, 2, 'dirt', false); // Walkway under Colony/Sheriff/Clinic
  fillTiles(10, 39, 34, 2, 'dirt', false); // West walkway
  fillTiles(56, 39, 34, 2, 'dirt', false); // East walkway
  fillTiles(13, 45, 27, 2, 'dirt', false); // Motel front walkway
  fillTiles(68, 46, 20, 2, 'dirt', false); // Generator yard walkway

  // 4. Dense outer forest border (solid trees), keeping Farway clearing & highway exits open
  for (let y = 0; y < MAP_ROWS; y++) {
    for (let x = 0; x < MAP_COLS; x++) {
      const onHighway = y >= HIGHWAY_WRAP_ROWS.minTy && y <= HIGHWAY_WRAP_ROWS.maxTy;
      const inFarwayClearing = x >= 4 && x <= 8 && y >= 39 && y <= 44;
      const isBorder = x < 6 || x > 93 || y < 5 || y > 69;
      if (isBorder && !onHighway && !inFarwayClearing) {
        const treeKind: TileKind = (x + y * 3) % 3 === 0 ? 'tree_leaf' : 'tree_pine';
        setTile(x, y, treeKind, true);
      }
    }
  }

  // Farway Tree clearing + landmark
  fillTiles(4, 39, 5, 5, 'dirt', false);
  setTile(FARWAY_TREE.tx, FARWAY_TREE.ty, 'farway_tree', true);

  // Decorative solid trees inside town corners (well clear of roads/doors)
  const extraTrees: Array<[number, number, TileKind]> = [
    [11, 10, 'tree_pine'], [29, 11, 'tree_leaf'], [33, 12, 'tree_pine'],
    [65, 11, 'tree_leaf'], [69, 10, 'tree_pine'], [88, 12, 'tree_pine'],
    [11, 43, 'tree_pine'], [39, 44, 'tree_leaf'], [61, 45, 'tree_pine'],
    [61, 56, 'tree_leaf'], [63, 60, 'tree_pine'], [42, 57, 'tree_pine'],
    [11, 62, 'tree_leaf'], [35, 63, 'tree_pine'], [87, 63, 'tree_leaf'],
  ];
  for (const [tx, ty, kind] of extraTrees) {
    setTile(tx, ty, kind, true);
  }

  // 5. Build all 10 buildings with solid perimeter walls, windows, and 2-tile doorways
  for (const b of BUILDING_LIST) {
    const { tx, ty, tw, th } = b.tileBounds;

    // Floor interior
    fillTiles(tx + 1, ty + 1, tw - 2, th - 2, b.floorTile, false);

    // Outer solid walls
    for (let x = tx; x < tx + tw; x++) {
      setTile(x, ty, b.wallTile, true);
      setTile(x, ty + th - 1, b.wallTile, true);
    }
    for (let y = ty; y < ty + th; y++) {
      setTile(tx, y, b.wallTile, true);
      setTile(tx + tw - 1, y, b.wallTile, true);
    }

    // Windows along north/south walls (strictly solid!)
    for (let x = tx + 2; x < tx + tw - 2; x += 3) {
      const winKind: TileKind = x % 2 === 0 ? 'window_glass' : 'window_boarded';
      setTile(x, ty, winKind, true);
      if (yIsSafeWindow(b, x, ty + th - 1)) {
        setTile(x, ty + th - 1, winKind, true);
      }
    }

    // Door openings (walkable when building doorOpen !== false)
    for (const d of b.doors) {
      const dtx = Math.floor(d.x / TILE_SIZE);
      const dty = Math.floor(d.y / TILE_SIZE);
      const dtw = Math.floor(d.w / TILE_SIZE);
      const dth = Math.floor(d.h / TILE_SIZE);
      for (let y = dty; y < dty + dth; y++) {
        for (let x = dtx; x < dtx + dtw; x++) {
          setTile(x, y, 'door_open', false);
          DOOR_TILE_MAP.set(tileKey(x, y), b.id);
        }
      }
    }
  }

  // 6. Specific building interiors & props (solid props positioned away from doors/spawns)
  // Colony House: Council Hall beds & crates
  setTile(40, 13, 'bunk_bed', true);
  setTile(42, 13, 'bunk_bed', true);
  setTile(57, 13, 'bunk_bed', true);
  setTile(59, 13, 'bunk_bed', true);
  setTile(40, 20, 'bunk_bed', true);
  setTile(59, 20, 'bunk_bed', true);
  setTile(49, 14, 'crate', true);
  setTile(50, 14, 'crate', true);

  // Sheriff Station: Jail cell with iron bars
  for (let x = 22; x <= 26; x++) setTile(x, 16, 'jail_bars', true);
  for (let y = 13; y <= 16; y++) setTile(22, y, 'jail_bars', true);
  setTile(15, 14, 'bunk_bed', true);
  setTile(15, 19, 'crate', true);

  // Clinic: hospital beds
  setTile(74, 14, 'hospital_bed', true);
  setTile(77, 14, 'hospital_bed', true);
  setTile(80, 14, 'hospital_bed', true);
  setTile(83, 14, 'hospital_bed', true);
  setTile(84, 19, 'crate', true);

  // Diner: counter & crates
  for (let x = 15; x <= 24; x++) setTile(x, 30, 'counter', true);
  setTile(25, 34, 'crate', true);

  // Chapel: pews/crates
  setTile(33, 30, 'crate', true);
  setTile(38, 30, 'crate', true);
  setTile(33, 34, 'bunk_bed', true);

  // House Road (#1)
  setTile(61, 30, 'bunk_bed', true);
  setTile(66, 30, 'crate', true);

  // Post Office + outside Radio Tower
  setTile(74, 30, 'counter', true);
  setTile(75, 30, 'counter', true);
  setTile(81, 30, 'crate', true);
  setTile(87, 32, 'radio_tower', true);
  fillTiles(85, 30, 5, 1, 'fence', true);
  fillTiles(85, 34, 5, 1, 'fence', true);
  setTile(89, 31, 'fence', true);
  setTile(89, 32, 'fence', true);
  setTile(89, 33, 'fence', true);

  // Motel "Starlight": 2 interior partition walls dividing into 3 separate rooms
  for (let y = 49; y < 59; y++) {
    setTile(22, y, 'wall_brick', true);
    setTile(30, y, 'wall_brick', true);
  }
  setTile(15, 57, 'bunk_bed', true);
  setTile(20, 57, 'bunk_bed', true);
  setTile(24, 57, 'bunk_bed', true);
  setTile(28, 57, 'bunk_bed', true);
  setTile(32, 57, 'bunk_bed', true);
  setTile(37, 57, 'bunk_bed', true);

  // House Forest (#2)
  setTile(47, 58, 'bunk_bed', true);
  setTile(54, 58, 'crate', true);

  // Generator Depot: Diesel generator + barbed-wire fence yard
  setTile(73, 54, 'generator', true);
  setTile(70, 52, 'crate', true);
  setTile(83, 52, 'crate', true);
  setTile(83, 57, 'bunk_bed', true);
  fillTiles(86, 51, 3, 1, 'fence', true);
  fillTiles(86, 59, 3, 1, 'fence', true);
  for (let y = 51; y <= 59; y++) setTile(88, y, 'fence', true);
})();

function yIsSafeWindow(b: BuildingDef, tx: number, ty: number): boolean {
  for (const d of b.doors) {
    const dtx = Math.floor(d.x / TILE_SIZE);
    const dty = Math.floor(d.y / TILE_SIZE);
    const dtw = Math.floor(d.w / TILE_SIZE);
    if (ty === dty && tx >= dtx - 1 && tx <= dtx + dtw) return false;
  }
  return true;
}

export const INTERACTABLES: InteractableDef[] = [
  { id: 'int_generator', kind: 'generator', label: 'Генератор', x: GENERATOR_POS.x, y: GENERATOR_POS.y, radius: 110, buildingId: 'generator_depot' },
  { id: 'int_radio', kind: 'radio', label: 'Радиовышка SOS', x: RADIO_TOWER_POS.x, y: RADIO_TOWER_POS.y, radius: 110, buildingId: 'post_office' },
  { id: 'int_council', kind: 'council', label: 'Стол Совета', x: COUNCIL_TABLE_POS.x, y: COUNCIL_TABLE_POS.y, radius: 105, buildingId: 'colony_house' },
  { id: 'int_kitchen', kind: 'kitchen', label: 'Кухня Закусочной', x: tileCenter(20, 31).x, y: tileCenter(20, 31).y, radius: 88, buildingId: 'diner' },
  { id: 'int_medbay', kind: 'medbay', label: 'Койки Медпункта', x: tileCenter(78, 16).x, y: tileCenter(78, 16).y, radius: 92, buildingId: 'clinic' },
  { id: 'int_jail', kind: 'jail', label: 'Карцер', x: JAIL_CELL_POINT.x, y: JAIL_CELL_POINT.y, radius: 76, buildingId: 'sheriff_station' },
  { id: 'int_farway', kind: 'farway_tree', label: 'Далёкое дерево', x: FARWAY_TREE.x, y: FARWAY_TREE.y, radius: 88, buildingId: null },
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

export const LOOT_SPAWN_POINTS: Array<{ x: number; y: number; buildingId: BuildingId | null; preferredItem?: string }> = [
  // Colony House
  { ...tileCenter(42, 18), buildingId: 'colony_house' },
  { ...tileCenter(57, 18), buildingId: 'colony_house' },
  { ...tileCenter(44, 21), buildingId: 'colony_house' },
  // Sheriff Station
  { ...tileCenter(16, 15), buildingId: 'sheriff_station' },
  { ...tileCenter(20, 15), buildingId: 'sheriff_station' },
  // Diner (food spawns)
  { ...tileCenter(16, 32), buildingId: 'diner', preferredItem: 'food_ration' },
  { ...tileCenter(23, 32), buildingId: 'diner', preferredItem: 'food_ration' },
  { ...tileCenter(18, 35), buildingId: 'diner' },
  // Clinic (medkit spawns)
  { ...tileCenter(75, 19), buildingId: 'clinic', preferredItem: 'medkit' },
  { ...tileCenter(81, 19), buildingId: 'clinic', preferredItem: 'bandage_roll' },
  // Post Office
  { ...tileCenter(76, 33), buildingId: 'post_office', preferredItem: 'radio_tube' },
  { ...tileCenter(80, 33), buildingId: 'post_office' },
  // Motel (3 rooms)
  { ...tileCenter(16, 52), buildingId: 'motel' },
  { ...tileCenter(26, 52), buildingId: 'motel' },
  { ...tileCenter(35, 52), buildingId: 'motel' },
  // Houses & Chapel
  { ...tileCenter(63, 33), buildingId: 'house_road' },
  { ...tileCenter(49, 56), buildingId: 'house_forest' },
  { ...tileCenter(35, 33), buildingId: 'chapel' },
  // Generator Depot
  { ...tileCenter(71, 56), buildingId: 'generator_depot', preferredItem: 'fuel_can' },
  { ...tileCenter(80, 56), buildingId: 'generator_depot', preferredItem: 'gear_part' },
  // Central Square & Roadways
  { ...tileCenter(45, 40), buildingId: null },
  { ...tileCenter(54, 40), buildingId: null },
  { ...tileCenter(47, 45), buildingId: null },
  { ...tileCenter(53, 45), buildingId: null },
  { ...tileCenter(30, 41), buildingId: null },
  { ...tileCenter(68, 41), buildingId: null },
];

export const ENTITY_SPAWN_RING: Array<{ x: number; y: number }> = [
  tileCenter(9, 8),
  tileCenter(90, 8),
  tileCenter(9, 66),
  tileCenter(90, 66),
  tileCenter(50, 7),
  tileCenter(50, 67),
  tileCenter(9, 34),
  tileCenter(90, 34),
];

export function isBuildingActiveForPreset(buildingId: BuildingId, preset: RoomSizePreset): boolean {
  if (preset === 'full') return true;
  if (preset === 'medium') {
    return buildingId !== 'motel' && buildingId !== 'house_forest';
  }
  // small: 5 core buildings so players still have a real town
  return (
    buildingId === 'colony_house' ||
    buildingId === 'sheriff_station' ||
    buildingId === 'diner' ||
    buildingId === 'clinic' ||
    buildingId === 'generator_depot'
  );
}

export function getScaledBedCapacity(buildingId: BuildingId, _playerCount: number): number {
  return BUILDINGS[buildingId].baseBeds;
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

export function isTileSolid(
  tx: number,
  ty: number,
  doorState?: Record<BuildingId, { open: boolean; locked: boolean }>,
  ignoreDoors = false
): boolean {
  if (ty < 0 || ty >= MAP_ROWS) return true;
  if (tx < 0 || tx >= MAP_COLS) {
    // Allow walking off west/east highway ends to wrap around
    return !(ty >= HIGHWAY_WRAP_ROWS.minTy && ty <= HIGHWAY_WRAP_ROWS.maxTy);
  }
  if (SOLID_GRID[ty][tx]) return true;
  if (!ignoreDoors && doorState) {
    const bid = DOOR_TILE_MAP.get(tileKey(tx, ty));
    if (bid && doorState[bid]?.open === false) {
      return true;
    }
  }
  return false;
}

function circleHitsSolidTile(
  cx: number,
  cy: number,
  radius: number,
  doorState?: Record<BuildingId, { open: boolean; locked: boolean }>,
  ignoreDoors = false
): boolean {
  const minTx = Math.floor((cx - radius) / TILE_SIZE);
  const maxTx = Math.floor((cx + radius) / TILE_SIZE);
  const minTy = Math.floor((cy - radius) / TILE_SIZE);
  const maxTy = Math.floor((cy + radius) / TILE_SIZE);
  const r2 = radius * radius;

  for (let ty = minTy; ty <= maxTy; ty++) {
    for (let tx = minTx; tx <= maxTx; tx++) {
      if (!isTileSolid(tx, ty, doorState, ignoreDoors)) continue;
      const rx = tx * TILE_SIZE;
      const ry = ty * TILE_SIZE;
      const closestX = Math.max(rx, Math.min(cx, rx + TILE_SIZE));
      const closestY = Math.max(ry, Math.min(cy, ry + TILE_SIZE));
      const dx = cx - closestX;
      const dy = cy - closestY;
      if (dx * dx + dy * dy < r2) {
        return true;
      }
    }
  }
  return false;
}

export function resolveWorldMovement(
  prevX: number,
  prevY: number,
  nextX: number,
  nextY: number,
  doorState: Record<BuildingId, { open: boolean; locked: boolean }>,
  ignoreDoors = false
): { x: number; y: number; wrapped: boolean } {
  let x = Number.isFinite(prevX) ? prevX : WORLD_WIDTH / 2;
  let y = Number.isFinite(prevY) ? prevY : WORLD_HEIGHT / 2;
  const targetX = Number.isFinite(nextX) ? nextX : x;
  const targetY = Number.isFinite(nextY) ? nextY : y;
  let wrapped = false;

  const totalDx = targetX - x;
  const totalDy = targetY - y;
  const dist = Math.hypot(totalDx, totalDy);
  const steps = Math.max(1, Math.ceil(dist / 8));
  const stepX = totalDx / steps;
  const stepY = totalDy / steps;

  for (let i = 0; i < steps; i++) {
    // Axis X resolution first
    const tryX = x + stepX;
    if (!circleHitsSolidTile(tryX, y, PLAYER_RADIUS, doorState, ignoreDoors)) {
      x = tryX;
    }

    // Axis Y resolution second
    const tryY = y + stepY;
    if (!circleHitsSolidTile(x, tryY, PLAYER_RADIUS, doorState, ignoreDoors)) {
      y = tryY;
    }

    // Looped highway wrap-around on east/west road exit
    const ty = Math.floor(y / TILE_SIZE);
    if (ty >= HIGHWAY_WRAP_ROWS.minTy && ty <= HIGHWAY_WRAP_ROWS.maxTy) {
      if (x < PLAYER_RADIUS) {
        x = WORLD_WIDTH - PLAYER_RADIUS - 16;
        wrapped = true;
      } else if (x > WORLD_WIDTH - PLAYER_RADIUS) {
        x = PLAYER_RADIUS + 16;
        wrapped = true;
      }
    }
  }

  return { x: Math.round(x), y: Math.round(y), wrapped };
}

export function pushOutOfClosedDoor(x: number, y: number, buildingId: BuildingId): { x: number; y: number } {
  const b = BUILDINGS[buildingId];
  for (const d of b.doors) {
    if (pointInRect(x, y, { x: d.x - 8, y: d.y - 8, w: d.w + 16, h: d.h + 16 })) {
      const centerDoorY = d.y + d.h / 2;
      const centerInteriorY = b.interior.y + b.interior.h / 2;
      const pushDir = centerInteriorY < centerDoorY ? -1 : 1;
      return {
        x: Math.round(d.x + d.w / 2),
        y: Math.round(centerDoorY + pushDir * 36),
      };
    }
  }
  return { x, y };
}

export function getDistributedSpawnPoint(
  idx: number,
  activeBuildings: BuildingId[]
): { x: number; y: number; buildingId: BuildingId | null } {
  const pool: Array<{ x: number; y: number; buildingId: BuildingId | null }> = [];
  for (const bid of activeBuildings) {
    const b = BUILDINGS[bid];
    const pts = b.spawnPoints?.length ? b.spawnPoints : [b.spawnPoint];
    for (const pt of pts) {
      pool.push({ x: pt.x, y: pt.y, buildingId: bid });
    }
  }
  for (const sq of CENTRAL_SQUARE_SPAWNS) {
    pool.push({ x: sq.x, y: sq.y, buildingId: null });
  }
  if (pool.length === 0) {
    return { x: BUILDINGS.colony_house.spawnPoint.x, y: BUILDINGS.colony_house.spawnPoint.y, buildingId: 'colony_house' };
  }
  return pool[idx % pool.length];
}

export function findGridPath(
  fromX: number,
  fromY: number,
  toX: number,
  toY: number,
  maxNodes = 1800
): Array<{ x: number; y: number }> {
  const startTx = Math.max(0, Math.min(MAP_COLS - 1, Math.floor(fromX / TILE_SIZE)));
  const startTy = Math.max(0, Math.min(MAP_ROWS - 1, Math.floor(fromY / TILE_SIZE)));
  const goalTx = Math.max(0, Math.min(MAP_COLS - 1, Math.floor(toX / TILE_SIZE)));
  const goalTy = Math.max(0, Math.min(MAP_ROWS - 1, Math.floor(toY / TILE_SIZE)));

  if (startTx === goalTx && startTy === goalTy) {
    return [{ x: toX, y: toY }];
  }

  const startIdx = startTy * MAP_COLS + startTx;
  const goalIdx = goalTy * MAP_COLS + goalTx;
  const gScore = new Float32Array(MAP_COLS * MAP_ROWS).fill(Infinity);
  const fScore = new Float32Array(MAP_COLS * MAP_ROWS).fill(Infinity);
  const cameFrom = new Int32Array(MAP_COLS * MAP_ROWS).fill(-1);
  const closed = new Uint8Array(MAP_COLS * MAP_ROWS);
  const inOpen = new Uint8Array(MAP_COLS * MAP_ROWS);
  const open: number[] = [startIdx];

  gScore[startIdx] = 0;
  fScore[startIdx] = Math.abs(goalTx - startTx) + Math.abs(goalTy - startTy);
  inOpen[startIdx] = 1;

  const dirs = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ];

  let expanded = 0;
  while (open.length > 0 && expanded < maxNodes) {
    expanded++;
    let bestPos = 0;
    let current = open[0];
    let bestF = fScore[current];
    for (let i = 1; i < open.length; i++) {
      const f = fScore[open[i]];
      if (f < bestF) {
        bestF = f;
        current = open[i];
        bestPos = i;
      }
    }

    if (current === goalIdx) {
      const raw: Array<{ x: number; y: number }> = [];
      let cur = current;
      while (cur !== -1 && cur !== startIdx) {
        const cx = cur % MAP_COLS;
        const cy = Math.floor(cur / MAP_COLS);
        raw.push(tileCenter(cx, cy));
        cur = cameFrom[cur];
      }
      raw.reverse();
      // Keep every other waypoint plus final destination for smoother movement
      const simplified: Array<{ x: number; y: number }> = [];
      for (let i = 0; i < raw.length; i++) {
        if (i % 2 === 0 || i === raw.length - 1) simplified.push(raw[i]);
      }
      return simplified.length > 0 ? simplified : [{ x: toX, y: toY }];
    }

    open.splice(bestPos, 1);
    inOpen[current] = 0;
    closed[current] = 1;

    const cx = current % MAP_COLS;
    const cy = Math.floor(current / MAP_COLS);

    for (const [dx, dy] of dirs) {
      const nx = cx + dx;
      const ny = cy + dy;
      if (nx < 0 || nx >= MAP_COLS || ny < 0 || ny >= MAP_ROWS) continue;
      const nIdx = ny * MAP_COLS + nx;
      if (closed[nIdx]) continue;
      if (nIdx !== goalIdx && SOLID_GRID[ny][nx]) continue;

      const tentativeG = gScore[current] + 1;
      if (tentativeG < gScore[nIdx]) {
        cameFrom[nIdx] = current;
        gScore[nIdx] = tentativeG;
        fScore[nIdx] = tentativeG + Math.abs(goalTx - nx) + Math.abs(goalTy - ny);
        if (!inOpen[nIdx]) {
          open.push(nIdx);
          inOpen[nIdx] = 1;
        }
      }
    }
  }

  return [{ x: toX, y: toY }];
}

export function getSafeTeleportDestination(preset: RoomSizePreset): { x: number; y: number; label: string; buildingId: BuildingId | null } {
  const candidates: Array<{ x: number; y: number; label: string; buildingId: BuildingId | null }> = BUILDING_LIST.filter((b) =>
    isBuildingActiveForPreset(b.id, preset)
  ).map((b) => ({
    x: b.spawnPoint.x,
    y: b.spawnPoint.y,
    label: b.name,
    buildingId: b.id,
  }));

  candidates.push(
    { ...tileCenter(50, 41), label: 'Центральная площадь', buildingId: null },
    { ...tileCenter(12, 41), label: 'Западная дорога', buildingId: null },
    { ...tileCenter(87, 41), label: 'Восточная дорога', buildingId: null }
  );

  return candidates[Math.floor(Math.random() * candidates.length)];
}
