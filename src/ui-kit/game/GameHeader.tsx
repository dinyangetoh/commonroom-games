import type { GameCatalogEntry } from "@/games/catalog";
import { accentFill } from "../tokens";
import { TimerRing } from "./TimerRing";

const ACCENT_VAR: Record<GameCatalogEntry["accent"], string> = {
  wordshift: "--a-ws",
  "odd-one-out": "--a-ooo",
  "spot-the-missing": "--a-spot",
  "color-hunt": "--a-hunt",
  "finish-the-doodle": "--a-doodle",
};

/** Game icon tile, name, "Round 3 of 8" and the timer ring (hand-off: GameHeader). */
export function GameHeader({
  game,
  subtitle,
  endsAt,
  totalSeconds,
  paused,
  variant = "phone",
  right,
}: {
  game: GameCatalogEntry;
  subtitle: string;
  endsAt?: number | null;
  totalSeconds?: number;
  paused?: boolean;
  variant?: "phone" | "tv";
  right?: React.ReactNode;
}) {
  const tv = variant === "tv";
  return (
    <div className="flex items-center justify-between gap-4">
      <div className="flex min-w-0 items-center gap-3">
        <span
          className={`sb-tile flex shrink-0 items-center justify-center ${accentFill[game.accent]} ${
            tv ? "h-24 w-24 rounded-[28px] text-5xl" : "h-12 w-12 rounded-2xl text-2xl"
          }`}
          aria-hidden
        >
          {game.icon}
        </span>
        <div className="min-w-0">
          <div className={`truncate font-display font-bold ${tv ? "text-[54px] leading-none" : "text-xl"}`}>{game.title}</div>
          <div className={`text-muted ${tv ? "mt-2 text-[28px]" : "text-sm"}`}>{subtitle}</div>
        </div>
      </div>
      <div className="flex items-center gap-3">
        {right}
        {endsAt !== undefined && totalSeconds !== undefined && (
          <TimerRing endsAt={endsAt} totalSeconds={totalSeconds} size={tv ? 128 : 58} accentVar={ACCENT_VAR[game.accent]} paused={paused} />
        )}
      </div>
    </div>
  );
}
