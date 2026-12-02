import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { newDb } from "pg-mem";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AnalyticsEvent } from "@/analytics/events";
import { buildReport } from "@/analytics/report";
import { FileSink, PostgresSink, type PgPoolLike } from "@/analytics/sinks";
import { Tracker } from "@/analytics/tracker";
import { RoomManager } from "@/engine/room-manager";
import type { GameModule, GameRegistry, RoomCheckpoint } from "@/engine/types";

/** A three-round toy game that reports its progress. */
const tapGame: GameModule<{ rounds: number }, { round: number }, { round: number }> = {
  id: "tap",
  title: "Tap",
  accent: "odd-one-out",
  minAge: "little",
  pattern: "simultaneous",
  createConfig: () => ({ ok: true, config: { rounds: 3 } }),
  updateConfig: (c) => ({ ok: true, config: c }),
  create: () => ({ round: 0 }),
  onAction: (s) => ({ ok: true, state: { round: s.round + 1 } }),
  onHost: () => ({ ok: false, reason: "none", message: "none" }),
  onTimer: () => ({ ok: false, reason: "none", message: "none" }),
  nextDeadline: () => null,
  publicView: (s) => s,
  isFinished: (s) => s.round >= 3,
  placements: () => [],
  awards: () => [],
  progress: (s) => ({ done: s.round, total: 3 }),
};
const registry: GameRegistry = { get: (id) => (id === "tap" ? tapGame : undefined) };

function nightWithCheckpoints() {
  const checkpoints: RoomCheckpoint[] = [];
  const manager = new RoomManager(registry, (c) => checkpoints.push(c));
  const created = manager.createRoom(
    { playlist: ["tap", "tap"], difficulty: "easy", setupType: "tv", sessionId: "s_family1", clientId: "c_house1" },
    { onStateChange: () => {}, onGameEvents: () => {}, onReaction: () => {} }
  );
  if (!created.ok) throw new Error(created.error);
  const room = created.room;
  room.joinPlayer({ socketId: "dad", name: "Dad", ageGroup: "adult" });
  room.announce();
  room.joinPlayer({ socketId: "ada", name: "Ada", ageGroup: "little" });
  return { manager, room, checkpoints };
}

describe("Game-night checkpoints", () => {
  beforeEach(() => vi.useFakeTimers({ now: Date.parse("2026-12-02T18:00:00Z") }));
  afterEach(() => vi.useRealTimers());

  it("records each step of a night, with no names", () => {
    const { manager, room, checkpoints } = nightWithCheckpoints();
    room.startGame("dad");
    room.skipIntro("dad");
    for (let i = 0; i < 3; i++) room.playerAction("ada", { type: "tap" });
    room.showChampions("dad");
    room.startGame("dad");
    room.skipIntro("dad");
    room.playerAction("ada", { type: "tap" });
    room.endSession("dad");

    expect(checkpoints.map((c) => `${c.kind}${c.gameId ? `:${c.gameId}` : ""}`)).toEqual([
      "session_created",
      "player_joined",
      "game_started:tap",
      "intro_skipped:tap",
      "round_reached:tap",
      "round_reached:tap",
      "game_finished:tap",
      "game_started:tap",
      "intro_skipped:tap",
      "round_reached:tap",
      "game_abandoned:tap",
      "session_ended",
    ]);
    expect(checkpoints.every((c) => c.sessionId === "s_family1" && c.clientId === "c_house1" && c.roomCode === room.code)).toBe(true);
    expect(checkpoints[10].data).toMatchObject({ by: "night_ended", done: 1, total: 3 });
    expect(JSON.stringify(checkpoints)).not.toMatch(/Dad|Ada/);
    manager.dispose();
  });

  it("records where a night was left when the room closes", () => {
    const { manager, room, checkpoints } = nightWithCheckpoints();
    room.startGame("dad");
    room.skipIntro("dad");
    room.playerAction("ada", { type: "tap" });
    manager.dispose(); // the server restarting closes the room
    expect(checkpoints.slice(-2).map((c) => [c.kind, c.data.by ?? c.data.reason])).toEqual([
      ["game_abandoned", "server_restart"],
      ["session_dropped", "server_restart"],
    ]);
  });
});

function event(kind: AnalyticsEvent["kind"], sessionId: string, at: string, extra: Partial<AnalyticsEvent> = {}): AnalyticsEvent {
  return { id: randomUUID(), at, kind, sessionId, source: "server", data: {}, ...extra };
}

