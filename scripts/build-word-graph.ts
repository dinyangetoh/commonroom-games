import fs from "node:fs";
import path from "node:path";

const ROOT = process.cwd();
const WORDS_DIR = path.join(ROOT, "data", "words");
const PUBLIC_WORD_DIR = path.join(ROOT, "public", "word-data");

type DictLevel = "kids" | "everyday" | "full";
type WordLength = 3 | 4 | 5 | 6;

interface TargetPair {
  start: string;
  target: string;
  par: number;
  length: WordLength;
  level: DictLevel;
  samplePath: string[];
}

interface WordPack {
  level: DictLevel;
  length: WordLength;
  words: string[];
  /** Rare words in this dictionary (words in full/everyday that are less common) */
  rareWords: string[];
  /** Words with enough neighbours to guarantee a great opening word */
  startWords: string[];
  /** Adjacency list: word -> 1-letter-apart neighbours */
  graph: Record<string, string[]>;
}


function loadBlocklist(): Set<string> {
  const file = path.join(WORDS_DIR, "blocklist.txt");
  if (!fs.existsSync(file)) return new Set();
  const lines = fs.readFileSync(file, "utf8").split(/\r?\n/);
  const blocked = new Set<string>();
  for (const raw of lines) {
    const trimmed = raw.trim().toLowerCase();
    if (!trimmed || trimmed.startsWith("#")) continue;
    blocked.add(trimmed.toUpperCase());
  }
  return blocked;
}

function loadMeanings(): Record<string, string> {
  const file = path.join(WORDS_DIR, "meanings.json");
  if (!fs.existsSync(file)) return {};
  return JSON.parse(fs.readFileSync(file, "utf8")) as Record<string, string>;
}

/** Build 1-letter-apart neighbour graph using wildcard buckets: _OLD, C_LD, CO_D, COL_ */
function buildGraph(words: string[]): Record<string, string[]> {
  const buckets = new Map<string, string[]>();
  for (const word of words) {
    for (let i = 0; i < word.length; i++) {
      const key = word.slice(0, i) + "_" + word.slice(i + 1);
      let list = buckets.get(key);
      if (!list) {
        list = [];
        buckets.set(key, list);
      }
      list.push(word);
    }
  }

  const graph: Record<string, string[]> = {};
  for (const word of words) {
    const neighbours = new Set<string>();
    for (let i = 0; i < word.length; i++) {
      const key = word.slice(0, i) + "_" + word.slice(i + 1);
      const bucket = buckets.get(key);
      if (!bucket) continue;
      for (const candidate of bucket) {
        if (candidate !== word) neighbours.add(candidate);
      }
    }
    graph[word] = Array.from(neighbours).sort();
  }
  return graph;
}

/** Simple English phonetic/letter naturalness score to help rank everyday vs obscure words */

/** Lowest SCOWL size level per word (lower = more common). See scripts/import-scowl.ts. */
function loadScowlLevels(): Map<string, number> {
  const file = path.join(WORDS_DIR, "scowl-levels.txt");
  if (!fs.existsSync(file)) {
    throw new Error(
      "data/words/scowl-levels.txt is missing. Run: npx tsx scripts/import-scowl.ts /path/to/scowl-2020.12.07"
    );
  }
  const levels = new Map<string, number>();
  for (const raw of fs.readFileSync(file, "utf8").split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith("#")) continue;
    const [word, level] = line.split(/\s+/);
    if (/^[A-Z]{3,6}$/.test(word) && level) levels.set(word, Number(level));
  }
  return levels;
}

