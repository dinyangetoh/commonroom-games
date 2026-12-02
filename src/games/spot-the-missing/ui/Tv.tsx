"use client";

import { useEffect } from "react";
import type { RoomSnapshot } from "@/engine/types";
import { getCatalogEntry } from "@/games/catalog";
import { speakText } from "@/lib/speech";
import { GameHeader } from "@/ui-kit/game/GameHeader";
import { pictureLabel } from "@/ui-kit/game/Picture";
import { PlayerStrip } from "@/ui-kit/game/PlayerStrip";
import { SceneGrid } from "@/ui-kit/game/SceneGrid";
import type { SpotSnapshot } from "../protocol";

export function SpotTv({ snapshot: raw }: { snapshot: RoomSnapshot; banner: string | null }) {
  const snapshot = raw as SpotSnapshot;
  const game = snapshot.game;
  const entry = getCatalogEntry("spot-the-missing")!;
  const phase = game?.phase;
  const round = game?.round;
  const missing = game?.reveal?.missingId;

  useEffect(() => {
    if (phase === "look") speakText("Remember everything!");
    if (phase === "answer") speakText("Something's gone! What's missing?");
    if (phase === "reveal" && missing) speakText(`It was the ${pictureLabel(missing).toLowerCase()}!`);
  }, [phase, round, missing]);

  if (!game) return null;
  const players = snapshot.players.filter((p) => p.role === "player");
  const total =
    game.phase === "look" ? snapshot.config.lookSeconds : game.phase === "answer" ? snapshot.config.answerSeconds : snapshot.config.revealSeconds;
  const title =
    game.phase === "look"
      ? "Remember everything!"
      : game.phase === "answer"
        ? "What's missing?"
        : `It was the ${pictureLabel(game.reveal?.missingId ?? "").toLowerCase()}!`;
  const size = game.scene.length > 8 ? 150 : game.scene.length > 6 ? 175 : 200;
  const scene =
    game.phase === "reveal" && game.reveal && game.gapIndex !== null
      ? game.scene.map((s, i) => (i === game.gapIndex ? { ...s, itemId: game.reveal!.missingId } : s))
      : game.scene;

  return (
    <div className="flex flex-col gap-6">
      <GameHeader
        game={entry}
        subtitle={`Round ${game.round} of ${game.totalRounds} · ${game.sceneName}`}
        endsAt={game.phase === "finished" ? undefined : game.phaseEndsAt}
        totalSeconds={total}
        paused={snapshot.paused}
        variant="tv"
        right={
          game.phase === "answer" ? (
            <span className="text-[28px] font-bold text-muted">
              {game.answeredIds.length} of {players.length} answered
            </span>
          ) : undefined
        }
      />
      <h1 className="text-center font-display text-[68px] font-extrabold leading-none">{title}</h1>
      <SceneGrid slots={scene} size={size} gapIndex={game.gapIndex} highlightIndex={game.phase === "reveal" ? game.gapIndex : null} />
      <PlayerStrip
        players={players}
        doneIds={game.phase === "reveal" ? players.map((p) => p.id) : game.answeredIds}
        labelFor={(id) => {
          const r = game.reveal?.results[id];
          if (!r) return null;
          return r.correct ? `+${r.points}` : r.choiceId ? `picked ${pictureLabel(r.choiceId).toLowerCase()}` : "no answer";
        }}
      />
    </div>
  );
}
