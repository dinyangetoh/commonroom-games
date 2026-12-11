"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { JOURNEY_WORLD_1 } from "@/games/wordshift/core";
import { getTodayKey } from "@/games/wordshift/dictionary-client";
import { subscribeDoc } from "@/household/client";
import { loadSoloProgress, type SoloProgressData } from "@/lib/storage";
import { Navbar } from "@/ui-kit/Navbar";
import {
  BookOpen,
  Calendar,
  Compass,
  Flame,
  Infinity as InfinityIcon,
  Sliders,
  Star,
  Trophy,
} from "lucide-react";

export default function SoloHubPage() {
  const [progress, setProgress] = useState<SoloProgressData | null>(null);
  const today = getTodayKey();

  useEffect(() => {
    const load = () => setProgress(loadSoloProgress());
    load();
    return subscribeDoc("solo", load);
  }, []);

  const totalStars = progress
    ? Object.values(progress.journeyStars).reduce((a, b) => a + b, 0)
    : 0;
  const maxStars = JOURNEY_WORLD_1.length * 3;
  const dailyDone = Boolean(progress?.dailyCompleted[today]);

  return (
    <div className="min-h-screen flex flex-col">
      <Navbar />

      <main className="mx-auto w-full max-w-5xl flex-1 px-5 py-8 md:px-8 space-y-8">
        {/* Header & Personal Stats */}
        <div className="rounded-[2rem] border border-track bg-card p-6 sm:p-8 flex flex-col sm:flex-row sm:items-center justify-between gap-6">
          <div className="space-y-1">
            <div className="text-xs font-extrabold uppercase tracking-widest text-a-ws">
              No account needed · Runs in your browser
            </div>
            <h1 className="font-display text-3xl sm:text-4xl font-bold text-ink">
              Solo Play
            </h1>
            <p className="text-sm text-muted">
              Build your vocabulary, keep your daily streak alive, and beat your own records.
            </p>
          </div>

          <div className="grid grid-cols-3 gap-2.5 shrink-0">
            <div className="rounded-2xl bg-a-ws/12 border border-a-ws/20 px-3.5 py-2.5 text-center">
              <div className="flex items-center justify-center gap-1 font-display text-2xl font-bold text-a-ws">
                <Flame className="h-5 w-5" />
                {progress?.dailyStreak ?? 0}
              </div>
              <div className="text-[11px] font-bold text-muted">Day Streak</div>
            </div>

            <div className="rounded-2xl bg-badge-gold border border-a-spot/30 px-3.5 py-2.5 text-center">
              <div className="flex items-center justify-center gap-1 font-display text-2xl font-bold text-badge-gold-ink">
                <Star className="h-5 w-5 fill-current" />
                {totalStars}
              </div>
              <div className="text-[11px] font-bold text-muted">
                of {maxStars} Stars
              </div>
            </div>

            <Link
              href="/words"
              className="rounded-2xl bg-a-ooo/60 border border-a-ooo/25 px-3.5 py-2.5 text-center hover:bg-a-ooo/15 transition"
            >
              <div className="flex items-center justify-center gap-1 font-display text-2xl font-bold text-a-ooo">
                <BookOpen className="h-5 w-5" />
                {progress?.wordsFound.length ?? 0}
              </div>
              <div className="text-[11px] font-bold text-a-ooo">Words Found</div>
            </Link>
          </div>
        </div>

        {/* Mode Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <Link
            href="/solo/daily"
            className="group rounded-3xl border border-track bg-card p-6 hover:border-a-ws transition space-y-3"
          >
            <div className="flex items-center justify-between">
              <div className="inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-a-ws/12 text-a-ws">
                <Calendar className="h-6 w-6" />
              </div>
              {dailyDone ? (
                <span className="rounded-full bg-a-ooo/15 px-3 py-1 text-xs font-extrabold text-a-ooo">
                  Completed Today ✓
                </span>
              ) : (
                <span className="rounded-full bg-a-ws px-3 py-1 text-xs font-extrabold text-on-accent">
                  New Puzzle
                </span>
              )}
            </div>
            <div>
              <h2 className="font-display text-2xl font-bold text-ink group-hover:text-a-ws">
                Daily Ladder
              </h2>
              <p className="text-sm text-muted mt-1">
                One Target Ladder puzzle a day, the same for everyone. Earn up to 3 stars
                and share your result!
              </p>
            </div>
          </Link>

          <Link
            href="/solo/journey"
            className="group rounded-3xl border border-track bg-card p-6 hover:border-a-spot transition space-y-3"
          >
            <div className="flex items-center justify-between">
              <div className="inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-badge-gold text-badge-gold-ink">
                <Compass className="h-6 w-6" />
              </div>
              <span className="rounded-full bg-badge-gold px-3 py-1 text-xs font-extrabold text-badge-gold-ink">
                World 1 · 10 Levels
              </span>
            </div>
            <div>
              <h2 className="font-display text-2xl font-bold text-ink group-hover:text-badge-gold-ink">
                Solo Journey
              </h2>
              <p className="text-sm text-muted mt-1">
                Progress through World 1 &ldquo;First Steps&rdquo; — from 3-letter warm-ups
                and Target Ladders to the 5-letter Boss level.
              </p>
            </div>
          </Link>

          <Link
            href="/solo/endless"
            className="group rounded-3xl border border-track bg-card p-6 hover:border-a-ooo transition space-y-3"
          >
            <div className="flex items-center justify-between">
              <div className="inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-a-ooo/15 text-a-ooo">
                <InfinityIcon className="h-6 w-6" />
              </div>
              <span className="inline-flex items-center gap-1 rounded-full bg-page border border-track px-3 py-1 text-xs font-extrabold text-ink">
                <Trophy className="h-3.5 w-3.5 text-a-spot" />
                Best: {progress?.bestEndlessWords ?? 0} words
              </span>
            </div>
            <div>
              <h2 className="font-display text-2xl font-bold text-ink group-hover:text-a-ooo">
                Endless Chain
              </h2>
              <p className="text-sm text-muted mt-1">
                Keep the chain going as long as you can. The timer shrinks every 5 words
                and streaks multiply your points (×1.5 / ×2)!
              </p>
            </div>
          </Link>

          <Link
            href="/solo/practice"
            className="group rounded-3xl border border-track bg-card p-6 hover:border-ink transition space-y-3"
          >
            <div className="flex items-center justify-between">
              <div className="inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-a-hunt/12 text-a-hunt">
                <Sliders className="h-6 w-6" />
              </div>
              <span className="rounded-full bg-page border border-track px-3 py-1 text-xs font-bold text-muted">
                No timer · Unlimited hints
              </span>
            </div>
            <div>
              <h2 className="font-display text-2xl font-bold text-ink">
                Practice Sandbox
              </h2>
              <p className="text-sm text-muted mt-1">
                Pick any word length (3–6 letters), position rule, or Wild Shift and explore
                word meanings at your own pace.
              </p>
            </div>
          </Link>
        </div>
      </main>
    </div>
  );
}
