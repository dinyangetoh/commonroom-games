import fs from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import type { PgPoolLike } from "@/analytics/sinks";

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

export const HOUSEHOLD_TABLES_SQL = `
CREATE TABLE IF NOT EXISTS households (
  id uuid PRIMARY KEY,
  recovery_hash text UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS household_devices (
  token_hash text PRIMARY KEY,
  household_id uuid NOT NULL REFERENCES households(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  last_seen_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS household_devices_household ON household_devices (household_id);
CREATE TABLE IF NOT EXISTS household_docs (
  household_id uuid NOT NULL REFERENCES households(id) ON DELETE CASCADE,
  key text NOT NULL,
  value jsonb NOT NULL,
  version integer NOT NULL DEFAULT 1,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (household_id, key)
);
`;

const iso = (v: unknown) => new Date(v as string).toISOString();
const json = (v: unknown) => (typeof v === "string" ? JSON.parse(v) : v);

export class PostgresHouseholdStore implements HouseholdStore {
  readonly name = "postgres";
  constructor(private readonly pool: PgPoolLike) {}

  async init() {
    for (const statement of HOUSEHOLD_TABLES_SQL.split(";").map((s) => s.trim()).filter(Boolean)) {
      await this.pool.query(statement);
    }
  }

  async create(deviceTokenHash: string) {
    const id = randomUUID();
    await this.pool.query(`INSERT INTO households (id) VALUES ($1)`, [id]);
    await this.addDevice(id, deviceTokenHash);
    return id;
  }

  async addDevice(householdId: string, deviceTokenHash: string) {
    await this.pool.query(`INSERT INTO household_devices (token_hash, household_id) VALUES ($1, $2)`, [deviceTokenHash, householdId]);
  }

  async findByDevice(deviceTokenHash: string) {
    const { rows } = await this.pool.query(
      `SELECT h.id, h.created_at, h.recovery_hash FROM household_devices d JOIN households h ON h.id = d.household_id WHERE d.token_hash = $1`,
      [deviceTokenHash]
    );
    if (!rows[0]) return null;
    await this.pool.query(`UPDATE household_devices SET last_seen_at = now() WHERE token_hash = $1`, [deviceTokenHash]);
    return { id: String(rows[0].id), createdAt: iso(rows[0].created_at), hasRecoveryCode: rows[0].recovery_hash !== null };
  }

  async findByRecovery(recoveryHash: string) {
    const { rows } = await this.pool.query(`SELECT id FROM households WHERE recovery_hash = $1`, [recoveryHash]);
    return rows[0] ? String(rows[0].id) : null;
  }

  async setRecovery(householdId: string, recoveryHash: string) {
    await this.pool.query(`UPDATE households SET recovery_hash = $2, updated_at = now() WHERE id = $1`, [householdId, recoveryHash]);
  }

  async removeOtherDevices(householdId: string, keepTokenHash: string) {
    await this.pool.query(`DELETE FROM household_devices WHERE household_id = $1 AND token_hash <> $2`, [householdId, keepTokenHash]);
  }

  async getDocs(householdId: string) {
    const { rows } = await this.pool.query(`SELECT key, value, version, updated_at FROM household_docs WHERE household_id = $1`, [householdId]);
    return Object.fromEntries(
      rows.map((r) => [String(r.key), { value: json(r.value), version: Number(r.version), updatedAt: iso(r.updated_at) }])
    );
  }

  async putDoc(householdId: string, key: string, update: (current: unknown | null) => unknown) {
    // Optimistic: retry if another device wrote in between
    for (let attempt = 0; attempt < 5; attempt++) {
      const { rows } = await this.pool.query(`SELECT value, version FROM household_docs WHERE household_id = $1 AND key = $2`, [householdId, key]);
      const current = rows[0];
      const next = update(current ? json(current.value) : null);
      const body = JSON.stringify(next);
      const res = current
        ? await this.pool.query(
            `UPDATE household_docs SET value = $3::jsonb, version = version + 1, updated_at = now()
             WHERE household_id = $1 AND key = $2 AND version = $4 RETURNING version, updated_at`,
            [householdId, key, body, Number(current.version)]
          )
        : await this.pool.query(
            `INSERT INTO household_docs (household_id, key, value) VALUES ($1, $2, $3::jsonb)
             ON CONFLICT (household_id, key) DO NOTHING RETURNING version, updated_at`,
            [householdId, key, body]
          );
      if (res.rows[0]) {
        await this.pool.query(`UPDATE households SET updated_at = now() WHERE id = $1`, [householdId]);
        return { value: next, version: Number(res.rows[0].version), updatedAt: iso(res.rows[0].updated_at) };
      }
    }
    throw new Error("Too many changes at once; try again.");
  }

