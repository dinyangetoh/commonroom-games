"use client";

import { resetAnalyticsIdentity } from "@/lib/analytics-client";
import {
  DOC_KEYS,
  HOUSEHOLD_DOCS,
  isEmptyDoc,
  mergeDoc,
  stripPrivate,
  type DocKey,
  type DocValue,
  type FamilyDoc,
} from "./docs";

/**
 * The household's documents live in the database; this device keeps a copy so the app works
 * offline and opens instantly. Every change is saved to the server (merged with other devices),
 * and changes made offline are sent when the connection comes back.
 */

const LOCAL_KEYS: Record<DocKey, string> = {
  family: "crg_family_v2",
  solo: "wordshift_solo_progress_v1",
  last_night: "crg_last_night_v1",
  names: "crg_names_backup_v1",
};
/** Names on this device only: { memberId: { name, at } }. Never sent anywhere unencrypted. */
export const NAMES_MAP_KEY = "crg_family_names_v1";
/** The family code on this device (needed to read and write the encrypted names) */
export const FAMILY_CODE_KEY = "crg_family_code_v1";
/** This device has been part of a household (so a sudden "no household" means signed out) */
const KNOWN_KEY = "crg_household_known_v1";
/** Older copies, read once */
const LEGACY_FAMILY_KEYS = ["crg_family_members_v1", "wordshift_saved_players_v1"];
const DIRTY_KEY = "crg_sync_pending_v1";
const SAVE_DELAY_MS = 800;

export type SyncState = "starting" | "saving" | "saved" | "local" | "offline" | "error" | "signedOut";
export interface SyncStatus {
  state: SyncState;
  /** null until the server has answered */
  household: { id: string; createdAt: string; hasRecoveryCode: boolean } | null;
  lastSavedAt: number | null;
}

let status: SyncStatus = { state: "starting", household: null, lastSavedAt: null };
const docListeners = new Map<DocKey, Set<() => void>>();
const statusListeners = new Set<() => void>();
let saveTimer: ReturnType<typeof setTimeout> | null = null;
let flushing: Promise<void> | null = null;
let started = false;

function setStatus(next: Partial<SyncStatus>) {
  status = { ...status, ...next };
  statusListeners.forEach((l) => l());
}

export const getSyncStatus = () => status;
export function subscribeSyncStatus(listener: () => void) {
  statusListeners.add(listener);
  return () => void statusListeners.delete(listener);
}
export function subscribeDoc(key: DocKey, listener: () => void) {
  const set = docListeners.get(key) ?? new Set();
  set.add(listener);
  docListeners.set(key, set);
  return () => void set.delete(listener);
}
const notify = (key: DocKey) => docListeners.get(key)?.forEach((l) => l());
/** Tell screens showing a document that it changed (e.g. names decrypted) */
export const notifyDoc = notify;

export function rawGet(key: string): unknown {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}
export function rawSet(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Private mode or a full disk: the server still has it
  }
}

/** Names saved before they moved off the server: keep them on the device only */
function keepNamesLocally(list: unknown) {
  if (!Array.isArray(list)) return;
  const map = (rawGet(NAMES_MAP_KEY) as Record<string, { name: string; at: number }> | null) ?? {};
  let changed = false;
  for (const m of list as Array<{ id?: unknown; name?: unknown; updatedAt?: unknown }>) {
    if (typeof m?.id === "string" && typeof m.name === "string" && m.name && !map[m.id]) {
      map[m.id] = { name: m.name.slice(0, 24), at: typeof m.updatedAt === "number" ? m.updatedAt : 0 };
      changed = true;
    }
  }
  if (changed) rawSet(NAMES_MAP_KEY, map);
}

/** This device's copy of a document (empty if none). */
export function readLocal<K extends DocKey>(key: K): DocValue<K> {
  const { schema, empty } = HOUSEHOLD_DOCS[key];
  if (typeof window === "undefined") return structuredClone(empty) as DocValue<K>;
  const raw = rawGet(LOCAL_KEYS[key]);
  if (key === "family") keepNamesLocally((raw as { members?: unknown } | null)?.members);
  const parsed = schema.safeParse(raw ?? undefined);
  if (parsed.success && raw !== null) return parsed.data as DocValue<K>;
  if (key === "family") {
    // The family used to be a plain list, with names
    for (const legacy of LEGACY_FAMILY_KEYS) {
      const list = rawGet(legacy);
      if (Array.isArray(list) && list.length > 0) {
        keepNamesLocally(list);
        const migrated = HOUSEHOLD_DOCS.family.schema.safeParse({ members: list.map((m) => ({ ...m, ageGroup: m.ageGroup ?? "adult", updatedAt: 0 })), removed: {} });
        if (migrated.success) return migrated.data as DocValue<K>;
      }
    }
  }
  return structuredClone(empty) as DocValue<K>;
}

