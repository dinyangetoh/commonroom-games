// Prisma CLI settings (generate, migrations, studio). The app itself connects in src/server/db.ts.
import fs from "node:fs";
import { defineConfig } from "prisma/config";
import { migrationUrl } from "./src/server/db-config";

// Prisma 7 doesn't read .env files; Node can (values already in the environment win)
for (const file of [".env.local", ".env"]) if (fs.existsSync(file)) process.loadEnvFile(file);

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: { path: "prisma/migrations" },
  datasource: { url: migrationUrl(process.env) },
});
