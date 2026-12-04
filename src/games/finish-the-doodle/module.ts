import { z } from "zod";
import { DOODLE_PROMPTS } from "@/content";
import type {
  ActionContext,
  Award,
  GameContext,
  GameModule,
  ModuleResult,
  Placement,
  Preset,
  PresetChoice,
} from "@/engine/types";
import { award, nextAnswerer, roundPlayersFrom, type RoundPlayer } from "../shared/answer-round";
import { Rng } from "../shared/random";
import { createDoodleConfig, updateDoodleConfig, type DoodleConfig } from "./config";
import {
  AWARDS,
  BRAVE_ARTIST,
  DrawingSchema,
  type AwardId,
  type DoodleAction,
  type DoodleEntry,
  type DoodleHostCommand,
  type DoodleView,
  type Stroke,
} from "./protocol";

/** Grace after the draw timer for phones to send what they have */
const SUBMIT_GRACE_MS = 2500;

export interface DoodleState {
  config: DoodleConfig;
  local: boolean;
  players: RoundPlayer[];
  promptId: string;
  phase: "draw" | "gallery" | "awards" | "finished";
  phaseEndsAt: number;
  drawings: Record<string, Stroke[]>;
  /** Players whose drawing time ran out on one device */
  skipped: string[];
  turn: string | null;
  hidden: string[];
  /** Gallery order: players with a drawing */
  order: string[];
  shown: number;
  /** awarderId → (awardId → ownerId) */
  given: Record<string, Partial<Record<AwardId, string>>>;
  doneAwarding: string[];
}

const ActionSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("submit"), strokes: DrawingSchema }),
  z.object({ type: z.literal("award"), awardId: z.enum(AWARDS.map((a) => a.id) as [AwardId, ...AwardId[]]), ownerId: z.string().max(40) }),
  z.object({ type: z.literal("doneAwarding") }),
]) satisfies z.ZodType<DoodleAction>;

const HostSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("hide"), ownerId: z.string().max(40), hidden: z.boolean() }),
  z.object({ type: z.literal("next") }),
]) satisfies z.ZodType<DoodleHostCommand>;

const prompt = (id: string) => DOODLE_PROMPTS.find((p) => p.id === id)!;

/** The drawings that get shown (and can win awards): drawn on, and not hidden by the host. */
function visible(state: DoodleState): string[] {
  return state.order.filter((id) => !state.hidden.includes(id));
}

/** One device: the device is the only awarder. Phones: everyone who drew something awards. */
function awarders(state: DoodleState): string[] {
  if (state.local) return state.players.length ? [state.players[0].id] : [];
  return state.players.map((p) => p.id);
}

function tokensFor(state: DoodleState, awarderId: string): number {
  const others = visible(state).filter((id) => state.local || id !== awarderId).length;
  return state.local ? Math.min(AWARDS.length, others) : Math.min(2, others);
}

function toGallery(state: DoodleState, now: number): DoodleState {
  const order = state.players.map((p) => p.id).filter((id) => (state.drawings[id]?.length ?? 0) > 0);
  const next: DoodleState = { ...state, phase: "gallery", turn: null, order, shown: 0 };
  if (visible(next).length === 0) return { ...next, phase: "finished" };
  return showNext({ ...next, shown: 0 }, now, true);
}

/** Show the next visible drawing on the TV, or move to the awards. */
function showNext(state: DoodleState, now: number, first = false): DoodleState {
  const vis = visible(state);
  const shown = first ? 1 : state.shown + 1;
  if (shown > vis.length) return toAwards(state, now);
  return { ...state, phase: "gallery", shown, phaseEndsAt: now + state.config.gallerySeconds * 1000 };
}

function toAwards(state: DoodleState, now: number): DoodleState {
  const vis = visible(state);
  if (vis.length === 0) return { ...state, phase: "finished" };
  return { ...state, phase: "awards", turn: null, phaseEndsAt: now + state.config.awardSeconds * 1000 };
}

function afterLocalDraw(state: DoodleState, now: number): DoodleState {
  const turn = nextAnswerer(state.players, (id) => id in state.drawings || state.skipped.includes(id));
  if (!turn) return toGallery(state, now);
  return { ...state, turn, phaseEndsAt: now + state.config.drawSeconds * 1000 };
}

/** Every award each drawing received, with Brave Artist for any drawing left without one. */
function received(state: DoodleState): Record<string, string[]> {
  const out: Record<string, string[]> = Object.fromEntries(visible(state).map((id) => [id, [] as string[]]));
  for (const given of Object.values(state.given)) {
    for (const [awardId, ownerId] of Object.entries(given)) if (ownerId && out[ownerId]) out[ownerId].push(awardId);
  }
  if (state.phase === "finished") {
    for (const id of Object.keys(out)) if (out[id].length === 0) out[id].push(BRAVE_ARTIST.id);
  }
  return out;
}

