"use client";

import type { GameConfig } from "./core";
import {
  getLoadedClientDictionary,
  getLoadedClientTargets,
  loadClientDictionary,
  loadClientTargets,
} from "./dictionary-client";
import { createWordShiftModule } from "./module";

/** WordShift as one-device play runs it in the browser. Call `prepareLocalWordShift` first. */
export const localWordShiftModule = createWordShiftModule({
  dictionary: (level, length, customWords) => getLoadedClientDictionary(level, length, customWords),
  targets: (length, level) =>
    getLoadedClientTargets().filter((t) => t.length === length && (level === undefined || t.level === level)),
});

/** Loads the word pack (and target pairs) a config needs, so the game can start offline-fast. */
export async function prepareLocalWordShift(config: GameConfig): Promise<void> {
  await Promise.all([
    loadClientDictionary(config.dictionary, config.wordLength),
    config.mode === "target" ? loadClientTargets() : Promise.resolve([]),
  ]);
}
