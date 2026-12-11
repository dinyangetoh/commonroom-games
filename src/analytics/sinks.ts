import fs from "node:fs";
import path from "node:path";
import type { AnalyticsEvent } from "./events";

export interface AnalyticsReadOptions {
  /** Cap the number of most-recent events returned so admin queries can't OOM the server */
  limit?: number;
  /** Targeted lookup for timelines (uses Postgres indexes instead of full-table reads) */
  filter?: { by: "sessionId" | "visitId" | "clientId"; value: string };
}

/** Where checkpoints are kept. */
export interface AnalyticsSink {
  readonly name: string;
  init(): Promise<void>;
  write(events: AnalyticsEvent[]): Promise<void>;
  /** Events since the given time, oldest first */
  read(since: Date, opts?: AnalyticsReadOptions): Promise<AnalyticsEvent[]>;
  /** Deletes events older than `before` (retention) */
  prune(before: Date): Promise<void>;
  close(): Promise<void>;
}

const DEFAULT_READ_LIMIT = 50_000;

function matchesFilter(e: AnalyticsEvent, filter?: AnalyticsReadOptions["filter"]): boolean {
  if (!filter) return true;
  if (filter.by === "clientId") return e.clientId === filter.value || e.data.deviceId === filter.value;
  return e[filter.by] === filter.value;
}

/**
 * Daily JSON-lines files (`data/analytics/2026-12-02.jsonl`). Good for local development and a
 * single server with a persistent disk; use Postgres in production.
 */
export class FileSink implements AnalyticsSink {
  readonly name = "file";
  constructor(private readonly dir: string) {}

  async init() {
    await fs.promises.mkdir(this.dir, { recursive: true });
  }

  async write(events: AnalyticsEvent[]) {
    const byDay = new Map<string, string[]>();
    for (const e of events) {
      const day = e.at.slice(0, 10);
      byDay.set(day, [...(byDay.get(day) ?? []), JSON.stringify(e)]);
    }
    for (const [day, lines] of byDay) {
      await fs.promises.appendFile(path.join(this.dir, `${day}.jsonl`), lines.join("\n") + "\n");
    }
  }

  async prune(before: Date) {
    const day = before.toISOString().slice(0, 10);
    let files: string[] = [];
    try {
      files = await fs.promises.readdir(this.dir);
    } catch {
      return;
    }
    for (const f of files) if (f.endsWith(".jsonl") && f.slice(0, 10) < day) await fs.promises.rm(path.join(this.dir, f), { force: true });
  }

  async read(since: Date, opts?: AnalyticsReadOptions) {
    const sinceDay = since.toISOString().slice(0, 10);
    let files: string[] = [];
    try {
      files = (await fs.promises.readdir(this.dir)).filter((f) => f.endsWith(".jsonl") && f.slice(0, 10) >= sinceDay).sort();
    } catch {
      return [];
    }
    const out: AnalyticsEvent[] = [];
    for (const f of files) {
      const text = await fs.promises.readFile(path.join(this.dir, f), "utf8");
      for (const line of text.split("\n")) {
        if (!line) continue;
        try {
          const e = JSON.parse(line) as AnalyticsEvent;
          if (e.at >= since.toISOString() && matchesFilter(e, opts?.filter)) out.push(e);
        } catch {
          // a half-written line after a crash: skip it
        }
      }
    }
    const sorted = out.sort((a, b) => a.at.localeCompare(b.at));
    const limit = opts?.limit ?? DEFAULT_READ_LIMIT;
    return sorted.length > limit ? sorted.slice(-limit) : sorted;
  }

  async close() {}
}

/** The bits of `pg.Pool` we use (lets tests pass an in-memory Postgres). */
export interface PgPoolLike {
  query(text: string, values?: unknown[]): Promise<{ rows: Record<string, unknown>[] }>;
  end(): Promise<void>;
}

export const ANALYTICS_TABLE_SQL = `
CREATE TABLE IF NOT EXISTS analytics_events (
  id uuid PRIMARY KEY,
  at timestamptz NOT NULL,
  received_at timestamptz NOT NULL DEFAULT now(),
  kind text NOT NULL,
  session_id text,
  visit_id text,
  setup text,
  room_code text,
  client_id text,
  game_id text,
  source text NOT NULL,
  data jsonb NOT NULL DEFAULT '{}'::jsonb
);
CREATE INDEX IF NOT EXISTS analytics_events_at ON analytics_events (at);
CREATE INDEX IF NOT EXISTS analytics_events_session ON analytics_events (session_id);
CREATE INDEX IF NOT EXISTS analytics_events_visit ON analytics_events (visit_id);
CREATE INDEX IF NOT EXISTS analytics_events_client ON analytics_events (client_id);
`;

