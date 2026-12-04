import { SUITE_MOTTO, SUITE_NAME } from "@/lib/brand";

/** The app icon: the family round the table under the lamp. */
export function AppIcon({ size = 40 }: { size?: number }) {
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img src="/icons/icon-192.png" alt="" width={size} height={size} className="shrink-0" style={{ width: size, height: size }} />
  );
}

/**
 * The horizontal logo for headers, on a transparent background: brown lettering in Light
 * mode, light lettering in Dark mode and on the TV (switched in CSS, so no flash).
 * Size it with height classes, e.g. "h-[60px] md:h-[76px]".
 */
export function Wordmark({ className = "h-[60px] md:h-[76px]" }: { className?: string }) {
  const common = { alt: `${SUITE_NAME}: ${SUITE_MOTTO}`, width: 1200, height: 487 };
  return (
    <span className={`inline-flex shrink-0 ${className}`}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/brand/logo-horizontal-light.webp" className="art-light h-full w-auto" {...common} />
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/brand/logo-horizontal-dark.webp" className="art-dark h-full w-auto" {...common} alt="" aria-hidden />
    </span>
  );
}
