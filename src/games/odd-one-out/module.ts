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
import {
  ageAdjust,
  createOddOneOutConfig,
  updateOddOneOutConfig,
  type OddOneOutConfig,
} from "./config";
import type { OddOneOutAction, OddOneOutHostCommand, OddOneOutView, OddRoundResult } from "./protocol";

interface Answer {
  choiceId: string;
  /** Milliseconds from when this player could first answer */
  ms: number;
}

interface RoundRecord {
  setId: string;
  answers: Record<string, Answer>;
  allowed: string[];
  results: Record<string, OddRoundResult>;
}

export interface OddOneOutState {
  config: OddOneOutConfig;
  local: boolean;
  players: Array<RoundPlayer & { choices: number; extraSeconds: number }>;
  setIds: string[];
  round: number;
  phase: "question" | "reveal" | "finished";
  /** When the current player (local) or everyone (online) could start answering */
  phaseStartedAt: number;
  phaseEndsAt: number;
  board: string[];
  choices: Record<string, string[]>;
  answers: Record<string, Answer>;
  /** Players whose time ran out this round (one device) */
  skipped: string[];
  turn: string | null;
  allowed: string[];
  history: RoundRecord[];
  rng: number;
}

const ActionSchema = z.object({ type: z.literal("answer"), choiceId: z.string().max(40) }) satisfies z.ZodType<OddOneOutAction>;
const HostSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("allow"), choiceId: z.string().max(40), allowed: z.boolean() }),
  z.object({ type: z.literal("next") }),
]) satisfies z.ZodType<OddOneOutHostCommand>;

const setById = new Map(ODD_SETS.map((s) => [s.id, s]));
const getSet = (id: string): OddSet => setById.get(id)!;

/** Build this round's board and each player's own choices. */
function dealRound(state: OddOneOutState, rng: Rng): Pick<OddOneOutState, "board" | "choices"> {
  const set = getSet(state.setIds[state.round]);
  const altIds = new Set(set.alternatives.map((a) => a.id));
  const group = rng.shuffle(set.items.filter((id) => id !== set.oddId));
  // Alternatives stay on the board so the family can argue for them
  const ordered = [...group.filter((id) => altIds.has(id)), ...group.filter((id) => !altIds.has(id))];
  const boardSize = Math.min(state.config.choices, set.items.length);
  const board = rng.shuffle([set.oddId, ...ordered.slice(0, boardSize - 1)]);

  const choices: Record<string, string[]> = {};
  for (const p of state.players) {
    const n = Math.min(p.choices, board.length);
    // Drop wrong pictures that aren't arguable alternatives first
    const droppable = board.filter((id) => id !== set.oddId && !altIds.has(id));
    const drop = new Set(droppable.slice(0, board.length - n));
    let mine = board.filter((id) => !drop.has(id));
    if (mine.length > n) mine = [set.oddId, ...mine.filter((id) => id !== set.oddId).slice(0, n - 1)];
    choices[p.id] = board.filter((id) => mine.includes(id));
  }
  return { board, choices };
}

function secondsFor(state: OddOneOutState, playerIds: readonly string[]): number {
  const extra = Math.max(0, ...state.players.filter((p) => playerIds.includes(p.id)).map((p) => p.extraSeconds));
  return state.config.roundSeconds + extra;
}

function startQuestion(state: OddOneOutState, now: number): OddOneOutState {
  const rng = new Rng(state.rng);
  const dealt = dealRound(state, rng);
  const next: OddOneOutState = {
    ...state,
    ...dealt,
    phase: "question",
    answers: {},
    skipped: [],
    allowed: [],
    rng: rng.state,
    phaseStartedAt: now,
    turn: null,
  };
  if (state.local) {
    const turn = nextAnswerer(state.players, () => false);
    return { ...next, turn, phaseEndsAt: now + secondsFor(state, turn ? [turn] : []) * 1000 };
  }
  return { ...next, phaseEndsAt: now + secondsFor(state, state.players.map((p) => p.id)) * 1000 };
}

