/**
 * Applies database migrations: `npm run db:deploy`, and the PRE_DEPLOY job on App Platform.
 *
 * Plain `prisma migrate deploy`, plus one first-time step: a database the app set up before
 * Prisma (tables created on start, no _prisma_migrations table) is "baselined". The first
 * migration is written to create only what's missing, so it's run to fill any gaps and then
 * recorded as applied; Prisma refuses (P3005) to migrate a non-empty database it has no history for.
 */
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import pg from "pg";
import { poolConfig } from "../src/server/db-config";

const BASELINE = "20261211000000_init";
const APP_TABLES = ["households", "household_devices", "household_docs", "analytics_events"];

for (const file of [".env.local", ".env"]) if (fs.existsSync(file)) process.loadEnvFile(file);

const prismaBin = path.join(process.cwd(), "node_modules", ".bin", "prisma");
const prisma = (...args: string[]) => execFileSync(prismaBin, args, { stdio: "inherit" });

async function main() {
  const pool = new pg.Pool({ ...poolConfig(process.env), max: 1 });
  let tracked: boolean;
  let existing: string[];
  try {
    const { rows } = await pool.query<{ tracked: boolean; existing: string[] }>(
      `SELECT to_regclass('_prisma_migrations') IS NOT NULL AS tracked,
              ARRAY(SELECT t FROM unnest($1::text[]) AS t WHERE to_regclass(t) IS NOT NULL) AS existing`,
      [APP_TABLES]
    );
    tracked = rows[0].tracked;
    existing = rows[0].existing;
  } finally {
    await pool.end();
  }

  if (!tracked && existing.length > 0) {
    console.log(`> Database set up before Prisma (${existing.join(", ")}): baselining ${BASELINE}`);
    prisma("db", "execute", "--file", path.join("prisma", "migrations", BASELINE, "migration.sql"));
    prisma("migrate", "resolve", "--applied", BASELINE);
  }
  prisma("migrate", "deploy");
}

main().catch((err) => {
  console.error("[db:deploy]", err instanceof Error ? err.message : err);
  process.exit(1);
});
