import type { RoomSnapshot } from "@/engine/types";
import { ResultHeadline } from "../components/ResultHeadline";
import { Scoreboard } from "../components/Scoreboard";
import { WordLadder } from "../components/WordLadder";
import type { WordShiftRoomSnapshot } from "./shared";

/** WordShift's part of Game Over: who won (and how a tie was settled), scores and the ladder. */
export function WordShiftGameOverSummary({ snapshot: raw, variant }: { snapshot: RoomSnapshot; variant: "phone" | "tv" }) {
  const game = (raw as WordShiftRoomSnapshot).game;
  if (!game) return null;
  const tv = variant === "tv";
  const isArena = game.config.mode === "fastest";
  return (
    <div className="flex flex-col gap-5">
      <div className="text-center">
        <ResultHeadline players={game.players} finishReason={game.finishReason} coop={game.config.coop} variant={variant} />
        {game.coopStars && <div className={tv ? "pt-3 text-6xl" : "pt-2 text-4xl"}>{"⭐".repeat(game.coopStars)}</div>}
      </div>
      <div className={`grid gap-4 ${tv ? "grid-cols-2" : "grid-cols-1 md:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2"}`}>
        <div className="sb-card p-4">
          <h3 className={`mb-2 font-display font-bold ${tv ? "text-3xl" : "text-lg"}`}>WordShift scores</h3>
          <Scoreboard players={game.players} isArena={isArena} dark={tv} compact={!tv} />
        </div>
        <div className="sb-card max-h-[360px] overflow-y-auto p-4">
          <h3 className={`mb-2 font-display font-bold ${tv ? "text-3xl" : "text-lg"}`}>The ladder ({game.ladder.length} words)</h3>
          <WordLadder ladder={game.ladder} dark={tv} maxVisible={tv ? 8 : 40} />
        </div>
      </div>
    </div>
  );
}
