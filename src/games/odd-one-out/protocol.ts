import type { RoomSnapshot } from "@/engine/types";
import type { OddOneOutConfig } from "./config";

export interface OddPlayerView {
  id: string;
  name: string;
  avatar: string;
  ageGroup: string;
  score: number;
}

export interface OddRoundResult {
  choiceId: string | null;
  correct: boolean;
  allowed: boolean;
  points: number;
}

/**
 * What screens receive. During the question there is no answer anywhere in it:
 * no odd id, no set id, nobody's picks (only who has answered).
 */
export interface OddOneOutView {
  phase: "question" | "reveal" | "finished";
  /** One device with its own pictures per player: each go is revealed on its own */
  perTurn: boolean;
  round: number;
  totalRounds: number;
  phaseEndsAt: number | null;
  /** The board as the TV shows it (per turn: the current player's pictures) */
  board: string[];
  /** This device's players' own choices (a Little player sees 3) */
  myChoices: Record<string, string[]>;
  /** This device's players' current picks (they can change until the reveal) */
  myAnswers: Record<string, string>;
  answeredIds: string[];
  /** One device: whose quick turn it is */
  turn: string | null;
  players: OddPlayerView[];
  reveal: {
    /** Whose go this reveal is for (null: everyone's) */
    forPlayer: string | null;
    /** False while the same pictures pass on to the next player ("retry") */
    showAnswer: boolean;
    oddId: string | null;
    reason: string;
    alternatives: Array<{ id: string; reason: string }>;
    allowed: string[];
    results: Record<string, OddRoundResult>;
  } | null;
}

export type OddOneOutSnapshot = RoomSnapshot<OddOneOutConfig, OddOneOutView>;

export type OddOneOutAction = { type: "answer"; choiceId: string };
export type OddOneOutHostCommand = { type: "allow"; choiceId: string; allowed: boolean } | { type: "next" };
