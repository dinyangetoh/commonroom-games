import { REACTION_EMOJIS } from "@/engine/schemas";

/** Fixed reactions only: no free text between players. */
export function ReactionBar({ onReact }: { onReact: (emoji: (typeof REACTION_EMOJIS)[number]) => void }) {
  return (
    <div className="flex items-center justify-center gap-2.5" role="group" aria-label="Send a reaction">
      {REACTION_EMOJIS.slice(0, 4).map((em) => (
        <button
          key={em}
          type="button"
          onClick={() => onReact(em)}
          className="sb-tile flex h-16 w-16 items-center justify-center rounded-full bg-card text-3xl transition active:translate-y-1"
        >
          {em}
        </button>
      ))}
    </div>
  );
}
