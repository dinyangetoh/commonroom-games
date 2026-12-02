import { DOODLE_COLOURS, type Stroke } from "../protocol";

/** A drawing as crisp SVG on paper, with the starter outline underneath. */
export function DrawingView({ strokes, outline, size, className = "" }: { strokes: Stroke[]; outline: string; size: number; className?: string }) {
  return (
    <svg
      viewBox="0 0 1000 1000"
      width={size}
      height={size}
      className={`rounded-[20px] border-[2.5px] border-line ${className}`}
      style={{ background: "#FFFCF5" }}
      role="img"
      aria-label="A drawing"
    >
      <path d={outline} transform="scale(10)" fill="none" stroke="#9C8B72" strokeWidth={0.8} strokeDasharray="2.4 2" strokeLinecap="round" />
      {strokes.map((s, i) => {
        const pts: string[] = [];
        for (let j = 0; j + 1 < s.p.length; j += 2) pts.push(`${s.p[j]},${s.p[j + 1]}`);
        return (
          <polyline
            key={i}
            points={pts.length === 1 ? `${pts[0]} ${pts[0]}` : pts.join(" ")}
            fill="none"
            stroke={DOODLE_COLOURS[s.c]}
            strokeWidth={s.w}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        );
      })}
    </svg>
  );
}
