import type { AnyGameModule, GameRegistry } from "@/engine/types";
import { wordShiftModule } from "./wordshift/module.server";

/** Every game the server can run. Adding a game = one folder + one line here. */
const modules: Record<string, AnyGameModule> = {
  [wordShiftModule.id]: wordShiftModule,
};

export const gameRegistry: GameRegistry = {
  get: (gameId) => modules[gameId],
};
