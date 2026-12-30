'use client';

import React, { useRef, useState } from 'react';
import { Hand, Flashlight, Zap, Footprints } from 'lucide-react';
import { getItem, getItemIconUrl } from '@/game/items';

interface MobileControlsProps {
  visible: boolean;
  actionLabel: string;
  flashlightOn: boolean;
  sprinting: boolean;
  stamina: number;
  maxStamina: number;
  cooldownPct: number; // 0 = ready, 1 = full cooldown
  cooldownSec: number;
  inventory: string[];
  onMove: (dx: number, dy: number) => void;
  onAim: (angle: number) => void;
  onInteract: () => void;
  onAbility: () => void;
  onToggleFlashlight: () => void;
  onSprint: (active: boolean) => void;
  onUseItem: (itemId: string) => void;
}

export function MobileControls({
  visible,
  actionLabel,
  flashlightOn,
  sprinting,
  stamina,
  maxStamina,
  cooldownPct,
  cooldownSec,
  inventory,
  onMove,
  onAim,
  onInteract,
  onAbility,
  onToggleFlashlight,
  onSprint,
  onUseItem,
}: MobileControlsProps) {
  const baseRef = useRef<HTMLDivElement | null>(null);
  const pointerIdRef = useRef<number | null>(null);
  const [knob, setKnob] = useState({ x: 0, y: 0 });

  if (!visible) return null;

  const updateFromPoint = (clientX: number, clientY: number) => {
    const rect = baseRef.current?.getBoundingClientRect();
    if (!rect) return;
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const maxR = rect.width * 0.36;
    let dx = clientX - cx;
    let dy = clientY - cy;
    const dist = Math.hypot(dx, dy);
    if (dist > maxR) {
      dx = (dx / dist) * maxR;
      dy = (dy / dist) * maxR;
    }
    setKnob({ x: dx, y: dy });
    const nx = dx / maxR;
    const ny = dy / maxR;
    onMove(nx, ny);
    if (dist > 6) {
      onAim(Math.atan2(dy, dx));
    }
  };

  const resetStick = () => {
    pointerIdRef.current = null;
    setKnob({ x: 0, y: 0 });
    onMove(0, 0);
  };

  const stamPct = Math.max(0, Math.min(100, maxStamina > 0 ? (stamina / maxStamina) * 100 : 0));
  const ringR = 21;
  const ringC = 2 * Math.PI * ringR;
  const ringOffset = ringC * (1 - Math.max(0, Math.min(1, cooldownPct)));

  return (
    <>
      {/* Bottom-left: 360° PointerEvents Virtual Joystick (multitouch safe) */}
      <div
        ref={baseRef}
        onPointerDown={(e) => {
          if (pointerIdRef.current !== null) return;
          pointerIdRef.current = e.pointerId;
          e.currentTarget.setPointerCapture(e.pointerId);
          updateFromPoint(e.clientX, e.clientY);
        }}
        onPointerMove={(e) => {
          if (pointerIdRef.current !== e.pointerId) return;
          updateFromPoint(e.clientX, e.clientY);
        }}
        onPointerUp={(e) => {
          if (pointerIdRef.current !== e.pointerId) return;
          resetStick();
        }}
        onPointerCancel={(e) => {
          if (pointerIdRef.current !== e.pointerId) return;
          resetStick();
        }}
        aria-label="Виртуальный джойстик"
        className="fixed bottom-3 left-3 z-30 flex h-28 w-28 touch-none select-none items-center justify-center rounded-full border-2 border-amber-400/45 bg-slate-950/55 shadow-xl backdrop-blur-[2px]"
      >
        <div className="pointer-events-none h-20 w-20 rounded-full border border-dashed border-slate-400/25" />
        <div
          className="pointer-events-none absolute h-11 w-11 rounded-full border-2 border-amber-200/80 bg-amber-500/45 shadow-lg"
          style={{ transform: `translate(${knob.x}px, ${knob.y}px)` }}
        />
      </div>

      {/* Bottom-center: compact stamina bar + tappable inventory slots */}
      <div className="pointer-events-auto fixed bottom-2.5 left-1/2 z-30 flex -translate-x-1/2 flex-col items-center gap-1.5">
        <div className="h-1.5 w-32 overflow-hidden rounded-full border border-slate-600/60 bg-slate-950/80">
          <div
            className="h-full bg-gradient-to-r from-amber-500 to-emerald-400 transition-[width] duration-100"
            style={{ width: `${stamPct}%` }}
          />
        </div>
        {inventory.length > 0 && (
          <div className="flex items-center gap-1.5 rounded-xl border border-slate-600/45 bg-slate-950/70 px-2 py-1 backdrop-blur-sm">
            {inventory.slice(0, 5).map((itemId, idx) => {
              const it = getItem(itemId);
              return (
                <button
                  key={`${itemId}_${idx}`}
                  type="button"
                  onClick={() => onUseItem(itemId)}
                  title={`${idx + 1}: ${it.name}`}
                  className="relative flex h-9 w-9 touch-none items-center justify-center rounded-lg border border-slate-500/50 bg-slate-900/90 active:scale-95"
                >
                  <img
                    src={getItemIconUrl(itemId)}
                    alt={it.name}
                    className="pixelated h-7 w-7 object-contain"
                  />
                  <span className="absolute -top-1 -left-1 rounded bg-slate-950 px-1 text-[9px] font-bold text-slate-400">
                    {idx + 1}
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Bottom-right: 4-button action fan */}
      <div className="pointer-events-auto fixed right-3 bottom-3 z-30 h-32 w-40 touch-none select-none">
        {/* Top-left of fan: ФОНАРЬ (F) */}
        <button
          type="button"
          onClick={onToggleFlashlight}
          aria-label="Фонарь"
          className={`absolute top-1 left-2 flex h-12 w-12 flex-col items-center justify-center rounded-full border text-[9px] font-bold shadow-lg active:scale-95 ${
            flashlightOn
              ? 'border-amber-300 bg-amber-500/35 text-amber-100'
              : 'border-slate-500/50 bg-slate-900/80 text-slate-300'
          }`}
        >
          <Flashlight className="h-4 w-4" />
          <span>Свет</span>
        </button>

        {/* Bottom-left of fan: БЕГ (hold) */}
        <button
          type="button"
          onPointerDown={(e) => {
            e.currentTarget.setPointerCapture(e.pointerId);
            onSprint(true);
          }}
          onPointerUp={() => onSprint(false)}
          onPointerCancel={() => onSprint(false)}
          aria-label="Бег"
          className={`absolute bottom-1 left-0 flex h-12 w-12 flex-col items-center justify-center rounded-full border text-[9px] font-bold shadow-lg active:scale-95 ${
            sprinting
              ? 'border-emerald-300 bg-emerald-500/40 text-emerald-100'
              : 'border-slate-500/50 bg-slate-900/80 text-slate-200'
          }`}
        >
          <Footprints className="h-4 w-4" />
          <span>Бег</span>
        </button>

        {/* Top-right of fan: НАВЫК (Q) with circular cooldown SVG */}
        <button
          type="button"
          onClick={onAbility}
          aria-label="Навык"
          className="relative flex h-12 w-12 flex-col items-center justify-center rounded-full border border-sky-400/60 bg-slate-900/85 text-[9px] font-bold text-sky-200 shadow-lg active:scale-95"
          style={{ position: 'absolute', top: 0, right: 6 }}
        >
          {cooldownPct > 0 && (
            <svg className="pointer-events-none absolute inset-0 h-12 w-12 -rotate-90" viewBox="0 0 48 48">
              <circle cx="24" cy="24" r={ringR} fill="none" stroke="rgba(15,23,42,0.8)" strokeWidth="4" />
              <circle
                cx="24"
                cy="24"
                r={ringR}
                fill="none"
                stroke="#38bdf8"
                strokeWidth="4"
                strokeDasharray={ringC}
                strokeDashoffset={ringOffset}
              />
            </svg>
          )}
          <Zap className="h-4 w-4" />
          <span>{cooldownSec > 0 ? `${cooldownSec}с` : 'Навык'}</span>
        </button>

        {/* Main primary button: ДЕЙСТВИЕ (E) */}
        <button
          type="button"
          onClick={onInteract}
          aria-label={actionLabel}
          className="btn-amber absolute right-0 bottom-0 flex h-[68px] w-[68px] flex-col items-center justify-center rounded-full px-1 text-center leading-tight shadow-2xl active:scale-95"
        >
          <Hand className="h-5 w-5" />
          <span className="mt-0.5 line-clamp-1 max-w-[60px] text-[9px] font-black uppercase tracking-tight">
            {actionLabel}
          </span>
        </button>
      </div>
    </>
  );
}
