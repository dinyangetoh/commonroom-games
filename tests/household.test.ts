import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import type { AddressInfo } from "node:net";
import { newDb } from "pg-mem";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { PgPoolLike } from "@/analytics/sinks";
import { createHash } from "node:crypto";
import { EMPTY_SOLO, mergeFamily, mergeNames, mergeSolo, type FamilyDoc, type FamilyMember, type NamesDoc } from "@/household/docs";
import { HOUSEHOLD_COOKIE, handleHouseholdRoute } from "@/household/server";
import { FileHouseholdStore, PostgresHouseholdStore } from "@/household/store";

/** The server never gets names: people are ids with a picture and an age group */
const person = (id: string, avatar: string, updatedAt: number): FamilyMember => ({ id, avatar, ageGroup: "junior", updatedAt });
const lookup = (code: string) => createHash("sha256").update(`crg-family-lookup-v1:${code}`).digest("base64url");

describe("Merging what two devices saved", () => {
  it("keeps people added on either device, and the newest edit of each", () => {
    const phone: FamilyDoc = { members: [person("m1", "🦊", 10), person("m2", "🐼", 10)], removed: {} };
    const tablet: FamilyDoc = { members: [person("m1", "🦁", 20), person("m3", "🐢", 15)], removed: {} };
    const merged = mergeFamily(phone, tablet);
    expect(merged.members.map((m) => m.avatar)).toEqual(["🦁", "🐼", "🐢"]);
    expect(mergeFamily(tablet, phone).members.map((m) => m.avatar).sort()).toEqual(["🐢", "🐼", "🦁"].sort());
  });

  it("doesn't let an old copy bring back someone who was removed", () => {
    const old: FamilyDoc = { members: [person("m1", "🦊", 10), person("m2", "🐼", 10)], removed: {} };
    const afterRemoval: FamilyDoc = { members: [person("m1", "🦊", 10)], removed: { m2: 30 } };
    expect(mergeFamily(old, afterRemoval).members.map((m) => m.id)).toEqual(["m1"]);
    // Added again later: back
    const readded: FamilyDoc = { members: [person("m1", "🦊", 10), person("m2", "🐼", 40)], removed: {} };
    expect(mergeFamily(afterRemoval, readded).members.map((m) => m.id)).toEqual(["m1", "m2"]);
  });

  it("keeps encrypted names per person, and drops names locked with an old family code", () => {
    const entry = (ct: string, updatedAt: number) => ({ iv: "aaaaaaaaaaaaaaaa", ct, updatedAt });
    const phone: NamesDoc = { keyId: "key1", keySetAt: 100, entries: { m1: entry("AAAA", 10), m2: entry("BBBB", 10) }, removed: {} };
    const tablet: NamesDoc = { keyId: "key1", keySetAt: 100, entries: { m1: entry("CCCC", 20) }, removed: { m2: 30 } };
    expect(mergeNames(phone, tablet).entries).toEqual({ m1: entry("CCCC", 20) });
    // A new code was made on the tablet: the phone's entries (old code) can't be read any more
    const newCode: NamesDoc = { keyId: "key2", keySetAt: 200, entries: { m1: entry("DDDD", 25) }, removed: {} };
    const merged = mergeNames(phone, newCode);
    expect([merged.keyId, Object.keys(merged.entries)]).toEqual(["key2", ["m1"]]);
    expect(mergeNames(newCode, phone).keyId).toBe("key2");
  });

  it("keeps the best solo results from every device", () => {
    const a = { ...EMPTY_SOLO, journeyStars: { "1-1": 3, "1-2": 1 }, bestEndlessWords: 12, wordsFound: ["CAT", "DOG"], dailyStreak: 4, lastPlayedDate: "2026-12-02" };
    const b = {
      ...EMPTY_SOLO,
      journeyStars: { "1-2": 2, "1-3": 1 },
      bestEndlessWords: 9,
      wordsFound: ["COG", "DOG"],
      dailyStreak: 1,
      lastPlayedDate: "2026-12-03",
      dailyCompleted: { "2026-12-03": { steps: 4, par: 4, stars: 3, ladder: ["COLD", "CORD", "WORD", "WARD", "WARM"] } },
    };
    const m = mergeSolo(a, b);
    expect(m.journeyStars).toEqual({ "1-1": 3, "1-2": 2, "1-3": 1 });
    expect(m.bestEndlessWords).toBe(12);
    expect(m.wordsFound).toEqual(["CAT", "COG", "DOG"]);
    expect([m.dailyStreak, m.lastPlayedDate]).toEqual([1, "2026-12-03"]);
    expect(Object.keys(m.dailyCompleted)).toEqual(["2026-12-03"]);
  });
});

