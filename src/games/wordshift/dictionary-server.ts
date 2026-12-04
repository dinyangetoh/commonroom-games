import fs from "node:fs";
import path from "node:path";
import { Dictionary, type DictLevel, type TargetPair, type WordLength, type WordPack } from "@/games/wordshift/core";
import { getBlocklist, setBlocklistWords } from "@/lib/safety";

const packCache = new Map<string, WordPack>();
let targetsCache: TargetPair[] | null = null;
let meaningsCache: Record<string, string> | null = null;
let initialized = false;

export function initServerDictionaries() {
  if (initialized) return;
  const root = process.cwd();
  const blockPath = path.join(root, "data", "words", "blocklist.txt");
  if (fs.existsSync(blockPath)) {
    const words = fs
      .readFileSync(blockPath, "utf8")
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter((l) => l && !l.startsWith("#"));
    setBlocklistWords(words);
  }

  const publicDir = path.join(root, "public", "word-data");
  for (const level of ["kids", "everyday", "full"] as DictLevel[]) {
    for (const length of [3, 4, 5, 6] as WordLength[]) {
      const file = path.join(publicDir, `${level}-${length}.json`);
      if (fs.existsSync(file)) {
        const pack = JSON.parse(fs.readFileSync(file, "utf8")) as WordPack;
        packCache.set(`${level}-${length}`, pack);
      }
    }
  }

  const targetsFile = path.join(publicDir, "targets.json");
  if (fs.existsSync(targetsFile)) {
    targetsCache = JSON.parse(fs.readFileSync(targetsFile, "utf8")) as TargetPair[];
  }

  const meaningsFile = path.join(publicDir, "meanings.json");
  if (fs.existsSync(meaningsFile)) {
    meaningsCache = JSON.parse(fs.readFileSync(meaningsFile, "utf8")) as Record<string, string>;
  }

  initialized = true;
}

export function getServerDictionary(
  level: DictLevel,
  length: WordLength,
  customWords: Iterable<string> = []
): Dictionary {
  initServerDictionaries();
  const pack = packCache.get(`${level}-${length}`);
  if (!pack) {
    throw new Error(`Word pack not found for ${level}-${length}. Run npm run build:words.`);
  }
  return new Dictionary(pack, getBlocklist(), customWords);
}

export function getServerTargets(length?: WordLength, level?: DictLevel): TargetPair[] {
  initServerDictionaries();
  let list = targetsCache ?? [];
  if (length) list = list.filter((t) => t.length === length);
  if (level) list = list.filter((t) => t.level === level);
  return list;
}

export function getServerMeaning(word: string): string | undefined {
  initServerDictionaries();
  return meaningsCache?.[word.toUpperCase()];
}
