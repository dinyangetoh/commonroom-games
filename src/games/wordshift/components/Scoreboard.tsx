"use client";

import { sortPlayersByRank, type Player, type PlayerAward } from "@/games/wordshift/core";
import { Award, Crown, Flame, Heart, Trophy } from "lucide-react";

interface ScoreboardProps {
  players: Player[];
  activePlayerId?: string | null;
  myPlayerId?: string | null;
  isArena?: boolean;
  dark?: boolean;
  compact?: boolean;
}

export function Scoreboard({
  players,
  activePlayerId = null,
  myPlayerId = null,
  isArena = false,
  dark = false,
  compact = false,
}: ScoreboardProps) {
  const ranked = sortPlayersByRank(players);
  const displayList = isArena ? ranked.slice(0, 10) : ranked;
  const myRankIdx = myPlayerId ? ranked.findIndex((p) => p.id === myPlayerId) : -1;

  return (
    <div className="space-y-2">
      {isArena && myRankIdx >= 0 && (
        <div
          className={`rounded-2xl border px-4 py-2.5 text-sm font-bold flex items-center justify-between ${
            dark
              ? "border-amber-400/40 bg-amber-500/10 text-amber-200"
              : "border-[#F5A623]/50 bg-[#FEF3C7] text-[#92400E]"
          }`}
        >
          <span>
            You&apos;re #{myRankIdx + 1} of {ranked.length}
          </span>
          <span className="font-display text-base">{ranked[myRankIdx].score} pts</span>
        </div>
      )}

      <div className={compact ? "space-y-1.5" : "space-y-2"}>
        {displayList.map((player, idx) => {
          const isTurn = player.id === activePlayerId;
          const isMe = player.id === myPlayerId;
          return (
            <div
              key={player.id}
              className={`flex items-center justify-between rounded-2xl border px-3.5 py-2.5 transition ${
                player.eliminated
                  ? dark
                    ? "border-slate-800 bg-slate-900/40 opacity-50"
                    : "border-[#EAE2D4] bg-[#F5F1E9] opacity-55"
                  : isTurn
                  ? dark
                    ? "border-[#EE5A3B] bg-[#EE5A3B]/20 text-white"
                    : "border-[#EE5A3B] bg-[#FFF4F1] text-[#1C1936]"
                  : dark
                  ? "border-slate-700/80 bg-slate-800/70 text-slate-100"
                  : "border-[#EAE2D4] bg-white text-[#1C1936]"
              }`}
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <span
                  className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-extrabold ${
                    idx === 0
                      ? "bg-[#F5A623] text-white"
                      : dark
                      ? "bg-slate-700 text-slate-300"
                      : "bg-[#EFE8DB] text-[#5C5876]"
                  }`}
                >
                  {idx === 0 ? <Crown className="h-3.5 w-3.5" /> : idx + 1}
                </span>
                <span className="text-xl leading-none">{player.avatar}</span>
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span className="font-bold truncate text-sm">
                      {player.name}
                      {isMe ? " (You)" : ""}
                    </span>
                    {player.ageGroup !== "adult" && (
                      <span
                        className={`rounded-md px-1.5 py-0.5 text-[10px] font-bold uppercase ${
                          player.ageGroup === "junior"
                            ? "bg-emerald-100 text-emerald-800"
                            : player.ageGroup === "teen"
                            ? "bg-sky-100 text-sky-800"
                            : "bg-purple-100 text-purple-800"
                        }`}
                      >
                        {player.ageGroup}
                      </span>
                    )}
                    {isTurn && (
                      <span className="rounded-full bg-[#EE5A3B] px-2 py-0.5 text-[10px] font-extrabold uppercase text-white">
                        Turn
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-2 text-[11px] opacity-75">
                    <span>
                      {player.validWords} {player.validWords === 1 ? "word" : "words"}
                    </span>
                    {player.streak >= 2 && (
                      <span className="inline-flex items-center gap-0.5 text-[#EE5A3B] font-bold">
                        <Flame className="h-3 w-3" /> {player.streak}
                      </span>
                    )}
                    {typeof player.lives === "number" && (
                      <span className="inline-flex items-center gap-0.5 text-rose-500">
                        {Array.from({ length: Math.max(0, player.lives) }).map((_, i) => (
                          <Heart key={i} className="h-3 w-3 fill-current" />
                        ))}
                        {player.lives === 0 && <span className="text-[10px]">Out</span>}
                      </span>
                    )}
                  </div>
                </div>
              </div>

              <div className="text-right shrink-0">
                <span className="font-display text-xl font-bold tabular-nums">
                  {player.score}
                </span>
                <span className="ml-1 text-[11px] font-semibold opacity-65">pts</span>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function AwardsShowcase({
  awards,
  dark = false,
}: {
  awards: PlayerAward[];
  dark?: boolean;
}) {
  if (awards.length === 0) return null;
  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2">
        <Trophy className="h-5 w-5 text-[#F5A623]" />
        <h3 className={`font-display text-lg font-bold ${dark ? "text-white" : "text-[#1C1936]"}`}>
          Game Awards
        </h3>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2 gap-3">
        {awards.map((aw) => (
          <div
            key={aw.id}
            className={`rounded-2xl border p-3.5 flex items-center gap-3 ${
              dark
                ? "border-slate-700 bg-slate-800/80 text-white"
                : "border-[#EAE2D4] bg-white text-[#1C1936]"
            }`}
          >
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-[#FEF3C7] text-2xl">
              {aw.avatar}
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5">
                <Award className="h-3.5 w-3.5 text-[#F5A623] shrink-0" />
                <span className="font-display text-sm font-bold leading-tight">{aw.title}</span>
              </div>
              <p className={`text-xs ${dark ? "text-slate-300" : "text-[#5C5876]"}`}>
                <span className="font-bold">{aw.playerName}</span> · {aw.valueLabel}
              </p>
              <p className={`text-[11px] leading-snug ${dark ? "text-slate-400" : "text-[#8A849E]"}`}>
                {aw.description}
              </p>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
