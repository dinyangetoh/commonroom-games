"use client";

import { create } from "zustand";
import type { RoomSnapshot } from "@/engine/types";

export interface FloatingReaction {
  id: string;
  playerName: string;
  emoji: string;
  at: number;
}

interface OnlineRoomStore {
  connected: boolean;
  snapshot: RoomSnapshot | null;
  myPlayerId: string | null;
  lastError: string | null;
  shakeKey: number;
  eventBanner: string | null;
  reactions: FloatingReaction[];
  setConnected: (connected: boolean) => void;
  setSnapshot: (snapshot: RoomSnapshot | null) => void;
  setMyPlayerId: (id: string | null) => void;
  setError: (msg: string | null, shake?: boolean) => void;
  /** A one-line banner for a big game moment (each game formats its own events) */
  setBanner: (text: string | null) => void;
  pushReaction: (r: { playerName: string; emoji: string; at: number }) => void;
  clearBanner: () => void;
  reset: () => void;
}

export const useOnlineRoomStore = create<OnlineRoomStore>((set) => ({
  connected: false,
  snapshot: null,
  myPlayerId: null,
  lastError: null,
  shakeKey: 0,
  eventBanner: null,
  reactions: [],
  setConnected: (connected) => set({ connected }),
  setSnapshot: (snapshot) => set({ snapshot }),
  setMyPlayerId: (myPlayerId) => set({ myPlayerId }),
  setError: (lastError, shake = false) =>
    set((s) => ({
      lastError,
      shakeKey: shake ? s.shakeKey + 1 : s.shakeKey,
    })),
  setBanner: (eventBanner) => set({ eventBanner }),
  pushReaction: (r) =>
    set((s) => ({
      reactions: [
        ...s.reactions.slice(-8),
        { id: `${r.at}-${Math.random()}`, ...r },
      ],
    })),
  clearBanner: () => set({ eventBanner: null }),
  reset: () =>
    set({
      snapshot: null,
      myPlayerId: null,
      lastError: null,
      eventBanner: null,
      reactions: [],
    }),
}));