function pending(): DocKey[] {
  const list = rawGet(DIRTY_KEY);
  return Array.isArray(list) ? list.filter((k): k is DocKey => DOC_KEYS.includes(k)) : [];
}
function markPending(key: DocKey, on: boolean) {
  const set = new Set(pending());
  if (on) set.add(key);
  else set.delete(key);
  rawSet(DIRTY_KEY, [...set]);
}

/** Change a document: saved on this device now and on the server shortly after. */
export function writeLocal<K extends DocKey>(key: K, value: DocValue<K>) {
  rawSet(LOCAL_KEYS[key], value);
  markPending(key, true);
  notify(key);
  scheduleSave();
}

function scheduleSave(delay = SAVE_DELAY_MS) {
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = setTimeout(() => void flushPending(), delay);
}

async function push(key: DocKey, keepalive = false): Promise<boolean> {
  const sent = readLocal(key);
  const res = await fetch(`/api/household/docs/${key}`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ value: sent }),
    credentials: "same-origin",
    keepalive,
  });
  if (!res.ok) throw new Error(String(res.status));
  const body = (await res.json()) as { saved: boolean; doc?: { value: unknown } };
  if (body.saved && body.doc) {
    const merged = HOUSEHOLD_DOCS[key].schema.safeParse(body.doc.value);
    // Keep anything changed on this device while the request was out
    const now = readLocal(key);
    if (merged.success) {
      // Merge rather than replace: keeps private fields the server never stores (family words)
      const next = mergeDoc(key, merged.data as DocValue<typeof key>, now);
      if (JSON.stringify(next) !== JSON.stringify(now)) {
        rawSet(LOCAL_KEYS[key], next);
        notify(key);
      }
    }
    if (!status.household) void refreshHousehold();
  }
  return JSON.stringify(readLocal(key)) === JSON.stringify(sent);
}

/** Send every change not yet on the server. */
export function flushPending(keepalive = false): Promise<void> {
  if (flushing) return flushing;
  const keys = pending();
  if (keys.length === 0 || status.state === "signedOut") return Promise.resolve();
  if (typeof navigator !== "undefined" && navigator.onLine === false) {
    setStatus({ state: "offline" });
    return Promise.resolve();
  }
  setStatus({ state: "saving" });
  flushing = (async () => {
    try {
      for (const key of keys) {
        const settled = await push(key, keepalive);
        if (settled) markPending(key, false);
      }
      setStatus({ state: status.household || pending().length === 0 ? "saved" : "local", lastSavedAt: Date.now() });
    } catch {
      setStatus({ state: typeof navigator !== "undefined" && navigator.onLine === false ? "offline" : "error" });
      // Try again in a while
      scheduleSave(30_000);
    } finally {
      flushing = null;
    }
    if (pending().length > 0 && status.state === "saved") scheduleSave();
  })();
  return flushing;
}

async function refreshHousehold() {
  try {
    const res = await fetch("/api/household", { credentials: "same-origin", cache: "no-store" });
    if (!res.ok) return;
    const body = (await res.json()) as { household: SyncStatus["household"] };
    if (body.household) rawSet(KNOWN_KEY, true);
    setStatus({ household: body.household });
  } catch {
    // fine
  }
}

/** Bring server copies in, merged with this device's. */
function absorb(docs: Record<string, { value: unknown }>) {
  for (const key of DOC_KEYS) {
    const local = readLocal(key);
    const server = docs[key] ? HOUSEHOLD_DOCS[key].schema.safeParse(docs[key].value) : null;
    if (server?.success) {
      const merged = mergeDoc(key, local, server.data as DocValue<typeof key>);
      if (JSON.stringify(merged) !== JSON.stringify(local)) {
        rawSet(LOCAL_KEYS[key], merged);
        notify(key);
      }
      if (JSON.stringify(stripPrivate(key, merged)) !== JSON.stringify(server.data)) markPending(key, true);
    } else if (!isEmptyDoc(key, local)) {
      // Saved on this device before the database existed: upload it
      markPending(key, true);
    }
  }
}

