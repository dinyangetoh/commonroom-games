"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, Flame, Monitor, ShieldCheck, Smartphone, Users } from "lucide-react";
import { GAME_CATALOG, type GameCatalogEntry } from "@/games/catalog";
import { SUITE_NAME } from "@/lib/brand";
import { useSessionCopy } from "@/lib/day-part";
import { ButtonLink } from "@/ui-kit/Button";
import { InstallApp } from "@/ui-kit/InstallApp";
import { ThemeToggle } from "@/ui-kit/ThemeToggle";
import { accentFill } from "@/ui-kit/tokens";
import { Wordmark } from "@/ui-kit/Wordmark";

/** Uneven "cut-paper" corners so the shelf doesn't look stamped out */
const SHELF_RADII = ["18px 22px 18px 20px", "22px 18px 20px 18px", "18px 20px 22px 18px"];

function GameShelfCard({ game, index }: { game: GameCatalogEntry; index: number }) {
  const ready = game.status === "ready" && game.href;
  const body = (
    <>
      <span className="text-2xl sm:text-3xl" aria-hidden>
        {game.icon}
      </span>
      <span className="font-display text-lg font-bold leading-[1.1]">
        <span className="sm:hidden">{game.shortTitle}</span>
        <span className="hidden sm:inline">{game.title}</span>
      </span>
      <span className="hidden text-sm leading-snug sm:block">{game.tagline}</span>
      <span className="mt-auto flex flex-wrap items-center gap-1.5 pt-1">
        <span className="rounded-full border-2 border-line bg-badge-gold px-2.5 py-0.5 text-xs font-bold text-badge-gold-ink">
          {game.ageLabel}
        </span>
        {!ready && (
          <span className="rounded-full border-2 border-line bg-card px-2 py-0.5 text-xs font-bold text-ink">
            Soon
          </span>
        )}
      </span>
    </>
  );
  const className = `sb-tile flex min-h-[150px] flex-col gap-1 p-2.5 sm:min-h-[190px] sm:gap-1.5 sm:p-3.5 ${accentFill[game.accent]}`;
  const style = { borderRadius: SHELF_RADII[index % SHELF_RADII.length] };

  return ready ? (
    <Link href={game.href!} className={`${className} transition hover:-translate-y-0.5`} style={style}>
      {body}
    </Link>
  ) : (
    <div className={className} style={style} aria-label={`${game.title}: coming soon`}>
      {body}
    </div>
  );
}

