import { SUITE_NAME } from "@/lib/brand";

/** The app icon: the family round the table under the lamp. */
export function AppIcon({ size = 40 }: { size?: number }) {
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img src="/icons/icon-192.png" alt="" width={size} height={size} className="shrink-0" style={{ width: size, height: size }} />
  );
}

/** "Common / Room / Games" in Grandstander 800 with Room in tomato, optionally beside the icon. */
export function Wordmark({ size = 21, withIcon = true }: { size?: number; withIcon?: boolean }) {
  return (
    <span className="inline-flex items-center gap-2">
      {withIcon && <AppIcon size={Math.round(size * 2.1)} />}
      <span
        className="font-display font-extrabold leading-[0.95] text-ink"
        style={{ fontSize: size }}
        aria-label={SUITE_NAME}
      >
        Common
        <br />
        <span className="text-a-ws">Room</span> Games
      </span>
    </span>
  );
}
