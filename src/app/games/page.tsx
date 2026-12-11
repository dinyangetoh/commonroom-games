import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, Clock, Monitor, Play, Smartphone, Users, Video } from "lucide-react";
import { GAME_CATALOG } from "@/games/catalog";
import { GAME_GUIDES } from "@/games/guides";
import { ScreenShell } from "@/ui-kit/ScreenShell";
import { accentFill } from "@/ui-kit/tokens";

export const metadata: Metadata = {
  title: "How to Play & Game Guides",
  description: "Rules, difficulty presets, host settings, and age-fairness tips for every game in Common Room Games.",
};

const WAYS = [
  {
    icon: Smartphone,
    title: "One phone",
    detail: "Pass a single phone or tablet around the room. Handoff screens pause every timer until the next player taps Ready.",
  },
  {
    icon: Users,
    title: "Phones only",
    detail: "Everyone joins with a 5-letter room code, link, or QR code. Up to 3 family members can share one phone.",
  },
  {
    icon: Monitor,
    title: "TV + phones",
    detail: "Open /tv on a smart TV or laptop for the big shared screen while everyone plays privately from their phones.",
  },
  {
    icon: Video,
    title: "Remote",
    detail: "Play across cities on a video call — every screen stays synced on the exact same round and countdown.",
  },
];

export default function GamesHubPage() {
  return (
    <ScreenShell width="wide" backHref="/" backLabel="Home">
      <div className="flex flex-col gap-8">
        <header className="max-w-3xl">
          <h1 className="font-display text-3xl font-extrabold leading-tight sm:text-4xl">How to play &amp; game guides</h1>
          <p className="mt-2 text-muted sm:text-base">
            Every game takes 10 seconds to learn, works from age 4 to grandparents, and adapts automatically to each player&apos;s age group.
            Pick any game below to see its full rules, difficulty presets, and where to customize settings.
          </p>
        </header>

        <section className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
          {GAME_CATALOG.map((game) => {
            const guide = GAME_GUIDES[game.id];
            return (
              <article key={game.id} className="sb-card flex flex-col gap-4 p-5">
                <div className="flex items-start gap-3">
                  <span className={`sb-tile flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl text-3xl ${accentFill[game.accent]}`}>
                    {game.icon}
                  </span>
                  <div className="min-w-0 flex-1">
                    <h2 className="font-display text-xl font-extrabold leading-tight">{game.title}</h2>
                    <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs font-bold">
                      <span className="rounded-full border border-line bg-badge-gold px-2 py-0.5 text-badge-gold-ink">{game.ageLabel}</span>
                      <span className="inline-flex items-center gap-1 rounded-full bg-chip px-2 py-0.5 text-muted">
                        <Clock className="h-3 w-3" /> ~{game.minutes} min
                      </span>
                    </div>
                  </div>
                </div>

                <p className="text-sm leading-relaxed text-muted">{guide?.summary ?? game.tagline}</p>

                <ol className="flex flex-col gap-1.5 rounded-2xl bg-chip p-3 text-sm">
                  {game.howToPlay.steps.map((s, i) => (
                    <li key={s.text} className="flex items-center gap-2 font-bold">
                      <span className="text-base" aria-hidden>
                        {s.icon}
                      </span>
                      <span>
                        {i + 1}. {s.text}
                      </span>
                    </li>
                  ))}
                </ol>

                <div className="mt-auto flex flex-wrap items-center gap-2 pt-1">
                  <Link
                    href={`/games/${game.id}`}
                    className="inline-flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-full border-2 border-line bg-inverse px-4 text-sm font-bold text-on-inverse"
                  >
                    Rules &amp; options <ArrowRight className="h-4 w-4" />
                  </Link>
                  <Link
                    href={`/host?game=${game.id}`}
                    className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-full border-2 border-line bg-card px-4 text-sm font-bold text-ink"
                  >
                    <Play className="h-3.5 w-3.5 fill-current text-a-ws" /> Play
                  </Link>
                </div>
              </article>
            );
          })}
        </section>

        <section className="flex flex-col gap-3">
          <h2 className="font-display text-2xl font-extrabold">Ways to play together</h2>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {WAYS.map(({ icon: Icon, title, detail }) => (
              <div key={title} className="sb-card flex flex-col gap-2 p-4">
                <Icon className="h-6 w-6 text-a-ws" />
                <h3 className="font-display text-lg font-bold">{title}</h3>
                <p className="text-sm leading-relaxed text-muted">{detail}</p>
              </div>
            ))}
          </div>
        </section>
      </div>
    </ScreenShell>
  );
}
