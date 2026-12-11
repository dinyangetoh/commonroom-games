"use client";

import Link from "next/link";
import { ScreenShell } from "@/ui-kit/ScreenShell";

export default function GlobalError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <ScreenShell width="narrow" backHref="/">
      <div className="flex flex-col items-center gap-4 py-16 text-center">
        <span className="text-6xl" aria-hidden>
          🧩
        </span>
        <h1 className="font-display text-3xl font-extrabold">Something wobbled</h1>
        <p className="text-muted">That screen ran into a hiccup. Try loading it again, or head back to the home screen.</p>
        <div className="flex flex-wrap justify-center gap-3 pt-2">
          <button type="button" onClick={reset} className="sb-button min-h-[56px] bg-a-ws px-6 text-lg text-on-accent">
            Try again
          </button>
          <Link href="/" className="sb-button min-h-[56px] bg-card px-6 text-lg text-ink">
            Back home
          </Link>
        </div>
      </div>
    </ScreenShell>
  );
}
