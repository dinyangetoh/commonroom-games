import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { ODD_SETS } from "@/content";
import { RoomManager } from "@/engine/room-manager";
import type { Room } from "@/engine/room";
import { GAME_CATALOG } from "@/games/catalog";
import type { HuntState } from "@/games/color-hunt/module";
import { matches } from "@/games/color-hunt/protocol";
import type { DoodleState } from "@/games/finish-the-doodle/module";
import type { OddOneOutState } from "@/games/odd-one-out/module";
import { gameRegistry } from "@/games/registry.server";
import type { SpotState } from "@/games/spot-the-missing/module";
import { initServerDictionaries } from "@/games/wordshift/dictionary-server";

const noop = { onStateChange: () => {}, onGameEvents: () => {}, onReaction: () => {} };
const ALL = ["wordshift", "odd-one-out", "spot-the-missing", "color-hunt", "finish-the-doodle"];

/** Play whichever game is on until it ends, the way the family would. */
function playToEnd(room: Room, people: Record<string, string>) {
  const socketOf = (playerId: string) => room.devices.find((d) => d.id === room.players.find((p) => p.id === playerId)!.deviceId)!.socketId!;
  const playing = () => room.players.filter((p) => p.role === "player");
  for (let guard = 0; guard < 200 && room.phase === "PLAYING"; guard++) {
    switch (room.gameId) {
      case "wordshift":
        room.playerAction(people.dad, { type: "submit", word: "GOLD" });
        break;
      case "odd-one-out": {
        const s = room.gameState as OddOneOutState;
        if (s.phase === "question") {
          for (const p of playing()) {
            const odd = ODD_SETS.find((x) => x.id === s.sets[p.id])!.oddId;
            room.playerAction(socketOf(p.id), { type: "answer", choiceId: odd }, p.id);
          }
        } else room.hostCommand(people.dad, { type: "next" });
        break;
      }
      case "spot-the-missing": {
        const s = room.gameState as SpotState;
        if (s.phase === "look") vi.advanceTimersByTime(s.config.lookSeconds * 1000 + 100);
        else if (s.phase === "answer") {
          for (const p of playing()) room.playerAction(socketOf(p.id), { type: "answer", choiceId: s.rounds[s.round].missingId }, p.id);
        } else room.hostCommand(people.dad, { type: "next" });
        break;
      }
      case "color-hunt": {
        const s = room.gameState as HuntState;
        if (s.phase === "hunt") {
          for (const p of playing()) {
            const g = s.grids[p.id];
            g.tiles.forEach((t, i) => matches(t, g.rule) && room.playerAction(socketOf(p.id), { type: "tap", index: i }, p.id));
          }
        } else room.hostCommand(people.dad, { type: "next" });
        break;
      }
      case "finish-the-doodle": {
        const s = room.gameState as DoodleState;
        if (s.phase === "draw") {
          for (const p of playing()) room.playerAction(socketOf(p.id), { type: "submit", strokes: [{ c: 0, w: 12, p: [1, 2, 300, 400] }] }, p.id);
        } else if (s.phase === "gallery") room.hostCommand(people.dad, { type: "next" });
        else for (const p of playing()) room.playerAction(socketOf(p.id), { type: "doneAwarding" }, p.id);
        break;
      }
    }
  }
}

describe("A whole game night", () => {
  beforeAll(() => initServerDictionaries());
  beforeEach(() => vi.useFakeTimers({ now: 9_000_000 }));
  afterEach(() => vi.useRealTimers());

  it("plays all five games in one room without anyone re-joining, building Tonight's Champions", () => {
    expect(GAME_CATALOG.filter((g) => g.status === "ready").map((g) => g.id).sort()).toEqual([...ALL].sort());

    const manager = new RoomManager(gameRegistry);
    const created = manager.createRoom(
      {
        playlist: ALL,
        difficulty: "easy",
        setupType: "tv",
        configs: {
          wordshift: { startWord: "COLD", end: { kind: "words", value: 1 }, handicaps: false },
          "odd-one-out": { rounds: 2 },
          "spot-the-missing": { rounds: 2 },
          "color-hunt": { rounds: 2 },
        },
      },
      noop
    );
    if (!created.ok) throw new Error(created.error);
    const room = created.room;
    const dad = room.joinPlayer({ socketId: "dad-phone", name: "Dad", ageGroup: "adult" });
    const ada = room.addPlayer("dad-phone", { name: "Ada", ageGroup: "little" });
    const tobi = room.joinPlayer({ socketId: "tobi-phone", name: "Tobi", ageGroup: "junior" });
    const mum = room.joinPlayer({ socketId: "mum-phone", name: "Mum", ageGroup: "adult" });
    if (!dad.ok || !ada.ok || !tobi.ok || !mum.ok) throw new Error("join failed");
    const people = { dad: "dad-phone" };

    const rolesByGame: Record<string, Record<string, string>> = {};
    for (const gameId of ALL) {
      expect(room.startGame("dad-phone")).toEqual({ ok: true });
      expect(room.gameId).toBe(gameId);
      room.skipIntro("dad-phone");
      rolesByGame[gameId] = Object.fromEntries(room.players.map((p) => [p.name, p.role]));
      playToEnd(room, people);
      expect(room.phase, gameId).toBe("GAME_OVER");
      expect(room.showChampions("dad-phone")).toEqual({ ok: true });
    }

    // WordShift is 6+: Ada helps Dad. In the everyone-at-once games Ada answers and Dad helps.
    expect(rolesByGame.wordshift).toMatchObject({ Dad: "player", Ada: "helper" });
    expect(rolesByGame["odd-one-out"]).toMatchObject({ Dad: "helper", Ada: "player" });
    expect(rolesByGame["finish-the-doodle"]).toMatchObject({ Dad: "helper", Ada: "player" });

    expect(room.session.games.map((g) => g.gameId)).toEqual(ALL);
    expect(room.players).toHaveLength(4);
    const points = room.session.points;
    for (const p of [dad, tobi, mum]) expect(points[p.player.id]).toBeGreaterThan(0);
    expect(points[ada.player.id]).toBeGreaterThanOrEqual(4 * 3);
    // Doodle gives every artist the same points
    const doodle = room.session.games[4];
    expect(new Set(Object.values(doodle.points)).size).toBe(1);

    room.endSession("dad-phone");
    expect(room.phase).toBe("SESSION_END");
    manager.dispose();
  });
});
