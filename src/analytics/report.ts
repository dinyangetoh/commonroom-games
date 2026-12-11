import { getRoomTypeInfo } from "@/engine/types";
import type { AnalyticsEvent } from "./events";

/** A night still open after this long has been left (the room has expired or the tab is gone). */
const STALE_MS = 3 * 60 * 60 * 1000;
/** A visit pings every minute while in use, so the last ping is when it ended. */

export interface SessionSummary {
  sessionId: string;
  setup: string;
  roomType?: string;
  setting?: string;
  startedAt: string;
  players: number;
  /** Screens taking part (phones, the TV, the one device) */
  devices: number;
  ages: string[];
  games: string[];
  gamesStarted: number;
  gamesFinished: number;
  status: "ended" | "dropped" | "playing";
  /** Where it got to: "In the lobby", "During Odd One Out (round 3 of 8)"… */
  lastCheckpoint: string;
  durationMin: number;
}

export interface VisitSummary {
  visitId: string;
  clientId: string;
  startedAt: string;
  durationMin: number;
  pages: number;
  nights: number;
  device: string;
  installed: boolean;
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
  totals: {
    visits: number;
    devices: number;
    returningDevices: number;
    avgVisitMin: number;
    totalHours: number;
    installs: number;
    openedFromHomeScreen: number;
    setupStarted: number;
    sessions: number;
    households: number;
    returningHouseholds: number;
    gamesFinished: number;
    avgGamesPerNight: number;
    avgPlayersPerNight: number;
  };
  /** Each step: how many nights reached it */
  funnel: Array<{ step: string; count: number }>;
  bySetup: Record<string, number>;
  /** Sessions by optional room type (living-room, kitchen, classroom…) */
  byRoomType: Record<string, number>;
  /** Sessions by derived indoor/outdoor setting */
  bySetting: Record<string, number>;
  /** Visits by device type, OS and browser */
  devices: { type: Record<string, number>; os: Record<string, number>; browser: Record<string, number> };
  /** Nights that didn't end properly, by where they stopped */
  dropOff: Array<{ checkpoint: string; count: number }>;
  games: GameStats[];
  daily: Array<{ day: string; visits: number; nights: number; gamesFinished: number; minutes: number }>;
  recent: SessionSummary[];
  recentVisits: VisitSummary[];
}

const num = (v: unknown) => (typeof v === "number" ? v : Number(v) || 0);
const str = (v: unknown) => (typeof v === "string" ? v : "");
const minutesBetween = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 6000) / 10;
const SETUP_WORDS: Record<string, string> = { local: "one-device", tv: "TV", phones: "phones-only", remote: "remote" };
const VISIT_KINDS = new Set(["visit_started", "page_view", "visit_ping", "app_installed"]);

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

function group<T extends keyof AnalyticsEvent>(events: AnalyticsEvent[], key: T): Map<string, AnalyticsEvent[]> {
  const out = new Map<string, AnalyticsEvent[]>();
  for (const e of events) {
    const k = e[key];
    if (typeof k !== "string" || !k) continue;
    const list = out.get(k) ?? [];
    list.push(e);
    out.set(k, list);
  }
  for (const list of out.values()) list.sort((a, b) => a.at.localeCompare(b.at));
  return out;
}

