import Link from "next/link";
import { ChevronLeft } from "lucide-react";
import { ThemeToggle } from "./ThemeToggle";
import { Wordmark } from "./Wordmark";

/** A phone-first page: small wordmark (or a back link), optional room code, theme toggle. */
export function ScreenShell({
  children,
  code,
  backHref,
  backLabel = "Back",
  wide = false,
  banner,
}: {
  children: React.ReactNode;
  code?: string;
  backHref?: string;
  backLabel?: string;
  /** Host console on a laptop can use more room */
  wide?: boolean;
  banner?: React.ReactNode;
}) {
  return (
    <div className="min-h-screen">
      <header className={`mx-auto flex items-center justify-between gap-3 px-5 pt-4 ${wide ? "max-w-3xl" : "max-w-md"}`}>
        {backHref ? (
          <Link href={backHref} className="inline-flex min-h-11 items-center gap-1 font-bold">
            <ChevronLeft className="h-5 w-5" /> {backLabel}
          </Link>
        ) : (
          <Link href="/" aria-label="Home">
            <Wordmark size={17} />
          </Link>
        )}
        <div className="flex items-center gap-2">
          {code && (
            <span className="rounded-full border-2 border-line bg-card px-3 py-1 font-display font-bold tracking-[0.15em]">
              {code}
            </span>
          )}
          <ThemeToggle />
        </div>
      </header>
      {banner}
      <main className={`mx-auto px-5 pb-16 pt-5 ${wide ? "max-w-3xl" : "max-w-md"}`}>{children}</main>
    </div>
  );
}
