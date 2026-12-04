import { z } from "zod";
import type {
  ActionContext,
  AgeGroup,
  Award,
  GameContext,
  GameModule,
  ModuleResult,
  Placement,
  Preset,
  PresetChoice,
  TurnSummary,
} from "@/engine/types";
import { award, nextAnswerer, placementsByScore, roundPlayersFrom, withEveryoneAwarded, type RoundPlayer } from "../shared/answer-round";
import { Rng } from "../shared/random";
import {
  createHuntConfig,
  HUNT_COLOURS,
  HUNT_SHAPES,
  updateHuntConfig,
  type HuntColour,
  type HuntConfig,
  type HuntShape,
} from "./config";
import { matches, type HuntAction, type HuntGridView, type HuntHostCommand, type HuntRule, type HuntTile, type HuntView } from "./protocol";

interface Grid {
  rule: HuntRule;
  side: number;
  tiles: HuntTile[];
  found: number[];
  wrong: number[];
  targets: number;
  penalty: boolean;
  finishedAt: number | null;
  finishOrder: number | null;
  /** Tapped "I'm done" before finding them all */
  stopped: boolean;
}

interface RoundResult {
  points: number;
  correct: number;
  wrong: number;
  bonus: number;
  /** ms from start to finding every tile */
  finishMs: number | null;
}

export interface HuntState {
  config: HuntConfig;
  local: boolean;
  players: RoundPlayer[];
  round: number;
  phase: "hunt" | "reveal" | "finished";
  phaseStartedAt: number;
  phaseEndsAt: number;
  grids: Record<string, Grid>;
  finishers: number;
  turn: string | null;
  skipped: string[];
  done: string[];
  history: Array<Record<string, RoundResult>>;
  rng: number;
  /** How the last go went (one device), shown on the handoff screen */
  lastTurn: TurnSummary | null;
  turnSeq: number;
}

const ActionSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("tap"), index: z.number().int().min(0).max(24) }),
  z.object({ type: z.literal("done") }),
]) satisfies z.ZodType<HuntAction>;
const HostSchema = z.object({ type: z.literal("next") }) satisfies z.ZodType<HuntHostCommand>;

const FINISH_BONUS = [5, 3, 1];
const young = (age: AgeGroup) => age === "little" || age === "junior";

/** Each age group's rule this round, from one target colour and shape. */
function ruleFor(age: AgeGroup, colour: HuntColour, shape: HuntShape, round: number, config: HuntConfig): HuntRule {
  const preferShape = config.colourBlind || round % 2 === 1;
  if (young(age) || !config.combined) {
    // Alternate colour and shape rounds; Juniors get the other one from Little for variety
    const shapeRound = age === "junior" && !config.colourBlind ? !preferShape : preferShape;
    return shapeRound ? { shape } : { colour };
  }
  return config.colourBlind ? { shape } : { colour, shape };
}

/** A fresh grid with 2–5 matches; combined rules get lookalike distractors. */
function buildGrid(rng: Rng, rule: HuntRule, side: number, age: AgeGroup): Omit<Grid, "found" | "wrong" | "finishedAt" | "finishOrder" | "stopped"> {
  const size = side * side;
  const [min, max] = age === "little" ? [2, 3] : age === "junior" ? [3, 4] : [2, 5];
  const targets = min + rng.int(max - min + 1);
  const tiles: HuntTile[] = [];
  const randomTile = (): HuntTile => ({ colour: rng.pick(HUNT_COLOURS), shape: rng.pick(HUNT_SHAPES) });
  for (let i = 0; i < targets; i++) {
    tiles.push({ colour: rule.colour ?? rng.pick(HUNT_COLOURS), shape: rule.shape ?? rng.pick(HUNT_SHAPES) });
  }
  while (tiles.length < size) {
    let tile = randomTile();
    // Half the distractors share one feature with the rule, so it takes a careful look
    if (rule.colour && rule.shape && rng.next() < 0.5) {
      tile = rng.next() < 0.5 ? { colour: rule.colour, shape: tile.shape } : { colour: tile.colour, shape: rule.shape };
    }
    if (!matches(tile, rule)) tiles.push(tile);
  }
  return { rule, side, tiles: rng.shuffle(tiles), targets, penalty: !young(age) };
}

