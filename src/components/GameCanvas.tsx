'use client';

import React, { useEffect, useRef } from 'react';
import {
  BUILDING_LIST,
  FARWAY_TREE,
  GENERATOR_POS,
  INTERACTABLES,
  MAP_COLS,
  MAP_ROWS,
  RADIO_TOWER_POS,
  TILE_GRID,
  TILE_SIZE,
  TileKind,
  WORLD_HEIGHT,
  WORLD_WIDTH,
} from '@/game/mapTown';
import type { DeltaPacket, RoomStateSnapshot } from '@/game/types';

interface GameCanvasProps {
  state: RoomStateSnapshot;
  deltaRef: React.MutableRefObject<DeltaPacket | null>;
  aimAngleRef: React.MutableRefObject<number>;
  onInteract: () => void;
  onToggleFlashlight: () => void;
}

interface SmoothPos {
  x: number;
  y: number;
  dir: number;
  flags: number;
}

const SPRITE_PACK_SRC: Record<number, string> = {
  1: '/assets/sprites_survivors_pack1.png',
  2: '/assets/sprites_survivors_pack2.png',
  3: '/assets/sprites_survivors_pack3.png',
};

// Zero-gutter 640x640 tileset (10x10 grid, strictly 64x64 per tile)
const TILE_PX = 64;

const TILE_CELL: Record<TileKind, [number, number]> = {
  grass: [0, 0],
  grass_alt: [0, 1],
  dirt: [0, 4],
  road: [1, 3],
  plaza: [1, 8],
  wood_floor: [2, 0],
  checker_floor: [3, 0],
  clinic_floor: [3, 5],
  concrete_floor: [1, 9],
  wall_brick: [4, 0],
  wall_stone: [4, 8],
  window_glass: [5, 5],
  window_boarded: [5, 4],
  door_open: [5, 3],
  jail_bars: [5, 8],
  fence: [8, 8],
  tree_pine: [8, 0],
  tree_leaf: [8, 1],
  farway_tree: [8, 4],
  bunk_bed: [6, 0],
  hospital_bed: [6, 1],
  counter: [6, 3],
  crate: [6, 7],
  generator: [7, 0],
  radio_tower: [7, 5],
};

const PROP_TILES = new Set<TileKind>([
  'bunk_bed',
  'hospital_bed',
  'counter',
  'crate',
  'generator',
  'radio_tower',
  'jail_bars',
  'fence',
  'tree_pine',
  'tree_leaf',
  'farway_tree',
]);

function drawCell(
  octx: CanvasRenderingContext2D,
  tileset: HTMLImageElement,
  row: number,
  col: number,
  dx: number,
  dy: number
) {
  const sx = col * TILE_PX;
  const sy = row * TILE_PX;
  octx.drawImage(
    tileset,
    sx,
    sy,
    TILE_PX,
    TILE_PX,
    Math.floor(dx),
    Math.floor(dy),
    TILE_SIZE,
    TILE_SIZE
  );
}

function getNeighborFloorCell(tx: number, ty: number): [number, number] {
  const offsets: Array<[number, number]> = [
    [-1, 0],
    [1, 0],
    [0, 1],
    [0, -1],
  ];
  for (const [ox, oy] of offsets) {
    const row = TILE_GRID[ty + oy];
    if (!row) continue;
    const t = row[tx + ox];
    if (t === 'wood_floor') return [2, (tx + ty) & 1];
    if (t === 'checker_floor') return TILE_CELL.checker_floor;
    if (t === 'clinic_floor') return TILE_CELL.clinic_floor;
    if (t === 'concrete_floor') return TILE_CELL.concrete_floor;
  }
  return [2, (tx + ty) & 1];
}

function isHorizontalRoad(ty: number): boolean {
  return ty === 7 || ty === 8 || ty === 41 || ty === 42 || ty === 66 || ty === 67;
}

