"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { browserSaysDontTrack, setVisitsCounted, visitsCounted } from "@/lib/analytics-client";
import { SUITE_NAME } from "@/lib/brand";
import { ScreenShell } from "@/ui-kit/ScreenShell";

function Block({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="sb-card flex flex-col gap-2.5 p-5">
      <h2 className="font-display text-xl font-bold">{title}</h2>
      <div className="flex flex-col gap-2 text-[15px] leading-relaxed text-muted [&_strong]:text-ink">{children}</div>
    </section>
  );
}

/** Plain-words privacy notice, and the switch for counting visits on this device. */
export default function PrivacyPage() {
  const [counted, setCounted] = useState<boolean | null>(null);
  const [gpc, setGpc] = useState(false);
  useEffect(() => {
    setCounted(visitsCounted());
    setGpc(browserSaysDontTrack());
  }, []);

  return (
    <ScreenShell width="wide" backHref="/">
      <div className="mb-6 max-w-3xl">
        <h1 className="mb-1 font-display text-[30px] font-extrabold leading-tight sm:text-[36px]">Privacy</h1>
        <p className="text-muted sm:text-base">
          {SUITE_NAME} is played by children, so we keep as little as we can. No accounts, no emails, no ads, no trackers from other
          companies.
        </p>
      </div>

      <div className="flex flex-col gap-6">
        <section className="sb-card flex flex-col gap-3 p-5 md:p-6" aria-labelledby="count-visits">
          <div className="flex items-start justify-between gap-4">
            <div>
              <h2 id="count-visits" className="font-display text-lg font-bold">Count my visits</h2>
              <p className="text-sm text-muted">
                Helps us see how long people play and on which devices, using a random id kept on this device. Turning it off forgets that id.
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={counted === true}
              aria-label="Count my visits"
              disabled={counted === null || gpc}
              onClick={() => {
                const next = !counted;
                setVisitsCounted(next);
                setCounted(next);
              }}
              className={`relative h-9 w-16 shrink-0 rounded-full border-2 border-line transition disabled:opacity-50 ${counted ? "bg-a-ooo" : "bg-track"}`}
            >
              <span className={`absolute top-0.5 h-7 w-7 rounded-full border-2 border-line bg-card transition-all ${counted ? "left-[30px]" : "left-0.5"}`} />
            </button>
          </div>
          {gpc && <p className="text-sm font-bold">Your browser asks sites not to track you (Global Privacy Control), so visits aren&apos;t counted.</p>}
        </section>

        <div className="grid gap-5 md:grid-cols-2">
        <Block title="What stays on your devices">
          <p>
            <strong>Names.</strong> The people in your family are named only on your phones and tablets. To move them to another device, your
            family code locks the names before they&apos;re saved; we never see the code or the names.
          </p>
          <p>
            <strong>Your family&apos;s own words</strong>, the family code itself, your theme, and the codes that let a phone rejoin a room.
          </p>
        </Block>

        <Block title="What we keep">
          <p>
            <strong>Your family:</strong> each person&apos;s picture, age group (like &ldquo;4–5&rdquo;), and solo progress (stars, streaks, words
            found), tied to a random household id, plus the names locked with your family code. A cookie keeps your device signed in to it.
          </p>
          <p>
            <strong>How games go</strong>, without names: when a game night starts and ends, which games were played, how far they got, how
            many players and their age groups. This helps us fix games that are too hard or too long.
          </p>
          <p>
            <strong>Visits</strong> (if counted): pages opened, how long, and the kind of device (phone, tablet or computer; system; browser;
            screen size as small, medium or large; language; time zone; installed or not). Never your IP address.
          </p>
          <p>Your household and your visits are never linked to each other.</p>
        </Block>

        <Block title="During a game">
          <p>
            Names and drawings travel through our server to the other phones and the TV while you play, and are forgotten when the room
            closes (a few minutes after everyone leaves). They are never written down, not even in our logs.
          </p>
        </Block>

        <Block title="How long">
          <p>Game and visit numbers: 13 months. Your household: until you delete it, or 18 months after any of your devices last opened the app.</p>
        </Block>

        <Block title="Deleting">
          <p>
            <Link href="/family" className="font-bold text-ink underline">
              Your family
            </Link>{" "}
            → <strong>Delete our saved data</strong> removes your household from our servers at once and gives this device a new anonymous id.
            Clearing this browser removes everything kept on it.
          </p>
        </Block>

        {process.env.NEXT_PUBLIC_PRIVACY_EMAIL && (
          <Block title="Questions">
            <p>
              Questions about privacy or your family&apos;s data? Write to{" "}
              <a href={`mailto:${process.env.NEXT_PUBLIC_PRIVACY_EMAIL}`} className="font-bold text-ink underline">
                {process.env.NEXT_PUBLIC_PRIVACY_EMAIL}
              </a>
              .
            </p>
          </Block>
        )}
        </div>
      </div>
    </ScreenShell>
  );
}
