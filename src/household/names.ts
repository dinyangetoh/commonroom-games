"use client";

import {
  FAMILY_CODE_KEY,
  NAMES_MAP_KEY,
  getSyncStatus,
  notifyDoc,
  rawGet,
  rawSet,
  readLocal,
  registerFamilyCode,
  restoreHousehold,
  subscribeDoc,
  subscribeSyncStatus,
  writeLocal,
} from "./client";
import { formatFamilyCode, isFamilyCode, normalizeFamilyCode, type NamesDoc } from "./docs";
import { cryptoAvailable, decryptName, encryptName, generateFamilyCode, keyFor, keyIdFor, lookupFor } from "./family-code";

/**
 * Names live on the device. The server keeps each person as an id, a picture and an age group,
 * plus their name encrypted with a key from the family code, which only the family's devices have.
 */

type NameMap = Record<string, { name: string; at: number }>;
type SavedCode = { code: string; keyId: string; setAt: number };

const nameListeners = new Set<() => void>();
export function subscribeNames(listener: () => void) {
  nameListeners.add(listener);
  return () => void nameListeners.delete(listener);
}
function changed() {
  nameListeners.forEach((l) => l());
  notifyDoc("family");
}

export function readNames(): NameMap {
  if (typeof window === "undefined") return {};
  const map = rawGet(NAMES_MAP_KEY);
  return map && typeof map === "object" ? (map as NameMap) : {};
}

export function nameOf(id: string): string | null {
  return readNames()[id]?.name ?? null;
}

export function savedCode(): SavedCode | null {
  const c = rawGet(FAMILY_CODE_KEY) as SavedCode | null;
  return c && typeof c.code === "string" && isFamilyCode(c.code) ? c : null;
}

/** The family code to show on this device, as XXXX-XXXX-XXXX-XXXX */
export function familyCodeForDisplay(): string | null {
  const c = savedCode();
  return c ? formatFamilyCode(c.code) : null;
}

/** Name someone on this device (and back the name up, encrypted) */
export function setName(id: string, name: string, at = Date.now()) {
  const map = readNames();
  map[id] = { name: name.trim().slice(0, 24), at: Math.max(at, (map[id]?.at ?? 0) + 1) };
  rawSet(NAMES_MAP_KEY, map);
  changed();
  void backUpNames();
}

export function forgetName(id: string) {
  const map = readNames();
  delete map[id];
  rawSet(NAMES_MAP_KEY, map);
  const doc = readLocal("names");
  const { [id]: _gone, ...entries } = doc.entries;
  void _gone;
  writeLocal("names", { ...doc, entries, removed: { ...doc.removed, [id]: Date.now() } });
  changed();
}

let backingUp: Promise<void> | null = null;

/** Encrypt names that changed since the last backup; only with this family's current code. */
export function backUpNames(): Promise<void> {
  if (backingUp) return backingUp.then(() => backUpNames());
  backingUp = (async () => {
    const code = savedCode();
    if (!code || !cryptoAvailable()) return;
    const doc = readLocal("names");
    // A newer code was made on another device: this one can't write until it has that code
    if (doc.keyId && doc.keyId !== code.keyId) return;
    const key = await keyFor(code.code);
    const family = new Set(readLocal("family").members.map((m) => m.id));
    const entries = { ...doc.entries };
    let touched = false;
    for (const [id, { name, at }] of Object.entries(readNames())) {
      if (!family.has(id)) continue;
      if (entries[id] && entries[id].updatedAt >= at) continue;
      entries[id] = await encryptName(key, id, name, at);
      touched = true;
    }
    if (touched || !doc.keyId) writeLocal("names", { ...doc, keyId: code.keyId, keySetAt: doc.keySetAt || code.setAt, entries });
  })().finally(() => {
    backingUp = null;
  });
  return backingUp;
}

