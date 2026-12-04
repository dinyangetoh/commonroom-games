import type { AnyGameModule, GameRegistry } from "@/engine/types";
import { oddOneOutModule } from "./odd-one-out/module";
import { colorHuntModule } from "./color-hunt/module";
import { finishTheDoodleModule } from "./finish-the-doodle/module";
import { spotTheMissingModule } from "./spot-the-missing/module";
import { wordShiftModule } from "./wordshift/module.server";

/** Every game the server can run. Adding a game = one folder + one line here. */
const modules: Record<string, AnyGameModule> = {
  [wordShiftModule.id]: wordShiftModule,
  [oddOneOutModule.id]: oddOneOutModule,
  [spotTheMissingModule.id]: spotTheMissingModule,
  [colorHuntModule.id]: colorHuntModule,
  [finishTheDoodleModule.id]: finishTheDoodleModule,
};

export const gameRegistry: GameRegistry = {
  get: (gameId) => modules[gameId],
};
