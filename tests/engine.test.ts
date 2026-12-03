import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createLocalRoom, LOCAL_DEVICE } from "@/engine/local-room";
import { INTERLUDE_MS, INTRO_MS, Room, type RoomCallbacks, type RoomOptions } from "@/engine/room";
import { RoomManager } from "@/engine/room-manager";
import { assignRoles, championsTable, sessionPointsFor } from "@/engine/session";
import type { GameModule, GameRegistry, RoomSnapshot } from "@/engine/types";
import { gameRegistry } from "@/games/registry.server";
import { initServerDictionaries } from "@/games/wordshift/dictionary-server";
import type { WordShiftView } from "@/games/wordshift/protocol";

function callbacks(snapshots: RoomSnapshot[] = []): RoomCallbacks {
  return {
    onStateChange: (s) => snapshots.push(s),
    onGameEvents: () => {},
    onReaction: () => {},
  };
}

const view = (room: Room) => room.toSnapshot().game as WordShiftView;

/** Starts a game and skips the 10-second intro. */
function start(room: Room, host: string, gameId?: string) {
  expect(room.startGame(host, gameId)).toEqual({ ok: true });
  expect(room.phase).toBe("GAME_INTRO");
  expect(room.skipIntro(host)).toEqual({ ok: true });
  expect(room.phase).toBe("PLAYING");
}

/** Mum (host) and Ada on two phones, WordShift from COLD. */
function wordShiftRoom(overrides: Record<string, unknown> = {}, extra: Partial<RoomOptions> = {}) {
  const manager = new RoomManager(gameRegistry);
  const created = manager.createRoom(
    {
      playlist: ["wordshift"],
      difficulty: "normal",
      setupType: "phones",
      configs: { wordshift: { startWord: "COLD", handicaps: false, ...overrides } },
      ...extra,
    },
    callbacks()
  );
  if (!created.ok) throw new Error(created.error);
  const room = created.room;
  const mum = room.joinPlayer({ socketId: "mum", name: "Mum", avatar: "🦉", ageGroup: "adult" });
  const ada = room.joinPlayer({ socketId: "ada", name: "Ada", avatar: "🦊", ageGroup: "adult" });
  if (!mum.ok || !ada.ok) throw new Error("join failed");
  return { room, manager, mumId: mum.player.id, adaId: ada.player.id };
}

describe("Session rules", () => {
  it("turns placements into session points, ties sharing the higher value", () => {
    expect(
      sessionPointsFor([
        { playerId: "a", rank: 1 },
        { playerId: "b", rank: 1 },
        { playerId: "c", rank: 3 },
        { playerId: "d", rank: 4 },
        { playerId: "e", rank: 5 },
      ])
    ).toEqual({ a: 10, b: 10, c: 5, d: 3, e: 3 });

    expect(championsTable({ a: 17, b: 20, c: 17 }, ["a", "b", "c", "helper"])).toEqual([
      { playerId: "b", points: 20, rank: 1 },
      { playerId: "a", points: 17, rank: 2 },
      { playerId: "c", points: 17, rank: 2 },
    ]);
  });

  it("makes under-age players helpers, and picks one answerer per shared phone in everyone-at-once games", () => {
    const players = [
      { id: "dad", deviceId: "phone", ageGroup: "adult" as const },
      { id: "ada", deviceId: "phone", ageGroup: "little" as const },
      { id: "tobi", deviceId: "tablet", ageGroup: "junior" as const },
      { id: "kemi", deviceId: "kemi-phone", ageGroup: "little" as const },
    ];

    // WordShift (6+, turns): Ada helps Dad; Kemi is alone on her phone, so she plays
    expect(assignRoles(players, { minAge: "junior", pattern: "turns" }, "phones")).toEqual({
      dad: "player",
      ada: "helper",
      tobi: "player",
      kemi: "player",
    });

    // Odd One Out (4+, everyone at once): the youngest on each phone answers…
    expect(assignRoles(players, { minAge: "little", pattern: "simultaneous" }, "phones")).toMatchObject({
      dad: "helper",
      ada: "player",
    });
    // …unless the host picks someone else
    expect(
      assignRoles(players, { minAge: "little", pattern: "simultaneous" }, "phones", { phone: "dad" })
    ).toMatchObject({ dad: "player", ada: "helper" });

    // On one device everyone old enough plays, in turn
    expect(assignRoles(players, { minAge: "little", pattern: "simultaneous" }, "local")).toMatchObject({
      dad: "player",
      ada: "player",
      tobi: "player",
    });
  });
});