function startRound(state: HuntState, now: number): HuntState {
  const rng = new Rng(state.rng);
  const colour = rng.pick(HUNT_COLOURS);
  const shape = rng.pick(HUNT_SHAPES);
  const grids: Record<string, Grid> = {};
  for (const p of state.players) {
    const side = p.ageGroup === "little" ? 3 : p.ageGroup === "junior" ? 4 : state.config.grid;
    const rule = ruleFor(p.ageGroup, colour, shape, state.round, state.config);
    grids[p.id] = { ...buildGrid(rng, rule, side, p.ageGroup), found: [], wrong: [], finishedAt: null, finishOrder: null, stopped: false };
  }
  const base: HuntState = {
    ...state,
    phase: "hunt",
    grids,
    finishers: 0,
    skipped: [],
    done: [],
    rng: rng.state,
    phaseStartedAt: now,
    phaseEndsAt: now + state.config.roundSeconds * 1000,
  };
  return { ...base, turn: state.local ? nextAnswerer(state.players, () => false) : null };
}

function score(grid: Grid): RoundResult {
  const bonus = grid.finishOrder !== null ? FINISH_BONUS[grid.finishOrder] ?? 0 : 0;
  const wrongCost = grid.penalty ? grid.wrong.length : 0;
  return {
    correct: grid.found.length,
    wrong: grid.wrong.length,
    bonus,
    points: Math.max(0, grid.found.length * 2 + bonus - wrongCost),
    finishMs: null,
  };
}

function toReveal(state: HuntState, now: number): HuntState {
  const results: Record<string, RoundResult> = {};
  for (const p of state.players) {
    const g = state.grids[p.id];
    results[p.id] = { ...score(g), finishMs: g.finishedAt };
  }
  return {
    ...state,
    phase: "reveal",
    turn: null,
    phaseStartedAt: now,
    phaseEndsAt: now + state.config.revealSeconds * 1000,
    history: [...state.history, results],
    players: state.players.map((p) => ({ ...p, score: p.score + results[p.id].points })),
  };
}

/** One device: say how the go went before the device is passed on. */
function summarizeTurn(state: HuntState, playerId: string): Pick<HuntState, "lastTurn" | "turnSeq"> {
  const g = state.grids[playerId];
  const r = score(g);
  const seq = state.turnSeq + 1;
  const all = g.found.length === g.targets;
  const detail = [r.bonus ? `+${r.bonus} finish bonus` : "", g.wrong.length ? `${g.wrong.length} wrong` : "", !all && !g.stopped ? "time ran out" : ""]
    .filter(Boolean)
    .join(" · ");
  return {
    turnSeq: seq,
    lastTurn: {
      id: `h${seq}`,
      playerId,
      title: all ? `Found all ${g.targets}!` : `Found ${g.found.length} of ${g.targets}`,
      detail: detail || undefined,
      points: r.points,
      outcome: all ? "good" : "miss",
    },
  };
}

function afterLocalTurn(state: HuntState, now: number): HuntState {
  if (state.turn) state = { ...state, ...summarizeTurn(state, state.turn) };
  const turn = nextAnswerer(state.players, (id) => state.done.includes(id) || state.skipped.includes(id));
  if (!turn) return toReveal(state, now);
  return { ...state, turn, phaseStartedAt: now, phaseEndsAt: now + state.config.roundSeconds * 1000 };
}

function advanceFromReveal(state: HuntState, now: number): HuntState {
  if (state.round + 1 >= state.config.rounds) return { ...state, phase: "finished", turn: null };
  return startRound({ ...state, round: state.round + 1 }, now);
}

function gridView(g: Grid): HuntGridView {
  const { rule, side, tiles, found, wrong, targets, penalty, stopped } = g;
  return { rule, side, tiles, found, wrong, targets, penalty, stopped, finished: g.finishOrder !== null || stopped || found.length === targets };
}

export class ColorHuntModule implements GameModule<HuntConfig, HuntState, HuntView> {
  readonly id = "color-hunt";
  readonly title = "Color & Shape Hunt";
  readonly accent = "color-hunt" as const;
  readonly minAge = "little" as const;
  readonly pattern = "simultaneous" as const;

  createConfig(preset: Preset, overrides: unknown) {
    return createHuntConfig(preset, overrides);
  }

  updateConfig(current: HuntConfig, overrides: unknown, preset?: PresetChoice) {
    return updateHuntConfig(current, overrides, preset);
  }

