"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, Flame, Smartphone } from "lucide-react";
import { GAME_CATALOG, type GameCatalogEntry } from "@/games/catalog";
import { SUITE_NAME } from "@/lib/brand";
import { ButtonLink } from "@/ui-kit/Button";
import { ThemeToggle } from "@/ui-kit/ThemeToggle";
import { accentFill } from "@/ui-kit/tokens";
import { Wordmark } from "@/ui-kit/Wordmark";

const HERO_FACES = [
  { emoji: "🦊", fill: "#F2B9A5" },
  { emoji: "🐼", fill: "#B8D2A8" },
  { emoji: "🦁", fill: "#F3D48E" },
  { emoji: "🐸", fill: "#AFC8E2" },
  { emoji: "🦉", fill: "#DDB3D2" },
];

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
  const [joinCode, setJoinCode] = useState("");
  const cleanedCode = joinCode.toUpperCase().replace(/[^A-Z]/g, "");

  const handleJoin = (e: React.FormEvent) => {
    e.preventDefault();
    if (cleanedCode.length >= 3) router.push(`/r/${cleanedCode}`);
  };

  return (
    <div className="min-h-screen">
      <header className="mx-auto flex max-w-5xl items-center justify-between px-5 pt-5">
        <h1>
          <Wordmark size={22} />
        </h1>
        <ThemeToggle />
      </header>

      <main className="mx-auto grid max-w-5xl grid-cols-1 gap-x-10 gap-y-6 px-5 pb-12 pt-5 lg:grid-cols-2 lg:pt-10">
        {/* Left: welcome and the two main actions */}
        <section className="flex flex-col gap-4">
          <div
            className="sb-picture flex h-[190px] items-center justify-center border-[2.5px] border-line lg:h-[240px]"
            style={{ borderRadius: "24px 30px 22px 28px", boxShadow: "var(--shadow-block)", transform: "rotate(-1.2deg)" }}
            role="img"
            aria-label="A family of animal friends ready to play"
          >
            <div className="flex">
              {HERO_FACES.map((f, i) => (
                <span
                  key={f.emoji}
                  className="flex h-16 w-16 items-center justify-center rounded-full border-[2.5px] border-line text-3xl sm:h-20 sm:w-20 sm:text-4xl"
                  style={{ background: f.fill, marginLeft: i === 0 ? 0 : -10, transform: `rotate(${(i - 2) * 4}deg)` }}
                >
                  {f.emoji}
                </span>
              ))}
            </div>
          </div>

          <h2 className="font-display text-[30px] font-extrabold leading-[1.05] text-balance sm:text-[34px]">
            Party games for the whole family, age 4 and up
          </h2>
          <p className="text-[15px] leading-relaxed text-muted sm:text-base">
            One room, a few short games, everyone playing together: on one phone passed around, on
            everyone&apos;s phones, or with a TV. No app to download and no sign-up.
          </p>

          <ButtonLink href="/play/online" className="w-full">
            <span
              aria-hidden
              className="h-0 w-0 border-y-[9px] border-l-[15px] border-y-transparent border-l-current"
            />
            Start game night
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
              disabled={cleanedCode.length < 3}
              className="h-[60px] w-[92px] shrink-0 rounded-[18px] bg-inverse font-display text-[19px] font-bold text-on-inverse transition active:translate-y-1 disabled:opacity-50"
              style={{ boxShadow: "0 5px 0 var(--a-spot)" }}
            >
              Join
            </button>
          </form>
        </section>

        {/* Right: the game shelf and other ways to play */}
        <section className="flex flex-col gap-4">
          <h2 className="font-display text-lg font-bold lg:text-xl">Tonight&apos;s games</h2>
          <div className="grid grid-cols-3 gap-2.5 sm:gap-3">
            {GAME_CATALOG.map((game, i) => (
              <GameShelfCard key={game.id} game={game} index={i} />
            ))}
          </div>

          <div className="grid grid-cols-2 gap-3 pt-1">
            <Link
              href="/play/local"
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

          <p className="flex items-center gap-1.5 pt-2 text-sm text-muted">
            More games are on the way to {SUITE_NAME}.
            <Link href="/games/wordshift" className="inline-flex items-center gap-1 font-bold text-ink underline">
              Try WordShift <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </p>
        </section>
      </main>
    </div>
  );
}
