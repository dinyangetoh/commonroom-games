import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DOODLE_PROMPTS } from "@/content";
import { createLocalRoom, LOCAL_DEVICE } from "@/engine/local-room";
import { Room } from "@/engine/room";
import type { GameRegistry } from "@/engine/types";
import { finishTheDoodleModule, type DoodleState } from "@/games/finish-the-doodle/module";
import type { DoodleView, Stroke } from "@/games/finish-the-doodle/protocol";

const registry: GameRegistry = { get: (id) => (id === "finish-the-doodle" ? finishTheDoodleModule : undefined) };
const noop = { onStateChange: () => {}, onGameEvents: () => {}, onReaction: () => {} };
const squiggle: Stroke[] = [{ c: 1, w: 12, p: [100, 100, 500, 500, 900, 200] }];

function room() {
  const cfg = finishTheDoodleModule.createConfig("normal", {});
  if (!cfg.ok) throw new Error(cfg.error);
  const r = new Room("DOOD", registry, { setupType: "tv", difficulty: "normal", playlist: ["finish-the-doodle"], configs: { "finish-the-doodle": cfg.config } }, noop);
  const ids: Record<string, string> = {};
  for (const [name, age] of [["mum", "adult"], ["ada", "little"], ["tobi", "junior"]] as const) {
    const j = r.joinPlayer({ socketId: name, name, ageGroup: age });
    if (!j.ok) throw new Error(j.error);
    ids[name] = j.player.id;
  }
  r.startGame("mum");
  r.skipIntro("mum");
  return { r, ids };
}

const st = (r: Room) => r.gameState as DoodleState;
const viewOf = (r: Room, socket?: string) => r.toSnapshot(socket ? r.deviceBySocket(socket)!.id : undefined).game as DoodleView;

describe("Finish the Doodle", () => {
  beforeEach(() => vi.useFakeTimers({ now: 4_000_000 }));
  afterEach(() => vi.useRealTimers());

  it("has outlines and prompts", () => {
    expect(DOODLE_PROMPTS.length).toBeGreaterThanOrEqual(6);
  });

  it("keeps drawings private until the gallery, lets the host hide one, and gives every drawing an award", () => {
    const { r, ids } = room();
    expect(r.playerAction("mum", { type: "submit", strokes: squiggle }).ok).toBe(true);
    expect(r.playerAction("mum", { type: "submit", strokes: squiggle }).ok).toBe(false);
    // Too big a drawing is refused
    expect(r.playerAction("ada", { type: "submit", strokes: [{ c: 0, w: 10, p: Array(9000).fill(1) }] }).ok).toBe(false);
    expect(JSON.stringify(viewOf(r))).not.toContain("900");
    expect(viewOf(r).submittedIds).toEqual([ids.mum]);

    r.playerAction("ada", { type: "submit", strokes: squiggle });
    r.playerAction("tobi", { type: "submit", strokes: squiggle });
    expect(st(r).phase).toBe("gallery");
    expect(viewOf(r).current?.ownerId).toBe(ids.mum);
    expect(viewOf(r).total).toBe(3);
    // Only the host's phone previews what's coming
    expect(viewOf(r, "mum").upcoming.map((u) => u.ownerId)).toEqual([ids.ada, ids.tobi]);
    expect(viewOf(r, "tobi").upcoming).toEqual([]);
    expect(r.hostCommand("mum", { type: "hide", ownerId: ids.tobi, hidden: true }).ok).toBe(true);
    expect(viewOf(r).total).toBe(2);

    vi.advanceTimersByTime(6100);
    expect(viewOf(r).current?.ownerId).toBe(ids.ada);
    vi.advanceTimersByTime(6100);
    expect(st(r).phase).toBe("awards");
    expect(viewOf(r).entries.map((e) => e.ownerId)).toEqual([ids.mum, ids.ada]);

    // Awards: not your own; two each; tap again to take one back
    expect(r.playerAction("ada", { type: "award", awardId: "funniest", ownerId: ids.ada }).ok).toBe(false);
    expect(r.playerAction("tobi", { type: "award", awardId: "funniest", ownerId: ids.mum }).ok).toBe(true);
    expect(r.playerAction("tobi", { type: "award", awardId: "wildest", ownerId: ids.ada }).ok).toBe(true);
    expect(r.playerAction("tobi", { type: "award", awardId: "cutest", ownerId: ids.ada }).ok).toBe(false);
    r.playerAction("tobi", { type: "award", awardId: "wildest", ownerId: ids.ada });
    expect(viewOf(r, "tobi").myGiven[ids.tobi]).toEqual({ funniest: ids.mum });
    for (const s of ["mum", "ada", "tobi"]) r.playerAction(s, { type: "doneAwarding" });
    expect(r.phase).toBe("GAME_OVER");

    // Ada's drawing got nothing, so it's a Brave Artist; Tobi's was hidden: Never Gave Up
    const byPlayer = Object.fromEntries(r.awards.map((a) => [a.playerId, a.id]));
    expect(byPlayer).toEqual({ [ids.mum]: "funniest", [ids.ada]: "brave-artist", [ids.tobi]: "never-gave-up" });
    // Every artist gets the same session points
    expect(new Set(Object.values(r.session.points))).toEqual(new Set([10]));
  });

  it("passes the device round to draw on one device, then the device gives the awards", () => {
    const created = createLocalRoom(registry, { difficulty: "easy", playlist: ["finish-the-doodle"] }, [{ name: "Mum" }, { name: "Ada", ageGroup: "little" }], noop);
    if (!created.ok) throw new Error(created.error);
    const r = created.room;
    const [mum, ada] = r.players;
    r.startGame(LOCAL_DEVICE);
    r.skipIntro(LOCAL_DEVICE);
    expect(r.handoffTo).toBeNull(); // Mum started it, so she's holding the device
    r.playerAction(LOCAL_DEVICE, { type: "submit", strokes: squiggle });
    expect(r.handoffTo).toBe(ada.id);
    r.ready(LOCAL_DEVICE);
    r.playerAction(LOCAL_DEVICE, { type: "submit", strokes: squiggle });
    expect(st(r).phase).toBe("gallery");
    r.hostCommand(LOCAL_DEVICE, { type: "next" });
    r.hostCommand(LOCAL_DEVICE, { type: "next" });
    expect(st(r).phase).toBe("awards");
    expect(r.playerAction(LOCAL_DEVICE, { type: "award", awardId: "cutest", ownerId: ada.id }, mum.id).ok).toBe(true);
    expect(r.playerAction(LOCAL_DEVICE, { type: "award", awardId: "wildest", ownerId: mum.id }, mum.id).ok).toBe(true);
    r.playerAction(LOCAL_DEVICE, { type: "doneAwarding" }, mum.id);
    expect(r.phase).toBe("GAME_OVER");
    r.clearTimers();
  });
});
