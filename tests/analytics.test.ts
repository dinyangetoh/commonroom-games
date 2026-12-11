import { randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AnalyticsEvent } from "@/analytics/events";
import { AnalyticsEventSchema } from "@/analytics/events";
import { buildReport, buildTimeline } from "@/analytics/report";
import { ANALYTICS_TABLES, PrismaSink } from "@/analytics/sinks";
import { Tracker } from "@/analytics/tracker";
import { ROOM_EMPTY_MS, ROOM_IDLE_MS, RoomManager } from "@/engine/room-manager";
import type { GameModule, GameRegistry, RoomCheckpoint } from "@/engine/types";
import { emptyTables, testPrisma } from "./helpers/db";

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

describe("Rooms expire", () => {
  beforeEach(() => vi.useFakeTimers({ now: Date.parse("2026-12-02T18:00:00Z") }));
  afterEach(() => vi.useRealTimers());

  it("closes a room a few minutes after everyone left, and records it", () => {
    const { manager, room, checkpoints } = nightWithCheckpoints();
    room.handleDisconnect("dad");
    room.handleDisconnect("ada");
    manager.cleanup(Date.now() + ROOM_EMPTY_MS - 1000);
    expect(manager.getRoom(room.code)).toBeDefined();
    manager.cleanup(Date.now() + ROOM_EMPTY_MS + 1000);
    expect(manager.getRoom(room.code)).toBeUndefined();
    expect(checkpoints.at(-1)).toMatchObject({ kind: "session_dropped", data: { reason: "everyone_left" } });
    manager.dispose();
  });

  it("keeps a room while someone is connected, until it has been idle too long", () => {
    const { manager, room, checkpoints } = nightWithCheckpoints();
    room.handleDisconnect("ada");
    manager.cleanup(Date.now() + ROOM_EMPTY_MS + 1000);
    expect(manager.getRoom(room.code)).toBeDefined();
    manager.cleanup(Date.now() + ROOM_IDLE_MS + 1000);
    expect(manager.getRoom(room.code)).toBeUndefined();
    expect(checkpoints.at(-1)).toMatchObject({ kind: "session_dropped", data: { reason: "idle" } });
    manager.dispose();
  });

  it("gives every night a unique UUID", () => {
    const manager = new RoomManager(registry);
    const ids = Array.from({ length: 3 }, () => {
      const r = manager.createRoom(
        { playlist: ["tap"], difficulty: "easy", setupType: "tv" },
        { onStateChange: () => {}, onGameEvents: () => {}, onReaction: () => {} }
      );
      if (!r.ok) throw new Error(r.error);
      return r.room.sessionId;
    });
    expect(new Set(ids).size).toBe(3);
    for (const id of ids) expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    manager.dispose();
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

describe("Visits and timelines", () => {
  const t = (m: number) => new Date(Date.parse("2026-12-02T18:00:00Z") + m * 60_000).toISOString();
  const visit = (kind: AnalyticsEvent["kind"], visitId: string, at: string, extra: Partial<AnalyticsEvent> = {}): AnalyticsEvent => ({
    id: randomUUID(),
    at,
    kind,
    visitId,
    clientId: "dev-phone-1",
    source: "client",
    data: {},
    ...extra,
  });
  const phone = { deviceType: "phone", os: "Android", browser: "Chrome", standalone: true };
  const events: AnalyticsEvent[] = [
    visit("visit_started", "v1", t(0), { data: phone }),
    visit("page_view", "v1", t(0), { data: { path: "/" } }),
    visit("page_view", "v1", t(1), { data: { path: "/host" } }),
    visit("setup_started", "v1", t(1), { sessionId: "night-1" }),
    visit("session_created", "v1", t(2), { sessionId: "night-1", setup: "local", data: { players: 3, playlist: ["odd-one-out"], roomType: "living-room", setting: "indoor" } }),
    visit("game_started", "v1", t(2), { sessionId: "night-1", gameId: "odd-one-out", data: { gameNumber: 1, players: 3 } }),
    visit("visit_ping", "v1", t(3), { sessionId: "night-1" }),
    visit("visit_ping", "v1", t(4), { sessionId: "night-1" }),
    visit("visit_ping", "v1", t(5), { sessionId: "night-1" }),
    visit("game_finished", "v1", t(9), { sessionId: "night-1", gameId: "odd-one-out", data: { durationMs: 420_000 } }),
    visit("session_ended", "v1", t(10), { sessionId: "night-1", data: { gamesPlayed: 1 } }),
    // The same phone next day, briefly, in a browser tab
    visit("visit_started", "v2", "2026-12-03T09:00:00.000Z", { data: { ...phone, standalone: false } }),
    visit("app_installed", "v2", "2026-12-03T09:01:00.000Z"),
    // A tablet
    visit("visit_started", "v3", t(30), { clientId: "dev-tab-1", data: { deviceType: "tablet", os: "iOS", browser: "Safari" } }),
  ];

  it("counts visits, time in the app, devices and installs", () => {
    const report = buildReport(events, new Date(t(-60)), Date.parse("2026-12-03T10:00:00Z"));
    expect(report.totals).toMatchObject({
      visits: 3,
      devices: 2,
      returningDevices: 1,
      totalHours: 0.2,
      installs: 1,
      openedFromHomeScreen: 1,
      sessions: 1,
      avgPlayersPerNight: 3,
    });
    expect(report.devices.type).toEqual({ phone: 2, tablet: 1 });
    expect(report.byRoomType).toEqual({ "living-room": 1 });
    expect(report.bySetting).toEqual({ indoor: 1 });
    expect(report.recentVisits.find((v) => v.visitId === "v1")).toMatchObject({ durationMin: 10, pages: 2, nights: 1, installed: true });
    expect(report.recent[0]).toMatchObject({ players: 3, devices: 1, games: ["odd-one-out"], status: "ended" });
  });

  it("tells a night's story in order, in plain words", () => {
    const timeline = buildTimeline(events.filter((e) => e.sessionId === "night-1"));
    expect(timeline.map((e) => `+${e.t}s ${e.text}`)).toEqual([
      "+0s Opened Start a game night",
      "+60s Opened a one-device game session in the Living Room with 3 players: odd-one-out",
      "+60s Started odd-one-out (game 1, 3 playing)",
      "+120s Still playing (3 min)",
      "+480s Finished odd-one-out in 7 min",
      "+540s Ended the night after 1 game",
    ]);
  });

  it("accepts client ids as UUIDs and rejects events that belong to nothing", () => {
    const ok = AnalyticsEventSchema.safeParse({ id: randomUUID(), at: t(0), kind: "page_view", visitId: randomUUID(), clientId: randomUUID(), data: { path: "/" } });
    expect(ok.success).toBe(true);
    const orphan = AnalyticsEventSchema.safeParse({ id: randomUUID(), at: t(0), kind: "page_view", data: {} });
    expect(orphan.success).toBe(false);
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

  const prisma = testPrisma();
  beforeEach(() => emptyTables(prisma, ANALYTICS_TABLES));
  afterAll(() => prisma.$disconnect());

  it("the tracker batches events into Postgres", async () => {
    const tracker = new Tracker(new PrismaSink(prisma));
    await tracker.sink.init();
    for (const e of sample(3)) tracker.add(e);
    await tracker.flush();
    const back = await tracker.sink.read(new Date("2026-12-01T00:00:00Z"));
    expect(back.map((e) => e.sessionId)).toEqual(["s0", "s1", "s2"]);
  });

  it("writes and reads Postgres", async () => {
    const sink = new PrismaSink(prisma);
    await sink.init();
    const events = sample(2);
    await sink.write(events);
    await sink.write(events); // the same events twice are stored once
    const back = await sink.read(new Date("2026-12-01T00:00:00Z"));
    expect(back).toHaveLength(2);
    expect(back[1]).toMatchObject({ kind: "game_finished", sessionId: "s1", gameId: "tap", setup: "tv", data: { durationMs: 1000 } });
    expect(back[1].at).toBe(events[1].at);

    // Visit events have no night
    const ping: AnalyticsEvent = { id: randomUUID(), at: "2026-12-02T19:00:00.000Z", kind: "visit_ping", visitId: "visit-1", clientId: "device-1", source: "client", data: { path: "/" } };
    await sink.write([ping]);
    const again = await sink.read(new Date("2026-12-01T00:00:00Z"));
    expect(again.at(-1)).toMatchObject({ kind: "visit_ping", visitId: "visit-1", clientId: "device-1" });
    expect(again.at(-1)?.sessionId).toBeUndefined();
  });

  it("finds a night, a visit or a device, keeps the most recent when limited, and prunes old events", async () => {
    const sink = new PrismaSink(prisma);
    const old: AnalyticsEvent = { id: randomUUID(), at: "2026-11-01T10:00:00.000Z", kind: "visit_ping", visitId: "visit-old", source: "client", data: { deviceId: "device-2" } };
    await sink.write([...sample(5), old]);

    expect((await sink.read(new Date(0), { filter: { by: "sessionId", value: "s3" } })).map((e) => e.sessionId)).toEqual(["s3"]);
    expect(await sink.read(new Date(0), { filter: { by: "visitId", value: "visit-old" } })).toHaveLength(1);
    // Older events carried the device in data.deviceId
    expect((await sink.read(new Date(0), { filter: { by: "clientId", value: "device-2" } })).map((e) => e.id)).toEqual([old.id]);
    // The most recent, oldest first
    expect((await sink.read(new Date(0), { limit: 2 })).map((e) => e.sessionId)).toEqual(["s3", "s4"]);
    // Since a date
    expect(await sink.read(new Date("2026-12-01T00:00:00Z"))).toHaveLength(5);

    await sink.prune(new Date("2026-12-01T00:00:00Z"));
    expect(await sink.read(new Date(0))).toHaveLength(5);
  });
});
