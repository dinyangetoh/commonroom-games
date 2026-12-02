"use client";

import { useEffect } from "react";
import type { RoomSnapshot } from "@/engine/types";
import { getCatalogEntry } from "@/games/catalog";
import { speakText } from "@/lib/speech";
import { GameHeader } from "@/ui-kit/game/GameHeader";
import { PlayerStrip } from "@/ui-kit/game/PlayerStrip";
import { AWARDS, BRAVE_ARTIST, type DoodleSnapshot } from "../protocol";
import { DrawingView } from "./DrawingView";

const iconOf = (id: string) => [...AWARDS, BRAVE_ARTIST].find((a) => a.id === id)?.icon ?? "🏅";

export function DoodleTv({ snapshot: raw }: { snapshot: RoomSnapshot; banner: string | null }) {
  const snapshot = raw as DoodleSnapshot;
  const game = snapshot.game;
  const entry = getCatalogEntry("finish-the-doodle")!;
  const name = (id: string) => snapshot.players.find((p) => p.id === id)?.name ?? "";
  const owner = game?.current?.ownerId;

  useEffect(() => {
    if (game?.phase === "draw") speakText(game.prompt.text);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [game?.phase]);
  useEffect(() => {
    if (owner) speakText(`Here's ${name(owner)}'s drawing!`);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [owner]);

  if (!game) return null;
  const players = snapshot.players.filter((p) => p.role === "player");

  return (
    <div className="flex flex-col gap-7">
      <GameHeader
        game={entry}
        subtitle={game.phase === "gallery" ? `Drawing ${game.shown} of ${game.total}` : game.phase === "awards" ? "Award time!" : game.prompt.text}
        endsAt={game.phase === "finished" ? undefined : game.phaseEndsAt}
        totalSeconds={game.phase === "draw" ? snapshot.config.drawSeconds : game.phase === "gallery" ? snapshot.config.gallerySeconds : snapshot.config.awardSeconds}
        paused={snapshot.paused}
        variant="tv"
      />

      {game.phase === "draw" && (
        <div className="flex items-center justify-center gap-14">
          <DrawingView strokes={[]} outline={game.prompt.outline} size={460} />
          <div className="flex max-w-xl flex-col gap-6">
            <p className="font-display text-[80px] font-extrabold leading-none">
              {game.prompt.icon} {game.prompt.text}
            </p>
            <p className="text-[30px] text-muted">
              {game.submittedIds.length} of {players.length} drawings done
            </p>
          </div>
        </div>
      )}

      {game.phase === "gallery" && game.current && (
        <figure className="flex flex-col items-center gap-4">
          <DrawingView strokes={game.current.strokes} outline={game.prompt.outline} size={580} className="animate-pop" />
          <figcaption className="font-display text-[54px] font-extrabold">by {name(game.current.ownerId)}</figcaption>
        </figure>
      )}

      {(game.phase === "awards" || game.phase === "finished") && (
        <div className="flex flex-wrap justify-center gap-8">
          {game.entries.map((e) => (
            <figure key={e.ownerId} className="flex flex-col items-center gap-2">
              <DrawingView strokes={e.strokes} outline={game.prompt.outline} size={game.entries.length > 4 ? 260 : 340} />
              <figcaption className="font-display text-[32px] font-bold">{name(e.ownerId)}&apos;s</figcaption>
              <span className="text-[40px]">{e.awards.map(iconOf).join(" ")}</span>
            </figure>
          ))}
        </div>
      )}

      {game.phase === "draw" && <PlayerStrip players={players} doneIds={game.submittedIds} />}
      {game.phase === "awards" && <PlayerStrip players={players} doneIds={game.doneIds} />}
    </div>
  );
}