/** Rebuild a night from its checkpoints. */
function summarizeNight(all: AnalyticsEvent[], now: number, title: (gameId?: string) => string): SessionSummary {
  const events = all.filter((e) => !VISIT_KINDS.has(e.kind));
  const first = events[0];
  const created = events.find((e) => e.kind === "session_created");
  const ended = events.some((e) => e.kind === "session_ended");
  const dropped = events.some((e) => e.kind === "session_dropped");
  const started = events.filter((e) => e.kind === "game_started");
  const finished = events.filter((e) => e.kind === "game_finished");
  const last = events.filter((e) => !["player_joined", "session_dropped", "intro_skipped"].includes(e.kind)).at(-1) ?? first;
  const lastAt = events[events.length - 1].at;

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

  const joined = events.filter((e) => e.kind === "player_joined");
  const ages = [
    ...((created?.data.ages as string[] | undefined) ?? []),
    ...joined.map((e) => str(e.data.ageGroup)).filter(Boolean),
  ];
  const status: SessionSummary["status"] = ended ? "ended" : dropped || now - Date.parse(lastAt) > STALE_MS ? "dropped" : "playing";
  const roomType = str(created?.data.roomType) || undefined;
  const setting = str(created?.data.setting) || getRoomTypeInfo(roomType)?.setting || undefined;
  return {
    sessionId: first.sessionId!,
    setup: created?.setup ?? first.setup ?? "unknown",
    roomType,
    setting,
    startedAt: first.at,
    players: num(created?.data.players) + joined.length,
    devices: new Set(all.flatMap((e) => [e.clientId ?? "", str(e.data.deviceId)]).filter(Boolean)).size,
    ages,
    games: started.map((e) => title(e.gameId)),
    gamesStarted: started.length,
    gamesFinished: finished.length,
    status,
    lastCheckpoint,
    durationMin: minutesBetween(first.at, lastAt),
  };
}

function summarizeVisit(events: AnalyticsEvent[]): VisitSummary {
  const first = events[0];
  const start = events.find((e) => e.kind === "visit_started");
  const d = start?.data ?? {};
  return {
    visitId: first.visitId!,
    clientId: first.clientId ?? "",
    startedAt: first.at,
    durationMin: minutesBetween(first.at, events[events.length - 1].at),
    pages: events.filter((e) => e.kind === "page_view").length,
    nights: new Set(events.map((e) => e.sessionId).filter(Boolean)).size,
    device: [str(d.deviceType), str(d.os), str(d.browser)].filter(Boolean).join(" · ") || "unknown",
    installed: d.standalone === true,
  };
}

const count = (into: Record<string, number>, key: string) => {
  into[key || "unknown"] = (into[key || "unknown"] ?? 0) + 1;
};

