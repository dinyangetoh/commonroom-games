import { z } from "zod";
import type { AgeGroup, ConfigResult, Preset, PresetChoice } from "@/engine/types";

export const OddOneOutConfigSchema = z.object({
  rounds: z.number().int().min(2).max(15),
  /** Pictures on the board (Little players see 3, Juniors up to 4) */
  choices: z.number().int().min(3).max(6),
  roundSeconds: z.number().int().min(10).max(40),
  /** The "Tell the room why!" moment after each reveal */
  revealSeconds: z.number().int().min(4).max(20),
  /** 1 concrete sets only … 3 includes abstract ones ("things that float") */
  level: z.number().int().min(1).max(3),
  preset: z.enum(["easy", "normal", "hard", "custom"]),
});
export type OddOneOutConfig = z.infer<typeof OddOneOutConfigSchema>;

export const ODD_ONE_OUT_PRESETS: Record<Preset, OddOneOutConfig> = {
  easy: { rounds: 6, choices: 4, roundSeconds: 25, revealSeconds: 10, level: 1, preset: "easy" },
  normal: { rounds: 8, choices: 4, roundSeconds: 20, revealSeconds: 10, level: 2, preset: "normal" },
  hard: { rounds: 8, choices: 6, roundSeconds: 15, revealSeconds: 10, level: 3, preset: "hard" },
};

/** Per-player knobs (brief §5.1): Little 3 choices and +10 s, Junior 4, Teen and up the full board. */
export function ageAdjust(config: OddOneOutConfig, age: AgeGroup): { choices: number; extraSeconds: number } {
  if (age === "little") return { choices: 3, extraSeconds: 10 };
  if (age === "junior") return { choices: Math.min(4, config.choices), extraSeconds: 0 };
  return { choices: config.choices, extraSeconds: 0 };
}

const Overrides = OddOneOutConfigSchema.partial();

export function createOddOneOutConfig(preset: Preset, overrides: unknown): ConfigResult<OddOneOutConfig> {
  const parsed = Overrides.safeParse(overrides ?? {});
  if (!parsed.success) return { ok: false, error: "Invalid Odd One Out settings." };
  return { ok: true, config: { ...ODD_ONE_OUT_PRESETS[preset], ...parsed.data } };
}

export function updateOddOneOutConfig(
  current: OddOneOutConfig,
  overrides: unknown,
  preset?: PresetChoice
): ConfigResult<OddOneOutConfig> {
  const parsed = Overrides.safeParse(overrides ?? {});
  if (!parsed.success) return { ok: false, error: "Invalid Odd One Out settings." };
  const base = preset && preset !== "custom" ? ODD_ONE_OUT_PRESETS[preset] : current;
  return { ok: true, config: { ...base, ...parsed.data, preset: preset ?? (Object.keys(parsed.data).length ? "custom" : base.preset) } };
}
