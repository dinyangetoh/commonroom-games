import type { PositionRule, TurnRules, WordPack } from "./types";
import { pickRandom } from "./prng";

const VOWELS = new Set(["A", "E", "I", "O", "U"]);

export class Dictionary {
  readonly wordSet: Set<string>;
  readonly rareSet: Set<string>;
  readonly startWords: string[];
  readonly graph: Record<string, string[]>;
  readonly blocklist: Set<string>;
  readonly length: number;
  readonly level: WordPack["level"];

  constructor(pack: WordPack, blocklist: Iterable<string> = [], customWords: Iterable<string> = []) {
    this.length = pack.length;
    this.level = pack.level;
    this.blocklist = new Set(Array.from(blocklist, (w) => w.trim().toUpperCase()));
    this.wordSet = new Set(pack.words.map((w) => w.toUpperCase()));
    this.rareSet = new Set(pack.rareWords.map((w) => w.toUpperCase()));
    this.startWords = pack.startWords.map((w) => w.toUpperCase());
    this.graph = { ...pack.graph };

    // Merge approved family custom words of matching length
    for (const raw of customWords) {
      const upper = raw.trim().toUpperCase();
      if (upper.length === this.length && /^[A-Z]+$/.test(upper) && !this.blocklist.has(upper)) {
        this.wordSet.add(upper);
        if (!this.graph[upper]) {
          this.graph[upper] = [];
        }
      }
    }
  }

  isBlocked(word: string): boolean {
    return this.blocklist.has(word.toUpperCase());
  }

  isWord(word: string): boolean {
    const upper = word.toUpperCase();
    if (this.blocklist.has(upper)) return false;
    return this.wordSet.has(upper);
  }

  isRare(word: string): boolean {
    return this.rareSet.has(word.toUpperCase());
  }

  /** All valid 1-letter-apart neighbours of `word` */
  neighbours(word: string): string[] {
    const upper = word.toUpperCase();
    const cached = this.graph[upper];
    if (cached && cached.length > 0) {
      return cached.filter((w) => !this.blocklist.has(w));
    }
    // Fallback scan for custom words or words not yet in graph
    const found: string[] = [];
    for (const candidate of this.wordSet) {
      if (candidate.length !== upper.length || candidate === upper) continue;
      if (this.blocklist.has(candidate)) continue;
      if (diffPositions(upper, candidate).length === 1) {
        found.push(candidate);
      }
    }
    return found;
  }

  /**
   * Returns all valid next words from `currentWord` respecting used words,
   * position rule, modifier cards, and lettersPerTurn.
   */
  validNextWords(
    currentWord: string,
    usedWords: Set<string>,
    rules: TurnRules,
    lastChangedPositions: number[]
  ): string[] {
    const upper = currentWord.toUpperCase();
    const candidates = this.neighbours(upper);
    const valid: string[] = [];

    for (const candidate of candidates) {
      if (usedWords.has(candidate)) continue;
      const changed = diffPositions(upper, candidate);
      if (changed.length !== 1) continue;
      if (!isPositionAllowed(changed, upper.length, rules.position, lastChangedPositions)) continue;
      if (rules.noE && candidate.includes("E")) continue;
      if (rules.mustChangeVowel && !changed.some((i) => VOWELS.has(upper[i]))) continue;
      valid.push(candidate);
    }

    // If Wild Shift (1 or 2 letters) and no 1-letter move exists, check 2-letter moves
    if (rules.lettersPerTurn === 2 && valid.length === 0) {
      for (const candidate of this.wordSet) {
        if (usedWords.has(candidate) || this.blocklist.has(candidate) || candidate === upper) continue;
        const changed = diffPositions(upper, candidate);
        if (changed.length < 1 || changed.length > 2) continue;
        if (!isPositionAllowed(changed, upper.length, rules.position, lastChangedPositions)) continue;
        if (rules.noE && candidate.includes("E")) continue;
        if (rules.mustChangeVowel && !changed.some((i) => VOWELS.has(upper[i]))) continue;
        valid.push(candidate);
        if (valid.length >= 25) break; // enough to prove playable & give hints
      }
    }

    return valid;
  }

  /** Pick a deterministic start word not already used */
  pickStartWord(rngState: number, usedWords: Set<string> = new Set()): [string, number] {
    const available = this.startWords.filter((w) => !usedWords.has(w) && !this.blocklist.has(w));
    const pool = available.length > 0 ? available : Array.from(this.wordSet).filter((w) => !usedWords.has(w));
    if (pool.length === 0) {
      return [this.startWords[0] ?? "COLD", rngState];
    }
    return pickRandom(pool, rngState);
  }

  /** Returns a letter index that has at least one valid next word, or null */
  findHintPosition(
    currentWord: string,
    usedWords: Set<string>,
    rules: TurnRules,
    lastChangedPositions: number[],
    rngState: number
  ): [number | null, number] {
    const options = this.validNextWords(currentWord, usedWords, rules, lastChangedPositions);
    if (options.length === 0) return [null, rngState];
    const [chosen, nextRng] = pickRandom(options, rngState);
    const diff = diffPositions(currentWord.toUpperCase(), chosen);
    return [diff[0] ?? null, nextRng];
  }
}

export function diffPositions(from: string, to: string): number[] {
  const a = from.toUpperCase();
  const b = to.toUpperCase();
  const changed: number[] = [];
  const len = Math.min(a.length, b.length);
  for (let i = 0; i < len; i++) {
    if (a[i] !== b[i]) changed.push(i);
  }
  return changed;
}

export function isPositionAllowed(
  changed: number[],
  wordLength: number,
  rule: PositionRule,
  lastChangedPositions: number[]
): boolean {
  if (changed.length === 0) return false;
  switch (rule) {
    case "any":
      return true;
    case "first":
      return changed.every((idx) => idx === 0);
    case "last":
      return changed.every((idx) => idx === wordLength - 1);
    case "firstOrLast":
      return changed.every((idx) => idx === 0 || idx === wordLength - 1);
    case "notSameAsLast":
      if (lastChangedPositions.length === 0) return true;
      return changed.every((idx) => !lastChangedPositions.includes(idx));
  }
}

export function isVowel(letter: string): boolean {
  return VOWELS.has(letter.toUpperCase());
}
