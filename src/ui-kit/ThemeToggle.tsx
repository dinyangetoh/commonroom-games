"use client";

import { useEffect, useState } from "react";
import { Moon, Sun } from "lucide-react";
import { applyThemeChoice, isDarkNow, readThemeChoice } from "./theme";

/** Sun/moon pill (72×40). Flips between Light and Dark; Settings will also offer Auto. */
export function ThemeToggle({ className = "" }: { className?: string }) {
  const [dark, setDark] = useState<boolean | null>(null);

  useEffect(() => {
    setDark(isDarkNow());
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const onChange = () => {
      if (readThemeChoice() === "auto") setDark(media.matches);
    };
    media.addEventListener("change", onChange);
    return () => media.removeEventListener("change", onChange);
  }, []);

  const toggle = () => {
    const next = !isDarkNow();
    applyThemeChoice(next ? "dark" : "light");
    setDark(next);
  };

  return (
    <button
      type="button"
      onClick={toggle}
      aria-label={dark ? "Switch to light mode" : "Switch to dark mode"}
      aria-pressed={dark ?? undefined}
      className={`relative inline-flex h-10 w-[72px] shrink-0 items-center rounded-full border-2 border-line bg-card px-1 ${className}`}
    >
      <span
        className={`flex h-7 w-7 items-center justify-center rounded-full bg-a-spot text-ink-fixed transition-transform duration-200 ${
          dark ? "translate-x-[32px]" : "translate-x-0"
        }`}
      >
        {dark ? <Moon className="h-4 w-4" /> : <Sun className="h-4 w-4" />}
      </span>
    </button>
  );
}
