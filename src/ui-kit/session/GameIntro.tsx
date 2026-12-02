"use client";

import { useEffect } from "react";
import type { GameCatalogEntry } from "@/games/catalog";
import { speakText } from "@/lib/speech";
import { accentFill } from "../tokens";
import { useCountdown } from "../useCountdown";

/** The 10-second "how to play": game icon, three pictured steps, spoken summary. Host can skip. */
export function GameIntro({
  game,
  endsAt,
  onSkip,
  speak,
  variant = "phone",
  gameNumber,
  firstPlayer,
}: {
  game: GameCatalogEntry;
  endsAt: number | null;
  onSkip?: () => void;
  /** Read the summary aloud (TV, or one device with young players) */
  speak?: boolean;
  variant?: "phone" | "tv";
  gameNumber?: string;
  /** One device: who has the device first */
  firstPlayer?: string;
}) {
  const left = useCountdown(endsAt);
  const tv = variant === "tv";

  useEffect(() => {
    if (speak) speakText(game.howToPlay.spoken);
  }, [speak, game.howToPlay.spoken]);

  return (
    <section className={`flex flex-col items-center text-center ${tv ? "gap-10" : "gap-5"} animate-pop`}>
      <div className="flex flex-col items-center gap-3">
        <span
          className={`sb-tile flex items-center justify-center ${accentFill[game.accent]} ${
            tv ? "h-28 w-28 rounded-[32px] text-6xl" : "h-20 w-20 rounded-[24px] text-4xl md:h-28 md:w-28 md:text-6xl"
          }`}
          aria-hidden
        >
          {game.icon}
        </span>
        {gameNumber && (
          <span className={`font-bold uppercase tracking-widest text-muted ${tv ? "text-2xl" : "text-xs"}`}>
            {gameNumber}
          </span>
        )}
        <h1 className={`font-display font-extrabold ${tv ? "text-[72px] leading-none" : "text-[34px] leading-tight md:text-[56px]"}`}>
          {game.title}
        </h1>
      </div>

      <ol className={`grid w-full grid-cols-3 ${tv ? "max-w-5xl gap-8" : "max-w-3xl gap-2.5 md:gap-5"}`}>
        {game.howToPlay.steps.map((step, i) => (
          <li
            key={step.text}
            className={`sb-card flex flex-col items-center ${tv ? "gap-4 p-8" : "gap-2 p-3 md:gap-3 md:p-6"}`}
            style={{ transform: `rotate(${(i - 1) * 1.2}deg)` }}
          >
            <span className={tv ? "text-7xl" : "text-4xl md:text-6xl"} aria-hidden>
              {step.icon}
            </span>
            <span className={`font-display font-bold leading-tight ${tv ? "text-[34px]" : "text-[15px] md:text-2xl"}`}>
              {step.text}
            </span>
          </li>
        ))}
      </ol>

      <p className={`font-display font-bold ${tv ? "text-4xl" : "text-xl md:text-3xl"}`}>
        {firstPlayer ? `${firstPlayer} goes first · ` : ""}Starting in <span className="text-a-ws">{left}</span>
      </p>

      {onSkip && (
        <button type="button" onClick={onSkip} className="sb-button min-h-[56px] bg-card px-6 text-lg text-ink">
          Skip and start now
        </button>
      )}
    </section>
  );
}
