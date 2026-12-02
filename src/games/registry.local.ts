"use client";

import type { AnyGameModule, GameRegistry } from "@/engine/types";
import type { GameConfig } from "./wordshift/core";
import { oddOneOutModule } from "./odd-one-out/module";
import { colorHuntModule } from "./color-hunt/module";
import { finishTheDoodleModule } from "./finish-the-doodle/module";
import { spotTheMissingModule } from "./spot-the-missing/module";
import { localWordShiftModule, prepareLocalWordShift } from "./wordshift/module.local";

/** Every game one-device play can run in the browser. */
const modules: Record<string, AnyGameModule> = {
  [localWordShiftModule.id]: localWordShiftModule,
  [oddOneOutModule.id]: oddOneOutModule,
  [spotTheMissingModule.id]: spotTheMissingModule,
  [colorHuntModule.id]: colorHuntModule,
  [finishTheDoodleModule.id]: finishTheDoodleModule,
};

export const localGameRegistry: GameRegistry = {
  get: (gameId) => modules[gameId],
};

/** Loads anything a game needs before it can start on this device (e.g. word lists). */
export async function prepareLocalGame(gameId: string, config: unknown): Promise<void> {
  if (gameId === localWordShiftModule.id) await prepareLocalWordShift(config as GameConfig);
}
