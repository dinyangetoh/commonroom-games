import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { Room, type RoomCallbacks } from "@/engine/room";
import { RoomManager } from "@/engine/room-manager";
import type { GameModule, GameRegistry, RoomSnapshot } from "@/engine/types";
import { createConfigFromPreset } from "@/games/wordshift/core";
import { initServerDictionaries } from "@/games/wordshift/dictionary-server";
import { wordShiftModule } from "@/games/wordshift/module";
import type { WordShiftView } from "@/games/wordshift/protocol";

function callbacks(snapshots: RoomSnapshot[]): RoomCallbacks {
  return {
    onStateChange: (s) => snapshots.push(s),
    onGameEvents: () => {},
    onReaction: () => {},
  };
}

/** Joins Mum (host) and Ada on two phones and starts a WordShift game from COLD. */
function startWordShiftRoom(snapshots: RoomSnapshot[], overrides: Record<string, unknown> = {}) {
  const room = new Room(
    "KMBT",
    wordShiftModule,
    createConfigFromPreset("normal", { startWord: "COLD", handicaps: false, ...overrides }),
    "phones",
    callbacks(snapshots)
  );
  const mum = room.joinPlayer({ socketId: "mum", name: "Mum", avatar: "🦉", ageGroup: "adult" });
  const ada = room.joinPlayer({ socketId: "ada", name: "Ada", avatar: "🦊", ageGroup: "adult" });
  if (!mum.ok || !ada.ok) throw new Error("join failed");
  expect(room.startGame("mum").ok).toBe(true);
  vi.advanceTimersByTime(3000);
  expect(room.phase).toBe("PLAYING");
  return { room, mumId: mum.seat.id, adaId: ada.seat.id };
}

const view = (room: Room) => room.toSnapshot().game as WordShiftView;

