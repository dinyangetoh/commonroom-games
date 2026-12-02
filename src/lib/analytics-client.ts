"use client";

import type { RoomCheckpoint } from "@/engine/types";

/**
 * Anonymous checkpoints from the browser (one-device nights and the setup screen).
 * The device keeps a random id so returning households can be counted; nothing else about
 * the people playing is sent (no names).
 */
const CLIENT_ID_KEY = "crg_client_id";
const queue: unknown[] = [];
let timer: ReturnType<typeof setTimeout> | null = null;

const uuid = () => globalThis.crypto.randomUUID();

export function getClientId(): string {
  try {
    let id = localStorage.getItem(CLIENT_ID_KEY);
    if (!id) {
      id = `c_${uuid().replace(/-/g, "")}`;
      localStorage.setItem(CLIENT_ID_KEY, id);
    }
    return id;
  } catch {
    return `c_${uuid().replace(/-/g, "")}`;
  }
}

export function newSessionId(): string {
  return `s_${uuid().replace(/-/g, "").slice(0, 16)}`;
}

/** Send what's queued; `beacon` survives the page closing. */
export function flushCheckpoints(beacon = false) {
  if (timer) clearTimeout(timer);
  timer = null;
  if (queue.length === 0) return;
  const body = JSON.stringify({ events: queue.splice(0, 50) });
  if (beacon && navigator.sendBeacon) {
    navigator.sendBeacon("/api/events", new Blob([body], { type: "application/json" }));
  } else {
    fetch("/api/events", { method: "POST", headers: { "Content-Type": "application/json" }, body, keepalive: true }).catch(() => {});
  }
  if (queue.length) flushCheckpoints(beacon);
}

type ClientCheckpoint = Omit<RoomCheckpoint, "kind" | "setup"> & {
  kind: RoomCheckpoint["kind"] | "setup_started";
  setup?: RoomCheckpoint["setup"];
};

export function trackCheckpoint(c: ClientCheckpoint) {
  queue.push({ id: uuid(), at: new Date().toISOString(), ...c, data: c.data ?? {} });
  if (!timer) timer = setTimeout(() => flushCheckpoints(), 3000);
}
