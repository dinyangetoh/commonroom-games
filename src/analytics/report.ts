import type { AnalyticsEvent } from "./events";

/** A night still open after this long has been left (the room has expired or the tab is gone). */
const STALE_MS = 3 * 60 * 60 * 1000;

export interface SessionSummary {
  sessionId: string;
  setup: string;
  startedAt: string;
  players: number;
  gamesStarted: number;
  gamesFinished: number;
  status: "ended" | "dropped" | "playing";
  /** Where it got to: "In the lobby", "During Odd One Out (round 3 of 8)"… */
  lastCheckpoint: string;
  durationMin: number;
}

export interface GameStats {
  gameId: string;
  started: number;
  finished: number;
  abandoned: number;
  completionRate: number;
  avgMinutes: number;
  /** Where abandoned games stopped */
  stoppedAt: Record<string, number>;
}

export interface AnalyticsReport {
  since: string;
  totals: { setupStarted: number; sessions: number; households: number; returningHouseholds: number; gamesFinished: number; avgGamesPerNight: number };
  /** Each step: how many nights reached it */
  funnel: Array<{ step: string; count: number }>;
  bySetup: Record<string, number>;
  /** Nights that didn't end properly, by where they stopped */
  dropOff: Array<{ checkpoint: string; count: number }>;
  games: GameStats[];
  daily: Array<{ day: string; nights: number; gamesFinished: number }>;
  recent: SessionSummary[];
}

const num = (v: unknown) => (typeof v === "number" ? v : Number(v) || 0);

function progressLabel(e: AnalyticsEvent): string {
  const done = num(e.data.done);
  const total = num(e.data.total);
  return total ? ` (round ${Math.min(done + 1, total)} of ${total})` : "";
}

function stopBucket(e: AnalyticsEvent): string {
  const done = num(e.data.done);
  const total = num(e.data.total);
  if (!total) return "unknown";
  if (done === 0) return "first round";
  return done / total < 0.5 ? "first half" : "second half";
}

/** Rebuild each night from its checkpoints. */
function summarize(events: AnalyticsEvent[], now: number, title: (gameId?: string) => string): SessionSummary {
  const first = events[0];
  const created = events.find((e) => e.kind === "session_created");
  const ended = events.some((e) => e.kind === "session_ended");
  const dropped = events.some((e) => e.kind === "session_dropped");
  const started = events.filter((e) => e.kind === "game_started");
  const finished = events.filter((e) => e.kind === "game_finished");
  const last = events.filter((e) => !["player_joined", "session_dropped", "intro_skipped"].includes(e.kind)).at(-1) ?? first;
  const lastAt = Date.parse(events[events.length - 1].at);

  let lastCheckpoint: string;
  switch (last.kind) {
    case "setup_started":
      lastCheckpoint = "Setting up (no room opened)";
      break;
    case "session_created":
      lastCheckpoint = "In the lobby (no game started)";
      break;
    case "game_started":
      lastCheckpoint = `During ${title(last.gameId)} intro`;
      break;
    case "round_reached":
      lastCheckpoint = `During ${title(last.gameId)}${progressLabel(last)}`;
      break;
    case "game_abandoned":
      lastCheckpoint = `Stopped ${title(last.gameId)}${progressLabel(last)}`;
      break;
    case "game_finished":
      lastCheckpoint = `Between games (after ${finished.length} ${finished.length === 1 ? "game" : "games"})`;
      break;
    case "session_ended":
      lastCheckpoint = `Ended after ${finished.length} ${finished.length === 1 ? "game" : "games"}`;
      break;
    default:
      lastCheckpoint = last.kind;
  }

  const status: SessionSummary["status"] = ended ? "ended" : dropped || now - lastAt > STALE_MS ? "dropped" : "playing";
  const joined = events.filter((e) => e.kind === "player_joined").length;
  return {
    sessionId: first.sessionId,
    setup: created?.setup ?? first.setup ?? "unknown",
    startedAt: first.at,
    players: num(created?.data.players) + joined,
    gamesStarted: started.length,
    gamesFinished: finished.length,
    status,
    lastCheckpoint,
    durationMin: Math.round((lastAt - Date.parse(first.at)) / 6000) / 10,
  };
}