describe("Game night lifecycle", () => {
  beforeEach(() => vi.useFakeTimers({ now: 0 }));
  afterEach(() => vi.useRealTimers());

  /** A tiny "first to 3 taps" game: proves the engine needs nothing WordShift-specific. */
  const tapGame: GameModule<{ goal: number }, { taps: Record<string, number> }, { taps: Record<string, number> }> = {
    id: "tap",
    title: "Tap",
    accent: "odd-one-out",
    minAge: "little",
    pattern: "simultaneous",
    createConfig: () => ({ ok: true, config: { goal: 3 } }),
    updateConfig: (c) => ({ ok: true, config: c }),
    create: (_c, ctx) => ({
      taps: Object.fromEntries(ctx.seats.filter((s) => s.role === "player").map((s) => [s.id, 0])),
    }),
    onAction: (state, actorId) => ({
      ok: true,
      state: { taps: { ...state.taps, [actorId]: state.taps[actorId] + 1 } },
    }),
    onHost: () => ({ ok: false, reason: "none", message: "none" }),
    onTimer: () => ({ ok: false, reason: "none", message: "none" }),
    nextDeadline: () => null,
    publicView: (state) => state,
    isFinished: (state) => Object.values(state.taps).some((n) => n >= 3),
    placements: (state) => {
      const sorted = Object.entries(state.taps).sort((a, b) => b[1] - a[1]);
      return sorted.map(([playerId, n]) => ({ playerId, rank: 1 + sorted.filter(([, m]) => m > n).length }));
    },
    awards: () => [],
  };
  const registry: GameRegistry = { get: (id) => (id === "tap" ? tapGame : undefined) };

  it("runs two games with an intro, Tonight's Champions between them, and a session end", () => {
    const manager = new RoomManager(registry);
    expect(manager.createRoom({ playlist: ["nope"], difficulty: "easy", setupType: "tv" }, callbacks()).ok).toBe(
      false
    );
    const created = manager.createRoom({ playlist: ["tap", "tap"], difficulty: "easy", setupType: "tv" }, callbacks());
    if (!created.ok) throw new Error(created.error);
    const room = created.room;

    const grandpa = room.joinPlayer({ socketId: "g", name: "Grandpa", ageGroup: "adult" });
    const tobi = room.joinPlayer({ socketId: "t", name: "Tobi", ageGroup: "junior" });
    const dad = room.joinPlayer({ socketId: "d", name: "Dad", ageGroup: "adult" });
    const ada = room.addPlayer("d", { name: "Ada", ageGroup: "little" });
    if (!grandpa.ok || !tobi.ok || !dad.ok || !ada.ok) throw new Error("join failed");

    // Only the host starts; the intro runs for 10 s and then the game begins
    expect(room.startGame("t").ok).toBe(false);
    expect(room.startGame("g")).toEqual({ ok: true });
    expect(room.phase).toBe("GAME_INTRO");
    expect(room.toSnapshot().introEndsAt).toBe(INTRO_MS);
    vi.advanceTimersByTime(INTRO_MS);
    expect(room.phase).toBe("PLAYING");

    // Ada answers for Dad's phone in an everyone-at-once game; Dad helps
    const roles = Object.fromEntries(room.players.map((p) => [p.name, p.role]));
    expect(roles).toMatchObject({ Dad: "helper", Ada: "player" });
    expect(room.playerAction("d", { type: "tap" }, dad.player.id)).toMatchObject({ ok: false });

    // Nobody joins mid-game
    expect(room.joinPlayer({ socketId: "k", name: "Kemi" }).ok).toBe(false);

    for (let i = 0; i < 3; i++) room.playerAction("g", { type: "tap" });
    room.playerAction("t", { type: "tap" });
    room.playerAction("d", { type: "tap" });
    expect(room.phase).toBe("GAME_OVER");
    // Grandpa 1st, Tobi and Ada tie for 2nd; Dad helped, so he gets no points
    expect(room.session.points).toEqual({ [grandpa.player.id]: 10, [tobi.player.id]: 7, [ada.player.id]: 7 });

    // Between games: closed to new phones by default; the host lets a late arrival in.
    // The next game comes from the playlist
    expect(room.showChampions("g")).toEqual({ ok: true });
    expect(room.phase).toBe("BETWEEN_GAMES");
    expect(room.joinPlayer({ socketId: "k", name: "Kemi", ageGroup: "teen" })).toMatchObject({ ok: false, reason: "closed" });
    expect(room.setLateJoiners("g", true)).toEqual({ ok: true });
    expect(room.joinPlayer({ socketId: "k", name: "Kemi", ageGroup: "teen" }).ok).toBe(true);
    // The host lets Dad answer this time
    expect(room.setAnswerer("g", dad.device.id, dad.player.id)).toEqual({ ok: true });

    start(room, "g");
    expect(room.session.nextIndex).toBe(2);
    for (let i = 0; i < 3; i++) room.playerAction("k", { type: "tap" });
    room.playerAction("d", { type: "tap" });
    expect(room.phase).toBe("GAME_OVER");
    expect(room.session.games).toHaveLength(2);
    const kemiId = room.players.find((p) => p.name === "Kemi")!.id;
    expect(room.session.points[kemiId]).toBe(10);
    expect(room.session.points[dad.player.id]).toBe(7);

    expect(room.endSession("g")).toEqual({ ok: true });
    expect(room.phase).toBe("SESSION_END");
    expect(room.newSession("g")).toEqual({ ok: true });
    expect(room.phase).toBe("LOBBY");
    expect(room.session.points).toEqual({});
    manager.dispose();
  });

  it("can stop a game without scoring it", () => {
    const room = new Room("ABCD", registry, { setupType: "phones", difficulty: "easy", playlist: ["tap"] }, callbacks());
    room.joinPlayer({ socketId: "s1", name: "Kemi" });
    start(room, "s1");
    expect(room.abandonGame("s1")).toEqual({ ok: true });
    expect(room.phase).toBe("LOBBY");
    expect(room.session.games).toHaveLength(0);
  });
});