describe("Analytics report", () => {
  it("shows how far nights get and where people gave up", () => {
    const t = (m: number) => new Date(Date.parse("2026-12-02T18:00:00Z") + m * 60_000).toISOString();
    const events: AnalyticsEvent[] = [
      // A full night
      event("setup_started", "s1", t(0)),
      event("session_created", "s1", t(1), { setup: "tv", clientId: "c1", data: { players: 1 } }),
      event("player_joined", "s1", t(2)),
      event("game_started", "s1", t(3), { gameId: "odd-one-out" }),
      event("game_finished", "s1", t(9), { gameId: "odd-one-out", data: { durationMs: 360_000 } }),
      event("session_ended", "s1", t(10)),
      // Gave up in the lobby
      event("setup_started", "s2", t(0)),
      event("session_created", "s2", t(1), { setup: "phones", data: { players: 1 } }),
      event("session_dropped", "s2", t(30), { data: { reason: "room_expired" } }),
      // Gave up during Spot the Missing Piece, round 3 of 6
      event("session_created", "s3", t(1), { setup: "local", data: { players: 3 } }),
      event("game_started", "s3", t(2), { gameId: "spot-the-missing" }),
      event("round_reached", "s3", t(5), { gameId: "spot-the-missing", data: { done: 2, total: 6 } }),
      event("game_abandoned", "s3", t(6), { gameId: "spot-the-missing", data: { done: 2, total: 6, by: "page_closed" } }),
      event("session_dropped", "s3", t(6), { data: { reason: "page_closed" } }),
      // Never opened a night
      event("setup_started", "s4", t(0)),
    ];
    const report = buildReport(events, new Date(t(-60)), Date.parse(t(60)));
    expect(report.totals).toMatchObject({ setupStarted: 3, sessions: 3, gamesFinished: 1 });
    expect(Object.fromEntries(report.funnel.map((f) => [f.step, f.count]))).toMatchObject({
      "Opened a game night": 3,
      "Two or more players": 2,
      "Started a game": 2,
      "Finished a game": 1,
      "Ended the night properly": 1,
    });
    expect(report.dropOff).toEqual([
      { checkpoint: "In the lobby (no game started)", count: 1 },
      { checkpoint: "Stopped spot-the-missing (round 3 of 6)", count: 1 },
    ]);
    const spot = report.games.find((g) => g.gameId === "spot-the-missing")!;
    expect(spot).toMatchObject({ started: 1, finished: 0, abandoned: 1, completionRate: 0, stoppedAt: { "first half": 1 } });
    expect(report.bySetup).toEqual({ tv: 1, phones: 1, local: 1 });
  });
});

describe("Analytics storage", () => {
  const sample = (n: number) =>
    Array.from({ length: n }, (_, i) =>
      event("game_finished", `s${i}`, new Date(Date.parse("2026-12-02T18:00:00Z") + i * 1000).toISOString(), {
        gameId: "tap",
        setup: "tv",
        data: { durationMs: 1000 * i, ages: ["adult", "little"] },
      })
    );

  it("writes and reads daily files", async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "crg-analytics-"));
    const tracker = new Tracker(new FileSink(dir));
    await tracker.sink.init();
    for (const e of sample(3)) tracker.add(e);
    await tracker.flush();
    const back = await tracker.sink.read(new Date("2026-12-01T00:00:00Z"));
    expect(back.map((e) => e.sessionId)).toEqual(["s0", "s1", "s2"]);
    expect(fs.readdirSync(dir)).toEqual(["2026-12-02.jsonl"]);
    fs.rmSync(dir, { recursive: true });
  });

  it("writes and reads Postgres (in-memory)", async () => {
    // pg-mem flags clauses it skips (e.g. CREATE TABLE IF NOT EXISTS on an existing table); real Postgres is fine
    const db = newDb({ noAstCoverageCheck: true });
    const { Pool } = db.adapters.createPg();
    const sink = new PostgresSink(new Pool() as unknown as PgPoolLike);
    await sink.init();
    await sink.init(); // safe to run on every start
    const events = sample(2);
    await sink.write(events);
    await sink.write(events); // the same events twice are stored once
    const back = await sink.read(new Date("2026-12-01T00:00:00Z"));
    expect(back).toHaveLength(2);
    expect(back[1]).toMatchObject({ kind: "game_finished", sessionId: "s1", gameId: "tap", setup: "tv", data: { durationMs: 1000 } });
  });
});
