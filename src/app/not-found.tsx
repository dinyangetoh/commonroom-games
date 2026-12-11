import Link from "next/link";
import { ScreenShell } from "@/ui-kit/ScreenShell";

export default function NotFound() {
  return (
    <ScreenShell width="narrow" backHref="/">
      <div className="flex flex-col items-center gap-4 py-16 text-center">
        <span className="text-6xl" aria-hidden>
          🛋️
        </span>
        <h1 className="font-display text-3xl font-extrabold">We couldn&apos;t find that room</h1>
        <p className="text-muted">The link may have expired or been mistyped. Head back home to start or join a game.</p>
        <div className="flex flex-wrap justify-center gap-3 pt-2">
          <Link href="/" className="sb-button min-h-[56px] bg-a-ws px-6 text-lg text-on-accent">
            Back home
          </Link>
          <Link href="/join" className="sb-button min-h-[56px] bg-card px-6 text-lg text-ink">
            Join with a code
          </Link>
        </div>
      </div>
    </ScreenShell>
  );
}
