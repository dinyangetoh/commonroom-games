import type { GameUi } from "../../ui";
import type { GameConfig, GameEvent } from "../core";
import { describeWordShiftEvents } from "../protocol";
import { WordShiftController } from "./Controller";
import { WordShiftGameOverSummary } from "./GameOverSummary";
import { WordShiftSettings } from "./Settings";
import { describeWordShiftConfig } from "./shared";
import { WordShiftTv } from "./Tv";

export const wordShiftUi: GameUi = {
  Controller: WordShiftController,
  Tv: WordShiftTv,
  GameOverSummary: WordShiftGameOverSummary,
  Settings: WordShiftSettings,
  describeEvents: (events) => describeWordShiftEvents(events as GameEvent[]),
  describeConfig: (config) => describeWordShiftConfig(config as GameConfig),
};
