import type { PublicRoomPlayer, TurnSummary } from "@/engine/types";
import { Avatar } from "../Avatar";

/** How the last go went: "Dad's go: GOLD +15 · +5 Speed". */
export function TurnResult({
  summary,
  player,
  next,
  variant = "phone",
}: {
  summary: TurnSummary;
  player?: PublicRoomPlayer;
  /** Who goes next (phones and TV, during the pause) */
  next?: PublicRoomPlayer;
  variant?: "phone" | "tv" | "handoff";
}) {
  const tv = variant === "tv";
  const good = summary.outcome === "good";
  return (
    <div
      className={`flex w-full flex-col items-center text-center ${tv ? "gap-6 p-10" : "gap-3 p-5"} ${
        variant === "handoff" ? "rounded-[24px] border-[2.5px] border-[#2E2420] bg-white/70 text-ink-fixed" : tv ? "sb-card animate-pop" : "sb-card"
      }`}
      role="status"
    >
      {player && (
        <div className="flex items-center gap-3">
          <Avatar avatar={player.avatar} colorKey={player.id} size={tv ? 80 : 40} />
          <span className={`font-display font-bold ${tv ? "text-[40px]" : "text-lg"}`}>{player.name}&apos;s go</span>
        </div>
      )}
      {summary.tiles ? (
        <div className="flex gap-1.5" aria-label={summary.tiles}>
          {summary.tiles.split("").map((ch, i) => (
            <span
              key={i}
              className={`sb-tile flex items-center justify-center rounded-xl bg-[#FFFCF5] font-display font-extrabold text-[#2E2420] ${
                tv ? "h-28 w-24 text-[64px]" : "h-14 w-12 text-3xl"
              }`}
            >
              {ch}
            </span>
          ))}
        </div>
      ) : (
        <p className={`font-display font-extrabold leading-tight ${tv ? "text-[64px]" : "text-2xl"}`}>{summary.title}</p>
      )}
      <div className="flex flex-wrap items-center justify-center gap-2">
        {summary.points !== null && (
          <span
            className={`rounded-full border-2 border-[#2E2420] px-4 py-1 font-display font-extrabold ${tv ? "text-[40px]" : "text-xl"} ${
              good || summary.points > 0 ? "bg-a-ooo text-on-accent" : "bg-chip text-ink"
            }`}
          >
            {summary.points > 0 ? `+${summary.points}` : summary.points} pts
          </span>
        )}
        {summary.detail && <span className={`font-bold opacity-80 ${tv ? "text-[30px]" : "text-sm"}`}>{summary.detail}</span>}
      </div>
      {next && <p className={`font-bold text-muted ${tv ? "text-[32px]" : "text-base"}`}>Next: {next.name}&apos;s turn…</p>}
    </div>
  );
}
