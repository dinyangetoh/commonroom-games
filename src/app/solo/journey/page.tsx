"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { JOURNEY_WORLD_1 } from "@/games/wordshift/core";
import { subscribeDoc } from "@/household/client";
import { loadSoloProgress } from "@/lib/storage";
import { Navbar } from "@/ui-kit/Navbar";
import { ArrowLeft, Crown, Lock, Play, Star } from "lucide-react";

export default function SoloJourneyMapPage() {
  const [starsMap, setStarsMap] = useState<Record<string, number>>({});

  useEffect(() => {
    const load = () => setStarsMap(loadSoloProgress().journeyStars);
    load();
    return subscribeDoc("solo", load);
  }, []);

  const totalStars = Object.values(starsMap).reduce((a, b) => a + b, 0);

  return (
    <div className="min-h-screen flex flex-col">
      <Navbar />

      <main className="mx-auto w-full max-w-5xl flex-1 px-5 py-6 md:px-8 space-y-6">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <Link
              href="/solo"
              className="rounded-xl border border-track bg-card p-2 text-muted"
            >
              <ArrowLeft className="h-4 w-4" />
            </Link>
            <div>
              <div className="text-xs font-extrabold uppercase tracking-widest text-a-ws">
                World 1
              </div>
              <h1 className="font-display text-3xl font-bold text-ink">
                First Steps
              </h1>
            </div>
          </div>

          <div className="inline-flex items-center gap-1.5 rounded-2xl bg-badge-gold border border-a-spot/40 px-4 py-2 font-display text-lg font-bold text-badge-gold-ink">
            <Star className="h-5 w-5 fill-a-spot text-a-spot" />
            {totalStars} / {JOURNEY_WORLD_1.length * 3}
          </div>
        </div>

        {/* Winding Level Map */}
        <div className="space-y-3">
          {JOURNEY_WORLD_1.map((lvl, idx) => {
            const key = `${lvl.world}-${lvl.level}`;
            const earned = starsMap[key] ?? 0;
            const prevKey = idx > 0 ? `${JOURNEY_WORLD_1[idx - 1].world}-${JOURNEY_WORLD_1[idx - 1].level}` : null;
            const unlocked = idx === 0 || (prevKey ? (starsMap[prevKey] ?? 0) >= 1 : true);
            const isBoss = lvl.level === 10;

            return (
              <div
                key={key}
                className={`rounded-3xl border p-4 sm:p-5 flex items-center justify-between gap-4 transition ${
                  isBoss
                    ? "border-a-spot bg-gradient-to-r from-badge-gold to-white"
                    : unlocked
                    ? "border-track bg-card hover:border-a-ws"
                    : "border-track bg-chip opacity-70"
                }`}
              >
                <div className="flex items-center gap-4 min-w-0">
                  <div
                    className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl font-display text-xl font-bold ${
                      isBoss
                        ? "bg-a-spot text-ink-fixed"
                        : earned >= 3
                        ? "bg-a-ooo text-ink-fixed"
                        : unlocked
                        ? "bg-inverse text-ink-fixed"
                        : "bg-track text-muted"
                    }`}
                  >
                    {isBoss ? <Crown className="h-6 w-6" /> : lvl.level}
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <h2 className="font-display text-lg font-bold text-ink truncate">
                        {lvl.title}
                      </h2>
                      <span className="rounded-full bg-page border border-track px-2 py-0.5 text-[10px] font-bold uppercase text-muted">
                        {lvl.config.mode}
                      </span>
                    </div>
                    <p className="text-xs text-muted">{lvl.subtitle}</p>
                    <p className="text-[11px] font-semibold text-a-ooo mt-0.5">
                      3★ Goal: {lvl.starGoals.label}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-3 shrink-0">
                  <div className="flex gap-0.5">
                    {[1, 2, 3].map((s) => (
                      <Star
                        key={s}
                        className={`h-4 w-4 ${
                          earned >= s
                            ? "fill-a-spot text-a-spot"
                            : "text-track"
                        }`}
                      />
                    ))}
                  </div>

                  {unlocked ? (
                    <Link
                      href={`/solo/journey/${lvl.world}/${lvl.level}`}
                      className="inline-flex items-center gap-1 rounded-xl bg-a-ws px-3.5 py-2 font-display text-sm font-bold text-on-accent tile-bevel-active hover:bg-a-ws"
                    >
                      <Play className="h-3.5 w-3.5 fill-current" />
                      Play
                    </Link>
                  ) : (
                    <span className="inline-flex items-center gap-1 rounded-xl bg-track px-3 py-2 text-xs font-bold text-muted">
                      <Lock className="h-3.5 w-3.5" />
                      Locked
                    </span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </main>
    </div>
  );
}
