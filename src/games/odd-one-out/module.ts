import { z } from "zod";
import { ODD_SETS, type OddSet } from "@/content";
import { AGE_ORDER } from "@/engine/types";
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
import {
  award,
  nextAnswerer,
  placementsByScore,
  roundPlayersFrom,
  speedBonus,
  withEveryoneAwarded,
  type RoundPlayer,
} from "../shared/answer-round";
import { Rng } from "../shared/random";
import { ageAdjust, createOddOneOutConfig, updateOddOneOutConfig, type OddOneOutConfig } from "./config";
import type { OddOneOutAction, OddOneOutHostCommand, OddOneOutView, OddRoundResult } from "./protocol";

interface Answer {
  choiceId: string;
  /** Milliseconds from when this player could first answer */
  ms: number;
}

/** One reveal: a whole round (shared pictures) or one player's go (per turn). */
interface Record_ {
  setId: string;
  playerIds: string[];
  answers: Record<string, Answer>;
  allowed: string[];
  results: Record<string, OddRoundResult>;
}

type Deal = OddOneOutConfig["deal"];
type Player = RoundPlayer & { choices: number; extraSeconds: number };

export interface OddOneOutState {
  config: OddOneOutConfig;
  local: boolean;
  /** The deal actually used: with a TV or phones everyone always shares the pictures */
  deal: Deal;
  players: Player[];
  round: number;
  phase: "question" | "reveal" | "finished";
  /** When the current player (one device) or everyone could start answering */
  phaseStartedAt: number;
  phaseEndsAt: number;
  /** Each player's set this round */
  sets: Record<string, string>;
  /** The shared board (TV order) */
  board: string[];
  /** Each player's own pictures, in their own order */
  choices: Record<string, string[]>;
  answers: Record<string, Answer>;
  skipped: string[];
  turn: string | null;
  allowed: string[];
  reveal: { forPlayer: string | null; showAnswer: boolean } | null;
  history: Record_[];
  /** Sets not dealt yet this game, refilled when they run out */
  pool: string[];
  rng: number;
}

const ActionSchema = z.object({ type: z.literal("answer"), choiceId: z.string().max(40) }) satisfies z.ZodType<OddOneOutAction>;
const HostSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("allow"), choiceId: z.string().max(40), allowed: z.boolean() }),
  z.object({ type: z.literal("next") }),
]) satisfies z.ZodType<OddOneOutHostCommand>;

const setById = new Map(ODD_SETS.map((s) => [s.id, s]));
const getSet = (id: string): OddSet => setById.get(id)!;
/** "Same until someone gets it" reveals a wrong answer only after a short pass-on moment */
const PASS_ON_MS = 3000;

const perTurn = (s: OddOneOutState) => s.local && s.deal !== "same";

function eligibleSets(config: OddOneOutConfig, players: Player[]): OddSet[] {
  const youngest = Math.min(...players.map((p) => AGE_ORDER[p.ageGroup]));
  return ODD_SETS.filter((s) => s.level <= config.level && AGE_ORDER[s.minAge] <= youngest);
}

/** Take the next set, refilling the pool (easiest first) when it runs out. */
function drawSet(state: OddOneOutState, rng: Rng, avoid: readonly string[] = []): { setId: string; pool: string[] } {
  let pool = state.pool;
  if (pool.length === 0) {
    pool = rng
      .shuffle(eligibleSets(state.config, state.players))
      .sort((a, b) => a.level - b.level)
      .map((s) => s.id);
  }
  const pick = pool.find((id) => !avoid.includes(id)) ?? pool[0];
  return { setId: pick, pool: pool.filter((id) => id !== pick) };
}

/** The board for a set: the odd one, arguable alternatives, then other group pictures. */
function boardFor(setId: string, size: number, rng: Rng): string[] {
  const set = getSet(setId);
  const altIds = new Set(set.alternatives.map((a) => a.id));
  const group = rng.shuffle(set.items.filter((id) => id !== set.oddId));
  const ordered = [...group.filter((id) => altIds.has(id)), ...group.filter((id) => !altIds.has(id))];
  return rng.shuffle([set.oddId, ...ordered.slice(0, Math.min(size, set.items.length) - 1)]);
}

