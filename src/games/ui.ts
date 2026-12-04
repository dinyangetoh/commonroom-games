"use client";

import type { ComponentType } from "react";
import type { GameEventLike, PresetChoice, RoomSnapshot } from "@/engine/types";
import type { RoomClient } from "@/ui-kit/session/room-client";
import { colorHuntUi } from "./color-hunt/ui";
import { doodleUi } from "./finish-the-doodle/ui";
import { oddOneOutUi } from "./odd-one-out/ui";
import { spotUi } from "./spot-the-missing/ui";
import { wordShiftUi } from "./wordshift/ui";

/** The screens each game brings; the suite shell supplies everything around them. */
export interface GameUi {
  /** The phone during a game (one device: the shared device) */
  Controller: ComponentType<{ client: RoomClient }>;
  /** The big screen during a game */
  Tv: ComponentType<{ snapshot: RoomSnapshot; banner: string | null }>;
  /** Headline and final standings for the Game Over screen */
  GameOverSummary: ComponentType<{ snapshot: RoomSnapshot; variant: "phone" | "tv" }>;
  /** The host's "Custom" rules panel between games */
  Settings?: ComponentType<{
    config: unknown;
    onChange: (overrides: unknown, preset?: PresetChoice) => void;
    /** One device passed round (some rules only matter there) */
    local: boolean;
  }>;
  /** One banner line for big moments ("Checkmate!") */
  describeEvents(events: GameEventLike[]): string | null;
  /** A short line about tonight's settings ("4-letter words · Classic") */
  describeConfig(config: unknown): string;
}

export const GAME_UI: Record<string, GameUi> = {
  wordshift: wordShiftUi,
  "odd-one-out": oddOneOutUi,
  "spot-the-missing": spotUi,
  "color-hunt": colorHuntUi,
  "finish-the-doodle": doodleUi,
};
