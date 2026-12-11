"use client";

import { useEffect, useState } from "react";

export type DayPart = "day" | "evening";

export interface SessionCopy {
  part: DayPart;
  startCta: string;
  startHeading: string;
  setupCta: string;
  startHereHeading: string;
  startOnPhoneHint: string;
  gamesHeading: string;
  changeGames: string;
  champions: string;
  when: string;
  addToSession: string;
  endCta: string;
  overLabel: string;
  playAnother: string;
}

export const SESSION_COPY: Record<DayPart, SessionCopy> = {
  day: {
    part: "day",
    startCta: "Let's Play Together",
    startHeading: "Let's Play Together",
    setupCta: "Set Up a Game",
    startHereHeading: "Start a room here",
    startOnPhoneHint: "Start a game on a phone first, then type its code here.",
    gamesHeading: "Today's games",
    changeGames: "Change today's games",
    champions: "Today's Champions",
    when: "today",
    addToSession: "Add to today",
    endCta: "End this session",
    overLabel: "Session over",
    playAnother: "Play another session",
  },
  evening: {
    part: "evening",
    startCta: "Start Game Night",
    startHeading: "Start a Game Night",
    setupCta: "Set Up a Game Night",
    startHereHeading: "Start a game night here",
    startOnPhoneHint: "Start a game night on a phone first, then type its code here.",
    gamesHeading: "Tonight's games",
    changeGames: "Change tonight's games",
    champions: "Tonight's Champions",
    when: "tonight",
    addToSession: "Add to tonight",
    endCta: "End game night",
    overLabel: "Game night over",
    playAnother: "Play another game night",
  },
};

/** 18:00–04:59 counts as evening ("game night"); 05:00–17:59 is daytime ("game time"). */
export function getDayPart(date = new Date()): DayPart {
  const hour = date.getHours();
  return hour >= 18 || hour < 5 ? "evening" : "day";
}

/**
 * Returns time-aware session copy based on the visitor's local clock.
 * Defaults to daytime on SSR/first paint so hydration always matches cleanly.
 */
export function useSessionCopy(): SessionCopy {
  const [part, setPart] = useState<DayPart>("day");

  useEffect(() => {
    const sync = () => setPart(getDayPart());
    sync();
    const id = window.setInterval(sync, 5 * 60 * 1000);
    return () => window.clearInterval(id);
  }, []);

  return SESSION_COPY[part];
}
