"use client";

import { useState } from "react";
import {
  createConfigFromPreset,
  GAME_LENGTH_PRESETS,
  type DictLevel,
  type GameConfig,
  type GameMode,
  type PositionRule,
  type WordLength,
} from "@/games/wordshift/core";
import { ChevronDown, ChevronUp, Sliders } from "lucide-react";

interface ConfigPanelProps {
  config: GameConfig;
  onChange: (next: GameConfig, preset?: "easy" | "normal" | "hard" | "custom") => void;
  allowArena?: boolean;
  disabled?: boolean;
}

const MODES: Array<{ id: GameMode; name: string; tagline: string; badge: string }> = [
  { id: "classic", name: "Classic Relay", tagline: "Keep the chain going & score highest", badge: "6+" },
  { id: "target", name: "Target Ladder", tagline: "Reach the target word in fewest steps", badge: "Co-op / Race" },
  { id: "bomb", name: "Pass the Bomb", tagline: "Hidden fuse burns 45–90s · 3 lives", badge: "9+" },
  { id: "sprint", name: "Sprint", tagline: "60s each to build your own longest chain", badge: "Fast" },
  { id: "survival", name: "Survival", tagline: "Wrong try or timeout costs a life", badge: "10+" },
  { id: "fastest", name: "Fastest Fingers", tagline: "Arena: everyone races the same word", badge: "Up to 100" },
];

