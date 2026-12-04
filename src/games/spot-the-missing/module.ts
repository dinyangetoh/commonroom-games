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

export interface Scene {
  packId: string;
  sceneName: string;
  slots: SceneSlot[];
  gapIndex: number;
  missingId: string;
  /** Pictures that weren't in the scene, to choose from */
  distractors: string[];
}

interface Answer {
  choiceId: string;
  ms: number;
}

/** One reveal: a whole round (shared scene) or one player's go (per turn). */
interface SpotRecord {
  playerIds: string[];
  missingId: string;
  answers: Record<string, Answer>;
  results: Record<string, SpotRoundResult>;
}

type Deal = SpotConfig["deal"];
type Player = RoundPlayer & { choices: number; extraSeconds: number };

export interface SpotState {
  config: SpotConfig;
  local: boolean;
  /** The deal actually used: with a TV or phones everyone always shares the scene */
  deal: Deal;
  players: Player[];
  round: number;
  phase: "look" | "answer" | "reveal" | "finished";
  phaseStartedAt: number;
  phaseEndsAt: number;
  /** The scene being played now (shared, or the current player's) */
  scene: Scene;
  board: string[];
  choices: Record<string, string[]>;
  answers: Record<string, Answer>;
  skipped: string[];
  turn: string | null;
  reveal: { forPlayer: string | null; showAnswer: boolean } | null;
  history: SpotRecord[];
  /** Packs used so far, so scenes move around the packs */
  packsUsed: string[];
  rng: number;
}

const ActionSchema = z.object({ type: z.literal("answer"), choiceId: z.string().max(40) }) satisfies z.ZodType<SpotAction>;
const HostSchema = z.object({ type: z.literal("next") }) satisfies z.ZodType<SpotHostCommand>;
/** "Same until someone gets it": a short pass-on moment instead of the answer */
const PASS_ON_MS = 3000;

const perTurn = (s: SpotState) => s.local && s.deal !== "same";

/** A new scene from the next pack round the list. */
function newScene(state: SpotState, rng: Rng): Scene {
  const needed = state.config.objects + state.config.choices;
  const packs = PICTURE_PACKS.filter((p) => p.items.length >= needed);
  const fresh = packs.filter((p) => !state.packsUsed.slice(-(packs.length - 1)).includes(p.id));
  const pack = rng.pick(fresh.length ? fresh : packs);
  const items = rng.shuffle(pack.items.map((it) => it.id));
  const inScene = items.slice(0, state.config.objects);
  const gapIndex = rng.int(inScene.length);
  return {
    packId: pack.id,
    sceneName: pack.scene,
    slots: inScene.map((itemId) => ({ itemId, tilt: Math.round((rng.next() - 0.5) * 12) })),
    gapIndex,
    missingId: inScene[gapIndex],
    distractors: items.slice(state.config.objects),
  };
}

/** The same pictures in new places, so the next player can't lean on the last one's memory. */
function rearrange(scene: Scene, rng: Rng): Scene {
  const slots = rng.shuffle(scene.slots).map((s) => ({ ...s, tilt: Math.round((rng.next() - 0.5) * 12) }));
  return { ...scene, slots, gapIndex: slots.findIndex((s) => s.itemId === scene.missingId) };
}

function secondsFor(state: SpotState, ids: readonly string[]): number {
  const extra = Math.max(0, ...state.players.filter((p) => ids.includes(p.id)).map((p) => p.extraSeconds));
  return state.config.answerSeconds + extra;
}

/** Everyone looks at one scene (shared rounds). */
function startSharedLook(state: SpotState, now: number): SpotState {
  const rng = new Rng(state.rng);
  const scene = newScene(state, rng);
  return {
    ...state,
    phase: "look",
    scene,
    packsUsed: [...state.packsUsed, scene.packId],
    answers: {},
    skipped: [],
    turn: null,
    reveal: null,
    board: [],
    choices: {},
    rng: rng.state,
    phaseStartedAt: now,
    phaseEndsAt: now + state.config.lookSeconds * 1000,
  };
}

/** Per turn: this player looks at their own scene (or the one passed on, rearranged). */
function startTurnLook(state: SpotState, playerId: string, now: number, passOn: boolean): SpotState {
  const rng = new Rng(state.rng);
  const scene = passOn ? rearrange(state.scene, rng) : newScene(state, rng);
  return {
    ...state,
    phase: "look",
    turn: playerId,
    scene,
    packsUsed: passOn ? state.packsUsed : [...state.packsUsed, scene.packId],
    reveal: null,
    board: [],
    rng: rng.state,
    phaseStartedAt: now,
    phaseEndsAt: now + state.config.lookSeconds * 1000,
  };
}

