import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@/generated/prisma/client";
import { poolConfig } from "./db-config";

export { databaseUrl, migrationUrl, poolConfig, sslFor, withoutSslParams } from "./db-config";
export type { PrismaClient };

type Env = Record<string, string | undefined>;

/** A Prisma client over the pg driver, so our TLS settings (the database's own CA) apply */
export function createPrisma(env: Env = process.env): PrismaClient {
  return new PrismaClient({ adapter: new PrismaPg(poolConfig(env)) });
}

let shared: PrismaClient | undefined;

/** The one client the server uses for households and analytics */
export function getPrisma(env: Env = process.env): PrismaClient {
  shared ??= createPrisma(env);
  return shared;
}

export async function closePrisma(): Promise<void> {
  const client = shared;
  shared = undefined;
  await client?.$disconnect();
}

/**
 * Fails at start, with a useful message, when the database can't be reached or hasn't been migrated,
 * instead of failing on a family's first save.
 */
export async function assertDatabaseReady(
  prisma: PrismaClient,
  tables: string[],
  { attempts = 5, firstDelayMs = 1000 }: { attempts?: number; firstDelayMs?: number } = {}
): Promise<void> {
  let missing: string[] = [];
  // A database that's restarting or failing over can refuse connections for a few seconds, so
  // connection errors are retried (1 + 2 + 4 + 8 s by default) before giving up
  for (let attempt = 1; ; attempt++) {
    try {
      const rows = await prisma.$queryRaw<{ name: string }[]>`
        SELECT t.name FROM unnest(${tables}::text[]) AS t(name) WHERE to_regclass(t.name) IS NULL`;
      missing = rows.map((r) => r.name);
      break;
    } catch (err) {
      if (attempt >= attempts) {
        throw new Error(
          `Can't reach the database (${describeDbError(err)}). ` +
            "Locally: `npm run db:up`. Elsewhere: check DATABASE_URL and the TLS settings in .env.example."
        );
      }
      const delay = firstDelayMs * 2 ** (attempt - 1);
      console.warn(`[db] Can't reach the database (${describeDbError(err)}); trying again in ${delay / 1000}s`);
      await new Promise((resolve) => setTimeout(resolve, delay));
    }
  }
  if (missing.length) {
    throw new Error(`The database isn't migrated (missing: ${missing.join(", ")}). Run \`npm run db:deploy\`.`);
  }
}

/**
 * A readable reason for a failed query. Prisma's driver-adapter errors often have an empty
 * message ("Invalid `prisma.$queryRaw()` invocation:") and keep the reason in `code` (ECONNREFUSED,
 * ETIMEDOUT, 28P01 for a wrong password…), in `meta` or in `cause`.
 */
export function describeDbError(err: unknown): string {
  if (!(err instanceof Error)) return String(err);
  const e = err as Error & { code?: unknown; cause?: unknown; meta?: { driverAdapterError?: { cause?: { kind?: unknown } } } };
  const message = e.message.replace(/Invalid `[^`]*` invocation:/, "").trim();
  const cause = e.cause instanceof Error ? e.cause.message : "";
  // e.g. DatabaseNotReachable, AuthenticationFailed, TlsConnectionError
  const kind = e.meta?.driverAdapterError?.cause?.kind;
  const parts = [typeof e.code === "string" ? e.code : "", typeof kind === "string" ? kind : "", message, cause].filter(Boolean);
  return parts.length ? [...new Set(parts)].join(": ") : e.name;
}
