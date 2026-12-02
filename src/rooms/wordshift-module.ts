import {
  applyMove,
  computeAwards,
  createGame,
  createPlayer,
  serializeGameState,
  type GameConfig,
  type GameEvent,
  type GameState,
  type Move,
  type PlayerAward,
  type SerializedGameState,
} from "@/game-core";
import { getServerDictionary, getServerTargets } from "@/lib/dictionary-server";
import type { GameModule, RoomPlayerSeat } from "./game-module";

export class WordShiftModule
  implements GameModule<GameConfig, GameState, Move, SerializedGameState>
{
  readonly id = "wordshift";
  readonly name = "WordShift";

  create(
    config: GameConfig,
    seats: RoomPlayerSeat[],
    seed: number,
    now: number,
    customWords: string[] = []
  ): GameState {
    const dict = getServerDictionary(config.dictionary, config.wordLength, customWords);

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

    const players = seats.map((seat) =>
      createPlayer({
        id: seat.id,
        name: seat.name,
        avatar: seat.avatar,
        ageGroup: seat.ageGroup,
      })
    );
    return createGame(effectiveConfig, players, dict, seed, now);
  }

  applyMove(
    state: GameState,
    move: Move,
    customWords: string[] = []
  ):
    | { ok: true; state: GameState; events: GameEvent[] }
    | { ok: false; reason: string; message: string; state?: GameState } {
    const dict = getServerDictionary(
      state.config.dictionary,
      state.config.wordLength,
      customWords
    );
    return applyMove(state, move, dict);
  }

  publicView(state: GameState): SerializedGameState {
    const serialized = serializeGameState(state);
    // Keep Pass the Bomb's fuse hidden: strip the fuse time AND the random-number state it is
    // derived from (seed, rngState), otherwise a client could replay the PRNG and predict it.
    return {
      ...serialized,
      bombExplodesAt: null,
      seed: 0,
      rngState: 0,
    };
  }

  isFinished(state: GameState): boolean {
    return state.status === "finished";
  }

  getAwards(state: GameState): PlayerAward[] {
    return computeAwards(state);
  }

  getNextDeadline(state: GameState): { at: number; kind: "timeout" | "resolveArena" } | null {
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
    if (state.gameEndsAt !== null) {
      candidates.push({ at: state.gameEndsAt, kind: "timeout" });
    }
    if (state.bombExplodesAt !== null) {
      candidates.push({ at: state.bombExplodesAt, kind: "timeout" });
    }
    if (candidates.length === 0) return null;
    candidates.sort((a, b) => a.at - b.at);
    return candidates[0];
  }
}

export const wordShiftModule = new WordShiftModule();
