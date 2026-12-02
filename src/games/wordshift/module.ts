import { z } from "zod";
import type {
  ActionContext,
  AgeGroup,
  Award,
  GameContext,
  GameModule,
  ModuleResult,
  Preset,
  PresetChoice,
} from "@/engine/types";
import {
  applyMove,
  computeAwards,
  createGame,
  createPlayer,
  serializeGameState,
  type AgeGroup as WordShiftAgeGroup,
  type GameConfig,
  type GameState,
  type Move,
} from "./core";
import { createWordShiftConfig, updateWordShiftConfig } from "./config";
import type { PendingChallenge, WordShiftAction, WordShiftHostCommand, WordShiftView } from "./protocol";
import { getServerDictionary, getServerTargets } from "./dictionary-server";

/** WordShift's state inside a room: the core game plus the room-only challenge flow. */
export interface WordShiftRoomState {
  core: GameState;
  pendingChallenge: PendingChallenge | null;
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

function dictFor(config: GameConfig, customWords: string[]) {
  return getServerDictionary(config.dictionary, config.wordLength, customWords);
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
    const dict = dictFor(config, customWordsOf(ctx.memory));

    let effectiveConfig: GameConfig = { ...config };
    // Auto-pick a Target Ladder pair if target mode has no target word specified
    if (effectiveConfig.mode === "target" && !effectiveConfig.targetWord) {
      const candidates = getServerTargets(effectiveConfig.wordLength, effectiveConfig.dictionary);
      const fallback = candidates.length > 0 ? candidates : getServerTargets(effectiveConfig.wordLength);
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

    const players = ctx.seats.map((seat) =>
      createPlayer({
        id: seat.id,
        name: seat.name,
        avatar: seat.avatar,
        ageGroup: toWordShiftAge(seat.ageGroup),
      })
    );
    return { core: createGame(effectiveConfig, players, dict, seed, ctx.now), pendingChallenge: null };
  }

  /** Applies a core move with the room's approved words, wrapping the result. */
  private move(
    state: WordShiftRoomState,
    move: Move,
    customWords: string[],
    clearChallenge: boolean
  ): ModuleResult<WordShiftRoomState> {
    const res = applyMove(state.core, move, dictFor(state.core.config, customWords));
    if (!res.ok) {
      return {
        ok: false,
        reason: res.reason,
        message: res.message,
        state: res.state ? { ...state, core: res.state } : undefined,
      };
    }
    return {
      ok: true,
      state: { core: res.state, pendingChallenge: clearChallenge ? null : state.pendingChallenge },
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

  resume(state: WordShiftRoomState, pausedAt: number, now: number): WordShiftRoomState {
    const { turnEndsAt } = state.core;
    if (turnEndsAt === null) return state;
    return { ...state, core: { ...state.core, turnEndsAt: now + Math.max(1000, turnEndsAt - pausedAt) } };
  }
}

export const wordShiftModule = new WordShiftModule();
