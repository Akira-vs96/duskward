'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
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
  HelpCircle,
  Gamepad2,
  MessageSquare,
  RotateCw,
  X,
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
import {
  BUILDING_LIST,
  FARWAY_TREE,
  GENERATOR_POS,
  RADIO_TOWER_POS,
} from '@/game/mapTown';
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

type TouchMode = 'auto' | 'on' | 'off';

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
  const [helpOpen, setHelpOpen] = useState(false);
  const [chatDrawerOpen, setChatDrawerOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [touchMode, setTouchMode] = useState<TouchMode>('auto');
  const [isTouchDevice, setIsTouchDevice] = useState(false);
  const [isPortrait, setIsPortrait] = useState(false);
  const [dismissRotateBanner, setDismissRotateBanner] = useState(false);
  const [sprinting, setSprinting] = useState(false);

  const deltaRef = useRef<DeltaPacket | null>(null);
  const aimAngleRef = useRef<number>(0);
  const keysRef = useRef<Set<string>>(new Set());
  const moveVecRef = useRef<{ dx: number; dy: number }>({ dx: 0, dy: 0 });
  const sprintRef = useRef(false);
  const lastPhaseRef = useRef<string>('LOBBY');
  const stateRef = useRef<RoomStateSnapshot | null>(null);
  stateRef.current = state;

  useEffect(() => {
    const id = setInterval(() => setNowMs(Date.now()), 250);
    return () => clearInterval(id);
  }, []);

  useEffect(() => {
    const detect = () => {
      const coarse = window.matchMedia?.('(pointer: coarse)').matches ?? false;
      const touch = coarse || navigator.maxTouchPoints > 0;
      setIsTouchDevice(touch);
      setIsPortrait(window.innerHeight > window.innerWidth);
    };
    detect();
    window.addEventListener('resize', detect);
    window.addEventListener('orientationchange', detect);
    return () => {
      window.removeEventListener('resize', detect);
      window.removeEventListener('orientationchange', detect);
    };
  }, []);

  const showToast = useCallback((text: string) => {
    setToast(text);
    setTimeout(() => {
      setToast((curr) => (curr === text ? null : curr));
    }, 3000);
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

  const emitInputNow = useCallback((dx: number, dy: number, sprint: boolean) => {
    moveVecRef.current = { dx, dy };
    sprintRef.current = sprint;
    getSocket().emit('player:input', { dx, dy, sprint });
  }, []);

  const handleToggleFlashlight = useCallback(() => {
    getSocket().emit('player:toggle_flashlight');
    playSfx('click');
  }, []);

  const handleInteract = useCallback(() => {
    getSocket().emit('player:interact');
    playSfx('repair');
  }, []);

  const handleAbility = useCallback(() => {
    getSocket().emit('player:ability');
    playSfx('click');
  }, []);

  const handleUseItem = useCallback((itemId: string) => {
    getSocket().emit('player:use_item', { itemId });
    playSfx('click');
  }, []);

  const handleMobileMove = useCallback(
    (dx: number, dy: number) => {
      emitInputNow(dx, dy, sprintRef.current);
    },
    [emitInputNow]
  );

  const handleAim = useCallback((angle: number) => {
    aimAngleRef.current = angle;
  }, []);

  const handleSprintChange = useCallback(
    (active: boolean) => {
      setSprinting(active);
      emitInputNow(moveVecRef.current.dx, moveVecRef.current.dy, active);
    },
    [emitInputNow]
  );

  // Unified PC keyboard controls
  useEffect(() => {
    const emitFromKeys = () => {
      const k = keysRef.current;
      let dx = 0;
      let dy = 0;
      if (k.has('KeyA') || k.has('ArrowLeft')) dx -= 1;
      if (k.has('KeyD') || k.has('ArrowRight')) dx += 1;
      if (k.has('KeyW') || k.has('ArrowUp')) dy -= 1;
      if (k.has('KeyS') || k.has('ArrowDown')) dy += 1;
      const sprint = k.has('ShiftLeft') || k.has('ShiftRight');
      setSprinting(sprint);
      emitInputNow(dx, dy, sprint);
      if (dx !== 0 || dy !== 0) {
        aimAngleRef.current = Math.atan2(dy, dx);
      }
    };

    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;

      if (e.code === 'Tab') {
        e.preventDefault();
        setDossierOpen((v) => !v);
        return;
      }
      if (e.code === 'Enter') {
        e.preventDefault();
        setChatDrawerOpen(true);
        setTimeout(() => {
          const inp = document.querySelector<HTMLInputElement>('input[type="text"], input:not([type])');
          inp?.focus();
        }, 40);
        return;
      }
      if (e.code === 'KeyE') {
        handleInteract();
        return;
      }
      if (e.code === 'KeyF') {
        handleToggleFlashlight();
        return;
      }
      if (e.code === 'KeyQ' || e.code === 'Space') {
        e.preventDefault();
        handleAbility();
        return;
      }
      if (['Digit1', 'Digit2', 'Digit3', 'Digit4', 'Digit5'].includes(e.code)) {
        const slotIdx = Number(e.code.slice(5)) - 1;
        const itemId = stateRef.current?.self?.inventory[slotIdx];
        if (itemId) handleUseItem(itemId);
        return;
      }
      if (
        ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'ShiftLeft', 'ShiftRight'].includes(
          e.code
        )
      ) {
        keysRef.current.add(e.code);
        emitFromKeys();
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (keysRef.current.delete(e.code)) {
        emitFromKeys();
      }
    };

    const onBlur = () => {
      keysRef.current.clear();
      setSprinting(false);
      emitInputNow(0, 0, false);
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    };
  }, [emitInputNow, handleAbility, handleInteract, handleToggleFlashlight, handleUseItem]);

  const toggleMute = () => {
    const next = !isAudioMuted();
    setAudioMuted(next);
    setMuted(next);
  };

  const cycleTouchMode = () => {
    setTouchMode((m) => (m === 'auto' ? 'on' : m === 'on' ? 'off' : 'auto'));
  };

  const copyCode = () => {
    navigator.clipboard?.writeText(code).catch(() => undefined);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  // Dynamic primary action label for touch button
  const actionLabel = useMemo(() => {
    if (!state?.self) return 'Действие';
    const me = state.players.find((p) => p.id === state.self?.id);
    if (!me) return 'Действие';
    if (state.lootNodes.some((n) => Math.hypot(n.x - me.x, n.y - me.y) <= 84)) return 'Взять';
    if (Math.hypot(me.x - GENERATOR_POS.x, me.y - GENERATOR_POS.y) <= 115) return 'Чинить';
    if (Math.hypot(me.x - RADIO_TOWER_POS.x, me.y - RADIO_TOWER_POS.y) <= 115) return 'Вышка';
    if (state.farwayTreeOpen && Math.hypot(me.x - FARWAY_TREE.x, me.y - FARWAY_TREE.y) <= 105) return 'Дерево';
    const nearDoor = BUILDING_LIST.find((b) =>
      b.doors.some((d) => Math.hypot(d.x + d.w / 2 - me.x, d.y + d.h / 2 - me.y) <= 84)
    );
    if (nearDoor) {
      const bs = state.buildings.find((b) => b.id === nearDoor.id);
      return bs?.doorOpen ? 'Закрыть' : 'Открыть';
    }
    if (BUILDING_LIST.some((b) => Math.hypot(b.talismanPos.x - me.x, b.talismanPos.y - me.y) <= 90)) {
      return 'Талисман';
    }
    return 'Действие';
  }, [state]);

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

  const touchVisible = touchMode === 'on' || (touchMode === 'auto' && isTouchDevice);
  const cooldownMs = state.self ? Math.max(0, state.self.abilityCooldownUntil - nowMs) : 0;
  const cooldownSec = Math.ceil(cooldownMs / 1000);
  const cooldownPct = Math.min(1, cooldownMs / 15_000);
  const touchModeLabel = touchMode === 'auto' ? 'Авто' : touchMode === 'on' ? 'Вкл' : 'Выкл';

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
                      state.settings.preset === id ? 'btn-amber' : 'btn-ghost text-slate-300'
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

  // ACTIVE GAME VIEW (100dvw x 100dvh, touch-action: none, landscape-friendly)
  return (
    <div className="game-viewport relative bg-[#0b0c10]">
      <GameCanvas
        state={state}
        deltaRef={deltaRef}
        aimAngleRef={aimAngleRef}
        onInteract={handleInteract}
        onToggleFlashlight={handleToggleFlashlight}
      />

      {/* Compact single-row Top HUD Bar (safe on 844x390 landscape phone) */}
      <header className="pointer-events-none fixed inset-x-0 top-0 z-20 flex items-center justify-between gap-1.5 px-2 py-1.5">
        <div className="pointer-events-auto panel-dusk flex items-center gap-1.5 rounded-lg px-2 py-1 text-[11px]">
          <span className="hidden font-mono font-black tracking-wider text-amber-300 sm:inline">DUSKWARD</span>
          <span className="whitespace-nowrap rounded bg-slate-800 px-1.5 py-0.5 font-semibold text-slate-100">
            Д{state.day}•{PHASE_NAMES[state.phase] || state.phase}
          </span>
          {secondsLeft > 0 && (
            <span className="whitespace-nowrap rounded bg-amber-600/30 px-1.5 py-0.5 font-mono text-amber-200">
              {secondsLeft}с
            </span>
          )}
          <span className="flex items-center gap-0.5 whitespace-nowrap text-amber-300">
            <Wrench className="h-3 w-3" /> {state.generatorProgress}%
          </span>
          <span className="flex items-center gap-0.5 whitespace-nowrap text-sky-300">
            <Radio className="h-3 w-3" /> {state.radioProgress}%
          </span>
          {!state.self && (
            <span className="hidden items-center gap-1 rounded bg-slate-700/80 px-1.5 py-0.5 text-[10px] sm:flex">
              <Eye className="h-3 w-3" /> Зритель
            </span>
          )}
        </div>

        <div className="pointer-events-auto flex items-center gap-1">
          {isHost && state.phase !== 'ENDED' && (
            <button
              type="button"
              onClick={() => getSocket().emit('host:next_phase')}
              className="btn-ghost flex items-center gap-1 rounded-lg px-2 py-1 text-[11px]"
              title="Следующая фаза"
            >
              <SkipForward className="h-3.5 w-3.5" />
              <span className="hidden lg:inline">Фаза</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setChatDrawerOpen((v) => !v)}
            className={`btn-ghost flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] ${
              touchVisible ? 'flex' : 'md:hidden'
            }`}
            title="Чат"
          >
            <MessageSquare className="h-3.5 w-3.5 text-sky-300" />
            <span className="hidden sm:inline">Чат</span>
          </button>
          <button
            type="button"
            onClick={() => setDossierOpen(true)}
            className="btn-ghost flex items-center gap-1 rounded-lg px-2 py-1 text-[11px]"
            title="Досье (Tab)"
          >
            <ClipboardList className="h-3.5 w-3.5 text-amber-300" />
            <span className="hidden sm:inline">Досье</span>
          </button>
          <button
            type="button"
            onClick={cycleTouchMode}
            className={`btn-ghost flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] ${
              touchVisible ? 'border-amber-400/60 text-amber-200' : ''
            }`}
            title="Сенсорные кнопки: Авто / Вкл / Выкл"
          >
            <Gamepad2 className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">{touchModeLabel}</span>
          </button>
          <button
            type="button"
            onClick={() => setHelpOpen(true)}
            className="btn-ghost rounded-lg p-1.5 text-amber-200"
            title="Управление (?)"
            aria-label="Справка по управлению"
          >
            <HelpCircle className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={toggleMute}
            className="btn-ghost rounded-lg p-1.5"
            aria-label="Звук"
          >
            {muted ? <VolumeX className="h-3.5 w-3.5 text-slate-400" /> : <Volume2 className="h-3.5 w-3.5 text-amber-300" />}
          </button>
        </div>
      </header>

      {/* Bottom-left: Desktop Role & Inventory + Chat (hidden when touch controls are active) */}
      {!touchVisible && (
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
              <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
                <div
                  className="h-full bg-gradient-to-r from-amber-500 to-emerald-400"
                  style={{ width: `${Math.round((state.self.stamina / Math.max(1, state.self.maxStamina)) * 100)}%` }}
                />
              </div>
              <div className="mt-2 flex items-center gap-1.5">
                {state.self.inventory.map((itemId, idx) => {
                  const it = getItem(itemId);
                  return (
                    <button
                      key={`${itemId}_${idx}`}
                      type="button"
                      onClick={() => handleUseItem(itemId)}
                      title={`${idx + 1}: ${it.name} — ${it.shortDesc}`}
                      className="relative flex h-10 w-10 items-center justify-center rounded border border-slate-600/70 bg-slate-950/90 hover:border-amber-400"
                    >
                      <img
                        src={getItemIconUrl(itemId)}
                        alt={it.name}
                        className="pixelated h-8 w-8 object-contain"
                      />
                      <span className="absolute -top-1 -left-1 rounded bg-slate-950 px-1 text-[9px] text-slate-400">
                        {idx + 1}
                      </span>
                    </button>
                  );
                })}
                <span className="ml-auto text-[10px] text-slate-400">
                  {cooldownSec > 0 ? `Q: ${cooldownSec}с` : 'E • F • Q'}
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
      )}

      {/* Drawer Chat overlay when toggled on mobile/touch */}
      {chatDrawerOpen && (
        <div className="fixed inset-y-12 left-2 z-40 w-[300px] max-w-[92vw]">
          <div className="relative">
            <button
              type="button"
              onClick={() => setChatDrawerOpen(false)}
              className="absolute top-1 right-1 z-50 rounded bg-slate-800 p-1 text-slate-200"
              aria-label="Закрыть чат"
            >
              <X className="h-3.5 w-3.5" />
            </button>
            <ChatPanel
              messages={messages}
              self={state.self}
              onSend={(channel, text) => getSocket().emit('chat:send', { channel, text })}
              onRadioChannelChange={(ch) => getSocket().emit('player:set_radio', { channel: ch })}
            />
          </div>
        </div>
      )}

      {/* Landscape Touch HUD */}
      <MobileControls
        visible={touchVisible && Boolean(state.self)}
        actionLabel={actionLabel}
        flashlightOn={Boolean(state.self?.flashlightOn)}
        sprinting={sprinting}
        stamina={state.self?.stamina ?? 0}
        maxStamina={state.self?.maxStamina ?? 100}
        cooldownPct={cooldownPct}
        cooldownSec={cooldownSec}
        inventory={state.self?.inventory ?? []}
        onMove={handleMobileMove}
        onAim={handleAim}
        onInteract={handleInteract}
        onAbility={handleAbility}
        onToggleFlashlight={handleToggleFlashlight}
        onSprint={handleSprintChange}
        onUseItem={handleUseItem}
      />

      {/* Non-blocking portrait rotation hint for touch devices */}
      {isTouchDevice && isPortrait && !dismissRotateBanner && (
        <div className="fixed inset-x-3 top-14 z-50 flex items-center justify-between gap-2 rounded-xl border border-amber-400/50 bg-slate-950/92 px-3 py-2.5 text-xs shadow-2xl backdrop-blur">
          <div className="flex items-center gap-2 text-amber-100">
            <RotateCw className="h-4 w-4 shrink-0 text-amber-400" />
            <span>Поверните экран горизонтально для удобной игры</span>
          </div>
          <button
            type="button"
            onClick={() => setDismissRotateBanner(true)}
            className="btn-ghost shrink-0 rounded-lg px-2 py-1 text-[10px]"
          >
            Продолжить вертикально
          </button>
        </div>
      )}

      {/* Controls Cheat Sheet Modal (?) */}
      {helpOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
          onClick={() => setHelpOpen(false)}
        >
          <div
            className="panel-dusk w-full max-w-md rounded-xl border border-amber-500/40 p-4 text-xs"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-sm font-bold text-amber-300">Управление Duskward</h2>
              <button
                type="button"
                onClick={() => setHelpOpen(false)}
                className="btn-ghost rounded p-1"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <div className="font-bold text-slate-200">ПК (клавиатура и мышь)</div>
                <p><kbd className="rounded bg-slate-800 px-1">WASD</kbd> / Стрелки — ходьба</p>
                <p><kbd className="rounded bg-slate-800 px-1">Shift</kbd> — бег (стамина)</p>
                <p><kbd className="rounded bg-slate-800 px-1">E</kbd> / ЛКМ — взаимодействие</p>
                <p><kbd className="rounded bg-slate-800 px-1">F</kbd> / ПКМ — фонарь (на курсор)</p>
                <p><kbd className="rounded bg-slate-800 px-1">Q</kbd> / <kbd className="rounded bg-slate-800 px-1">Space</kbd> — навык / саботаж</p>
                <p><kbd className="rounded bg-slate-800 px-1">1–5</kbd> — слот инвентаря</p>
                <p><kbd className="rounded bg-slate-800 px-1">Tab</kbd> — Досье «Бункера»</p>
                <p><kbd className="rounded bg-slate-800 px-1">Enter</kbd> — открыть чат</p>
              </div>
              <div className="space-y-1.5">
                <div className="font-bold text-slate-200">Телефон (Landscape)</div>
                <p><b>Джойстик слева</b> — 360° движение и поворот луча фонаря</p>
                <p><b>ДЕЙСТВИЕ</b> — дверь, лут, ремонт, Талисман</p>
                <p><b>НАВЫК</b> — активная способность (к/д 15с)</p>
                <p><b>Свет</b> — вкл/выкл фонарь</p>
                <p><b>Бег</b> — удерживайте для ускорения</p>
                <p><b>Кнопка с геймпадом</b> вверху — <i>Авто / Вкл / Выкл</i> сенсорного HUD</p>
              </div>
            </div>
          </div>
        </div>
      )}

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
        <div className="pointer-events-none fixed top-12 left-1/2 z-50 -translate-x-1/2 rounded-lg border border-amber-500/50 bg-slate-950/95 px-3 py-1.5 text-[11px] text-amber-200 shadow-xl">
          {toast}
        </div>
      )}
    </div>
  );
}
