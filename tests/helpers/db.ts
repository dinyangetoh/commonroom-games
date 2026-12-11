import { inject } from "vitest";
import { createPrisma, type PrismaClient } from "@/server/db";

/** A Prisma client on the test database (created and migrated by tests/setup/db.ts) */
export function testPrisma(): PrismaClient {
  return createPrisma({ DATABASE_URL: inject("databaseUrl"), DATABASE_SSL: "false", NODE_ENV: "test" });
}

/** Empties these tables. Each test file only touches its own tables, so files can run in parallel. */
export async function emptyTables(prisma: PrismaClient, tables: string[]): Promise<void> {
  if (!tables.every((t) => /^[a-z_]+$/.test(t))) throw new Error("bad table name");
  await prisma.$executeRawUnsafe(`TRUNCATE ${tables.map((t) => `"${t}"`).join(", ")} CASCADE`);
}
