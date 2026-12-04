import { pastelFor } from "./people";

interface AvatarProps {
  avatar: string;
  /** Stable key for the pastel fill (player or member id) */
  colorKey: string;
  size?: number;
  dimmed?: boolean;
  /** A small badge in the corner, e.g. a tick when answered */
  badge?: React.ReactNode;
  className?: string;
}

/** A player's picture on their pastel circle with an ink outline. */
export function Avatar({ avatar, colorKey, size = 44, dimmed, badge, className = "" }: AvatarProps) {
  return (
    <span
      className={`relative inline-flex shrink-0 items-center justify-center rounded-full border-2 border-line ${
        dimmed ? "opacity-50" : ""
      } ${className}`}
      style={{ width: size, height: size, background: pastelFor(colorKey), fontSize: size * 0.55 }}
      aria-hidden
    >
      <span className="leading-none">{avatar}</span>
      {badge && <span className="absolute -right-1 -top-1">{badge}</span>}
    </span>
  );
}