/** Funnel, drop-off, visits, devices and per-game numbers from raw events. */
export function buildReport(
  events: AnalyticsEvent[],
  since: Date,
  now = Date.now(),
  title: (gameId?: string) => string = (id) => id ?? "a game"
): AnalyticsReport {
  // ---- Nights
  const bySession = group(events, "sessionId");
  const nightLists = [...bySession.values()].filter((list) => list.some((e) => e.kind === "session_created"));
  const nights = nightLists.map((list) => summarizeNight(list, now, title));
  const setupStarted = events.filter((e) => e.kind === "setup_started").length;
  const reached = (pred: (s: SessionSummary) => boolean) => nights.filter(pred).length;
  const funnel = [
    { step: "Opened Start a game night", count: setupStarted },
    { step: "Opened a game night", count: nights.length },
    { step: "Two or more players", count: reached((s) => s.players >= 2) },
    { step: "Started a game", count: reached((s) => s.gamesStarted >= 1) },
    { step: "Finished a game", count: reached((s) => s.gamesFinished >= 1) },
    { step: "Finished two or more games", count: reached((s) => s.gamesFinished >= 2) },
    { step: "Ended the night properly", count: reached((s) => s.status === "ended") },
  ];
  const bySetup: Record<string, number> = {};
  const byRoomType: Record<string, number> = {};
  const bySetting: Record<string, number> = {};
  for (const s of nights) {
    count(bySetup, s.setup);
    if (s.roomType) count(byRoomType, s.roomType);
    if (s.setting) count(bySetting, s.setting);
  }
  const drops = new Map<string, number>();
  for (const s of nights) if (s.status === "dropped") drops.set(s.lastCheckpoint, (drops.get(s.lastCheckpoint) ?? 0) + 1);

  // ---- Games
  const games = new Map<string, GameStats & { minutes: number[] }>();
  for (const e of events) {
    if (!e.gameId) continue;
    if (!games.has(e.gameId)) {
      games.set(e.gameId, { gameId: e.gameId, started: 0, finished: 0, abandoned: 0, completionRate: 0, avgMinutes: 0, stoppedAt: {}, minutes: [] });
    }
    const g = games.get(e.gameId)!;
    if (e.kind === "game_started") g.started += 1;
    if (e.kind === "game_finished") {
      g.finished += 1;
      g.minutes.push(num(e.data.durationMs) / 60000);
    }
    if (e.kind === "game_abandoned") {
      g.abandoned += 1;
      count(g.stoppedAt, stopBucket(e));
    }
  }

  // ---- Visits and devices
  const visits = [...group(events, "visitId").values()].map(summarizeVisit);
  const devicesType: Record<string, number> = {};
  const devicesOs: Record<string, number> = {};
  const devicesBrowser: Record<string, number> = {};
  for (const e of events) {
    if (e.kind !== "visit_started") continue;
    count(devicesType, str(e.data.deviceType));
    count(devicesOs, str(e.data.os));
    count(devicesBrowser, str(e.data.browser));
  }
  const daysByDevice = new Map<string, Set<string>>();
  for (const e of events) {
    if (!e.clientId || (e.kind !== "visit_started" && e.kind !== "session_created")) continue;
    const days = daysByDevice.get(e.clientId) ?? new Set<string>();
    days.add(e.at.slice(0, 10));
    daysByDevice.set(e.clientId, days);
  }
  const hosts = new Map<string, Set<string>>();
  for (const e of events) {
    if (!e.clientId || e.kind !== "session_created") continue;
    const days = hosts.get(e.clientId) ?? new Set<string>();
    days.add(e.at.slice(0, 10));
    hosts.set(e.clientId, days);
  }

  // ---- Daily
  const daily = new Map<string, { visits: number; nights: number; gamesFinished: number; minutes: number }>();
  const day = (d: string) => {
    if (!daily.has(d)) daily.set(d, { visits: 0, nights: 0, gamesFinished: 0, minutes: 0 });
    return daily.get(d)!;
  };
  for (const e of events) {
    if (e.kind === "session_created") day(e.at.slice(0, 10)).nights += 1;
    if (e.kind === "game_finished") day(e.at.slice(0, 10)).gamesFinished += 1;
  }
  for (const v of visits) {
    const d = day(v.startedAt.slice(0, 10));
    d.visits += 1;
    d.minutes = Math.round((d.minutes + v.durationMin) * 10) / 10;
  }

  const gamesFinished = nights.reduce((n, s) => n + s.gamesFinished, 0);
  const totalMin = visits.reduce((n, v) => n + v.durationMin, 0);
  return {
    since: since.toISOString(),
    totals: {
      visits: visits.length,
      devices: daysByDevice.size,
      returningDevices: [...daysByDevice.values()].filter((d) => d.size > 1).length,
      avgVisitMin: visits.length ? Math.round((totalMin / visits.length) * 10) / 10 : 0,
      totalHours: Math.round((totalMin / 60) * 10) / 10,
      installs: events.filter((e) => e.kind === "app_installed").length,
      openedFromHomeScreen: visits.filter((v) => v.installed).length,
      setupStarted,
      sessions: nights.length,
      households: hosts.size,
      returningHouseholds: [...hosts.values()].filter((d) => d.size > 1).length,
      gamesFinished,
      avgGamesPerNight: nights.length ? Math.round((gamesFinished / nights.length) * 10) / 10 : 0,
      avgPlayersPerNight: nights.length ? Math.round((nights.reduce((n, s) => n + s.players, 0) / nights.length) * 10) / 10 : 0,
    },
    funnel,
    bySetup,
    byRoomType,
    bySetting,
    devices: { type: devicesType, os: devicesOs, browser: devicesBrowser },
    dropOff: [...drops.entries()].map(([checkpoint, n]) => ({ checkpoint, count: n })).sort((a, b) => b.count - a.count),
    games: [...games.values()]
      .map(({ minutes, ...g }) => ({
        ...g,
        completionRate: g.started ? Math.round((g.finished / g.started) * 100) : 0,
        avgMinutes: minutes.length ? Math.round((minutes.reduce((a, b) => a + b, 0) / minutes.length) * 10) / 10 : 0,
      }))
      .sort((a, b) => b.started - a.started),
    daily: [...daily.entries()].map(([d, v]) => ({ day: d, ...v })).sort((a, b) => a.day.localeCompare(b.day)),
    recent: nights.sort((a, b) => b.startedAt.localeCompare(a.startedAt)).slice(0, 50),
    recentVisits: visits.sort((a, b) => b.startedAt.localeCompare(a.startedAt)).slice(0, 50),
  };
}

