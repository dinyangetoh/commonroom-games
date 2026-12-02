"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { BookOpen, Flame, Home, Smartphone, Users } from "lucide-react";

export function Navbar() {
  const pathname = usePathname();
  const isTv = pathname?.startsWith("/tv/");
  if (isTv) return null;

  return (
    <header className="sticky top-0 z-40 border-b border-[#E8E0D2] bg-[#FAF7F0]/90 backdrop-blur-md">
      <div className="mx-auto flex max-w-5xl items-center justify-between px-4 py-3">
        <Link href="/" className="flex items-center gap-2.5 group">
          <div className="flex items-center gap-1">
            {["W", "S"].map((ch, i) => (
              <span
                key={ch}
                className={`font-display inline-flex h-8 w-8 items-center justify-center rounded-lg text-base font-bold tile-bevel transition-transform group-hover:-translate-y-0.5 ${
                  i === 0
                    ? "bg-[#1C1936] text-[#FAF7F0]"
                    : "bg-[#EE5A3B] text-white"
                }`}
              >
                {ch}
              </span>
            ))}
          </div>
          <span className="font-display text-xl font-bold tracking-tight text-[#1C1936]">
            WordShift
          </span>
        </Link>

        <nav className="flex items-center gap-1 sm:gap-2 text-sm font-semibold">
          <Link
            href="/play/local"
            className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 transition ${
              pathname === "/play/local"
                ? "bg-[#1C1936] text-white"
                : "text-[#4D4866] hover:bg-[#EFE8DB]"
            }`}
          >
            <Smartphone className="h-4 w-4" />
            <span className="hidden sm:inline">One Device</span>
          </Link>
          <Link
            href="/play/online"
            className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 transition ${
              pathname === "/play/online" || pathname?.startsWith("/r/")
                ? "bg-[#1C1936] text-white"
                : "text-[#4D4866] hover:bg-[#EFE8DB]"
            }`}
          >
            <Users className="h-4 w-4" />
            <span className="hidden sm:inline">Online Room</span>
          </Link>
          <Link
            href="/solo"
            className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 transition ${
              pathname?.startsWith("/solo")
                ? "bg-[#EE5A3B] text-white"
                : "text-[#4D4866] hover:bg-[#EFE8DB]"
            }`}
          >
            <Flame className="h-4 w-4" />
            <span>Solo</span>
          </Link>
          <Link
            href="/words"
            className={`inline-flex items-center gap-1.5 rounded-xl px-2.5 py-1.5 transition ${
              pathname === "/words"
                ? "bg-[#0F766E] text-white"
                : "text-[#4D4866] hover:bg-[#EFE8DB]"
            }`}
            title="Word Collection"
          >
            <BookOpen className="h-4 w-4" />
            <span className="hidden md:inline">Words</span>
          </Link>
        </nav>
      </div>
    </header>
  );
}

export function BackHomeLink({ href = "/", label = "Back" }: { href?: string; label?: string }) {
  return (
    <Link
      href={href}
      className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#5C5876] hover:text-[#1C1936]"
    >
      <Home className="h-4 w-4" />
      {label}
    </Link>
  );
}
