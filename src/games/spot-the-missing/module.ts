import { z } from "zod";
import { PICTURE_PACKS } from "@/content";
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
import { ageAdjust, createSpotConfig, updateSpotConfig, type SpotConfig } from "./config";
import type { SceneSlot, SpotAction, SpotHostCommand, SpotRoundResult, SpotView } from "./protocol";

interface Round {
  packId: string;
  sceneName: string;
  scene: SceneSlot[];
  gapIndex: number;
  missingId: string;
  /** Pictures that weren't in the scene, to choose from */
  distractors: string[];
}

interface Answer {
  choiceId: string;
  ms: number;
}

export interface SpotState {
  config: SpotConfig;
  local: boolean;
  players: Array<RoundPlayer & { choices: number; extraSeconds: number }>;
  rounds: Round[];
  round: number;
  phase: "look" | "answer" | "reveal" | "finished";
  phaseStartedAt: number;
  phaseEndsAt: number;
  board: string[];
  choices: Record<string, string[]>;
  answers: Record<string, Answer>;
  skipped: string[];
  turn: string | null;
  history: Array<{ answers: Record<string, Answer>; results: Record<string, SpotRoundResult> }>;
  /** Seeded random state, so the choices' order can't be predicted from the round number */
  rng: number;
}

const ActionSchema = z.object({ type: z.literal("answer"), choiceId: z.string().max(40) }) satisfies z.ZodType<SpotAction>;
const HostSchema = z.object({ type: z.literal("next") }) satisfies z.ZodType<SpotHostCommand>;

/** Generate every round's scene from the picture packs with the game's seed. */
function buildRounds(config: SpotConfig, rng: Rng): Round[] {
  const needed = config.objects + config.choices;
  const packs = PICTURE_PACKS.filter((p) => p.items.length >= needed);
  const order = rng.shuffle(packs);
  return Array.from({ length: config.rounds }, (_, i) => {
    const pack = order[i % order.length];
    const items = rng.shuffle(pack.items.map((it) => it.id));
    const inScene = items.slice(0, config.objects);
    const gapIndex = rng.int(inScene.length);
    return {
      packId: pack.id,
      sceneName: pack.scene,
      scene: inScene.map((itemId) => ({ itemId, tilt: Math.round((rng.next() - 0.5) * 12) })),
      gapIndex,
      missingId: inScene[gapIndex],
      distractors: items.slice(config.objects),
    };
  });
}

function startLook(state: SpotState, now: number): SpotState {
  return {
    ...state,
    phase: "look",
    answers: {},
    skipped: [],
    turn: null,
    board: [],
    choices: {},
    phaseStartedAt: now,
    phaseEndsAt: now + state.config.lookSeconds * 1000,
  };
}

function secondsFor(state: SpotState, ids: readonly string[]): number {
  const extra = Math.max(0, ...state.players.filter((p) => ids.includes(p.id)).map((p) => p.extraSeconds));
  return state.config.answerSeconds + extra;
}

function startAnswer(state: SpotState, now: number): SpotState {
  const round = state.rounds[state.round];
  const boardSize = Math.min(state.config.choices, round.distractors.length + 1);
  const wrong = round.distractors.slice(0, boardSize - 1);
  // One order for everyone, so the TV and phones match
  const rng = new Rng(state.rng);
  const order = rng.shuffle([round.missingId, ...wrong]);
  const choices: Record<string, string[]> = {};
  for (const p of state.players) {
    const mine = new Set([round.missingId, ...wrong.slice(0, Math.min(p.choices, order.length) - 1)]);
    choices[p.id] = order.filter((id) => mine.has(id));
  }
  const next: SpotState = { ...state, phase: "answer", board: order, choices, phaseStartedAt: now, rng: rng.state };
  if (state.local) {
    const turn = nextAnswerer(state.players, () => false);
    return { ...next, turn, phaseEndsAt: now + secondsFor(state, turn ? [turn] : []) * 1000 };
  }
  return { ...next, turn: null, phaseEndsAt: now + secondsFor(state, state.players.map((p) => p.id)) * 1000 };
}