/** Pull everything this household saved, then send what this device has that the server doesn't. */
export async function syncNow() {
  try {
    const res = await fetch("/api/household", { credentials: "same-origin", cache: "no-store" });
    if (!res.ok) throw new Error(String(res.status));
    const body = (await res.json()) as { household: SyncStatus["household"]; docs: Record<string, { value: unknown }> };
    if (!body.household && rawGet(KNOWN_KEY)) {
      // This device was signed out (a new family code was made elsewhere, or the data was deleted):
      // don't start a second household; the family page asks for the code
      setStatus({ household: null, state: "signedOut" });
      return;
    }
    if (body.household) rawSet(KNOWN_KEY, true);
    setStatus({ household: body.household });
    absorb(body.docs);
    if (pending().length > 0) await flushPending();
    else setStatus({ state: body.household ? "saved" : "local" });
  } catch {
    setStatus({ state: typeof navigator !== "undefined" && navigator.onLine === false ? "offline" : "error" });
  }
}

/** Forget the old household on this device and start saving afresh (after "signed out"). */
export function startFresh() {
  try {
    localStorage.removeItem(KNOWN_KEY);
    localStorage.removeItem(FAMILY_CODE_KEY);
    localStorage.removeItem(LOCAL_KEYS.names);
  } catch {
    // fine
  }
  for (const key of DOC_KEYS) if (!isEmptyDoc(key, readLocal(key))) markPending(key, true);
  setStatus({ state: "starting" });
  void flushPending();
}

/** Called once from the root layout. */
export function startHouseholdSync() {
  if (started || typeof window === "undefined") return;
  started = true;
  void syncNow();
  window.addEventListener("online", () => void syncNow());
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") void flushPending(true);
    else void syncNow();
  });
  // Another tab changed something
  window.addEventListener("storage", (e) => {
    const key = DOC_KEYS.find((k) => LOCAL_KEYS[k] === e.key);
    if (key) notify(key);
  });
}

/** Register this device's family code with the server (only a hash derived from it is sent). */
export async function registerFamilyCode(lookup: string, opts: { replace?: boolean; signOutOthers?: boolean } = {}): Promise<void> {
  await flushPending();
  const res = await fetch("/api/household/family-code", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ lookup, ...opts }),
    credentials: "same-origin",
  });
  const body = (await res.json()) as { ok: boolean; error?: string };
  if (!body.ok) throw new Error(body.error ?? "Couldn't save the code.");
  await refreshHousehold();
}

/** Join this device to the household that code belongs to; this device's things are added to it. */
export async function restoreHousehold(lookup: string): Promise<void> {
  const res = await fetch("/api/household/restore", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ lookup }),
    credentials: "same-origin",
  });
  const body = (await res.json()) as { ok: boolean; error?: string; docs?: Record<string, { value: unknown }> };
  if (!body.ok) throw new Error(body.error ?? "That code didn't work.");
  rawSet(KNOWN_KEY, true);
  setStatus({ state: "saving" });
  absorb(body.docs ?? {});
  await refreshHousehold();
  await flushPending();
  setStatus({ state: "saved", lastSavedAt: Date.now() });
}

/** Delete the household from the server and forget it (names and code included) on this device. */
export async function deleteHousehold(): Promise<void> {
  const res = await fetch("/api/household", { method: "DELETE", credentials: "same-origin" });
  if (!res.ok) throw new Error("Couldn't delete right now.");
  for (const key of [...Object.values(LOCAL_KEYS), ...LEGACY_FAMILY_KEYS, DIRTY_KEY, NAMES_MAP_KEY, FAMILY_CODE_KEY, KNOWN_KEY]) {
    try {
      localStorage.removeItem(key);
    } catch {
      // fine
    }
  }
  // A fresh anonymous id too, so nothing on this device links to the old numbers
  resetAnalyticsIdentity();
  DOC_KEYS.forEach(notify);
  setStatus({ state: "local", household: null, lastSavedAt: null });
}

export type { FamilyDoc };
