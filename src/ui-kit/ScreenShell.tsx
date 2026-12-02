import Link from "next/link";
import { ChevronLeft } from "lucide-react";
import { ThemeToggle } from "./ThemeToggle";
import { Wordmark } from "./Wordmark";

/**
 * Page frame for phone, tablet and laptop. "narrow" suits forms (join, code entry),
 * "medium" the setup steps, "wide" the game screens, which lay out in columns on
 * bigger screens.
 */
const WIDTHS = {
  narrow: "max-w-md",
  medium: "max-w-3xl",
  wide: "max-w-6xl",
} as const;

export function ScreenShell({
  children,
  code,
  backHref,
  backLabel = "Back",
  width = "narrow",
  banner,
}: {
  children: React.ReactNode;
  code?: string;
  backHref?: string;
  backLabel?: string;
  width?: keyof typeof WIDTHS;
  banner?: React.ReactNode;
}) {
  const max = WIDTHS[width];
  return (
    <div className="min-h-screen">
      <header className={`mx-auto flex items-center justify-between gap-3 px-5 pt-3 md:px-8 md:pt-5 ${max}`}>
        <Link href="/" aria-label="Home" className="min-w-0">
          <Wordmark />
        </Link>
        <div className="flex items-center gap-2">
          {code && (
            <span className="rounded-full border-2 border-line bg-card px-3 py-1 font-display font-bold tracking-[0.15em] md:text-lg">
              {code}
            </span>
          )}
          <ThemeToggle />
        </div>
      </header>
      {banner}
      <main className={`mx-auto px-5 pb-16 pt-4 md:px-8 md:pt-6 ${max}`}>
        {backHref && (
          <Link href={backHref} className="-mt-1 mb-2 inline-flex min-h-11 items-center gap-1 font-bold">
            <ChevronLeft className="h-5 w-5" /> {backLabel}
          </Link>
        )}
        {children}
      </main>
    </div>
  );
}
