import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import {
  applyMove,
  computeAwards,
  createConfigFromPreset,
  createGame,
  createPlayer,
  Dictionary,
  getResultHeadline,
  type GameState,
  type WordPack,
} from "@/games/wordshift/core";
import { wordShiftModule } from "@/games/wordshift/module.server";

function loadPack(level: "kids" | "everyday" | "full", length: 3 | 4 | 5 | 6): WordPack {
  const packPath = path.join(process.cwd(), "public", "word-data", `${level}-${length}.json`);
  return JSON.parse(fs.readFileSync(packPath, "utf8")) as WordPack;
}

function loadBlocklist(): string[] {
  return fs
    .readFileSync(path.join(process.cwd(), "data", "words", "blocklist.txt"), "utf8")
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith("#"));
}

function loadDict(level: "kids" | "everyday" | "full", length: 3 | 4 | 5 | 6) {
  return new Dictionary(loadPack(level, length), loadBlocklist());
}

function shortestPath(graph: Record<string, string[]>, start: string, target: string): number | null {
  const seen = new Map<string, number>([[start, 0]]);
  const queue = [start];
  while (queue.length > 0) {
    const word = queue.shift()!;
    if (word === target) return seen.get(word)!;
    for (const next of graph[word] ?? []) {
      if (!seen.has(next)) {
        seen.set(next, seen.get(word)! + 1);
        queue.push(next);
      }
    }
  }
  return null;
}

const ada = () => createPlayer({ id: "ada", name: "Ada", avatar: "🦊", ageGroup: "junior" });
const dad = () => createPlayer({ id: "dad", name: "Dad", avatar: "🦁", ageGroup: "adult" });

describe("Dictionary tiers (SCOWL)", () => {
  it("keeps obscure and offensive words out of Kids and blocklisted words out of every tier", () => {
    const kids4 = new Set(loadPack("kids", 4).words);
    for (const word of ["HOLT", "COLE", "PIND", "WAME", "TICE", "DOKE", "POON", "BINT", "BONG", "COKE"]) {
      expect(kids4.has(word), word).toBe(false);
    }
    for (const word of ["COLD", "GOLD", "CAKE", "LAKE", "FROG"]) {
      expect(kids4.has(word), word).toBe(true);
    }

    const blocked = new Set(loadBlocklist().map((w) => w.toUpperCase()));
    for (const level of ["kids", "everyday", "full"] as const) {
      for (const length of [3, 4, 5, 6] as const) {
        const pack = loadPack(level, length);
        const leaked = pack.words.filter((w) => blocked.has(w));
        expect(leaked, `${level}-${length}`).toEqual([]);
      }
    }
  });

  it("only uses common words to open Kids games", () => {
    const kids4 = loadPack("kids", 4);
    expect(kids4.startWords.length).toBeGreaterThan(100);
    for (const word of ["HOLT", "TICE", "BICK", "DOKE", "KELL"]) {
      expect(kids4.startWords.includes(word), word).toBe(false);
    }
  });

  it("keeps every Journey ladder solvable at its stated par", () => {
    const cases: Array<["kids" | "everyday", 3 | 4 | 5, string, string, number]> = [
      ["kids", 3, "CAT", "DOG", 3],
      ["kids", 4, "COLD", "WARM", 4],
      ["everyday", 4, "HEAD", "TAIL", 5],
      ["everyday", 5, "STONE", "SHARK", 4],
    ];
    for (const [level, length, start, target, par] of cases) {
      expect(shortestPath(loadPack(level, length).graph, start, target), `${start}->${target}`).toBe(par);
    }
  });

  it("does not count plurals of known words as rare", () => {
    const rare = new Set(loadPack("kids", 4).rareWords);
    expect(rare.has("DADS")).toBe(false);
    expect(rare.has("OWLS")).toBe(false);
  });
});

