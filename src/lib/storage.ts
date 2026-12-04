import { readLocal, writeLocal } from "@/household/client";

export interface SoloProgressData {
  journeyStars: Record<string, number>; // key: "1-1" -> 1..3
  bestEndlessWords: number;
  bestEndlessScore: number;
  dailyCompleted: Record<string, { steps: number; par: number; stars: number; ladder: string[] }>;
  dailyStreak: number;
  lastPlayedDate: string | null;
  wordsFound: string[];
  customFamilyWords: string[];
}

const DEVICE_TOKEN_PREFIX = "crg_device_token_";

/** Solo progress is saved to the household in the database, with a copy on this device. */
export function loadSoloProgress(): SoloProgressData {
  return readLocal("solo");
}

export function saveSoloProgress(data: SoloProgressData) {
  if (typeof window === "undefined") return;
  writeLocal("solo", data);
}

export function recordFoundWords(words: string[]): SoloProgressData {
  const prev = loadSoloProgress();
  const set = new Set(prev.wordsFound);
  for (const w of words) set.add(w.toUpperCase());
  const next: SoloProgressData = {
    ...prev,
    wordsFound: Array.from(set).sort(),
  };
  saveSoloProgress(next);
  return next;
}

export function recordDailyActivity(todayKey: string, prev: SoloProgressData): SoloProgressData {
  if (prev.lastPlayedDate === todayKey) return prev;
  const yesterday = new Date();
  yesterday.setDate(yesterday.getDate() - 1);
  const yKey = `${yesterday.getFullYear()}-${String(yesterday.getMonth() + 1).padStart(2, "0")}-${String(
    yesterday.getDate()
  ).padStart(2, "0")}`;

  const nextStreak = prev.lastPlayedDate === yKey ? prev.dailyStreak + 1 : 1;
  return {
    ...prev,
    dailyStreak: nextStreak,
    lastPlayedDate: todayKey,
  };
}

/** Lets this phone get its players back in a room after a refresh or a dropped connection. */
export function getDeviceToken(code: string): string | null {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage.getItem(`${DEVICE_TOKEN_PREFIX}${code.toUpperCase()}`);
  } catch {
    return null;
  }
}

export function setDeviceToken(code: string, token: string) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(`${DEVICE_TOKEN_PREFIX}${code.toUpperCase()}`, token);
  } catch {
    // ignore
  }
}
