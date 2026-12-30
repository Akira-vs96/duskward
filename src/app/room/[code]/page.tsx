'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import {
  Volume2,
  VolumeX,
  ClipboardList,
  Bot,
  Play,
  Copy,
  Check,
  SkipForward,
  Radio,
  Wrench,
  LogOut,
  Eye,
} from 'lucide-react';
import {
  getOrCreateSessionToken,
  getSavedPlayerName,
  getSocket,
  savePlayerName,
} from '@/lib/socket';
import { isAudioMuted, playSfx, setAudioMuted } from '@/lib/audio';
import { getItem, getItemIconUrl } from '@/game/items';
import { getProfession } from '@/game/professions';
import type {
  ChatMessage,
  DeltaPacket,
  DossierFieldKey,
  RoomSizePreset,
  RoomStateSnapshot,
} from '@/game/types';
import { GameCanvas } from '@/components/GameCanvas';
import { ChatPanel } from '@/components/ChatPanel';
import { CouncilModal } from '@/components/CouncilModal';
import { MobileControls } from '@/components/MobileControls';

const PHASE_NAMES: Record<string, string> = {
  LOBBY: 'Лобби',
  DAY: 'День',
  COUNCIL_NOMINATE: 'Совет: выдвижение',
  COUNCIL_DEFEND: 'Совет: защита',
  COUNCIL_VOTE: 'Совет: голосование',
  NIGHT: 'Ночь',
  DAWN: 'Рассвет',
  ENDED: 'Финал',
};

