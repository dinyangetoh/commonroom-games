import { getPicture } from "@/content";

/**
 * A picture from the content packs on its cream card (art stays on paper in both modes).
 * Shows the AI art when the item has an image, else the emoji placeholder.
 */
export function PictureArt({ id, size }: { id: string; size: number }) {
  const item = getPicture(id);
  if (!item) return null;
  if (item.image) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={item.image} alt="" width={size} height={size} className="h-full w-full object-contain" />;
  }
  return (
    <span aria-hidden className="leading-none" style={{ fontSize: size * 0.62 }}>
      {item.emoji}
    </span>
  );
}

export function pictureLabel(id: string): string {
  return getPicture(id)?.label ?? id;
}

/** Cream picture card with the picture centred, for boards and scenes. */
export function PictureCard({
  id,
  size,
  hidden = false,
  label = true,
  className = "",
  style,
}: {
  id: string | null;
  size: number;
  /** The "?" slot in Spot the Missing Piece */
  hidden?: boolean;
  label?: boolean;
  className?: string;
  style?: React.CSSProperties;
}) {
  return (
    <figure className={`flex flex-col items-center gap-1 ${className}`} style={style}>
      <span
        className={`flex items-center justify-center rounded-[20px] border-[2.5px] ${
          hidden ? "border-dashed border-dash bg-transparent" : "sb-tile border-line"
        }`}
        style={{ width: size, height: size, background: hidden ? undefined : "linear-gradient(#F3EBDD, #EADFCB)" }}
      >
        {hidden ? (
          <span className="font-display font-extrabold text-faint" style={{ fontSize: size * 0.5 }}>
            ?
          </span>
        ) : (
          id && <PictureArt id={id} size={size} />
        )}
      </span>
      {label && id && !hidden && (
        <figcaption className="text-center font-bold" style={{ fontSize: Math.max(13, size * 0.12) }}>
          {pictureLabel(id)}
        </figcaption>
      )}
    </figure>
  );
}
