"use client";

import { useState } from "react";
import { SUITE_MOTTO, SUITE_NAME } from "@/lib/brand";

/** Horizontal lockup (icon left, name and motto right): the default logo. */
export const LOGO_HORIZONTAL = "/brand/logo-horizontal.png";
/** Stacked lockup, used if the horizontal file is missing */
export const LOGO_STACKED = "/brand/logo.webp";

/**
 * The full logo, always on a cream card: its brown lettering needs paper behind it,
 * so it reads the same in Light, Dark and on the TV.
 */
export function Logo({
  maxWidth = 520,
  tilt = -1.2,
  className = "",
}: {
  maxWidth?: number;
  tilt?: number;
  className?: string;
}) {
  const [src, setSrc] = useState(LOGO_HORIZONTAL);
  const stacked = src === LOGO_STACKED;
  return (
    <div
      className={`sb-card flex items-center justify-center !bg-[#FFFCF5] p-3 ${className}`}
      style={{ borderRadius: "24px 30px 22px 28px", transform: `rotate(${tilt}deg)` }}
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={src}
        alt={`${SUITE_NAME}: ${SUITE_MOTTO}`}
        onError={() => setSrc(LOGO_STACKED)}
        className="h-auto w-full"
        style={{ maxWidth: stacked ? Math.min(maxWidth, 320) : maxWidth }}
      />
    </div>
  );
}
