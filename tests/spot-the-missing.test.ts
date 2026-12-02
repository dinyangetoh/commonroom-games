import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getPack } from "@/content";
import { createLocalRoom, LOCAL_DEVICE } from "@/engine/local-room";
import { Room } from "@/engine/room";
import type { GameRegistry } from "@/engine/types";
import { spotTheMissingModule, type SpotState } from "@/games/spot-the-missing/module";
import type { SpotView } from "@/games/spot-the-missing/protocol";

const registry: GameRegistry = { get: (id) => (id === "spot-the-missing" ? spotTheMissingModule : undefined) };
const noop = { onStateChange: () => {}, onGameEvents: () => {}, onReaction: () => {} };

function config(overrides: Record<string, unknown> = {}) {
  const res = spotTheMissingModule.createConfig("normal", { rounds: 2, ...overrides });
  if (!res.ok) throw new Error(res.error);
  return res.config;
}

function family() {
  const room = new Room(
    "KOLA",
    registry,
    { setupType: "tv", difficulty: "normal", playlist: ["spot-the-missing"], configs: { "spot-the-missing": config() } },
    noop
  );
  const grandpa = room.joinPlayer({ socketId: "g", name: "Grandpa", ageGroup: "adult" });
  const ada = room.joinPlayer({ socketId: "a", name: "Ada", ageGroup: "little" });
  if (!grandpa.ok || !ada.ok) throw new Error("join failed");
  room.startGame("g");
  room.skipIntro("g");
  return { room, grandpa: grandpa.player.id, ada: ada.player.id };
}

const state = (room: Room) => room.gameState as SpotState;
const view = (room: Room, socket?: string) =>
  room.toSnapshot(socket ? room.deviceBySocket(socket)!.id : undefined).game as SpotView;

describe("Spot the Missing Piece", () => {
  beforeEach(() => vi.useFakeTimers({ now: 2_000_000 }));
  afterEach(() => vi.useRealTimers());

  it("builds each scene from one pack and shows it all while looking", () => {
    const { room } = family();
    const s = state(room);
    const round = s.rounds[0];
    const pack = getPack(round.packId)!;
    expect(round.scene).toHaveLength(6);
    for (const slot of round.scene) expect(pack.items.some((i) => i.id === slot.itemId)).toBe(true);
    for (const d of round.distractors) expect(round.scene.some((slot) => slot.itemId === d)).toBe(false);
    expect(view(room).phase).toBe("look");
    expect(view(room).scene.every((slot) => slot.itemId)).toBe(true);
    // Answers aren't accepted while everyone is still looking
    expect(room.playerAction("g", { type: "answer", choiceId: round.missingId }).ok).toBe(false);
  });

  it("hides one picture, never names it before the reveal, and scores fast correct answers", () => {
    const { room, grandpa, ada } = family();
    const missing = state(room).rounds[0].missingId;
    vi.advanceTimersByTime(8100);
    expect(state(room).phase).toBe("answer");

    for (const v of [view(room), view(room, "g"), view(room, "a")]) {
      expect(v.reveal).toBeNull();
      expect(v.scene.filter((slot) => slot.itemId === null)).toHaveLength(1);
      expect(v.scene.some((slot) => slot.itemId === missing)).toBe(false);
    }
    expect(view(room, "a").myChoices[ada]).toHaveLength(3);
    expect(view(room, "g").myChoices[grandpa]).toHaveLength(4);
    expect(view(room, "a").myChoices[ada]).toContain(missing);

    vi.advanceTimersByTime(1500);
    room.playerAction("a", { type: "answer", choiceId: missing });
    vi.advanceTimersByTime(1500);
    const wrong = state(room).choices[grandpa].find((id) => id !== missing)!;
    room.playerAction("g", { type: "answer", choiceId: wrong });
    expect(state(room).phase).toBe("reveal");
    expect(view(room).reveal).toEqual({
      missingId: missing,
      results: {
        [ada]: { choiceId: missing, correct: true, points: 15 },
        [grandpa]: { choiceId: wrong, correct: false, points: 0 },
      },
    });

    // Next round starts by itself; the second round ends the game
    vi.advanceTimersByTime(6100);
    expect(state(room).phase).toBe("look");
    vi.advanceTimersByTime(8100 + 25_100 + 6100);
    expect(room.phase).toBe("GAME_OVER");
    expect(room.session.points[ada]).toBe(10);
    expect(room.awards.find((a) => a.id === "elephant-memory")?.playerId).toBe(ada);
    expect(new Set(room.awards.map((a) => a.playerId))).toEqual(new Set([ada, grandpa]));
  });

  it("takes answers in quick turns on one device", () => {
    const created = createLocalRoom(
      registry,
      { difficulty: "normal", playlist: ["spot-the-missing"], configs: { "spot-the-missing": { rounds: 2 } } },
      [
        { name: "Mum", ageGroup: "adult" },
        { name: "Tobi", ageGroup: "junior" },
      ],
      noop
    );
    if (!created.ok) throw new Error(created.error);
    const room = created.room;
    const [mum, tobi] = room.players;
    room.startGame(LOCAL_DEVICE);
    room.skipIntro(LOCAL_DEVICE);
    expect(room.handoffTo).toBeNull(); // everyone looks together
    vi.advanceTimersByTime(8100);
    expect(room.handoffTo).toBe(mum.id);
    room.ready(LOCAL_DEVICE);
    const missing = state(room).rounds[0].missingId;
    room.playerAction(LOCAL_DEVICE, { type: "answer", choiceId: missing });
    expect(room.handoffTo).toBe(tobi.id);
    room.ready(LOCAL_DEVICE);
    room.playerAction(LOCAL_DEVICE, { type: "answer", choiceId: missing });
    expect(state(room).phase).toBe("reveal");
    room.clearTimers();
  });
});
