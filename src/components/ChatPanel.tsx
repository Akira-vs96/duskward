'use client';

import React, { useEffect, useRef, useState } from 'react';
import { Send, Radio, Skull, AlertTriangle, MessageSquare } from 'lucide-react';
import type { ChatMessage, SelfPlayerPrivate } from '@/game/types';

interface ChatPanelProps {
  messages: ChatMessage[];
  self: SelfPlayerPrivate | null;
  onSend: (channel: ChatMessage['channel'], text: string) => void;
  onRadioChannelChange: (ch: number) => void;
  compact?: boolean;
}

export function ChatPanel({ messages, self, onSend, onRadioChannelChange, compact }: ChatPanelProps) {
  const [channel, setChannel] = useState<ChatMessage['channel']>('proximity');
  const [draft, setDraft] = useState('');
  const listRef = useRef<HTMLDivElement | null>(null);
  const pinnedToBottomRef = useRef(true);

  const hasWalkie = Boolean(self?.inventory.includes('walkie_talkie'));
  const isInfected = self?.faction === 'INFECTED';
  const isDead = !self || self.isSpectator || self.dossier.healthText === 'Мёртв' || self.dossier.healthText === 'Изгнан';

  useEffect(() => {
    if (isDead && channel !== 'dead') setChannel('dead');
  }, [isDead, channel]);

  useEffect(() => {
    const el = listRef.current;
    if (el && pinnedToBottomRef.current) {
      el.scrollTop = el.scrollHeight;
    }
  }, [messages]);

  const handleScroll = () => {
    const el = listRef.current;
    if (!el) return;
    pinnedToBottomRef.current = el.scrollHeight - el.scrollTop - el.clientHeight < 48;
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const text = draft.trim();
    if (!text) return;
    onSend(channel, text);
    setDraft('');
    pinnedToBottomRef.current = true;
  };

  const filtered = messages.filter((m) => {
    if (m.channel === 'system') return true;
    if (channel === 'dead') return m.channel === 'dead' || m.channel === 'proximity';
    if (channel === 'infected') return m.channel === 'infected';
    if (channel.startsWith('radio')) return m.channel === channel;
    return m.channel === 'proximity';
  });

  return (
    <div className={`panel-dusk flex flex-col rounded-lg ${compact ? 'h-48' : 'h-64 md:h-72'}`}>
      {/* Channel tabs */}
      <div className="flex items-center gap-1 border-b border-slate-700/60 p-1.5 text-[11px]">
        <button
          type="button"
          onClick={() => setChannel('proximity')}
          className={`flex items-center gap-1 rounded px-2 py-1 font-medium ${
            channel === 'proximity' ? 'bg-amber-600/30 text-amber-200 border border-amber-500/40' : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          <MessageSquare className="h-3 w-3" /> Рядом
        </button>

        {hasWalkie && (
          <button
            type="button"
            onClick={() => {
              const nextCh = self?.radioChannel ?? 1;
              setChannel(`radio${nextCh}` as ChatMessage['channel']);
            }}
            className={`flex items-center gap-1 rounded px-2 py-1 font-medium ${
              channel.startsWith('radio') ? 'bg-sky-600/30 text-sky-200 border border-sky-500/40' : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <Radio className="h-3 w-3" /> Рация {self?.radioChannel ?? 1}
          </button>
        )}

        {hasWalkie && channel.startsWith('radio') && (
          <div className="ml-auto flex gap-0.5">
            {[1, 2, 3].map((ch) => (
              <button
                key={ch}
                type="button"
                onClick={() => {
                  onRadioChannelChange(ch);
                  setChannel(`radio${ch}` as ChatMessage['channel']);
                }}
                className={`h-5 w-5 rounded text-[10px] font-bold ${
                  self?.radioChannel === ch ? 'bg-sky-500 text-slate-950' : 'bg-slate-800 text-slate-400'
                }`}
              >
                {ch}
              </button>
            ))}
          </div>
        )}

        {isInfected && (
          <button
            type="button"
            onClick={() => setChannel('infected')}
            className={`flex items-center gap-1 rounded px-2 py-1 font-medium ${
              channel === 'infected' ? 'bg-red-700/40 text-red-200 border border-red-500/50' : 'text-red-400/80 hover:text-red-200'
            }`}
          >
            <AlertTriangle className="h-3 w-3" /> Зараж.
          </button>
        )}

        {isDead && (
          <button
            type="button"
            onClick={() => setChannel('dead')}
            className={`flex items-center gap-1 rounded px-2 py-1 font-medium ${
              channel === 'dead' ? 'bg-slate-600/40 text-slate-100 border border-slate-400/40' : 'text-slate-400'
            }`}
          >
            <Skull className="h-3 w-3" /> Духи
          </button>
        )}
      </div>

      {/* Message list */}
      <div ref={listRef} onScroll={handleScroll} className="flex-1 space-y-1 overflow-y-auto px-2.5 py-2 text-xs">
        {filtered.length === 0 && (
          <p className="py-4 text-center text-slate-500">Сообщений пока нет…</p>
        )}
        {filtered.map((m) => (
          <div key={m.id} className="leading-snug">
            {m.channel === 'system' ? (
              <span className="text-amber-300/95">{m.text}</span>
            ) : (
              <>
                <span
                  className={`mr-1.5 font-semibold ${
                    m.channel === 'infected'
                      ? 'text-red-400'
                      : m.channel.startsWith('radio')
                      ? 'text-sky-300'
                      : m.channel === 'dead'
                      ? 'text-slate-400'
                      : 'text-amber-200'
                  }`}
                >
                  {m.senderName}:
                </span>
                <span className={m.distorted ? 'italic text-purple-300' : 'text-slate-200'}>
                  {m.text}
                </span>
              </>
            )}
          </div>
        ))}
      </div>

      {/* Input */}
      <form onSubmit={handleSubmit} className="flex gap-1.5 border-t border-slate-700/60 p-1.5">
        <input
          type="text"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          maxLength={200}
          placeholder={
            channel === 'infected'
              ? 'Шёпот заражённым…'
              : channel.startsWith('radio')
              ? `Канал ${self?.radioChannel ?? 1}…`
              : 'Сказать рядом…'
          }
          className="min-w-0 flex-1 rounded bg-slate-900/90 px-2.5 py-1.5 text-xs text-slate-100 placeholder-slate-500 outline-none ring-1 ring-slate-700 focus:ring-amber-500"
        />
        <button
          type="submit"
          aria-label="Отправить"
          className="btn-amber flex items-center justify-center rounded px-2.5 py-1.5"
        >
          <Send className="h-3.5 w-3.5" />
        </button>
      </form>
    </div>
  );
}
