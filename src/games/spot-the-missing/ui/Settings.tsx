"use client";

import type { PresetChoice } from "@/engine/types";
import { SettingChoice } from "@/ui-kit/game/SettingChoice";
import type { SpotConfig } from "../config";

/** Spot the Missing Piece rules for the host: how scenes are dealt on one device, rounds and scene size. */
export function SpotSettings({
  config: raw,
  onChange,
  local,
}: {
  config: unknown;
  onChange: (overrides: unknown, preset?: PresetChoice) => void;
  local: boolean;
}) {
  const config = raw as SpotConfig;
  return (
    <div className="flex flex-col gap-4">
      {local ? (
        <SettingChoice
          label="Scenes each turn"
          value={config.deal}
          onPick={(deal) => onChange({ deal })}
          options={[
            { id: "each", title: "Different for everyone", detail: "Your own scene to remember" },
            { id: "same", title: "Same for everyone", detail: "Look together, answer in turn" },
            { id: "retry", title: "Same until someone gets it", detail: "A wrong answer passes it on" },
          ]}
        />
      ) : (
        <p className="text-sm text-muted">Everyone looks at the same scene each round, then answers on their own phone.</p>
      )}
      <SettingChoice
        label="Rounds"
        value={config.rounds}
        onPick={(rounds) => onChange({ rounds })}
        options={[
          { id: 4, title: "4" },
          { id: 6, title: "6" },
          { id: 8, title: "8" },
        ]}
      />
      <SettingChoice
        label="Pictures in the scene"
        value={config.objects}
        onPick={(objects) => onChange({ objects })}
        options={[
          { id: 5, title: "5", detail: "Easier" },
          { id: 6, title: "6" },
          { id: 8, title: "8", detail: "Harder" },
        ]}
      />
    </div>
  );
}