describe("Engine running WordShift", () => {
  beforeAll(() => initServerDictionaries());
  beforeEach(() => vi.useFakeTimers({ now: 1_000_000 }));
  afterEach(() => vi.useRealTimers());

  it("plays turns, challenges and host approval through generic actions", () => {
    const snapshots: RoomSnapshot[] = [];
    const { room, mumId } = startWordShiftRoom(snapshots);

    // Ada can't play on Mum's turn
    expect(room.playerAction("ada", { type: "submit", word: "GOLD" }).ok).toBe(false);
    expect(room.playerAction("mum", { type: "submit", word: "GOLD" }).ok).toBe(true);
    expect(view(room).ladder.at(-1)?.word).toBe("GOLD");

    // Malformed actions are rejected by the module, not the engine
    const bad = room.playerAction("ada", { type: "explode" });
    expect(bad).toMatchObject({ ok: false, reason: "badAction" });

    // Ada tries a word the dictionary doesn't know, challenges, and Mum (host) approves it
    expect(room.playerAction("ada", { type: "submit", word: "GOLB" }).ok).toBe(false);
    expect(room.playerAction("ada", { type: "challenge" }).ok).toBe(true);
    expect(view(room).pendingChallenge?.word).toBe("GOLB");
    expect(room.hostCommand("ada", { type: "resolveChallenge", approve: true }).ok).toBe(false);
    expect(room.hostCommand("mum", { type: "resolveChallenge", approve: true }).ok).toBe(true);
    expect(view(room).pendingChallenge).toBeNull();
    expect(view(room).ladder.at(-1)?.word).toBe("GOLB");

    // The approved word is remembered for the next game in the same room
    room.returnToLobby("mum");
    room.startGame("mum");
    vi.advanceTimersByTime(3000);
    expect(room.playerAction("mum", { type: "submit", word: "GOLD" }).ok).toBe(true);
    expect(room.playerAction("ada", { type: "submit", word: "GOLB" }).ok).toBe(true);
    expect(view(room).players.find((p) => p.id === mumId)?.validWords).toBe(1);
    room.clearTimers();
  });

  it("pauses the turn clock and fires the timeout through the module", () => {
    const snapshots: RoomSnapshot[] = [];
    const { room, adaId } = startWordShiftRoom(snapshots, { turnSeconds: 20 });
    const turnEndsAt = view(room).turnEndsAt!;
    const remaining = turnEndsAt - Date.now();

    expect(room.pauseGame("mum").ok).toBe(true);
    vi.advanceTimersByTime(60_000); // a long pause: nothing fires
    expect(view(room).turnIndex).toBe(0);
    expect(room.resumeGame("mum").ok).toBe(true);
    expect(view(room).turnEndsAt).toBe(Date.now() + remaining);

    vi.advanceTimersByTime(remaining + 100);
    expect(view(room).players[view(room).turnIndex].id).toBe(adaId);
    room.clearTimers();
  });

  it("acts for the child on turn when a phone is shared", () => {
    const snapshots: RoomSnapshot[] = [];
    const room = new Room(
      "KMBT",
      wordShiftModule,
      createConfigFromPreset("normal", { startWord: "COLD", handicaps: false }),
      "phones",
      callbacks(snapshots)
    );
    room.joinPlayer({ socketId: "dad", name: "Dad", avatar: "🦁", ageGroup: "adult" });
    room.joinPlayer({ socketId: "mum", name: "Mum", avatar: "🦉", ageGroup: "adult" });
    const ada = room.addSharedPlayer("dad", { name: "Ada", avatar: "🦊", ageGroup: "little" });
    expect(ada.ok).toBe(true);
    room.startGame("dad");
    vi.advanceTimersByTime(3000);

    room.playerAction("dad", { type: "submit", word: "GOLD" }); // Dad
    room.playerAction("mum", { type: "submit", word: "GOOD" }); // Mum
    // Ada's turn: Dad's phone submits without naming her, and the engine acts for her
    expect(room.playerAction("dad", { type: "submit", word: "FOOD" }).ok).toBe(true);
    expect(view(room).ladder.at(-1)?.playerId).toBe(ada.ok ? ada.seat.id : "");
    // A Little player plays WordShift as a Junior
    expect(view(room).players[2].ageGroup).toBe("junior");
    room.clearTimers();
  });
});

describe("Engine with any game", () => {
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
    create: (_c, ctx) => ({ taps: Object.fromEntries(ctx.seats.map((s) => [s.id, 0])) }),
    onAction: (state, actorId) => ({
      ok: true,
      state: { taps: { ...state.taps, [actorId]: state.taps[actorId] + 1 } },
    }),
    onHost: () => ({ ok: false, reason: "none", message: "none" }),
    onTimer: () => ({ ok: false, reason: "none", message: "none" }),
    nextDeadline: () => null,
    publicView: (state) => state,
    isFinished: (state) => Object.values(state.taps).some((n) => n >= 3),
    awards: () => [],
  };

  it("creates rooms from a registry and runs a game to GAME_OVER", () => {
    const registry: GameRegistry = { get: (id) => (id === "tap" ? tapGame : undefined) };
    const manager = new RoomManager(registry);
    const snapshots: RoomSnapshot[] = [];

    expect(manager.createRoom({ gameId: "nope", preset: "easy", setupType: "phones" }, callbacks(snapshots)).ok).toBe(
      false
    );
    const created = manager.createRoom({ gameId: "tap", preset: "easy", setupType: "phones" }, callbacks(snapshots));
    expect(created.ok).toBe(true);
    if (!created.ok) return;
    const room = created.room;
    room.joinPlayer({ socketId: "s1", name: "Kemi", ageGroup: "little" });
    room.startGame("s1");
    vi.advanceTimersByTime(3000);
    for (let i = 0; i < 3; i++) room.playerAction("s1", { type: "tap" });
    expect(room.phase).toBe("GAME_OVER");
    expect(room.toSnapshot().gameId).toBe("tap");
    manager.dispose();
  });
});
