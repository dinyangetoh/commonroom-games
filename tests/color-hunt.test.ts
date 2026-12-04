import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createLocalRoom, LOCAL_DEVICE } from "@/engine/local-room";
import { Room } from "@/engine/room";
import type { GameRegistry } from "@/engine/types";
import { colorHuntModule, type HuntState } from "@/games/color-hunt/module";
import { matches, type HuntView } from "@/games/color-hunt/protocol";

const registry: GameRegistry = { get: (id) => (id === "color-hunt" ? colorHuntModule : undefined) };
const noop = { onStateChange: () => {}, onGameEvents: () => {}, onReaction: () => {} };

function room() {
  const cfg = colorHuntModule.createConfig("normal", { rounds: 2 });
  if (!cfg.ok) throw new Error(cfg.error);
  const r = new Room("HUNT", registry, { setupType: "tv", difficulty: "normal", playlist: ["color-hunt"], configs: { "color-hunt": cfg.config } }, noop);
  const ids = Object.fromEntries(
    (
      [
        ["mum", "adult"],
        ["ada", "little"],
        ["tobi", "junior"],
      ] as const
    ).map(([name, age]) => {
      const j = r.joinPlayer({ socketId: name, name, ageGroup: age });
      if (!j.ok) throw new Error(j.error);
      return [name, j.player.id];
    })
  );
  r.startGame("mum");
  r.skipIntro("mum");
  return { r, ids };
}

const st = (r: Room) => r.gameState as HuntState;
const viewOf = (r: Room, socket?: string) => r.toSnapshot(socket ? r.deviceBySocket(socket)!.id : undefined).game as HuntView;
const tapAll = (r: Room, socket: string, id: string) => {
  const g = st(r).grids[id];
  g.tiles.forEach((t, i) => matches(t, g.rule) && r.playerAction(socket, { type: "tap", index: i }));
};

describe("Color & Shape Hunt", () => {
  beforeEach(() => vi.useFakeTimers({ now: 3_000_000 }));
  afterEach(() => vi.useRealTimers());

  it("gives each player their own grid and an age-sized rule", () => {
    const { r, ids } = room();
    const grids = st(r).grids;
    expect(grids[ids.ada].side).toBe(3);
    expect(grids[ids.tobi].side).toBe(4);
    expect(grids[ids.mum].side).toBe(4);
    // Little and Junior get single rules; grown-ups combined ones
    expect(Object.keys(grids[ids.ada].rule)).toHaveLength(1);
    expect(Object.keys(grids[ids.tobi].rule)).toHaveLength(1);
    expect(grids[ids.mum].rule.colour && grids[ids.mum].rule.shape).toBeTruthy();
    for (const g of Object.values(grids)) {
      expect(g.tiles.filter((t) => matches(t, g.rule))).toHaveLength(g.targets);
      expect(g.targets).toBeGreaterThanOrEqual(2);
    }
    // A phone sees only its own grid; the TV sees progress, never grids
    expect(Object.keys(viewOf(r, "ada").myGrids)).toEqual([ids.ada]);
    expect(viewOf(r).myGrids).toEqual({});
  });

  it("scores tiles, finish order and wrong taps (no penalty for little ones), and ends when everyone's done", () => {
    const { r, ids } = room();
    const wrongIndex = (id: string) => st(r).grids[id].tiles.findIndex((t) => !matches(t, st(r).grids[id].rule));
    r.playerAction("tobi", { type: "tap", index: wrongIndex(ids.tobi) });
    r.playerAction("mum", { type: "tap", index: wrongIndex(ids.mum) });
    tapAll(r, "tobi", ids.tobi);
    tapAll(r, "mum", ids.mum);
    expect(st(r).phase).toBe("hunt");
    tapAll(r, "ada", ids.ada);
    expect(st(r).phase).toBe("reveal");

    const res = viewOf(r).results!;
    const targets = (id: string) => st(r).grids[id].targets;
    expect(res[ids.tobi]).toMatchObject({ bonus: 5, wrong: 1, points: targets(ids.tobi) * 2 + 5 });
    expect(res[ids.mum]).toMatchObject({ bonus: 3, wrong: 1, points: targets(ids.mum) * 2 + 3 - 1 });
    expect(res[ids.ada]).toMatchObject({ bonus: 1, points: targets(ids.ada) * 2 + 1 });

    vi.advanceTimersByTime(5100);
    expect(st(r).phase).toBe("hunt");
    expect(st(r).round).toBe(1);
    vi.advanceTimersByTime(20_100 + 5100);
    expect(r.phase).toBe("GAME_OVER");
    expect(new Set(r.awards.map((a) => a.playerId)).size).toBe(3);
  });

  it("lets a player stop early with what they've found (no finish bonus)", () => {
    const { r, ids } = room();
    const g = st(r).grids[ids.mum];
    const first = g.tiles.findIndex((t) => matches(t, g.rule));
    r.playerAction("mum", { type: "tap", index: first });
    r.playerAction("mum", { type: "done" });
    expect(viewOf(r, "mum").myGrids[ids.mum]).toMatchObject({ finished: true, stopped: true });
    // Taps after stopping don't count
    r.playerAction("mum", { type: "tap", index: g.tiles.findIndex((t, i) => i !== first && matches(t, g.rule)) });
    r.playerAction("ada", { type: "done" });
    r.playerAction("tobi", { type: "done" });
    expect(st(r).phase).toBe("reveal");
    expect(viewOf(r).results![ids.mum]).toMatchObject({ correct: 1, bonus: 0, points: 2 });
  });

  it("on one device, the clock or 'I'm done' ends a go, and the next player sees how it went", () => {
    const created = createLocalRoom(registry, { difficulty: "normal", playlist: ["color-hunt"], configs: { "color-hunt": { rounds: 2 } } }, [{ name: "Mum" }, { name: "Tobi", ageGroup: "junior" }], noop);
    if (!created.ok) throw new Error(created.error);
    const lr = created.room;
    const [mum, tobi] = lr.players;
    lr.startGame(LOCAL_DEVICE);
    lr.skipIntro(LOCAL_DEVICE);
    expect(lr.handoffTo).toBeNull(); // Mum started it, so she's holding the device
    const g = st(lr).grids[mum.id];
    lr.playerAction(LOCAL_DEVICE, { type: "tap", index: g.tiles.findIndex((t) => matches(t, g.rule)) });
    // Mum's time runs out: the device goes to Tobi, with Mum's result to show
    vi.advanceTimersByTime(20_100);
    expect(lr.handoffTo).toBe(tobi.id);
    expect(lr.toSnapshot().lastTurn).toMatchObject({ playerId: mum.id, title: `Found 1 of ${g.targets}`, points: 2 });
    lr.ready(LOCAL_DEVICE);
    lr.playerAction(LOCAL_DEVICE, { type: "done" });
    expect(st(lr).phase).toBe("reveal");
    lr.clearTimers();
  });
});
