import type { Prisma, PrismaClient } from "@/generated/prisma/client";
import { assertDatabaseReady } from "@/server/db";
import type { AnalyticsEvent } from "./events";

export interface AnalyticsReadOptions {
  /** Cap the number of most-recent events returned so admin queries can't OOM the server */
  limit?: number;
  /** Targeted lookup for timelines (uses the indexes instead of full-table reads) */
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
/** Rows per INSERT */
const WRITE_CHUNK = 200;

/** The table this sink needs; the server won't start until migrations have created it */
export const ANALYTICS_TABLES = ["analytics_events"];

/** Analytics events in Postgres, through Prisma. The table comes from prisma/migrations. */
export class PrismaSink implements AnalyticsSink {
  readonly name = "postgres";
  constructor(private readonly db: PrismaClient) {}

  async init() {
    await assertDatabaseReady(this.db, ANALYTICS_TABLES);
  }

  async write(events: AnalyticsEvent[]) {
    for (let i = 0; i < events.length; i += WRITE_CHUNK) {
      await this.db.analyticsEvent.createMany({
        data: events.slice(i, i + WRITE_CHUNK).map((e) => ({
          id: e.id,
          at: new Date(e.at),
          kind: e.kind,
          sessionId: e.sessionId ?? null,
          visitId: e.visitId ?? null,
          setup: e.setup ?? null,
          roomCode: e.roomCode ?? null,
          clientId: e.clientId ?? null,
          gameId: e.gameId ?? null,
          source: e.source,
          data: e.data as Prisma.InputJsonValue,
        })),
        // A batch retried after a timeout is stored once
        skipDuplicates: true,
      });
    }
  }

  async prune(before: Date) {
    await this.db.analyticsEvent.deleteMany({ where: { at: { lt: before } } });
  }

  async read(since: Date, opts?: AnalyticsReadOptions) {
    const take = Math.max(1, opts?.limit ?? DEFAULT_READ_LIMIT);
    const filter = opts?.filter;
    const where: Prisma.AnalyticsEventWhereInput = { at: { gte: since } };
    if (filter?.by === "sessionId") where.sessionId = filter.value;
    else if (filter?.by === "visitId") where.visitId = filter.value;
    // Older events carried the device in data.deviceId
    else if (filter?.by === "clientId") where.OR = [{ clientId: filter.value }, { data: { path: ["deviceId"], equals: filter.value } }];

    // The most recent `take`, returned oldest first
    const rows = await this.db.analyticsEvent.findMany({ where, orderBy: { at: "desc" }, take });
    return rows.reverse().map(
      (r): AnalyticsEvent => ({
        id: r.id,
        at: r.at.toISOString(),
        kind: r.kind as AnalyticsEvent["kind"],
        sessionId: r.sessionId ?? undefined,
        visitId: r.visitId ?? undefined,
        setup: (r.setup ?? undefined) as AnalyticsEvent["setup"],
        roomCode: r.roomCode ?? undefined,
        clientId: r.clientId ?? undefined,
        gameId: r.gameId ?? undefined,
        source: r.source as AnalyticsEvent["source"],
        data: r.data as AnalyticsEvent["data"],
      })
    );
  }

  /** The Prisma client is shared with households; the server closes it on shutdown */
  async close() {}
}