/** Reads a whitespace-separated word list, ignoring # comments. */
function loadWordSet(fileName: string): Set<string> {
  const file = path.join(WORDS_DIR, fileName);
  if (!fs.existsSync(file)) return new Set();
  const out = new Set<string>();
  for (const raw of fs.readFileSync(file, "utf8").split(/\r?\n/)) {
    const line = raw.replace(/#.*/, "").trim();
    if (!line) continue;
    for (const w of line.split(/\s+/)) {
      if (/^[a-zA-Z]+$/.test(w)) out.add(w.toUpperCase());
    }
  }
  return out;
}

/**
 * Dictionary tiers, all built from SCOWL frequency levels:
 *   Kids     = SCOWL <=20 + kids-include.txt - kids-exclude.txt
 *   Everyday = SCOWL <=35 + Kids
 *   Full     = SCOWL <=70 + Everyday
 * The blocklist is removed from every tier.
 */
const KIDS_MAX_LEVEL = 20;
const EVERYDAY_MAX_LEVEL = 35;
const FULL_MAX_LEVEL = 70;

/** A word counts as "rare" (+5 points) when it is above this SCOWL level for its dictionary. */
const RARE_ABOVE_LEVEL: Record<DictLevel, number> = {
  kids: 20, // only the hand-picked extras, e.g. NEWT, FAWN, LLAMA
  everyday: 20, // everyday words a child might not know
  full: 35, // words outside a standard small dictionary
};

/** Spec: start words need at least 8 possible next words so a game never opens on a dead end. */
const MIN_START_DEGREE = 8;

function bfsShortestPath(
  graph: Record<string, string[]>,
  start: string,
  target: string,
  maxDepth = 8
): string[] | null {
  if (start === target) return [start];
  const visited = new Set<string>([start]);
  const parent = new Map<string, string>();
  let frontier: string[] = [start];

  for (let depth = 1; depth <= maxDepth && frontier.length > 0; depth++) {
    const nextFrontier: string[] = [];
    for (const curr of frontier) {
      const neighbours = graph[curr] ?? [];
      for (const nxt of neighbours) {
        if (visited.has(nxt)) continue;
        visited.add(nxt);
        parent.set(nxt, curr);
        if (nxt === target) {
          const pathOut: string[] = [target];
          let node: string | undefined = target;
          while (node && node !== start) {
            node = parent.get(node);
            if (node) pathOut.push(node);
          }
          return pathOut.reverse();
        }
        nextFrontier.push(nxt);
      }
    }
    frontier = nextFrontier;
  }
  return null;
}

function computeTargetPairs(
  graph: Record<string, string[]>,
  startWords: string[],
  length: WordLength,
  level: DictLevel,
  desiredCount: number
): TargetPair[] {
  const pairs: TargetPair[] = [];
  const seenKey = new Set<string>();

  // Always check classic curated pairs first if present in graph
  const curated: Array<[string, string]> =
    length === 3
      ? [
          ["CAT", "DOG"],
          ["SUN", "FUN"],
          ["CUP", "MAP"],
          ["HOT", "PIG"],
          ["BAT", "LOG"],
          ["HAT", "SUN"],
          ["BUG", "CAT"],
          ["RED", "TOP"],
        ]
      : length === 4
      ? [
          ["COLD", "WARM"],
          ["HEAD", "TAIL"],
          ["LOVE", "CAKE"],
          ["SHIP", "STAR"],
          ["BOOK", "MOON"],
          ["RAIN", "WIND"],
          ["DARK", "PLAY"],
          ["FIRE", "COOL"],
          ["LAKE", "SAND"],
          ["KING", "BIRD"],
          ["FISH", "BOAT"],
          ["HAND", "FOOT"],
          ["GOLD", "BLUE"],
          ["TREE", "LEAF"],
          ["WORK", "PLAY"],
          ["TIME", "LIFE"],
        ]
      : length === 5
      ? [
          ["STONE", "SHARK"],
          ["STONE", "FLAME"],
          ["BRAVE", "SMART"],
          ["BREAD", "CREAM"],
          ["CHAIR", "TRAIL"],
          ["CLOUD", "BROWN"],
          ["PLANT", "PEACH"],
          ["LIGHT", "NIGHT"],
          ["SHARE", "SMILE"],
          ["HEART", "EARTH"],
          ["WATER", "PAPER"],
          ["TRAIN", "BRAIN"],
        ]
      : [
          ["BRIGHT", "FLIGHT"],
          ["SPRING", "STRONG"],
          ["FLOWER", "SHOWER"],
          ["CASTLE", "BATTLE"],
          ["GARDEN", "GOLDEN"],
          ["WINTER", "SISTER"],
        ];

  for (const [s, t] of curated) {
    if (graph[s] && graph[t]) {
      const shortest = bfsShortestPath(graph, s, t, 8);
      if (shortest && shortest.length - 1 >= 2 && shortest.length - 1 <= 7) {
        const key = `${s}->${t}`;
        if (!seenKey.has(key)) {
          seenKey.add(key);
          pairs.push({
            start: s,
            target: t,
            par: shortest.length - 1,
            length,
            level,
            samplePath: shortest,
          });
        }
      }
    }
  }

  // Deterministic BFS discovery of additional crisp 3-to-5-step target pairs
  const minSteps = length === 3 ? 3 : length === 4 ? 3 : 3;
  const maxSteps = length === 3 ? 4 : length === 4 ? 5 : 6;
  const candidates = startWords.slice(0, Math.min(startWords.length, 300));

  for (let i = 0; i < candidates.length && pairs.length < desiredCount; i++) {
    const start = candidates[i];
    // BFS to find words at exact distance [minSteps, maxSteps]
    const visited = new Set<string>([start]);
    const parent = new Map<string, string>();
    let frontier = [start];
    const atGoodDepth: string[] = [];

    for (let d = 1; d <= maxSteps && frontier.length > 0; d++) {
      const next: string[] = [];
      for (const curr of frontier) {
        for (const n of graph[curr] ?? []) {
          if (visited.has(n)) continue;
          visited.add(n);
          parent.set(n, curr);
          next.push(n);
          if (d >= minSteps && d <= maxSteps && (graph[n]?.length ?? 0) >= 3) {
            atGoodDepth.push(n);
          }
        }
      }
      frontier = next;
    }

    if (atGoodDepth.length > 0) {
      // Pick one deterministically with different starting letter
      const pick =
        atGoodDepth.find((w) => w[0] !== start[0] && w[w.length - 1] !== start[start.length - 1]) ??
        atGoodDepth[Math.floor(atGoodDepth.length / 2)];
      const key = `${start}->${pick}`;
      if (!seenKey.has(key)) {
        seenKey.add(key);
        const pathOut: string[] = [pick];
        let node: string | undefined = pick;
        while (node && node !== start) {
          node = parent.get(node);
          if (node) pathOut.push(node);
        }
        pathOut.reverse();
        pairs.push({
          start,
          target: pick,
          par: pathOut.length - 1,
          length,
          level,
          samplePath: pathOut,
        });
      }
    }
  }

  return pairs;
}


function main() {
  console.log("WordShift: Building dictionary tiers and neighbour graphs from SCOWL levels...");
  fs.mkdirSync(PUBLIC_WORD_DIR, { recursive: true });

  const blocklist = loadBlocklist();
  const levels = loadScowlLevels();
  const kidsInclude = loadWordSet("kids-include.txt");
  const kidsExclude = loadWordSet("kids-exclude.txt");

  const missingIncludes = [...kidsInclude].filter((w) => !levels.has(w));
  if (missingIncludes.length > 0) {
    console.warn(`  kids-include words not in the Full dictionary (skipped): ${missingIncludes.join(", ")}`);
  }

  const levelOf = (w: string) => levels.get(w) ?? Number.POSITIVE_INFINITY;
  const inTier: Record<DictLevel, (w: string) => boolean> = {
    kids: (w) =>
      levels.has(w) &&
      !blocklist.has(w) &&
      !kidsExclude.has(w) &&
      (levelOf(w) <= KIDS_MAX_LEVEL || kidsInclude.has(w)),
    everyday: (w) =>
      levels.has(w) && !blocklist.has(w) && (levelOf(w) <= EVERYDAY_MAX_LEVEL || inTier.kids(w)),
    full: (w) => levels.has(w) && !blocklist.has(w) && levelOf(w) <= FULL_MAX_LEVEL,
  };
  const allTargets: TargetPair[] = [];

  for (const len of [3, 4, 5, 6] as WordLength[]) {
    const ofLength = [...levels.keys()].filter((w) => w.length === len && !blocklist.has(w));

    const kidsWords = ofLength.filter(inTier.kids).sort();
    const everydayWords = ofLength.filter(inTier.everyday).sort();
    const fullWords = ofLength.filter(inTier.full).sort();

    const levelWordMap: Record<DictLevel, string[]> = {
      kids: kidsWords,
      everyday: everydayWords,
      full: fullWords,
    };

    for (const level of ["kids", "everyday", "full"] as DictLevel[]) {
      const words = levelWordMap[level];
      const graph = buildGraph(words);

      let startWords = words.filter((w) => (graph[w]?.length ?? 0) >= MIN_START_DEGREE);
      if (startWords.length < 30) {
        // Long words have few neighbours; fall back to the best-connected ones.
        startWords = words
          .filter((w) => (graph[w]?.length ?? 0) >= 3)
          .sort((a, b) => (graph[b]?.length ?? 0) - (graph[a]?.length ?? 0))
          .slice(0, 120);
      }
      // Kids-friendly openings: a Kids start word must be one a child knows well (SCOWL <=20).
      if (level !== "full") {
        const common = startWords.filter((w) => levelOf(w) <= KIDS_MAX_LEVEL);
        if (common.length >= 20) startWords = common;
      }

      // A plural is never rare when its singular is in the same dictionary (DADS, CUBS, OWLS).
      const rareWords = words.filter(
        (w) =>
          levelOf(w) > RARE_ABOVE_LEVEL[level] && !(w.endsWith("S") && inTier[level](w.slice(0, -1)))
      );

      const pack: WordPack = { level, length: len, words, rareWords, startWords, graph };
      fs.writeFileSync(path.join(PUBLIC_WORD_DIR, `${level}-${len}.json`), JSON.stringify(pack));

      if (level === "everyday" || level === "kids") {
        allTargets.push(
          ...computeTargetPairs(graph, startWords, len, level, level === "everyday" ? 80 : 30)
        );
      }

      console.log(
        `  [${level.padEnd(8)} | ${len}L] words=${words.length}, starts=${startWords.length}, rare=${rareWords.length}`
      );
    }
  }

  // Meanings only for words that are actually in the dictionary.
  const meanings = Object.fromEntries(
    Object.entries(loadMeanings())
      .map(([w, m]) => [w.toUpperCase(), m] as const)
      .filter(([w]) => levels.has(w) && !blocklist.has(w))
  );

  fs.writeFileSync(path.join(PUBLIC_WORD_DIR, "targets.json"), JSON.stringify(allTargets));
  fs.writeFileSync(path.join(PUBLIC_WORD_DIR, "meanings.json"), JSON.stringify(meanings));

  console.log(`WordShift: Built ${allTargets.length} Target Ladder pairs in public/word-data/`);
}

main();
