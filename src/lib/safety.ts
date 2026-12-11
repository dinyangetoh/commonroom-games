// 20 consonants (no vowels so codes rarely resemble real or rude words)
const ROOM_CODE_ALPHABET = "BCDFGHJKLMNPQRSTVWXZ";

// Core profanity & slur blocklist (also merged with data/words/blocklist.txt on server)
const BUILTIN_BLOCKLIST = new Set([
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
]);

let runtimeBlocklist: Set<string> = new Set(BUILTIN_BLOCKLIST);

export function setBlocklistWords(words: Iterable<string>) {
  runtimeBlocklist = new Set(BUILTIN_BLOCKLIST);
  for (const w of words) {
    const clean = w.trim().toUpperCase();
    if (clean && !clean.startsWith("#")) {
      runtimeBlocklist.add(clean);
    }
  }
}

export function getBlocklist(): Set<string> {
  return runtimeBlocklist;
}

export function isBlockedText(input: string): boolean {
  const upper = input.toUpperCase().trim();
  if (!upper) return false;
  if (runtimeBlocklist.has(upper)) return true;

  // Check space/symbol-separated tokens inside nicknames
  const tokens = upper.split(/[^A-Z0-9]+/).filter(Boolean);
  for (const token of tokens) {
    if (runtimeBlocklist.has(token)) return true;
  }
  // Check collapsed alpha string against longer slurs (4+ chars)
  const alphaOnly = upper.replace(/[^A-Z]/g, "");
  for (const bad of runtimeBlocklist) {
    if (bad.length >= 4 && alphaOnly.includes(bad)) {
      return true;
    }
  }
  return false;
}

/**
 * Validates & sanitizes player nicknames:
 * 1–16 characters, letters, numbers, spaces, hyphen/apostrophe, and emoji allowed.
 */
export function sanitizeNickname(raw: string): { ok: true; name: string } | { ok: false; error: string } {
  const cleaned = raw
    .replace(/[\r\n\t]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  if (cleaned.length < 1) {
    return { ok: false, error: "Please enter a name." };
  }
  if (cleaned.length > 16) {
    return { ok: false, error: "Name must be 16 characters or fewer." };
  }
  // Reject HTML/control chars
  if (/[<>`\\{};]/.test(cleaned)) {
    return { ok: false, error: "Please use letters, numbers, spaces, or emoji only." };
  }
  if (isBlockedText(cleaned)) {
    return { ok: false, error: "Please pick a family-friendly name." };
  }
  return { ok: true, name: cleaned };
}

/** Room codes: 5 consonants (3.2 million codes, hard to guess, no accidental words) */
export const ROOM_CODE_LENGTH = 5;

/**
 * Generates a 5-letter consonant-only room code checked against the blocklist
 * and existing active room codes.
 */
export function generateRoomCode(existingCodes: Set<string>): string {
  for (let attempt = 0; attempt < 200; attempt++) {
    const bytes = globalThis.crypto.getRandomValues(new Uint8Array(ROOM_CODE_LENGTH));
    let code = "";
    for (let i = 0; i < ROOM_CODE_LENGTH; i++) {
      code += ROOM_CODE_ALPHABET[bytes[i] % ROOM_CODE_ALPHABET.length];
    }
    if (!existingCodes.has(code) && !isBlockedText(code)) {
      return code;
    }
  }
  // Extremely unlikely fallback
  return `K${Date.now().toString(36).slice(-4).toUpperCase().replace(/[^A-Z]/g, "X")}`;
}

/** Simple sliding-window in-memory rate limiter with automatic bounded cleanup */
export class RateLimiter {
  private buckets = new Map<string, number[]>();
  private lastPruneAt = 0;

  constructor(
    private readonly maxEvents: number,
    private readonly windowMs: number,
    private readonly maxBuckets = 2000
  ) {}

  allow(key: string, now = Date.now()): boolean {
    if (this.buckets.size >= this.maxBuckets && now - this.lastPruneAt >= this.windowMs) {
      this.prune(now);
      this.lastPruneAt = now;
    }
    const cutoff = now - this.windowMs;
    const prev = this.buckets.get(key) ?? [];
    const recent = prev.filter((t) => t > cutoff);
    if (recent.length >= this.maxEvents) {
      this.buckets.set(key, recent);
      return false;
    }
    recent.push(now);
    this.buckets.set(key, recent);
    return true;
  }

  prune(now = Date.now()) {
    const cutoff = now - this.windowMs;
    for (const [key, list] of this.buckets.entries()) {
      const recent = list.filter((t) => t > cutoff);
      if (recent.length === 0) this.buckets.delete(key);
      else this.buckets.set(key, recent);
    }
  }
}