/** Deal the choices (each player in their own order) and start answering. */
function startAnswer(state: SpotState, now: number): SpotState {
  const rng = new Rng(state.rng);
  const { scene } = state;
  const boardSize = Math.min(state.config.choices, scene.distractors.length + 1);
  const wrong = scene.distractors.slice(0, boardSize - 1);
  const board = rng.shuffle([scene.missingId, ...wrong]);
  const dealTo = perTurn(state) && state.turn ? state.players.filter((p) => p.id === state.turn) : state.players;
  const choices = { ...state.choices };
  for (const p of dealTo) {
    const n = Math.min(p.choices, board.length);
    choices[p.id] = rng.shuffle([scene.missingId, ...wrong.slice(0, n - 1)]);
  }
  const next: SpotState = { ...state, phase: "answer", board, choices, rng: rng.state, phaseStartedAt: now };
  if (perTurn(state)) return { ...next, phaseEndsAt: now + secondsFor(state, state.turn ? [state.turn] : []) * 1000 };
  if (state.local) {
    const turn = nextAnswerer(state.players, () => false);
    return { ...next, turn, phaseEndsAt: now + secondsFor(state, turn ? [turn] : []) * 1000 };
  }
  return { ...next, turn: null, phaseEndsAt: now + secondsFor(state, state.players.map((p) => p.id)) * 1000 };
}

function score(record: Omit<SpotRecord, "results">, byOrder: boolean): Record<string, SpotRoundResult> {
  const order = Object.entries(record.answers)
    .filter(([, a]) => a.choiceId === record.missingId)
    .sort((a, b) => a[1].ms - b[1].ms)
    .map(([id]) => id);
  const results: Record<string, SpotRoundResult> = {};
  for (const id of record.playerIds) {
    const a = record.answers[id];
    const correct = a?.choiceId === record.missingId;
    const bonus = !correct ? 0 : byOrder ? speedBonus(order.indexOf(id)) : Math.max(1, 5 - Math.floor(a.ms / 3000));
    results[id] = { choiceId: a?.choiceId ?? null, correct, points: correct ? 10 + bonus : 0 };
  }
  return results;
}

function withRecord(state: SpotState, record: SpotRecord): SpotState {
  return {
    ...state,
    history: [...state.history, record],
    players: state.players.map((p) => ({ ...p, score: p.score + (record.results[p.id]?.points ?? 0) })),
  };
}

function revealShared(state: SpotState, now: number): SpotState {
  const base = { playerIds: state.players.map((p) => p.id), missingId: state.scene.missingId, answers: state.answers };
  return withRecord(
    {
      ...state,
      phase: "reveal",
      turn: null,
      reveal: { forPlayer: null, showAnswer: true },
      phaseStartedAt: now,
      phaseEndsAt: now + state.config.revealSeconds * 1000,
    },
    { ...base, results: score(base, true) }
  );
}

function revealTurn(state: SpotState, playerId: string, now: number): SpotState {
  const answer = state.answers[playerId];
  const base = { playerIds: [playerId], missingId: state.scene.missingId, answers: answer ? { [playerId]: answer } : {} };
  const results = score(base, false);
  const someoneLeft = nextAnswerer(state.players, (id) => id === playerId || id in state.answers || state.skipped.includes(id)) !== null;
  const passOn = state.deal === "retry" && !results[playerId].correct && someoneLeft;
  return withRecord(
    {
      ...state,
      phase: "reveal",
      turn: playerId,
      reveal: { forPlayer: playerId, showAnswer: !passOn },
      phaseStartedAt: now,
      phaseEndsAt: now + (passOn ? PASS_ON_MS : state.config.revealSeconds * 1000),
    },
    { ...base, results }
  );
}

function startRound(state: SpotState, now: number): SpotState {
  if (!perTurn(state)) return startSharedLook(state, now);
  const first = nextAnswerer(state.players, () => false);
  if (!first) return { ...state, phase: "finished" };
  return startTurnLook({ ...state, answers: {}, skipped: [], choices: {} }, first, now, false);
}

function nextRoundOrFinish(state: SpotState, now: number): SpotState {
  if (state.round + 1 >= state.config.rounds) return { ...state, phase: "finished", turn: null, reveal: null };
  return startRound({ ...state, round: state.round + 1 }, now);
}

function advanceFromReveal(state: SpotState, now: number): SpotState {
  if (!perTurn(state) || !state.reveal?.forPlayer) return nextRoundOrFinish(state, now);
  const last = state.reveal.forPlayer;
  const next = nextAnswerer(state.players, (id) => id === last || id in state.answers || state.skipped.includes(id));
  if (!next) return nextRoundOrFinish(state, now);
  return startTurnLook(state, next, now, !state.reveal.showAnswer);
}