function renderTilemapToOffscreen(tileset: HTMLImageElement): HTMLCanvasElement {
  const off = document.createElement('canvas');
  off.width = WORLD_WIDTH;
  off.height = WORLD_HEIGHT;
  const octx = off.getContext('2d');
  if (!octx) return off;

  octx.imageSmoothingEnabled = false;

  for (let ty = 0; ty < MAP_ROWS; ty++) {
    for (let tx = 0; tx < MAP_COLS; tx++) {
      const kind = TILE_GRID[ty][tx];
      const dx = tx * TILE_SIZE;
      const dy = ty * TILE_SIZE;
      const v = (tx * 31 + ty * 17) & 3;

      if (kind === 'grass' || kind === 'grass_alt') {
        drawCell(octx, tileset, 0, v, dx, dy);
        continue;
      }
      if (kind === 'dirt') {
        drawCell(octx, tileset, 0, 4 + v, dx, dy);
        continue;
      }
      if (kind === 'wood_floor') {
        drawCell(octx, tileset, 2, (tx + ty) & 1, dx, dy);
        continue;
      }
      if (kind === 'road') {
        drawCell(octx, tileset, 1, isHorizontalRoad(ty) ? 3 : 2, dx, dy);
        continue;
      }

      if (PROP_TILES.has(kind)) {
        if (kind === 'tree_pine' || kind === 'tree_leaf' || kind === 'fence' || kind === 'radio_tower') {
          drawCell(octx, tileset, 0, v, dx, dy);
        } else if (kind === 'farway_tree') {
          drawCell(octx, tileset, 0, 4 + v, dx, dy);
        } else {
          const [fr, fc] = getNeighborFloorCell(tx, ty);
          drawCell(octx, tileset, fr, fc, dx, dy);
        }
      }

      const [r, c] = TILE_CELL[kind];
      drawCell(octx, tileset, r, c, dx, dy);
    }
  }

  return off;
}