describe("Pass the Bomb", () => {
  it("has no turn timer, cannot be passed, and explodes on the holder", () => {
    const dict = loadDict("everyday", 4);
    const config = createConfigFromPreset("normal", { mode: "bomb", startWord: "COLD" });
    const t0 = 1_000_000;
    let state = createGame(config, [ada(), dad()], dict, 7, t0);

    expect(state.turnEndsAt).toBeNull();
    expect(state.bombExplodesAt).not.toBeNull();

    const pass = applyMove(state, { type: "pass", playerId: "ada", at: t0 + 1000 }, dict);
    expect(pass.ok).toBe(false);

    // A valid word passes the bomb on, still without a turn timer
    const moved = applyMove(state, { type: "submit", playerId: "ada", word: "GOLD", at: t0 + 2000 }, dict);
    expect(moved.ok).toBe(true);
    if (!moved.ok) return;
    state = moved.state;
    expect(state.turnIndex).toBe(1);
    expect(state.turnEndsAt).toBeNull();

    // Fuse runs out while Dad holds it
    const boom = applyMove(state, { type: "timeout", at: state.bombExplodesAt! }, dict);
    expect(boom.ok).toBe(true);
    if (!boom.ok) return;
    expect(boom.events.some((e) => e.type === "bombExploded" && e.playerId === "dad")).toBe(true);
    expect(boom.state.players[1].lives).toBe(2);
  });

  it("hides the fuse and the random state it comes from in the public room view", () => {
    const dict = loadDict("everyday", 4);
    const config = createConfigFromPreset("normal", { mode: "bomb", startWord: "COLD" });
    const state = createGame(config, [ada(), dad()], dict, 99, 1_000_000);
    const view = wordShiftModule.publicView({ core: state, pendingChallenge: null, lastTurn: null, turnSeq: 0 });
    expect(view.bombExplodesAt).toBeNull();
    expect(view.seed).toBe(0);
    expect(view.rngState).toBe(0);
  });
});

describe("Sprint", () => {
  it("gives each player their own clock and chain from the same start word", () => {
    const dict = loadDict("everyday", 4);
    const config = createConfigFromPreset("normal", { mode: "sprint", startWord: "SHIP", handicaps: false });
    const t0 = 1_000_000;
    let state: GameState = createGame(config, [ada(), dad()], dict, 3, t0);
    expect(state.gameEndsAt).toBeNull();
    expect(state.turnEndsAt).toBe(t0 + 60_000);

    // Ada keeps going on her own chain; the clock does not reset
    for (const [word, at] of [["SHOP", 3000], ["CHOP", 6000], ["CHIP", 9000]] as const) {
      const res = applyMove(state, { type: "submit", playerId: "ada", word, at: t0 + at }, dict);
      expect(res.ok, word).toBe(true);
      if (!res.ok) return;
      state = res.state;
      expect(state.turnIndex).toBe(0);
      expect(state.turnEndsAt).toBe(t0 + 60_000);
    }
    expect(state.players[0].validWords).toBe(3);

    // Ada's time runs out: Dad starts from SHIP and may reuse Ada's words
    const t1 = t0 + 60_000;
    let res = applyMove(state, { type: "timeout", at: t1 }, dict);
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    state = res.state;
    expect(state.status).toBe("playing");
    expect(state.turnIndex).toBe(1);
    expect(state.ladder[state.ladder.length - 1].word).toBe("SHIP");
    expect(state.turnEndsAt).toBe(t1 + 60_000);

    res = applyMove(state, { type: "submit", playerId: "dad", word: "SHOP", at: t1 + 2000 }, dict);
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    state = res.state;

    res = applyMove(state, { type: "timeout", at: t1 + 60_000 }, dict);
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.state.status).toBe("finished");
    expect(res.state.finishReason).toBe("Sprint over!");
  });
});

describe("Game over screen helpers", () => {
  it("names the winner, and explains a tie decided on speed", () => {
    const a = { ...ada(), score: 45, validWords: 4, totalAnswerMs: 60_000 };
    const d = { ...dad(), score: 45, validWords: 4, totalAnswerMs: 40_000 };
    expect(getResultHeadline([a, { ...d, score: 30 }], "Completed 4 rounds!").title).toBe("Ada wins!");
    const tie = getResultHeadline([a, d], "Completed 4 rounds!");
    expect(tie.title).toBe("It's a tie! Dad edges it");
    expect(tie.subtitle).toContain("faster average answer");
  });

  it("judges Fastest Fingers against each player's own time allowance", () => {
    const dict = loadDict("everyday", 4);
    const config = createConfigFromPreset("normal", { startWord: "COLD" });
    const state = createGame(config, [ada(), dad()], dict, 1, 0);
    // Ada (Junior, 2x time) took 6s; Dad took 4s. Relative to their clocks Ada was faster.
    const finished: GameState = {
      ...state,
      players: [
        { ...state.players[0], validWords: 1, fastestMs: 6000, totalAnswerMs: 6000 },
        { ...state.players[1], validWords: 1, fastestMs: 4000, totalAnswerMs: 4000 },
      ],
      status: "finished",
    };
    const award = computeAwards(finished).find((a) => a.id === "fastest-fingers");
    expect(award?.playerId).toBe("ada");
  });
});
