import { z } from "zod";
import { rankSorted } from "@/engine/session";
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
import {
  applyMove,
  computeAwards,
  createGame,
  createPlayer,
  serializeGameState,
  sortPlayersByRank,
  type DictLevel,
  type Dictionary,
  type TargetPair,
  type WordLength,
  type AgeGroup as WordShiftAgeGroup,
  type GameConfig,
  type GameEvent,
  type GameState,
  type Move,
} from "./core";
import { createWordShiftConfig, updateWordShiftConfig } from "./config";
import type { PendingChallenge, WordShiftAction, WordShiftHostCommand, WordShiftView } from "./protocol";

/** WordShift's state inside a room: the core game plus the room-only challenge flow. */
export interface WordShiftRoomState {
  core: GameState;
  pendingChallenge: PendingChallenge | null;
  /** How the last go went ("Dad: GOLD +15"), shown before the next turn */
  lastTurn: TurnSummary | null;
  /** Counts goes, so every summary has its own id */
  turnSeq: number;
}

/** Compare the game before and after a move to describe the go that just ended (if one did). */
function summarize(prev: GameState, next: GameState, move: Move, events: readonly GameEvent[], seq: number): TurnSummary | null {
  const id = `t${seq}`;
  if (next.ladder.length > prev.ladder.length) {
    const step = next.ladder[next.ladder.length - 1];
    if (!step.playerId) return null;
    return {
      id,
      playerId: step.playerId,
      title: step.word,
      tiles: step.word,
      detail: step.bonuses?.length ? step.bonuses.join(" · ") : undefined,
      points: step.points,
      outcome: "good",
    };
  }
  const turnMoved = prev.turnIndex !== next.turnIndex || prev.round !== next.round || prev.status !== next.status;
  const who = prev.players[prev.turnIndex];
  if (!turnMoved || !who || prev.config.mode === "fastest") return null;
  const exploded = events.some((e) => e.type === "bombExploded");
  const title = exploded
    ? "BOOM! The bomb went off"
    : move.type === "pass"
      ? "Passed"
      : move.type === "timeout"
        ? prev.config.mode === "sprint"
          ? "Sprint over!"
          : "Time ran out"
        : "Out of tries";
  return { id, playerId: who.id, title, points: null, outcome: "miss" };
}

/** Kept between games in the same room: words the host has approved. */
interface WordShiftMemory {
  customWords: string[];
}

const ActionSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("submit"), word: z.string().min(1).max(12), lucky: z.boolean().optional() }),
  z.object({ type: z.literal("hint") }),
  z.object({ type: z.literal("pass") }),
  z.object({ type: z.literal("challenge") }),
]) satisfies z.ZodType<WordShiftAction>;

const HostSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("resolveChallenge"), approve: z.boolean() }),
]) satisfies z.ZodType<WordShiftHostCommand>;

function customWordsOf(memory: unknown): string[] {
  return (memory as WordShiftMemory | undefined)?.customWords ?? [];
}

/** WordShift has no Little mode; Little players play as Juniors (or join as Helpers). */
function toWordShiftAge(age: AgeGroup): WordShiftAgeGroup {
  return age === "little" ? "junior" : age;
}

/**
 * Where word lists come from: files on the server, or packs already loaded in the
 * browser for one-device play (see `module.local.ts`).
 */
export interface WordShiftDictionaries {
  dictionary(level: DictLevel, length: WordLength, customWords: string[]): Dictionary;
  targets(length: WordLength, level?: DictLevel): TargetPair[];
}

function nextCoreDeadline(state: GameState): { at: number; kind: "timeout" | "resolveArena" } | null {
  if (state.status === "finished") return null;

  // Arena grace window takes priority once someone answers
  if (state.config.mode === "fastest" && state.arenaGraceEndsAt !== null) {
    return { at: state.arenaGraceEndsAt, kind: "resolveArena" };
  }

  const candidates: Array<{ at: number; kind: "timeout" | "resolveArena" }> = [];
  if (state.turnEndsAt !== null) {
    candidates.push({
      at: state.turnEndsAt,
      kind: state.config.mode === "fastest" ? "resolveArena" : "timeout",
    });
  }
  if (state.gameEndsAt !== null) candidates.push({ at: state.gameEndsAt, kind: "timeout" });
  if (state.bombExplodesAt !== null) candidates.push({ at: state.bombExplodesAt, kind: "timeout" });
  if (candidates.length === 0) return null;
  candidates.sort((a, b) => a.at - b.at);
  return candidates[0];
}

export class WordShiftModule implements GameModule<GameConfig, WordShiftRoomState, WordShiftView> {
  constructor(private readonly words: WordShiftDictionaries) {}

  readonly id = "wordshift";
  readonly title = "WordShift";
  readonly accent = "wordshift" as const;
  readonly minAge = "junior" as const;
  readonly pattern = "turns" as const;

