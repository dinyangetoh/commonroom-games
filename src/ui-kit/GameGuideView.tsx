import Link from "next/link";
import { ArrowRight, Clock, Play, Settings2, ShieldCheck, Smartphone, Sparkles, Trophy, Users } from "lucide-react";
import { GAME_CATALOG, type GameCatalogEntry } from "@/games/catalog";
import type { GameGuide } from "@/games/guides";
import { ScreenShell } from "./ScreenShell";
import { accentFill } from "./tokens";

/** Full adaptable "About & How to Play" guide for any game in the suite. */
export function GameGuideView({ game, guide }: { game: GameCatalogEntry; guide: GameGuide }) {
  const others = GAME_CATALOG.filter((g) => g.id !== game.id);

  return (
    <ScreenShell width="wide" backHref="/games" backLabel="All games">
      <div className="flex flex-col gap-8">
        {/* Hero */}
        <section className="sb-card grid gap-6 p-6 md:p-8 lg:grid-cols-[1fr_auto] lg:items-center">
          <div className="flex flex-col gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <span className={`sb-tile inline-flex h-14 w-14 items-center justify-center rounded-2xl text-3xl ${accentFill[game.accent]}`}>
                {game.icon}
              </span>
              <span className="rounded-full border-2 border-line bg-badge-gold px-3 py-0.5 text-sm font-bold text-badge-gold-ink">
                Age {game.ageLabel}
              </span>
              <span className="inline-flex items-center gap-1 rounded-full border-2 border-line/30 bg-chip px-3 py-0.5 text-sm font-bold text-ink">
                <Clock className="h-3.5 w-3.5" /> ~{game.minutes} min
              </span>
              <span className="inline-flex items-center gap-1 rounded-full border-2 border-line/30 bg-chip px-3 py-0.5 text-sm font-bold text-muted">
                <Users className="h-3.5 w-3.5" /> {guide.patternLabel}
              </span>
            </div>

            <h1 className="font-display text-3xl font-extrabold leading-tight sm:text-4xl">{game.title}</h1>
            <p className="max-w-2xl text-base leading-relaxed text-muted">{guide.summary}</p>
          </div>

          <div className="flex flex-col gap-2.5 sm:flex-row lg:w-64 lg:flex-col">
            <Link
              href={`/host?game=${game.id}`}
              className="sb-button min-h-[58px] bg-a-ws px-5 text-lg text-on-accent"
            >
              <Play className="h-5 w-5 fill-current" /> Play {game.shortTitle}
            </Link>
            <Link
              href={`/host?setup=local&game=${game.id}`}
              className="sb-button min-h-[52px] bg-card px-5 text-base text-ink"
            >
              <Smartphone className="h-4 w-4 text-a-ws" /> Play on one phone
            </Link>
            {guide.extraCta && (
              <Link
                href={guide.extraCta.href}
                className="inline-flex min-h-11 items-center justify-center gap-1.5 text-sm font-bold text-ink underline"
              >
                {guide.extraCta.label} <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            )}
          </div>
        </section>

        {/* Step-by-step How to Play */}
        <section className="flex flex-col gap-3">
          <h2 className="font-display text-2xl font-extrabold">How to play</h2>
          <ol className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {guide.howToPlay.map((step, i) => (
              <li key={step.title} className="sb-card flex flex-col gap-2 p-5">
                <span className="flex h-9 w-9 items-center justify-center rounded-full bg-inverse font-display text-base font-extrabold text-on-inverse">
                  {i + 1}
                </span>
                <h3 className="font-display text-lg font-bold leading-snug">{step.title}</h3>
                <p className="text-sm leading-relaxed text-muted">{step.detail}</p>
              </li>
            ))}
          </ol>
        </section>

        {/* Setups */}
        <section className="flex flex-col gap-3">
          <h2 className="font-display text-2xl font-extrabold">Works on every setup</h2>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {guide.setups.map((s) => (
              <div key={s.mode} className="sb-card flex flex-col gap-1.5 p-4">
                <h3 className="font-display text-lg font-bold">{s.mode}</h3>
                <p className="text-sm leading-relaxed text-muted">{s.detail}</p>
              </div>
            ))}
          </div>
        </section>

        {/* Difficulty presets + Rules & Where to set them */}
        <section className="grid gap-6 lg:grid-cols-[1fr_1.6fr] lg:items-start">
          <div className="sb-card flex flex-col gap-4 p-5 md:p-6">
            <div className="flex items-center gap-2">
              <Sparkles className="h-5 w-5 text-a-spot" />
              <h2 className="font-display text-xl font-extrabold">Difficulty presets</h2>
            </div>
            <p className="text-sm leading-relaxed text-muted">{guide.whereToSet}</p>
            <ul className="flex flex-col gap-3">
              {guide.presets.map((p) => (
                <li key={p.preset} className="rounded-2xl border-2 border-line/20 bg-chip p-3.5">
                  <span className="block font-display text-base font-bold text-ink">{p.preset}</span>
                  <span className="mt-0.5 block text-sm leading-relaxed text-muted">{p.summary}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className="sb-card flex flex-col gap-4 p-5 md:p-6">
            <div className="flex items-center gap-2">
              <Settings2 className="h-5 w-5 text-a-ws" />
              <h2 className="font-display text-xl font-extrabold">Rules, options &amp; where to set them</h2>
            </div>
            <ul className="flex flex-col gap-3">
              {guide.settings.map((s) => (
                <li key={s.name} className="rounded-2xl border-2 border-line/20 bg-page p-4">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <h3 className="font-display text-base font-bold text-ink">{s.name}</h3>
                    <span className="rounded-full bg-chip px-2.5 py-0.5 text-xs font-bold text-muted">{s.where}</span>
                  </div>
                  <p className="mt-1 text-xs font-bold text-a-ws">{s.options}</p>
                  <p className="mt-1 text-sm leading-relaxed text-muted">{s.detail}</p>
                </li>
              ))}
            </ul>
          </div>
        </section>

        {/* Fairness, Scoring & Tips */}
        <section className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
          <div className="sb-card flex flex-col gap-3 p-5">
            <div className="flex items-center gap-2">
              <ShieldCheck className="h-5 w-5 text-a-ooo" />
              <h2 className="font-display text-xl font-bold">Age fairness &amp; safety</h2>
            </div>
            <ul className="flex list-disc flex-col gap-1.5 pl-5 text-sm leading-relaxed text-muted">
              {guide.fairness.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          </div>

          <div className="sb-card flex flex-col gap-3 p-5">
            <div className="flex items-center gap-2">
              <Trophy className="h-5 w-5 text-a-spot" />
              <h2 className="font-display text-xl font-bold">Scoring &amp; awards</h2>
            </div>
            <p className="text-sm leading-relaxed text-muted">{guide.scoring}</p>
          </div>

          <div className="sb-card flex flex-col gap-3 p-5 md:col-span-2 lg:col-span-1">
            <h2 className="font-display text-xl font-bold">Living-room tips</h2>
            <ul className="flex list-disc flex-col gap-1.5 pl-5 text-sm leading-relaxed text-muted">
              {guide.tips.map((tip) => (
                <li key={tip}>{tip}</li>
              ))}
            </ul>
          </div>
        </section>

        {/* Explore other games */}
        <section className="flex flex-col gap-3">
          <h2 className="font-display text-xl font-bold">More games in the Common Room</h2>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {others.map((g) => (
              <Link
                key={g.id}
                href={`/games/${g.id}`}
                className={`sb-tile flex flex-col gap-1.5 rounded-[20px] p-4 transition hover:-translate-y-0.5 ${accentFill[g.accent]}`}
              >
                <span className="text-2xl" aria-hidden>
                  {g.icon}
                </span>
                <span className="font-display text-lg font-bold leading-tight">{g.title}</span>
                <span className="text-xs leading-snug opacity-90">{g.tagline}</span>
                <span className="mt-auto inline-flex items-center gap-1 pt-2 text-xs font-bold underline">
                  How to play <ArrowRight className="h-3 w-3" />
                </span>
              </Link>
            ))}
          </div>
        </section>
      </div>
    </ScreenShell>
  );
}
