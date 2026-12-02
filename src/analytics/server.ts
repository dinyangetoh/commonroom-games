import type { IncomingMessage, ServerResponse } from "node:http";
import { timingSafeEqual } from "node:crypto";
import path from "node:path";
import pg from "pg";
import type { RoomCheckpoint } from "@/engine/types";
import { GAME_CATALOG } from "@/games/catalog";
import { RateLimiter } from "@/lib/safety";
import { ClientBatchSchema } from "./events";
import { buildReport, buildTimeline } from "./report";
import { FileSink, PostgresSink, type AnalyticsSink } from "./sinks";
import { Tracker } from "./tracker";

/**
 * Analytics storage from the environment:
 * - DATABASE_URL set → Postgres (e.g. DigitalOcean Managed PostgreSQL, Neon, Supabase)
 * - otherwise → daily JSON-lines files in ANALYTICS_DIR (default data/analytics)
 */
export async function createTracker(env = process.env): Promise<Tracker> {
  let sink: AnalyticsSink;
  if (env.DATABASE_URL) {
    const pool = new pg.Pool({
      connectionString: env.DATABASE_URL,
      // Managed Postgres needs TLS; set DATABASE_SSL=false for a local database
      ssl: env.DATABASE_SSL === "false" ? false : { rejectUnauthorized: env.DATABASE_SSL_STRICT === "true" },
      max: 4,
    });
    sink = new PostgresSink(pool);
  } else {
    sink = new FileSink(env.ANALYTICS_DIR ?? path.join(process.cwd(), "data", "analytics"));
  }
  try {
    await sink.init();
  } catch (err) {
    console.error(`[analytics] couldn't set up ${sink.name} storage; falling back to files`, err instanceof Error ? err.message : err);
    sink = new FileSink(path.join(process.cwd(), "data", "analytics"));
    await sink.init();
  }
  const tracker = new Tracker(sink);
  tracker.start();
  console.log(`> Analytics: ${sink.name}`);
  return tracker;
}

export function checkpointToEvent(tracker: Tracker) {
  return (c: RoomCheckpoint) =>
    tracker.track({ kind: c.kind, sessionId: c.sessionId, setup: c.setup, roomCode: c.roomCode, clientId: c.clientId, gameId: c.gameId, data: c.data });
}

const titleOf = (id?: string) => GAME_CATALOG.find((g) => g.id === id)?.title ?? id ?? "a game";

function readBody(req: IncomingMessage, limit: number): Promise<string> {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks: Buffer[] = [];
    req.on("data", (c: Buffer) => {
      size += c.length;
      if (size > limit) {
        reject(new Error("too large"));
        req.destroy();
      } else chunks.push(c);
    });
    req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    req.on("error", reject);
  });
}

function sameKey(a: string, b: string) {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

// Per IP: a household (several phones and a TV on one Wi-Fi) sends a few batches a minute each
const eventLimiter = new RateLimiter(180, 60_000);

/** Handles the analytics routes; returns false for any other request. */
export async function handleAnalyticsRoute(req: IncomingMessage, res: ServerResponse, tracker: Tracker, env = process.env): Promise<boolean> {
  const url = new URL(req.url ?? "/", "http://local");
  const send = (status: number, body?: unknown) => {
    res.writeHead(status, { "Content-Type": "application/json", "Cache-Control": "no-store" });
    res.end(body === undefined ? "" : JSON.stringify(body));
  };

  // One-device nights run in the browser and send their checkpoints here
  if (url.pathname === "/api/events" && req.method === "POST") {
    const ip = (req.headers["x-forwarded-for"] as string | undefined)?.split(",")[0]?.trim() || req.socket.remoteAddress || "?";
    if (!eventLimiter.allow(ip)) return send(429, { ok: false }), true;
    try {
      const parsed = ClientBatchSchema.safeParse(JSON.parse(await readBody(req, 64 * 1024)));
      if (!parsed.success) return send(400, { ok: false }), true;
      for (const e of parsed.data.events) tracker.add({ ...e, source: "client" });
      send(204);
    } catch {
      send(400, { ok: false });
    }
    return true;
  }

  // The admin report and timelines: need ADMIN_KEY (in development they're open if no key is set)
  const isAdmin = () => {
    const key = env.ADMIN_KEY;
    const given = (req.headers["x-admin-key"] as string | undefined) ?? "";
    return key ? sameKey(given, key) : env.NODE_ENV !== "production";
  };

  // One night's, visit's or device's events in order
  if (url.pathname === "/api/admin/timeline" && req.method === "GET") {
    if (!isAdmin()) return send(401, { ok: false, error: "Admin key needed." }), true;
    await tracker.flush();
    const by = (["sessionId", "visitId", "clientId"] as const).find((k) => url.searchParams.get(k));
    const value = by ? url.searchParams.get(by)! : "";
    if (!by || !/^[A-Za-z0-9_-]{6,64}$/.test(value)) return send(400, { ok: false, error: "Pass sessionId, visitId or clientId." }), true;
    const since = new Date(Date.now() - 90 * 24 * 60 * 60 * 1000);
    const events = (await tracker.sink.read(since)).filter((e) => e[by] === value || (by === "clientId" && e.data.deviceId === value));
    send(200, { ok: true, by, id: value, timeline: buildTimeline(events, titleOf) });
    return true;
  }

  if (url.pathname === "/api/admin/stats" && req.method === "GET") {
    if (!isAdmin()) return send(401, { ok: false, error: "Admin key needed." }), true;
    await tracker.flush();
    const days = Math.min(365, Math.max(1, Number(url.searchParams.get("days")) || 30));
    const since = new Date(Date.now() - days * 24 * 60 * 60 * 1000);
    const events = await tracker.sink.read(since);
    send(200, { ok: true, storage: tracker.sink.name, report: buildReport(events, since, Date.now(), titleOf) });
    return true;
  }
  return false;
}