function toReveal(state: SpotState, now: number): SpotState {
  const missingId = state.rounds[state.round].missingId;
  const order = Object.entries(state.answers)
    .filter(([, a]) => a.choiceId === missingId)
    .sort((a, b) => a[1].ms - b[1].ms)
    .map(([id]) => id);
  const results: Record<string, SpotRoundResult> = {};
  for (const p of state.players) {
    const a = state.answers[p.id];
    const correct = a?.choiceId === missingId;
    results[p.id] = { choiceId: a?.choiceId ?? null, correct, points: correct ? 10 + speedBonus(order.indexOf(p.id)) : 0 };
  }
  return {
    ...state,
    phase: "reveal",
    turn: null,
    phaseStartedAt: now,
    phaseEndsAt: now + state.config.revealSeconds * 1000,
    history: [...state.history, { answers: state.answers, results }],
    players: state.players.map((p) => ({ ...p, score: p.score + results[p.id].points })),
  };
}

function afterLocalTurn(state: SpotState, now: number): SpotState {
  const turn = nextAnswerer(state.players, (id) => id in state.answers || state.skipped.includes(id));
  if (!turn) return toReveal(state, now);
  return { ...state, turn, phaseStartedAt: now, phaseEndsAt: now + secondsFor(state, [turn]) * 1000 };
}

function advanceFromReveal(state: SpotState, now: number): SpotState {
  if (state.round + 1 >= state.rounds.length) return { ...state, phase: "finished", turn: null };
  return startLook({ ...state, round: state.round + 1 }, now);
}

export class SpotTheMissingModule implements GameModule<SpotConfig, SpotState, SpotView> {
  readonly id = "spot-the-missing";
  readonly title = "Spot the Missing Piece";
  readonly accent = "spot-the-missing" as const;
  readonly minAge = "little" as const;
  readonly pattern = "showHideAnswer" as const;

  createConfig(preset: Preset, overrides: unknown) {
    return createSpotConfig(preset, overrides);
  }

  updateConfig(current: SpotConfig, overrides: unknown, preset?: PresetChoice) {
    return updateSpotConfig(current, overrides, preset);
  }

  create(config: SpotConfig, ctx: GameContext & { seed: number }): SpotState {
    const rng = new Rng(ctx.seed);
    const base: SpotState = {
      config,
      local: ctx.setupType === "local",
      players: roundPlayersFrom(ctx.seats).map((p) => ({ ...p, ...ageAdjust(config, p.ageGroup) })),
      rounds: buildRounds(config, rng),
      round: 0,
      phase: "look",
      phaseStartedAt: ctx.now,
      phaseEndsAt: ctx.now,
      board: [],
      choices: {},
      answers: {},
      skipped: [],
      turn: null,
      history: [],
      rng: rng.state,
    };
    return startLook(base, ctx.now);
  }

  onAction(state: SpotState, actorId: string, raw: unknown, ctx: ActionContext): ModuleResult<SpotState> {
    const parsed = ActionSchema.safeParse(raw);
    if (!parsed.success) return { ok: false, reason: "badAction", message: "That move isn't understood." };
    if (state.phase !== "answer") return { ok: false, reason: "notNow", message: "Look carefully first!" };
    if (state.local && state.turn !== actorId) return { ok: false, reason: "notYourTurn", message: "It's someone else's go." };
    if (!state.choices[actorId]?.includes(parsed.data.choiceId)) {
      return { ok: false, reason: "badChoice", message: "Pick one of your pictures." };
    }
    const answers = { ...state.answers, [actorId]: { choiceId: parsed.data.choiceId, ms: Math.max(0, ctx.now - state.phaseStartedAt) } };
    const next = { ...state, answers };
    if (state.local) return { ok: true, state: afterLocalTurn(next, ctx.now) };
    const all = state.players.every((p) => p.id in answers);
    return { ok: true, state: all ? toReveal(next, ctx.now) : next };
  }

  onHost(state: SpotState, raw: unknown, ctx: GameContext): ModuleResult<SpotState> {
    if (!HostSchema.safeParse(raw).success) return { ok: false, reason: "badCommand", message: "That command isn't understood." };
    if (state.phase !== "reveal") return { ok: false, reason: "notNow", message: "You can move on after the reveal." };
    return { ok: true, state: advanceFromReveal(state, ctx.now) };
  }

