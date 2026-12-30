'use client';

import React, { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Users, Zap, ShieldAlert, Play, ArrowRight } from 'lucide-react';
import {
  getOrCreateSessionToken,
  getSavedPlayerName,
  getSocket,
  savePlayerName,
} from '@/lib/socket';
import type { RoomSizePreset } from '@/game/types';

export default function LandingPage() {
  const router = useRouter();
  const [name, setName] = useState('');
  const [joinCode, setJoinCode] = useState('');
  const [preset, setPreset] = useState<RoomSizePreset>('full');
  const [fastMode, setFastMode] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    setName(getSavedPlayerName() || '');
  }, []);

  const createRoom = (autoFast?: boolean) => {
    const cleanName = name.trim() || 'Выживший';
    savePlayerName(cleanName);
    setBusy(true);
    setError('');
    const socket = getSocket();
    socket.emit(
      'room:create',
      {
        name: cleanName,
        sessionToken: getOrCreateSessionToken(),
        preset,
        fastMode: autoFast ?? fastMode,
      },
      (res: { ok: boolean; code?: string; error?: string }) => {
        setBusy(false);
        if (res.ok && res.code) {
          router.push(`/room/${res.code}`);
        } else {
          setError(res.error || 'Ошибка создания комнаты');
        }
      }
    );
  };

  const handleJoin = (e: React.FormEvent) => {
    e.preventDefault();
    const code = joinCode.trim().toUpperCase();
    if (code.length < 4) {
      setError('Введите корректный код комнаты');
      return;
    }
    const cleanName = name.trim() || 'Выживший';
    savePlayerName(cleanName);
    router.push(`/room/${code}`);
  };

  return (
    <main className="relative min-h-screen w-full overflow-x-hidden bg-[#0b0c10]">
      {/* Hero background art */}
      <div
        className="pointer-events-none fixed inset-0 bg-cover bg-center opacity-35"
        style={{ backgroundImage: "url('/assets/hero_cover.png')" }}
      />
      <div className="pointer-events-none fixed inset-0 bg-gradient-to-b from-[#0b0c10]/70 via-[#0b0c10]/65 to-[#0b0c10]" />

      <div className="relative z-10 mx-auto flex min-h-screen max-w-5xl flex-col justify-center px-4 py-10">
        {/* Title */}
        <header className="mb-8 text-center">
          <div className="mb-3 inline-flex items-center gap-2 rounded-full border border-amber-500/40 bg-amber-950/40 px-3 py-1 text-xs font-semibold uppercase tracking-widest text-amber-300">
            <ShieldAlert className="h-3.5 w-3.5" /> Full Town Edition • 4–30 игроков
          </div>
          <h1 className="font-mono text-5xl font-black tracking-[0.18em] text-[#e7dec8] drop-shadow-[0_4px_24px_rgba(217,145,59,0.35)] sm:text-6xl">
            DUSKWARD
          </h1>
          <p className="mx-auto mt-3 max-w-2xl text-sm text-slate-300 sm:text-base">
            Зацикленный лесной городок. 30 профессий «Бункера», 32 предмета, 5 убежищ с Талисманами и
            ночные Сущности, повторяющие ваши слова.
          </p>
        </header>

        {/* Main Card */}
        <div className="panel-dusk mx-auto w-full max-w-2xl rounded-2xl border border-amber-500/25 p-5 sm:p-7">
          <div className="mb-4">
            <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-slate-400">
              Ваш позывной
            </label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              maxLength={22}
              placeholder="Например: Артём"
              className="w-full rounded-lg border border-slate-700 bg-slate-950/90 px-3.5 py-2.5 text-sm text-slate-100 placeholder-slate-500 outline-none focus:border-amber-500"
            />
          </div>

          {/* Preset selector */}
          <div className="mb-4">
            <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-slate-400">
              Масштаб городка
            </label>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
              {(
                [
                  ['small', 'Малый (6)', 'Дом Колонии + Вышка'],
                  ['medium', 'Средний (14)', '3 убежища + Карцер'],
                  ['full', 'Полный Город (24–30)', 'Все 5 домов + Дерево'],
                ] as const
              ).map(([id, title, sub]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setPreset(id)}
                  className={`rounded-lg border p-2.5 text-left transition ${
                    preset === id
                      ? 'border-amber-500 bg-amber-950/35 text-amber-100'
                      : 'border-slate-700/70 bg-slate-900/60 text-slate-300 hover:border-slate-500'
                  }`}
                >
                  <div className="text-xs font-bold">{title}</div>
                  <div className="mt-0.5 text-[10px] text-slate-400">{sub}</div>
                </button>
              ))}
            </div>
          </div>

          <label className="mb-5 flex cursor-pointer items-center gap-2 text-xs text-slate-300">
            <input
              type="checkbox"
              checked={fastMode}
              onChange={(e) => setFastMode(e.target.checked)}
              className="h-4 w-4 rounded border-slate-600 bg-slate-900 accent-amber-500"
            />
            <Zap className="h-3.5 w-3.5 text-amber-400" />
            Быстрый режим (фазы по 15–22 сек, аномалии с 1-й ночи)
          </label>

          {error && (
            <div className="mb-4 rounded-lg border border-red-500/40 bg-red-950/40 px-3 py-2 text-xs text-red-200">
              {error}
            </div>
          )}

          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            <button
              type="button"
              disabled={busy}
              onClick={() => createRoom()}
              className="btn-amber flex items-center justify-center gap-2 rounded-lg px-4 py-3 text-sm disabled:opacity-50"
            >
              <Play className="h-4 w-4" /> Создать комнату
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => createRoom(true)}
              className="btn-ghost flex items-center justify-center gap-2 rounded-lg px-4 py-3 text-sm disabled:opacity-50"
            >
              <Users className="h-4 w-4 text-amber-400" /> Быстрый тест с ботами
            </button>
          </div>

          <form onSubmit={handleJoin} className="mt-5 border-t border-slate-700/60 pt-4">
            <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-slate-400">
              Войти по коду комнаты
            </label>
            <div className="flex gap-2">
              <input
                type="text"
                value={joinCode}
                onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                maxLength={8}
                placeholder="Например: AB12CD"
                className="min-w-0 flex-1 rounded-lg border border-slate-700 bg-slate-950/90 px-3 py-2 text-sm uppercase tracking-widest text-slate-100 placeholder-slate-500 outline-none focus:border-amber-500"
              />
              <button
                type="submit"
                className="btn-ghost flex items-center gap-1.5 rounded-lg px-4 py-2 text-sm font-semibold"
              >
                Войти <ArrowRight className="h-4 w-4" />
              </button>
            </div>
          </form>
        </div>

        {/* Highlights strip */}
        <section className="mx-auto mt-6 grid w-full max-w-2xl grid-cols-3 gap-2 text-center text-[11px] text-slate-400">
          <div className="panel-dusk rounded-lg p-2.5">
            <div className="font-mono text-sm font-bold text-amber-300">30</div>
            <div>уникальных профессий</div>
          </div>
          <div className="panel-dusk rounded-lg p-2.5">
            <div className="font-mono text-sm font-bold text-amber-300">32</div>
            <div>игровых предмета</div>
          </div>
          <div className="panel-dusk rounded-lg p-2.5">
            <div className="font-mono text-sm font-bold text-amber-300">5</div>
            <div>убежищ + Талисманы</div>
          </div>
        </section>
      </div>
    </main>
  );
}
