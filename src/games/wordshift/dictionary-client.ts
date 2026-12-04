import { Dictionary, type DictLevel, type TargetPair, type WordLength, type WordPack } from "@/games/wordshift/core";

const clientPackCache = new Map<string, WordPack>();
let clientTargetsCache: TargetPair[] | null = null;
let clientMeaningsCache: Record<string, string> | null = null;

// Mirror core blocklist on client for offline local/solo play
const CLIENT_BLOCKLIST = [
  "ANAL", "ANUS", "ARSE", "ASS", "ASSES", "BASTARD", "BITCH", "BOOB", "BOOBS",
  "BUTT", "CLIT", "COCK", "COCKS", "COON", "CRAP", "CUM", "CUMS", "CUNT",
  "CUNTS", "DAMN", "DICK", "DICKS", "DIKE", "DILDO", "DYKE", "FAG", "FAGS",
  "FART", "FUCK", "FUCKS", "FUK", "GOOK", "HELL", "HOE", "HOMO", "HORNY",
  "JIZZ", "KIKE", "KNOB", "LABIA", "LESBO", "MILF", "MUFF", "NAZI", "NIGGA",
  "NIGGER", "NUDE", "ORGY", "PAKI", "PENIS", "PISS", "PORN", "PRICK", "PUBE",
  "PUSS", "PUSSY", "QUEEF", "RAPE", "RAPED", "RECTUM", "RETARD", "SCUM",
  "SEMEN", "SEX", "SEXY", "SHAG", "SHIT", "SHITS", "SHITE", "SKANK", "SLAG",
  "SLUT", "SLUTS", "SMUT", "SPIC", "SPICK", "SUCK", "TARD", "TIT", "TITS",
  "TITTY", "TURD", "TWAT", "VAGINA", "VULVA", "WANK", "WHORE", "WOP",
];

export async function loadClientDictionary(
  level: DictLevel,
  length: WordLength,
  customWords: string[] = []
): Promise<Dictionary> {
  const key = `${level}-${length}`;
  let pack = clientPackCache.get(key);
  if (!pack) {
    const res = await fetch(`/word-data/${key}.json`);
    if (!res.ok) {
      throw new Error(`Failed to load word dictionary (${key})`);
    }
    pack = (await res.json()) as WordPack;
    clientPackCache.set(key, pack);
  }
  return new Dictionary(pack, CLIENT_BLOCKLIST, customWords);
}

/** A pack already loaded with `loadClientDictionary`, for code that can't wait (one-device rooms). */
export function getLoadedClientDictionary(level: DictLevel, length: WordLength, customWords: Iterable<string> = []): Dictionary {
  const pack = clientPackCache.get(`${level}-${length}`);
  if (!pack) throw new Error(`Word pack ${level}-${length} isn't loaded yet.`);
  return new Dictionary(pack, CLIENT_BLOCKLIST, customWords);
}

/** Target pairs already loaded with `loadClientTargets` (empty if not loaded). */
export function getLoadedClientTargets(): TargetPair[] {
  return clientTargetsCache ?? [];
}

export async function loadClientTargets(): Promise<TargetPair[]> {
  if (clientTargetsCache) return clientTargetsCache;
  const res = await fetch("/word-data/targets.json");
  if (!res.ok) return [];
  clientTargetsCache = (await res.json()) as TargetPair[];
  return clientTargetsCache;
}

export async function loadClientMeanings(): Promise<Record<string, string>> {
  if (clientMeaningsCache) return clientMeaningsCache;
  const res = await fetch("/word-data/meanings.json");
  if (!res.ok) return {};
  clientMeaningsCache = (await res.json()) as Record<string, string>;
  return clientMeaningsCache;
}

/** Deterministic daily target pair based on YYYY-MM-DD */
export function pickDailyTarget(targets: TargetPair[], dateStr: string): TargetPair | null {
  const fourLetter = targets.filter((t) => t.length === 4 && t.level === "everyday");
  const pool = fourLetter.length > 0 ? fourLetter : targets;
  if (pool.length === 0) return null;

  let hash = 2166136261;
  for (let i = 0; i < dateStr.length; i++) {
    hash ^= dateStr.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const idx = Math.abs(hash) % pool.length;
  return pool[idx];
}

export function getTodayKey(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}
