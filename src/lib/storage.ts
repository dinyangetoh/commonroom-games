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

const SOLO_KEY = "wordshift_solo_progress_v1";
const DEVICE_TOKEN_PREFIX = "crg_device_token_";

const DEFAULT_SOLO: SoloProgressData = {
  journeyStars: {},
  bestEndlessWords: 0,
  bestEndlessScore: 0,
  dailyCompleted: {},
  dailyStreak: 0,
  lastPlayedDate: null,
  wordsFound: [],
  customFamilyWords: [],
};

export function loadSoloProgress(): SoloProgressData {
  if (typeof window === "undefined") return { ...DEFAULT_SOLO };
  try {
    const raw = window.localStorage.getItem(SOLO_KEY);
    if (!raw) return { ...DEFAULT_SOLO };
    return { ...DEFAULT_SOLO, ...(JSON.parse(raw) as Partial<SoloProgressData>) };
  } catch {
    return { ...DEFAULT_SOLO };
  }
}

export function saveSoloProgress(data: SoloProgressData) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(SOLO_KEY, JSON.stringify(data));
  } catch {
    // ignore storage quota errors
  }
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