  create(config: HuntConfig, ctx: GameContext & { seed: number }): HuntState {
    const base: HuntState = {
      config,
      local: ctx.setupType === "local",
      players: roundPlayersFrom(ctx.seats),
      round: 0,
      phase: "hunt",
      phaseStartedAt: ctx.now,
      phaseEndsAt: ctx.now,
      grids: {},
      finishers: 0,
      turn: null,
      skipped: [],
      done: [],
      history: [],
      rng: ctx.seed,
      lastTurn: null,
      turnSeq: 0,
    };
    return startRound(base, ctx.now);
  }

  onAction(state: HuntState, actorId: string, raw: unknown, ctx: ActionContext): ModuleResult<HuntState> {
    const parsed = ActionSchema.safeParse(raw);
    if (!parsed.success) return { ok: false, reason: "badAction", message: "That move isn't understood." };
    if (state.phase !== "hunt") return { ok: false, reason: "notNow", message: "Wait for the next round." };
    if (state.local && state.turn !== actorId) return { ok: false, reason: "notYourTurn", message: "It's someone else's go." };
    const grid = state.grids[actorId];
    if (!grid) return { ok: false, reason: "badTile", message: "You aren't hunting this round." };
    const finishedAlready = grid.finishOrder !== null || grid.stopped;

    // "I'm done": stop now and keep what was found (no finish bonus)
    if (parsed.data.type === "done") {
      if (finishedAlready) return { ok: true, state };
      const updated: HuntState = { ...state, grids: { ...state.grids, [actorId]: { ...grid, stopped: true } } };
      if (state.local) return { ok: true, state: afterLocalTurn({ ...updated, done: [...updated.done, actorId] }, ctx.now) };
      const allDone = state.players.every((p) => updated.grids[p.id].finishOrder !== null || updated.grids[p.id].stopped);
      return { ok: true, state: allDone ? toReveal(updated, ctx.now) : updated };
    }
    if (finishedAlready) return { ok: true, state };
    const { index } = parsed.data;
    if (index >= grid.tiles.length) return { ok: false, reason: "badTile", message: "Tap a tile on your grid." };
    if (grid.found.includes(index) || grid.wrong.includes(index)) {
      return { ok: true, state };
    }

    const hit = matches(grid.tiles[index], grid.rule);
    const next: Grid = hit ? { ...grid, found: [...grid.found, index] } : { ...grid, wrong: [...grid.wrong, index] };
    let finishers = state.finishers;
    if (hit && next.found.length === next.targets) {
      next.finishedAt = Math.max(0, ctx.now - state.phaseStartedAt);
      next.finishOrder = finishers;
      finishers += 1;
    }
    let updated: HuntState = { ...state, finishers, grids: { ...state.grids, [actorId]: next } };
    const finished = next.finishOrder !== null;

    if (state.local) {
      return { ok: true, state: finished ? afterLocalTurn({ ...updated, done: [...updated.done, actorId] }, ctx.now) : updated };
    }
    if (state.players.every((p) => updated.grids[p.id].finishOrder !== null || updated.grids[p.id].stopped)) {
      updated = toReveal(updated, ctx.now);
    }
    return { ok: true, state: updated };
  }

  onHost(state: HuntState, raw: unknown, ctx: GameContext): ModuleResult<HuntState> {
    if (!HostSchema.safeParse(raw).success) return { ok: false, reason: "badCommand", message: "That command isn't understood." };
    if (state.phase !== "reveal") return { ok: false, reason: "notNow", message: "You can move on after the round." };
    return { ok: true, state: advanceFromReveal(state, ctx.now) };
  }

  onTimer(state: HuntState, ctx: GameContext): ModuleResult<HuntState> {
    if (state.phase === "hunt") {
      if (state.local && state.turn) {
        return { ok: true, state: afterLocalTurn({ ...state, skipped: [...state.skipped, state.turn] }, ctx.now) };
      }
      return { ok: true, state: toReveal(state, ctx.now) };
    }
    if (state.phase === "reveal") return { ok: true, state: advanceFromReveal(state, ctx.now) };
    return { ok: false, reason: "finished", message: "The game is over." };
  }

  nextDeadline(state: HuntState): number | null {
    return state.phase === "finished" ? null : state.phaseEndsAt;
  }

