import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { missingPictureIds, ODD_SETS } from "@/content";
import { createLocalRoom, LOCAL_DEVICE } from "@/engine/local-room";
import { Room } from "@/engine/room";
import type { GameRegistry } from "@/engine/types";
import { oddOneOutModule, type OddOneOutState } from "@/games/odd-one-out/module";
import type { OddOneOutView } from "@/games/odd-one-out/protocol";

const registry: GameRegistry = { get: (id) => (id === "odd-one-out" ? oddOneOutModule : undefined) };
const noop = { onStateChange: () => {}, onGameEvents: () => {}, onReaction: () => {} };

function family() {
  const room = new Room(
    "KOLA",
    registry,
    { setupType: "tv", difficulty: "normal", playlist: ["odd-one-out"], configs: { "odd-one-out": config({ rounds: 3 }) } },
    noop
  );
  const grandpa = room.joinPlayer({ socketId: "g", name: "Grandpa", ageGroup: "adult" });
  const ada = room.joinPlayer({ socketId: "a", name: "Ada", ageGroup: "little" });
  const tobi = room.joinPlayer({ socketId: "t", name: "Tobi", ageGroup: "junior" });
  if (!grandpa.ok || !ada.ok || !tobi.ok) throw new Error("join failed");
  room.startGame("g");
  room.skipIntro("g");
  return { room, ids: { grandpa: grandpa.player.id, ada: ada.player.id, tobi: tobi.player.id } };
}

function config(overrides: Record<string, unknown>) {
  const res = oddOneOutModule.createConfig("normal", overrides);
  if (!res.ok) throw new Error(res.error);
  return res.config;
}

const state = (room: Room) => room.gameState as OddOneOutState;
const setOf = (room: Room, playerId?: string) => {
  const s = state(room);
  return ODD_SETS.find((x) => x.id === s.sets[playerId ?? s.turn ?? s.players[0].id])!;
};
const oddOf = (room: Room, playerId?: string) => setOf(room, playerId).oddId;
const deviceView = (room: Room, deviceSocket: string) =>
  room.toSnapshot(room.deviceBySocket(deviceSocket)!.id).game as OddOneOutView;

describe("Odd One Out content", () => {
  it("only refers to pictures that exist", () => {
    expect(missingPictureIds()).toEqual([]);
    expect(ODD_SETS.length).toBeGreaterThanOrEqual(30);
  });
});

