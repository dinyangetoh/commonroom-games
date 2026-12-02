"use client";

import { useEffect, useRef, useState } from "react";
import { SUITE_MOTTO, SUITE_NAME } from "@/lib/brand";

/** Horizontal lockup (icon left, name and motto right): the default logo. */
export const LOGO_HORIZONTAL = "/brand/logo-horizontal.webp";
/** Stacked lockup, used only if the horizontal file can't load */
export const LOGO_STACKED = "/brand/logo.webp";
/** The cream the logo artwork is drawn on */
const LOGO_PAPER = "#FDF9F2";

/**
 * The full logo, always on a cream card: its brown lettering needs paper behind it,
 * so it reads the same in Light, Dark and on the TV.
 */
export function Logo({
  maxWidth = 560,
  tilt = -1.2,
  className = "",
}: {
  maxWidth?: number;
  tilt?: number;
  className?: string;
}) {
  const [src, setSrc] = useState(LOGO_HORIZONTAL);
  const img = useRef<HTMLImageElement>(null);

  // A load error can happen before React attaches onError; catch that case too
  useEffect(() => {
    const el = img.current;
    if (el && el.complete && el.naturalWidth === 0) setSrc(LOGO_STACKED);
  }, []);

  const stacked = src === LOGO_STACKED;
  return (
    <div
      className={`sb-card flex items-center justify-center px-3 py-2 ${className}`}
      style={{ background: LOGO_PAPER, borderRadius: "24px 30px 22px 28px", transform: `rotate(${tilt}deg)` }}
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        ref={img}
        src={src}
        alt={`${SUITE_NAME}: ${SUITE_MOTTO}`}
        width={stacked ? 600 : 1200}
        height={stacked ? 600 : 487}
        onError={() => setSrc(LOGO_STACKED)}
        className="h-auto w-full"
        style={{ maxWidth: stacked ? Math.min(maxWidth, 320) : maxWidth }}
      />
    </div>
  );
}
