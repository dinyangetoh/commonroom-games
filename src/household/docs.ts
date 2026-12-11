import { z } from "zod";
import { ROOM_TYPE_IDS } from "@/engine/types";

/**
 * What a household keeps in the database: the family, solo progress and last night's choices.
 * Shared by the server and the browser. Every document has a merge rule, so two devices
 * changing the same household at once never lose each other's changes.
 */

const AgeGroup = z.enum(["little", "junior", "teen", "adult", "pro"]);
const Short = (max: number) => z.string().min(1).max(max);
const Word = z.string().max(24);

// ---- The family (no names: those stay on the device, and in the encrypted "names" backup)
export const FamilyMemberSchema = z.object({
  id: Short(40),
  avatar: Short(8),
  ageGroup: AgeGroup,
  /** ms since 1970: the newest change to a person wins */
  updatedAt: z.number().int().nonnegative(),
});
export const FamilyDocSchema = z.object({
  members: z.array(FamilyMemberSchema).max(40),
  /** Removed people (id → when), so a removal on one phone isn't undone by another */
  removed: z.record(z.number().int().nonnegative()).default({}),
});
export type FamilyMember = z.infer<typeof FamilyMemberSchema>;
export type FamilyDoc = z.infer<typeof FamilyDocSchema>;
export const EMPTY_FAMILY: FamilyDoc = { members: [], removed: {} };

const MAX_TOMBSTONES = 100;

export function mergeFamily(a: FamilyDoc, b: FamilyDoc): FamilyDoc {
  const removed: Record<string, number> = { ...a.removed };
  for (const [id, at] of Object.entries(b.removed)) removed[id] = Math.max(removed[id] ?? 0, at);
  const byId = new Map<string, FamilyMember>();
  for (const m of [...a.members, ...b.members]) {
    const prev = byId.get(m.id);
    if (!prev || m.updatedAt > prev.updatedAt) byId.set(m.id, m);
  }
  const members = [...byId.values()].filter((m) => !(removed[m.id] !== undefined && removed[m.id] >= m.updatedAt));
  // Keep the newest removals only
  const kept = Object.entries(removed)
    .sort((x, y) => y[1] - x[1])
    .slice(0, MAX_TOMBSTONES);
  // Order: as first seen in `a`, then new ones from `b`
  const order = [...a.members, ...b.members].map((m) => m.id);
  members.sort((x, y) => order.indexOf(x.id) - order.indexOf(y.id));
  return { members: members.slice(0, 40), removed: Object.fromEntries(kept) };
}

// ---- Solo WordShift progress
export const SoloDocSchema = z.object({
  journeyStars: z.record(z.number().int().min(0).max(3)).default({}),
  bestEndlessWords: z.number().int().nonnegative().default(0),
  bestEndlessScore: z.number().int().nonnegative().default(0),
  dailyCompleted: z
    .record(
      z.object({
        steps: z.number().int().nonnegative(),
        par: z.number().int().nonnegative(),
        stars: z.number().int().min(0).max(3),
        ladder: z.array(Word).max(60),
      })
    )
    .default({}),
  dailyStreak: z.number().int().nonnegative().default(0),
  lastPlayedDate: z.string().max(10).nullable().default(null),
  wordsFound: z.array(Word).max(20000).default([]),
  /** A family's own words can include names, so the server never keeps them (see stripPrivate) */
  customFamilyWords: z.array(Word).max(500).default([]),
});
export type SoloDoc = z.infer<typeof SoloDocSchema>;
export const EMPTY_SOLO: SoloDoc = SoloDocSchema.parse({});

const union = (x: string[], y: string[]) => [...new Set([...x, ...y])].sort();

export function mergeSolo(a: SoloDoc, b: SoloDoc): SoloDoc {
  const journeyStars = { ...a.journeyStars };
  for (const [k, v] of Object.entries(b.journeyStars)) journeyStars[k] = Math.max(journeyStars[k] ?? 0, v);
  const dailyCompleted = { ...a.dailyCompleted };
  for (const [day, run] of Object.entries(b.dailyCompleted)) {
    const prev = dailyCompleted[day];
    if (!prev || run.stars > prev.stars || (run.stars === prev.stars && run.steps < prev.steps)) dailyCompleted[day] = run;
  }
  // The streak belongs to whichever device played most recently
  const aDay = a.lastPlayedDate ?? "";
  const bDay = b.lastPlayedDate ?? "";
  const streakFrom = bDay > aDay ? b : aDay > bDay ? a : a.dailyStreak >= b.dailyStreak ? a : b;
  return {
    journeyStars,
    bestEndlessWords: Math.max(a.bestEndlessWords, b.bestEndlessWords),
    bestEndlessScore: Math.max(a.bestEndlessScore, b.bestEndlessScore),
    dailyCompleted,
    dailyStreak: streakFrom.dailyStreak,
    lastPlayedDate: streakFrom.lastPlayedDate,
    wordsFound: union(a.wordsFound, b.wordsFound),
    customFamilyWords: union(a.customFamilyWords, b.customFamilyWords),
  };
}

// ---- Last night's choices (so the next night is one tap)
export const LastNightDocSchema = z.object({
  setup: z.enum(["local", "phones", "tv", "remote"]).optional(),
  roomType: z.enum(ROOM_TYPE_IDS).optional(),
  picked: z.array(Short(40)).max(40).default([]),
  playlist: z.array(Short(40)).max(12).default([]),
  difficulty: z.enum(["easy", "normal", "hard"]).optional(),
  updatedAt: z.number().int().nonnegative().default(0),
});
export type LastNightDoc = z.infer<typeof LastNightDocSchema>;
export const EMPTY_LAST_NIGHT: LastNightDoc = LastNightDocSchema.parse({});

