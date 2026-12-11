-- The first Prisma migration: the four tables the app used to create on start.
--
-- Written to be safe on a database that already has them (one the app set up before Prisma):
-- every table, index and foreign key is created only if it's missing, so this records the
-- existing schema as applied without touching any data. On an empty database it simply creates
-- everything. Later migrations don't need this; write them normally with `npm run db:migrate`.
--
-- No CREATE SCHEMA: "public" always exists, and creating schemas needs a database-level
-- privilege that App Platform dev databases may not grant.

-- CreateTable
CREATE TABLE IF NOT EXISTS "households" (
    "id" UUID NOT NULL,
    "recovery_hash" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "households_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "household_devices" (
    "token_hash" TEXT NOT NULL,
    "household_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "last_seen_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "household_devices_pkey" PRIMARY KEY ("token_hash")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "household_docs" (
    "household_id" UUID NOT NULL,
    "key" TEXT NOT NULL,
    "value" JSONB NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "household_docs_pkey" PRIMARY KEY ("household_id","key")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "analytics_events" (
    "id" UUID NOT NULL,
    "at" TIMESTAMPTZ(6) NOT NULL,
    "received_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "kind" TEXT NOT NULL,
    "session_id" TEXT,
    "visit_id" TEXT,
    "setup" TEXT,
    "room_code" TEXT,
    "client_id" TEXT,
    "game_id" TEXT,
    "source" TEXT NOT NULL,
    "data" JSONB NOT NULL DEFAULT '{}',

    CONSTRAINT "analytics_events_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "households_recovery_hash_key" ON "households"("recovery_hash");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "household_devices_household" ON "household_devices"("household_id");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "analytics_events_at" ON "analytics_events"("at");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "analytics_events_session" ON "analytics_events"("session_id");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "analytics_events_visit" ON "analytics_events"("visit_id");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "analytics_events_client" ON "analytics_events"("client_id");

-- AddForeignKey
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'household_devices_household_id_fkey') THEN
    ALTER TABLE "household_devices" ADD CONSTRAINT "household_devices_household_id_fkey" FOREIGN KEY ("household_id") REFERENCES "households"("id") ON DELETE CASCADE ON UPDATE NO ACTION;
  END IF;
END $$;

-- AddForeignKey
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'household_docs_household_id_fkey') THEN
    ALTER TABLE "household_docs" ADD CONSTRAINT "household_docs_household_id_fkey" FOREIGN KEY ("household_id") REFERENCES "households"("id") ON DELETE CASCADE ON UPDATE NO ACTION;
  END IF;
END $$;