  async pruneInactive(before: Date) {
    const { rows } = await this.pool.query(
      `SELECT h.id FROM households h LEFT JOIN household_devices d ON d.household_id = h.id
       WHERE h.updated_at < $1 GROUP BY h.id
       HAVING max(d.last_seen_at) IS NULL OR max(d.last_seen_at) < $1`,
      [before.toISOString()]
    );
    for (const r of rows) await this.delete(String(r.id));
    return rows.length;
  }

  async delete(householdId: string) {
    // Explicit deletes as well as the cascade, so nothing is left behind on any database
    await this.pool.query(`DELETE FROM household_docs WHERE household_id = $1`, [householdId]);
    await this.pool.query(`DELETE FROM household_devices WHERE household_id = $1`, [householdId]);
    await this.pool.query(`DELETE FROM households WHERE id = $1`, [householdId]);
  }
}

type FileData = {
  households: Record<string, { createdAt: string; recoveryHash: string | null; docs: Record<string, StoredDoc> }>;
  devices: Record<string, { householdId: string; lastSeenAt: string }>;
};

/** For development without a database: one JSON file. Not for production (lost on redeploys). */
export class FileHouseholdStore implements HouseholdStore {
  readonly name = "file";
  private data: FileData = { households: {}, devices: {} };
  private writing: Promise<void> = Promise.resolve();
  constructor(private readonly file: string) {}

  async init() {
    try {
      this.data = JSON.parse(await fs.promises.readFile(this.file, "utf8")) as FileData;
    } catch {
      await fs.promises.mkdir(path.dirname(this.file), { recursive: true });
    }
  }

  private save() {
    const snapshot = JSON.stringify(this.data);
    this.writing = this.writing.then(async () => {
      const tmp = `${this.file}.tmp`;
      await fs.promises.writeFile(tmp, snapshot);
      await fs.promises.rename(tmp, this.file);
    });
    return this.writing;
  }

  async create(deviceTokenHash: string) {
    const id = randomUUID();
    this.data.households[id] = { createdAt: new Date().toISOString(), recoveryHash: null, docs: {} };
    await this.addDevice(id, deviceTokenHash);
    return id;
  }

  async addDevice(householdId: string, deviceTokenHash: string) {
    this.data.devices[deviceTokenHash] = { householdId, lastSeenAt: new Date().toISOString() };
    await this.save();
  }

  async findByDevice(deviceTokenHash: string) {
    const device = this.data.devices[deviceTokenHash];
    const h = device && this.data.households[device.householdId];
    if (!h) return null;
    device.lastSeenAt = new Date().toISOString();
    return { id: device.householdId, createdAt: h.createdAt, hasRecoveryCode: h.recoveryHash !== null };
  }

  async findByRecovery(recoveryHash: string) {
    return Object.entries(this.data.households).find(([, h]) => h.recoveryHash === recoveryHash)?.[0] ?? null;
  }

  async setRecovery(householdId: string, recoveryHash: string) {
    const h = this.data.households[householdId];
    if (h) h.recoveryHash = recoveryHash;
    await this.save();
  }

  async removeOtherDevices(householdId: string, keepTokenHash: string) {
    for (const [token, d] of Object.entries(this.data.devices)) if (d.householdId === householdId && token !== keepTokenHash) delete this.data.devices[token];
    await this.save();
  }

  async getDocs(householdId: string) {
    return structuredClone(this.data.households[householdId]?.docs ?? {});
  }

  async putDoc(householdId: string, key: string, update: (current: unknown | null) => unknown) {
    const h = this.data.households[householdId];
    if (!h) throw new Error("No such household.");
    const current = h.docs[key];
    const next: StoredDoc = { value: update(current ? structuredClone(current.value) : null), version: (current?.version ?? 0) + 1, updatedAt: new Date().toISOString() };
    h.docs[key] = next;
    await this.save();
    return structuredClone(next);
  }

  async pruneInactive(before: Date) {
    const cutoff = before.toISOString();
    const lastSeen = new Map<string, string>();
    for (const d of Object.values(this.data.devices)) {
      if ((lastSeen.get(d.householdId) ?? "") < d.lastSeenAt) lastSeen.set(d.householdId, d.lastSeenAt);
    }
    const stale = Object.entries(this.data.households)
      .filter(([id, h]) => (lastSeen.get(id) ?? h.createdAt) < cutoff)
      .map(([id]) => id);
    for (const id of stale) await this.delete(id);
    return stale.length;
  }

  async delete(householdId: string) {
    delete this.data.households[householdId];
    for (const [token, d] of Object.entries(this.data.devices)) if (d.householdId === householdId) delete this.data.devices[token];
    await this.save();
  }
}
