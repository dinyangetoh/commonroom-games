import type { IncomingMessage, ServerResponse } from "node:http";
import { createHash, randomBytes } from "node:crypto";
import path from "node:path";
import { readBody } from "@/analytics/server";
import { RateLimiter } from "@/lib/safety";
import { getPool } from "@/server/db";
import { HOUSEHOLD_DOCS, LOOKUP_PATTERN, MAX_DOC_BYTES, isDocKey, isEmptyDoc, mergeDoc, stripPrivate, type DocKey } from "./docs";
import { FileHouseholdStore, PostgresHouseholdStore, type HouseholdStore } from "./store";

/** The cookie that signs this browser in to its household (httpOnly: page scripts can't read it) */
export const HOUSEHOLD_COOKIE = "crg_hh";
/** 400 days, the longest browsers allow; renewed on every visit */
const COOKIE_MAX_AGE = 400 * 24 * 60 * 60;

/**
 * - DATABASE_URL set → Postgres
 * - otherwise → a JSON file in HOUSEHOLD_FILE (default data/households.json), for development
 */
export async function createHouseholdStore(env = process.env): Promise<HouseholdStore> {
  const pool = getPool(env);
  let store: HouseholdStore = pool ? new PostgresHouseholdStore(pool) : new FileHouseholdStore(env.HOUSEHOLD_FILE ?? path.join(process.cwd(), "data", "households.json"));
  try {
    await store.init();
  } catch (err) {
    // In production with a configured database, fail fast so the host restarts the container
    // instead of silently falling back to an ephemeral disk file that disappears on redeploy.
    if (pool && env.NODE_ENV === "production") {
      throw new Error(`[households] couldn't initialize Postgres storage: ${err instanceof Error ? err.message : String(err)}`);
    }
    console.error(`[households] couldn't set up ${store.name} storage; falling back to a file`, err instanceof Error ? err.message : err);
    store = new FileHouseholdStore(path.join(process.cwd(), "data", "households.json"));
    await store.init();
  }
  if (store.name === "file" && env.NODE_ENV === "production") {
    console.warn("[households] No DATABASE_URL: families are saved to a file and will be lost on redeploy.");
  }
  console.log(`> Households: ${store.name}`);
  return store;
}

const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");

function readCookie(req: IncomingMessage, name: string): string | null {
  for (const part of (req.headers.cookie ?? "").split(";")) {
    const [k, ...v] = part.trim().split("=");
    if (k === name) return decodeURIComponent(v.join("="));
  }
  return null;
}

/** The host of an Origin header; null for "null" (sandboxed pages, some redirects) or anything unparseable */
function originHost(origin: string): string | null {
  try {
    return new URL(origin).host;
  } catch {
    return null;
  }
}

const writeLimiter = new RateLimiter(240, 60_000);
const restoreLimiter = new RateLimiter(10, 10 * 60_000);

