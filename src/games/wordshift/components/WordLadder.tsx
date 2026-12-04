"use client";

import type { Step } from "@/games/wordshift/core";
import { Sparkles } from "lucide-react";

interface WordLadderProps {
  ladder: Step[];
  meanings?: Record<string, string>;
  showMeanings?: boolean;
  dark?: boolean;
  maxVisible?: number;
}

export function WordLadder({
  ladder,
  meanings = {},
  showMeanings = false,
  dark = false,
  maxVisible = 20,
}: WordLadderProps) {
  const visible = ladder.slice(-maxVisible).reverse();

  return (
    <div className="space-y-2">
      {visible.map((step, revIdx) => {
        const origIdx = ladder.length - 1 - revIdx;
        const prevWord = origIdx > 0 ? ladder[origIdx - 1].word : null;
        const isLatest = revIdx === 0;
        const meaning = meanings[step.word.toUpperCase()];

        return (
          <div
            key={`${origIdx}-${step.word}`}
            className={`rounded-2xl border px-3.5 py-2.5 transition-all animate-pop ${
              dark
                ? isLatest
                  ? "border-a-ws/60 bg-slate-800/90 text-white"
                  : "border-slate-700/70 bg-slate-900/60 text-slate-200"
                : isLatest
                ? "border-a-ws/40 bg-a-ws/12 text-ink"
                : "border-track bg-card text-ink"
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5 min-w-0">
                <span
                  className={`text-xs font-bold tabular-nums w-5 text-center ${
                    dark ? "text-slate-400" : "text-faint"
                  }`}
                >
                  {origIdx === 0 ? "★" : origIdx}
                </span>

                {/* Word with colour-blind friendly shape + underline on changed letters */}
                <div className="flex items-center gap-1 font-display font-bold tracking-wider text-lg">
                  {step.word.split("").map((ch, ci) => {
                    const changed = step.changedAt.includes(ci);
                    return (
                      <span
                        key={ci}
                        className={`inline-flex h-7 w-7 items-center justify-center rounded-lg text-base relative ${
                          changed
                            ? "bg-a-ws text-on-accent underline decoration-2 underline-offset-2"
                            : dark
                            ? "bg-slate-700 text-slate-100"
                            : "bg-chip text-ink"
                        }`}
                      >
                        {ch}
                      </span>
                    );
                  })}
                </div>

                {/* Change delta e.g. C → G */}
                {prevWord && step.changedAt.length > 0 && (
                  <span
                    className={`hidden sm:inline-flex items-center rounded-md px-1.5 py-0.5 text-[11px] font-bold ${
                      dark
                        ? "bg-slate-700 text-amber-300"
                        : "bg-chip text-[#7A6F60]"
                    }`}
                  >
                    {step.changedAt.map((i) => `${prevWord[i]}→${step.word[i]}`).join(", ")}
                  </span>
                )}
              </div>

              <div className="flex items-center gap-2 shrink-0 text-xs">
                {step.playerName ? (
                  <span className={dark ? "text-slate-300 font-semibold" : "text-muted font-semibold"}>
                    {step.playerName}
                  </span>
                ) : (
                  <span className={dark ? "text-slate-400 italic" : "text-faint italic"}>
                    Start
                  </span>
                )}
                {step.points > 0 && (
                  <span className="rounded-full bg-a-ooo/15 px-2 py-0.5 font-extrabold text-a-ooo dark:text-emerald-300">
                    +{step.points}
                  </span>
                )}
              </div>
            </div>

            {step.bonuses && step.bonuses.length > 0 && (
              <div className="mt-1.5 flex flex-wrap gap-1 pl-7">
                {step.bonuses.map((b) => (
                  <span
                    key={b}
                    className={`inline-flex items-center gap-0.5 rounded-full px-2 py-0.5 text-[10px] font-bold ${
                      dark
                        ? "bg-amber-500/20 text-amber-300"
                        : "bg-badge-gold text-badge-gold-ink"
                    }`}
                  >
                    <Sparkles className="h-2.5 w-2.5" />
                    {b}
                  </span>
                ))}
              </div>
            )}

            {showMeanings && meaning && (
              <p
                className={`mt-1.5 pl-7 text-xs leading-relaxed ${
                  dark ? "text-slate-300" : "text-muted"
                }`}
              >
                <span className="font-bold">{step.word}:</span> {meaning}
              </p>
            )}
          </div>
        );
      })}
    </div>
  );
}