function afterLocalSharedTurn(state: SpotState, now: number): SpotState {
  const turn = nextAnswerer(state.players, (id) => id in state.answers || state.skipped.includes(id));
  if (!turn) return revealShared(state, now);
  return { ...state, turn, phaseStartedAt: now, phaseEndsAt: now + secondsFor(state, [turn]) * 1000 };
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
    const local = ctx.setupType === "local";
    const base: SpotState = {
      config,
      local,
      deal: local ? config.deal : "same",
      players: roundPlayersFrom(ctx.seats).map((p) => ({ ...p, ...ageAdjust(config, p.ageGroup) })),
      round: 0,
      phase: "look",
      phaseStartedAt: ctx.now,
      phaseEndsAt: ctx.now,
      scene: { packId: "", sceneName: "", slots: [], gapIndex: 0, missingId: "", distractors: [] },
      board: [],
      choices: {},
      answers: {},
      skipped: [],
      turn: null,
      reveal: null,
      history: [],
      packsUsed: [],
      rng: ctx.seed,
    };
    return startRound(base, ctx.now);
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
    if (perTurn(state)) return { ok: true, state: revealTurn(next, actorId, ctx.now) };
    if (state.local) return { ok: true, state: afterLocalSharedTurn(next, ctx.now) };
    const all = state.players.every((p) => p.id in answers);
    return { ok: true, state: all ? revealShared(next, ctx.now) : next };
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
        if (perTurn(state) && state.turn) {
          return { ok: true, state: revealTurn({ ...state, skipped: [...state.skipped, state.turn] }, state.turn, ctx.now) };
        }
        if (state.local && state.turn) {
          return { ok: true, state: afterLocalSharedTurn({ ...state, skipped: [...state.skipped, state.turn] }, ctx.now) };
        }
        return { ok: true, state: revealShared(state, ctx.now) };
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
    const { scene } = state;
    const record = state.phase === "reveal" ? state.history[state.history.length - 1] : undefined;
    const show = Boolean(state.reveal?.showAnswer);
    // The gap stays empty while answering, and while the scene passes on unrevealed
    const hideGap = state.phase === "answer" || (state.phase === "reveal" && !show);
    return {
      phase: state.phase,
      perTurn: perTurn(state),
      round: Math.min(state.round + 1, state.config.rounds),
      totalRounds: state.config.rounds,
      sceneName: scene.sceneName,
      phaseEndsAt: state.phase === "finished" ? null : state.phaseEndsAt,
      scene: scene.slots.map((slot, i) => (hideGap && i === scene.gapIndex ? { ...slot, itemId: null } : slot)),
      gapIndex: state.phase === "look" ? null : scene.gapIndex,
      board: state.board,
      myChoices: Object.fromEntries(ids.filter((id) => state.choices[id]).map((id) => [id, state.choices[id]])),
      myAnswers: Object.fromEntries(ids.filter((id) => state.answers[id]).map((id) => [id, state.answers[id].choiceId])),
      answeredIds: [...Object.keys(state.answers), ...state.skipped],
      turn: state.turn,
      players: state.players.map(({ id, name, avatar, ageGroup, score }) => ({ id, name, avatar, ageGroup, score })),
      reveal:
        record && state.reveal
          ? {
              forPlayer: state.reveal.forPlayer,
              showAnswer: show,
              missingId: show ? record.missingId : null,
              results: show
                ? record.results
                : Object.fromEntries(Object.entries(record.results).map(([id, r]) => [id, { ...r, choiceId: null }])),
            }
          : null,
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
    const stats = new Map(state.players.map((p) => [p.id, { correct: 0, fastest: Infinity, answered: 0, goes: 0 }]));
    for (const r of state.history) {
      for (const [id, res] of Object.entries(r.results)) {
        const s = stats.get(id)!;
        s.goes += 1;
        if (r.answers[id]) s.answered += 1;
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
      const s = stats.get(memory)!;
      special.push(award(byId.get(memory)!, "elephant-memory", "Elephant Memory", "Remembered the most", `${s.correct} of ${s.goes} spotted`));
    }
    const quick = ids
      .filter((id) => id !== memory && Number.isFinite(stats.get(id)!.fastest))
      .sort((a, b) => stats.get(a)!.fastest - stats.get(b)!.fastest)[0];
    if (quick) {
      special.push(award(byId.get(quick)!, "quickest-spotter", "Quickest Spotter", "Fastest correct answer", `${(stats.get(quick)!.fastest / 1000).toFixed(1)} s`));
    }
    return withEveryoneAwarded(special, state.players, (id) => stats.get(id)!.answered === stats.get(id)!.goes);
  }

  renamePlayer(state: SpotState, playerId: string, name: string): SpotState {
    return { ...state, players: state.players.map((p) => (p.id === playerId ? { ...p, name } : p)) };
  }

  progress(state: SpotState) {
    return { done: state.phase === "finished" ? state.config.rounds : state.round, total: state.config.rounds };
  }

  /** One device: whoever's go it is (per turn this includes their look and their reveal). */
  playerOnTurn(state: SpotState): string | null {
    return state.local ? state.turn : null;
  }

  resume(state: SpotState, pausedAt: number, now: number): SpotState {
    const stopped = Math.max(0, now - pausedAt);
    return { ...state, phaseStartedAt: state.phaseStartedAt + stopped, phaseEndsAt: state.phaseEndsAt + stopped };
  }
}

export const spotTheMissingModule = new SpotTheMissingModule();
