import fs from "node:fs";
import path from "node:path";

const ROOT = process.cwd();
const WORDS_DIR = path.join(ROOT, "data", "words");
const PUBLIC_WORD_DIR = path.join(ROOT, "public", "word-data");
const SYSTEM_DICT = "/usr/share/dict/words";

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

const EXTRA_VARIANTS: string[] = [
  // British & American spelling pairs (3-6 letters)
  "colour", "color", "tyre", "tire", "grey", "gray", "favour", "favor",
  "honour", "honor", "humour", "humor", "labour", "labor", "centre", "center",
  "metre", "meter", "litre", "liter", "fibre", "fiber", "lustre", "luster",
  "sombre", "somber", "cheque", "check", "plough", "plow", "mould", "mold",
  "moult", "molt", "axe", "cosy", "cozy", "dosy", "dozy", "mum", "mom",
  "mums", "moms", "kerb", "curb", "storey", "story", "enrol", "enroll",
  "fulfil", "gaol", "jail", "pyjama", "pajama", "skilful", "woolen",
  // Ensure Journey & spec example words exist across tiers
  "cold", "gold", "golf", "gulf", "gulp", "gull", "dull", "cord", "card",
  "ward", "warm", "bold", "colt", "fold", "hold", "sold", "told", "bond",
  "cat", "bat", "cot", "cog", "dog", "hat", "mat", "rat", "sat", "sun",
  "fun", "run", "bun", "cup", "pup", "cap", "map", "nap", "tap", "top",
  "hop", "hot", "pot", "dot", "lot", "log", "fog", "bog", "jog", "bug",
  "rug", "mug", "hug", "tug", "dig", "big", "pig", "wig", "fig",
  "head", "heal", "teal", "tell", "tall", "tail", "heat", "beat", "boat",
  "coat", "goat", "ship", "shop", "chop", "chip", "whip", "slip", "skip",
  "skin", "spin", "star", "stay", "play", "plan", "clan", "clap", "flap",
  "flat", "flag", "stone", "store", "shore", "score", "scare", "share",
  "shade", "shape", "shake", "snake", "stake", "stage", "stare", "start",
  "smart", "spark", "shark", "sharp", "stark", "flame", "frame", "blame",
  "brave", "grave", "grace", "grade", "trade", "trace", "track", "trick",
  "brick", "thick", "think", "thank", "thing", "bring", "ring", "king",
  "sing", "wing", "wind", "mind", "kind", "find", "fine", "line", "lion",
  "lake", "cake", "bake", "make", "take", "tale", "tame", "time", "tide",
  "wide", "side", "hide", "ride", "rise", "rice", "mice", "nice", "dice",
  "fire", "five", "dive", "live", "love", "dove", "move", "more", "moon",
  "noon", "soon", "book", "cook", "look", "took", "tool", "cool", "pool",
  "fool", "food", "good", "wood", "wool", "word", "work", "worm", "worn",
  "horn", "corn", "born", "barn", "bark", "dark", "park", "part", "cart",
  "care", "cave", "wave", "save", "safe", "sand", "hand", "land", "band",
  "bank", "rain", "main", "gain", "pain", "pair", "fair", "hair",
  "chair", "chain", "train", "trail", "brain", "grain", "green", "great",
  "bread", "break", "dream", "cream", "clean", "clear", "cloud", "crowd",
  "crown", "clown", "brown", "grown", "plant", "plane", "plate", "place",
  "peace", "peach", "beach", "reach", "teach", "water", "later", "light",
  "night", "right", "sight", "might", "bright", "flight", "friend", "spring",
  "string", "strong", "garden", "family", "bridge", "planet", "flower",
  "castle", "forest", "island", "silver", "winter", "summer", "cole",
  // Common friendly plurals and everyday verbs
  "cats", "dogs", "bats", "hats", "mats", "rats", "cups", "maps", "tops",
  "pots", "logs", "bugs", "rugs", "mugs", "pigs", "figs", "cars", "bars",
  "jars", "jars", "ears", "eyes", "arms", "legs", "feet", "hands", "birds",
  "trees", "stars", "books", "cooks", "looks", "tools", "pools", "foods",
  "woods", "words", "works", "worms", "horns", "barns", "parks", "parts",
  "carts", "caves", "waves", "sands", "lands", "bands", "banks", "rains",
  "pains", "pairs", "hairs", "lakes", "cakes", "tales", "times", "tides",
  "sides", "rides", "fires", "doves", "moons", "boats", "coats", "goats",
  "ships", "shops", "chips", "flags", "plans", "plays", "stays", "spins",
  "skips", "slips", "kings", "rings", "sings", "wings", "winds", "minds",
  "finds", "lines", "lions", "homes", "bones", "cones", "tones", "zones",
  "stone", "stones", "stores", "shores", "scores", "shares", "shades",
  "shapes", "shakes", "snakes", "stages", "starts", "sparks", "sharks",
  "flames", "frames", "grades", "trades", "tracks", "tricks", "bricks",
  "things", "chairs", "chains", "trains", "trails", "brains", "grains",
  "dreams", "clouds", "crowds", "crowns", "clowns", "plants", "planes",
  "plates", "places", "waters", "lights", "nights", "sights", "worlds",
  "walk", "talk", "tall", "ball", "call", "fall", "hall", "mall", "wall",
  "well", "bell", "cell", "fell", "sell", "yell", "will", "bill", "fill",
  "gill", "hill", "mill", "pill", "till", "pull", "full", "bull", "jump",
  "bump", "dump", "lump", "pump", "camp", "damp", "lamp", "ramp", "fast",
  "cast", "last", "mast", "past", "vast", "best", "nest", "pest", "rest",
  "test", "vest", "west", "dust", "gust", "just", "must", "rust", "fish",
  "dish", "wish", "wash", "cash", "dash", "mash", "rash", "push", "bush",
  "rush", "hush", "gush", "duck", "buck", "luck", "puck", "tuck", "back",
  "pack", "rack", "sack", "tack", "kick", "lick", "nick", "pick", "sick",
  "tick", "wick", "lock", "dock", "mock", "rock", "sock", "frog", "from",
  "free", "tree", "true", "blue", "clue", "glue", "grow", "glow", "flow",
  "slow", "show", "snow", "know", "blow", "crow", "draw", "drop", "drip",
  "trip", "grip", "clip", "flip", "stop", "step", "stem", "spot", "slot",
  "shot", "shut", "shoe", "song", "long", "gong", "pond", "fond", "wand",
  "want", "went", "sent", "tent", "rent", "bent", "dent", "lent", "mint",
  "hint", "lint", "pint", "tint", "pink", "link", "rink", "sink", "wink",
  "milk", "silk", "desk", "disk", "dusk", "mask", "task", "risk", "gift",
  "lift", "rift", "sift", "soft", "loft", "left", "belt", "felt", "melt",
  "pelt", "salt", "halt", "malt", "help", "kelp", "yelp", "self", "wolf",
  "golf", "half", "calf", "leaf", "loaf", "soap", "soup", "pour", "four",
  "door", "poor", "moor", "roar", "soar", "boar", "bear", "dear", "fear",
  "gear", "hear", "near", "pear", "rear", "tear", "wear", "year", "bean",
  "lean", "mean", "wean", "team", "beam", "seam", "read", "lead", "bead",
  "dead", "deaf", "deal", "meal", "peal", "real", "seal", "veal", "zeal",
  "seed", "feed", "heed", "need", "reed", "weed", "deep", "beep", "jeep",
  "keep", "peep", "seep", "weep", "deer", "jeer", "peer", "veer", "feel",
  "heel", "peel", "reel", "seen", "been", "keen", "teen", "meet", "beet",
  "feet", "week", "meek", "peek", "seek", "seem", "teem", "gate", "date",
  "fate", "hate", "late", "mate", "rate", "game", "came", "fame", "lame",
  "name", "same", "face", "lace", "pace", "race", "fade", "jade", "made",
  "wade", "cage", "page", "rage", "sage", "wage", "pale", "bale", "gale",
  "male", "sale", "vane", "cane", "lane", "mane", "pane", "sane", "cape",
  "gape", "nape", "tape", "base", "case", "vase", "bare", "dare", "fare",
  "hare", "mare", "rare", "ware", "home", "dome", "rome", "bone", "cone",
  "done", "gone", "lone", "none", "tone", "zone", "hope", "cope", "mope",
  "nope", "pope", "rope", "hose", "nose", "pose", "rose", "note", "dote",
  "rote", "tote", "vote", "hole", "mole", "pole", "role", "sole", "vole",
  "cute", "lute", "mute", "cube", "tube", "huge", "duke", "juke", "tune",
  "dune", "june", "rune", "pure", "cure", "lure", "sure", "mile", "file",
  "pile", "tile", "vile", "mime", "dime", "lime", "pine", "dine", "mine",
  "nine", "vine", "wine", "pipe", "ripe", "wipe", "kite", "bite", "mite",
  "site", "hire", "dire", "mire", "sire", "wire", "hive", "jive", "rive",
];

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
const COMMON_LETTERS = new Set("ETAOINSHRDLUCMWFGYPBVK");
const VOWELS = new Set("AEIOUY");

