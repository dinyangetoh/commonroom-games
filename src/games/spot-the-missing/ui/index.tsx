import type { RoomSnapshot } from "@/engine/types";
import { ScoredGameOver } from "@/ui-kit/game/ScoredGameOver";
import type { GameUi } from "../../ui";
import type { SpotConfig } from "../config";
import type { SpotSnapshot } from "../protocol";
import { SpotController } from "./Controller";
import { SpotSettings } from "./Settings";
import { SpotTv } from "./Tv";

function SpotGameOver({ snapshot, variant }: { snapshot: RoomSnapshot; variant: "phone" | "tv" }) {
  const game = (snapshot as SpotSnapshot).game;
  return game ? <ScoredGameOver players={game.players} variant={variant} /> : null;
}

export const spotUi: GameUi = {
  Controller: SpotController,
  Tv: SpotTv,
  GameOverSummary: SpotGameOver,
  Settings: SpotSettings,
  describeEvents: () => null,
  describeConfig: (config) => {
    const c = config as SpotConfig;
    return `${c.rounds} rounds · ${c.objects} pictures · ${c.lookSeconds} s to look`;
  },
};