export const mergeLastNight = (a: LastNightDoc, b: LastNightDoc): LastNightDoc => (b.updatedAt > a.updatedAt ? b : a);

// ---- Names, encrypted on the device with a key from the family code (the server can't read them)
const B64 = (max: number) => z.string().regex(/^[A-Za-z0-9_-]+$/).max(max);
export const NamesEntrySchema = z.object({ iv: B64(24), ct: B64(160), updatedAt: z.number().int().nonnegative() });
export const NamesDocSchema = z.object({
  /** Which family code encrypted these (a hash of it; changes when a new code is made) */
  keyId: B64(24).nullable().default(null),
  keySetAt: z.number().int().nonnegative().default(0),
  entries: z.record(NamesEntrySchema).default({}),
  removed: z.record(z.number().int().nonnegative()).default({}),
});
export type NamesEntry = z.infer<typeof NamesEntrySchema>;
export type NamesDoc = z.infer<typeof NamesDocSchema>;
export const EMPTY_NAMES: NamesDoc = NamesDocSchema.parse({});

export function mergeNames(a: NamesDoc, b: NamesDoc): NamesDoc {
  const removed: Record<string, number> = { ...a.removed };
  for (const [id, at] of Object.entries(b.removed)) removed[id] = Math.max(removed[id] ?? 0, at);
  // Encrypted with different codes: the newer code wins, the old code's entries can't be read any more
  const newer = b.keySetAt > a.keySetAt ? b : a;
  const sources = a.keyId === b.keyId ? [a, b] : [newer];
  const entries: Record<string, NamesEntry> = {};
  for (const doc of sources) {
    for (const [id, e] of Object.entries(doc.entries)) {
      if (!entries[id] || e.updatedAt > entries[id].updatedAt) entries[id] = e;
    }
  }
  for (const [id, e] of Object.entries(entries)) if (removed[id] !== undefined && removed[id] >= e.updatedAt) delete entries[id];
  const kept = Object.entries(removed)
    .sort((x, y) => y[1] - x[1])
    .slice(0, MAX_TOMBSTONES);
  const limited = Object.entries(entries)
    .sort((x, y) => y[1].updatedAt - x[1].updatedAt)
    .slice(0, 40);
  return { keyId: newer.keyId, keySetAt: newer.keySetAt, entries: Object.fromEntries(limited), removed: Object.fromEntries(kept) };
}

// ---- The registry
export const HOUSEHOLD_DOCS = {
  family: { schema: FamilyDocSchema, merge: mergeFamily, empty: EMPTY_FAMILY },
  solo: { schema: SoloDocSchema, merge: mergeSolo, empty: EMPTY_SOLO },
  last_night: { schema: LastNightDocSchema, merge: mergeLastNight, empty: EMPTY_LAST_NIGHT },
  names: { schema: NamesDocSchema, merge: mergeNames, empty: EMPTY_NAMES },
} as const;
export type DocKey = keyof typeof HOUSEHOLD_DOCS;
export const DOC_KEYS = Object.keys(HOUSEHOLD_DOCS) as DocKey[];
export type DocValue<K extends DocKey> = z.infer<(typeof HOUSEHOLD_DOCS)[K]["schema"]>;

export function isDocKey(key: string): key is DocKey {
  return key in HOUSEHOLD_DOCS;
}

/** Nothing worth saving yet (so a household isn't made for every visitor) */
export function isEmptyDoc(key: DocKey, value: unknown): boolean {
  if (key === "family") return (value as FamilyDoc).members.length === 0 && Object.keys((value as FamilyDoc).removed).length === 0;
  if (key === "solo") return JSON.stringify(value) === JSON.stringify(EMPTY_SOLO);
  if (key === "names") return Object.keys((value as NamesDoc).entries).length === 0 && Object.keys((value as NamesDoc).removed).length === 0;
  return (value as LastNightDoc).playlist.length === 0;
}

export function mergeDoc<K extends DocKey>(key: K, a: DocValue<K>, b: DocValue<K>): DocValue<K> {
  return (HOUSEHOLD_DOCS[key].merge as (x: DocValue<K>, y: DocValue<K>) => DocValue<K>)(a, b);
}

/** Largest JSON a document may be */
export const MAX_DOC_BYTES = 512 * 1024;

// ---- Family codes: 16 characters, no look-alikes (0/O, 1/I/L), shown as XXXX-XXXX-XXXX-XXXX (~79 bits).
// Made on the device. The server only ever sees a hash derived from it (to find the household);
// the key that encrypts names is derived from it too and never leaves the device.
export const FAMILY_CODE_ALPHABET = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";
export const FAMILY_CODE_LENGTH = 16;
export function normalizeFamilyCode(input: string): string {
  return input.toUpperCase().replace(/[^A-Z0-9]/g, "");
}
export function formatFamilyCode(raw: string): string {
  return raw.match(/.{1,4}/g)?.join("-") ?? raw;
}
export function isFamilyCode(raw: string): boolean {
  return raw.length === FAMILY_CODE_LENGTH && [...raw].every((c) => FAMILY_CODE_ALPHABET.includes(c));
}
/** What the device sends to find its household: base64url of a SHA-256 */
export const LOOKUP_PATTERN = /^[A-Za-z0-9_-]{43}$/;

/** Removes anything the server must not keep, whatever a device sends. */
export function stripPrivate<K extends DocKey>(key: K, value: DocValue<K>): DocValue<K> {
  if (key === "solo") return { ...(value as SoloDoc), customFamilyWords: [] } as DocValue<K>;
  return value;
}
