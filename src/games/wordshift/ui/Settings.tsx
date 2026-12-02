"use client";

import type { PresetChoice } from "@/engine/types";
import { ConfigPanel } from "../components/ConfigPanel";
import type { GameConfig } from "../core";

/** The host's WordShift rules (mode, word length, timers…), sent as overrides the server re-checks. */
export function WordShiftSettings({
  config,
  onChange,
}: {
  config: unknown;
  onChange: (overrides: unknown, preset?: PresetChoice) => void;
}) {
  return (
    <ConfigPanel
      config={config as GameConfig}
      allowArena
      onChange={(next, preset) =>
        onChange(
          {
            mode: next.mode,
            playStyle: next.playStyle,
            preset: next.preset,
            wordLength: next.wordLength,
            lettersPerTurn: next.lettersPerTurn,
            position: next.position,
            turnSeconds: next.turnSeconds,
            triesPerTurn: next.triesPerTurn,
            hints: next.hints,
            dictionary: next.dictionary,
            mistakePenalty: next.mistakePenalty,
            end: next.end,
            chainOption: next.chainOption,
            handicaps: next.handicaps,
            modifierCards: next.modifierCards,
            coop: next.coop,
            allowedInputs: next.allowedInputs,
          },
          preset
        )
      }
    />
  );
}
