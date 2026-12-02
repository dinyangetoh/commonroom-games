import type { RoomSnapshot } from "@/engine/types";
import { effectiveRules, type GameConfig } from "../core";
import type { WordShiftView } from "../protocol";

export type WordShiftRoomSnapshot = RoomSnapshot<GameConfig, WordShiftView>;

export const MODE_NAMES: Record<GameConfig["mode"], string> = {
  classic: "Classic Relay",
  target: "Target Ladder",
  bomb: "Pass the Bomb",
  sprint: "Sprint",
  survival: "Survival",
  fastest: "Fastest Fingers",
};

/** Derived turn info the phone and the TV both need. */
export function turnInfo(game: WordShiftView) {
  const isArena = game.config.mode === "fastest";
  const currentStep = game.ladder[game.ladder.length - 1];
  const onTurn = isArena ? null : game.players[game.turnIndex] ?? null;
  const rules = onTurn
    ? effectiveRules(
        game.config,
        onTurn,
        game.activeModifier,
        game.round,
        game.ladder.filter((s) => s.playerId !== null).length
      )
    : null;
  return { isArena, currentStep, onTurn, rules };
}

export function describeWordShiftConfig(config: GameConfig): string {
  return `${MODE_NAMES[config.mode]} · ${config.wordLength}-letter words`;
}