export default function RoomPage() {
  const params = useParams();
  const router = useRouter();
  const code = String(params?.code || '').toUpperCase();

  const [state, setState] = useState<RoomStateSnapshot | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [toast, setToast] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [muted, setMuted] = useState(false);
  const [dossierOpen, setDossierOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const deltaRef = useRef<DeltaPacket | null>(null);
  const keysRef = useRef<Set<string>>(new Set());
  const lastPhaseRef = useRef<string>('LOBBY');

  useEffect(() => {
    const id = setInterval(() => setNowMs(Date.now()), 500);
    return () => clearInterval(id);
  }, []);

  const showToast = useCallback((text: string) => {
    setToast(text);
    setTimeout(() => {
      setToast((curr) => (curr === text ? null : curr));
    }, 3200);
  }, []);

  useEffect(() => {
    const socket = getSocket();
    const sessionToken = getOrCreateSessionToken();
    const name = getSavedPlayerName() || 'Выживший';
    savePlayerName(name);

    const doJoin = () => {
      socket.emit(
        'room:join',
        { code, name, sessionToken },
        (res: { ok: boolean; error?: string; spectator?: boolean; reconnected?: boolean }) => {
          if (!res.ok) {
            setError(res.error || 'Не удалось войти в комнату');
          } else if (res.reconnected) {
            showToast('Связь восстановлена — состояние возвращено');
          } else if (res.spectator) {
            showToast('Матч уже идёт: режим Наблюдателя');
          }
        }
      );
    };

    if (socket.connected) doJoin();
    socket.on('connect', doJoin);

    const onState = (snap: RoomStateSnapshot) => {
      setState(snap);
      if (snap.phase !== lastPhaseRef.current) {
        lastPhaseRef.current = snap.phase;
        if (snap.phase === 'NIGHT') playSfx('knock');
        else if (snap.phase === 'DAWN') playSfx('dawn');
        else if (snap.phase.startsWith('COUNCIL')) playSfx('vote');
      }
      if (snap.sirenActive) playSfx('siren');
    };

    const onDelta = (pkt: DeltaPacket) => {
      deltaRef.current = pkt;
    };

    const onChat = (msg: ChatMessage) => {
      setMessages((prev) => [...prev.slice(-140), msg]);
    };

    const onToast = (text: string) => showToast(text);
    const onKicked = () => setError('Эта сессия была открыта в другой вкладке.');

    socket.on('room:state', onState);
    socket.on('room:delta', onDelta);
    socket.on('chat:message', onChat);
    socket.on('toast', onToast);
    socket.on('room:kicked_duplicate', onKicked);

    return () => {
      socket.off('connect', doJoin);
      socket.off('room:state', onState);
      socket.off('room:delta', onDelta);
      socket.off('chat:message', onChat);
      socket.off('toast', onToast);
      socket.off('room:kicked_duplicate', onKicked);
    };
  }, [code, showToast]);

  // Keyboard movement (WASD + Arrows + E interact)
  useEffect(() => {
    const socket = getSocket();

    const emitInput = () => {
      const k = keysRef.current;
      let dx = 0;
      let dy = 0;
      if (k.has('KeyA') || k.has('ArrowLeft')) dx -= 1;
      if (k.has('KeyD') || k.has('ArrowRight')) dx += 1;
      if (k.has('KeyW') || k.has('ArrowUp')) dy -= 1;
      if (k.has('KeyS') || k.has('ArrowDown')) dy += 1;
      socket.emit('player:input', { dx, dy });
    };

    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      if (e.code === 'KeyE') {
        socket.emit('player:interact');
        playSfx('repair');
        return;
      }
      if (['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) {
        keysRef.current.add(e.code);
        emitInput();
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (keysRef.current.delete(e.code)) {
        emitInput();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, []);

  const handleMobileMove = useCallback((dx: number, dy: number) => {
    getSocket().emit('player:input', { dx, dy });
  }, []);

  const handleInteract = useCallback(() => {
    getSocket().emit('player:interact');
    playSfx('click');
  }, []);

  const toggleMute = () => {
    const next = !isAudioMuted();
    setAudioMuted(next);
    setMuted(next);
  };

  const copyCode = () => {
    navigator.clipboard?.writeText(code).catch(() => undefined);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  if (error) {
    return (
      <main className="flex min-h-screen flex-col items-center justify-center bg-[#0b0c10] p-4 text-center">
        <div className="panel-dusk max-w-md rounded-xl p-6">
          <h1 className="text-lg font-bold text-red-400">Ошибка подключения</h1>
          <p className="mt-2 text-sm text-slate-300">{error}</p>
          <button
            type="button"
            onClick={() => router.push('/')}
            className="btn-amber mt-4 rounded-lg px-5 py-2 text-sm"
          >
            На главную
          </button>
        </div>
      </main>
    );
  }

  if (!state) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-[#0b0c10] text-sm text-slate-300">
        Подключение к городку {code}…
      </main>
    );
  }

  const isHost = Boolean(state.self && state.hostId === state.self.id);
  const secondsLeft = state.phaseEndsAt > 0 ? Math.max(0, Math.ceil((state.phaseEndsAt - nowMs) / 1000)) : 0;
  const selfProf = state.self ? getProfession(state.self.displayProfessionId) : null;
  const isCouncil =
    state.phase === 'COUNCIL_NOMINATE' ||
    state.phase === 'COUNCIL_DEFEND' ||
    state.phase === 'COUNCIL_VOTE';

  // LOBBY VIEW
  if (state.phase === 'LOBBY') {
    return (
      <main className="relative min-h-screen overflow-x-hidden bg-[#0b0c10] px-4 py-6">
        <div
          className="pointer-events-none fixed inset-0 bg-cover bg-center opacity-20"
          style={{ backgroundImage: "url('/assets/hero_cover.png')" }}
        />
        <div className="relative z-10 mx-auto max-w-4xl">
          <div className="panel-dusk mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl p-4">
            <div>
              <div className="text-xs uppercase tracking-widest text-slate-400">Лобби Duskward</div>
              <div className="flex items-center gap-2 font-mono text-2xl font-black text-amber-300">
                {state.code}
                <button
                  type="button"
                  onClick={copyCode}
                  className="btn-ghost rounded p-1.5 text-slate-300"
                  aria-label="Скопировать код"
                >
                  {copied ? <Check className="h-4 w-4 text-emerald-400" /> : <Copy className="h-4 w-4" />}
                </button>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <span className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs">
                Игроки: <b className="text-amber-300">{state.players.length}</b> / {state.settings.maxPlayers}
              </span>
              <button
                type="button"
                onClick={() => router.push('/')}
                className="btn-ghost flex items-center gap-1 rounded-lg px-3 py-1.5 text-xs"
              >
                <LogOut className="h-3.5 w-3.5" /> Выход
              </button>
            </div>
          </div>

          {isHost && (
            <div className="panel-dusk mb-4 space-y-3 rounded-xl p-4">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-semibold text-slate-400">Пресет:</span>
                {(
                  [
                    ['small', 'Малый (6)'],
                    ['medium', 'Средний (14)'],
                    ['full', 'Полный Город (24–30)'],
                  ] as const
                ).map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() =>
                      getSocket().emit('lobby:update_settings', { preset: id as RoomSizePreset })
                    }
                    className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${
                      state.settings.preset === id
                        ? 'btn-amber'
                        : 'btn-ghost text-slate-300'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    getSocket().emit('lobby:fill_bots', {
                      targetCount: state.settings.preset === 'small' ? 6 : state.settings.preset === 'medium' ? 14 : 24,
                    })
                  }
                  className="btn-ghost flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs"
                >
                  <Bot className="h-3.5 w-3.5 text-amber-400" /> Заполнить AI-ботами до{' '}
                  {state.settings.preset === 'small' ? 6 : state.settings.preset === 'medium' ? 14 : 24}
                </button>
                {state.settings.preset === 'full' && (
                  <button
                    type="button"
                    onClick={() => getSocket().emit('lobby:fill_bots', { targetCount: 30 })}
                    className="btn-ghost flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs"
                  >
                    <Bot className="h-3.5 w-3.5 text-sky-400" /> До 30 игроков
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => getSocket().emit('lobby:clear_bots')}
                  className="btn-ghost rounded-lg px-3 py-1.5 text-xs text-slate-400"
                >
                  Убрать ботов
                </button>

                <label className="ml-auto flex cursor-pointer items-center gap-1.5 text-xs text-slate-300">
                  <input
                    type="checkbox"
                    checked={state.settings.fastMode}
                    onChange={(e) =>
                      getSocket().emit('lobby:update_settings', { fastMode: e.target.checked })
                    }
                    className="accent-amber-500"
                  />
                  Быстрый режим
                </label>
              </div>

              <button
                type="button"
                onClick={() =>
                  getSocket().emit('lobby:start', (res: { ok: boolean; error?: string }) => {
                    if (!res.ok) showToast(res.error || 'Недостаточно игроков');
                  })
                }
                className="btn-amber flex w-full items-center justify-center gap-2 rounded-lg py-3 text-sm"
              >
                <Play className="h-4 w-4" /> Начать игру ({state.players.length})
              </button>
            </div>
          )}

          {/* Player roster */}
          <div className="panel-dusk rounded-xl p-4">
            <h2 className="mb-3 text-xs font-semibold uppercase tracking-wider text-slate-400">
              Участники ({state.players.length})
            </h2>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 md:grid-cols-5">
              {state.players.map((p) => (
                <div
                  key={p.id}
                  className="flex items-center gap-2 rounded-lg border border-slate-700/70 bg-slate-900/70 px-2.5 py-2 text-xs"
                >
                  <span
                    className="h-2.5 w-2.5 shrink-0 rounded-full"
                    style={{ backgroundColor: p.badgeColor }}
                  />
                  <span className="truncate font-medium text-slate-100">{p.name}</span>
                  {p.isBot && <span className="ml-auto text-[10px] text-slate-500">AI</span>}
                  {p.isHost && <span className="ml-auto text-[10px] text-amber-400">★</span>}
                </div>
              ))}
            </div>
          </div>

          {toast && (
            <div className="fixed bottom-4 left-1/2 z-50 -translate-x-1/2 rounded-lg border border-amber-500/50 bg-slate-950/95 px-4 py-2 text-xs text-amber-200 shadow-xl">
              {toast}
            </div>
          )}
        </div>
      </main>
    );
  }

  // ACTIVE GAME VIEW
  return (
    <div className="relative h-screen w-screen overflow-hidden bg-[#0b0c10]">
      {/* Canvas full viewport */}
      <GameCanvas state={state} deltaRef={deltaRef} onInteract={handleInteract} />

      {/* Top HUD Bar */}
      <header className="pointer-events-none fixed inset-x-0 top-0 z-20 flex flex-wrap items-center justify-between gap-2 p-2 md:p-3">
        <div className="pointer-events-auto panel-dusk flex flex-wrap items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs">
          <span className="font-mono font-black tracking-wider text-amber-300">DUSKWARD</span>
          <span className="rounded bg-slate-800 px-1.5 py-0.5 font-semibold text-slate-100">
            Д{state.day} • {PHASE_NAMES[state.phase] || state.phase}
          </span>
          {secondsLeft > 0 && (
            <span className="rounded bg-amber-600/30 px-1.5 py-0.5 font-mono text-amber-200">
              {secondsLeft}с
            </span>
          )}
          <span className="hidden items-center gap-1 text-amber-300 sm:flex">
            <Wrench className="h-3 w-3" /> Г:{state.generatorProgress}%
          </span>
          <span className="hidden items-center gap-1 text-sky-300 sm:flex">
            <Radio className="h-3 w-3" /> SOS:{state.radioProgress}%
          </span>
          {state.nightAnomaly && state.phase === 'NIGHT' && (
            <span className="rounded bg-purple-900/70 px-1.5 py-0.5 text-[10px] text-purple-200">
              {state.nightAnomaly.name}
            </span>
          )}
          {!state.self && (
            <span className="flex items-center gap-1 rounded bg-slate-700/80 px-1.5 py-0.5 text-[10px] text-slate-100">
              <Eye className="h-3 w-3" /> Наблюдатель
            </span>
          )}
        </div>

        <div className="pointer-events-auto flex items-center gap-1.5 pr-0 md:pr-40">
          {isHost && state.phase !== 'ENDED' && (
            <button
              type="button"
              onClick={() => getSocket().emit('host:next_phase')}
              className="btn-ghost flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-[11px]"
              title="Следующая фаза"
            >
              <SkipForward className="h-3.5 w-3.5" /> <span className="hidden sm:inline">Фаза</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setDossierOpen(true)}
            className="btn-ghost flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-[11px]"
          >
            <ClipboardList className="h-3.5 w-3.5 text-amber-300" />
            <span className="hidden sm:inline">Досье ({state.players.length})</span>
          </button>
          <button
            type="button"
            onClick={toggleMute}
            className="btn-ghost rounded-lg p-1.5"
            aria-label="Звук"
          >
            {muted ? <VolumeX className="h-4 w-4 text-slate-400" /> : <Volume2 className="h-4 w-4 text-amber-300" />}
          </button>
        </div>
      </header>

      {/* Bottom-left: Role & Inventory + Chat (desktop) */}
      <aside className="pointer-events-none fixed bottom-2 left-2 z-20 hidden w-80 flex-col gap-2 md:flex">
        {state.self && selfProf && (
          <div className="pointer-events-auto panel-dusk rounded-lg p-2.5 text-xs">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 font-bold">
                <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: selfProf.color }} />
                <span>{selfProf.name}</span>
              </div>
              <span
                className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${
                  state.self.faction === 'INFECTED'
                    ? 'bg-red-900/70 text-red-200'
                    : state.self.faction === 'PARANOID'
                    ? 'bg-purple-900/70 text-purple-200'
                    : state.self.faction === 'WITNESS'
                    ? 'bg-sky-900/70 text-sky-200'
                    : 'bg-emerald-900/70 text-emerald-200'
                }`}
              >
                {state.self.faction === 'INFECTED'
                  ? 'ЗАРАЖЁННЫЙ'
                  : state.self.faction === 'PARANOID'
                  ? 'ПАРАНОИК'
                  : state.self.faction === 'WITNESS'
                  ? 'СВИДЕТЕЛЬ'
                  : 'ВЫЖИВШИЙ'}
              </span>
            </div>
            <div className="mt-1 text-[10px] text-slate-400">{selfProf.shortAbility}</div>
            {state.self.witnessClue && (
              <div className="mt-1 rounded bg-sky-950/60 px-2 py-1 text-[10px] text-sky-200">
                Наводка Свидетеля: среди «{state.self.witnessClue.names[0]}» и «{state.self.witnessClue.names[1]}» есть Заражённый.
              </div>
            )}
            <div className="mt-2 flex items-center gap-1.5">
              {state.self.inventory.map((itemId, idx) => {
                const it = getItem(itemId);
                return (
                  <button
                    key={`${itemId}_${idx}`}
                    type="button"
                    onClick={() => getSocket().emit('player:use_item', { itemId })}
                    title={`${it.name} — ${it.shortDesc}`}
                    className="flex h-10 w-10 items-center justify-center rounded border border-slate-600/70 bg-slate-950/90 hover:border-amber-400"
                  >
                    <img
                      src={getItemIconUrl(itemId)}
                      alt={it.name}
                      className="pixelated h-8 w-8 object-contain"
                    />
                  </button>
                );
              })}
              <span className="ml-auto text-[10px] text-slate-400">
                WASD / E
              </span>
            </div>
          </div>
        )}
        <div className="pointer-events-auto">
          <ChatPanel
            messages={messages}
            self={state.self}
            onSend={(channel, text) => getSocket().emit('chat:send', { channel, text })}
            onRadioChannelChange={(ch) => getSocket().emit('player:set_radio', { channel: ch })}
          />
        </div>
      </aside>

      {/* Mobile touch controls */}
      <MobileControls
        onMove={handleMobileMove}
        onInteract={handleInteract}
        onOpenDossier={() => setDossierOpen(true)}
        onToggleFlashlight={() => getSocket().emit('player:use_item', { itemId: 'flashlight' })}
      />

      {/* Council / Dossier modal */}
      {(isCouncil || dossierOpen) && (
        <CouncilModal
          state={state}
          mode={isCouncil ? 'council' : 'dossier'}
          onClose={() => setDossierOpen(false)}
          onRevealField={(field: DossierFieldKey) => getSocket().emit('council:reveal', { field })}
          onNominate={(targetId) => getSocket().emit('council:nominate', { targetId })}
          onVote={(targetId) => getSocket().emit('council:vote', { targetId })}
          onAbility={(targetId) => getSocket().emit('council:ability', { targetId })}
        />
      )}

      {/* Dawn Report Modal */}
      {state.phase === 'DAWN' && state.dawnReport && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/65 p-4 backdrop-blur-sm">
          <div className="panel-dusk w-full max-w-md rounded-xl border border-amber-500/40 p-5 text-sm">
            <h2 className="text-lg font-bold text-amber-300">Сводка рассвета • День {state.dawnReport.day}</h2>
            <p className="mt-1 text-xs text-slate-400">
              Генератор: {state.dawnReport.genProgress}% • Радиовышка: {state.dawnReport.radioProgress}%
            </p>
            <ul className="mt-3 space-y-1.5 text-xs text-slate-200">
              {state.dawnReport.notes.map((n, i) => (
                <li key={i} className="rounded bg-slate-900/80 px-2.5 py-1.5">
                  {n}
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}

      {/* Endgame Modal */}
      {state.phase === 'ENDED' && state.winner && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm">
          <div className="panel-dusk w-full max-w-lg rounded-2xl border border-amber-500/50 p-6 text-center">
            <h2 className="text-2xl font-black tracking-wide text-amber-300">{state.winner.title}</h2>
            <p className="mt-2 text-sm text-slate-300">{state.winner.reason}</p>
            <div className="mt-4 flex justify-center gap-4 text-xs text-slate-400">
              <span>Дней: {state.day}</span>
              <span>Генератор: {state.generatorProgress}%</span>
              <span>SOS: {state.radioProgress}%</span>
            </div>
            <button
              type="button"
              onClick={() => router.push('/')}
              className="btn-amber mt-6 rounded-lg px-6 py-2.5 text-sm"
            >
              Вернуться в меню
            </button>
          </div>
        </div>
      )}

      {/* Toast */}
      {toast && (
        <div className="fixed bottom-16 left-1/2 z-50 -translate-x-1/2 rounded-lg border border-amber-500/50 bg-slate-950/95 px-4 py-2 text-xs text-amber-200 shadow-xl md:bottom-5">
          {toast}
        </div>
      )}
    </div>
  );
}
