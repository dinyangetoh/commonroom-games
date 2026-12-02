"use client";

import { create } from "zustand";
import type { GameEvent } from "@/game-core";
import type { RoomSnapshot } from "@/rooms/room";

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
  pushEvents: (events: GameEvent[]) => void;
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
  pushEvents: (events) => {
    let banner: string | null = null;
    for (const ev of events) {
      if (ev.type === "checkmate") {
        banner = `Checkmate! +${ev.bonus} bonus! New word: ${ev.newWord}`;
      } else if (ev.type === "modifierDrawn") {
        banner = `Modifier Card: ${ev.card.name} — ${ev.card.description}`;
      } else if (ev.type === "bombExploded") {
        banner = `BOOM! The fuse ran out! (${ev.livesLeft} lives left)`;
      } else if (ev.type === "targetReached") {
        banner = `Target reached in ${ev.steps} steps! ${"⭐".repeat(ev.stars ?? 3)}`;
      } else if (ev.type === "arenaWinner") {
        banner = `First answer: ${ev.word} (+${ev.points} pts)! 2s grace window open!`;
      } else if (ev.type === "scored" && ev.lucky) {
        banner = `Lucky! "${ev.word}" counted for +${ev.points} pts!`;
      }
    }
    if (banner) {
      set({ eventBanner: banner });
    }
  },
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
