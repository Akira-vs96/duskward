'use client';

import React, { useRef, useState } from 'react';
import { Hand, ClipboardList, Flashlight } from 'lucide-react';

interface MobileControlsProps {
  onMove: (dx: number, dy: number) => void;
  onInteract: () => void;
  onOpenDossier: () => void;
  onToggleFlashlight: () => void;
}

export function MobileControls({
  onMove,
  onInteract,
  onOpenDossier,
  onToggleFlashlight,
}: MobileControlsProps) {
  const baseRef = useRef<HTMLDivElement | null>(null);
  const [knob, setKnob] = useState({ x: 0, y: 0 });
  const activeRef = useRef(false);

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
    onMove(dx / maxR, dy / maxR);
  };

  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-3 z-30 flex items-end justify-between px-4 md:hidden">
      {/* Virtual joystick */}
      <div
        ref={baseRef}
        onTouchStart={(e) => {
          activeRef.current = true;
          const t = e.touches[0];
          if (t) updateFromPoint(t.clientX, t.clientY);
        }}
        onTouchMove={(e) => {
          if (!activeRef.current) return;
          const t = e.touches[0];
          if (t) updateFromPoint(t.clientX, t.clientY);
        }}
        onTouchEnd={() => {
          activeRef.current = false;
          setKnob({ x: 0, y: 0 });
          onMove(0, 0);
        }}
        className="pointer-events-auto relative flex h-24 w-24 items-center justify-center rounded-full border border-amber-500/40 bg-slate-950/65 backdrop-blur-sm touch-none"
      >
        <div
          className="h-10 w-10 rounded-full border border-amber-300/70 bg-amber-500/40 shadow-lg"
          style={{ transform: `translate(${knob.x}px, ${knob.y}px)` }}
        />
      </div>

      {/* Action buttons */}
      <div className="pointer-events-auto flex items-center gap-2">
        <button
          type="button"
          onClick={onToggleFlashlight}
          className="flex h-12 w-12 items-center justify-center rounded-full border border-slate-500/40 bg-slate-900/80 text-amber-300 active:scale-95"
          aria-label="Фонарик"
        >
          <Flashlight className="h-5 w-5" />
        </button>
        <button
          type="button"
          onClick={onOpenDossier}
          className="flex h-12 w-12 items-center justify-center rounded-full border border-slate-500/40 bg-slate-900/80 text-slate-100 active:scale-95"
          aria-label="Досье"
        >
          <ClipboardList className="h-5 w-5" />
        </button>
        <button
          type="button"
          onClick={onInteract}
          className="btn-amber flex h-14 w-14 items-center justify-center rounded-full active:scale-95"
          aria-label="Действие"
        >
          <Hand className="h-6 w-6" />
        </button>
      </div>
    </div>
  );
}
