import type { RoomSnapshot } from "@/engine/types";
import type { HuntColour, HuntConfig, HuntShape } from "./config";

export interface HuntRule {
  colour?: HuntColour;
  shape?: HuntShape;
}

export interface HuntTile {
  colour: HuntColour;
  shape: HuntShape;
}

/** One player's own grid for this round (only ever sent to that player's device). */
export interface HuntGridView {
  rule: HuntRule;
  side: number;
  tiles: HuntTile[];
  found: number[];
  wrong: number[];
  targets: number;
  /** Found them all, or tapped "I'm done" */
  finished: boolean;
  /** Stopped early with "I'm done" */
  stopped: boolean;
  /** Little and Junior players lose nothing for a wrong tap */
  penalty: boolean;
}

export interface HuntView {
  phase: "hunt" | "reveal" | "finished";
  round: number;
  totalRounds: number;
  phaseEndsAt: number | null;
  /** Each player's rule (the TV shows "Ada's rule: just BLUE") */
  rules: Record<string, HuntRule>;
  /** Progress, never the grids */
  progress: Record<string, { found: number; targets: number; finishOrder: number | null }>;
  myGrids: Record<string, HuntGridView>;
  turn: string | null;
  players: Array<{ id: string; name: string; avatar: string; ageGroup: string; score: number }>;
  results: Record<string, { points: number; correct: number; wrong: number; bonus: number }> | null;
}

export type HuntSnapshot = RoomSnapshot<HuntConfig, HuntView>;
/** "done": stop hunting now and keep what you've found (no finish bonus). */
export type HuntAction = { type: "tap"; index: number } | { type: "done" };
export type HuntHostCommand = { type: "next" };

export const COLOUR_WORD: Record<HuntColour, string> = { red: "RED", blue: "BLUE", yellow: "YELLOW", green: "GREEN", purple: "PURPLE" };
export const SHAPE_WORD: Record<HuntShape, string> = {
  circle: "CIRCLES",
  square: "SQUARES",
  triangle: "TRIANGLES",
  star: "STARS",
  heart: "HEARTS",
};

/** "Tap everything BLUE", "Tap the TRIANGLES", "Tap the BLUE TRIANGLES" */
export function ruleText(rule: HuntRule): string {
  if (rule.colour && rule.shape) return `Tap the ${COLOUR_WORD[rule.colour]} ${SHAPE_WORD[rule.shape]}`;
  if (rule.colour) return `Tap everything ${COLOUR_WORD[rule.colour]}`;
  return `Tap the ${SHAPE_WORD[rule.shape!]}`;
}

export function matches(tile: HuntTile, rule: HuntRule): boolean {
  return (!rule.colour || tile.colour === rule.colour) && (!rule.shape || tile.shape === rule.shape);
}