/** Scores this round: correct +10 and a speed bonus by order; allowed alternatives +10. */
function scoreRound(state: OddOneOutState, answers: Record<string, Answer>, allowed: string[]): Record<string, OddRoundResult> {
  const set = getSet(state.setIds[state.round]);
  const correctOrder = Object.entries(answers)
    .filter(([, a]) => a.choiceId === set.oddId)
    .sort((a, b) => a[1].ms - b[1].ms)
    .map(([id]) => id);
  const results: Record<string, OddRoundResult> = {};
  for (const p of state.players) {
    const a = answers[p.id];
    if (!a) {
      results[p.id] = { choiceId: null, correct: false, allowed: false, points: 0 };
    } else if (a.choiceId === set.oddId) {
      results[p.id] = { choiceId: a.choiceId, correct: true, allowed: false, points: 10 + speedBonus(correctOrder.indexOf(p.id)) };
    } else if (allowed.includes(a.choiceId)) {
      results[p.id] = { choiceId: a.choiceId, correct: false, allowed: true, points: 10 };
    } else {
      results[p.id] = { choiceId: a.choiceId, correct: false, allowed: false, points: 0 };
    }
  }
  return results;
}

/** Scores are always recomputed from the history, so Allow can be toggled freely. */
function withScores(state: OddOneOutState): OddOneOutState {
  const totals: Record<string, number> = {};
  for (const r of state.history) for (const [id, res] of Object.entries(r.results)) totals[id] = (totals[id] ?? 0) + res.points;
  return { ...state, players: state.players.map((p) => ({ ...p, score: totals[p.id] ?? 0 })) };
}

function toReveal(state: OddOneOutState, now: number): OddOneOutState {
  const record: RoundRecord = {
    setId: state.setIds[state.round],
    answers: state.answers,
    allowed: [],
    results: scoreRound(state, state.answers, []),
  };
  return withScores({
    ...state,
    phase: "reveal",
    turn: null,
    phaseStartedAt: now,
    phaseEndsAt: now + state.config.revealSeconds * 1000,
    history: [...state.history, record],
  });
}

function advanceFromReveal(state: OddOneOutState, now: number): OddOneOutState {
  if (state.round + 1 >= state.setIds.length) return { ...state, phase: "finished", turn: null };
  return startQuestion({ ...state, round: state.round + 1 }, now);
}

