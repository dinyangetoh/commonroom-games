import type { RoomSnapshot } from "@/engine/types";
import { ScoredGameOver } from "@/ui-kit/game/ScoredGameOver";
import type { GameUi } from "../../ui";
import type { OddOneOutConfig } from "../config";
import type { OddOneOutSnapshot } from "../protocol";
import { OddOneOutController } from "./Controller";
import { OddOneOutSettings } from "./Settings";
import { OddOneOutTv } from "./Tv";

function OddOneOutGameOver({ snapshot, variant }: { snapshot: RoomSnapshot; variant: "phone" | "tv" }) {
  const game = (snapshot as OddOneOutSnapshot).game;
  if (!game) return null;
  return <ScoredGameOver players={game.players} variant={variant} />;
}

export const oddOneOutUi: GameUi = {
  Controller: OddOneOutController,
  Tv: OddOneOutTv,
  GameOverSummary: OddOneOutGameOver,
  Settings: OddOneOutSettings,
  describeEvents: () => null,
  describeConfig: (config) => {
    const c = config as OddOneOutConfig;
    return `${c.rounds} rounds · ${c.choices} pictures`;
  },
};
