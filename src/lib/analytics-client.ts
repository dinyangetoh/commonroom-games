"use client";

import { uuid } from "@/engine/random";
import type { RoomCheckpoint } from "@/engine/types";

/**
 * Anonymous analytics from the browser: visits (time in the app), pages, and one-device
 * game-night checkpoints. No names and no fingerprinting: the device is a random id kept in
 * its own storage, plus coarse details (phone/tablet, OS, browser, screen size, installed).
 */

/** A visit ends after this long with no activity; the next activity starts a new one. */
export const VISIT_IDLE_MS = 2 * 60 * 1000;
/** While in use, a "still here" ping this often (so time in the app can be measured) */
const PING_MS = 60 * 1000;
const DEVICE_KEY = "crg_device_id";
const LEGACY_DEVICE_KEY = "crg_client_id";
const VISIT_KEY = "crg_visit_v1";
/** "Don't count my visits" on this device */
const OPT_OUT_KEY = "crg_analytics_off_v1";
export const APP_VERSION = "2026.12";

type Visit = { id: string; lastActiveAt: number };

const queue: unknown[] = [];
let flushTimer: ReturnType<typeof setTimeout> | null = null;
let memoryVisit: Visit | null = null;
let memoryDeviceId: string | null = null;
let lastInteraction = 0;
let lastPing = 0;
let playingSession: string | null = null;
let started = false;

function read<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

function write(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // private mode: kept in memory for this page
  }
}

/**
 * Whether this device's visits are counted. Off when the family switched it off on the privacy
 * page, or the browser sends Global Privacy Control. Game-night checkpoints (no device id)
 * are still recorded, so we can see where games are too hard.
 */
export function visitsCounted(): boolean {
  if (typeof window === "undefined") return false;
  if ((navigator as Navigator & { globalPrivacyControl?: boolean }).globalPrivacyControl === true) return false;
  return read<boolean>(OPT_OUT_KEY) !== true;
}

export function browserSaysDontTrack(): boolean {
  return typeof navigator !== "undefined" && (navigator as Navigator & { globalPrivacyControl?: boolean }).globalPrivacyControl === true;
}

/** Switch visit counting on or off for this device (off also forgets its id). */
export function setVisitsCounted(on: boolean) {
  if (on) {
    try {
      localStorage.removeItem(OPT_OUT_KEY);
    } catch {
      // fine
    }
    return;
  }
  write(OPT_OUT_KEY, true);
  resetAnalyticsIdentity();
}

/** Forget this device's id and visit (a new random id next time, unlinked to the old one). */
export function resetAnalyticsIdentity() {
  memoryDeviceId = null;
  memoryVisit = null;
  queue.length = 0;
  for (const key of [DEVICE_KEY, LEGACY_DEVICE_KEY, VISIT_KEY]) {
    try {
      localStorage.removeItem(key);
    } catch {
      // fine
    }
  }
}

/** This device's random id (a UUID kept in its own storage); undefined when visits aren't counted. */
export function getClientId(): string | undefined {
  if (!visitsCounted()) return undefined;
  if (memoryDeviceId) return memoryDeviceId;
  const saved = read<string>(DEVICE_KEY);
  const legacy = (() => {
    try {
      return localStorage.getItem(LEGACY_DEVICE_KEY);
    } catch {
      return null;
    }
  })();
  memoryDeviceId = saved ?? legacy?.replace(/^c_/, "") ?? uuid();
  if (!saved) write(DEVICE_KEY, memoryDeviceId);
  return memoryDeviceId;
}

export function newSessionId(): string {
  return uuid();
}

/** Coarse device details for the first event of a visit (never the full user agent). */
export function deviceInfo(): Record<string, string | number | boolean> {
  const ua = navigator.userAgent;
  const w = window.screen.width;
  const h = window.screen.height;
  const short = Math.min(w, h);
  const touch = navigator.maxTouchPoints > 0;
  const tv = /SMART-TV|SmartTV|Tizen|Web0S|webOS|CrKey|AFT[A-Z]|BRAVIA|GoogleTV|Android TV/i.test(ua);
  const iPad = /iPad/.test(ua) || (/Macintosh/.test(ua) && touch);
  const os = tv
    ? "TV"
    : /iPhone|iPod/.test(ua) || iPad
      ? "iOS"
      : /Android/.test(ua)
        ? "Android"
        : /CrOS/.test(ua)
          ? "ChromeOS"
          : /Windows/.test(ua)
            ? "Windows"
            : /Mac OS X|Macintosh/.test(ua)
              ? "macOS"
              : /Linux/.test(ua)
                ? "Linux"
                : "Other";
  const browser = /SamsungBrowser/.test(ua)
    ? "Samsung Internet"
    : /Edg\//.test(ua)
      ? "Edge"
      : /Firefox|FxiOS/.test(ua)
        ? "Firefox"
        : /CriOS|Chrome\//.test(ua)
          ? "Chrome"
          : /Safari/.test(ua)
            ? "Safari"
            : "Other";
  const deviceType = tv ? "tv" : iPad || (touch && short >= 600) ? "tablet" : touch && short < 600 ? "phone" : "desktop";
  const standalone =
    window.matchMedia?.("(display-mode: standalone)").matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true;
  return {
    deviceType,
    os,
    browser,
    standalone,
    // Coarse on purpose: exact sizes help fingerprint a device
    screen: short < 600 ? "small" : short < 1000 ? "medium" : "large",
    language: navigator.language,
    timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone ?? "",
    touch,
    appVersion: APP_VERSION,
    source: new URLSearchParams(window.location.search).get("source") ?? (document.referrer ? new URL(document.referrer).hostname : "direct"),
  };
}