describe("Engine running WordShift", () => {
  beforeAll(() => initServerDictionaries());
  beforeEach(() => vi.useFakeTimers({ now: 1_000_000 }));
  afterEach(() => vi.useRealTimers());

  it("plays turns, challenges and host approval through generic actions", () => {
    const { room, manager, mumId, adaId } = wordShiftRoom();
    start(room, "mum");

    // Ada can't play on Mum's turn
    expect(room.playerAction("ada", { type: "submit", word: "GOLD" }).ok).toBe(false);
    expect(room.playerAction("mum", { type: "submit", word: "GOLD" }).ok).toBe(true);
    expect(view(room).ladder.at(-1)?.word).toBe("GOLD");
    vi.advanceTimersByTime(INTERLUDE_MS + 10); // the room sees the last go before the next turn

    // Malformed actions are rejected by the module, not the engine
    expect(room.playerAction("ada", { type: "explode" })).toMatchObject({ ok: false, reason: "badAction" });

    // Ada tries a word the dictionary doesn't know, challenges, and Mum (host) approves it
    expect(room.playerAction("ada", { type: "submit", word: "GOLB" }).ok).toBe(false);
    expect(room.playerAction("ada", { type: "challenge" }).ok).toBe(true);
    expect(view(room).pendingChallenge?.word).toBe("GOLB");
    expect(room.hostCommand("ada", { type: "resolveChallenge", approve: true }).ok).toBe(false);
    expect(room.hostCommand("mum", { type: "resolveChallenge", approve: true }).ok).toBe(true);
    expect(view(room).pendingChallenge).toBeNull();
    expect(view(room).ladder.at(-1)?.word).toBe("GOLB");

    // The approved word is remembered for the next game in the same room
    room.abandonGame("mum");
    start(room, "mum", "wordshift");
    expect(room.playerAction("mum", { type: "submit", word: "GOLD" }).ok).toBe(true);
    vi.advanceTimersByTime(INTERLUDE_MS + 10); // the room sees the last go before the next turn
    expect(room.playerAction("ada", { type: "submit", word: "GOLB" }).ok).toBe(true);
    expect(view(room).players.find((p) => p.id === mumId)?.validWords).toBe(1);
    expect(view(room).players.find((p) => p.id === adaId)?.validWords).toBe(1);
    manager.dispose();
  });

  it("stops every clock while paused, including the hidden bomb fuse", () => {
    const { room, manager } = wordShiftRoom({ mode: "bomb" });
    start(room, "mum");
    const fuse = () => (room.gameState as { core: { bombExplodesAt: number } }).core.bombExplodesAt;
    const fuseLeft = fuse() - Date.now();

    expect(room.pauseGame("mum").ok).toBe(true);
    vi.advanceTimersByTime(120_000); // a long pause: the bomb must not go off
    expect(view(room).players.map((p) => p.lives)).toEqual([3, 3]);
    expect(room.resumeGame("mum").ok).toBe(true);
    expect(fuse() - Date.now()).toBe(Math.max(1000, fuseLeft));
    manager.dispose();
  });

  it("fires the turn timeout through the module after a pause", () => {
    const { room, manager, adaId } = wordShiftRoom({ turnSeconds: 20 });
    start(room, "mum");
    const remaining = view(room).turnEndsAt! - Date.now();
    room.pauseGame("mum");
    vi.advanceTimersByTime(60_000);
    expect(view(room).turnIndex).toBe(0);
    room.resumeGame("mum");
    expect(view(room).turnEndsAt).toBe(Date.now() + remaining);
    vi.advanceTimersByTime(remaining + 100);
    expect(view(room).players[view(room).turnIndex].id).toBe(adaId);
    manager.dispose();
  });

  it("lets a shared phone act for whoever's turn it is, and makes a Little player a helper", () => {
    const manager = new RoomManager(gameRegistry);
    const created = manager.createRoom(
      {
        playlist: ["wordshift"],
        difficulty: "normal",
        setupType: "phones",
        configs: { wordshift: { startWord: "COLD", handicaps: false } },
      },
      callbacks()
    );
    if (!created.ok) throw new Error(created.error);
    const room = created.room;
    room.joinPlayer({ socketId: "dad", name: "Dad", ageGroup: "adult" });
    room.addPlayer("dad", { name: "Tobi", ageGroup: "junior" });
    room.addPlayer("dad", { name: "Ada", ageGroup: "little" });
    room.joinPlayer({ socketId: "mum", name: "Mum", ageGroup: "adult" });
    start(room, "dad");

    // WordShift is 6+: Ada helps on Dad's phone and isn't in the game
    expect(room.players.find((p) => p.name === "Ada")?.role).toBe("helper");
    expect(view(room).players.map((p) => p.name)).toEqual(["Dad", "Tobi", "Mum"]);

    room.playerAction("dad", { type: "submit", word: "GOLD" }); // Dad
    vi.advanceTimersByTime(INTERLUDE_MS + 10); // the room sees the last go before the next turn
    // Tobi's turn: Dad's phone submits without naming him, and the engine acts for him
    expect(room.playerAction("dad", { type: "submit", word: "GOOD" }).ok).toBe(true);
    expect(view(room).ladder.at(-1)?.playerId).toBe(room.players.find((p) => p.name === "Tobi")?.id);
    manager.dispose();
  });

  it("places WordShift players by score for Tonight's Champions", () => {
    const { room, manager, mumId, adaId } = wordShiftRoom({ end: { kind: "words", value: 2 } });
    start(room, "mum");
    expect(room.playerAction("mum", { type: "submit", word: "GOLD" }).ok).toBe(true);
    vi.advanceTimersByTime(INTERLUDE_MS + 10); // the room sees the last go before the next turn
    expect(room.playerAction("ada", { type: "pass" }).ok).toBe(true);
    vi.advanceTimersByTime(INTERLUDE_MS + 10); // the room sees the last go before the next turn
    expect(room.playerAction("mum", { type: "submit", word: "GOAD" }).ok).toBe(true);
    expect(room.phase).toBe("GAME_OVER");
    expect(room.session.points).toEqual({ [mumId]: 10, [adaId]: 7 });
    manager.dispose();
  });
});