export interface TimelineEntry {
  at: string;
  /** Seconds since the first event */
  t: number;
  kind: string;
  text: string;
  source: string;
}

/** One night's or one visit's events in order, in plain words. */
export function buildTimeline(events: AnalyticsEvent[], title: (gameId?: string) => string = (id) => id ?? "a game"): TimelineEntry[] {
  const sorted = [...events].sort((a, b) => a.at.localeCompare(b.at));
  const t0 = sorted[0] ? Date.parse(sorted[0].at) : 0;
  const describe = (e: AnalyticsEvent): string => {
    const d = e.data;
    switch (e.kind) {
      case "visit_started":
        return `Opened the app on ${[str(d.deviceType), str(d.os), str(d.browser)].filter(Boolean).join(", ") || "a device"}${d.standalone ? " (from the home screen)" : ""}`;
      case "page_view":
        return `Opened ${str(d.path) || "a page"}`;
      case "visit_ping":
        return `Still playing${str(d.path) ? ` on ${str(d.path)}` : ""}`;
      case "app_installed":
        return "Added the app to the home screen";
      case "setup_started":
        return "Opened Start a game night";
      case "session_created": {
        const place = getRoomTypeInfo(str(d.roomType));
        const inPlace = place ? ` in ${place.placeName}` : "";
        return `Opened a ${SETUP_WORDS[e.setup ?? ""] ?? ""} game session${inPlace} with ${num(d.players)} ${num(d.players) === 1 ? "player" : "players"}${Array.isArray(d.playlist) ? `: ${d.playlist.map((g) => title(g)).join(", ")}` : ""}`;
      }
      case "player_joined":
        return `A ${str(d.ageGroup) || "new"} player joined${d.sameScreen ? " on the same screen" : ""}`;
      case "game_started":
        return `Started ${title(e.gameId)} (game ${num(d.gameNumber)}, ${num(d.players)} playing${num(d.helpers) ? `, ${num(d.helpers)} helping` : ""})`;
      case "intro_skipped":
        return "Skipped the intro";
      case "round_reached":
        return `${title(e.gameId)}: ${num(d.done)}${num(d.total) ? ` of ${num(d.total)}` : ""} done`;
      case "game_finished":
        return `Finished ${title(e.gameId)} in ${Math.round(num(d.durationMs) / 6000) / 10} min`;
      case "game_abandoned":
        return `Stopped ${title(e.gameId)}${progressLabel(e)} (${str(d.by)})`;
      case "session_ended":
        return `Ended the night after ${num(d.gamesPlayed)} ${num(d.gamesPlayed) === 1 ? "game" : "games"}`;
      case "session_dropped":
        return `Night left: ${str(d.reason).replace(/_/g, " ")}`;
      default:
        return e.kind;
    }
  };
  const out: TimelineEntry[] = [];
  let pings = 0;
  for (const e of sorted) {
    const entry = { at: e.at, t: Math.round((Date.parse(e.at) - t0) / 1000), kind: e.kind, text: describe(e), source: e.source };
    const prev = out[out.length - 1];
    // A run of "still here" pings reads as one line: "Still playing (5 min)"
    if (e.kind === "visit_ping" && prev?.kind === "visit_ping") {
      pings += 1;
      prev.text = `Still playing (${pings} min)${str(e.data.path) ? ` on ${str(e.data.path)}` : ""}`;
      continue;
    }
    pings = e.kind === "visit_ping" ? 1 : 0;
    out.push(entry);
  }
  return out;
}