describe("Household storage in Postgres", () => {
  it("creates, saves with merging, recovers and deletes", async () => {
    const db = newDb({ noAstCoverageCheck: true });
    const { Pool } = db.adapters.createPg();
    const store = new PostgresHouseholdStore(new Pool() as unknown as PgPoolLike);
    await store.init();
    await store.init(); // safe on every start

    const id = await store.create("device-hash-1");
    expect(await store.findByDevice("device-hash-1")).toMatchObject({ id, hasRecoveryCode: false });
    expect(await store.findByDevice("nope")).toBeNull();

    const first = await store.putDoc(id, "family", () => ({ members: [person("m1", "🦊", 1)], removed: {} }));
    expect(first.version).toBe(1);
    const second = await store.putDoc(id, "family", (current) => mergeFamily(current as FamilyDoc, { members: [person("m2", "🐼", 2)], removed: {} }));
    expect(second.version).toBe(2);
    expect(((await store.getDocs(id)).family.value as FamilyDoc).members.map((m) => m.avatar)).toEqual(["🦊", "🐼"]);

    await store.setRecovery(id, "recovery-hash");
    expect(await store.findByRecovery("recovery-hash")).toBe(id);
    await store.addDevice(id, "device-hash-2");
    expect((await store.findByDevice("device-hash-2"))?.id).toBe(id);

    await store.removeOtherDevices(id, "device-hash-2");
    expect(await store.findByDevice("device-hash-1")).toBeNull();
    expect((await store.findByDevice("device-hash-2"))?.id).toBe(id);

    // Retention: nobody opened it since "tomorrow" → removed
    const keep = await store.create("device-hash-3");
    expect(await store.pruneInactive(new Date(Date.now() - 60_000))).toBe(0);
    expect(await store.pruneInactive(new Date(Date.now() + 86_400_000))).toBe(2);
    expect(await store.findByDevice("device-hash-3")).toBeNull();
    void keep;

    await store.delete(id);
    expect(await store.findByDevice("device-hash-2")).toBeNull();
    expect(await store.findByRecovery("recovery-hash")).toBeNull();
    expect(await store.getDocs(id)).toEqual({});
  });
});

