import Link from "next/link";
import { ChevronLeft } from "lucide-react";
import { ThemeToggle } from "./ThemeToggle";
import { Wordmark } from "./Wordmark";

/**
 * Page frame for phone, tablet and laptop.
 * The outer header and page container always share the suite's standard `max-w-5xl` laptop width
 * so the logo, theme toggle, and margins never jump when navigating between pages.
 * "narrow" centers compact single-column forms (join, 404, error) inside that frame.
 */
const INNER_WIDTHS = {
  narrow: "mx-auto max-w-lg",
  medium: "w-full",
  wide: "w-full",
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
  width?: keyof typeof INNER_WIDTHS;
  banner?: React.ReactNode;
}) {
  const inner = INNER_WIDTHS[width];
  return (
    <div className="min-h-screen">
      <header className="mx-auto flex max-w-5xl items-center justify-between gap-3 px-5 pt-4 md:px-8 md:pt-5">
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
      <main className="mx-auto max-w-5xl px-5 pb-16 pt-4 md:px-8 md:pt-6">
        {backHref && (
          <Link href={backHref} className="-mt-1 mb-2 inline-flex min-h-11 items-center gap-1 font-bold">
            <ChevronLeft className="h-5 w-5" /> {backLabel}
          </Link>
        )}
        <div className={inner}>{children}</div>
      </main>
    </div>
  );
}