function enqueue(event: Record<string, unknown>) {
  queue.push({ id: uuid(), at: new Date().toISOString(), data: {}, ...event });
  if (!flushTimer) flushTimer = setTimeout(() => flushCheckpoints(), 3000);
}

/** The current visit, starting a new one after a couple of minutes of inactivity. */
export function currentVisitId(now = Date.now()): string | undefined {
  if (!visitsCounted()) return undefined;
  const saved = memoryVisit ?? read<Visit>(VISIT_KEY);
  if (saved && now - saved.lastActiveAt < VISIT_IDLE_MS) {
    memoryVisit = { ...saved, lastActiveAt: now };
    write(VISIT_KEY, memoryVisit);
    return saved.id;
  }
  memoryVisit = { id: uuid(), lastActiveAt: now };
  write(VISIT_KEY, memoryVisit);
  lastPing = now;
  enqueue({ kind: "visit_started", visitId: memoryVisit.id, clientId: getClientId(), data: deviceInfo() });
  return memoryVisit.id;
}

/** Send what's queued; `beacon` survives the page closing. */
export function flushCheckpoints(beacon = false) {
  if (flushTimer) clearTimeout(flushTimer);
  flushTimer = null;
  if (queue.length === 0) return;
  const body = JSON.stringify({ events: queue.splice(0, 50) });
  if (beacon && navigator.sendBeacon) {
    navigator.sendBeacon("/api/events", new Blob([body], { type: "application/json" }));
  } else {
    fetch("/api/events", { method: "POST", headers: { "Content-Type": "application/json" }, body, keepalive: true }).catch(() => {});
  }
  if (queue.length) flushCheckpoints(beacon);
}

type ClientCheckpoint = Omit<RoomCheckpoint, "kind" | "setup" | "data"> & {
  kind: RoomCheckpoint["kind"] | "setup_started";
  setup?: RoomCheckpoint["setup"];
  data?: RoomCheckpoint["data"];
};

/** A game-night checkpoint from this device (one-device play, the setup screen). */
export function trackCheckpoint(c: ClientCheckpoint) {
  // Not counted: the checkpoint goes without any device or visit id
  const counted = visitsCounted();
  enqueue({ ...c, clientId: counted ? (c.clientId ?? getClientId()) : undefined, visitId: counted ? currentVisitId() : undefined, data: c.data ?? {} });
}

export function trackPage(path: string) {
  const visitId = currentVisitId();
  if (!visitId) return;
  enqueue({ kind: "page_view", visitId, clientId: getClientId(), sessionId: playingSession ?? undefined, data: { path } });
}

/**
 * While this screen is part of a game night (a phone, the TV, one device), visits stay open
 * even without taps: the TV is never touched but is still being played.
 */
export function setPlaying(sessionId: string | null) {
  playingSession = sessionId;
}

/** Start visit tracking once per page load (called from the root layout). */
export function startVisitTracking() {
  if (started || typeof window === "undefined" || !visitsCounted()) return;
  started = true;
  getClientId();
  currentVisitId();

  const activity = () => {
    lastInteraction = Date.now();
    currentVisitId();
  };
  for (const ev of ["pointerdown", "keydown"]) window.addEventListener(ev, activity, { passive: true });
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") activity();
    else flushCheckpoints(true);
  });
  window.addEventListener("pagehide", () => flushCheckpoints(true));
  window.addEventListener("appinstalled", () => {
    if (visitsCounted()) enqueue({ kind: "app_installed", visitId: currentVisitId(), clientId: getClientId(), data: deviceInfo() });
  });

  setInterval(() => {
    const now = Date.now();
    if (document.visibilityState !== "visible" || !visitsCounted()) return;
    const active = playingSession !== null || now - lastInteraction < VISIT_IDLE_MS;
    if (!active) return;
    const visitId = currentVisitId(now);
    if (now - lastPing >= PING_MS) {
      lastPing = now;
      enqueue({
        kind: "visit_ping",
        visitId,
        clientId: getClientId(),
        sessionId: playingSession ?? undefined,
        data: { path: window.location.pathname, playing: playingSession !== null },
      });
    }
  }, 15_000);
}
