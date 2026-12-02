import type { RoomSnapshot } from "@/engine/types";
import type { GameConfig, GameEvent, SerializedGameState } from "./core";

/** Shared between the WordShift server module and its online screens (no server imports). */
export interface PendingChallenge {
  playerId: string;
  playerName: string;
  word: string;
  createdAt: number;
}

/** What phones and the TV receive as `snapshot.game`. */
export interface WordShiftView extends SerializedGameState {
  pendingChallenge: PendingChallenge | null;
}

export type WordShiftSnapshot = RoomSnapshot<GameConfig, WordShiftView>;

export type WordShiftAction =
  | { type: "submit"; word: string; lucky?: boolean }
  | { type: "hint" }
  | { type: "pass" }
  | { type: "challenge" };

export type WordShiftHostCommand = { type: "resolveChallenge"; approve: boolean };

/** One banner line for the big moments in a batch of events, or null. */
export function describeWordShiftEvents(events: readonly GameEvent[]): string | null {
  let banner: string | null = null;
  for (const ev of events) {
    if (ev.type === "checkmate") {
      banner = `Checkmate! +${ev.bonus} bonus! New word: ${ev.newWord}`;
    } else if (ev.type === "modifierDrawn") {
      banner = `Modifier Card: ${ev.card.name} — ${ev.card.description}`;
    } else if (ev.type === "bombExploded") {
      banner = `BOOM! The fuse ran out! (${ev.livesLeft} lives left)`;
    } else if (ev.type === "targetReached") {
      banner = `Target reached in ${ev.steps} steps! ${"⭐".repeat(ev.stars ?? 3)}`;
    } else if (ev.type === "arenaWinner") {
      banner = `First answer: ${ev.word} (+${ev.points} pts)! 2s grace window open!`;
    } else if (ev.type === "scored" && ev.lucky) {
      banner = `Lucky! "${ev.word}" counted for +${ev.points} pts!`;
    }
  }
  return banner;
}