describe("Household API", () => {
  let server: http.Server;
  let base = "";
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "crg-households-"));

  beforeAll(async () => {
    const store = new FileHouseholdStore(path.join(dir, "households.json"));
    await store.init();
    server = http.createServer(async (req, res) => {
      if (!(await handleHouseholdRoute(req, res, store, { NODE_ENV: "test" }))) {
        res.writeHead(404);
        res.end();
      }
    });
    await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });
  afterAll(() => {
    server.close();
    fs.rmSync(dir, { recursive: true });
  });

  /** A browser: remembers its cookie */
  const device = () => {
    let cookie = "";
    const call = async (method: string, p: string, body?: unknown, headers: Record<string, string> = {}) => {
      const res = await fetch(`${base}${p}`, {
        method,
        headers: { ...(body !== undefined ? { "Content-Type": "application/json" } : {}), ...(cookie ? { Cookie: cookie } : {}), ...headers },
        body: body !== undefined ? JSON.stringify(body) : undefined,
      });
      const set = res.headers.getSetCookie().find((c) => c.startsWith(`${HOUSEHOLD_COOKIE}=`));
      if (set) cookie = set.split(";")[0].endsWith("=") ? "" : set.split(";")[0];
      return { status: res.status, body: (await res.json()) as Record<string, any>, setCookie: set ?? "" };
    };
    return { call, hasCookie: () => cookie !== "" };
  };

  it("saves a family on first save, never keeps names, and shares it with another device through the code", async () => {
    const phone = device();
    expect((await phone.call("GET", "/api/household")).body.household).toBeNull();

    // Nothing to save yet: no household is made
    const empty = await phone.call("PUT", "/api/household/docs/family", { value: { members: [], removed: {} } });
    expect(empty.body.saved).toBe(false);
    expect(phone.hasCookie()).toBe(false);

    // A device that still sends names (an old version): they are dropped
    const saved = await phone.call("PUT", "/api/household/docs/family", { value: { members: [{ ...person("m1", "🦊", 1), name: "Ada" }], removed: {} } });
    expect(saved.body.saved).toBe(true);
    expect(JSON.stringify(saved.body.doc)).not.toContain("Ada");
    expect(saved.setCookie).toMatch(/HttpOnly/);
    expect(saved.setCookie).toMatch(/SameSite=Lax/);
    expect(saved.setCookie).not.toMatch(/Secure/); // plain-HTTP test server
    expect(phone.hasCookie()).toBe(true);

    // Family words stay on devices
    const solo = await phone.call("PUT", "/api/household/docs/solo", { value: { ...EMPTY_SOLO, customFamilyWords: ["BISI"], wordsFound: ["COLD"] } });
    expect(solo.body.doc.value).toMatchObject({ customFamilyWords: [], wordsFound: ["COLD"] });

    // The family code: the device sends only a hash derived from it
    const code = "ABCD2345EFGH6789";
    expect((await phone.call("POST", "/api/household/family-code", { lookup: "not-a-hash" })).status).toBe(400);
    expect((await phone.call("POST", "/api/household/family-code", { lookup: lookup(code) })).status).toBe(200);
    expect((await phone.call("POST", "/api/household/family-code", { lookup: lookup("ZZZZ2345EFGH6789") })).status).toBe(409);

    // A tablet: wrong code, then the right one
    const tablet = device();
    expect((await tablet.call("POST", "/api/household/restore", { lookup: lookup("WXYZ2345EFGH6789") })).status).toBe(404);
    const restored = await tablet.call("POST", "/api/household/restore", { lookup: lookup(code) });
    expect(restored.body.docs.family.value.members.map((m: FamilyMember) => m.avatar)).toEqual(["🦊"]);

    // Both add someone; both see both
    await tablet.call("PUT", "/api/household/docs/family", { value: { members: [person("m1", "🦊", 1), person("m2", "🐼", 5)], removed: {} } });
    await phone.call("PUT", "/api/household/docs/family", { value: { members: [person("m1", "🦊", 1), person("m3", "🐢", 6)], removed: {} } });
    const seen = (await phone.call("GET", "/api/household")).body;
    expect(seen.docs.family.value.members.map((m: FamilyMember) => m.avatar)).toEqual(["🦊", "🐼", "🐢"]);
    expect(seen.household.hasRecoveryCode).toBe(true);

    // A new code made on the phone signs the tablet out, and the old code stops working
    const next = "QRST2345UVWX6789";
    expect((await phone.call("POST", "/api/household/family-code", { lookup: lookup(next), replace: true, signOutOthers: true })).status).toBe(200);
    expect((await tablet.call("GET", "/api/household")).body.household).toBeNull();
    expect((await device().call("POST", "/api/household/restore", { lookup: lookup(code) })).status).toBe(404);
    expect((await tablet.call("POST", "/api/household/restore", { lookup: lookup(next) })).status).toBe(200);
    expect((await tablet.call("GET", "/api/household")).body.household).not.toBeNull();

    // Deleting removes it for every device
    expect((await tablet.call("DELETE", "/api/household")).status).toBe(200);
    expect((await phone.call("GET", "/api/household")).body.household).toBeNull();
  });

  it("refuses bad documents, other websites and form posts", async () => {
    const phone = device();
    expect((await phone.call("PUT", "/api/household/docs/family", { value: { members: [{ id: "x" }] } })).status).toBe(400);
    expect((await phone.call("PUT", "/api/household/docs/secrets", { value: {} })).status).toBe(404);
    const other = await phone.call("PUT", "/api/household/docs/solo", { value: { ...EMPTY_SOLO, bestEndlessWords: 3 } }, { Origin: "https://evil.example" });
    expect(other.status).toBe(403);
    // "Origin: null" (sandboxed pages, some redirects) is refused, not a crash that ends every live room
    const opaque = await phone.call("PUT", "/api/household/docs/solo", { value: { ...EMPTY_SOLO, bestEndlessWords: 3 } }, { Origin: "null" });
    expect(opaque.status).toBe(403);
    const form =await fetch(`${base}/api/household/recovery-code`, { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: "a=1" });
    expect(form.status).toBe(415);
  });
});

describe("Database TLS settings", () => {
  it("drops sslmode from the URL so our TLS settings apply", async () => {
    const { withoutSslParams } = await import("@/server/db");
    expect(withoutSslParams("postgresql://u:p@db.example.com:25060/defaultdb?sslmode=require")).toBe(
      "postgresql://u:p@db.example.com:25060/defaultdb",
    );
    expect(withoutSslParams("postgres://u:p@h/db?sslmode=require&application_name=crg")).toBe("postgres://u:p@h/db?application_name=crg");
    expect(withoutSslParams("not a url")).toBe("not a url");
  });

  it("verifies against the database's CA when one is given", async () => {
    const { sslFor } = await import("@/server/db");
    const ca = "-----BEGIN CERTIFICATE-----\nabc\n-----END CERTIFICATE-----";
    expect(sslFor({ DATABASE_CA_CERT: ca })).toEqual({ ca, rejectUnauthorized: true });
    expect(sslFor({ DATABASE_SSL_STRICT: "true" })).toEqual({ rejectUnauthorized: true });
    expect(sslFor({})).toEqual({ rejectUnauthorized: false });
    expect(sslFor({ DATABASE_SSL: "false", DATABASE_CA_CERT: ca })).toBe(false);
  });
});
