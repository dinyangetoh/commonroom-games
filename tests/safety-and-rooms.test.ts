import { describe, expect, it } from "vitest";
import { generateRoomCode, isBlockedText, RateLimiter, sanitizeNickname } from "@/lib/safety";
import { Room } from "@/engine/room";
import { gameRegistry } from "@/games/registry.server";
import { initServerDictionaries } from "@/games/wordshift/dictionary-server";

initServerDictionaries();

describe("Safety module", () => {
  it("generates 5-letter consonant-only blocklist-free room codes", () => {
    const existing = new Set<string>();
    for (let i = 0; i < 50; i++) {
      const code = generateRoomCode(existing);
      expect(code).toMatch(/^[BCDFGHJKLMNPQRSTVWXZ]{5}$/);
      expect(isBlockedText(code)).toBe(false);
      existing.add(code);
    }
  });

  it("validates and filters nicknames", () => {
    expect(sanitizeNickname("Ada 🦊")).toEqual({ ok: true, name: "Ada 🦊" });
    expect(sanitizeNickname("   ")).toMatchObject({ ok: false });
    expect(sanitizeNickname("A".repeat(20))).toMatchObject({ ok: false });
    expect(sanitizeNickname("bad shit name")).toMatchObject({ ok: false });
    expect(sanitizeNickname("<script>")).toMatchObject({ ok: false });
  });

  it("rate limits per key inside a sliding window", () => {
    const limiter = new RateLimiter(3, 1000);
    expect(limiter.allow("s1", 100)).toBe(true);
    expect(limiter.allow("s1", 200)).toBe(true);
    expect(limiter.allow("s1", 300)).toBe(true);
    expect(limiter.allow("s1", 400)).toBe(false);
    expect(limiter.allow("s1", 1200)).toBe(true);
  });
});

describe("Room engine", () => {
  it("keeps devices and players apart: shared phones, reconnect by device token, host migration", () => {
    const snapshots: number[] = [];
    const room = new Room(
      "KMBT",
      gameRegistry,
      { setupType: "phones", difficulty: "normal", playlist: ["wordshift"] },
      {
        onStateChange: () => snapshots.push(Date.now()),
        onGameEvents: () => {},
        onReaction: () => {},
      }
    );

    const mum = room.joinPlayer({ socketId: "sock-1", name: "Mum", avatar: "🦉", ageGroup: "adult" });
    expect(mum.ok).toBe(true);
    if (!mum.ok) return;
    expect(mum.player.isHost).toBe(true);

    // Mum adds Ada on her phone: one device, two players
    const ada = room.addPlayer("sock-1", { name: "Ada", avatar: "🦊", ageGroup: "little" });
    expect(ada.ok).toBe(true);
    if (!ada.ok) return;
    expect(ada.player.deviceId).toBe(mum.device.id);
    expect(room.controlledBy("sock-1").map((p) => p.name)).toEqual(["Mum", "Ada"]);

    // Dad joins on his own phone
    const dad = room.joinPlayer({ socketId: "sock-2", name: "Dad", avatar: "🦁", ageGroup: "adult" });
    expect(dad.ok).toBe(true);
    if (!dad.ok) return;
    expect(room.toSnapshot().devices).toHaveLength(2);

    // Mum's phone drops: host controls move to Dad
    room.handleDisconnect("sock-1");
    expect(room.getHost()?.id).toBe(dad.player.id);
    expect(room.toSnapshot().players.find((p) => p.id === ada.player.id)?.connected).toBe(false);

    // Mum's phone reconnects with its token and gets both its players back
    const back = room.joinPlayer({ socketId: "sock-1b", deviceToken: mum.device.token });
    expect(back.ok).toBe(true);
    if (back.ok) {
      expect(back.reconnected).toBe(true);
      expect(back.player.id).toBe(mum.player.id);
    }
    expect(room.controlledBy("sock-1b")).toHaveLength(2);

    room.clearTimers();
    expect(snapshots.length).toBeGreaterThan(0);
  });
});