/** Read names from the backup that this device doesn't have (or has older copies of). */
export async function readBackup(): Promise<void> {
  const code = savedCode();
  if (!code || !cryptoAvailable()) return;
  const doc: NamesDoc = readLocal("names");
  if (!doc.keyId || doc.keyId !== code.keyId) return;
  const key = await keyFor(code.code);
  const map = readNames();
  let updated = false;
  for (const [id, entry] of Object.entries(doc.entries)) {
    if (map[id] && map[id].at >= entry.updatedAt) continue;
    const name = await decryptName(key, id, entry);
    if (name) {
      map[id] = { name, at: entry.updatedAt };
      updated = true;
    }
  }
  if (updated) {
    rawSet(NAMES_MAP_KEY, map);
    changed();
  }
  // Names only this device had: back them up
  void backUpNames();
}

/** This device has a code, but the family's backup uses a newer one (made on another device) */
export function codeIsOutdated(): boolean {
  const code = savedCode();
  const doc = readLocal("names");
  return Boolean(code && doc.keyId && doc.keyId !== code.keyId);
}

async function remember(code: string, setAt: number): Promise<SavedCode> {
  const saved = { code, keyId: await keyIdFor(code), setAt };
  rawSet(FAMILY_CODE_KEY, saved);
  return saved;
}

let ensuring = false;
/** Every family gets its own code the first time something is saved */
async function ensureFamilyCode() {
  const { household } = getSyncStatus();
  if (ensuring || !household || household.hasRecoveryCode || savedCode() || !cryptoAvailable()) return;
  ensuring = true;
  try {
    const code = generateFamilyCode();
    await registerFamilyCode(await lookupFor(code));
    await remember(code, Date.now());
    await backUpNames();
  } catch {
    // Tried again on the next change
  } finally {
    ensuring = false;
  }
}

/**
 * Use a family code on this device: joins that family (if not already in it), then the names
 * come back from the encrypted backup.
 */
export async function enterFamilyCode(input: string): Promise<void> {
  if (!cryptoAvailable()) throw new Error("This needs a secure connection (https).");
  const code = normalizeFamilyCode(input);
  if (!isFamilyCode(code)) throw new Error("A family code has 16 letters and numbers, like ABCD-EFGH-JKMN-PQRS.");
  const previous = savedCode();
  await remember(code, Date.now());
  try {
    await restoreHousehold(await lookupFor(code));
  } catch (e) {
    if (previous) rawSet(FAMILY_CODE_KEY, previous);
    else rawSet(FAMILY_CODE_KEY, null);
    throw e;
  }
  // Keep the backup's own date for the code
  const doc = readLocal("names");
  if (doc.keyId === (await keyIdFor(code))) await remember(code, doc.keySetAt);
  await readBackup();
}

/**
 * A new code (if the old one got out): names are encrypted again with it, and every other device is
 * signed out until the new code is entered there.
 */
export async function makeNewFamilyCode(): Promise<string> {
  if (!cryptoAvailable()) throw new Error("This needs a secure connection (https).");
  const code = generateFamilyCode();
  await registerFamilyCode(await lookupFor(code), { replace: true, signOutOthers: true });
  const saved = await remember(code, Date.now());
  const key = await keyFor(code);
  const family = new Set(readLocal("family").members.map((m) => m.id));
  const entries: NamesDoc["entries"] = {};
  for (const [id, { name, at }] of Object.entries(readNames())) {
    if (family.has(id)) entries[id] = await encryptName(key, id, name, at);
  }
  const doc = readLocal("names");
  writeLocal("names", { keyId: saved.keyId, keySetAt: saved.setAt, entries, removed: doc.removed });
  return formatFamilyCode(code);
}

let started = false;
/** Called once from the root layout, after household sync starts. */
export function startNames() {
  if (started || typeof window === "undefined") return;
  started = true;
  subscribeDoc("names", () => void readBackup());
  subscribeSyncStatus(() => void ensureFamilyCode());
  void readBackup();
}