/** One device: move to the next player, or reveal when everyone has had a go. */
function afterLocalTurn(state: OddOneOutState, now: number): OddOneOutState {
  const turn = nextAnswerer(state.players, (id) => id in state.answers || state.skipped.includes(id));
  if (!turn) return toReveal(state, now);
  return { ...state, turn, phaseStartedAt: now, phaseEndsAt: now + secondsFor(state, [turn]) * 1000 };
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
    const rng = new Rng(ctx.seed);
    const players = roundPlayersFrom(ctx.seats).map((p) => ({ ...p, ...ageAdjust(config, p.ageGroup) }));
    const youngest = Math.min(...players.map((p) => AGE_ORDER[p.ageGroup]));
    const pool = ODD_SETS.filter((s) => s.level <= config.level && AGE_ORDER[s.minAge] <= youngest);
    // A fresh mix every game, played easiest first
    const setIds = rng
      .shuffle(pool)
      .slice(0, config.rounds)
      .sort((a, b) => a.level - b.level)
      .map((s) => s.id);

    const base: OddOneOutState = {
      config,
      local: ctx.setupType === "local",
      players,
      setIds,
      round: 0,
      phase: "question",
      phaseStartedAt: ctx.now,
      phaseEndsAt: ctx.now,
      board: [],
      choices: {},
      answers: {},
      skipped: [],
      turn: null,
      allowed: [],
      history: [],
      rng: rng.state,
    };
    return startQuestion(base, ctx.now);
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
    if (state.local) return { ok: true, state: afterLocalTurn(next, ctx.now) };
    // Everyone has answered: reveal straight away (answers can change until then)
    const all = state.players.every((p) => p.id in answers);
    return { ok: true, state: all ? toReveal(next, ctx.now) : next };
  }

  onHost(state: OddOneOutState, raw: unknown, ctx: GameContext): ModuleResult<OddOneOutState> {
    const parsed = HostSchema.safeParse(raw);
    if (!parsed.success) return { ok: false, reason: "badCommand", message: "That command isn't understood." };
    const cmd = parsed.data;
    if (state.phase !== "reveal") return { ok: false, reason: "notNow", message: "You can do that after the reveal." };

    if (cmd.type === "next") return { ok: true, state: advanceFromReveal(state, ctx.now) };

    const set = getSet(state.setIds[state.round]);
    if (cmd.choiceId === set.oddId || !state.board.includes(cmd.choiceId)) {
      return { ok: false, reason: "badChoice", message: "Pick one of the other pictures to allow." };
    }
    const allowed = cmd.allowed
      ? [...new Set([...state.allowed, cmd.choiceId])]
      : state.allowed.filter((id) => id !== cmd.choiceId);
    const last = state.history[state.history.length - 1];
    const record = { ...last, allowed, results: scoreRound(state, last.answers, allowed) };
    // Give the room a moment to cheer before moving on
    const phaseEndsAt = Math.max(state.phaseEndsAt, ctx.now + 5000);
    return { ok: true, state: withScores({ ...state, allowed, phaseEndsAt, history: [...state.history.slice(0, -1), record] }) };
  }

  onTimer(state: OddOneOutState, ctx: GameContext): ModuleResult<OddOneOutState> {
    if (state.phase === "question") {
      if (state.local && state.turn) {
        return { ok: true, state: afterLocalTurn({ ...state, skipped: [...state.skipped, state.turn] }, ctx.now) };
      }
      return { ok: true, state: toReveal(state, ctx.now) };
    }
    if (state.phase === "reveal") return { ok: true, state: advanceFromReveal(state, ctx.now) };
    return { ok: false, reason: "finished", message: "The game is over." };
  }

  nextDeadline(state: OddOneOutState): number | null {
    return state.phase === "finished" ? null : state.phaseEndsAt;
  }

  private view(state: OddOneOutState, ids: readonly string[]): OddOneOutView {
    const set = getSet(state.setIds[Math.min(state.round, state.setIds.length - 1)]);
    const showAnswer = state.phase !== "question";
    const last = state.history[state.history.length - 1];
    return {
      phase: state.phase,
      round: state.round + 1,
      totalRounds: state.setIds.length,
      phaseEndsAt: state.phase === "finished" ? null : state.phaseEndsAt,
      board: state.board,
      myChoices: Object.fromEntries(ids.filter((id) => state.choices[id]).map((id) => [id, state.choices[id]])),
      myAnswers: Object.fromEntries(
        ids.filter((id) => state.answers[id]).map((id) => [id, state.answers[id].choiceId])
      ),
      answeredIds: Object.keys(state.answers),
      turn: state.turn,
      players: state.players.map(({ id, name, avatar, ageGroup, score }) => ({ id, name, avatar, ageGroup, score })),
      reveal:
        showAnswer && last
          ? {
              oddId: set.oddId,
              reason: set.reason,
              alternatives: set.alternatives,
              allowed: last.allowed,
              results: last.results,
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
    const stats = new Map(state.players.map((p) => [p.id, { correct: 0, allowed: 0, fastest: Infinity, answered: 0 }]));
    for (const r of state.history) {
      for (const [id, res] of Object.entries(r.results)) {
        const s = stats.get(id);
        if (!s) continue;
        if (res.choiceId) s.answered += 1;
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
      special.push(award(byId.get(eye)!, "sharpest-eye", "Sharpest Eye", "Most odd ones spotted", `${stats.get(eye)!.correct} of ${state.history.length} right`));
    }
    const fast = best((id) => (Number.isFinite(stats.get(id)!.fastest) ? 1 / (1 + stats.get(id)!.fastest) : 0));
    if (fast && fast !== eye) {
      special.push(award(byId.get(fast)!, "fastest-answer", "Fastest Answer", "Quickest correct answer", `${(stats.get(fast)!.fastest / 1000).toFixed(1)} s`));
    }
    const arguer = best((id) => stats.get(id)!.allowed);
    if (arguer) {
      special.push(award(byId.get(arguer)!, "best-argument", "Best Argument", "Talked the host into allowing an answer", `${stats.get(arguer)!.allowed} allowed`));
    }
    return withEveryoneAwarded(special, state.players, (id) => stats.get(id)!.answered === state.history.length);
  }

  renamePlayer(state: OddOneOutState, playerId: string, name: string): OddOneOutState {
    return { ...state, players: state.players.map((p) => (p.id === playerId ? { ...p, name } : p)) };
  }

  playerOnTurn(state: OddOneOutState): string | null {
    return state.local ? state.turn : null;
  }

  resume(state: OddOneOutState, pausedAt: number, now: number): OddOneOutState {
    const stopped = Math.max(0, now - pausedAt);
    return { ...state, phaseStartedAt: state.phaseStartedAt + stopped, phaseEndsAt: state.phaseEndsAt + stopped };
  }
}

export const oddOneOutModule = new OddOneOutModule();