/** A player's own pictures from a board: fewer for younger players, in their own order. */
function choicesFor(setId: string, board: string[], player: Player, rng: Rng): string[] {
  const set = getSet(setId);
  const altIds = new Set(set.alternatives.map((a) => a.id));
  const n = Math.min(player.choices, board.length);
  const droppable = board.filter((id) => id !== set.oddId && !altIds.has(id));
  const drop = new Set(droppable.slice(0, board.length - n));
  let mine = board.filter((id) => !drop.has(id));
  if (mine.length > n) mine = [set.oddId, ...mine.filter((id) => id !== set.oddId).slice(0, n - 1)];
  return rng.shuffle(mine);
}

function secondsFor(state: OddOneOutState, ids: readonly string[]): number {
  const extra = Math.max(0, ...state.players.filter((p) => ids.includes(p.id)).map((p) => p.extraSeconds));
  return state.config.roundSeconds + extra;
}

/** Shared round: everyone gets the same set (each in their own order). */
function startSharedRound(state: OddOneOutState, now: number): OddOneOutState {
  const rng = new Rng(state.rng);
  const { setId, pool } = drawSet(state, rng);
  const board = boardFor(setId, state.config.choices, rng);
  const choices = Object.fromEntries(state.players.map((p) => [p.id, choicesFor(setId, board, p, rng)]));
  const sets = Object.fromEntries(state.players.map((p) => [p.id, setId]));
  const base: OddOneOutState = {
    ...state,
    phase: "question",
    sets,
    board,
    choices,
    pool,
    answers: {},
    skipped: [],
    allowed: [],
    reveal: null,
    rng: rng.state,
    phaseStartedAt: now,
  };
  if (state.local) {
    const turn = nextAnswerer(state.players, () => false);
    return { ...base, turn, phaseEndsAt: now + secondsFor(state, turn ? [turn] : []) * 1000 };
  }
  return { ...base, turn: null, phaseEndsAt: now + secondsFor(state, state.players.map((p) => p.id)) * 1000 };
}

/** Per turn: this player's go, with their own set (or the one passed on to them). */
function startTurn(state: OddOneOutState, playerId: string, now: number, passedSet: string | null): OddOneOutState {
  const rng = new Rng(state.rng);
  const player = state.players.find((p) => p.id === playerId)!;
  let setId = passedSet;
  let pool = state.pool;
  if (!setId) {
    const seen = state.history.filter((r) => r.playerIds.includes(playerId)).map((r) => r.setId);
    ({ setId, pool } = drawSet(state, rng, seen));
  }
  const board = boardFor(setId, state.config.choices, rng);
  return {
    ...state,
    phase: "question",
    turn: playerId,
    sets: { ...state.sets, [playerId]: setId },
    board,
    choices: { ...state.choices, [playerId]: choicesFor(setId, board, player, rng) },
    pool,
    allowed: [],
    reveal: null,
    rng: rng.state,
    phaseStartedAt: now,
    phaseEndsAt: now + secondsFor(state, [playerId]) * 1000,
  };
}

function startRound(state: OddOneOutState, now: number): OddOneOutState {
  if (!perTurn(state)) return startSharedRound(state, now);
  const first = nextAnswerer(state.players, () => false);
  return first ? startTurn({ ...state, answers: {}, skipped: [], sets: {}, choices: {} }, first, now, null) : { ...state, phase: "finished" };
}

/**
 * Shared rounds score the speed bonus by order among correct answers. On one device each go is
 * timed on its own clock, so the bonus comes from how quickly that player answered.
 */
function scoreRecord(record: Omit<Record_, "results">, byOrder: boolean): Record<string, OddRoundResult> {
  const set = getSet(record.setId);
  const correctOrder = Object.entries(record.answers)
    .filter(([, a]) => a.choiceId === set.oddId)
    .sort((a, b) => a[1].ms - b[1].ms)
    .map(([id]) => id);
  const results: Record<string, OddRoundResult> = {};
  for (const id of record.playerIds) {
    const a = record.answers[id];
    if (!a) results[id] = { choiceId: null, correct: false, allowed: false, points: 0 };
    else if (a.choiceId === set.oddId) {
      const bonus = byOrder ? speedBonus(correctOrder.indexOf(id)) : Math.max(1, 5 - Math.floor(a.ms / 3000));
      results[id] = { choiceId: a.choiceId, correct: true, allowed: false, points: 10 + bonus };
    } else if (record.allowed.includes(a.choiceId)) results[id] = { choiceId: a.choiceId, correct: false, allowed: true, points: 10 };
    else results[id] = { choiceId: a.choiceId, correct: false, allowed: false, points: 0 };
  }
  return results;
}

