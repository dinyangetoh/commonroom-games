import { randomUUID } from "node:crypto";
import { Prisma, type PrismaClient } from "@/generated/prisma/client";
import { assertDatabaseReady } from "@/server/db";

export interface StoredDoc {
  value: unknown;
  version: number;
  updatedAt: string;
}

export interface HouseholdInfo {
  id: string;
  createdAt: string;
  hasRecoveryCode: boolean;
}

/**
 * Where households live. A household has devices (each signed in with a random token, stored
 * only as a hash), an optional recovery code (also a hash) and its documents.
 */
export interface HouseholdStore {
  readonly name: string;
  init(): Promise<void>;
  create(deviceTokenHash: string): Promise<string>;
  addDevice(householdId: string, deviceTokenHash: string): Promise<void>;
  /** The household this device belongs to (and notes that the device was seen) */
  findByDevice(deviceTokenHash: string): Promise<HouseholdInfo | null>;
  findByRecovery(recoveryHash: string): Promise<string | null>;
  setRecovery(householdId: string, recoveryHash: string): Promise<void>;
  /** Signs out every device of the household except this one */
  removeOtherDevices(householdId: string, keepTokenHash: string): Promise<void>;
  getDocs(householdId: string): Promise<Record<string, StoredDoc>>;
  /** Read-modify-write one document; `update` gets the stored value (or null) */
  putDoc(householdId: string, key: string, update: (current: unknown | null) => unknown): Promise<StoredDoc>;
  delete(householdId: string): Promise<void>;
  /** Deletes households no device has opened since `before` (retention); returns how many */
  pruneInactive(before: Date): Promise<number>;
}

/** The tables this store needs; the server won't start until migrations have created them */
export const HOUSEHOLD_TABLES = ["households", "household_devices", "household_docs"];

const isUniqueViolation = (err: unknown) => err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002";

/** Households in Postgres, through Prisma. Tables come from prisma/migrations. */
export class PrismaHouseholdStore implements HouseholdStore {
  readonly name = "postgres";
  constructor(private readonly db: PrismaClient) {}

  async init() {
    await assertDatabaseReady(this.db, HOUSEHOLD_TABLES);
  }

  async create(deviceTokenHash: string) {
    const id = randomUUID();
    // The household and its first device in one statement: never a household nobody can open
    await this.db.household.create({ data: { id, devices: { create: { tokenHash: deviceTokenHash } } } });
    return id;
  }

  async addDevice(householdId: string, deviceTokenHash: string) {
    await this.db.householdDevice.create({ data: { tokenHash: deviceTokenHash, householdId } });
  }

  async findByDevice(deviceTokenHash: string) {
    const device = await this.db.householdDevice.findUnique({
      where: { tokenHash: deviceTokenHash },
      select: { household: { select: { id: true, createdAt: true, recoveryHash: true } } },
    });
    if (!device) return null;
    await this.db.householdDevice.updateMany({ where: { tokenHash: deviceTokenHash }, data: { lastSeenAt: new Date() } });
    const { household } = device;
    return { id: household.id, createdAt: household.createdAt.toISOString(), hasRecoveryCode: household.recoveryHash !== null };
  }

  async findByRecovery(recoveryHash: string) {
    const household = await this.db.household.findUnique({ where: { recoveryHash }, select: { id: true } });
    return household?.id ?? null;
  }

  async setRecovery(householdId: string, recoveryHash: string) {
    await this.db.household.updateMany({ where: { id: householdId }, data: { recoveryHash, updatedAt: new Date() } });
  }

  async removeOtherDevices(householdId: string, keepTokenHash: string) {
    await this.db.householdDevice.deleteMany({ where: { householdId, tokenHash: { not: keepTokenHash } } });
  }

  async getDocs(householdId: string) {
    const docs = await this.db.householdDoc.findMany({ where: { householdId } });
    return Object.fromEntries(docs.map((d) => [d.key, { value: d.value, version: d.version, updatedAt: d.updatedAt.toISOString() }]));
  }

  async putDoc(householdId: string, key: string, update: (current: unknown | null) => unknown) {
    // Optimistic: if another device saved in between, read again and merge with theirs
    for (let attempt = 0; attempt < 5; attempt++) {
      const current = await this.db.householdDoc.findUnique({
        where: { householdId_key: { householdId, key } },
        select: { value: true, version: true },
      });
      const next = update(current ? current.value : null);
      const value = next as Prisma.InputJsonValue;
      const updatedAt = new Date();

      if (current) {
        const version = current.version + 1;
        const { count } = await this.db.householdDoc.updateMany({
          where: { householdId, key, version: current.version },
          data: { value, version, updatedAt },
        });
        if (count === 0) continue;
        await this.touch(householdId, updatedAt);
        return { value: next, version, updatedAt: updatedAt.toISOString() };
      }

      try {
        const created = await this.db.householdDoc.create({
          data: { householdId, key, value, updatedAt },
          select: { version: true, updatedAt: true },
        });
        await this.touch(householdId, updatedAt);
        return { value: next, version: created.version, updatedAt: created.updatedAt.toISOString() };
      } catch (err) {
        if (isUniqueViolation(err)) continue; // the other device created it first
        throw err;
      }
    }
    throw new Error("Too many changes at once; try again.");
  }

  async pruneInactive(before: Date) {
    // Not saved since `before`, and no device has opened it since either
    const stale = await this.db.household.findMany({
      where: { updatedAt: { lt: before }, devices: { none: { lastSeenAt: { gte: before } } } },
      select: { id: true },
    });
    for (const { id } of stale) await this.delete(id);
    return stale.length;
  }

  async delete(householdId: string) {
    // Explicit deletes as well as the cascade, in one transaction, so nothing is left behind
    await this.db.$transaction([
      this.db.householdDoc.deleteMany({ where: { householdId } }),
      this.db.householdDevice.deleteMany({ where: { householdId } }),
      this.db.household.deleteMany({ where: { id: householdId } }),
    ]);
  }

  private async touch(householdId: string, at: Date) {
    await this.db.household.updateMany({ where: { id: householdId }, data: { updatedAt: at } });
  }
}
