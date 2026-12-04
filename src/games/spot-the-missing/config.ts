import { z } from "zod";
import type { AgeGroup, ConfigResult, Preset, PresetChoice } from "@/engine/types";

export const SpotConfigSchema = z.object({
  rounds: z.number().int().min(2).max(12),
  /** Pictures in the scene */
  objects: z.number().int().min(4).max(10),
  /** How long the whole scene shows (shared, on the TV) */
  lookSeconds: z.number().int().min(3).max(15),
  answerSeconds: z.number().int().min(8).max(30),
  choices: z.number().int().min(3).max(6),
  revealSeconds: z.number().int().min(3).max(15),
  /**
   * One device only (with a TV everyone shares the scene):
   * "each" – everyone gets their own scene and sees the answer right after their go;
   * "same" – everyone looks at the same scene, then answers in turn;
   * "retry" – the same scene (rearranged) passes on until someone spots it.
   */
  deal: z.enum(["each", "same", "retry"]),
  preset: z.enum(["easy", "normal", "hard", "custom"]),
});
export type SpotConfig = z.infer<typeof SpotConfigSchema>;

export const SPOT_PRESETS: Record<Preset, SpotConfig> = {
  easy: { rounds: 5, objects: 5, lookSeconds: 10, answerSeconds: 20, choices: 4, revealSeconds: 6, deal: "each", preset: "easy" },
  normal: { rounds: 6, objects: 6, lookSeconds: 8, answerSeconds: 15, choices: 4, revealSeconds: 6, deal: "each", preset: "normal" },
  hard: { rounds: 6, objects: 8, lookSeconds: 5, answerSeconds: 12, choices: 6, revealSeconds: 6, deal: "each", preset: "hard" },
};

/** The scene is shared, so age changes only the choices (brief §5.2), plus a little more answer time for Little. */
export function ageAdjust(config: SpotConfig, age: AgeGroup): { choices: number; extraSeconds: number } {
  if (age === "little") return { choices: 3, extraSeconds: 5 };
  if (age === "junior") return { choices: Math.min(4, config.choices), extraSeconds: 0 };
  return { choices: config.choices, extraSeconds: 0 };
}

const Overrides = SpotConfigSchema.partial();

export function createSpotConfig(preset: Preset, overrides: unknown): ConfigResult<SpotConfig> {
  const parsed = Overrides.safeParse(overrides ?? {});
  if (!parsed.success) return { ok: false, error: "Invalid Spot the Missing Piece settings." };
  return { ok: true, config: { ...SPOT_PRESETS[preset], ...parsed.data } };
}

export function updateSpotConfig(current: SpotConfig, overrides: unknown, preset?: PresetChoice): ConfigResult<SpotConfig> {
  const parsed = Overrides.safeParse(overrides ?? {});
  if (!parsed.success) return { ok: false, error: "Invalid Spot the Missing Piece settings." };
  // The deal is a family choice, not a difficulty: keep it when the preset changes
  const base = preset && preset !== "custom" ? { ...SPOT_PRESETS[preset], deal: current.deal } : current;
  return { ok: true, config: { ...base, ...parsed.data, preset: preset ?? (Object.keys(parsed.data).length ? "custom" : base.preset) } };
}