  onTimer(state: SpotState, ctx: GameContext): ModuleResult<SpotState> {
    switch (state.phase) {
      case "look":
        return { ok: true, state: startAnswer(state, ctx.now) };
      case "answer":
        if (state.local && state.turn) {
          return { ok: true, state: afterLocalTurn({ ...state, skipped: [...state.skipped, state.turn] }, ctx.now) };
        }
        return { ok: true, state: toReveal(state, ctx.now) };
      case "reveal":
        return { ok: true, state: advanceFromReveal(state, ctx.now) };
      default:
        return { ok: false, reason: "finished", message: "The game is over." };
    }
  }

  nextDeadline(state: SpotState): number | null {
    return state.phase === "finished" ? null : state.phaseEndsAt;
  }

  private view(state: SpotState, ids: readonly string[]): SpotView {
    const round = state.rounds[Math.min(state.round, state.rounds.length - 1)];
    const hiding = state.phase === "answer";
    const last = state.history[state.history.length - 1];
    return {
      phase: state.phase,
      round: state.round + 1,
      totalRounds: state.rounds.length,
      sceneName: round.sceneName,
      phaseEndsAt: state.phase === "finished" ? null : state.phaseEndsAt,
      scene: round.scene.map((slot, i) => (hiding && i === round.gapIndex ? { ...slot, itemId: null } : slot)),
      gapIndex: state.phase === "look" ? null : round.gapIndex,
      board: state.board,
      myChoices: Object.fromEntries(ids.filter((id) => state.choices[id]).map((id) => [id, state.choices[id]])),
      myAnswers: Object.fromEntries(ids.filter((id) => state.answers[id]).map((id) => [id, state.answers[id].choiceId])),
      answeredIds: Object.keys(state.answers),
      turn: state.turn,
      players: state.players.map(({ id, name, avatar, ageGroup, score }) => ({ id, name, avatar, ageGroup, score })),
      reveal: state.phase === "reveal" || state.phase === "finished" ? { missingId: round.missingId, results: last?.results ?? {} } : null,
    };
  }

  publicView(state: SpotState): SpotView {
    return this.view(state, []);
  }

  playerView(state: SpotState, playerIds: readonly string[]): SpotView {
    return this.view(state, playerIds);
  }

  isFinished(state: SpotState): boolean {
    return state.phase === "finished";
  }

  placements(state: SpotState): Placement[] {
    return placementsByScore(state.players);
  }

  awards(state: SpotState): Award[] {
    const stats = new Map(state.players.map((p) => [p.id, { correct: 0, fastest: Infinity, answered: 0 }]));
    for (const r of state.history) {
      for (const [id, res] of Object.entries(r.results)) {
        const s = stats.get(id)!;
        if (res.choiceId) s.answered += 1;
        if (res.correct) {
          s.correct += 1;
          s.fastest = Math.min(s.fastest, r.answers[id].ms);
        }
      }
    }
    const byId = new Map(state.players.map((p) => [p.id, p]));
    const ids = [...stats.keys()];
    const special: Award[] = [];
    const memory = ids.filter((id) => stats.get(id)!.correct > 0).sort((a, b) => stats.get(b)!.correct - stats.get(a)!.correct)[0];
    if (memory) {
      special.push(award(byId.get(memory)!, "elephant-memory", "Elephant Memory", "Remembered the most", `${stats.get(memory)!.correct} of ${state.history.length} spotted`));
    }
    const quick = ids
      .filter((id) => id !== memory && Number.isFinite(stats.get(id)!.fastest))
      .sort((a, b) => stats.get(a)!.fastest - stats.get(b)!.fastest)[0];
    if (quick) {
      special.push(award(byId.get(quick)!, "quickest-spotter", "Quickest Spotter", "Fastest correct answer", `${(stats.get(quick)!.fastest / 1000).toFixed(1)} s`));
    }
    return withEveryoneAwarded(special, state.players, (id) => stats.get(id)!.answered === state.history.length);
  }

  renamePlayer(state: SpotState, playerId: string, name: string): SpotState {
    return { ...state, players: state.players.map((p) => (p.id === playerId ? { ...p, name } : p)) };
  }

  playerOnTurn(state: SpotState): string | null {
    return state.local ? state.turn : null;
  }

  resume(state: SpotState, pausedAt: number, now: number): SpotState {
    const stopped = Math.max(0, now - pausedAt);
    return { ...state, phaseStartedAt: state.phaseStartedAt + stopped, phaseEndsAt: state.phaseEndsAt + stopped };
  }
}

export const spotTheMissingModule = new SpotTheMissingModule();