  private view(state: HuntState, ids: readonly string[]): HuntView {
    const last = state.history[state.history.length - 1];
    return {
      phase: state.phase,
      round: Math.min(state.round + 1, state.config.rounds),
      totalRounds: state.config.rounds,
      phaseEndsAt: state.phase === "finished" ? null : state.phaseEndsAt,
      rules: Object.fromEntries(state.players.map((p) => [p.id, state.grids[p.id]?.rule ?? {}])),
      progress: Object.fromEntries(
        state.players.map((p) => {
          const g = state.grids[p.id];
          return [p.id, { found: g?.found.length ?? 0, targets: g?.targets ?? 0, finishOrder: g?.finishOrder ?? null }];
        })
      ),
      myGrids: Object.fromEntries(ids.filter((id) => state.grids[id]).map((id) => [id, gridView(state.grids[id])])),
      turn: state.turn,
      players: state.players.map(({ id, name, avatar, ageGroup, score }) => ({ id, name, avatar, ageGroup, score })),
      results:
        state.phase === "hunt" || !last
          ? null
          : Object.fromEntries(Object.entries(last).map(([id, r]) => [id, { points: r.points, correct: r.correct, wrong: r.wrong, bonus: r.bonus }])),
    };
  }

  publicView(state: HuntState): HuntView {
    return this.view(state, []);
  }

  playerView(state: HuntState, playerIds: readonly string[]): HuntView {
    return this.view(state, playerIds);
  }

  isFinished(state: HuntState): boolean {
    return state.phase === "finished";
  }

  placements(state: HuntState): Placement[] {
    return placementsByScore(state.players);
  }

  awards(state: HuntState): Award[] {
    const stats = new Map(state.players.map((p) => [p.id, { correct: 0, fastest: Infinity, perfect: 0, played: 0 }]));
    for (const round of state.history) {
      for (const [id, r] of Object.entries(round)) {
        const s = stats.get(id)!;
        s.correct += r.correct;
        if (r.correct > 0 || r.wrong > 0) s.played += 1;
        if (r.finishMs !== null) {
          s.fastest = Math.min(s.fastest, r.finishMs);
          if (r.wrong === 0) s.perfect += 1;
        }
      }
    }
    const byId = new Map(state.players.map((p) => [p.id, p]));
    const ids = [...stats.keys()];
    const special: Award[] = [];
    const eagle = ids.filter((id) => stats.get(id)!.correct > 0).sort((a, b) => stats.get(b)!.correct - stats.get(a)!.correct)[0];
    if (eagle) special.push(award(byId.get(eagle)!, "eagle-eye", "Eagle Eye", "Found the most tiles", `${stats.get(eagle)!.correct} tiles`));
    const lightning = ids
      .filter((id) => id !== eagle && Number.isFinite(stats.get(id)!.fastest))
      .sort((a, b) => stats.get(a)!.fastest - stats.get(b)!.fastest)[0];
    if (lightning) {
      special.push(award(byId.get(lightning)!, "lightning-fingers", "Lightning Fingers", "Fastest to find them all", `${(stats.get(lightning)!.fastest / 1000).toFixed(1)} s`));
    }
    const perfect = ids
      .filter((id) => id !== eagle && id !== lightning && stats.get(id)!.perfect > 0)
      .sort((a, b) => stats.get(b)!.perfect - stats.get(a)!.perfect)[0];
    if (perfect) {
      special.push(award(byId.get(perfect)!, "perfect-round", "Perfect Round", "Found every tile without a wrong tap", `${stats.get(perfect)!.perfect} perfect`));
    }
    return withEveryoneAwarded(special, state.players, (id) => stats.get(id)!.played === state.history.length);
  }

  renamePlayer(state: HuntState, playerId: string, name: string): HuntState {
    return { ...state, players: state.players.map((p) => (p.id === playerId ? { ...p, name } : p)) };
  }

  progress(state: HuntState) {
    return { done: state.phase === "finished" ? state.config.rounds : state.round, total: state.config.rounds };
  }

  lastTurn(state: HuntState): TurnSummary | null {
    return state.local ? state.lastTurn : null;
  }

  playerOnTurn(state: HuntState): string | null {
    return state.local ? state.turn : null;
  }

  resume(state: HuntState, pausedAt: number, now: number): HuntState {
    const stopped = Math.max(0, now - pausedAt);
    return { ...state, phaseStartedAt: state.phaseStartedAt + stopped, phaseEndsAt: state.phaseEndsAt + stopped };
  }
}

export const colorHuntModule = new ColorHuntModule();