export default function HomePage() {
  const router = useRouter();
  const copy = useSessionCopy();
  const [joinCode, setJoinCode] = useState("");
  const cleanedCode = joinCode.toUpperCase().replace(/[^A-Z]/g, "");

  const handleJoin = (e: React.FormEvent) => {
    e.preventDefault();
    if (cleanedCode.length >= 5) router.push(`/play/${cleanedCode}`);
  };

  return (
    <div className="min-h-screen">
      <header className="mx-auto flex max-w-5xl items-center justify-between px-5 pt-4 md:px-8 md:pt-5">
        <h1>
          <Wordmark />
          <span className="sr-only">{SUITE_NAME}</span>
        </h1>
        <ThemeToggle />
      </header>

      <InstallApp variant="banner" />

      <main className="mx-auto grid max-w-5xl grid-cols-1 gap-x-10 gap-y-6 px-5 pb-12 pt-5 md:px-8 lg:grid-cols-2 lg:pt-10">
        {/* Left: welcome and the two main actions */}
        <section className="flex flex-col gap-4">
          {/* Picture art stays on paper in both modes */}
          <div
            className="sb-card mb-2 overflow-hidden"
            style={{ background: "#FDF9F2", borderRadius: "24px 30px 22px 28px", transform: "rotate(-1.2deg)" }}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/brand/home-hero.webp"
              alt="A family laughing together on the sofa, pointing at a picture game on the TV"
              width={1400}
              height={850}
              className="h-auto w-full"
              fetchPriority="high"
            />
          </div>

          <h2 className="font-display text-[30px] font-extrabold leading-[1.05] text-balance sm:text-[34px]">
            Party games for the whole family, age 4 and up
          </h2>
          <p className="text-[15px] leading-relaxed text-muted sm:text-base">
            One room, a few short games, everyone playing together: on one phone passed around, on
            everyone&apos;s phones, or with a TV. No app to download and no sign-up.
          </p>

          <ButtonLink href="/host" className="w-full">
            <span
              aria-hidden
              className="h-0 w-0 border-y-[9px] border-l-[15px] border-y-transparent border-l-current"
            />
            {copy.startCta}
          </ButtonLink>

          <form onSubmit={handleJoin} className="flex gap-2.5">
            <label htmlFor="room-code" className="sr-only">
              Room code
            </label>
            <input
              id="room-code"
              value={cleanedCode}
              onChange={(e) => setJoinCode(e.target.value)}
              placeholder="ROOM CODE"
              maxLength={6}
              autoCapitalize="characters"
              autoComplete="off"
              className="h-[60px] min-w-0 flex-1 rounded-[18px] border-2 border-dashed border-dash bg-card px-4 font-bold tracking-[0.2em] text-ink placeholder:text-faint focus:border-solid focus:border-line focus:outline-none"
            />
            <button
              type="submit"
              disabled={cleanedCode.length < 5}
              className="h-[60px] w-[92px] shrink-0 rounded-[18px] bg-inverse font-display text-[19px] font-bold text-on-inverse transition active:translate-y-1 disabled:opacity-50"
              style={{ boxShadow: "0 5px 0 var(--a-spot)" }}
            >
              Join
            </button>
          </form>
        </section>

        {/* Right: the game shelf and other ways to play */}
        <section className="flex flex-col gap-4">
          <div className="flex items-baseline justify-between gap-2">
            <h2 className="font-display text-lg font-bold lg:text-xl">{copy.gamesHeading}</h2>
            <Link href="/games" className="text-sm font-bold text-ink underline">
              How to play &amp; rules →
            </Link>
          </div>
          <div className="grid grid-cols-3 gap-2.5 sm:gap-3">
            {GAME_CATALOG.map((game, i) => (
              <GameShelfCard key={game.id} game={game} index={i} />
            ))}
          </div>

          <div className="grid grid-cols-2 gap-3 pt-1">
            <Link
              href="/host?setup=local"
              className="sb-card flex flex-col gap-0.5 px-3.5 py-3 transition hover:-translate-y-0.5"
              style={{ transform: "rotate(0.8deg)" }}
            >
              <span className="flex items-center gap-1.5 font-display text-lg font-bold">
                <Smartphone className="h-5 w-5 text-a-ws" /> One phone
              </span>
              <span className="text-[13px] text-muted">Pass it round the room</span>
            </Link>
            <Link
              href="/solo"
              className="sb-card sb-card-alt flex flex-col gap-0.5 px-3.5 py-3 transition hover:-translate-y-0.5"
              style={{ transform: "rotate(-0.8deg)" }}
            >
              <span className="flex items-center gap-1.5 font-display text-lg font-bold">
                <Flame className="h-5 w-5 text-a-ws" /> Play solo
              </span>
              <span className="text-[13px] text-muted">Daily Ladder is ready</span>
            </Link>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 text-sm text-muted">
            <Link href="/tv" className="inline-flex min-h-11 items-center gap-1.5 font-bold text-ink underline">
              <Monitor className="h-4 w-4" /> Use this screen as the TV
            </Link>
            <Link href="/games" className="inline-flex min-h-11 items-center gap-1 font-bold text-ink underline">
              All game guides <ArrowRight className="h-3.5 w-3.5" />
            </Link>
            <Link href="/family" className="inline-flex min-h-11 items-center gap-1.5 font-bold text-ink underline">
              <Users className="h-4 w-4" /> Your family &amp; family code
            </Link>
            <Link href="/privacy" className="inline-flex min-h-11 items-center gap-1.5 font-bold text-ink underline">
              <ShieldCheck className="h-4 w-4" /> Privacy
            </Link>
          </div>
        </section>
      </main>
    </div>
  );
}