export class FinishTheDoodleModule implements GameModule<DoodleConfig, DoodleState, DoodleView> {
  readonly id = "finish-the-doodle";
  readonly title = "Finish the Doodle";
  readonly accent = "finish-the-doodle" as const;
  readonly minAge = "little" as const;
  readonly pattern = "createRevealAward" as const;

  createConfig(preset: Preset, overrides: unknown) {
    return createDoodleConfig(preset, overrides);
  }

  updateConfig(current: DoodleConfig, overrides: unknown, preset?: PresetChoice) {
    return updateDoodleConfig(current, overrides, preset);
  }

  create(config: DoodleConfig, ctx: GameContext & { seed: number }): DoodleState {
    const rng = new Rng(ctx.seed);
    const pool = DOODLE_PROMPTS.filter((p) => p.level <= config.level);
    const players = roundPlayersFrom(ctx.seats);
    const local = ctx.setupType === "local";
    const turn = local ? nextAnswerer(players, () => false) : null;
    return {
      config,
      local,
      players,
      promptId: rng.pick(pool).id,
      phase: "draw",
      phaseEndsAt: ctx.now + config.drawSeconds * 1000 + (local ? 0 : SUBMIT_GRACE_MS),
      drawings: {},
      skipped: [],
      turn,
      hidden: [],
      order: [],
      shown: 0,
      given: {},
      doneAwarding: [],
    };
  }

  onAction(state: DoodleState, actorId: string, raw: unknown, ctx: ActionContext): ModuleResult<DoodleState> {
    const parsed = ActionSchema.safeParse(raw);
    if (!parsed.success) return { ok: false, reason: "badAction", message: "That drawing couldn't be sent." };
    const action = parsed.data;

    if (action.type === "submit") {
      if (state.phase !== "draw") return { ok: false, reason: "notNow", message: "Drawing time is over." };
      if (state.local && state.turn !== actorId) return { ok: false, reason: "notYourTurn", message: "It's someone else's go." };
      if (actorId in state.drawings) return { ok: false, reason: "already", message: "You've already sent your drawing." };
      const next = { ...state, drawings: { ...state.drawings, [actorId]: action.strokes } };
      if (state.local) return { ok: true, state: afterLocalDraw(next, ctx.now) };
      const all = state.players.every((p) => p.id in next.drawings);
      return { ok: true, state: all ? toGallery(next, ctx.now) : next };
    }

    if (state.phase !== "awards") return { ok: false, reason: "notNow", message: "Awards come after the gallery." };
    if (!awarders(state).includes(actorId)) return { ok: false, reason: "notAwarder", message: "The device gives the awards." };
    if (state.doneAwarding.includes(actorId)) return { ok: false, reason: "done", message: "You've finished giving awards." };

    if (action.type === "doneAwarding") {
      const doneAwarding = [...state.doneAwarding, actorId];
      const next = { ...state, doneAwarding };
      const all = awarders(state).every((id) => doneAwarding.includes(id));
      return { ok: true, state: all ? { ...next, phase: "finished" } : next };
    }

    if (!visible(state).includes(action.ownerId)) return { ok: false, reason: "badDrawing", message: "Pick one of the drawings." };
    if (!state.local && action.ownerId === actorId) return { ok: false, reason: "ownDrawing", message: "You can't award your own drawing." };
    const mine = { ...(state.given[actorId] ?? {}) };
    if (mine[action.awardId] === action.ownerId) {
      delete mine[action.awardId]; // tap again to take it back
    } else {
      const used = Object.keys(mine).filter((k) => k !== action.awardId).length;
      if (used >= tokensFor(state, actorId)) {
        return { ok: false, reason: "noTokens", message: `You can give ${tokensFor(state, actorId)} awards. Take one back to move it.` };
      }
      mine[action.awardId] = action.ownerId;
    }
    return { ok: true, state: { ...state, given: { ...state.given, [actorId]: mine } } };
  }

  onHost(state: DoodleState, raw: unknown, ctx: GameContext): ModuleResult<DoodleState> {
    const parsed = HostSchema.safeParse(raw);
    if (!parsed.success) return { ok: false, reason: "badCommand", message: "That command isn't understood." };
    const cmd = parsed.data;
    if (cmd.type === "hide") {
      if (state.phase !== "gallery" && state.phase !== "draw") {
        return { ok: false, reason: "notNow", message: "Hide drawings before they're shown." };
      }
      const vis = visible(state);
      const alreadyShown = state.phase === "gallery" && vis.indexOf(cmd.ownerId) !== -1 && vis.indexOf(cmd.ownerId) < state.shown - 1;
      if (alreadyShown) return { ok: false, reason: "shown", message: "That one has already been shown." };
      const hidden = cmd.hidden ? [...new Set([...state.hidden, cmd.ownerId])] : state.hidden.filter((id) => id !== cmd.ownerId);
      const next = { ...state, hidden };
      // Hiding the drawing on screen right now moves straight to the next one
      if (state.phase === "gallery" && cmd.hidden && vis[state.shown - 1] === cmd.ownerId) {
        return { ok: true, state: showNext({ ...next, shown: state.shown - 1 }, ctx.now) };
      }
      return { ok: true, state: next };
    }
    if (state.phase === "gallery") return { ok: true, state: showNext(state, ctx.now) };
    if (state.phase === "awards") return { ok: true, state: { ...state, phase: "finished" } };
    return { ok: false, reason: "notNow", message: "Nothing to move on from yet." };
  }

