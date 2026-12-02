"use client";

import { useEffect, useState } from "react";
import { Bomb, Clock } from "lucide-react";

interface TurnTimerProps {
  endsAt: number | null;
  totalSeconds?: number | null;
  paused?: boolean;
  isBombMode?: boolean;
  dark?: boolean;
  onExpire?: () => void;
}

export function TurnTimer({
  endsAt,
  totalSeconds = 30,
  paused = false,
  isBombMode = false,
  dark = false,
  onExpire,
}: TurnTimerProps) {
  const [now, setNow] = useState(() => Date.now());
  const [firedFor, setFiredFor] = useState<number | null>(null);

  useEffect(() => {
    if (!endsAt || paused) return;
    setNow(Date.now());
    const id = setInterval(() => {
      const t = Date.now();
      setNow(t);
      if (t >= endsAt && onExpire && firedFor !== endsAt) {
        setFiredFor(endsAt);
        onExpire();
      }
    }, 100);
    return () => clearInterval(id);
  }, [endsAt, paused, onExpire, firedFor]);

  if (isBombMode) {
    return (
      <div
        className={`inline-flex items-center gap-2 rounded-2xl border px-4 py-2 font-display font-bold animate-pulse ${
          dark
            ? "border-rose-500/60 bg-rose-950/60 text-rose-200"
            : "border-[#EE5A3B]/40 bg-[#FFF1EC] text-[#C83B1F]"
        }`}
      >
        <Bomb className="h-5 w-5" />
        <span>Fuse burning… hurry!</span>
      </div>
    );
  }

  if (!endsAt) {
    return (
      <div
        className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-bold ${
          dark ? "bg-slate-800 text-slate-300" : "bg-[#EFE8DB] text-[#5C5876]"
        }`}
      >
        <Clock className="h-3.5 w-3.5" />
        Relaxed · No timer
      </div>
    );
  }

  const remainingMs = Math.max(0, endsAt - now);
  const remainingSec = Math.ceil(remainingMs / 1000);
  const maxMs = Math.max(1000, (totalSeconds ?? 30) * 1000);
  const pct = Math.min(100, Math.max(0, (remainingMs / maxMs) * 100));
  const urgent = remainingSec <= 5;

  return (
    <div className="w-full max-w-xs">
      <div className="flex items-center justify-between text-xs font-bold mb-1">
        <span className={dark ? "text-slate-300" : "text-[#5C5876]"}>
          {paused ? "Paused" : "Time left"}
        </span>
        <span
          className={`font-display text-base tabular-nums ${
            urgent
              ? "text-[#EE5A3B] animate-pulse"
              : dark
              ? "text-white"
              : "text-[#1C1936]"
          }`}
        >
          {remainingSec}s
        </span>
      </div>
      <div
        className={`h-2.5 w-full overflow-hidden rounded-full ${
          dark ? "bg-slate-800" : "bg-[#EAE2D4]"
        }`}
      >
        <div
          className={`h-full rounded-full transition-all duration-100 ${
            urgent
              ? "bg-[#EE5A3B]"
              : remainingSec <= 10
              ? "bg-[#F5A623]"
              : "bg-[#0F766E]"
          }`}
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  );
}
