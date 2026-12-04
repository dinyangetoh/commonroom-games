import { getResultHeadline, type Player } from "@/games/wordshift/core";

interface ResultHeadlineProps {
  players: readonly Player[];
  finishReason?: string;
  coop?: boolean;
  /** "tv" is the big-screen dark layout */
  variant?: "phone" | "tv";
}

/** Game-over title that names the winner (or the tie) and explains how it was decided. */
export function ResultHeadline({ players, finishReason, coop, variant = "phone" }: ResultHeadlineProps) {
  const { title, subtitle } = getResultHeadline(players, finishReason, coop);
  const isTv = variant === "tv";
  return (
    <>
      {isTv ? (
        <h1 className="font-display text-5xl sm:text-6xl font-bold">{title}</h1>
      ) : (
        <h2 className="font-display text-3xl sm:text-4xl font-bold text-ink">{title}</h2>
      )}
      {subtitle && (
        <p className={isTv ? "text-xl font-semibold text-slate-300" : "text-sm font-semibold text-muted"}>
          {subtitle}
        </p>
      )}
    </>
  );
}
