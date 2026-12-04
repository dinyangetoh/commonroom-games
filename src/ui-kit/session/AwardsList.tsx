import type { Award } from "@/engine/types";
import { Avatar } from "../Avatar";

/** Everyone's awards from the last game. */
export function AwardsList({ awards, variant = "phone" }: { awards: Award[]; variant?: "phone" | "tv" }) {
  if (awards.length === 0) return null;
  const tv = variant === "tv";
  return (
    <ul className={`grid ${tv ? "grid-cols-2 gap-5" : "grid-cols-1 gap-2.5"}`}>
      {awards.map((a, i) => (
        <li
          key={`${a.id}-${a.playerId}`}
          className={`sb-card flex items-center ${tv ? "gap-5 p-5" : "gap-3 p-3"}`}
          style={{ transform: `rotate(${i % 2 === 0 ? -0.6 : 0.6}deg)` }}
        >
          <Avatar avatar={a.avatar} colorKey={a.playerId} size={tv ? 72 : 44} />
          <span className="min-w-0 flex-1">
            <span className={`block font-display font-bold ${tv ? "text-[32px]" : "text-lg"}`}>{a.title}</span>
            <span className={`block text-muted ${tv ? "text-2xl" : "text-sm"}`}>
              {a.playerName} · {a.valueLabel}
            </span>
          </span>
        </li>
      ))}
    </ul>
  );
}