function familiarityScore(word: string, degree: number, seeded: Set<string>): number {
  if (seeded.has(word)) return 1000 + degree;
  let score = degree * 6;
  let hasVowel = false;
  for (const ch of word) {
    if (VOWELS.has(ch)) hasVowel = true;
    if (COMMON_LETTERS.has(ch)) score += 2;
    else score -= 8; // Q, X, Z, J slightly rarer
  }
  if (!hasVowel) score -= 40;
  // Penalize unusual double letters like AA, II, UU, VV, WW
  if (/(AA|II|UU|VV|WW|YY|HH|JJ|KK|QQ|XX)/.test(word)) score -= 25;
  return score;
}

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

function generateSourceWordLists(
  blocklist: Set<string>,
  meanings: Record<string, string>
): Record<WordLength, string[]> {
  const byLength: Record<WordLength, Set<string>> = {
    3: new Set(),
    4: new Set(),
    5: new Set(),
    6: new Set(),
  };

  // First read existing full-{len}.txt if already checked in; else populate from system dict
  const existingFull = ([3, 4, 5, 6] as WordLength[]).every((len) =>
    fs.existsSync(path.join(WORDS_DIR, `full-${len}.txt`))
  );

  if (existingFull) {
    for (const len of [3, 4, 5, 6] as WordLength[]) {
      const content = fs.readFileSync(path.join(WORDS_DIR, `full-${len}.txt`), "utf8");
      for (const raw of content.split(/\r?\n/)) {
        const w = raw.trim().toUpperCase();
        if (/^[A-Z]+$/.test(w) && w.length === len && !blocklist.has(w)) {
          byLength[len].add(w);
        }
      }
    }
  } else if (fs.existsSync(SYSTEM_DICT)) {
    const rawDict = fs.readFileSync(SYSTEM_DICT, "utf8");
    for (const line of rawDict.split(/\r?\n/)) {
      // Exclude capitalized proper nouns (only lowercase ASCII words from system dict)
      if (!/^[a-z]{3,6}$/.test(line)) continue;
      const upper = line.toUpperCase();
      if (blocklist.has(upper)) continue;
      const len = upper.length as WordLength;
      byLength[len].add(upper);
    }
  }

  // Always ensure curated variants and meaning words are included
  for (const extra of [...EXTRA_VARIANTS, ...Object.keys(meanings)]) {
    const upper = extra.trim().toUpperCase();
    if (/^[A-Z]{3,6}$/.test(upper) && !blocklist.has(upper)) {
      byLength[upper.length as WordLength].add(upper);
    }
  }

  const sorted: Record<WordLength, string[]> = {
    3: Array.from(byLength[3]).sort(),
    4: Array.from(byLength[4]).sort(),
    5: Array.from(byLength[5]).sort(),
    6: Array.from(byLength[6]).sort(),
  };

  // Persist plain text files in data/words/
  fs.mkdirSync(WORDS_DIR, { recursive: true });
  for (const len of [3, 4, 5, 6] as WordLength[]) {
    fs.writeFileSync(
      path.join(WORDS_DIR, `full-${len}.txt`),
      sorted[len].join("\n") + "\n",
      "utf8"
    );
  }

  return sorted;
}