export function ConfigPanel({
  config,
  onChange,
  allowArena = true,
  disabled = false,
}: ConfigPanelProps) {
  const [showCustom, setShowCustom] = useState(config.preset === "custom");

  const visibleModes = allowArena ? MODES : MODES.filter((m) => m.id !== "fastest");

  const pickPreset = (preset: "easy" | "normal" | "hard") => {
    const fresh = createConfigFromPreset(preset, {
      mode: config.mode,
      coop: config.coop,
    });
    onChange(fresh, preset);
  };

  const updateField = <K extends keyof GameConfig>(key: K, value: GameConfig[K]) => {
    const next: GameConfig = { ...config, [key]: value, preset: "custom" };
    if (key === "mode") {
      if (value === "target") next.end = { kind: "target" };
      else if (value === "bomb" || value === "survival") next.end = { kind: "lastStanding" };
      else if (value === "sprint") {
        next.end = { kind: "time", value: 60 };
        next.turnSeconds = 60;
      } else if (value === "fastest") {
        next.playStyle = "arena";
        next.end = { kind: "words", value: 15 };
      } else if (next.end.kind !== "rounds" && next.end.kind !== "words") {
        next.end = { kind: "rounds", value: 6 };
      }
    }
    onChange(next, "custom");
  };

  return (
    <div className="space-y-5">
      {/* Presets */}
      <div>
        <label className="block text-xs font-extrabold uppercase tracking-wider text-muted mb-2">
          Difficulty Preset
        </label>
        <div className="grid grid-cols-3 gap-2">
          {(
            [
              { id: "easy", label: "Easy", desc: "60s · Kids · Unlimited hints" },
              { id: "normal", label: "Normal", desc: "30s · Everyday · 2 hints" },
              { id: "hard", label: "Hard", desc: "15s · 5L · Wild Shift · −2" },
            ] as const
          ).map((p) => {
            const active = config.preset === p.id;
            return (
              <button
                key={p.id}
                type="button"
                disabled={disabled}
                onClick={() => pickPreset(p.id)}
                className={`rounded-2xl border p-3 text-left transition ${
                  active
                    ? "border-ink bg-inverse text-on-accent shadow-sm"
                    : "border-track bg-card text-ink hover:border-track"
                } disabled:opacity-50`}
              >
                <div className="font-display font-bold text-base">{p.label}</div>
                <div className={`text-[11px] mt-0.5 ${active ? "text-on-inverse/75" : "text-muted"}`}>
                  {p.desc}
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Mode Picker */}
      <div>
        <label className="block text-xs font-extrabold uppercase tracking-wider text-muted mb-2">
          Game Mode
        </label>
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
          {visibleModes.map((m) => {
            const active = config.mode === m.id;
            return (
              <button
                key={m.id}
                type="button"
                disabled={disabled}
                onClick={() => updateField("mode", m.id)}
                className={`rounded-2xl border p-3 text-left transition ${
                  active
                    ? "border-a-ws bg-a-ws/12 text-ink"
                    : "border-track bg-card text-ink hover:border-track"
                } disabled:opacity-50`}
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="font-display font-bold text-sm">{m.name}</span>
                  <span
                    className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold ${
                      active ? "bg-a-ws text-on-accent" : "bg-chip text-muted"
                    }`}
                  >
                    {m.badge}
                  </span>
                </div>
                <p className="mt-1 text-[11px] text-muted leading-snug">{m.tagline}</p>
              </button>
            );
          })}
        </div>

        {config.mode === "target" && (
          <div className="mt-2.5 flex items-center gap-3 rounded-xl border border-track bg-page px-3.5 py-2.5">
            <input
              id="coop-toggle"
              type="checkbox"
              disabled={disabled}
              checked={Boolean(config.coop)}
              onChange={(e) => updateField("coop", e.target.checked)}
              className="h-4 w-4 accent-a-ooo"
            />
            <label htmlFor="coop-toggle" className="text-xs font-semibold text-ink">
              Co-op mode (family works together for 1–3 stars, nobody loses!)
            </label>
          </div>
        )}
      </div>

      {/* Game Length (for Classic / Arena) */}
      {(config.mode === "classic" || config.mode === "fastest") && (
        <div>
          <label className="block text-xs font-extrabold uppercase tracking-wider text-muted mb-2">
            Game Length
          </label>
          <div className="grid grid-cols-3 gap-2">
            {(["quick", "standard", "long"] as const).map((k) => {
              const item = GAME_LENGTH_PRESETS[k];
              const active =
                config.end.kind === item.end.kind && config.end.value === item.end.value;
              return (
                <button
                  key={k}
                  type="button"
                  disabled={disabled}
                  onClick={() => updateField("end", { ...item.end })}
                  className={`rounded-xl border px-3 py-2 text-left transition ${
                    active
                      ? "border-a-ooo bg-a-ooo/10 text-a-ooo"
                      : "border-track bg-card text-ink"
                  }`}
                >
                  <div className="font-bold text-xs">{item.label}</div>
                  <div className="text-[11px] opacity-75">{item.subtitle}</div>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Custom 8-Rule Settings Toggle */}
      <div className="rounded-2xl border border-track bg-page overflow-hidden">
        <button
          type="button"
          onClick={() => setShowCustom((v) => !v)}
          className="flex w-full items-center justify-between px-4 py-3 text-sm font-bold text-ink"
        >
          <span className="inline-flex items-center gap-2">
            <Sliders className="h-4 w-4 text-a-ws" />
            Custom Rules (Word Length, Position, Handicaps, Cards)
          </span>
          {showCustom ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
        </button>

        {showCustom && (
          <div className="border-t border-track bg-card p-4 grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
            {/* Word Length */}
            <div>
              <span className="font-bold text-muted block mb-1.5">Word length</span>
              <div className="flex gap-1.5">
                {([3, 4, 5, 6] as WordLength[]).map((len) => (
                  <button
                    key={len}
                    type="button"
                    disabled={disabled}
                    onClick={() => updateField("wordLength", len)}
                    className={`flex-1 rounded-xl py-2 font-display font-bold border ${
                      config.wordLength === len
                        ? "border-ink bg-inverse text-on-accent"
                        : "border-track bg-page text-ink"
                    }`}
                  >
                    {len}
                  </button>
                ))}
              </div>
            </div>

            {/* Letters changed */}
            <div>
              <span className="font-bold text-muted block mb-1.5">Letters changed</span>
              <div className="flex gap-1.5">
                {[
                  { val: 1 as const, label: "Exactly 1" },
                  { val: 2 as const, label: "1 or 2 (Wild Shift)" },
                ].map((opt) => (
                  <button
                    key={opt.val}
                    type="button"
                    disabled={disabled}
                    onClick={() => updateField("lettersPerTurn", opt.val)}
                    className={`flex-1 rounded-xl py-2 font-bold border ${
                      config.lettersPerTurn === opt.val
                        ? "border-ink bg-inverse text-on-accent"
                        : "border-track bg-page text-ink"
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Position rule */}
            <div>
              <span className="font-bold text-muted block mb-1.5">Allowed position</span>
              <select
                disabled={disabled}
                value={config.position}
                onChange={(e) => updateField("position", e.target.value as PositionRule)}
                className="w-full rounded-xl border border-track bg-page px-3 py-2 font-semibold text-ink"
              >
                <option value="any">Any position</option>
                <option value="first">First letter only</option>
                <option value="last">Last letter only</option>
                <option value="firstOrLast">First or last letter</option>
                <option value="notSameAsLast">Not same as last move</option>
              </select>
            </div>

            {/* Turn timer */}
            <div>
              <span className="font-bold text-muted block mb-1.5">Turn timer</span>
              <select
                disabled={disabled}
                value={config.turnSeconds === null ? "off" : String(config.turnSeconds)}
                onChange={(e) =>
                  updateField(
                    "turnSeconds",
                    e.target.value === "off" ? null : Number(e.target.value)
                  )
                }
                className="w-full rounded-xl border border-track bg-page px-3 py-2 font-semibold text-ink"
              >
                <option value="off">Off (relaxed)</option>
                <option value="60">60 seconds</option>
                <option value="30">30 seconds</option>
                <option value="20">20 seconds</option>
                <option value="15">15 seconds</option>
                <option value="10">10 seconds</option>
              </select>
            </div>

            {/* Dictionary */}
            <div>
              <span className="font-bold text-muted block mb-1.5">Dictionary</span>
              <select
                disabled={disabled}
                value={config.dictionary}
                onChange={(e) => updateField("dictionary", e.target.value as DictLevel)}
                className="w-full rounded-xl border border-track bg-page px-3 py-2 font-semibold text-ink"
              >
                <option value="kids">Kids (everyday words)</option>
                <option value="everyday">Everyday</option>
                <option value="full">Full (obscure words allowed)</option>
              </select>
            </div>

            {/* Chain option */}
            <div>
              <span className="font-bold text-muted block mb-1.5">Chain style</span>
              <select
                disabled={disabled}
                value={config.chainOption}
                onChange={(e) =>
                  updateField(
                    "chainOption",
                    e.target.value as GameConfig["chainOption"]
                  )
                }
                className="w-full rounded-xl border border-track bg-page px-3 py-2 font-semibold text-ink"
              >
                <option value="oneLongChain">One long chain</option>
                <option value="newWordEachRound">New word each round</option>
              </select>
            </div>

            {/* Toggles */}
            <label className="flex items-center gap-2 font-semibold text-ink">
              <input
                type="checkbox"
                disabled={disabled}
                checked={config.handicaps}
                onChange={(e) => updateField("handicaps", e.target.checked)}
                className="h-4 w-4 accent-a-ws"
              />
              Age-group handicaps (Junior ×2 time)
            </label>

            <label className="flex items-center gap-2 font-semibold text-ink">
              <input
                type="checkbox"
                disabled={disabled}
                checked={config.modifierCards}
                onChange={(e) => updateField("modifierCards", e.target.checked)}
                className="h-4 w-4 accent-a-ws"
              />
              Modifier cards every 3 rounds
            </label>
          </div>
        )}
      </div>
    </div>
  );
}