/** Handles /api/household*; returns false for any other request. */
export async function handleHouseholdRoute(req: IncomingMessage, res: ServerResponse, store: HouseholdStore, env = process.env): Promise<boolean> {
  const url = new URL(req.url ?? "/", "http://local");
  if (url.pathname !== "/api/household" && !url.pathname.startsWith("/api/household/")) return false;

  // Secure only when the request really came over HTTPS (behind the host's proxy, or direct TLS);
  // browsers drop Secure cookies on plain-HTTP addresses like a laptop on the home Wi-Fi
  const secure =
    String(req.headers["x-forwarded-proto"] ?? "").split(",")[0].trim() === "https" ||
    Boolean((req.socket as { encrypted?: boolean }).encrypted);
  const cookies: string[] = [];
  const setDeviceCookie = (token: string) =>
    cookies.push(`${HOUSEHOLD_COOKIE}=${token}; Path=/api/household; Max-Age=${COOKIE_MAX_AGE}; HttpOnly; SameSite=Lax${secure ? "; Secure" : ""}`);
  const clearDeviceCookie = () => cookies.push(`${HOUSEHOLD_COOKIE}=; Path=/api/household; Max-Age=0; HttpOnly; SameSite=Lax${secure ? "; Secure" : ""}`);
  const send = (status: number, body?: unknown) => {
    const headers: Record<string, string | string[]> = { "Content-Type": "application/json", "Cache-Control": "no-store" };
    if (cookies.length) headers["Set-Cookie"] = cookies;
    res.writeHead(status, headers);
    res.end(body === undefined ? "" : JSON.stringify(body));
    return true;
  };

  const ip = (req.headers["x-forwarded-for"] as string | undefined)?.split(",")[0]?.trim() || req.socket.remoteAddress || "?";
  const method = req.method ?? "GET";

  // Writes only from our own pages: a JSON body (forms can't send one) and, when the browser says, our origin
  if (method !== "GET") {
    if (!writeLimiter.allow(ip)) return send(429, { ok: false, error: "Slow down a little." });
    const origin = req.headers.origin;
    const host = (req.headers["x-forwarded-host"] as string | undefined) ?? req.headers.host;
    if (origin && host && originHost(origin) !== host) return send(403, { ok: false, error: "Not allowed." });
    if (method !== "DELETE" && !String(req.headers["content-type"] ?? "").startsWith("application/json")) {
      return send(415, { ok: false, error: "JSON only." });
    }
  }

  const token = readCookie(req, HOUSEHOLD_COOKIE);
  const household = token && /^[A-Za-z0-9_-]{20,100}$/.test(token) ? await store.findByDevice(sha256(token)) : null;
  if (token && !household) clearDeviceCookie();
  // Keep the sign-in fresh for another 400 days
  if (household && token) setDeviceCookie(token);

  /** Makes a household for this device on its first save */
  const ensureHousehold = async () => {
    if (household) return household.id;
    const fresh = randomBytes(32).toString("base64url");
    const id = await store.create(sha256(fresh));
    setDeviceCookie(fresh);
    return id;
  };

  const body = async () => JSON.parse(await readBody(req, MAX_DOC_BYTES + 1024)) as Record<string, unknown>;

  try {
    // Everything this household has saved
    if (url.pathname === "/api/household" && method === "GET") {
      if (!household) return send(200, { ok: true, household: null, docs: {} });
      return send(200, { ok: true, household, docs: await store.getDocs(household.id) });
    }

    // Save one document; the server merges it with what other devices saved
    const docMatch = url.pathname.match(/^\/api\/household\/docs\/([a-z_]+)$/);
    if (docMatch && method === "PUT") {
      const key = docMatch[1];
      if (!isDocKey(key)) return send(404, { ok: false, error: "Unknown document." });
      const parsed = HOUSEHOLD_DOCS[key].schema.safeParse((await body()).value);
      if (!parsed.success) return send(400, { ok: false, error: "That doesn't look right." });
      // Whatever a device sends, private fields (names, family words) are never stored
      const incoming = stripPrivate(key, parsed.data as never);
      if (!household && isEmptyDoc(key, incoming)) return send(200, { ok: true, saved: false });
      const id = await ensureHousehold();
      const doc = await store.putDoc(id, key, (current) => {
        const stored = current === null ? null : HOUSEHOLD_DOCS[key].schema.safeParse(current);
        return stored?.success ? mergeDoc(key as DocKey, stored.data as never, incoming) : incoming;
      });
      return send(200, { ok: true, saved: true, doc });
    }

    // Register this family's code (the device sends only a hash of it). Replaces any earlier code;
    // `signOutOthers` also signs out every other device (for a code that got out)
    if (url.pathname === "/api/household/family-code" && method === "POST") {
      const b = await body();
      const lookup = String(b.lookup ?? "");
      if (!LOOKUP_PATTERN.test(lookup)) return send(400, { ok: false, error: "That doesn't look right." });
      if (!household && b.signOutOthers) return send(409, { ok: false, error: "Nothing saved yet." });
      const id = await ensureHousehold();
      if (household?.hasRecoveryCode && !b.replace) return send(409, { ok: false, error: "This family already has a code." });
      await store.setRecovery(id, sha256(lookup));
      if (b.signOutOthers && token) await store.removeOtherDevices(id, sha256(token));
      return send(200, { ok: true });
    }

    // Bring a household to this device with its family code (sent as the same hash)
    if (url.pathname === "/api/household/restore" && method === "POST") {
      if (!restoreLimiter.allow(ip)) return send(429, { ok: false, error: "Too many tries. Wait ten minutes and try again." });
      const lookup = String((await body()).lookup ?? "");
      const id = LOOKUP_PATTERN.test(lookup) ? await store.findByRecovery(sha256(lookup)) : null;
      if (!id) return send(404, { ok: false, error: "That code didn't match. Check it and try again." });
      // Already in this household: keep the sign-in
      if (household?.id !== id) {
        const fresh = randomBytes(32).toString("base64url");
        await store.addDevice(id, sha256(fresh));
        setDeviceCookie(fresh);
      }
      return send(200, { ok: true, docs: await store.getDocs(id) });
    }

    // Delete everything this household saved, from every device
    if (url.pathname === "/api/household" && method === "DELETE") {
      if (household) await store.delete(household.id);
      clearDeviceCookie();
      return send(200, { ok: true });
    }

    return send(404, { ok: false, error: "Not found." });
  } catch (err) {
    console.error("[households]", err instanceof Error ? err.message : err);
    return send(err instanceof SyntaxError ? 400 : 500, { ok: false, error: "Couldn't save right now." });
  }
}