/** Postgres (DigitalOcean Managed PostgreSQL, Neon, Supabase…). Creates its table on start. */
export class PostgresSink implements AnalyticsSink {
  readonly name = "postgres";
  constructor(private readonly pool: PgPoolLike) {}

  async init() {
    for (const statement of ANALYTICS_TABLE_SQL.split(";").map((s) => s.trim()).filter(Boolean)) {
      await this.pool.query(statement);
    }
  }

  async write(events: AnalyticsEvent[]) {
    if (events.length === 0) return;
    // Batch inserts in chunks of 200 rows instead of one round-trip per event
    const chunkSize = 200;
    for (let i = 0; i < events.length; i += chunkSize) {
      const batch = events.slice(i, i + chunkSize);
      const values: unknown[] = [];
      const placeholders = batch.map((e, idx) => {
        const base = idx * 11;
        values.push(
          e.id,
          e.at,
          e.kind,
          e.sessionId ?? null,
          e.visitId ?? null,
          e.setup ?? null,
          e.roomCode ?? null,
          e.clientId ?? null,
          e.gameId ?? null,
          e.source,
          JSON.stringify(e.data)
        );
        return `($${base + 1}, $${base + 2}, $${base + 3}, $${base + 4}, $${base + 5}, $${base + 6}, $${base + 7}, $${base + 8}, $${base + 9}, $${base + 10}, $${base + 11})`;
      });
      await this.pool.query(
        `INSERT INTO analytics_events (id, at, kind, session_id, visit_id, setup, room_code, client_id, game_id, source, data)
         VALUES ${placeholders.join(", ")} ON CONFLICT (id) DO NOTHING`,
        values
      );
    }
  }

  async prune(before: Date) {
    await this.pool.query(`DELETE FROM analytics_events WHERE at < $1`, [before.toISOString()]);
  }

  async read(since: Date, opts?: AnalyticsReadOptions) {
    const limit = Math.max(1, opts?.limit ?? DEFAULT_READ_LIMIT);
    const filter = opts?.filter;
    let query: string;
    let params: unknown[];
    if (filter?.by === "sessionId") {
      query = `SELECT id, at, kind, session_id, visit_id, setup, room_code, client_id, game_id, source, data
               FROM analytics_events WHERE at >= $1 AND session_id = $2 ORDER BY at DESC LIMIT $3`;
      params = [since.toISOString(), filter.value, limit];
    } else if (filter?.by === "visitId") {
      query = `SELECT id, at, kind, session_id, visit_id, setup, room_code, client_id, game_id, source, data
               FROM analytics_events WHERE at >= $1 AND visit_id = $2 ORDER BY at DESC LIMIT $3`;
      params = [since.toISOString(), filter.value, limit];
    } else if (filter?.by === "clientId") {
      query = `SELECT id, at, kind, session_id, visit_id, setup, room_code, client_id, game_id, source, data
               FROM analytics_events WHERE at >= $1 AND (client_id = $2 OR data->>'deviceId' = $2) ORDER BY at DESC LIMIT $3`;
      params = [since.toISOString(), filter.value, limit];
    } else {
      query = `SELECT id, at, kind, session_id, visit_id, setup, room_code, client_id, game_id, source, data
               FROM analytics_events WHERE at >= $1 ORDER BY at DESC LIMIT $2`;
      params = [since.toISOString(), limit];
    }
    const { rows } = await this.pool.query(query, params);
    return rows
      .reverse()
      .map((r) => ({
        id: String(r.id),
        at: new Date(r.at as string).toISOString(),
        kind: r.kind as AnalyticsEvent["kind"],
        sessionId: (r.session_id ?? undefined) as string | undefined,
        visitId: (r.visit_id ?? undefined) as string | undefined,
        setup: (r.setup ?? undefined) as AnalyticsEvent["setup"],
        roomCode: (r.room_code ?? undefined) as string | undefined,
        clientId: (r.client_id ?? undefined) as string | undefined,
        gameId: (r.game_id ?? undefined) as string | undefined,
        source: r.source as AnalyticsEvent["source"],
        data: (typeof r.data === "string" ? JSON.parse(r.data) : r.data) as AnalyticsEvent["data"],
      }));
  }

  async close() {
    await this.pool.end();
  }
}
