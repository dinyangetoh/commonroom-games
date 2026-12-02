import { championsTable } from "@/engine/session";
import type { PublicRoomPlayer } from "@/engine/types";
import { Avatar } from "../Avatar";

const MEDALS = ["🥇", "🥈", "🥉"];

/** Tonight's Champions: session points so far, best first. Helpers who never played don't appear. */
export function ChampionsBoard({
  points,
  players,
  lastGame,
  variant = "phone",
  highlightIds = [],
}: {
  points: Record<string, number>;
  players: PublicRoomPlayer[];
  /** Points gained in the game that just ended, shown as "+10" */
  lastGame?: Record<string, number>;
  variant?: "phone" | "tv";
  highlightIds?: readonly string[];
}) {
  const tv = variant === "tv";
  const byId = new Map(players.map((p) => [p.id, p]));
  const rows = championsTable(points, players.map((p) => p.id));
  if (rows.length === 0) {
    return <p className="text-center text-muted">Scores appear after the first game.</p>;
  }

  return (
    <ol className={`flex flex-col ${tv ? "gap-4" : "gap-2.5"}`}>
      {rows.map((row) => {
        const player = byId.get(row.playerId);
        if (!player) return null;
        const gained = lastGame?.[row.playerId];
        const mine = highlightIds.includes(row.playerId);
        return (
          <li
            key={row.playerId}
            className={`sb-card flex items-center ${tv ? "gap-6 px-7 py-4" : "gap-3 px-3.5 py-2.5"} ${
              row.rank === 1 ? "!bg-badge-gold !text-ink-fixed" : ""
            } ${mine ? "ring-4 ring-a-spot/60" : ""}`}
          >
            <span className={`w-9 text-center font-display font-extrabold ${tv ? "text-5xl w-16" : "text-2xl"}`}>
              {MEDALS[row.rank - 1] ?? row.rank}
            </span>
            <Avatar avatar={player.avatar} colorKey={player.id} size={tv ? 80 : 44} />
            <span className={`min-w-0 flex-1 truncate font-display font-bold ${tv ? "text-[40px]" : "text-xl"}`}>
              {player.name}
            </span>
            {gained !== undefined && (
              <span
                className={`rounded-full bg-a-ooo px-2.5 py-0.5 font-bold text-on-accent ${
                  tv ? "text-2xl" : "text-sm"
                }`}
              >
                +{gained}
              </span>
            )}
            <span className={`font-display font-extrabold tabular-nums ${tv ? "text-[48px]" : "text-2xl"}`}>
              {row.points}
            </span>
          </li>
        );
      })}
    </ol>
  );
}
