"use client";

import { useCallback, useRef, useState } from "react";
import type { GameEventLike } from "@/engine/types";
import { GAME_UI } from "@/games/ui";

export interface FloatingReaction {
  id: string;
  playerName: string;
  emoji: string;
}

/** Errors (with a shake), event banners and floating reactions, shared by every room screen. */
export function useRoomFeedback() {
  const [error, setErrorState] = useState<string | null>(null);
  const [shakeKey, setShakeKey] = useState(0);
  const [banner, setBanner] = useState<string | null>(null);
  const [reactions, setReactions] = useState<FloatingReaction[]>([]);
  const bannerTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const setError = useCallback((message: string | null, shake = false) => {
    setErrorState(message);
    if (shake) setShakeKey((k) => k + 1);
  }, []);

  const onEvents = useCallback((gameId: string, events: GameEventLike[]) => {
    const line = GAME_UI[gameId]?.describeEvents(events) ?? null;
    if (!line) return;
    setBanner(line);
    if (bannerTimer.current) clearTimeout(bannerTimer.current);
    bannerTimer.current = setTimeout(() => setBanner(null), 4500);
  }, []);

  const onReaction = useCallback((r: { playerName: string; emoji: string; at: number }) => {
    const id = `${r.at}-${Math.random().toString(36).slice(2)}`;
    setReactions((list) => [...list.slice(-6), { id, playerName: r.playerName, emoji: r.emoji }]);
    setTimeout(() => setReactions((list) => list.filter((x) => x.id !== id)), 2000);
  }, []);

  return { error, shakeKey, banner, reactions, setError, onEvents, onReaction };
}
