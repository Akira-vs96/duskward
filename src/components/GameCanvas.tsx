'use client';

import React, { useEffect, useRef } from 'react';
import {
  BUILDING_LIST,
  FARWAY_TREE,
  INTERACTABLES,
  WORLD_HEIGHT,
  WORLD_WIDTH,
} from '@/game/mapTown';
import type { DeltaPacket, RoomStateSnapshot } from '@/game/types';

interface GameCanvasProps {
  state: RoomStateSnapshot;
  deltaRef: React.MutableRefObject<DeltaPacket | null>;
  onInteract: () => void;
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

export function GameCanvas({ state, deltaRef, onInteract }: GameCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const stateRef = useRef<RoomStateSnapshot>(state);
  const smoothPlayersRef = useRef<Map<number, SmoothPos>>(new Map());
  const smoothEntitiesRef = useRef<Map<number, { x: number; y: number; flags: number }>>(new Map());
  const assetsRef = useRef<{
    mapOffscreen?: HTMLCanvasElement;
    packs: Record<number, HTMLImageElement>;
    entities?: HTMLImageElement;
    icons: Record<string, HTMLImageElement>;
    loaded: boolean;
  }>({ packs: {}, icons: {}, loaded: false });

  stateRef.current = state;

  // Preload map, 3 survivor packs, entity spritesheet once
  useEffect(() => {
    const mapImg = new Image();
    mapImg.src = '/assets/map_town_full.png';
    mapImg.onload = () => {
      const off = document.createElement('canvas');
      off.width = WORLD_WIDTH;
      off.height = WORLD_HEIGHT;
      const octx = off.getContext('2d');
      if (octx) {
        octx.imageSmoothingEnabled = false;
        octx.drawImage(mapImg, 0, 0, WORLD_WIDTH, WORLD_HEIGHT);
      }
      assetsRef.current.mapOffscreen = off;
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

      const offsetX = Math.round(viewW / 2 - camX);
      const offsetY = Math.round(viewH / 2 - camY);

      ctx.imageSmoothingEnabled = false;
      ctx.fillStyle = '#090b0f';
      ctx.fillRect(0, 0, viewW, viewH);

      ctx.save();
      ctx.translate(offsetX, offsetY);

      // Draw cached offscreen map
      if (assetsRef.current.mapOffscreen) {
        ctx.drawImage(assetsRef.current.mapOffscreen, 0, 0);
      } else {
        ctx.fillStyle = '#18201c';
        ctx.fillRect(0, 0, WORLD_WIDTH, WORLD_HEIGHT);
      }

      const cullMinX = camX - viewW / 2 - 120;
      const cullMaxX = camX + viewW / 2 + 120;
      const cullMinY = camY - viewH / 2 - 120;
      const cullMaxY = camY + viewH / 2 + 120;

      // Building status badges (beds, talisman, door, breach)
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
        ctx.arc(tx, ty, 12, 0, Math.PI * 2);
        ctx.fillStyle = bstate.talismanActive ? 'rgba(217, 145, 59, 0.85)' : 'rgba(184, 50, 50, 0.9)';
        ctx.fill();
        ctx.strokeStyle = bstate.talismanReinforced ? '#fde68a' : '#111827';
        ctx.lineWidth = 2;
        ctx.stroke();

        // Door state badge
        ctx.fillStyle = bstate.doorOpen ? 'rgba(72, 107, 74, 0.8)' : 'rgba(184, 50, 50, 0.85)';
        ctx.fillRect(bdef.door.x + 12, bdef.door.y + 18, bdef.door.w - 24, 12);

        // Header label above building
        const lx = bdef.bounds.x + bdef.bounds.w / 2;
        const ly = bdef.bounds.y - 10;
        const label = `${bdef.shortName} • ${bstate.occupantsCount}/${bstate.bedCapacity} ${bstate.talismanActive ? '🛡' : '⚠'}`;
        ctx.font = 'bold 12px ui-monospace, monospace';
        const tw = ctx.measureText(label).width + 16;
        ctx.fillStyle = 'rgba(11, 12, 16, 0.84)';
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
        ctx.arc(FARWAY_TREE.x, FARWAY_TREE.y, 44, 0, Math.PI * 2);
        ctx.strokeStyle = `rgba(192, 132, 252, ${pulse})`;
        ctx.lineWidth = 4;
        ctx.stroke();
        ctx.fillStyle = '#e9d5ff';
        ctx.font = 'bold 12px ui-monospace, monospace';
        ctx.textAlign = 'center';
        ctx.fillText('ДАЛЁКОЕ ДЕРЕВО', FARWAY_TREE.x, FARWAY_TREE.y - 52);
      }

      // Interactable markers (Generator, Radio)
      for (const inter of INTERACTABLES) {
        if (inter.kind !== 'generator' && inter.kind !== 'radio') continue;
        if (inter.x < cullMinX || inter.x > cullMaxX || inter.y < cullMinY || inter.y > cullMaxY) continue;
        const pct = inter.kind === 'generator' ? st.generatorProgress : st.radioProgress;
        ctx.fillStyle = 'rgba(11, 12, 16, 0.85)';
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
        ctx.arc(node.x, node.y, 16, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(217, 145, 59, 0.22)';
        ctx.fill();
        ctx.strokeStyle = 'rgba(240, 182, 103, 0.7)';
        ctx.lineWidth = 1.5;
        ctx.stroke();

        const iconImg = assetsRef.current.icons[node.itemId];
        if (iconImg && iconImg.complete && iconImg.naturalWidth > 0) {
          ctx.drawImage(iconImg, node.x - 13, node.y - 13, 26, 26);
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

      // Players (depth-sorted, viewport culled)
      const sortedPlayers = [...st.players].sort((a, b) => {
        const ay = smoothPlayersRef.current.get(a.idx)?.y ?? a.y;
        const by = smoothPlayersRef.current.get(b.idx)?.y ?? b.y;
        return ay - by;
      });

      const bobPhase = Date.now() / 120;
      for (const p of sortedPlayers) {
        if (p.status === 'DEAD' || p.status === 'EXILED') continue;
        const sm = smoothPlayersRef.current.get(p.idx);
        const px = sm?.x ?? p.x;
        const py = sm?.y ?? p.y;
        if (px < cullMinX || px > cullMaxX || py < cullMinY || py > cullMaxY) continue;

        const dir = sm?.dir ?? p.dir;
        const moving = sm ? (sm.flags & 1) !== 0 : p.moving;
        const bob = moving ? Math.abs(Math.sin(bobPhase + p.idx)) * 4 : 0;

        // Shadow
        ctx.fillStyle = 'rgba(0,0,0,0.45)';
        ctx.beginPath();
        ctx.ellipse(px, py + 14, 15, 7, 0, 0, Math.PI * 2);
        ctx.fill();

        // Draw 16-bit character sprite from pack (6 rows x 4 cols)
        const packImg = assetsRef.current.packs[p.spritePack];
        if (packImg && packImg.complete && packImg.naturalWidth > 0) {
          const cw = packImg.naturalWidth / 4;
          const ch = packImg.naturalHeight / 6;
          const col = Math.max(0, Math.min(3, dir));
          const row = Math.max(0, Math.min(5, p.spriteRow));
          ctx.drawImage(packImg, col * cw, row * ch, cw, ch, px - 28, py - 44 - bob, 56, 60);
        } else {
          ctx.fillStyle = p.badgeColor;
          ctx.fillRect(px - 12, py - 24, 24, 34);
        }

        // Self ring highlight
        const isSelf = st.self?.id === p.id;
        if (isSelf) {
          ctx.strokeStyle = '#fbbf24';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.ellipse(px, py + 13, 19, 9, 0, 0, Math.PI * 2);
          ctx.stroke();
        }

        // Nameplate + profession color badge
        ctx.font = isSelf ? 'bold 11px ui-monospace, monospace' : '11px ui-monospace, monospace';
        const nameW = ctx.measureText(p.name).width + 18;
        ctx.fillStyle = 'rgba(11, 12, 16, 0.78)';
        ctx.fillRect(px - nameW / 2, py - 58 - bob, nameW, 15);
        ctx.fillStyle = p.badgeColor;
        ctx.fillRect(px - nameW / 2 + 3, py - 55 - bob, 8, 8);
        ctx.fillStyle = isSelf ? '#fde68a' : p.status === 'JAILED' ? '#93c5fd' : '#f1f5f9';
        ctx.textAlign = 'left';
        ctx.fillText(p.name, px - nameW / 2 + 14, py - 47 - bob);

        // Speech bubble
        if (p.speechBubble && p.speechBubble.expiresAt > Date.now()) {
          const text = p.speechBubble.text.slice(0, 38);
          ctx.font = '11px ui-sans-serif, sans-serif';
          const bw = Math.min(220, ctx.measureText(text).width + 16);
          ctx.fillStyle =
            p.speechBubble.kind === 'radio'
              ? 'rgba(12, 74, 110, 0.92)'
              : 'rgba(15, 23, 42, 0.92)';
          ctx.fillRect(px - bw / 2, py - 84 - bob, bw, 20);
          ctx.strokeStyle = p.speechBubble.kind === 'radio' ? '#38bdf8' : 'rgba(217, 145, 59, 0.65)';
          ctx.strokeRect(px - bw / 2, py - 84 - bob, bw, 20);
          ctx.fillStyle = '#f8fafc';
          ctx.textAlign = 'center';
          ctx.fillText(text, px, py - 70 - bob);
        }
      }

      // Night Entities
      const entImg = assetsRef.current.entities;
      st.entities.forEach((e, idx) => {
        const sm = smoothEntitiesRef.current.get(idx);
        const ex = sm?.x ?? e.x;
        const ey = sm?.y ?? e.y;
        const row = e.shadowForm ? 1 : 0;
        const col = e.spriteCol % 6;

        if (entImg && entImg.complete && entImg.naturalWidth > 0) {
          const cw = entImg.naturalWidth / 6;
          const ch = entImg.naturalHeight / 3;
          ctx.drawImage(entImg, col * cw, row * ch, cw, ch, ex - 32, ey - 48, 64, 68);
          if (e.glitchOverlay) {
            ctx.globalAlpha = 0.55;
            ctx.drawImage(entImg, col * cw, 2 * ch, cw, ch, ex - 36, ey - 52, 72, 76);
            ctx.globalAlpha = 1;
          }
        } else {
          ctx.fillStyle = '#991b1b';
          ctx.beginPath();
          ctx.arc(ex, ey, 16, 0, Math.PI * 2);
          ctx.fill();
        }

        if (e.speechBubble && e.speechBubble.expiresAt > Date.now()) {
          const txt = e.speechBubble.text.slice(0, 32);
          ctx.font = 'italic 11px ui-monospace, monospace';
          const bw = ctx.measureText(txt).width + 14;
          ctx.fillStyle = 'rgba(69, 10, 10, 0.9)';
          ctx.fillRect(ex - bw / 2, ey - 74, bw, 20);
          ctx.fillStyle = '#fecaca';
          ctx.textAlign = 'center';
          ctx.fillText(txt, ex, ey - 60);
        }
      });

      // Contextual interact hint above self
      if (selfPub && st.phase !== 'LOBBY') {
        const nearLoot = st.lootNodes.some((n) => Math.hypot(n.x - targetX, n.y - targetY) <= 84);
        const nearGen = Math.hypot(targetX - 1886, targetY - 980) <= 115;
        const nearRadio = Math.hypot(targetX - 2132, targetY - 954) <= 115;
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
          ctx.fillRect(targetX - hw / 2, targetY + 20, hw, 18);
          ctx.fillStyle = '#0f0d0a';
          ctx.textAlign = 'center';
          ctx.fillText(hint, targetX, targetY + 33);
        }
      }

      ctx.restore();

      // Night lighting overlay & flashlight cone
      if (st.phase === 'NIGHT') {
        const isGlitch = st.nightAnomaly?.id === 'GENERATOR_GLITCH' && Math.random() < 0.08;
        ctx.fillStyle = isGlitch ? 'rgba(2, 4, 10, 0.72)' : 'rgba(5, 8, 18, 0.48)';
        ctx.fillRect(0, 0, viewW, viewH);

        if (selfPub?.flashlightOn) {
          const grad = ctx.createRadialGradient(viewW / 2, viewH / 2, 20, viewW / 2, viewH / 2, 260);
          grad.addColorStop(0, 'rgba(255, 224, 150, 0.2)');
          grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
          ctx.fillStyle = grad;
          ctx.fillRect(0, 0, viewW, viewH);
        }
      }

      // Red whisper glitch vignette for infected
      if (st.self?.whispered) {
        ctx.strokeStyle = 'rgba(184, 50, 50, 0.45)';
        ctx.lineWidth = 10;
        ctx.strokeRect(0, 0, viewW, viewH);
      }

      // Compact mini-map top-right (shifted below header on narrow mobile viewports)
      if (viewW >= 340) {
        const isMobile = viewW < 640;
        const mmW = isMobile ? 104 : 148;
        const mmH = isMobile ? 59 : 84;
        const mmX = viewW - mmW - 10;
        const mmY = isMobile ? 62 : 10;
        ctx.fillStyle = 'rgba(11, 12, 16, 0.78)';
        ctx.fillRect(mmX, mmY, mmW, mmH);
        ctx.strokeStyle = 'rgba(143, 163, 184, 0.35)';
        ctx.lineWidth = 1;
        ctx.strokeRect(mmX, mmY, mmW, mmH);
        const sx = mmW / WORLD_WIDTH;
        const sy = mmH / WORLD_HEIGHT;
        for (const bdef of BUILDING_LIST) {
          const bs = st.buildings.find((b) => b.id === bdef.id);
          ctx.fillStyle = bs?.active ? (bs.talismanActive ? 'rgba(217, 145, 59, 0.5)' : 'rgba(239, 68, 68, 0.65)') : 'rgba(71, 85, 105, 0.35)';
          ctx.fillRect(mmX + bdef.bounds.x * sx, mmY + bdef.bounds.y * sy, bdef.bounds.w * sx, bdef.bounds.h * sy);
        }
        for (const p of st.players) {
          if (p.status === 'DEAD' || p.status === 'EXILED') continue;
          const sm = smoothPlayersRef.current.get(p.idx);
          const mx = mmX + (sm?.x ?? p.x) * sx;
          const my = mmY + (sm?.y ?? p.y) * sy;
          ctx.fillStyle = st.self?.id === p.id ? '#fbbf24' : p.badgeColor;
          ctx.fillRect(mx - 1.5, my - 1.5, 3, 3);
        }
      }

      rafId = requestAnimationFrame(draw);
    };

    rafId = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', handleResize);
    };
  }, [deltaRef]);

  return (
    <canvas
      ref={canvasRef}
      onClick={onInteract}
      className="pixelated block h-full w-full cursor-crosshair select-none"
    />
  );
}
