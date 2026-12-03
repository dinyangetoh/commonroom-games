import pg from "pg";
import type { PgPoolLike } from "@/analytics/sinks";

let shared: PgPoolLike | null | undefined;

/**
 * TLS settings for the pool.
 * - DATABASE_SSL=false: no TLS (a local database)
 * - DATABASE_CA_CERT: verify the server against this CA (DigitalOcean gives it as ${db.CA_CERT})
 * - DATABASE_SSL_STRICT=true: verify against the system's trusted CAs (Neon, Supabase…)
 * - otherwise: encrypted, but the certificate isn't checked
 */
export function sslFor(env: Record<string, string | undefined>): pg.PoolConfig["ssl"] {
  if (env.DATABASE_SSL === "false") return false;
  const ca = env.DATABASE_CA_CERT?.trim();
  if (ca) return { ca, rejectUnauthorized: true };
  return { rejectUnauthorized: env.DATABASE_SSL_STRICT === "true" };
}

/**
 * pg lets ?sslmode= in the URL replace the ssl option, and treats "require" as full
 * certificate checking, which fails on managed databases with their own CA.
 * Drop it so the settings above always apply.
 */
export function withoutSslParams(url: string): string {
  try {
    const u = new URL(url);
    for (const key of ["sslmode", "sslrootcert", "sslcert", "sslkey", "uselibpqcompat"]) u.searchParams.delete(key);
    return u.toString();
  } catch {
    return url;
  }
}

/**
 * One Postgres pool for the whole server (analytics and households), from DATABASE_URL.
 * Null when no database is configured (development falls back to files).
 */
export function getPool(env = process.env): PgPoolLike | null {
  if (shared !== undefined) return shared;
  shared = env.DATABASE_URL
    ? new pg.Pool({
        connectionString: withoutSslParams(env.DATABASE_URL),
        ssl: sslFor(env),
        max: 6,
      })
    : null;
  return shared;
}