/** Scores are always recomputed from the history, so Allow can be toggled freely. */
function withScores(state: OddOneOutState): OddOneOutState {
  const totals: Record<string, number> = {};
  for (const r of state.history) for (const [id, res] of Object.entries(r.results)) totals[id] = (totals[id] ?? 0) + res.points;
  return { ...state, players: state.players.map((p) => ({ ...p, score: totals[p.id] ?? 0 })) };
}

function revealShared(state: OddOneOutState, now: number): OddOneOutState {
  const base = { setId: state.sets[state.players[0].id], playerIds: state.players.map((p) => p.id), answers: state.answers, allowed: [] };
  return withScores({
    ...state,
    phase: "reveal",
    turn: null,
    reveal: { forPlayer: null, showAnswer: true },
    phaseStartedAt: now,
    phaseEndsAt: now + state.config.revealSeconds * 1000,
    history: [...state.history, { ...base, results: scoreRecord(base, true) }],
  });
}

/** One player's go is over (answered or out of time). */
function revealTurn(state: OddOneOutState, playerId: string, now: number): OddOneOutState {
  const answer = state.answers[playerId];
  const base = {
    setId: state.sets[playerId],
    playerIds: [playerId],
    answers: answer ? { [playerId]: answer } : {},
    allowed: [],
  };
  const results = scoreRecord(base, false);
  const correct = results[playerId].correct;
  const someoneLeft = nextAnswerer(state.players, (id) => id === playerId || id in state.answers || state.skipped.includes(id)) !== null;
  // "Same until someone gets it": a wrong answer passes the same pictures on, answer kept secret
  const passOn = state.deal === "retry" && !correct && someoneLeft;
  return withScores({
    ...state,
    phase: "reveal",
    turn: playerId,
    reveal: { forPlayer: playerId, showAnswer: !passOn },
    phaseStartedAt: now,
    phaseEndsAt: now + (passOn ? PASS_ON_MS : state.config.revealSeconds * 1000),
    history: [...state.history, { ...base, results }],
  });
}

function nextRoundOrFinish(state: OddOneOutState, now: number): OddOneOutState {
  if (state.round + 1 >= state.config.rounds) return { ...state, phase: "finished", turn: null, reveal: null };
  return startRound({ ...state, round: state.round + 1 }, now);
}

function advanceFromReveal(state: OddOneOutState, now: number): OddOneOutState {
  if (!perTurn(state) || !state.reveal?.forPlayer) return nextRoundOrFinish(state, now);
  const last = state.reveal.forPlayer;
  const next = nextAnswerer(state.players, (id) => id === last || id in state.answers || state.skipped.includes(id));
  if (!next) return nextRoundOrFinish(state, now);
  const passed = state.reveal.showAnswer ? null : state.sets[last];
  return startTurn(state, next, now, passed);
}

/** One device, shared pictures: move to the next player, or reveal when everyone has had a go. */
function afterLocalSharedTurn(state: OddOneOutState, now: number): OddOneOutState {
  const turn = nextAnswerer(state.players, (id) => id in state.answers || state.skipped.includes(id));
  if (!turn) return revealShared(state, now);
  return { ...state, turn, phaseStartedAt: now, phaseEndsAt: now + secondsFor(state, [turn]) * 1000 };
}

function currentRecord(state: OddOneOutState): Record_ | undefined {
  return state.phase === "reveal" ? state.history[state.history.length - 1] : undefined;
}

export class OddOneOutModule implements GameModule<OddOneOutConfig, OddOneOutState, OddOneOutView> {
  readonly id = "odd-one-out";
  readonly title = "Odd One Out";
  readonly accent = "odd-one-out" as const;
  readonly minAge = "little" as const;
  readonly pattern = "simultaneous" as const;

  createConfig(preset: Preset, overrides: unknown) {
    return createOddOneOutConfig(preset, overrides);
  }

  updateConfig(current: OddOneOutConfig, overrides: unknown, preset?: PresetChoice) {
    return updateOddOneOutConfig(current, overrides, preset);
  }

