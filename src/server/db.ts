import pg from "pg";
import type { PgPoolLike } from "@/analytics/sinks";

let shared: PgPoolLike | null | undefined;

/**
 * One Postgres pool for the whole server (analytics and households), from DATABASE_URL.
 * Null when no database is configured (development falls back to files).
 */
export function getPool(env = process.env): PgPoolLike | null {
  if (shared !== undefined) return shared;
  shared = env.DATABASE_URL
    ? new pg.Pool({
        connectionString: env.DATABASE_URL,
        // Managed Postgres needs TLS; set DATABASE_SSL=false for a local database
        ssl: env.DATABASE_SSL === "false" ? false : { rejectUnauthorized: env.DATABASE_SSL_STRICT === "true" },
        max: 6,
      })
    : null;
  return shared;
}