describe("Turn results", () => {
  beforeAll(() => initServerDictionaries());
  beforeEach(() => vi.useFakeTimers({ now: 7_000_000 }));
  afterEach(() => vi.useRealTimers());

  it("shows how each go went, and holds the next player's clock for a moment on phones", () => {
    const { room, manager, mumId, adaId } = wordShiftRoom({ turnSeconds: 30 });
    start(room, "mum");
    expect(room.playerAction("mum", { type: "submit", word: "GOLD" }).ok).toBe(true);
    const snap = room.toSnapshot();
    expect(snap.lastTurn).toMatchObject({ playerId: mumId, title: "GOLD", tiles: "GOLD", outcome: "good" });
    expect(snap.lastTurn!.points).toBeGreaterThan(0);
    expect(snap.interludeUntil).toBe(Date.now() + INTERLUDE_MS);

    // Ada can't play during the pause, and her clock doesn't start until it's over
    expect(room.playerAction("ada", { type: "submit", word: "GOLF" })).toMatchObject({ reason: "interlude" });
    const turnEndsAt = view(room).turnEndsAt!;
    vi.advanceTimersByTime(INTERLUDE_MS + 10);
    expect(room.toSnapshot().interludeUntil).toBeNull();
    expect(view(room).turnEndsAt).toBeGreaterThanOrEqual(turnEndsAt + INTERLUDE_MS);
    expect(room.playerAction("ada", { type: "pass" }).ok).toBe(true);
    expect(room.toSnapshot().lastTurn).toMatchObject({ playerId: adaId, title: "Passed", outcome: "miss" });
    manager.dispose();
  });
});

