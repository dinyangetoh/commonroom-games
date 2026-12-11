/**
 * Vitest global setup: a fresh test database, migrated with the same script deploys use.
 * Needs the local Postgres (`npm run db:up`); TEST_DATABASE_URL points elsewhere (e.g. CI).
 */
import { execFileSync } from "node:child_process";
import pg from "pg";
import type { GlobalSetupContext } from "vitest/node";

const DEFAULT_TEST_URL = "postgresql://crg:crg@localhost:5433/crg_test";

declare module "vitest" {
  export interface ProvidedContext {
    databaseUrl: string;
  }
}

export default async function setup({ provide }: GlobalSetupContext) {
  const url = process.env.TEST_DATABASE_URL || DEFAULT_TEST_URL;
  const target = new URL(url);
  const dbName = target.pathname.slice(1);
  if (!/^[a-z0-9_]+$/i.test(dbName) || !/test/i.test(dbName)) {
    throw new Error(`TEST_DATABASE_URL must name a test database (got "${dbName}"); it is dropped and recreated on every run.`);
  }

  // Recreate it from the server's maintenance database
  const admin = new URL(url);
  admin.pathname = "/postgres";
  const client = new pg.Client({ connectionString: admin.toString() });
  try {
    await client.connect();
  } catch (err) {
    throw new Error(
      `Tests need Postgres at ${target.host} (${err instanceof Error ? err.message : String(err)}). Start it with \`npm run db:up\`.`
    );
  }
  try {
    await client.query(`DROP DATABASE IF EXISTS "${dbName}" WITH (FORCE)`);
    await client.query(`CREATE DATABASE "${dbName}"`);
  } finally {
    await client.end();
  }

  execFileSync("npx", ["tsx", "scripts/db-deploy.ts"], {
    env: { ...process.env, DATABASE_URL: url, DATABASE_SSL: "false", NODE_ENV: "test" },
    stdio: "pipe",
  });
  provide("databaseUrl", url);
}
