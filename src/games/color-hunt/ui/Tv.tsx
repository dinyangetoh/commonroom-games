"use client";

import { useEffect, useMemo } from "react";
import type { RoomSnapshot } from "@/engine/types";
import { getCatalogEntry } from "@/games/catalog";
import { speakText } from "@/lib/speech";
import { Avatar } from "@/ui-kit/Avatar";
import { GameHeader } from "@/ui-kit/game/GameHeader";
import { ruleText, type HuntRule, type HuntSnapshot } from "../protocol";
import { RuleCard } from "./Shapes";

const key = (r: HuntRule) => `${r.colour ?? ""}|${r.shape ?? ""}`;

export function ColorHuntTv({ snapshot: raw }: { snapshot: RoomSnapshot; banner: string | null }) {
  const snapshot = raw as HuntSnapshot;
  const game = snapshot.game;
  const entry = getCatalogEntry("color-hunt")!;
  const players = snapshot.players.filter((p) => p.role === "player");

  // Group players by rule: the grown-ups' rule big, "Ada's rule: just BLUE" for the rest
  const groups = useMemo(() => {
    if (!game) return [];
    const map = new Map<string, { rule: HuntRule; names: string[] }>();
    for (const p of players) {
      const rule = game.rules[p.id];
      if (!rule) continue;
      const k = key(rule);
      if (!map.has(k)) map.set(k, { rule, names: [] });
      map.get(k)!.names.push(p.name);
    }
    return [...map.values()].sort((a, b) => Object.keys(b.rule).length - Object.keys(a.rule).length || b.names.length - a.names.length);
  }, [game, players]);

  const spoken = groups.map((g) => ruleText(g.rule)).join(". ");
  useEffect(() => {
    if (game?.phase === "hunt" && spoken) speakText(spoken);
  }, [game?.phase, game?.round, spoken]);

  if (!game) return null;
  const finished = players
    .filter((p) => game.progress[p.id]?.finishOrder !== null && game.progress[p.id]?.finishOrder !== undefined)
    .sort((a, b) => game.progress[a.id].finishOrder! - game.progress[b.id].finishOrder!);
  const hunting = players.filter((p) => !finished.includes(p));

  return (
    <div className="flex flex-col gap-8">
      <GameHeader
        game={entry}
        subtitle={`Round ${game.round} of ${game.totalRounds}`}
        endsAt={game.phase === "finished" ? undefined : game.phaseEndsAt}
        totalSeconds={game.phase === "hunt" ? snapshot.config.roundSeconds : snapshot.config.revealSeconds}
        paused={snapshot.paused}
        variant="tv"
      />
      <div className="grid grid-cols-12 gap-10">
        <div className="col-span-7 flex flex-col gap-5">
          {groups.map((g, i) => (
            <RuleCard key={key(g.rule)} rule={g.rule} variant="tv" label={i === 0 && groups.length === 1 ? "Everyone, tap" : `${g.names.join(" & ")}${g.names.length > 1 ? "" : "'s rule"}: tap`} />
          ))}
          <p className="text-[26px] text-muted">Each phone has its own grid, so nobody can copy.</p>
        </div>
        <div className="col-span-5 flex flex-col gap-4">
          <h2 className="font-display text-[44px] font-bold">{game.phase === "hunt" ? "Finished" : "This round"}</h2>
          {game.phase === "hunt" && finished.length === 0 && <p className="text-[28px] text-muted">Nobody yet!</p>}
          {(game.phase === "hunt" ? finished : [...players].sort((a, b) => (game.results?.[b.id]?.points ?? 0) - (game.results?.[a.id]?.points ?? 0))).map((p, i) => (
            <div key={p.id} className="sb-card flex items-center gap-5 px-5 py-3">
              <Avatar avatar={p.avatar} colorKey={p.id} size={64} />
              <span className="flex-1 font-display text-[34px] font-bold">{p.name}</span>
              <span className="font-display text-[30px] font-extrabold text-a-ooo">
                {game.phase === "hunt" ? `${["1st", "2nd", "3rd"][i] ?? `${i + 1}th`} ${i < 3 ? `+${[5, 3, 1][i]}` : ""}` : `+${game.results?.[p.id]?.points ?? 0}`}
              </span>
            </div>
          ))}
          {game.phase === "hunt" && hunting.length > 0 && (
            <>
              <h3 className="mt-2 font-display text-[30px] font-bold text-muted">Still hunting</h3>
              <div className="flex flex-wrap gap-3">
                {hunting.map((p) => (
                  <span key={p.id} className="inline-flex items-center gap-3 rounded-full border-2 border-dashed border-dash bg-card py-1.5 pl-1.5 pr-5 text-[26px] font-bold">
                    <Avatar avatar={p.avatar} colorKey={p.id} size={48} /> {p.name} · {game.progress[p.id]?.found ?? 0}/{game.progress[p.id]?.targets ?? 0}
                  </span>
                ))}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