  create(config: OddOneOutConfig, ctx: GameContext & { seed: number }): OddOneOutState {
    const local = ctx.setupType === "local";
    const base: OddOneOutState = {
      config,
      local,
      deal: local ? config.deal : "same",
      players: roundPlayersFrom(ctx.seats).map((p) => ({ ...p, ...ageAdjust(config, p.ageGroup) })),
      round: 0,
      phase: "question",
      phaseStartedAt: ctx.now,
      phaseEndsAt: ctx.now,
      sets: {},
      board: [],
      choices: {},
      answers: {},
      skipped: [],
      turn: null,
      allowed: [],
      reveal: null,
      history: [],
      pool: [],
      rng: ctx.seed,
    };
    return startRound(base, ctx.now);
  }

  onAction(state: OddOneOutState, actorId: string, raw: unknown, ctx: ActionContext): ModuleResult<OddOneOutState> {
    const parsed = ActionSchema.safeParse(raw);
    if (!parsed.success) return { ok: false, reason: "badAction", message: "That move isn't understood." };
    if (state.phase !== "question") return { ok: false, reason: "notNow", message: "Wait for the next pictures." };
    if (state.local && state.turn !== actorId) return { ok: false, reason: "notYourTurn", message: "It's someone else's go." };
    if (!state.choices[actorId]?.includes(parsed.data.choiceId)) {
      return { ok: false, reason: "badChoice", message: "Pick one of your pictures." };
    }

    const answers = { ...state.answers, [actorId]: { choiceId: parsed.data.choiceId, ms: Math.max(0, ctx.now - state.phaseStartedAt) } };
    const next = { ...state, answers };
    if (perTurn(state)) return { ok: true, state: revealTurn(next, actorId, ctx.now) };
    if (state.local) return { ok: true, state: afterLocalSharedTurn(next, ctx.now) };
    // Everyone has answered: reveal straight away (answers can change until then)
    const all = state.players.every((p) => p.id in answers);
    return { ok: true, state: all ? revealShared(next, ctx.now) : next };
  }

  onHost(state: OddOneOutState, raw: unknown, ctx: GameContext): ModuleResult<OddOneOutState> {
    const parsed = HostSchema.safeParse(raw);
    if (!parsed.success) return { ok: false, reason: "badCommand", message: "That command isn't understood." };
    const cmd = parsed.data;
    if (state.phase !== "reveal") return { ok: false, reason: "notNow", message: "You can do that after the reveal." };
    if (cmd.type === "next") return { ok: true, state: advanceFromReveal(state, ctx.now) };

    const record = currentRecord(state)!;
    const set = getSet(record.setId);
    if (!state.reveal?.showAnswer) return { ok: false, reason: "notNow", message: "Wait until the answer is shown." };
    if (cmd.choiceId === set.oddId || !set.items.includes(cmd.choiceId)) {
      return { ok: false, reason: "badChoice", message: "Pick one of the other pictures to allow." };
    }
    const allowed = cmd.allowed ? [...new Set([...record.allowed, cmd.choiceId])] : record.allowed.filter((id) => id !== cmd.choiceId);
    const updated = { ...record, allowed, results: scoreRecord({ ...record, allowed }, !perTurn(state)) };
    // Give the room a moment to cheer before moving on
    const phaseEndsAt = Math.max(state.phaseEndsAt, ctx.now + 5000);
    return { ok: true, state: withScores({ ...state, allowed, phaseEndsAt, history: [...state.history.slice(0, -1), updated] }) };
  }

  onTimer(state: OddOneOutState, ctx: GameContext): ModuleResult<OddOneOutState> {
    if (state.phase === "question") {
      if (perTurn(state) && state.turn) {
        return { ok: true, state: revealTurn({ ...state, skipped: [...state.skipped, state.turn] }, state.turn, ctx.now) };
      }
      if (state.local && state.turn) {
        return { ok: true, state: afterLocalSharedTurn({ ...state, skipped: [...state.skipped, state.turn] }, ctx.now) };
      }
      return { ok: true, state: revealShared(state, ctx.now) };
    }
    if (state.phase === "reveal") return { ok: true, state: advanceFromReveal(state, ctx.now) };
    return { ok: false, reason: "finished", message: "The game is over." };
  }

  nextDeadline(state: OddOneOutState): number | null {
    return state.phase === "finished" ? null : state.phaseEndsAt;
  }

