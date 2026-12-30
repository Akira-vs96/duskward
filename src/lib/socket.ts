'use client';

import { io, Socket } from 'socket.io-client';

let socketInstance: Socket | null = null;

export function getSocket(): Socket {
  if (!socketInstance) {
    socketInstance = io({
      transports: ['websocket', 'polling'],
      autoConnect: true,
      reconnectionAttempts: 12,
      reconnectionDelay: 800,
    });
  }
  return socketInstance;
}

export function getOrCreateSessionToken(): string {
  if (typeof window === 'undefined') return 'ssr-token';
  const key = 'duskward_session_token';
  let token = window.localStorage.getItem(key);
  if (!token) {
    token =
      typeof crypto !== 'undefined' && crypto.randomUUID
        ? crypto.randomUUID()
        : `dw_${Date.now()}_${Math.random().toString(36).slice(2)}`;
    window.localStorage.setItem(key, token);
  }
  return token;
}

export function getSavedPlayerName(): string {
  if (typeof window === 'undefined') return '';
  return window.localStorage.getItem('duskward_player_name') || '';
}

export function savePlayerName(name: string) {
  if (typeof window === 'undefined') return;
  window.localStorage.setItem('duskward_player_name', name.trim().slice(0, 22));
}
