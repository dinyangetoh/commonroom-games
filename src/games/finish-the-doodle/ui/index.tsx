import type { RoomSnapshot } from "@/engine/types";
import type { GameUi } from "../../ui";
import type { DoodleConfig } from "../config";
import { AWARDS, BRAVE_ARTIST, type DoodleSnapshot } from "../protocol";
import { DoodleController } from "./Controller";
import { DrawingView } from "./DrawingView";
import { DoodleTv } from "./Tv";

const titleOf = (id: string) => [...AWARDS, BRAVE_ARTIST].find((a) => a.id === id);

/** Every drawing wins: the gallery with each drawing's awards. */
function DoodleGameOver({ snapshot, variant }: { snapshot: RoomSnapshot; variant: "phone" | "tv" }) {
  const game = (snapshot as DoodleSnapshot).game;
  if (!game) return null;
  const tv = variant === "tv";
  const name = (id: string) => snapshot.players.find((p) => p.id === id)?.name ?? "";
  return (
    <div className="flex flex-col gap-5">
      <h2 className={`text-center font-display font-extrabold ${tv ? "text-[96px] leading-none" : "text-[34px]"}`}>Every drawing wins!</h2>
      <div className={`grid gap-4 ${tv ? "grid-cols-4" : "grid-cols-2"}`}>
        {game.entries.map((e) => (
          <figure key={e.ownerId} className="sb-card flex flex-col items-center gap-2 p-3">
            <DrawingView strokes={e.strokes} outline={game.prompt.outline} size={tv ? 300 : 150} className="h-auto w-full" />
            <figcaption className={`text-center font-display font-bold ${tv ? "text-[30px]" : ""}`}>{name(e.ownerId)}</figcaption>
            <span className={`text-center ${tv ? "text-[24px]" : "text-sm"}`}>
              {[...new Set(e.awards)].map((id) => `${titleOf(id)?.icon} ${titleOf(id)?.title}`).join(" · ")}
            </span>
          </figure>
        ))}
      </div>
    </div>
  );
}

export const doodleUi: GameUi = {
  Controller: DoodleController,
  Tv: DoodleTv,
  GameOverSummary: DoodleGameOver,
  describeEvents: () => null,
  describeConfig: (config) => {
    const c = config as DoodleConfig;
    return `${c.drawSeconds} s to draw · every drawing wins`;
  },
};
