import { SUITE_NAME } from "@/lib/brand";

/** "Common / Room / Games" in Grandstander 800, with Room in tomato (hand-off §11, option B). */
export function Wordmark({ size = 21 }: { size?: number }) {
  return (
    <span
      className="font-display font-extrabold leading-[0.95] text-ink"
      style={{ fontSize: size }}
      aria-label={SUITE_NAME}
    >
      Common
      <br />
      <span className="text-a-ws">Room</span> Games
    </span>
  );
}