export function GameCanvas({
  state,
  deltaRef,
  aimAngleRef,
  onInteract,
  onToggleFlashlight,
}: GameCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const stateRef = useRef<RoomStateSnapshot>(state);
  const smoothPlayersRef = useRef<Map<number, SmoothPos>>(new Map());
  const smoothEntitiesRef = useRef<Map<number, { x: number; y: number; flags: number }>>(new Map());
  const camScreenRef = useRef<{ playerSx: number; playerSy: number }>({ playerSx: 500, playerSy: 300 });
  const assetsRef = useRef<{
    mapOffscreen?: HTMLCanvasElement;
    packs: Record<number, HTMLImageElement>;
    entities?: HTMLImageElement;
    icons: Record<string, HTMLImageElement>;
    loaded: boolean;
  }>({ packs: {}, icons: {}, loaded: false });

  stateRef.current = state;

  // Preload seamless 640x640 tileset, 3 survivor packs (512x768), entity sheet (768x384)
  useEffect(() => {
    const tileset = new Image();
    tileset.src = '/assets/tileset_town_expanded.png';
    tileset.onload = () => {
      assetsRef.current.mapOffscreen = renderTilemapToOffscreen(tileset);
      assetsRef.current.loaded = true;
    };

    ([1, 2, 3] as const).forEach((p) => {
      const img = new Image();
      img.src = SPRITE_PACK_SRC[p];
      assetsRef.current.packs[p] = img;
    });

    const entImg = new Image();
    entImg.src = '/assets/sprites_entities_expanded.png';
    assetsRef.current.entities = entImg;
  }, []);

  // Lazy-load loot item icons that appear on the map
  useEffect(() => {
    for (const node of state.lootNodes) {
      if (!assetsRef.current.icons[node.itemId]) {
        const img = new Image();
        img.src = `/assets/icons/${node.itemId}.png`;
        assetsRef.current.icons[node.itemId] = img;
      }
    }
  }, [state.lootNodes]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;
    let camX = WORLD_WIDTH / 2;
    let camY = WORLD_HEIGHT / 2;

    const handleResize = () => {
      const parent = canvas.parentElement;
      if (!parent) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = parent.clientWidth;
      const h = parent.clientHeight;
      canvas.width = Math.max(1, Math.floor(w * dpr));
      canvas.height = Math.max(1, Math.floor(h * dpr));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    handleResize();
    window.addEventListener('resize', handleResize);

    const draw = () => {
      const st = stateRef.current;
      const parent = canvas.parentElement;
      const viewW = parent?.clientWidth || 1000;
      const viewH = parent?.clientHeight || 600;

      // Ingest compact delta packet
      const delta = deltaRef.current;
      if (delta) {
        for (const [idx, x, y, dir, flags] of delta.p) {
          const prev = smoothPlayersRef.current.get(idx);
          if (!prev || Math.hypot(x - prev.x, y - prev.y) > 400) {
            smoothPlayersRef.current.set(idx, { x, y, dir, flags });
          } else {
            prev.x += (x - prev.x) * 0.28;
            prev.y += (y - prev.y) * 0.28;
            prev.dir = dir;
            prev.flags = flags;
          }
        }
        if (delta.e) {
          for (const [eidx, ex, ey, eflags] of delta.e) {
            const prev = smoothEntitiesRef.current.get(eidx);
            if (!prev) {
              smoothEntitiesRef.current.set(eidx, { x: ex, y: ey, flags: eflags });
            } else {
              prev.x += (ex - prev.x) * 0.22;
              prev.y += (ey - prev.y) * 0.22;
              prev.flags = eflags;
            }
          }
        }
      }

      // Camera target (self or town center)
      const selfPub = st.self ? st.players.find((p) => p.id === st.self?.id) : null;
      const selfSmooth = selfPub ? smoothPlayersRef.current.get(selfPub.idx) : null;
      const targetX = selfSmooth?.x ?? selfPub?.x ?? WORLD_WIDTH / 2;
      const targetY = selfSmooth?.y ?? selfPub?.y ?? WORLD_HEIGHT / 2;

      camX += (targetX - camX) * 0.14;
      camY += (targetY - camY) * 0.14;

      const halfW = viewW / 2;
      const halfH = viewH / 2;
      const clampedCamX =
        WORLD_WIDTH > viewW ? Math.max(halfW, Math.min(WORLD_WIDTH - halfW, camX)) : WORLD_WIDTH / 2;
      const clampedCamY =
        WORLD_HEIGHT > viewH ? Math.max(halfH, Math.min(WORLD_HEIGHT - halfH, camY)) : WORLD_HEIGHT / 2;

      const offsetX = Math.floor(halfW - clampedCamX);
      const offsetY = Math.floor(halfH - clampedCamY);

      camScreenRef.current = {
        playerSx: targetX + offsetX,
        playerSy: targetY + offsetY - 18,
      };

      ctx.imageSmoothingEnabled = false;
      ctx.fillStyle = '#090b0f';
      ctx.fillRect(0, 0, viewW, viewH);

      ctx.save();
      ctx.translate(offsetX, offsetY);

      // Draw cached offscreen seamless 100x75 tilemap
      if (assetsRef.current.mapOffscreen) {
        const sx = Math.max(0, Math.floor(clampedCamX - halfW));
        const sy = Math.max(0, Math.floor(clampedCamY - halfH));
        const sw = Math.min(WORLD_WIDTH - sx, Math.ceil(viewW) + 2);
        const sh = Math.min(WORLD_HEIGHT - sy, Math.ceil(viewH) + 2);
        if (sw > 0 && sh > 0) {
          ctx.drawImage(assetsRef.current.mapOffscreen, sx, sy, sw, sh, sx, sy, sw, sh);
        }
      } else {
        ctx.fillStyle = '#24341e';
        ctx.fillRect(0, 0, WORLD_WIDTH, WORLD_HEIGHT);
      }

      const cullMinX = clampedCamX - halfW - 120;
      const cullMaxX = clampedCamX + halfW + 120;
      const cullMinY = clampedCamY - halfH - 120;
      const cullMaxY = clampedCamY + halfH + 120;

      // Building status badges (beds, talisman, doors, breach)
      for (const bdef of BUILDING_LIST) {
        const bstate = st.buildings.find((b) => b.id === bdef.id);
        if (!bstate) continue;

        if (!bstate.active) {
          ctx.fillStyle = 'rgba(10, 12, 16, 0.58)';
          ctx.fillRect(bdef.bounds.x, bdef.bounds.y, bdef.bounds.w, bdef.bounds.h);
          ctx.fillStyle = '#94a3b8';
          ctx.font = 'bold 14px ui-monospace, monospace';
          ctx.textAlign = 'center';
          ctx.fillText('ЗАКРЫТО', bdef.bounds.x + bdef.bounds.w / 2, bdef.bounds.y + bdef.bounds.h / 2);
          continue;
        }

        // Talisman marker
        const tx = bdef.talismanPos.x;
        const ty = bdef.talismanPos.y;
        ctx.beginPath();
        ctx.arc(tx, ty, 11, 0, Math.PI * 2);
        ctx.fillStyle = bstate.talismanActive ? 'rgba(217, 145, 59, 0.85)' : 'rgba(184, 50, 50, 0.9)';
        ctx.fill();
        ctx.strokeStyle = bstate.talismanReinforced ? '#fde68a' : '#111827';
        ctx.lineWidth = 2;
        ctx.stroke();

        // Door state indicator for EVERY doorway (supports 3 doors in Motel)
        for (const d of bdef.doors) {
          ctx.fillStyle = bstate.doorOpen ? 'rgba(52, 211, 153, 0.55)' : 'rgba(220, 38, 38, 0.82)';
          ctx.fillRect(d.x + 4, d.y + 4, d.w - 8, d.h - 8);
          ctx.strokeStyle = bstate.doorOpen ? '#065f46' : '#7f1d1d';
          ctx.lineWidth = 1.5;
          ctx.strokeRect(d.x + 4, d.y + 4, d.w - 8, d.h - 8);
        }

        // Header label above building
        const lx = bdef.bounds.x + bdef.bounds.w / 2;
        const ly = bdef.bounds.y - 8;
        const label = `${bdef.shortName} • ${bstate.occupantsCount}/${bstate.bedCapacity} ${bstate.talismanActive ? '🛡' : '⚠'}`;
        ctx.font = 'bold 12px ui-monospace, monospace';
        const tw = ctx.measureText(label).width + 16;
        ctx.fillStyle = 'rgba(11, 12, 16, 0.86)';
        ctx.fillRect(lx - tw / 2, ly - 15, tw, 20);
        ctx.strokeStyle = bstate.knocking ? '#ef4444' : 'rgba(217, 145, 59, 0.45)';
        ctx.lineWidth = 1;
        ctx.strokeRect(lx - tw / 2, ly - 15, tw, 20);
        ctx.fillStyle = bstate.knocking ? '#fca5a5' : '#e7dec8';
        ctx.textAlign = 'center';
        ctx.fillText(label, lx, ly - 1);
      }

      // Farway Tree glow
      if (st.farwayTreeOpen) {
        const pulse = 0.55 + Math.sin(Date.now() / 300) * 0.25;
        ctx.beginPath();
        ctx.arc(FARWAY_TREE.x, FARWAY_TREE.y, 40, 0, Math.PI * 2);
        ctx.strokeStyle = `rgba(192, 132, 252, ${pulse})`;
        ctx.lineWidth = 4;
        ctx.stroke();
      }
      ctx.fillStyle = '#e9d5ff';
      ctx.font = 'bold 11px ui-monospace, monospace';
      ctx.textAlign = 'center';
      ctx.fillText('ДАЛЁКОЕ ДЕРЕВО', FARWAY_TREE.x, FARWAY_TREE.y - 30);

      // Interactable markers (Generator, Radio)
      for (const inter of INTERACTABLES) {
        if (inter.kind !== 'generator' && inter.kind !== 'radio') continue;
        if (inter.x < cullMinX || inter.x > cullMaxX || inter.y < cullMinY || inter.y > cullMaxY) continue;
        const pct = inter.kind === 'generator' ? st.generatorProgress : st.radioProgress;
        ctx.fillStyle = 'rgba(11, 12, 16, 0.88)';
        ctx.fillRect(inter.x - 42, inter.y - 48, 84, 20);
        ctx.fillStyle = inter.kind === 'generator' ? '#f59e0b' : '#38bdf8';
        ctx.fillRect(inter.x - 40, inter.y - 32, (80 * pct) / 100, 3);
        ctx.font = 'bold 10px ui-monospace, monospace';
        ctx.textAlign = 'center';
        ctx.fillStyle = '#f8fafc';
        ctx.fillText(`${inter.kind === 'generator' ? 'ГЕН' : 'SOS'} ${pct}%`, inter.x, inter.y - 35);
      }

      // Detective footprints
      if (st.self?.footprintTargets) {
        ctx.fillStyle = 'rgba(129, 140, 248, 0.55)';
        for (const fp of st.self.footprintTargets) {
          ctx.beginPath();
          ctx.arc(fp.x, fp.y, 4, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      // Loot nodes (viewport culled)
      for (const node of st.lootNodes) {
        if (node.x < cullMinX || node.x > cullMaxX || node.y < cullMinY || node.y > cullMaxY) continue;
        ctx.beginPath();
        ctx.arc(node.x, node.y, 15, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(217, 145, 59, 0.22)';
        ctx.fill();
        ctx.strokeStyle = 'rgba(240, 182, 103, 0.7)';
        ctx.lineWidth = 1.5;
        ctx.stroke();

        const iconImg = assetsRef.current.icons[node.itemId];
        if (iconImg && iconImg.complete && iconImg.naturalWidth > 0) {
          ctx.drawImage(iconImg, Math.floor(node.x - 12), Math.floor(node.y - 12), 24, 24);
        }
      }

      // Bear traps
      for (const tr of st.traps) {
        ctx.strokeStyle = '#94a3b8';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(tr.x, tr.y, 10, 0, Math.PI * 2);
        ctx.stroke();
      }

      // Players (depth-sorted, viewport culled, exact 128x128 cell anchored at feet [64, 122])
      const sortedPlayers = [...st.players].sort((a, b) => {
        const ay = smoothPlayersRef.current.get(a.idx)?.y ?? a.y;
        const by = smoothPlayersRef.current.get(b.idx)?.y ?? b.y;
        return ay - by;
      });

      const bobPhase = Date.now() / 120;
      const drawSize = 52;
      for (const p of sortedPlayers) {
        if (p.status === 'DEAD' || p.status === 'EXILED') continue;
        const sm = smoothPlayersRef.current.get(p.idx);
        const px = sm?.x ?? p.x;
        const py = sm?.y ?? p.y;
        if (px < cullMinX || px > cullMaxX || py < cullMinY || py > cullMaxY) continue;

        const dir = sm?.dir ?? p.dir;
        const moving = sm ? (sm.flags & 1) !== 0 : p.moving;
        const bob = moving ? Math.abs(Math.sin(bobPhase + p.idx)) * 3 : 0;
        const isSelf = st.self?.id === p.id;

        // Ground shadow strictly centered at feet (px, py)
        ctx.fillStyle = 'rgba(0,0,0,0.42)';
        ctx.beginPath();
        ctx.ellipse(px, py, 12, 6, 0, 0, Math.PI * 2);
        ctx.fill();

        // Circular hitbox / selection ring strictly centered at (px, py) with radius 12px
        ctx.beginPath();
        ctx.arc(px, py, 12, 0, Math.PI * 2);
        ctx.strokeStyle = isSelf ? '#fbbf24' : 'rgba(248, 250, 252, 0.25)';
        ctx.lineWidth = isSelf ? 2 : 1;
        ctx.stroke();

        // Draw 16-bit character sprite from uniform 128x128 cell anchored at feet (64, 122)
        const packImg = assetsRef.current.packs[p.spritePack];
        if (packImg && packImg.complete && packImg.naturalWidth > 0) {
          const col = Math.max(0, Math.min(3, dir));
          const row = Math.max(0, Math.min(5, p.spriteRow));
          ctx.drawImage(
            packImg,
            col * 128,
            row * 128,
            128,
            128,
            Math.floor(px - drawSize / 2),
            Math.floor(py - drawSize * (122 / 128) - bob),
            drawSize,
            drawSize
          );
        } else {
          ctx.fillStyle = p.badgeColor;
          ctx.fillRect(px - 10, py - 32, 20, 32);
        }

        // Nameplate strictly above head (py - drawSize)
        const labelTopY = py - drawSize - bob;
        ctx.font = isSelf ? 'bold 11px ui-monospace, monospace' : '11px ui-monospace, monospace';
        const nameW = ctx.measureText(p.name).width + 18;
        ctx.fillStyle = 'rgba(11, 12, 16, 0.8)';
        ctx.fillRect(px - nameW / 2, labelTopY - 12, nameW, 15);
        ctx.fillStyle = p.badgeColor;
        ctx.fillRect(px - nameW / 2 + 3, labelTopY - 9, 8, 8);
        ctx.fillStyle = isSelf ? '#fde68a' : p.status === 'JAILED' ? '#93c5fd' : '#f1f5f9';
        ctx.textAlign = 'left';
        ctx.fillText(p.name, px - nameW / 2 + 14, labelTopY - 1);

        // Speech bubble
        if (p.speechBubble && p.speechBubble.expiresAt > Date.now()) {
          const text = p.speechBubble.text.slice(0, 38);
          ctx.font = '11px ui-sans-serif, sans-serif';
          const bw = Math.min(220, ctx.measureText(text).width + 16);
          ctx.fillStyle =
            p.speechBubble.kind === 'radio'
              ? 'rgba(12, 74, 110, 0.92)'
              : 'rgba(15, 23, 42, 0.92)';
          ctx.fillRect(px - bw / 2, labelTopY - 36, bw, 20);
          ctx.strokeStyle = p.speechBubble.kind === 'radio' ? '#38bdf8' : 'rgba(217, 145, 59, 0.65)';
          ctx.strokeRect(px - bw / 2, labelTopY - 36, bw, 20);
          ctx.fillStyle = '#f8fafc';
          ctx.textAlign = 'center';
          ctx.fillText(text, px, labelTopY - 22);
        }
      }

      // Night Entities (768x384, 6x3 uniform 128x128 cells, feet anchor [64, 122])
      const entImg = assetsRef.current.entities;
      const entSize = 58;
      st.entities.forEach((e, idx) => {
        const sm = smoothEntitiesRef.current.get(idx);
        const ex = sm?.x ?? e.x;
        const ey = sm?.y ?? e.y;
        if (ex < cullMinX || ex > cullMaxX || ey < cullMinY || ey > cullMaxY) return;
        const row = e.shadowForm ? 1 : 0;
        const col = e.spriteCol % 6;

        ctx.fillStyle = 'rgba(0,0,0,0.45)';
        ctx.beginPath();
        ctx.ellipse(ex, ey, 14, 7, 0, 0, Math.PI * 2);
        ctx.fill();

        if (entImg && entImg.complete && entImg.naturalWidth > 0) {
          ctx.drawImage(
            entImg,
            col * 128,
            row * 128,
            128,
            128,
            Math.floor(ex - entSize / 2),
            Math.floor(ey - entSize * (122 / 128)),
            entSize,
            entSize
          );
          if (e.glitchOverlay) {
            ctx.globalAlpha = 0.55;
            const gSize = entSize + 6;
            ctx.drawImage(
              entImg,
              col * 128,
              2 * 128,
              128,
              128,
              Math.floor(ex - gSize / 2),
              Math.floor(ey - gSize * (122 / 128)),
              gSize,
              gSize
            );
            ctx.globalAlpha = 1;
          }
        } else {
          ctx.fillStyle = '#991b1b';
          ctx.beginPath();
          ctx.arc(ex, ey - 16, 16, 0, Math.PI * 2);
          ctx.fill();
        }

        if (e.speechBubble && e.speechBubble.expiresAt > Date.now()) {
          const txt = e.speechBubble.text.slice(0, 32);
          ctx.font = 'italic 11px ui-monospace, monospace';
          const bw = ctx.measureText(txt).width + 14;
          ctx.fillStyle = 'rgba(69, 10, 10, 0.9)';
          ctx.fillRect(ex - bw / 2, ey - entSize - 24, bw, 20);
          ctx.fillStyle = '#fecaca';
          ctx.textAlign = 'center';
          ctx.fillText(txt, ex, ey - entSize - 10);
        }
      });

      // Contextual interact hint under self
      if (selfPub && st.phase !== 'LOBBY') {
        const nearLoot = st.lootNodes.some((n) => Math.hypot(n.x - targetX, n.y - targetY) <= 84);
        const nearGen = Math.hypot(targetX - GENERATOR_POS.x, targetY - GENERATOR_POS.y) <= 115;
        const nearRadio = Math.hypot(targetX - RADIO_TOWER_POS.x, targetY - RADIO_TOWER_POS.y) <= 115;
        const nearTree = st.farwayTreeOpen && Math.hypot(targetX - FARWAY_TREE.x, targetY - FARWAY_TREE.y) <= 105;
        if (nearLoot || nearGen || nearRadio || nearTree) {
          const hint = nearLoot
            ? '[E] Подобрать'
            : nearGen
            ? '[E] Генератор'
            : nearRadio
            ? '[E] Радиовышка'
            : '[E] Далёкое дерево';
          ctx.font = 'bold 11px ui-monospace, monospace';
          const hw = ctx.measureText(hint).width + 14;
          ctx.fillStyle = 'rgba(217, 145, 59, 0.95)';
          ctx.fillRect(targetX - hw / 2, targetY + 18, hw, 18);
          ctx.fillStyle = '#0f0d0a';
          ctx.textAlign = 'center';
          ctx.fillText(hint, targetX, targetY + 31);
        }
      }

      ctx.restore();

      // Night lighting overlay
      const isNight = st.phase === 'NIGHT';
      if (isNight) {
        const isGlitch = st.nightAnomaly?.id === 'GENERATOR_GLITCH' && Math.random() < 0.08;
        ctx.fillStyle = isGlitch ? 'rgba(2, 4, 10, 0.72)' : 'rgba(5, 8, 18, 0.5)';
        ctx.fillRect(0, 0, viewW, viewH);
      }

      // Directional flashlight cone following mouse cursor (PC) or joystick angle (mobile)
      if (selfPub && st.self?.flashlightOn) {
        const { playerSx, playerSy } = camScreenRef.current;
        const angle = aimAngleRef.current;
        const range = isNight ? 280 : 150;
        const spread = 0.42;
        ctx.save();
        ctx.beginPath();
        ctx.moveTo(playerSx, playerSy);
        ctx.arc(playerSx, playerSy, range, angle - spread, angle + spread);
        ctx.closePath();
        const grad = ctx.createRadialGradient(playerSx, playerSy, 8, playerSx, playerSy, range);
        grad.addColorStop(0, isNight ? 'rgba(255, 232, 165, 0.36)' : 'rgba(255, 238, 185, 0.14)');
        grad.addColorStop(1, 'rgba(255, 232, 165, 0)');
        ctx.fillStyle = grad;
        ctx.fill();
        ctx.restore();
      }

      // Red whisper glitch vignette for infected
      if (st.self?.whispered) {
        ctx.strokeStyle = 'rgba(184, 50, 50, 0.45)';
        ctx.lineWidth = 10;
        ctx.strokeRect(0, 0, viewW, viewH);
      }

      // Mini-map top-right (compact on landscape phone 844x390 so it never collides with buttons)
      if (viewW >= 340) {
        const isCompact = viewH <= 440 || viewW < 900;
        const mmW = isCompact ? 112 : 164;
        const mmH = isCompact ? 84 : 122;
        const mmX = viewW - mmW - 8;
        const mmY = isCompact ? 46 : 48;
        ctx.fillStyle = 'rgba(11, 12, 16, 0.84)';
        ctx.fillRect(mmX, mmY, mmW, mmH);
        ctx.strokeStyle = 'rgba(143, 163, 184, 0.45)';
        ctx.lineWidth = 1;
        ctx.strokeRect(mmX, mmY, mmW, mmH);
        const sx = mmW / WORLD_WIDTH;
        const sy = mmH / WORLD_HEIGHT;

        // Roads on minimap
        ctx.fillStyle = 'rgba(100, 116, 139, 0.45)';
        ctx.fillRect(mmX + 8 * TILE_SIZE * sx, mmY + 7 * TILE_SIZE * sy, 84 * TILE_SIZE * sx, 2 * TILE_SIZE * sy);
        ctx.fillRect(mmX + 8 * TILE_SIZE * sx, mmY + 66 * TILE_SIZE * sy, 84 * TILE_SIZE * sx, 2 * TILE_SIZE * sy);
        ctx.fillRect(mmX + 8 * TILE_SIZE * sx, mmY + 7 * TILE_SIZE * sy, 2 * TILE_SIZE * sx, 61 * TILE_SIZE * sy);
        ctx.fillRect(mmX + 90 * TILE_SIZE * sx, mmY + 7 * TILE_SIZE * sy, 2 * TILE_SIZE * sx, 61 * TILE_SIZE * sy);
        ctx.fillRect(mmX, mmY + 41 * TILE_SIZE * sy, mmW, 2 * TILE_SIZE * sy);

        // 10 Buildings on minimap
        for (const bdef of BUILDING_LIST) {
          const bs = st.buildings.find((b) => b.id === bdef.id);
          ctx.fillStyle = bs?.active
            ? bs.talismanActive
              ? 'rgba(217, 145, 59, 0.65)'
              : 'rgba(239, 68, 68, 0.78)'
            : 'rgba(71, 85, 105, 0.35)';
          ctx.fillRect(mmX + bdef.bounds.x * sx, mmY + bdef.bounds.y * sy, bdef.bounds.w * sx, bdef.bounds.h * sy);
        }

        // Farway Tree dot
        ctx.fillStyle = '#c084fc';
        ctx.fillRect(mmX + FARWAY_TREE.x * sx - 2, mmY + FARWAY_TREE.y * sy - 2, 4, 4);

        // Players on minimap
        for (const p of st.players) {
          if (p.status === 'DEAD' || p.status === 'EXILED') continue;
          const sm = smoothPlayersRef.current.get(p.idx);
          const mx = mmX + (sm?.x ?? p.x) * sx;
          const my = mmY + (sm?.y ?? p.y) * sy;
          const isSelf = st.self?.id === p.id;
          ctx.fillStyle = isSelf ? '#fbbf24' : p.badgeColor;
          ctx.fillRect(mx - (isSelf ? 2.5 : 1.5), my - (isSelf ? 2.5 : 1.5), isSelf ? 5 : 3, isSelf ? 5 : 3);
        }
      }

      rafId = requestAnimationFrame(draw);
    };

    rafId = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', handleResize);
    };
  }, [deltaRef, aimAngleRef]);

  const handleMouseMove = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const mx = e.clientX - rect.left;
    const my = e.clientY - rect.top;
    const { playerSx, playerSy } = camScreenRef.current;
    aimAngleRef.current = Math.atan2(my - playerSy, mx - playerSx);
  };

  const handleContextMenu = (e: React.MouseEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    onToggleFlashlight();
  };

  return (
    <canvas
      ref={canvasRef}
      onClick={onInteract}
      onMouseMove={handleMouseMove}
      onContextMenu={handleContextMenu}
      className="pixelated block h-full w-full cursor-crosshair select-none touch-none"
    />
  );
}