  onTimer(state: DoodleState, ctx: GameContext): ModuleResult<DoodleState> {
    switch (state.phase) {
      case "draw":
        if (state.local && state.turn) {
          return { ok: true, state: afterLocalDraw({ ...state, skipped: [...state.skipped, state.turn] }, ctx.now) };
        }
        return { ok: true, state: toGallery(state, ctx.now) };
      case "gallery":
        return { ok: true, state: showNext(state, ctx.now) };
      case "awards":
        return { ok: true, state: { ...state, phase: "finished" } };
      default:
        return { ok: false, reason: "finished", message: "The game is over." };
    }
  }

  nextDeadline(state: DoodleState): number | null {
    return state.phase === "finished" ? null : state.phaseEndsAt;
  }

  playerView(state: DoodleState, ids: readonly string[], device: { isHost: boolean }): DoodleView {
    const p = prompt(state.promptId);
    const vis = visible(state);
    const got = received(state);
    const entry = (id: string): DoodleEntry => ({ ownerId: id, strokes: state.drawings[id] ?? [], awards: got[id] ?? [] });
    const inGalleryOrLater = state.phase !== "draw";
    const awarderHere = ids.find((id) => awarders(state).includes(id));
    return {
      phase: state.phase,
      // Phones show the drawing clock without the hidden grace period
      phaseEndsAt: state.phase === "finished" ? null : state.phase === "draw" && !state.local ? state.phaseEndsAt - SUBMIT_GRACE_MS : state.phaseEndsAt,
      prompt: { text: p.prompt, icon: p.icon, outline: p.outline },
      submittedIds: Object.keys(state.drawings),
      turn: state.turn,
      current: state.phase === "gallery" && state.shown > 0 ? entry(vis[state.shown - 1]) : null,
      shown: state.shown,
      total: inGalleryOrLater ? vis.length : 0,
      upcoming:
        device.isHost && state.phase === "gallery"
          ? state.order
              .filter((id) => !vis.slice(0, state.shown).includes(id))
              .map((id) => ({ ownerId: id, strokes: state.drawings[id] ?? [], hidden: state.hidden.includes(id) }))
          : [],
      entries: state.phase === "awards" || state.phase === "finished" ? vis.map(entry) : [],
      myGiven: Object.fromEntries(
        ids.filter((id) => state.given[id]).map((id) => [id, state.given[id] as Record<string, string>])
      ),
      tokens: awarderHere ? tokensFor(state, awarderHere) : 0,
      doneIds: state.doneAwarding,
      players: state.players.map(({ id, name, avatar, ageGroup }) => ({ id, name, avatar, ageGroup })),
    };
  }

  publicView(state: DoodleState): DoodleView {
    return this.playerView(state, [], { isHost: false });
  }

  isFinished(state: DoodleState): boolean {
    return state.phase === "finished";
  }

  /** Awards only: every artist gets the same session points. */
  placements(state: DoodleState): Placement[] {
    return state.players.map((p) => ({ playerId: p.id, rank: 1 }));
  }

  awards(state: DoodleState): Award[] {
    const got = received({ ...state, phase: "finished" });
    return state.players.map((p) => {
      const list = got[p.id];
      if (!list) return award(p, "never-gave-up", "Never Gave Up", "Picked up the crayons", "Next time!");
      const counts = new Map<string, number>();
      for (const id of list) counts.set(id, (counts.get(id) ?? 0) + 1);
      const [topId, n] = [...counts.entries()].sort((a, b) => b[1] - a[1])[0];
      const def = [...AWARDS, BRAVE_ARTIST].find((a) => a.id === topId)!;
      return award(p, def.id, def.title, "For their drawing", n > 1 ? `${def.icon} ×${n}` : def.icon);
    });
  }

  /** Draw → gallery → awards → done */
  progress(state: DoodleState) {
    return { done: ["draw", "gallery", "awards", "finished"].indexOf(state.phase), total: 3 };
  }

  renamePlayer(state: DoodleState, playerId: string, name: string): DoodleState {
    return { ...state, players: state.players.map((p) => (p.id === playerId ? { ...p, name } : p)) };
  }

  playerOnTurn(state: DoodleState): string | null {
    return state.local && state.phase === "draw" ? state.turn : null;
  }

  resume(state: DoodleState, pausedAt: number, now: number): DoodleState {
    return { ...state, phaseEndsAt: state.phaseEndsAt + Math.max(0, now - pausedAt) };
  }
}

export const finishTheDoodleModule = new FinishTheDoodleModule();
