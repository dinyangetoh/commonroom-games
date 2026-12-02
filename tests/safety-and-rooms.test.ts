import { describe, expect, it } from "vitest";
import { createConfigFromPreset } from "@/games/wordshift/core";
import { generateRoomCode, isBlockedText, RateLimiter, sanitizeNickname } from "@/lib/safety";
import { Room } from "@/engine/room";
import { wordShiftModule } from "@/games/wordshift/module";
import { initServerDictionaries } from "@/games/wordshift/dictionary-server";

initServerDictionaries();

describe("Safety module", () => {
  it("generates 4-letter consonant-only blocklist-free room codes", () => {
    const existing = new Set<string>();
    for (let i = 0; i < 50; i++) {
      const code = generateRoomCode(existing);
      expect(code).toMatch(/^[BCDFGHJKLMNPQRSTVWXZ]{4}$/);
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
  it("supports join, shared child seat, reconnect via token, and host migration", () => {
    const snapshots: number[] = [];
    const room = new Room(
      "KMBT",
      wordShiftModule,
      createConfigFromPreset("normal", { startWord: "COLD" }),
      "phones",
      {
        onStateChange: () => snapshots.push(Date.now()),
        onGameEvents: () => {},
        onReaction: () => {},
      }
    );

    const hostJoin = room.joinPlayer({
      socketId: "sock-1",
      name: "Mum",
      avatar: "🦉",
      ageGroup: "adult",
    });
    expect(hostJoin.ok).toBe(true);
    if (!hostJoin.ok) return;
    expect(hostJoin.seat.isHost).toBe(true);

    // Mum adds Ada on her shared phone
    const childJoin = room.addSharedPlayer("sock-1", {
      name: "Ada",
      avatar: "🦊",
      ageGroup: "junior",
    });
    expect(childJoin.ok).toBe(true);

    // Dad joins on his own phone
    const dadJoin = room.joinPlayer({
      socketId: "sock-2",
      name: "Dad",
      avatar: "🦁",
      ageGroup: "adult",
    });
    expect(dadJoin.ok).toBe(true);
    if (!dadJoin.ok) return;

    // Mum disconnects -> host controls migrate to Dad
    room.handleDisconnect("sock-1");
    expect(room.getHostSeat()?.id).toBe(dadJoin.seat.id);

    // Mum reconnects with her token and gets her seat back
    const reconn = room.joinPlayer({
      socketId: "sock-1b",
      playerToken: hostJoin.seat.token,
    });
    expect(reconn.ok).toBe(true);
    if (reconn.ok) {
      expect(reconn.reconnected).toBe(true);
      expect(reconn.seat.id).toBe(hostJoin.seat.id);
    }

    room.clearTimers();
    expect(snapshots.length).toBeGreaterThan(0);
  });
});