  private view(state: OddOneOutState, ids: readonly string[]): OddOneOutView {
    const record = currentRecord(state);
    const set = record ? getSet(record.setId) : null;
    const show = Boolean(state.reveal?.showAnswer);
    return {
      phase: state.phase,
      perTurn: perTurn(state),
      round: Math.min(state.round + 1, state.config.rounds),
      totalRounds: state.config.rounds,
      phaseEndsAt: state.phase === "finished" ? null : state.phaseEndsAt,
      board: state.board,
      myChoices: Object.fromEntries(ids.filter((id) => state.choices[id]).map((id) => [id, state.choices[id]])),
      myAnswers: Object.fromEntries(ids.filter((id) => state.answers[id]).map((id) => [id, state.answers[id].choiceId])),
      answeredIds: [...Object.keys(state.answers), ...state.skipped],
      turn: state.turn,
      players: state.players.map(({ id, name, avatar, ageGroup, score }) => ({ id, name, avatar, ageGroup, score })),
      reveal:
        record && set && state.reveal
          ? {
              forPlayer: state.reveal.forPlayer,
              showAnswer: show,
              oddId: show ? set.oddId : null,
              reason: show ? set.reason : "",
              alternatives: show ? set.alternatives : [],
              allowed: record.allowed,
              results: show
                ? record.results
                : // Keep the answer secret: only say whether it was right
                  Object.fromEntries(Object.entries(record.results).map(([id, r]) => [id, { ...r, choiceId: null }])),
            }
          : null,
    };
  }

  publicView(state: OddOneOutState): OddOneOutView {
    return this.view(state, []);
  }

  playerView(state: OddOneOutState, playerIds: readonly string[]): OddOneOutView {
    return this.view(state, playerIds);
  }

  isFinished(state: OddOneOutState): boolean {
    return state.phase === "finished";
  }

  placements(state: OddOneOutState): Placement[] {
    return placementsByScore(state.players);
  }

  awards(state: OddOneOutState): Award[] {
    const stats = new Map(state.players.map((p) => [p.id, { correct: 0, allowed: 0, fastest: Infinity, answered: 0, goes: 0 }]));
    for (const r of state.history) {
      for (const [id, res] of Object.entries(r.results)) {
        const s = stats.get(id);
        if (!s) continue;
        s.goes += 1;
        if (res.choiceId || r.answers[id]) s.answered += 1;
        if (res.correct) {
          s.correct += 1;
          s.fastest = Math.min(s.fastest, r.answers[id]?.ms ?? Infinity);
        }
        if (res.allowed) s.allowed += 1;
      }
    }
    const byId = new Map(state.players.map((p) => [p.id, p]));
    const best = (score: (id: string) => number) =>
      [...stats.keys()].filter((id) => score(id) > 0).sort((a, b) => score(b) - score(a))[0];

    const special: Award[] = [];
    const eye = best((id) => stats.get(id)!.correct);
    if (eye) {
      const s = stats.get(eye)!;
      special.push(award(byId.get(eye)!, "sharpest-eye", "Sharpest Eye", "Most odd ones spotted", `${s.correct} of ${s.goes} right`));
    }
    const fast = best((id) => (Number.isFinite(stats.get(id)!.fastest) ? 1 / (1 + stats.get(id)!.fastest) : 0));
    if (fast && fast !== eye) {
      special.push(award(byId.get(fast)!, "fastest-answer", "Fastest Answer", "Quickest correct answer", `${(stats.get(fast)!.fastest / 1000).toFixed(1)} s`));
    }
    const arguer = best((id) => stats.get(id)!.allowed);
    if (arguer) {
      special.push(award(byId.get(arguer)!, "best-argument", "Best Argument", "Talked the host into allowing an answer", `${stats.get(arguer)!.allowed} allowed`));
    }
    return withEveryoneAwarded(special, state.players, (id) => stats.get(id)!.answered === stats.get(id)!.goes);
  }

  renamePlayer(state: OddOneOutState, playerId: string, name: string): OddOneOutState {
    return { ...state, players: state.players.map((p) => (p.id === playerId ? { ...p, name } : p)) };
  }

  progress(state: OddOneOutState) {
    return { done: state.phase === "finished" ? state.config.rounds : state.round, total: state.config.rounds };
  }

  /** One device: whoever's go it is (including their own reveal, so there's no handoff mid-turn). */
  playerOnTurn(state: OddOneOutState): string | null {
    return state.local ? state.turn : null;
  }

  resume(state: OddOneOutState, pausedAt: number, now: number): OddOneOutState {
    const stopped = Math.max(0, now - pausedAt);
    return { ...state, phaseStartedAt: state.phaseStartedAt + stopped, phaseEndsAt: state.phaseEndsAt + stopped };
  }
}

export const oddOneOutModule = new OddOneOutModule();
