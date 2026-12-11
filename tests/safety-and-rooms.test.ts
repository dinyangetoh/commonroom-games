import { describe, expect, it } from "vitest";
import { getDayPart } from "@/lib/day-part";
import { generateRoomCode, isBlockedText, RateLimiter, sanitizeNickname } from "@/lib/safety";
import { Room } from "@/engine/room";
import { RoomManager } from "@/engine/room-manager";
import type { GameModule, GameRegistry } from "@/engine/types";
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

  it("picks daytime vs evening copy by local hour", () => {
    expect(getDayPart(new Date(2026, 11, 4, 10, 0))).toBe("day");
    expect(getDayPart(new Date(2026, 11, 4, 17, 59))).toBe("day");
    expect(getDayPart(new Date(2026, 11, 4, 18, 0))).toBe("evening");
    expect(getDayPart(new Date(2026, 11, 4, 2, 0))).toBe("evening");
    expect(getDayPart(new Date(2026, 11, 4, 5, 0))).toBe("day");
  });

  it("caps active rooms to protect server memory and records roomType on snapshots", () => {
    const manager = new RoomManager(gameRegistry, undefined, 2);
    const cb = { onStateChange: () => {}, onGameEvents: () => {}, onReaction: () => {} };
    const r1 = manager.createRoom({ playlist: ["odd-one-out"], difficulty: "easy", setupType: "phones", roomType: "coffee-shop" }, cb);
    const r2 = manager.createRoom({ playlist: ["odd-one-out"], difficulty: "easy", setupType: "phones" }, cb);
    const r3 = manager.createRoom({ playlist: ["odd-one-out"], difficulty: "easy", setupType: "phones" }, cb);
    expect(r1.ok).toBe(true);
    expect(r2.ok).toBe(true);
    expect(r3.ok).toBe(false);
    if (r1.ok) expect(r1.room.toSnapshot().roomType).toBe("coffee-shop");
    manager.dispose();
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

describe("Joining after the games start", () => {
  // A one-round toy game, so a game can be started and finished on demand
  const quick: GameModule<{ x: number }, { done: boolean }, { done: boolean }> = {
    id: "quick",
    title: "Quick",
    accent: "odd-one-out",
    minAge: "little",
    pattern: "simultaneous",
    createConfig: () => ({ ok: true, config: { x: 1 } }),
    updateConfig: (c) => ({ ok: true, config: c }),
    create: () => ({ done: false }),
    onAction: () => ({ ok: true, state: { done: true } }),
    onHost: () => ({ ok: false, reason: "none", message: "none" }),
    onTimer: () => ({ ok: false, reason: "none", message: "none" }),
    nextDeadline: () => null,
    publicView: (s) => s,
    isFinished: (s) => s.done,
    placements: () => [],
    awards: () => [],
  };
  const registry: GameRegistry = { get: (id) => (id === "quick" ? quick : undefined) };
  const night = (lateJoiners?: boolean) => {
    const manager = new RoomManager(registry);
    const created = manager.createRoom(
      { playlist: ["quick", "quick"], difficulty: "easy", setupType: "phones", lateJoiners },
      { onStateChange: () => {}, onGameEvents: () => {}, onReaction: () => {} }
    );
    if (!created.ok) throw new Error(created.error);
    const room = created.room;
    const host = room.joinPlayer({ socketId: "mum", name: "Mum", ageGroup: "adult" });
    if (!host.ok) throw new Error(host.error);
    return { manager, room, hostToken: host.device.token };
  };
  const join = (room: Room, socketId: string, name: string) => room.joinPlayer({ socketId, name, ageGroup: "junior" });
  const finishGame = (room: Room) => {
    room.skipIntro("mum");
    room.playerAction("mum", { type: "go" });
  };

  it("closes the room to new phones once the first game starts, by default", () => {
    const { manager, room, hostToken } = night();
    expect(join(room, "ada", "Ada").ok).toBe(true);
    expect(room.toSnapshot().joinOpen).toBe(true);
    room.startGame("mum");
    expect(room.toSnapshot().joinOpen).toBe(false);
    expect(join(room, "tobi", "Tobi")).toMatchObject({ ok: false, reason: "closed" });
    finishGame(room);
    expect(join(room, "tobi", "Tobi")).toMatchObject({ ok: false, reason: "closed" });
    // Phones already in can always come back
    room.handleDisconnect("mum");
    expect(room.joinPlayer({ socketId: "mum-again", deviceToken: hostToken }).ok).toBe(true);
    manager.dispose();
  });

  it("lets late arrivals in between games when allowed, and asks them to wait mid-game", () => {
    const { manager, room } = night(true);
    room.startGame("mum");
    expect(room.toSnapshot().joinOpen).toBe(true);
    expect(join(room, "tobi", "Tobi")).toMatchObject({ ok: false, reason: "wait" });
    finishGame(room);
    expect(join(room, "tobi", "Tobi").ok).toBe(true);
    manager.dispose();
  });

  it("lets only the host change it, at any time, and opens again for a new night", () => {
    const { manager, room } = night();
    join(room, "ada", "Ada");
    room.startGame("mum");
    finishGame(room);
    expect(room.setLateJoiners("ada", true).ok).toBe(false);
    expect(room.setLateJoiners("mum", true).ok).toBe(true);
    expect(join(room, "tobi", "Tobi").ok).toBe(true);
    expect(room.setLateJoiners("mum", false).ok).toBe(true);
    expect(join(room, "gran", "Gran")).toMatchObject({ ok: false, reason: "closed" });
    // The manual lock still wins
    room.setLateJoiners("mum", true);
    room.setLocked("mum", true);
    expect(join(room, "gran", "Gran")).toMatchObject({ ok: false, reason: "locked" });
    room.setLocked("mum", false);
    room.setLateJoiners("mum", false);
    room.showChampions("mum");
    room.endSession("mum");
    room.newSession("mum");
    expect(room.toSnapshot().joinOpen).toBe(true);
    expect(join(room, "gran", "Gran").ok).toBe(true);
    manager.dispose();
  });
});
