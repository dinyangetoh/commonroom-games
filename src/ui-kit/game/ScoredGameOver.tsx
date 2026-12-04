import { Avatar } from "../Avatar";

/** Winner headline (with a plain-words tie) and the game's own scores, best first. */
export function ScoredGameOver({
  players,
  unit = "pts",
  variant = "phone",
  note,
}: {
  players: Array<{ id: string; name: string; avatar: string; score: number }>;
  unit?: string;
  variant?: "phone" | "tv";
  note?: string;
}) {
  const tv = variant === "tv";
  const sorted = [...players].sort((a, b) => b.score - a.score);
  const top = sorted[0];
  const winners = sorted.filter((p) => p.score === top?.score);
  const title = !top
    ? "Game over!"
    : sorted.length === 1
      ? `${top.name} scored ${top.score}!`
      : winners.length > 1
        ? "It's a tie!"
        : `${top.name} wins!`;
  const subtitle =
    winners.length > 1 && top ? `${winners.map((w) => w.name).join(" & ")} share the win with ${top.score} ${unit}.` : note;

  return (
    <div className="flex flex-col gap-4">
      <div className="text-center">
        <h2 className={`font-display font-extrabold ${tv ? "text-[96px] leading-none" : "text-[34px]"}`}>{title}</h2>
        {subtitle && <p className={`font-bold text-muted ${tv ? "mt-3 text-[30px]" : "text-sm"}`}>{subtitle}</p>}
      </div>
      <ol className={`flex flex-col ${tv ? "mx-auto w-full max-w-4xl gap-4" : "gap-2"}`}>
        {sorted.map((p, i) => (
          <li key={p.id} className={`sb-card flex items-center ${tv ? "gap-6 px-6 py-3" : "gap-3 px-3 py-2"}`}>
            <span className={`w-8 text-center font-display font-extrabold text-muted ${tv ? "text-4xl" : "text-xl"}`}>{i + 1}</span>
            <Avatar avatar={p.avatar} colorKey={p.id} size={tv ? 72 : 40} />
            <span className={`flex-1 font-display font-bold ${tv ? "text-[36px]" : "text-lg"}`}>{p.name}</span>
            <span className={`font-display font-extrabold tabular-nums ${tv ? "text-[44px]" : "text-2xl"}`}>
              {p.score} <span className={`text-muted ${tv ? "text-2xl" : "text-sm"}`}>{unit}</span>
            </span>
          </li>
        ))}
      </ol>
    </div>
  );
}
