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
 * Fails fast, with a useful message, when the database can't be reached or hasn't been migrated,
 * instead of failing on a family's first save.
 */
export async function assertDatabaseReady(prisma: PrismaClient, tables: string[]): Promise<void> {
  let missing: string[];
  try {
    const rows = await prisma.$queryRaw<{ name: string }[]>`
      SELECT t.name FROM unnest(${tables}::text[]) AS t(name) WHERE to_regclass(t.name) IS NULL`;
    missing = rows.map((r) => r.name);
  } catch (err) {
    throw new Error(
      `Can't reach the database (${err instanceof Error ? err.message : String(err)}). ` +
        "Locally: `npm run db:up`. Elsewhere: check DATABASE_URL and the TLS settings in .env.example."
    );
  }
  if (missing.length) {
    throw new Error(`The database isn't migrated (missing: ${missing.join(", ")}). Run \`npm run db:deploy\`.`);
  }
}