/** Funnel, drop-off and per-game numbers from raw checkpoints. */
export function buildReport(
  events: AnalyticsEvent[],
  since: Date,
  now = Date.now(),
  title: (gameId?: string) => string = (id) => id ?? "a game"
): AnalyticsReport {
  const bySession = new Map<string, AnalyticsEvent[]>();
  for (const e of events) {
    const list = bySession.get(e.sessionId) ?? [];
    list.push(e);
    bySession.set(e.sessionId, list);
  }
  for (const list of bySession.values()) list.sort((a, b) => a.at.localeCompare(b.at));

  const nights = [...bySession.values()].filter((list) => list.some((e) => e.kind === "session_created"));
  const summaries = nights.map((list) => summarize(list, now, title));
  const setupStarted = events.filter((e) => e.kind === "setup_started").length;

  const reached = (pred: (list: AnalyticsEvent[], s: SessionSummary) => boolean) =>
    nights.filter((list, i) => pred(list, summaries[i])).length;
  const funnel = [
    { step: "Opened Start a game night", count: setupStarted },
    { step: "Opened a game night", count: nights.length },
    { step: "Two or more players", count: reached((_, s) => s.players >= 2) },
    { step: "Started a game", count: reached((_, s) => s.gamesStarted >= 1) },
    { step: "Finished a game", count: reached((_, s) => s.gamesFinished >= 1) },
    { step: "Finished two or more games", count: reached((_, s) => s.gamesFinished >= 2) },
    { step: "Ended the night properly", count: reached((_, s) => s.status === "ended") },
  ];

  const bySetup: Record<string, number> = {};
  for (const s of summaries) bySetup[s.setup] = (bySetup[s.setup] ?? 0) + 1;

  const drops = new Map<string, number>();
  for (const s of summaries) if (s.status === "dropped") drops.set(s.lastCheckpoint, (drops.get(s.lastCheckpoint) ?? 0) + 1);

  const games = new Map<string, GameStats & { minutes: number[] }>();
  const gameOf = (id: string) => {
    if (!games.has(id)) games.set(id, { gameId: id, started: 0, finished: 0, abandoned: 0, completionRate: 0, avgMinutes: 0, stoppedAt: {}, minutes: [] });
    return games.get(id)!;
  };
  for (const e of events) {
    if (!e.gameId) continue;
    const g = gameOf(e.gameId);
    if (e.kind === "game_started") g.started += 1;
    if (e.kind === "game_finished") {
      g.finished += 1;
      g.minutes.push(num(e.data.durationMs) / 60000);
    }
    if (e.kind === "game_abandoned") {
      g.abandoned += 1;
      const b = stopBucket(e);
      g.stoppedAt[b] = (g.stoppedAt[b] ?? 0) + 1;
    }
  }

  const households = new Map<string, Set<string>>();
  for (const e of events) {
    if (!e.clientId || e.kind !== "session_created") continue;
    const days = households.get(e.clientId) ?? new Set<string>();
    days.add(e.at.slice(0, 10));
    households.set(e.clientId, days);
  }

  const daily = new Map<string, { nights: number; gamesFinished: number }>();
  for (const e of events) {
    const day = e.at.slice(0, 10);
    const d = daily.get(day) ?? { nights: 0, gamesFinished: 0 };
    if (e.kind === "session_created") d.nights += 1;
    if (e.kind === "game_finished") d.gamesFinished += 1;
    daily.set(day, d);
  }

  const gamesFinished = summaries.reduce((n, s) => n + s.gamesFinished, 0);
  return {
    since: since.toISOString(),
    totals: {
      setupStarted,
      sessions: nights.length,
      households: households.size,
      returningHouseholds: [...households.values()].filter((d) => d.size > 1).length,
      gamesFinished,
      avgGamesPerNight: nights.length ? Math.round((gamesFinished / nights.length) * 10) / 10 : 0,
    },
    funnel,
    bySetup,
    dropOff: [...drops.entries()].map(([checkpoint, count]) => ({ checkpoint, count })).sort((a, b) => b.count - a.count),
    games: [...games.values()]
      .map(({ minutes, ...g }) => ({
        ...g,
        completionRate: g.started ? Math.round((g.finished / g.started) * 100) : 0,
        avgMinutes: minutes.length ? Math.round((minutes.reduce((a, b) => a + b, 0) / minutes.length) * 10) / 10 : 0,
      }))
      .sort((a, b) => b.started - a.started),
    daily: [...daily.entries()].map(([day, d]) => ({ day, ...d })).sort((a, b) => a.day.localeCompare(b.day)),
    recent: summaries.sort((a, b) => b.startedAt.localeCompare(a.startedAt)).slice(0, 50),
  };
}
