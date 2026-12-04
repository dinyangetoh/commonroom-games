import type { FloatingReaction } from "./session/useRoomFeedback";

export function FloatingReactions({ reactions, tv = false }: { reactions: FloatingReaction[]; tv?: boolean }) {
  if (reactions.length === 0) return null;
  return (
    <div className={`pointer-events-none fixed z-40 flex flex-col items-end gap-2 ${tv ? "bottom-12 right-14" : "bottom-24 right-5"}`}>
      {reactions.map((r) => (
        <div
          key={r.id}
          className={`animate-float-up flex items-center gap-2 rounded-full border-2 border-line bg-card font-bold ${
            tv ? "px-5 py-2 text-2xl" : "px-3 py-1 text-sm"
          }`}
        >
          <span className={tv ? "text-4xl" : "text-xl"}>{r.emoji}</span> {r.playerName}
        </div>
      ))}
    </div>
  );
}
