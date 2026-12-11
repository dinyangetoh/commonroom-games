/**
 * Where the database is and how to talk to it securely. Shared by the app (through the pg driver
 * adapter) and the Prisma CLI (prisma.config.ts, for migrations), so both connect the same way.
 * No Prisma imports here: the CLI loads this before the client is generated.
 */
import { createHash } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { PoolConfig } from "pg";

type Env = Record<string, string | undefined>;

/** The Postgres from docker-compose.yml (`npm run db:up`), used in development when DATABASE_URL is unset */
export const LOCAL_DATABASE_URL = "postgresql://crg:crg@localhost:5433/crg";

/**
 * The database to use. Production must say so explicitly: there is no fallback that could quietly
 * put families somewhere a redeploy would wipe.
 */
export function databaseUrl(env: Env): string {
  const url = env.DATABASE_URL?.trim();
  if (url) return url;
  if (env.NODE_ENV === "production") {
    throw new Error("DATABASE_URL is not set. Families, progress and analytics need Postgres; refusing to start without it.");
  }
  return LOCAL_DATABASE_URL;
}

/** The local docker-compose database has no TLS */
const isLocalDefault = (env: Env) => !env.DATABASE_URL?.trim() && env.NODE_ENV !== "production";

/**
 * TLS settings for the app's connection pool.
 * - DATABASE_SSL=false: no TLS (a local database)
 * - DATABASE_CA_CERT: verify the server against this CA (DigitalOcean gives it as ${db.CA_CERT})
 * - DATABASE_SSL_STRICT=true: verify against the system's trusted CAs (Neon, Supabase…)
 * - otherwise: encrypted, but the certificate isn't checked
 */
export function sslFor(env: Env): PoolConfig["ssl"] {
  if (env.DATABASE_SSL === "false" || isLocalDefault(env)) return false;
  const ca = caCert(env);
  if (ca) return { ca, rejectUnauthorized: true };
  return { rejectUnauthorized: env.DATABASE_SSL_STRICT === "true" };
}

let warnedAboutCa = false;

/**
 * DATABASE_CA_CERT, if it really is a PEM certificate. A host that leaves a placeholder unfilled
 * (e.g. a literal "${db.CA_CERT}") would otherwise break every connection; that's logged instead,
 * and the connection stays encrypted without checking the server.
 */
function caCert(env: Env): string | null {
  const ca = env.DATABASE_CA_CERT?.trim();
  if (!ca) return null;
  if (ca.includes("-----BEGIN CERTIFICATE-----")) return ca;
  if (!warnedAboutCa) {
    warnedAboutCa = true;
    console.warn("[db] DATABASE_CA_CERT isn't a PEM certificate; connecting encrypted without verifying the server.");
  }
  return null;
}

/**
 * pg lets ?sslmode= in the URL replace the ssl option, and treats "require" as full
 * certificate checking, which fails on managed databases with their own CA.
 * Drop it so the settings above always apply.
 */
export function withoutSslParams(url: string): string {
  try {
    const u = new URL(url);
    for (const key of ["sslmode", "sslrootcert", "sslcert", "sslkey", "sslaccept", "sslidentity", "sslpassword", "uselibpqcompat"]) {
      u.searchParams.delete(key);
    }
    return u.toString();
  } catch {
    return url;
  }
}

/** The app's pool settings */
export function poolConfig(env: Env): PoolConfig {
  return { connectionString: withoutSslParams(databaseUrl(env)), ssl: sslFor(env), max: 6 };
}

/**
 * The same database and TLS settings, written as a URL for the Prisma CLI's migration engine,
 * which takes no pool options.
 *
 * The engine only checks the server's certificate when told `sslaccept=strict`; with just
 * `sslmode=require` it encrypts but accepts any certificate (checked against Prisma 7.10). Its
 * `sslcert` parameter is a path, so a CA given as text is written to a private temp file first.
 */
export function migrationUrl(env: Env, tmpDir = os.tmpdir()): string {
  const u = new URL(withoutSslParams(databaseUrl(env)));
  const ssl = sslFor(env);
  if (ssl === false || ssl === undefined) {
    u.searchParams.set("sslmode", "disable");
    return u.toString();
  }
  u.searchParams.set("sslmode", "require");
  if (typeof ssl === "object" && typeof ssl.ca === "string") {
    const file = path.join(tmpDir, `crg-db-ca-${createHash("sha256").update(ssl.ca).digest("hex").slice(0, 16)}.pem`);
    if (!fs.existsSync(file)) fs.writeFileSync(file, ssl.ca, { mode: 0o600 });
    u.searchParams.set("sslaccept", "strict");
    u.searchParams.set("sslcert", file);
  } else if (typeof ssl === "object" && ssl.rejectUnauthorized) {
    u.searchParams.set("sslaccept", "strict");
  } else {
    u.searchParams.set("sslaccept", "accept_invalid_certs");
  }
  return u.toString();
}