function main() {
  console.log("WordShift: Building dictionary lists and neighbour graphs...");
  fs.mkdirSync(WORDS_DIR, { recursive: true });
  fs.mkdirSync(PUBLIC_WORD_DIR, { recursive: true });

  const blocklist = loadBlocklist();
  const meanings = loadMeanings();
  const seeded = new Set<string>([
    ...EXTRA_VARIANTS.map((w) => w.toUpperCase()),
    ...Object.keys(meanings).map((w) => w.toUpperCase()),
  ]);

  const fullByLength = generateSourceWordLists(blocklist, meanings);
  const allKids: string[] = [];
  const allEveryday: string[] = [];
  const allTargets: TargetPair[] = [];

  // Target tier sizes per length so kids/everyday are brisk, clean, and super playable
  const tierLimits: Record<WordLength, { kids: number; everyday: number; minStartDeg: number }> = {
    3: { kids: 420, everyday: 850, minStartDeg: 8 },
    4: { kids: 950, everyday: 2400, minStartDeg: 8 },
    5: { kids: 1100, everyday: 3200, minStartDeg: 6 },
    6: { kids: 900, everyday: 2800, minStartDeg: 4 },
  };

  for (const len of [3, 4, 5, 6] as WordLength[]) {
    const fullWords = fullByLength[len];
    const fullGraph = buildGraph(fullWords);

    // Score each word by connectivity + familiarity
    const scored = fullWords.map((w) => ({
      word: w,
      degree: fullGraph[w]?.length ?? 0,
      score: familiarityScore(w, fullGraph[w]?.length ?? 0, seeded),
    }));
    scored.sort((a, b) => b.score - a.score || a.word.localeCompare(b.word));

    const kidsWords = scored
      .slice(0, Math.min(scored.length, tierLimits[len].kids))
      .map((x) => x.word)
      .sort();
    const everydayWords = scored
      .slice(0, Math.min(scored.length, tierLimits[len].everyday))
      .map((x) => x.word)
      .sort();

    allKids.push(...kidsWords);
    allEveryday.push(...everydayWords);

    const kidsSet = new Set(kidsWords);
    const everydaySet = new Set(everydayWords);

    const levelWordMap: Record<DictLevel, string[]> = {
      kids: kidsWords,
      everyday: everydayWords,
      full: fullWords,
    };

    for (const level of ["kids", "everyday", "full"] as DictLevel[]) {
      const words = levelWordMap[level];
      const graph = level === "full" ? fullGraph : buildGraph(words);

      // Start words: >= 8 neighbours when available (or minStartDeg fallback for 5-6 letters)
      const desiredMinDeg = level === "full" ? Math.max(8, tierLimits[len].minStartDeg) : tierLimits[len].minStartDeg;
      let startWords = words.filter((w) => (graph[w]?.length ?? 0) >= desiredMinDeg);
      if (startWords.length < 30) {
        startWords = words
          .filter((w) => (graph[w]?.length ?? 0) >= 3)
          .sort((a, b) => (graph[b]?.length ?? 0) - (graph[a]?.length ?? 0))
          .slice(0, 120);
      }

      // Rare words: words in this pack NOT in kidsSet (for everyday) or NOT in everydaySet (for full)
      const rareWords =
        level === "kids"
          ? words.filter((w) => (graph[w]?.length ?? 0) <= 3)
          : level === "everyday"
          ? words.filter((w) => !kidsSet.has(w))
          : words.filter((w) => !everydaySet.has(w));

      const pack: WordPack = {
        level,
        length: len,
        words,
        rareWords,
        startWords,
        graph,
      };

      const outPath = path.join(PUBLIC_WORD_DIR, `${level}-${len}.json`);
      fs.writeFileSync(outPath, JSON.stringify(pack));

      // Compute Target Ladder pairs for everyday & kids
      if (level === "everyday" || level === "kids") {
        const pairs = computeTargetPairs(
          graph,
          startWords,
          len,
          level,
          level === "everyday" ? 80 : 30
        );
        allTargets.push(...pairs);
      }

      console.log(
        `  [${level.padEnd(8)} | ${len}L] words=${words.length}, starts=${startWords.length}, rare=${rareWords.length}`
      );
    }
  }

  fs.writeFileSync(path.join(WORDS_DIR, "kids.txt"), allKids.join("\n") + "\n", "utf8");
  fs.writeFileSync(path.join(WORDS_DIR, "everyday.txt"), allEveryday.join("\n") + "\n", "utf8");
  fs.writeFileSync(path.join(PUBLIC_WORD_DIR, "targets.json"), JSON.stringify(allTargets));
  fs.writeFileSync(path.join(PUBLIC_WORD_DIR, "meanings.json"), JSON.stringify(meanings));

  console.log(`WordShift: Built ${allTargets.length} Target Ladder pairs in public/word-data/`);
}

main();
