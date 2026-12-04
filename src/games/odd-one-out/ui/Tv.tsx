"use client";

import { useEffect } from "react";
import type { RoomSnapshot } from "@/engine/types";
import { getCatalogEntry } from "@/games/catalog";
import { speakText } from "@/lib/speech";
import { GameHeader } from "@/ui-kit/game/GameHeader";
import { PictureArt, pictureLabel } from "@/ui-kit/game/Picture";
import { PlayerStrip } from "@/ui-kit/game/PlayerStrip";
import { PromptCard } from "@/ui-kit/game/PromptCard";
import { useCountdown } from "@/ui-kit/useCountdown";
import type { OddOneOutSnapshot } from "../protocol";

export function OddOneOutTv({ snapshot: raw }: { snapshot: RoomSnapshot; banner: string | null }) {
  const snapshot = raw as OddOneOutSnapshot;
  const game = snapshot.game;
  const entry = getCatalogEntry("odd-one-out")!;
  const left = useCountdown(game?.phase === "reveal" ? game.phaseEndsAt : null);
  const reason = game?.reveal?.reason;

  useEffect(() => {
    if (reason) speakText(`${reason} Tell the room why!`);
  }, [reason]);

  if (!game) return null;
  const players = snapshot.players.filter((p) => p.role === "player");
  const reveal = game.reveal;
  const size = game.board.length > 4 ? 200 : 270;

  return (
    <div className="flex flex-col gap-7">
      <GameHeader
        game={entry}
        subtitle={`Round ${game.round} of ${game.totalRounds}`}
        endsAt={game.phase === "question" ? game.phaseEndsAt : undefined}
        totalSeconds={snapshot.config.roundSeconds}
        paused={snapshot.paused}
        variant="tv"
        right={
          game.phase === "question" ? (
            <span className="text-[28px] font-bold text-muted">
              {game.answeredIds.length} of {players.length} answered
            </span>
          ) : undefined
        }
      />

      {game.phase === "question" && <PromptCard text="Which one doesn't belong?" speak speakKey={game.round} variant="tv" />}

      <div className="flex justify-center gap-7">
        {game.board.map((id) => {
          const isOdd = reveal?.oddId === id;
          const isAllowed = reveal?.allowed.includes(id);
          const dim = reveal && !isOdd && !isAllowed;
          return (
            <figure
              key={id}
              className={`sb-card flex flex-col items-center gap-3 p-4 transition duration-500 ${dim ? "opacity-35" : ""} ${
                isOdd ? "scale-110 !bg-a-ooo !text-on-accent" : ""
              } ${isAllowed ? "!bg-badge-green !text-badge-green-ink" : ""}`}
              style={isOdd ? { boxShadow: "0 0 40px rgba(108,192,98,.55), var(--shadow-block)" } : undefined}
            >
              <span
                className="flex items-center justify-center rounded-[20px]"
                style={{ width: size, height: size, background: "linear-gradient(#F3EBDD, #EADFCB)" }}
              >
                <PictureArt id={id} size={size} />
              </span>
              <figcaption className="font-display text-[34px] font-bold">{pictureLabel(id)}</figcaption>
            </figure>
          );
        })}
      </div>

      {reveal && (
        <div className="flex flex-col items-center gap-3 text-center">
          <p className="font-display text-[60px] font-extrabold leading-tight">{reveal.reason}</p>
          {reveal.allowed.length > 0 && (
            <p className="text-[30px] font-bold text-a-ooo">
              Allowed: {reveal.allowed.map((id) => pictureLabel(id)).join(", ")}
            </p>
          )}
          <span className="rounded-full border-2 border-line bg-a-spot px-6 py-2 font-display text-[34px] font-bold text-ink-fixed">
            Tell the room why! · {left}
          </span>
        </div>
      )}

      <PlayerStrip
        players={players}
        doneIds={reveal ? players.map((p) => p.id) : game.answeredIds}
        labelFor={(id) => {
          if (!reveal) return null;
          const r = reveal.results[id];
          if (!r?.choiceId) return "no answer";
          if (r.correct || r.allowed) return `+${r.points}`;
          return `picked ${pictureLabel(r.choiceId).toLowerCase()}`;
        }}
      />
    </div>
  );
}
