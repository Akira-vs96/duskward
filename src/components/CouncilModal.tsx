'use client';

import React, { useMemo, useState } from 'react';
import { Search, Shield, Eye, X, Vote, AlertCircle } from 'lucide-react';
import type { DossierFieldKey, RoomStateSnapshot } from '@/game/types';

interface CouncilModalProps {
  state: RoomStateSnapshot;
  mode: 'council' | 'dossier';
  onClose?: () => void;
  onRevealField: (field: DossierFieldKey) => void;
  onNominate: (targetId: string) => void;
  onVote: (targetId: string) => void;
  onAbility: (targetId: string) => void;
}

const FIELD_LABELS: Array<{ key: DossierFieldKey; label: string }> = [
  { key: 'profession', label: 'Профессия' },
  { key: 'skill', label: 'Навык' },
  { key: 'phobia', label: 'Фобия / Слабость' },
  { key: 'secret', label: 'Секрет' },
  { key: 'hobbyLuggage', label: 'Хобби / Багаж' },
  { key: 'ageHealth', label: 'Возраст и здоровье' },
  { key: 'dayHistory', label: 'История дня' },
];

export function CouncilModal({
  state,
  mode,
  onClose,
  onRevealField,
  onNominate,
  onVote,
  onAbility,
}: CouncilModalProps) {
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<'all' | 'alive' | 'revealed' | 'nominated'>('all');

  const isCouncil =
    state.phase === 'COUNCIL_NOMINATE' ||
    state.phase === 'COUNCIL_DEFEND' ||
    state.phase === 'COUNCIL_VOTE';

  const self = state.self;
  const selfPub = self ? state.players.find((p) => p.id === self.id) : null;
  const secondsLeft = Math.max(0, Math.ceil((state.phaseEndsAt - Date.now()) / 1000));

  const filteredPlayers = useMemo(() => {
    const q = query.trim().toLowerCase();
    return state.players.filter((p) => {
      if (filter === 'alive' && (p.status === 'DEAD' || p.status === 'EXILED')) return false;
      if (filter === 'revealed' && p.revealedCount === 0) return false;
      if (filter === 'nominated' && !p.isNominated) return false;
      if (q) {
        const hay = `${p.name} ${p.revealedProfession ?? ''} ${p.revealedDossier.skill ?? ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [state.players, query, filter]);

  const canUseCouncilAbility =
    self &&
    !self.abilityUsedMatch &&
    (self.trueProfessionId === 'journalist' ||
      self.trueProfessionId === 'psychologist' ||
      self.trueProfessionId === 'sheriff');

  return (
    <div className="fixed inset-0 z-40 flex items-end justify-center bg-black/70 p-2 backdrop-blur-sm md:items-center md:p-6">
      <div className="panel-dusk flex max-h-[90vh] w-full max-w-5xl flex-col overflow-hidden rounded-xl border border-amber-500/35">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-700/70 bg-slate-950/70 px-4 py-3">
          <div>
            <h2 className="flex items-center gap-2 text-base font-bold tracking-wide text-amber-300 md:text-lg">
              <Shield className="h-5 w-5" />
              {mode === 'dossier'
                ? 'ДОСЬЕ «БУНКЕРА» И ГОРОДОК'
                : state.phase === 'COUNCIL_NOMINATE'
                ? 'МЕГА-СОВЕТ: ЭТАП 1 — ВЫДВИЖЕНИЕ'
                : state.phase === 'COUNCIL_DEFEND'
                ? 'МЕГА-СОВЕТ: ЭТАП 2 — ЗАЩИТА'
                : 'СОВЕТ «БУНКЕРА» — ГОЛОСОВАНИЕ'}
            </h2>
            <p className="text-xs text-slate-400">
              Еда: <span className="text-amber-200">{state.foodStock}</span> / нужно{' '}
              <span className="text-amber-200">{state.foodNeeded}</span> • Койки:{' '}
              <span className="text-sky-200">{state.totalBeds}</span> • Живых:{' '}
              <span className="text-emerald-300">
                {state.players.filter((p) => p.status !== 'DEAD' && p.status !== 'EXILED').length}
              </span>
              {isCouncil && (
                <span className="ml-2 rounded bg-amber-600/25 px-1.5 py-0.5 text-amber-200">
                  {secondsLeft}с
                </span>
              )}
            </p>
          </div>
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-slate-600/60 bg-slate-900 p-1.5 text-slate-300 hover:text-white"
              aria-label="Закрыть"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>

        {/* Own dossier quick reveal */}
        {self && (
          <div className="border-b border-slate-700/60 bg-slate-900/50 px-4 py-2.5">
            <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-semibold text-amber-200">
                Ваше досье ({self.faction === 'INFECTED' ? 'ЗАРАЖЁННЫЙ' : self.faction === 'PARANOID' ? 'ПАРАНОИК' : self.faction === 'WITNESS' ? 'СВИДЕТЕЛЬ' : 'ВЫЖИВШИЙ'})
              </span>
              <span className="text-slate-400">Нажмите на поле, чтобы раскрыть его всем</span>
            </div>
            <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4 lg:grid-cols-7">
              {FIELD_LABELS.map(({ key, label }) => {
                const isRevealed = self.dossier.revealedFields[key];
                let value = '';
                if (key === 'profession') value = self.dossier.profession;
                else if (key === 'skill') value = self.dossier.skill;
                else if (key === 'phobia') value = self.dossier.phobia;
                else if (key === 'secret') value = self.dossier.secret;
                else if (key === 'hobbyLuggage') value = self.dossier.hobbyLuggage;
                else if (key === 'ageHealth') value = `${self.dossier.age}л • ${self.dossier.healthText}`;
                else value = self.dossier.dayHistory[self.dossier.dayHistory.length - 1] || '—';

                return (
                  <button
                    key={key}
                    type="button"
                    disabled={isRevealed}
                    onClick={() => onRevealField(key)}
                    className={`rounded border p-1.5 text-left text-[10px] transition ${
                      isRevealed
                        ? 'border-emerald-500/50 bg-emerald-950/40 text-emerald-100'
                        : 'border-slate-700 bg-slate-950/70 text-slate-300 hover:border-amber-500/60'
                    }`}
                  >
                    <div className="flex items-center justify-between font-bold uppercase text-slate-400">
                      <span className="truncate">{label}</span>
                      <Eye className="h-3 w-3 shrink-0" />
                    </div>
                    <div className="mt-0.5 line-clamp-2 leading-tight">{value}</div>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Search & filters */}
        <div className="flex flex-wrap items-center gap-2 border-b border-slate-700/50 px-4 py-2">
          <div className="relative min-w-[180px] flex-1">
            <Search className="absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Поиск по нику или профессии…"
              className="w-full rounded-lg bg-slate-950/90 py-1.5 pl-8 pr-3 text-xs text-slate-100 placeholder-slate-500 outline-none ring-1 ring-slate-700 focus:ring-amber-500"
            />
          </div>
          <div className="flex flex-wrap gap-1 text-[11px]">
            {(
              [
                ['all', 'Все'],
                ['alive', 'Живые'],
                ['revealed', 'Раскрытые'],
                ['nominated', 'Кандидаты'],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setFilter(id)}
                className={`rounded-md px-2.5 py-1 font-medium ${
                  filter === id
                    ? 'bg-amber-600/35 text-amber-200 border border-amber-500/50'
                    : 'bg-slate-900 text-slate-400 border border-slate-700/60'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {state.phase === 'COUNCIL_VOTE' && self && (
            <button
              type="button"
              disabled={selfPub?.hasVoted}
              onClick={() => onVote('SKIP')}
              className="btn-ghost rounded-md px-3 py-1 text-xs disabled:opacity-50"
            >
              Воздержаться
            </button>
          )}
        </div>

        {/* 30-player compact dossier grid */}
        <div className="flex-1 overflow-y-auto p-3">
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {filteredPlayers.map((p) => {
              const dead = p.status === 'DEAD' || p.status === 'EXILED';
              const isSelf = self?.id === p.id;
              return (
                <div
                  key={p.id}
                  className={`rounded-lg border p-2.5 text-xs ${
                    dead
                      ? 'border-slate-800 bg-slate-950/40 opacity-55'
                      : p.isNominated
                      ? 'border-red-500/60 bg-red-950/20'
                      : 'border-slate-700/70 bg-slate-900/65'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-2">
                      <span
                        className="h-2.5 w-2.5 shrink-0 rounded-full"
                        style={{ backgroundColor: p.badgeColor }}
                      />
                      <span className="truncate font-bold text-slate-100">
                        {p.name} {isSelf && <span className="text-amber-300">(Вы)</span>}
                      </span>
                    </div>
                    <span className="shrink-0 rounded bg-slate-800 px-1.5 py-0.5 text-[10px] text-slate-300">
                      {p.status === 'DEAD'
                        ? 'Мёртв'
                        : p.status === 'EXILED'
                        ? 'Изгнан'
                        : p.status === 'JAILED'
                        ? 'Карцер'
                        : `${p.revealedCount}/7`}
                    </span>
                  </div>

                  <div className="mt-1 space-y-0.5 text-[11px] text-slate-300">
                    <div>
                      <span className="text-slate-500">Проф.:</span>{' '}
                      <span className="text-amber-200">{p.revealedProfession ?? 'Скрыта'}</span>
                    </div>
                    {p.revealedDossier.skill && (
                      <div className="truncate">
                        <span className="text-slate-500">Навык:</span> {p.revealedDossier.skill}
                      </div>
                    )}
                    {p.revealedDossier.phobia && (
                      <div className="truncate text-rose-200">
                        <span className="text-slate-500">Фобия:</span> {p.revealedDossier.phobia}
                      </div>
                    )}
                    {p.revealedDossier.secret && (
                      <div className="truncate text-sky-200">
                        <span className="text-slate-500">Секрет:</span> {p.revealedDossier.secret}
                      </div>
                    )}
                  </div>

                  {/* Vote / Nominate / Ability actions */}
                  {!dead && !isSelf && self && (
                    <div className="mt-2 flex flex-wrap gap-1">
                      {state.phase === 'COUNCIL_NOMINATE' && (
                        <button
                          type="button"
                          disabled={selfPub?.hasVoted}
                          onClick={() => onNominate(p.id)}
                          className="btn-amber flex items-center gap-1 rounded px-2 py-1 text-[10px] disabled:opacity-40"
                        >
                          <AlertCircle className="h-3 w-3" /> Выдвинуть ({p.nominationVotes})
                        </button>
                      )}
                      {state.phase === 'COUNCIL_VOTE' && (
                        <button
                          type="button"
                          disabled={selfPub?.hasVoted}
                          onClick={() => onVote(p.id)}
                          className="flex items-center gap-1 rounded bg-red-700/80 px-2 py-1 text-[10px] font-bold text-white hover:bg-red-600 disabled:opacity-40"
                        >
                          <Vote className="h-3 w-3" /> Голос ({p.voteCount})
                        </button>
                      )}
                      {canUseCouncilAbility && isCouncil && (
                        <button
                          type="button"
                          onClick={() => onAbility(p.id)}
                          className="btn-ghost rounded px-2 py-1 text-[10px]"
                        >
                          Способность
                        </button>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* Council Log */}
        {state.councilLog.length > 0 && (
          <div className="border-t border-slate-700/60 bg-slate-950/75 px-4 py-2 text-[11px] text-amber-200/90">
            {state.councilLog[state.councilLog.length - 1]}
          </div>
        )}
      </div>
    </div>
  );
}
