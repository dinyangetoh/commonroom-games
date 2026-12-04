import type { HuntColour, HuntShape } from "../config";
import { COLOUR_WORD, SHAPE_WORD, type HuntRule } from "../protocol";

/** Suite colours (light values: tiles always sit on cream). */
export const HUNT_FILL: Record<HuntColour, string> = {
  red: "#C8472A",
  blue: "#2F6FAE",
  yellow: "#E3A72F",
  green: "#3E7A3A",
  purple: "#9A3F86",
};

const STAR = "50,8 61,38 93,38 67,57 77,89 50,70 23,89 33,57 7,38 39,38";

export function ShapeIcon({ shape, colour, size }: { shape: HuntShape; colour?: HuntColour; size: number }) {
  const fill = colour ? HUNT_FILL[colour] : "none";
  const stroke = "#2E2420";
  const sw = colour ? 4 : 7;
  return (
    <svg viewBox="0 0 100 100" width={size} height={size} aria-hidden>
      {shape === "circle" && <circle cx="50" cy="50" r="36" fill={fill} stroke={stroke} strokeWidth={sw} />}
      {shape === "square" && <rect x="16" y="16" width="68" height="68" rx="8" fill={fill} stroke={stroke} strokeWidth={sw} />}
      {shape === "triangle" && <path d="M50 12 L90 84 L10 84 Z" fill={fill} stroke={stroke} strokeWidth={sw} strokeLinejoin="round" />}
      {shape === "star" && <polygon points={STAR} fill={fill} stroke={stroke} strokeWidth={sw} strokeLinejoin="round" />}
      {shape === "heart" && (
        <path
          d="M50 86 C20 64 8 44 22 28 C34 16 48 22 50 34 C52 22 66 16 78 28 C92 44 80 64 50 86 Z"
          fill={fill}
          stroke={stroke}
          strokeWidth={sw}
          strokeLinejoin="round"
        />
      )}
    </svg>
  );
}

/** "Tap the BLUE TRIANGLES" with a colour swatch (and its name) and the shape, so colour is never the only cue. */
export function RuleCard({ rule, variant = "phone", label }: { rule: HuntRule; variant?: "phone" | "tv"; label?: string }) {
  const tv = variant === "tv";
  return (
    <div className={`sb-card flex items-center ${tv ? "gap-6 px-8 py-5" : "gap-3 p-3"}`}>
      <div className="flex shrink-0 items-center gap-2">
        {rule.colour && (
          <span
            className={`rounded-full border-[2.5px] border-line ${tv ? "h-20 w-20" : "h-12 w-12"}`}
            style={{ background: HUNT_FILL[rule.colour] }}
            aria-hidden
          />
        )}
        {rule.shape && (
          <span className="rounded-2xl bg-[#F3EBDD] p-1">
            <ShapeIcon shape={rule.shape} colour={rule.colour} size={tv ? 76 : 44} />
          </span>
        )}
      </div>
      <div>
        {label && <div className={`font-bold text-muted ${tv ? "text-[26px]" : "text-xs uppercase tracking-wider"}`}>{label}</div>}
        <div className={`font-display font-extrabold leading-tight ${tv ? "text-[56px]" : "text-2xl"}`}>
          {rule.colour && rule.shape
            ? `${COLOUR_WORD[rule.colour]} ${SHAPE_WORD[rule.shape]}`
            : rule.colour
              ? `Everything ${COLOUR_WORD[rule.colour]}`
              : `The ${SHAPE_WORD[rule.shape!]}`}
        </div>
      </div>
    </div>
  );
}
