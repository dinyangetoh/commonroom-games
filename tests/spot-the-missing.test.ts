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
    const round = s.scene;
    const pack = getPack(round.packId)!;
    expect(round.slots).toHaveLength(6);
    for (const slot of round.slots) expect(pack.items.some((i) => i.id === slot.itemId)).toBe(true);
    for (const d of round.distractors) expect(round.slots.some((slot) => slot.itemId === d)).toBe(false);
    expect(view(room).phase).toBe("look");
    expect(view(room).scene.every((slot) => slot.itemId)).toBe(true);
    // Answers aren't accepted while everyone is still looking
    expect(room.playerAction("g", { type: "answer", choiceId: round.missingId }).ok).toBe(false);
  });

  it("hides one picture, never names it before the reveal, and scores fast correct answers", () => {
    const { room, grandpa, ada } = family();
    const missing = state(room).scene.missingId;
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
      forPlayer: null,
      showAnswer: true,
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

  function localRoom(deal: "each" | "same" | "retry", names: string[]) {
    const created = createLocalRoom(
      registry,
      { difficulty: "normal", playlist: ["spot-the-missing"], configs: { "spot-the-missing": { rounds: 2, deal } } },
      names.map((name) => ({ name, ageGroup: "adult" as const })),
      noop
    );
    if (!created.ok) throw new Error(created.error);
    const room = created.room;
    room.startGame(LOCAL_DEVICE);
    room.skipIntro(LOCAL_DEVICE);
    return { room, players: room.players };
  }

  it("same scene on one device: everyone looks together, then answers in quick turns, each in their own order", () => {
    const { room, players } = localRoom("same", ["Mum", "Tobi"]);
    const [mum, tobi] = players;
    expect(room.handoffTo).toBeNull(); // everyone looks together
    vi.advanceTimersByTime(8100);
    expect(room.handoffTo).toBe(mum.id);
    room.ready(LOCAL_DEVICE);
    const missing = state(room).scene.missingId;
    expect([...state(room).choices[mum.id]].sort()).toEqual([...state(room).choices[tobi.id]].sort());
    room.playerAction(LOCAL_DEVICE, { type: "answer", choiceId: missing });
    expect(room.handoffTo).toBe(tobi.id);
    room.ready(LOCAL_DEVICE);
    room.playerAction(LOCAL_DEVICE, { type: "answer", choiceId: missing });
    expect(state(room).phase).toBe("reveal");
    room.clearTimers();
  });

  it("a scene of their own for everyone on one device, each go revealed right away", () => {
    const { room, players } = localRoom("each", ["Mum", "Tobi", "Gran"]);
    const scenes: string[] = [];
    for (const [i, p] of players.entries()) {
      // The device is passed before each look (the first player is already holding it)
      expect(room.handoffTo).toBe(i === 0 ? null : p.id);
      if (i > 0) room.ready(LOCAL_DEVICE);
      expect(state(room).phase).toBe("look");
      scenes.push(state(room).scene.slots.map((sl) => sl.itemId).join(","));
      vi.advanceTimersByTime(8100);
      room.playerAction(LOCAL_DEVICE, { type: "answer", choiceId: state(room).scene.missingId });
      const v = room.toSnapshot(room.devices[0].id).game as SpotView;
      expect(v.reveal).toMatchObject({ forPlayer: p.id, showAnswer: true });
      expect(Object.keys(v.reveal!.results)).toEqual([p.id]);
      room.hostCommand(LOCAL_DEVICE, { type: "next" });
    }
    expect(new Set(scenes).size).toBe(3);
    expect(state(room).round).toBe(1);
    room.clearTimers();
  });

  it("same until someone gets it: a wrong answer passes the scene on, rearranged, without giving it away", () => {
    const { room, players } = localRoom("retry", ["Mum", "Tobi", "Gran"]);
    const [mum, tobi, gran] = players;
    room.ready(LOCAL_DEVICE);
    vi.advanceTimersByTime(8100);
    const scene = state(room).scene;
    const wrong = state(room).choices[mum.id].find((id) => id !== scene.missingId)!;
    room.playerAction(LOCAL_DEVICE, { type: "answer", choiceId: wrong });
    const v = room.toSnapshot(room.devices[0].id).game as SpotView;
    expect(v.reveal).toMatchObject({ showAnswer: false, missingId: null });
    expect(JSON.stringify(v.reveal)).not.toContain(scene.missingId);
    expect(v.scene.some((sl) => sl.itemId === scene.missingId)).toBe(false);
    vi.advanceTimersByTime(3100);

    expect(room.handoffTo).toBe(tobi.id);
    room.ready(LOCAL_DEVICE);
    const passed = state(room).scene;
    expect(passed.missingId).toBe(scene.missingId);
    expect(new Set(passed.slots.map((sl) => sl.itemId))).toEqual(new Set(scene.slots.map((sl) => sl.itemId)));
    vi.advanceTimersByTime(8100);
    room.playerAction(LOCAL_DEVICE, { type: "answer", choiceId: passed.missingId });
    expect((room.toSnapshot(room.devices[0].id).game as SpotView).reveal).toMatchObject({ forPlayer: tobi.id, showAnswer: true });
    room.hostCommand(LOCAL_DEVICE, { type: "next" });

    // Tobi spotted it, so Gran gets a fresh scene
    room.ready(LOCAL_DEVICE);
    expect(room.players.find((p) => p.id === gran.id)).toBeTruthy();
    expect(state(room).scene.missingId === scene.missingId && state(room).scene.packId === scene.packId).toBe(false);
    room.clearTimers();
  });
});
