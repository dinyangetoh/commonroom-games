import { PictureCard } from "./Picture";

/** A Spot the Missing Piece scene: tilted picture cards, a "?" where one has gone. */
export function SceneGrid({
  slots,
  size,
  highlightIndex = null,
  gapIndex = null,
}: {
  slots: Array<{ itemId: string | null; tilt: number }>;
  size: number;
  /** The slot to glow at the reveal */
  highlightIndex?: number | null;
  /** The slot shown as "?" */
  gapIndex?: number | null;
}) {
  const cols = slots.length <= 4 ? 2 : slots.length <= 6 ? 3 : slots.length <= 8 ? 4 : 5;
  return (
    <div className="mx-auto grid w-fit gap-4" style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}>
      {slots.map((slot, i) => (
        <PictureCard
          key={i}
          id={slot.itemId}
          size={size}
          hidden={slot.itemId === null && i === gapIndex}
          label={size >= 100}
          className={i === highlightIndex ? "animate-pop" : ""}
          style={{
            transform: `rotate(${slot.tilt}deg)`,
            filter: i === highlightIndex ? "drop-shadow(0 0 22px rgba(245,192,79,.9))" : undefined,
          }}
        />
      ))}
    </div>
  );
}
