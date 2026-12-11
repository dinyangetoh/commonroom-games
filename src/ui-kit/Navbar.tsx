"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { BookOpen, Flame, Home, Smartphone, Users } from "lucide-react";
import { ThemeToggle } from "./ThemeToggle";
import { Wordmark } from "./Wordmark";

const WORDSHIFT_LINKS = [
  { href: "/games/wordshift", label: "WordShift", icon: Smartphone, match: (p: string) => p === "/games/wordshift" },
  {
    href: "/host?game=wordshift",
    label: "Play together",
    icon: Users,
    match: (p: string) => p.startsWith("/host"),
  },
  { href: "/solo", label: "Solo", icon: Flame, match: (p: string) => p.startsWith("/solo") },
  { href: "/words", label: "Words", icon: BookOpen, match: (p: string) => p === "/words" },
] as const;

/** Suite header. Inside a game's pages it also shows that game's sections. */
export function Navbar() {
  const pathname = usePathname() ?? "/";
  if (pathname.startsWith("/tv/")) return null;
  const inWordShift = pathname !== "/";

  return (
    <header className="sticky top-0 z-40 border-b-2 border-line bg-page/95 backdrop-blur-md">
      <div className="mx-auto flex max-w-5xl items-center justify-between gap-3 px-5 py-2.5 md:px-8">
        <div className="flex items-center gap-3 min-w-0">
          <Link href="/" className="shrink-0" aria-label="Home">
            <Wordmark className="h-10 sm:h-[60px]" />
          </Link>
          {inWordShift && (
            <Link
              href="/games/wordshift"
              className="hidden sm:inline-flex items-center rounded-full border-2 border-line bg-a-ws px-3 py-1 font-display text-sm font-bold text-on-accent"
            >
              WordShift
            </Link>
          )}
        </div>

        <div className="flex items-center gap-1 sm:gap-2">
          {inWordShift && (
            <nav className="flex items-center gap-0.5 text-sm font-bold sm:gap-1" aria-label="WordShift">
              {WORDSHIFT_LINKS.map(({ href, label, icon: Icon, match }) => (
                <Link
                  key={href}
                  href={href}
                  title={label}
                  className={`inline-flex min-h-10 items-center gap-1.5 rounded-full px-2.5 transition sm:px-3 ${
                    match(pathname) ? "bg-inverse text-on-inverse" : "text-muted hover:bg-chip"
                  }`}
                >
                  <Icon className="h-4 w-4" />
                  <span className="hidden md:inline">{label}</span>
                </Link>
              ))}
            </nav>
          )}
          <ThemeToggle />
        </div>
      </div>
    </header>
  );
}

export function BackHomeLink({ href = "/", label = "Back" }: { href?: string; label?: string }) {
  return (
    <Link href={href} className="inline-flex items-center gap-1.5 text-sm font-bold text-muted hover:text-ink">
      <Home className="h-4 w-4" />
      {label}
    </Link>
  );
}