  createConfig(preset: Preset, overrides: unknown) {
    return createWordShiftConfig(preset, overrides);
  }

  updateConfig(current: GameConfig, overrides: unknown, preset?: PresetChoice) {
    return updateWordShiftConfig(current, overrides, preset);
  }

  create(config: GameConfig, ctx: GameContext & { seed: number }): WordShiftRoomState {
    const { seed } = ctx;
    const dict = this.dictFor(config, customWordsOf(ctx.memory));

    let effectiveConfig: GameConfig = { ...config };
    // Auto-pick a Target Ladder pair if target mode has no target word specified
    if (effectiveConfig.mode === "target" && !effectiveConfig.targetWord) {
      const candidates = this.words.targets(effectiveConfig.wordLength, effectiveConfig.dictionary);
      const fallback = candidates.length > 0 ? candidates : this.words.targets(effectiveConfig.wordLength);
      if (fallback.length > 0) {
        const picked = fallback[Math.abs(seed) % fallback.length];
        effectiveConfig = {
          ...effectiveConfig,
          startWord: picked.start,
          targetWord: picked.target,
          targetPar: picked.par,
        };
      }
    }

    // Helpers sit with a player and never take a turn
    const players = ctx.seats.filter((seat) => seat.role === "player").map((seat) =>
      createPlayer({
        id: seat.id,
        name: seat.name,
        avatar: seat.avatar,
        ageGroup: toWordShiftAge(seat.ageGroup),
      })
    );
    const coop = ctx.scoring === "coop" || effectiveConfig.coop;
    return {
      core: createGame({ ...effectiveConfig, coop }, players, dict, seed, ctx.now),
      pendingChallenge: null,
      lastTurn: null,
      turnSeq: 0,
    };
  }

  private dictFor(config: GameConfig, customWords: string[]): Dictionary {
    return this.words.dictionary(config.dictionary, config.wordLength, customWords);
  }

  /** Applies a core move with the room's approved words, wrapping the result. */
  private move(
    state: WordShiftRoomState,
    move: Move,
    customWords: string[],
    clearChallenge: boolean
  ): ModuleResult<WordShiftRoomState> {
    const res = applyMove(state.core, move, this.dictFor(state.core.config, customWords));
    const withSummary = (core: GameState, events: readonly GameEvent[]) => {
      const seq = state.turnSeq + 1;
      const summary = summarize(state.core, core, move, events, seq);
      return summary ? { lastTurn: summary, turnSeq: seq } : { lastTurn: state.lastTurn, turnSeq: state.turnSeq };
    };
    if (!res.ok) {
      return {
        ok: false,
        reason: res.reason,
        message: res.message,
        // A wrong word can still end the turn (out of tries)
        state: res.state ? { ...state, core: res.state, ...withSummary(res.state, []) } : undefined,
      };
    }
    return {
      ok: true,
      state: {
        core: res.state,
        pendingChallenge: clearChallenge ? null : state.pendingChallenge,
        ...withSummary(res.state, res.events),
      },
      events: res.events,
    };
  }

  onAction(
    state: WordShiftRoomState,
    actorId: string,
    rawAction: unknown,
    ctx: ActionContext
  ): ModuleResult<WordShiftRoomState> {
    const parsed = ActionSchema.safeParse(rawAction);
    if (!parsed.success) return { ok: false, reason: "badAction", message: "That move isn't understood." };
    const action = parsed.data;
    const customWords = customWordsOf(ctx.memory);

    switch (action.type) {
      case "submit":
        return this.move(
          state,
          { type: "submit", playerId: actorId, word: action.word, at: ctx.now, lucky: action.lucky },
          customWords,
          true
        );
      case "hint":
        return this.move(state, { type: "hint", playerId: actorId, at: ctx.now }, customWords, false);
      case "pass":
        return this.move(state, { type: "pass", playerId: actorId, at: ctx.now }, customWords, true);
      case "challenge": {
        const last = state.core.lastRejected;
        if (!last) return { ok: false, reason: "noChallenge", message: "Nothing to challenge right now." };
        if (last.reason !== "notAWord") {
          return { ok: false, reason: "noChallenge", message: "Only dictionary rejections can be challenged." };
        }
        if (!ctx.controlledIds.includes(last.playerId)) {
          return {
            ok: false,
            reason: "noChallenge",
            message: "Only the player whose word was rejected can challenge.",
          };
        }
        const seat = ctx.seats.find((s) => s.id === last.playerId);
        return {
          ok: true,
          state: {
            ...state,
            pendingChallenge: {
              playerId: last.playerId,
              playerName: seat?.name ?? "",
              word: last.word,
              createdAt: ctx.now,
            },
          },
        };
      }
    }
  }

