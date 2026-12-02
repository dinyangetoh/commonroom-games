import { Check } from "lucide-react";
import { Avatar } from "../Avatar";

/** TV: everyone playing this round, ticked once they've answered (never showing what). */
export function PlayerStrip({
  players,
  doneIds,
  labelFor,
  variant = "tv",
}: {
  players: Array<{ id: string; name: string; avatar: string }>;
  doneIds: readonly string[];
  /** Optional line under the name, e.g. "+14" at the reveal */
  labelFor?: (id: string) => string | null;
  variant?: "phone" | "tv";
}) {
  const tv = variant === "tv";
  return (
    <ul className={`flex flex-wrap justify-center ${tv ? "gap-5" : "gap-2"}`}>
      {players.map((p) => {
        const done = doneIds.includes(p.id);
        const label = labelFor?.(p.id);
        return (
          <li
            key={p.id}
            className={`flex items-center rounded-full border-2 bg-card ${done ? "border-line" : "border-dashed border-dash"} ${
              tv ? "gap-4 py-2 pl-2 pr-6" : "gap-2 py-1 pl-1 pr-3"
            }`}
          >
            <Avatar
              avatar={p.avatar}
              colorKey={p.id}
              size={tv ? 72 : 32}
              badge={
                done ? (
                  <span className={`flex items-center justify-center rounded-full border-2 border-line bg-a-ooo text-on-accent ${tv ? "h-8 w-8" : "h-5 w-5"}`}>
                    <Check className={tv ? "h-5 w-5" : "h-3 w-3"} strokeWidth={3} />
                  </span>
                ) : null
              }
            />
            <span className="flex flex-col">
              <span className={`font-display font-bold ${tv ? "text-[30px]" : "text-sm"}`}>{p.name}</span>
              {label && <span className={`font-bold text-muted ${tv ? "text-[22px]" : "text-xs"}`}>{label}</span>}
            </span>
          </li>
        );
      })}
    </ul>
  );
}