describe("One-device room", () => {
  beforeAll(() => initServerDictionaries());
  beforeEach(() => vi.useFakeTimers({ now: 5_000_000 }));
  afterEach(() => vi.useRealTimers());

  it("asks to pass the device before each new player's turn, with the clock stopped", () => {
    const created = createLocalRoom(
      gameRegistry,
      {
        difficulty: "normal",
        playlist: ["wordshift"],
        configs: { wordshift: { startWord: "COLD", handicaps: false, turnSeconds: 30 } },
      },
      [
        { name: "Mum", ageGroup: "adult" },
        { name: "Ada", ageGroup: "adult" },
      ],
      callbacks()
    );
    if (!created.ok) throw new Error(created.error);
    const room = created.room;
    const [mum, ada] = room.players;
    expect(room.devices).toHaveLength(1);

    start(room, LOCAL_DEVICE);
    // Mum started the game, so she's holding the device: no "Pass to Mum"
    expect(room.handoffTo).toBeNull();
    expect(room.playerAction(LOCAL_DEVICE, { type: "submit", word: "GOLD" }).ok).toBe(true);

    // Now the device goes to Ada, and her move waits until she taps I'm ready
    expect(room.handoffTo).toBe(ada.id);
    expect(room.playerAction(LOCAL_DEVICE, { type: "submit", word: "GOAD" })).toMatchObject({ reason: "handoff" });
    // The device sits on the table for a while: no timeout while waiting for Ada
    vi.advanceTimersByTime(60_000);
    expect(view(room).turnIndex).toBe(1);
    expect(room.ready(LOCAL_DEVICE)).toEqual({ ok: true });
    expect(view(room).turnEndsAt! - Date.now()).toBe(30_000);
    expect(room.playerAction(LOCAL_DEVICE, { type: "submit", word: "GOAD" }).ok).toBe(true);
    expect(view(room).ladder.at(-1)?.playerId).toBe(ada.id);
    room.clearTimers();
  });
});