  onHost(state: WordShiftRoomState, rawCommand: unknown, ctx: GameContext): ModuleResult<WordShiftRoomState> {
    const parsed = HostSchema.safeParse(rawCommand);
    if (!parsed.success) return { ok: false, reason: "badCommand", message: "That command isn't understood." };
    const challenge = state.pendingChallenge;
    if (!challenge) return { ok: false, reason: "noChallenge", message: "No pending challenge." };

    const cleared = { ...state, pendingChallenge: null };
    if (!parsed.data.approve) return { ok: true, state: cleared };

    const upper = challenge.word.toUpperCase();
    const before = customWordsOf(ctx.memory);
    const customWords = before.includes(upper) ? before : [...before, upper];
    const memory: WordShiftMemory = { customWords };
    const res = this.move(
      cleared,
      { type: "approveChallenge", word: upper, playerId: challenge.playerId, at: ctx.now },
      customWords,
      true
    );
    return res.ok ? { ...res, memory } : { ok: true, state: cleared, memory };
  }

  onTimer(state: WordShiftRoomState, ctx: GameContext): ModuleResult<WordShiftRoomState> {
    const deadline = nextCoreDeadline(state.core);
    if (!deadline) return { ok: false, reason: "noDeadline", message: "Nothing is due." };
    const move: Move =
      deadline.kind === "resolveArena" ? { type: "resolveArena", at: ctx.now } : { type: "timeout", at: ctx.now };
    return this.move(state, move, customWordsOf(ctx.memory), false);
  }

  nextDeadline(state: WordShiftRoomState): number | null {
    return nextCoreDeadline(state.core)?.at ?? null;
  }

  publicView(state: WordShiftRoomState): WordShiftView {
    const serialized = serializeGameState(state.core);
    // Keep Pass the Bomb's fuse hidden: strip the fuse time AND the random-number state it is
    // derived from (seed, rngState), otherwise a client could replay the PRNG and predict it.
    return {
      ...serialized,
      bombExplodesAt: null,
      seed: 0,
      rngState: 0,
      pendingChallenge: state.pendingChallenge,
    };
  }

  isFinished(state: WordShiftRoomState): boolean {
    return state.core.status === "finished";
  }

  awards(state: WordShiftRoomState): Award[] {
    return computeAwards(state.core);
  }

  /** Same order as the game-over headline: score, then words made, then average answer speed. */
  placements(state: WordShiftRoomState): Placement[] {
    if (state.core.config.coop) {
      return state.core.players.map((p) => ({ playerId: p.id, rank: 1 }));
    }
    const avg = (p: { validWords: number; totalAnswerMs: number }) =>
      p.validWords > 0 ? p.totalAnswerMs / p.validWords : Infinity;
    const sorted = sortPlayersByRank(state.core.players).map((p) => ({ ...p, playerId: p.id }));
    return rankSorted(
      sorted,
      (a, b) => a.score === b.score && a.validWords === b.validWords && avg(a) === avg(b)
    );
  }

  /** Rounds or words towards the game's end (open-ended modes report rounds with no total). */
  progress(state: WordShiftRoomState) {
    const { config, round, ladder } = state.core;
    const words = ladder.filter((s) => s.playerId !== null).length;
    if (config.end.kind === "words") return { done: words, total: config.end.value ?? 0 };
    if (config.end.kind === "rounds") return { done: Math.max(0, round - 1), total: config.end.value ?? 0 };
    return { done: Math.max(0, round - 1), total: 0 };
  }

  lastTurn(state: WordShiftRoomState): TurnSummary | null {
    return state.lastTurn;
  }

  playerOnTurn(state: WordShiftRoomState): string | null {
    if (state.core.config.mode === "fastest") return null;
    return state.core.players[state.core.turnIndex]?.id ?? null;
  }

  renamePlayer(state: WordShiftRoomState, playerId: string, name: string): WordShiftRoomState {
    return {
      ...state,
      core: {
        ...state.core,
        players: state.core.players.map((p) => (p.id === playerId ? { ...p, name } : p)),
      },
    };
  }

  /**
   * Restart the clocks after a pause or a one-device handoff: the turn timer, the hidden bomb
   * fuse, a timed game's end and the arena grace window all carry on from where they stopped,
   * and the answer-speed clock doesn't count the time the game was stopped.
   */
  resume(state: WordShiftRoomState, pausedAt: number, now: number): WordShiftRoomState {
    const core = state.core;
    const stopped = Math.max(0, now - pausedAt);
    const shift = (at: number | null) => (at === null ? null : now + Math.max(1000, at - pausedAt));
    return {
      ...state,
      core: {
        ...core,
        turnStartedAt: core.turnStartedAt + stopped,
        turnEndsAt: shift(core.turnEndsAt),
        bombExplodesAt: shift(core.bombExplodesAt),
        gameEndsAt: shift(core.gameEndsAt),
        arenaGraceEndsAt: shift(core.arenaGraceEndsAt),
      },
    };
  }
}

export function createWordShiftModule(words: WordShiftDictionaries): WordShiftModule {
  return new WordShiftModule(words);
}
