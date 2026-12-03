import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import type { AddressInfo } from "node:net";
import { newDb } from "pg-mem";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { PgPoolLike } from "@/analytics/sinks";
import { EMPTY_SOLO, mergeFamily, mergeSolo, type FamilyDoc, type FamilyMember } from "@/household/docs";
import { HOUSEHOLD_COOKIE, handleHouseholdRoute } from "@/household/server";
import { FileHouseholdStore, PostgresHouseholdStore } from "@/household/store";

const person = (id: string, name: string, updatedAt: number): FamilyMember => ({ id, name, avatar: "🐼", ageGroup: "junior", updatedAt });

describe("Merging what two devices saved", () => {
  it("keeps people added on either device, and the newest edit of each", () => {
    const phone: FamilyDoc = { members: [person("m1", "Ada", 10), person("m2", "Tobi", 10)], removed: {} };
    const tablet: FamilyDoc = { members: [person("m1", "Ada Lovelace", 20), person("m3", "Gran", 15)], removed: {} };
    const merged = mergeFamily(phone, tablet);
    expect(merged.members.map((m) => m.name)).toEqual(["Ada Lovelace", "Tobi", "Gran"]);
    expect(mergeFamily(tablet, phone).members.map((m) => m.name).sort()).toEqual(["Ada Lovelace", "Gran", "Tobi"]);
  });

  it("doesn't let an old copy bring back someone who was removed", () => {
    const old: FamilyDoc = { members: [person("m1", "Ada", 10), person("m2", "Tobi", 10)], removed: {} };
    const afterRemoval: FamilyDoc = { members: [person("m1", "Ada", 10)], removed: { m2: 30 } };
    expect(mergeFamily(old, afterRemoval).members.map((m) => m.id)).toEqual(["m1"]);
    // Added again later: back
    const readded: FamilyDoc = { members: [person("m1", "Ada", 10), person("m2", "Tobi", 40)], removed: {} };
    expect(mergeFamily(afterRemoval, readded).members.map((m) => m.id)).toEqual(["m1", "m2"]);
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

    const first = await store.putDoc(id, "family", () => ({ members: [person("m1", "Ada", 1)], removed: {} }));
    expect(first.version).toBe(1);
    const second = await store.putDoc(id, "family", (current) => mergeFamily(current as FamilyDoc, { members: [person("m2", "Tobi", 2)], removed: {} }));
    expect(second.version).toBe(2);
    expect(((await store.getDocs(id)).family.value as FamilyDoc).members.map((m) => m.name)).toEqual(["Ada", "Tobi"]);

    await store.setRecovery(id, "recovery-hash");
    expect(await store.findByRecovery("recovery-hash")).toBe(id);
    await store.addDevice(id, "device-hash-2");
    expect((await store.findByDevice("device-hash-2"))?.id).toBe(id);

    await store.delete(id);
    expect(await store.findByDevice("device-hash-1")).toBeNull();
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

  it("saves a family on first save, and shares it with another device through the code", async () => {
    const phone = device();
    expect((await phone.call("GET", "/api/household")).body.household).toBeNull();

    // Nothing to save yet: no household is made
    const empty = await phone.call("PUT", "/api/household/docs/family", { value: { members: [], removed: {} } });
    expect(empty.body.saved).toBe(false);
    expect(phone.hasCookie()).toBe(false);

    const saved = await phone.call("PUT", "/api/household/docs/family", { value: { members: [person("m1", "Ada", 1)], removed: {} } });
    expect(saved.body.saved).toBe(true);
    expect(saved.setCookie).toMatch(/HttpOnly/);
    expect(saved.setCookie).toMatch(/SameSite=Lax/);
    expect(phone.hasCookie()).toBe(true);

    const { body: codeBody } = await phone.call("POST", "/api/household/recovery-code", {});
    expect(codeBody.code).toMatch(/^[2-9A-HJKMNP-Z]{4}-[2-9A-HJKMNP-Z]{4}-[2-9A-HJKMNP-Z]{4}$/);

    // A tablet: wrong code, then the right one (typed in lower case without dashes)
    const tablet = device();
    expect((await tablet.call("POST", "/api/household/restore", { code: "AAAA-BBBB-CCCC" })).status).toBe(404);
    const restored = await tablet.call("POST", "/api/household/restore", { code: codeBody.code.toLowerCase().replace(/-/g, "") });
    expect(restored.body.docs.family.value.members.map((m: FamilyMember) => m.name)).toEqual(["Ada"]);

    // Both add someone; both see both
    await tablet.call("PUT", "/api/household/docs/family", { value: { members: [person("m1", "Ada", 1), person("m2", "Tobi", 5)], removed: {} } });
    await phone.call("PUT", "/api/household/docs/family", { value: { members: [person("m1", "Ada", 1), person("m3", "Gran", 6)], removed: {} } });
    const seen = (await phone.call("GET", "/api/household")).body;
    expect(seen.docs.family.value.members.map((m: FamilyMember) => m.name)).toEqual(["Ada", "Tobi", "Gran"]);
    expect(seen.household.hasRecoveryCode).toBe(true);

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
    const form = await fetch(`${base}/api/household/recovery-code`, { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: "a=1" });
    expect(form.status).toBe(415);
  });
});
