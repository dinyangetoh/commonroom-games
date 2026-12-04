import type { RoomSnapshot } from "@/engine/types";
import type { SpotConfig } from "./config";

export interface SceneSlot {
  /** null while the picture is missing (answer phase) */
  itemId: string | null;
  tilt: number;
}

export interface SpotRoundResult {
  choiceId: string | null;
  correct: boolean;
  points: number;
}

/** During "answer" the scene has a null slot and nothing names the missing picture. */
export interface SpotView {
  phase: "look" | "answer" | "reveal" | "finished";
  /** One device with its own scene per player: each go is looked at and revealed on its own */
  perTurn: boolean;
  round: number;
  totalRounds: number;
  sceneName: string;
  phaseEndsAt: number | null;
  scene: SceneSlot[];
  /** Index of the slot that empties (shown as "?" while answering) */
  gapIndex: number | null;
  board: string[];
  myChoices: Record<string, string[]>;
  myAnswers: Record<string, string>;
  answeredIds: string[];
  turn: string | null;
  players: Array<{ id: string; name: string; avatar: string; ageGroup: string; score: number }>;
  reveal: {
    /** Whose go this reveal is for (null: everyone's) */
    forPlayer: string | null;
    /** False while the same scene passes on to the next player ("retry") */
    showAnswer: boolean;
    missingId: string | null;
    results: Record<string, SpotRoundResult>;
  } | null;
}

export type SpotSnapshot = RoomSnapshot<SpotConfig, SpotView>;
export type SpotAction = { type: "answer"; choiceId: string };
export type SpotHostCommand = { type: "next" };
