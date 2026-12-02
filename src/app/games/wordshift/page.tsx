"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Navbar } from "@/ui-kit/Navbar";
import { WordTiles } from "@/games/wordshift/components/WordTiles";
import {
  ArrowRight,
  Flame,
  Globe,
  Monitor,
  PenTool,
  Smartphone,
  Sparkles,
  Users,
} from "lucide-react";

const DEMO_CHAIN = [
  { word: "COLD", changed: [] as number[], label: "Start word" },
  { word: "GOLD", changed: [0], label: "C → G · +15 pts" },
  { word: "GOLF", changed: [3], label: "D → F · +13 pts" },
  { word: "GULF", changed: [1], label: "O → U · Rare +5" },
  { word: "GULP", changed: [3], label: "F → P · Streak!" },
];

export default function HomePage() {
  const router = useRouter();
  const [joinCode, setJoinCode] = useState("");
  const [demoIdx, setDemoIdx] = useState(0);

  useEffect(() => {
    const id = setInterval(() => {
      setDemoIdx((i) => (i + 1) % DEMO_CHAIN.length);
    }, 2200);
    return () => clearInterval(id);
  }, []);

  const currentDemo = DEMO_CHAIN[demoIdx];

  const handleJoin = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = joinCode.trim().toUpperCase().replace(/[^A-Z0-9]/g, "");
    if (cleaned.length >= 3) {
      router.push(`/play/${cleaned}`);
    }
  };

  return (
    <div className="min-h-screen flex flex-col">
      <Navbar />

      <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-8 sm:py-12 space-y-12">
        {/* Hero */}
        <section className="rounded-[2rem] border border-track bg-card p-6 sm:p-10 shadow-sm">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
            <div className="lg:col-span-7 space-y-5">
              <div className="inline-flex items-center gap-1.5 rounded-full bg-a-ws/12 border border-a-ws/25 px-3 py-1 text-xs font-extrabold uppercase tracking-wider text-a-ws">
                <Sparkles className="h-3.5 w-3.5" />
                No app · No accounts required
              </div>

              <h1 className="font-display text-4xl sm:text-5xl font-bold leading-[1.08] tracking-tight text-ink">
                Change one letter.{" "}
                <span className="text-a-ws">Make a new word.</span> Keep the chain
                going.
              </h1>

              <p className="text-base sm:text-lg text-muted max-w-xl leading-relaxed">
                A tactile word game built for family game night, friends hanging out,
                100-player events, and daily solo streaks. Play on one phone passed
                around, everyone&apos;s phones, or a TV big screen.
              </p>

              {/* Primary CTAs */}
              <div className="flex flex-wrap items-center gap-3 pt-1">
                <Link
                  href="/host?setup=local&game=wordshift"
                  className="inline-flex items-center gap-2 rounded-2xl bg-a-ws px-6 py-3.5 font-display text-lg font-bold text-on-accent tile-bevel-active hover:bg-a-ws transition active:translate-y-0.5"
                >
                  <Smartphone className="h-5 w-5" />
                  Pass &amp; Play
                </Link>
                <Link
                  href="/host?game=wordshift"
                  className="inline-flex items-center gap-2 rounded-2xl bg-inverse px-6 py-3.5 font-display text-lg font-bold text-on-accent tile-bevel hover:opacity-90 transition active:translate-y-0.5"
                >
                  <Users className="h-5 w-5" />
                  Host Online Room
                </Link>
              </div>
              <Link
                href="/solo"
                className="inline-flex items-center gap-1.5 text-sm font-bold text-muted underline-offset-4 hover:text-a-ooo hover:underline transition"
              >
                <Flame className="h-4 w-4 text-a-spot" />
                Or play solo: levels, Daily Ladder and Endless Chain →
              </Link>
            </div>

            {/* Live animated tile preview + Quick Room Join */}
            <div className="lg:col-span-5 space-y-4">
              <div className="rounded-3xl border border-track bg-page p-6 text-center space-y-4">
                <div className="text-xs font-extrabold uppercase tracking-wider text-muted">
                  How it plays · 10-second rule
                </div>
                <WordTiles
                  word={currentDemo.word}
                  changedIndices={currentDemo.changed}
                  size="lg"
                />
                <div className="inline-flex items-center rounded-full bg-card border border-track px-3.5 py-1 text-xs font-bold text-ink">
                  {currentDemo.label}
                </div>
                <div className="flex justify-center gap-1.5 pt-1">
                  {DEMO_CHAIN.map((item, idx) => (
                    <button
                      key={item.word}
                      type="button"
                      onClick={() => setDemoIdx(idx)}
                      className={`rounded-lg px-2 py-0.5 text-[11px] font-display font-bold transition ${
                        idx === demoIdx
                          ? "bg-a-ws text-on-accent"
                          : "bg-card text-muted border border-track"
                      }`}
                    >
                      {item.word}
                    </button>
                  ))}
                </div>
              </div>

              {/* Join by 4-letter Room Code */}
              <form
                onSubmit={handleJoin}
                className="rounded-2xl border border-track bg-card p-4 flex items-center gap-2"
              >
                <input
                  type="text"
                  value={joinCode}
                  onChange={(e) =>
                    setJoinCode(
                      e.target.value
                        .replace(/[^a-zA-Z0-9]/g, "")
                        .toUpperCase()
                        .slice(0, 6)
                    )
                  }
                  placeholder="ROOM CODE"
                  aria-label="Enter 4-letter room code"
                  className="font-display w-full rounded-xl border border-track bg-page px-3.5 py-2.5 text-center text-lg font-bold tracking-[0.2em] uppercase text-ink focus:border-a-ws focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={joinCode.trim().length < 3}
                  className="inline-flex items-center gap-1 rounded-xl bg-a-ooo px-4 py-2.5 font-display text-sm font-bold text-on-accent hover:opacity-90 disabled:opacity-40 shrink-0 transition"
                >
                  Join
                  <ArrowRight className="h-4 w-4" />
                </button>
              </form>
            </div>
          </div>
        </section>

        {/* Ways to play */}
        <section className="space-y-4">
          <div className="flex items-end justify-between">
            <div>
              <h2 className="font-display text-2xl font-bold text-ink">
                Play anywhere, on any setup
              </h2>
              <p className="text-sm text-muted">
                Same rules and modes — whether you have one tablet or a hall of 100 people.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <Link
              href="/host?setup=local&game=wordshift"
              className="group rounded-3xl border border-track bg-card p-5 hover:border-a-ws transition space-y-2.5"
            >
              <div className="inline-flex h-11 w-11 items-center justify-center rounded-2xl bg-a-ws/12 text-a-ws">
                <Smartphone className="h-5 w-5" />
              </div>
              <h3 className="font-display text-lg font-bold text-ink group-hover:text-a-ws">
                One Device
              </h3>
              <p className="text-xs text-muted leading-relaxed">
                Pass one phone or tablet around the table. Handoff screens pause the timer
                until the next player taps &ldquo;I&apos;m ready&rdquo;.
              </p>
            </Link>

            <Link
              href="/host?setup=phones&game=wordshift"
              className="group rounded-3xl border border-track bg-card p-5 hover:border-ink transition space-y-2.5"
            >
              <div className="inline-flex h-11 w-11 items-center justify-center rounded-2xl bg-a-hunt/12 text-a-hunt">
                <Users className="h-5 w-5" />
              </div>
              <h3 className="font-display text-lg font-bold text-ink">
                Phones Only
              </h3>
              <p className="text-xs text-muted leading-relaxed">
                Share a room link or QR code. Every phone shows the live ladder; the player
                on turn draws or taps the next letter.
              </p>
            </Link>

            <Link
              href="/host?setup=tv&game=wordshift"
              className="group rounded-3xl border border-track bg-card p-5 hover:border-a-ooo transition space-y-2.5"
            >
              <div className="inline-flex h-11 w-11 items-center justify-center rounded-2xl bg-a-ooo/15 text-a-ooo">
                <Monitor className="h-5 w-5" />
              </div>
              <h3 className="font-display text-lg font-bold text-ink">
                TV + Phones
              </h3>
              <p className="text-xs text-muted leading-relaxed">
                Open the high-contrast big screen with Read-Aloud &amp; QR join, while
                everyone plays from their own phones (up to 100 in Arena!).
              </p>
            </Link>

            <Link
              href="/solo"
              className="group rounded-3xl border border-track bg-card p-5 hover:border-a-spot transition space-y-2.5"
            >
              <div className="inline-flex h-11 w-11 items-center justify-center rounded-2xl bg-badge-gold text-badge-gold-ink">
                <Flame className="h-5 w-5" />
              </div>
              <h3 className="font-display text-lg font-bold text-ink">
                Solo &amp; Daily
              </h3>
              <p className="text-xs text-muted leading-relaxed">
                Play Solo Journey levels, today&apos;s Daily Ladder, Endless Chain, or
                relaxed Practice, right in your browser.
              </p>
            </Link>
          </div>
        </section>

        {/* Feature highlights */}
        <section className="grid grid-cols-1 md:grid-cols-3 gap-4 text-sm">
          <div className="rounded-2xl border border-track bg-page p-4 flex gap-3">
            <PenTool className="h-5 w-5 text-a-ws shrink-0 mt-0.5" />
            <div>
              <h4 className="font-display font-bold text-ink">Draw, Tap, or Type</h4>
              <p className="text-xs text-muted mt-0.5">
                On-device letter handwriting pad lets kids practise writing alongside letter
                grid and keyboard inputs.
              </p>
            </div>
          </div>
          <div className="rounded-2xl border border-track bg-page p-4 flex gap-3">
            <Sparkles className="h-5 w-5 text-a-spot shrink-0 mt-0.5" />
            <div>
              <h4 className="font-display font-bold text-ink">Fair Handicaps</h4>
              <p className="text-xs text-muted mt-0.5">
                Juniors get 2× time and unlimited hints while Pros play half-time last-letter
                rules — on the exact same word chain.
              </p>
            </div>
          </div>
          <div className="rounded-2xl border border-track bg-page p-4 flex gap-3">
            <Globe className="h-5 w-5 text-a-ooo shrink-0 mt-0.5" />
            <div>
              <h4 className="font-display font-bold text-ink">Family-Safe by Design</h4>
              <p className="text-xs text-muted mt-0.5">
                Curated dictionaries (Kids, Everyday, Full), always-on profanity filters, no
                free-text chat, and host word challenges.
              </p>
            </div>
          </div>
        </section>
      </main>
    </div>
  );
}
