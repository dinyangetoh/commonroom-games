"use client";

import type { PresetChoice } from "@/engine/types";
import type { OddOneOutConfig } from "../config";

function Choice<T extends string | number>({
  label,
  value,
  options,
  onPick,
  note,
}: {
  label: string;
  value: T;
  options: Array<{ id: T; title: string; detail?: string }>;
  onPick: (v: T) => void;
  note?: string;
}) {
  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="mb-1 font-display text-base font-bold">{label}</legend>
      <div className="grid gap-2" style={{ gridTemplateColumns: `repeat(${Math.min(options.length, 3)}, minmax(0, 1fr))` }}>
        {options.map((o) => (
          <button
            key={String(o.id)}
            type="button"
            aria-pressed={value === o.id}
            onClick={() => onPick(o.id)}
            className={`flex min-h-12 flex-col items-start justify-center rounded-2xl border-2 border-line px-3 py-2 text-left transition ${
              value === o.id ? "bg-inverse text-on-inverse" : "bg-card text-ink"
            }`}
          >
            <span className="font-display font-bold">{o.title}</span>
            {o.detail && <span className="text-xs opacity-80">{o.detail}</span>}
          </button>
        ))}
      </div>
      {note && <p className="text-sm text-muted">{note}</p>}
    </fieldset>
  );
}

/** Odd One Out rules for the host: how pictures are dealt on one device, rounds and board size. */
export function OddOneOutSettings({
  config: raw,
  onChange,
  local,
}: {
  config: unknown;
  onChange: (overrides: unknown, preset?: PresetChoice) => void;
  local: boolean;
}) {
  const config = raw as OddOneOutConfig;
  return (
    <div className="flex flex-col gap-4">
      {local ? (
        <Choice
          label="Pictures each turn"
          value={config.deal}
          onPick={(deal) => onChange({ deal })}
          options={[
            { id: "each", title: "Different for everyone", detail: "Nobody can copy" },
            { id: "same", title: "Same for everyone", detail: "Then argue about it!" },
            { id: "retry", title: "Same until someone gets it", detail: "A wrong answer passes it on" },
          ]}
        />
      ) : (
        <p className="text-sm text-muted">
          Everyone sees the same pictures each round (in their own order) so the room can argue about the answer
          together.
        </p>
      )}
      <Choice
        label="Rounds"
        value={config.rounds}
        onPick={(rounds) => onChange({ rounds })}
        options={[
          { id: 4, title: "4" },
          { id: 6, title: "6" },
          { id: 8, title: "8" },
        ]}
      />
      <Choice
        label="Pictures to choose from"
        value={config.choices}
        onPick={(choices) => onChange({ choices })}
        note="Little players always get 3, Juniors up to 4."
        options={[
          { id: 4, title: "4" },
          { id: 5, title: "5" },
          { id: 6, title: "6" },
        ]}
      />
    </div>
  );
}
