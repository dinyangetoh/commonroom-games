import { getServerDictionary, getServerTargets } from "./dictionary-server";
import { createWordShiftModule } from "./module";

/** WordShift as the server runs it, reading word lists from disk. */
export const wordShiftModule = createWordShiftModule({
  dictionary: (level, length, customWords) => getServerDictionary(level, length, customWords),
  targets: (length, level) => getServerTargets(length, level),
});
