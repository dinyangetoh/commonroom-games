"use client";

import { Check } from "lucide-react";
import { PictureArt, pictureLabel } from "./Picture";

export type ChoiceState = "idle" | "selected" | "correct" | "allowed" | "dimmed";

/**
 * Big tappable picture choices (brief §3.5 PictureChoice): a 2×2 grid, or a stack of 3 for
 * Little players. Tapping answers at once; the pick shows pressed with a tick.
 */
export function PictureChoice({
  choices,
  stateOf,
  onPick,
  disabled = false,
  accentClass = "bg-a-ooo text-on-accent",
}: {
  choices: string[];
  stateOf: (id: string) => ChoiceState;
  onPick?: (id: string) => void;
  disabled?: boolean;
  accentClass?: string;
}) {
  const stack = choices.length === 3;
  const cols = stack ? "grid-cols-1 sm:grid-cols-3" : choices.length <= 4 ? "grid-cols-2" : "grid-cols-2 sm:grid-cols-3";
  return (
    <div className={`grid gap-3 ${cols}`} role="group" aria-label="Picture choices">
      {choices.map((id) => {
        const st = stateOf(id);
        const on = st === "selected" || st === "correct" || st === "allowed";
        return (
          <button
            key={id}
            type="button"
            disabled={disabled || !onPick}
            onClick={() => onPick?.(id)}
            aria-pressed={st === "selected"}
            aria-label={pictureLabel(id)}
            className={`sb-tile relative flex flex-col items-center gap-1.5 rounded-[22px] p-2 transition ${
              on ? `sb-pressed ${accentClass}` : "bg-card text-ink"
            } ${st === "dimmed" ? "opacity-35" : ""} ${st === "correct" ? "animate-pop" : ""} ${
              stack ? "flex-row sm:flex-col" : ""
            }`}
          >
            <span
              className={`flex aspect-square items-center justify-center rounded-[16px] ${stack ? "w-[120px] sm:w-full" : "w-full"}`}
              style={{ background: "linear-gradient(#F3EBDD, #EADFCB)" }}
            >
              <PictureArt id={id} size={120} />
            </span>
            <span className={`font-display text-lg font-bold ${stack ? "flex-1 text-left sm:text-center" : ""}`}>
              {pictureLabel(id)}
            </span>
            {on && (
              <span className="absolute -right-2 -top-2 flex h-10 w-10 items-center justify-center rounded-full border-2 border-line bg-a-spot text-ink-fixed">
                <Check className="h-6 w-6" strokeWidth={3} />
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}
