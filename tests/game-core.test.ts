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
  effectiveRules,
  getRankings,
  type WordPack,
} from "@/games/wordshift/core";

function loadRealDictionary(level: "kids" | "everyday" | "full", length: 3 | 4 | 5 | 6) {
  const packPath = path.join(process.cwd(), "public", "word-data", `${level}-${length}.json`);
  const pack = JSON.parse(fs.readFileSync(packPath, "utf8")) as WordPack;
  const blockPath = path.join(process.cwd(), "data", "words", "blocklist.txt");
  const blocklist = fs
    .readFileSync(blockPath, "utf8")
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith("#"));
  return new Dictionary(pack, blocklist);
}

describe("WordShift game-core", () => {
  it("plays a Classic Relay chain with scoring, speed bonus, no repeats, and turn order", () => {
    const dict = loadRealDictionary("everyday", 4);
    const config = createConfigFromPreset("normal", {
      startWord: "COLD",
      end: { kind: "rounds", value: 2 },
    });
    const players = [
      createPlayer({ id: "ada", name: "Ada", avatar: "🦊", ageGroup: "junior" }),
      createPlayer({ id: "dad", name: "Dad", avatar: "🦁", ageGroup: "adult" }),
    ];

    const startTime = 1_000_000;
    let state = createGame(config, players, dict, 42, startTime);
    expect(state.ladder[0].word).toBe("COLD");

    // Ada plays GOLD in 4 seconds (+10 valid +5 speed = 15)
    let res = applyMove(
      state,
      { type: "submit", playerId: "ada", word: "GOLD", at: startTime + 4000 },
      dict
    );
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    state = res.state;
    expect(state.players[0].score).toBe(15);
    expect(state.turnIndex).toBe(1);

    // Ada tries to submit out of turn -> rejected
    const outOfTurn = applyMove(
      state,
      { type: "submit", playerId: "ada", word: "GOLF", at: startTime + 5000 },
      dict
    );
    expect(outOfTurn.ok).toBe(false);
    if (!outOfTurn.ok) expect(outOfTurn.reason).toBe("notYourTurn");

    // Dad tries to repeat COLD -> rejected
    const repeat = applyMove(
      state,
      { type: "submit", playerId: "dad", word: "COLD", at: startTime + 6000 },
      dict
    );
    expect(repeat.ok).toBe(false);
    if (!repeat.ok) expect(repeat.reason).toBe("used");

    // Dad plays GOLF in 8s (+10 +3 quick = 13)
    res = applyMove(
      state,
      { type: "submit", playerId: "dad", word: "GOLF", at: startTime + 12000 },
      dict
    );
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    state = res.state;
    expect(state.players[1].score).toBe(13);
    expect(state.round).toBe(2);
  });

  it("enforces age-group handicaps in effectiveRules", () => {
    const config = createConfigFromPreset("normal", {
      position: "notSameAsLast",
      turnSeconds: 30,
      handicaps: true,
    });
    const junior = createPlayer({ id: "j", name: "Ada", avatar: "🦊", ageGroup: "junior" });
    const teen = createPlayer({ id: "t", name: "Sam", avatar: "🐼", ageGroup: "teen" });
    const adult = createPlayer({ id: "a", name: "Mum", avatar: "🦉", ageGroup: "adult" });
    const pro = createPlayer({ id: "p", name: "Dad", avatar: "🦁", ageGroup: "pro" });

    expect(effectiveRules(config, junior)).toMatchObject({
      turnSeconds: 60,
      position: "any",
      hintsUnlimited: true,
    });
    expect(effectiveRules(config, teen)).toMatchObject({
      turnSeconds: 45,
      position: "any",
    });
    expect(effectiveRules(config, adult)).toMatchObject({
      turnSeconds: 30,
      position: "notSameAsLast",
    });
    expect(effectiveRules(config, pro)).toMatchObject({
      turnSeconds: 15,
      position: "last",
      hintsUnlimited: false,
    });
  });

  it("blocks profanity even if 1 letter away from a valid word", () => {
    const dict = loadRealDictionary("full", 4);
    const config = createConfigFromPreset("normal", { startWord: "SHIP" });
    const players = [createPlayer({ id: "p1", name: "Player", avatar: "🦊", ageGroup: "adult" })];
    const state = createGame(config, players, dict, 7, 1000);

    const res = applyMove(
      state,
      { type: "submit", playerId: "p1", word: "SHIT", at: 3000 },
      dict
    );
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.reason).toBe("blocked");
  });

  it("completes Co-op Target Ladder CAT -> COT -> COG -> DOG with 3 stars", () => {
    const dict = loadRealDictionary("kids", 3);
    const config = createConfigFromPreset("easy", {
      mode: "target",
      coop: true,
      wordLength: 3,
      startWord: "CAT",
      targetWord: "DOG",
      targetPar: 3,
      end: { kind: "target" },
    });
    const players = [
      createPlayer({ id: "p1", name: "Ada", avatar: "🦊", ageGroup: "junior" }),
      createPlayer({ id: "p2", name: "Mum", avatar: "🦉", ageGroup: "adult" }),
    ];

    let state = createGame(config, players, dict, 9, 1000);
    for (const [playerId, word, t] of [
      ["p1", "COT", 3000],
      ["p2", "COG", 6000],
      ["p1", "DOG", 9000],
    ] as const) {
      const res = applyMove(state, { type: "submit", playerId, word, at: t }, dict);
      expect(res.ok).toBe(true);
      if (res.ok) state = res.state;
    }

    expect(state.status).toBe("finished");
    expect(state.coopStars).toBe(3);
  });

  it("handles Arena Fastest Fingers grace window and duplicate answers", () => {
    const dict = loadRealDictionary("everyday", 4);
    const config = createConfigFromPreset("normal", {
      mode: "fastest",
      playStyle: "arena",
      startWord: "COLD",
      end: { kind: "words", value: 2 },
      graceWindowMs: 2000,
    });
    const players = [
      createPlayer({ id: "tolu", name: "Tolu", avatar: "🦊", ageGroup: "adult" }),
      createPlayer({ id: "femi", name: "Femi", avatar: "🦁", ageGroup: "adult" }),
      createPlayer({ id: "kemi", name: "Kemi", avatar: "🦉", ageGroup: "adult" }),
      createPlayer({ id: "ama", name: "Ama", avatar: "🐼", ageGroup: "adult" }),
    ];

    const t0 = 50_000;
    let state = createGame(config, players, dict, 101, t0);

    // Tolu submits CORD first (10 pts)
    let r = applyMove(state, { type: "submit", playerId: "tolu", word: "CORD", at: t0 + 3200 }, dict);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    state = r.state;
    expect(state.arenaGraceEndsAt).toBe(t0 + 5200);

    // Femi submits BOLD within grace window (6 pts)
    r = applyMove(state, { type: "submit", playerId: "femi", word: "BOLD", at: t0 + 4000 }, dict);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    state = r.state;

    // Kemi submits CORD (duplicate of winner -> 0 pts)
    r = applyMove(state, { type: "submit", playerId: "kemi", word: "CORD", at: t0 + 4500 }, dict);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    state = r.state;

    // Ama submits COLT (3rd distinct word -> 4 pts)
    r = applyMove(state, { type: "submit", playerId: "ama", word: "COLT", at: t0 + 4900 }, dict);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    state = r.state;

    expect(state.players.find((p) => p.id === "tolu")?.score).toBe(10);
    expect(state.players.find((p) => p.id === "femi")?.score).toBe(6);
    expect(state.players.find((p) => p.id === "kemi")?.score).toBe(0);
    expect(state.players.find((p) => p.id === "ama")?.score).toBe(4);

    // Resolve arena word -> CORD becomes the next word!
    r = applyMove(state, { type: "resolveArena", at: t0 + 5300 }, dict);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.state.ladder[r.state.ladder.length - 1].word).toBe("CORD");
  });

  it("handles Checkmate (+15 bonus and fresh word drawn) when no valid next words remain", () => {
    const tinyPack: WordPack = {
      level: "kids",
      length: 4,
      words: ["COLD", "GOLD", "MARS"],
      rareWords: [],
      startWords: ["COLD", "MARS"],
      graph: {
        COLD: ["GOLD"],
        GOLD: ["COLD"],
        MARS: [],
      },
    };
    const dict = new Dictionary(tinyPack);
    const config = createConfigFromPreset("normal", {
      startWord: "COLD",
      end: { kind: "rounds", value: 3 },
    });
    const players = [
      createPlayer({ id: "p1", name: "Ada", avatar: "🦊", ageGroup: "adult" }),
      createPlayer({ id: "p2", name: "Dad", avatar: "🦁", ageGroup: "adult" }),
    ];

    const state = createGame(config, players, dict, 1, 1000);
    const res = applyMove(state, { type: "submit", playerId: "p1", word: "GOLD", at: 8000 }, dict);
    expect(res.ok).toBe(true);
    if (!res.ok) return;

    expect(res.events.some((e) => e.type === "checkmate")).toBe(true);
    // +10 valid +3 quick (<10s) +15 checkmate = 28
    expect(res.state.players[0].score).toBe(28);
    expect(res.state.players[0].checkmates).toBe(1);
    expect(res.state.ladder[res.state.ladder.length - 1].word).toBe("MARS");
    // The ladder step shows the full points, including the Checkmate bonus
    const goldStep = res.state.ladder.find((s) => s.word === "GOLD");
    expect(goldStep?.points).toBe(28);
    expect(goldStep?.bonuses).toContain("+15 Checkmate");
  });

  it("handles Pass the Bomb hidden fuse explosion and Survival life loss", () => {
    const dict = loadRealDictionary("everyday", 4);
    const config = createConfigFromPreset("normal", {
      mode: "bomb",
      startWord: "COLD",
      end: { kind: "lastStanding" },
    });
    const players = [
      createPlayer({ id: "p1", name: "A", avatar: "🦊", ageGroup: "adult" }),
      createPlayer({ id: "p2", name: "B", avatar: "🦁", ageGroup: "adult" }),
    ];
    let state = createGame(config, players, dict, 55, 10_000);
    expect(state.bombExplodesAt).not.toBeNull();
    const boomAt = state.bombExplodesAt!;

    // Trigger bomb explosion via timeout at fuse time
    const res = applyMove(state, { type: "timeout", at: boomAt + 10 }, dict);
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.events.some((e) => e.type === "bombExploded")).toBe(true);
    expect(res.state.players[0].lives).toBe(2);
    expect(res.state.turnIndex).toBe(1);
  });

  it("awards every player at least one award in Easy preset and breaks ties properly", () => {
    const dict = loadRealDictionary("kids", 4);
    const config = createConfigFromPreset("easy", {
      startWord: "COLD",
      end: { kind: "rounds", value: 1 },
    });
    const players = [
      createPlayer({ id: "p1", name: "Ada", avatar: "🦊", ageGroup: "junior" }),
      createPlayer({ id: "p2", name: "Grandpa", avatar: "🦉", ageGroup: "adult" }),
    ];
    let state = createGame(config, players, dict, 12, 1000);
    let r = applyMove(state, { type: "submit", playerId: "p1", word: "GOLD", at: 4000 }, dict);
    if (r.ok) state = r.state;
    r = applyMove(state, { type: "pass", playerId: "p2", at: 7000 }, dict);
    if (r.ok) state = r.state;

    expect(state.status).toBe("finished");
    const ranked = getRankings(state);
    expect(ranked[0].id).toBe("p1");
    const awards = computeAwards(state);
    expect(awards.some((a) => a.playerId === "p2")).toBe(true);
  });
});
