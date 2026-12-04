/*
 * Common Room Games service worker.
 * - App files (/_next/static, icons, brand art, pictures): cache first (their names change when they change).
 * - Word lists: served from the cache, refreshed in the background.
 * - Pages: network first, falling back to the last copy, then to /offline.html.
 * - Never touched: /api, /socket.io (live rooms), /admin.
 * One-device game nights and solo play keep working offline once the pages have been opened.
 */
const VERSION = "crg-2026-12-02";
const STATIC = `${VERSION}-static`;
const PAGES = `${VERSION}-pages`;
const DATA = `${VERSION}-data`;
const MAX_PAGES = 30;

const PRECACHE = [
  "/offline.html",
  "/manifest.json",
  "/icons/icon-192.png",
  "/icons/icon-512.png",
  "/brand/logo-horizontal-light.webp",
  "/brand/logo-horizontal-dark.webp",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(STATIC)
      .then((cache) => cache.addAll(PRECACHE))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => !k.startsWith(VERSION)).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

const isStaticAsset = (path) =>
  path.startsWith("/_next/static/") ||
  path.startsWith("/icons/") ||
  path.startsWith("/brand/") ||
  path.startsWith("/content/") ||
  /\.(?:png|jpg|jpeg|webp|svg|ico|woff2?)$/.test(path);

async function trim(cacheName, max) {
  const cache = await caches.open(cacheName);
  const keys = await cache.keys();
  for (const key of keys.slice(0, Math.max(0, keys.length - max))) await cache.delete(key);
}

async function cacheFirst(request) {
  const cached = await caches.match(request);
  if (cached) return cached;
  const response = await fetch(request);
  if (response.ok) {
    const cache = await caches.open(STATIC);
    cache.put(request, response.clone());
  }
  return response;
}

async function staleWhileRevalidate(request, event) {
  const cache = await caches.open(DATA);
  const cached = await cache.match(request);
  const refresh = fetch(request)
    .then((response) => {
      if (response.ok) cache.put(request, response.clone());
      return response;
    })
    .catch(() => cached);
  if (cached) {
    event.waitUntil(refresh);
    return cached;
  }
  return refresh;
}

async function networkFirstPage(request, event) {
  try {
    const response = await fetch(request);
    if (response.ok && response.type === "basic") {
      const cache = await caches.open(PAGES);
      // Room pages are one-off; keep the app's own pages
      const path = new URL(request.url).pathname;
      if (!/^\/(play|tv|host|j|r)\/(?!local$|online$)[A-Za-z]{3,8}$/.test(path)) {
        cache.put(request, response.clone());
        event.waitUntil(trim(PAGES, MAX_PAGES));
      }
    }
    return response;
  } catch {
    const cached = await caches.match(request, { ignoreSearch: true });
    if (cached) return cached;
    return (await caches.match("/offline.html")) || new Response("Offline", { status: 503 });
  }
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  const path = url.pathname;
  if (path.startsWith("/api/") || path.startsWith("/socket.io") || path.startsWith("/admin") || path === "/sw.js") return;

  if (request.mode === "navigate") {
    event.respondWith(networkFirstPage(request, event));
  } else if (path.startsWith("/word-data/")) {
    event.respondWith(staleWhileRevalidate(request, event));
  } else if (isStaticAsset(path)) {
    event.respondWith(cacheFirst(request));
  }
});
