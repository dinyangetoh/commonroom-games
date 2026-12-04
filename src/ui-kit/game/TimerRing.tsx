"use client";

import { useEffect, useState } from "react";

/** Countdown ring: the game's accent over the track, seconds in the middle. */
export function TimerRing({
  endsAt,
  totalSeconds,
  size = 58,
  accentVar = "--a-ooo",
  paused = false,
}: {
  endsAt: number | null;
  totalSeconds: number;
  size?: number;
  accentVar?: string;
  paused?: boolean;
}) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (endsAt === null || paused) return;
    const id = setInterval(() => setNow(Date.now()), 200);
    return () => clearInterval(id);
  }, [endsAt, paused]);
  if (endsAt === null) return null;
  const left = Math.max(0, endsAt - now);
  const secs = Math.ceil(left / 1000);
  const pct = Math.min(1, left / (totalSeconds * 1000));
  const urgent = secs <= 5;
  return (
    <span
      role="timer"
      aria-label={`${secs} seconds left`}
      className="relative inline-flex shrink-0 items-center justify-center rounded-full border-2 border-line"
      style={{
        width: size,
        height: size,
        background: `conic-gradient(var(${urgent ? "--a-ws" : accentVar}) ${pct * 360}deg, var(--track) 0deg)`,
      }}
    >
      <span
        className="flex items-center justify-center rounded-full bg-page font-display font-extrabold tabular-nums"
        style={{ width: size * 0.72, height: size * 0.72, fontSize: size * 0.34 }}
      >
        {paused ? "❚❚" : secs}
      </span>
    </span>
  );
}
