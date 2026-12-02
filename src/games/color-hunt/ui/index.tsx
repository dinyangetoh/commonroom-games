import type { RoomSnapshot } from "@/engine/types";
import { ScoredGameOver } from "@/ui-kit/game/ScoredGameOver";
import type { GameUi } from "../../ui";
import type { HuntConfig } from "../config";
import type { HuntSnapshot } from "../protocol";
import { ColorHuntController } from "./Controller";
import { ColorHuntTv } from "./Tv";

function HuntGameOver({ snapshot, variant }: { snapshot: RoomSnapshot; variant: "phone" | "tv" }) {
  const game = (snapshot as HuntSnapshot).game;
  return game ? <ScoredGameOver players={game.players} variant={variant} /> : null;
}

export const colorHuntUi: GameUi = {
  Controller: ColorHuntController,
  Tv: ColorHuntTv,
  GameOverSummary: HuntGameOver,
  describeEvents: () => null,
  describeConfig: (config) => {
    const c = config as HuntConfig;
    return `${c.rounds} rounds · ${c.grid}×${c.grid} grid · ${c.combined ? "combined rules" : "simple rules"}${c.colourBlind ? " · colour-blind" : ""}`;
  },
};