describe("Odd One Out", () => {
  beforeEach(() => vi.useFakeTimers({ now: 1_000_000 }));
  afterEach(() => vi.useRealTimers());

  it("gives a Little player 3 pictures and keeps the answer out of every view until the reveal", () => {
    const { room, ids } = family();
    const s = state(room);
    expect(s.board).toHaveLength(4);
    // With a TV everyone shares the pictures, each in their own order
    expect(new Set(Object.values(s.sets)).size).toBe(1);
    expect([...s.choices[ids.tobi]].sort()).toEqual([...s.board].sort());
    expect(s.choices[ids.ada]).toHaveLength(3);
    expect(s.choices[ids.tobi]).toHaveLength(4);
    for (const list of Object.values(s.choices)) expect(list).toContain(oddOf(room));

    const set = setOf(room);
    const views = [room.toSnapshot().game, deviceView(room, "a"), deviceView(room, "g")];
    for (const v of views) {
      const json = JSON.stringify(v);
      expect((v as OddOneOutView).reveal).toBeNull();
      expect(json).not.toContain(set.id);
      expect(json).not.toContain(set.reason);
    }
    // Ada's phone only gets Ada's choices
    expect(Object.keys(deviceView(room, "a").myChoices)).toEqual([ids.ada]);
    expect(room.toSnapshot().game).toMatchObject({ myChoices: {} });
  });

  it("scores the fastest correct answers highest, reveals when everyone has answered, and lets the host allow an argument", () => {
    const { room, ids } = family();
    const odd = oddOf(room);
    const wrong = state(room).choices[ids.tobi].find((id) => id !== odd)!;

    vi.advanceTimersByTime(2000);
    expect(room.playerAction("g", { type: "answer", choiceId: odd }).ok).toBe(true);
    vi.advanceTimersByTime(1000);
    // Answers can change until the reveal
    room.playerAction("a", { type: "answer", choiceId: state(room).choices[ids.ada].find((id) => id !== odd)! });
    room.playerAction("a", { type: "answer", choiceId: odd });
    expect(state(room).phase).toBe("question");
    expect(room.playerAction("a", { type: "answer", choiceId: "not-a-picture" }).ok).toBe(false);
    room.playerAction("t", { type: "answer", choiceId: wrong });
    expect(state(room).phase).toBe("reveal");

    const results = deviceView(room, "g").reveal!.results;
    expect(results[ids.grandpa]).toMatchObject({ correct: true, points: 15 });
    expect(results[ids.ada]).toMatchObject({ correct: true, points: 14 });
    expect(results[ids.tobi]).toMatchObject({ correct: false, points: 0 });

    // Tobi argues well: the host allows his picture, then changes their mind
    expect(room.hostCommand("t", { type: "allow", choiceId: wrong, allowed: true }).ok).toBe(false);
    expect(room.hostCommand("g", { type: "allow", choiceId: odd, allowed: true }).ok).toBe(false);
    expect(room.hostCommand("g", { type: "allow", choiceId: wrong, allowed: true }).ok).toBe(true);
    expect(state(room).players.find((p) => p.id === ids.tobi)!.score).toBe(10);
    room.hostCommand("g", { type: "allow", choiceId: wrong, allowed: false });
    expect(state(room).players.find((p) => p.id === ids.tobi)!.score).toBe(0);
    room.hostCommand("g", { type: "allow", choiceId: wrong, allowed: true });

    // The reveal moves on by itself, and the game ends after its rounds
    vi.advanceTimersByTime(20_000);
    expect(state(room).phase).toBe("question");
    expect(state(room).round).toBe(1);
    for (let r = 1; r < 3; r++) {
      vi.advanceTimersByTime(40_000); // nobody answers: time runs out
      vi.advanceTimersByTime(20_000); // reveal
    }
    expect(room.phase).toBe("GAME_OVER");

    // Placements become Tonight's Champions; everyone gets an award
    expect(room.session.points[ids.grandpa]).toBe(10);
    const awarded = new Set(room.awards.map((a) => a.playerId));
    expect(awarded).toEqual(new Set(Object.values(ids)));
    expect(room.awards.find((a) => a.id === "best-argument")?.playerId).toBe(ids.tobi);
  });

  it("gives Little players 10 more seconds", () => {
    const { room } = family();
    const s = state(room);
    expect(s.phaseEndsAt - Date.now()).toBe((20 + 10) * 1000);
  });

  function localRoom(deal: "each" | "same" | "retry", names: Array<[string, "adult" | "little" | "junior"]>) {
    const created = createLocalRoom(
      registry,
      { difficulty: "easy", playlist: ["odd-one-out"], configs: { "odd-one-out": { rounds: 3, deal } } },
      names.map(([name, ageGroup]) => ({ name, ageGroup })),
      noop
    );
    if (!created.ok) throw new Error(created.error);
    const room = created.room;
    room.startGame(LOCAL_DEVICE);
    room.skipIntro(LOCAL_DEVICE);
    return { room, players: room.players };
  }

  it("shared pictures on one device: quick turns with a handoff, then one reveal", () => {
    const { room, players } = localRoom("same", [["Mum", "adult"], ["Ada", "little"]]);
    const [mum, ada] = players;
    expect(room.handoffTo).toBeNull(); // Mum started it, so she's holding the device

    const odd = oddOf(room);
    vi.advanceTimersByTime(3000); // Mum takes 3 s; speed is timed from each player's own turn
    expect(room.playerAction(LOCAL_DEVICE, { type: "answer", choiceId: odd }).ok).toBe(true);
    // Mum's answer is in; the device goes to Ada with her own clock (3 pictures, +10 s)
    expect(room.handoffTo).toBe(ada.id);
    vi.advanceTimersByTime(60_000);
    expect(state(room).phase).toBe("question");
    room.ready(LOCAL_DEVICE);
    expect(state(room).choices[ada.id]).toHaveLength(3);
    expect(state(room).phaseEndsAt - Date.now()).toBe(35_000);
    room.playerAction(LOCAL_DEVICE, { type: "answer", choiceId: odd });
    expect(state(room).phase).toBe("reveal");
    expect(state(room).history[0].results[ada.id].points).toBe(10 + 5);
    room.clearTimers();
  });

  it("different pictures for everyone on one device, each go revealed right away", () => {
    const { room, players } = localRoom("each", [["Mum", "adult"], ["Tobi", "junior"], ["Ada", "little"]]);
    const [mum, tobi, ada] = players;
    const seen: string[] = [];
    for (const p of [mum, tobi, ada]) {
      expect(room.handoffTo).toBe(p === mum ? null : p.id);
      if (p !== mum) room.ready(LOCAL_DEVICE);
      seen.push(state(room).sets[p.id]);
      room.playerAction(LOCAL_DEVICE, { type: "answer", choiceId: oddOf(room, p.id) });
      // Their own reveal, on their own go: no handoff in the middle of it
      expect(state(room).phase).toBe("reveal");
      expect(room.handoffTo).toBeNull();
      const v = room.toSnapshot(room.devices[0].id).game as OddOneOutView;
      expect(v.reveal).toMatchObject({ forPlayer: p.id, showAnswer: true, oddId: oddOf(room, p.id) });
      expect(Object.keys(v.reveal!.results)).toEqual([p.id]);
      room.hostCommand(LOCAL_DEVICE, { type: "next" });
    }
    expect(new Set(seen).size).toBe(3);
    expect(state(room).round).toBe(1);
    room.clearTimers();
  });

  it("same until someone gets it: a wrong answer passes the pictures on without giving it away", () => {
    const { room, players } = localRoom("retry", [["Mum", "adult"], ["Tobi", "junior"], ["Gran", "adult"]]);
    const [mum, tobi, gran] = players;
    room.ready(LOCAL_DEVICE);
    const first = state(room).sets[mum.id];
    const wrong = state(room).choices[mum.id].find((id) => id !== oddOf(room, mum.id))!;
    room.playerAction(LOCAL_DEVICE, { type: "answer", choiceId: wrong });
    let v = room.toSnapshot(room.devices[0].id).game as OddOneOutView;
    expect(v.reveal).toMatchObject({ showAnswer: false, oddId: null, reason: "" });
    expect(JSON.stringify(v.reveal)).not.toContain(oddOf(room, mum.id));
    vi.advanceTimersByTime(3100);

    // Tobi gets the same pictures, in his own order
    expect(room.handoffTo).toBe(tobi.id);
    room.ready(LOCAL_DEVICE);
    expect(state(room).sets[tobi.id]).toBe(first);
    room.playerAction(LOCAL_DEVICE, { type: "answer", choiceId: oddOf(room, tobi.id) });
    v = room.toSnapshot(room.devices[0].id).game as OddOneOutView;
    expect(v.reveal).toMatchObject({ forPlayer: tobi.id, showAnswer: true });
    room.hostCommand(LOCAL_DEVICE, { type: "next" });

    // Tobi got it, so Gran starts fresh
    room.ready(LOCAL_DEVICE);
    expect(state(room).sets[gran.id]).not.toBe(first);
    room.clearTimers();
  });
});
