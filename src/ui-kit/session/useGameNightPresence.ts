"use client";

import { useEffect } from "react";
import { setPlaying } from "@/lib/analytics-client";

type WakeLockSentinelLike = { release: () => Promise<void>; released?: boolean };
type WakeLockNavigator = Navigator & { wakeLock?: { request: (type: "screen") => Promise<WakeLockSentinelLike> } };

/**
 * While this screen is part of a game night:
 * - it keeps the screen awake (a TV or a phone on the table shouldn't dim mid-round), and
 * - the visit counts as in use even with nobody tapping (the TV is watched, not touched).
 */
export function useGameNightPresence(sessionId: string | null) {
  useEffect(() => {
    setPlaying(sessionId);
    if (!sessionId) return;

    let lock: WakeLockSentinelLike | null = null;
    let cancelled = false;
    const request = async () => {
      const wakeLock = (navigator as WakeLockNavigator).wakeLock;
      if (!wakeLock || document.visibilityState !== "visible") return;
      try {
        const next = await wakeLock.request("screen");
        if (cancelled) void next.release();
        else lock = next;
      } catch {
        // Battery saver or an older browser: the screen may dim, the game still works
      }
    };
    // The browser drops the lock whenever the page is hidden; take it again on return
    const onVisible = () => {
      if (document.visibilityState === "visible" && (!lock || lock.released)) void request();
    };
    void request();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      cancelled = true;
      document.removeEventListener("visibilitychange", onVisible);
      setPlaying(null);
      void lock?.release().catch(() => {});
    };
  }, [sessionId]);
}
