/** The room code as big letter tiles ("K O L A"). */
export function RoomCodeTiles({ code, size = 56 }: { code: string; size?: number }) {
  return (
    <span className="inline-flex gap-2" aria-label={`Room code ${code.split("").join(" ")}`}>
      {code.split("").map((ch, i) => (
        <span
          key={i}
          className="sb-tile inline-flex items-center justify-center rounded-2xl bg-card font-display font-extrabold text-ink"
          style={{ width: size, height: size * 1.1, fontSize: size * 0.6 }}
          aria-hidden
        >
          {ch}
        </span>
      ))}
    </span>
  );
}
