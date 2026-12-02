"use client";

/** One row of big option buttons in a game's rules panel. */
export function SettingChoice<T extends string | number>({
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
