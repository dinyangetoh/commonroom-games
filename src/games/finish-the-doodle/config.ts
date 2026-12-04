import { z } from "zod";
import type { ConfigResult, Preset, PresetChoice } from "@/engine/types";

export const DoodleConfigSchema = z.object({
  drawSeconds: z.number().int().min(30).max(180),
  /** How long each drawing shows on the TV */
  gallerySeconds: z.number().int().min(3).max(15),
  awardSeconds: z.number().int().min(20).max(120),
  /** 1 simple outlines … 3 trickier ones */
  level: z.number().int().min(1).max(3),
  preset: z.enum(["easy", "normal", "hard", "custom"]),
});
export type DoodleConfig = z.infer<typeof DoodleConfigSchema>;

export const DOODLE_PRESETS: Record<Preset, DoodleConfig> = {
  easy: { drawSeconds: 90, gallerySeconds: 7, awardSeconds: 60, level: 1, preset: "easy" },
  normal: { drawSeconds: 75, gallerySeconds: 6, awardSeconds: 45, level: 2, preset: "normal" },
  hard: { drawSeconds: 60, gallerySeconds: 5, awardSeconds: 40, level: 3, preset: "hard" },
};

const Overrides = DoodleConfigSchema.partial();

export function createDoodleConfig(preset: Preset, overrides: unknown): ConfigResult<DoodleConfig> {
  const parsed = Overrides.safeParse(overrides ?? {});
  if (!parsed.success) return { ok: false, error: "Invalid Finish the Doodle settings." };
  return { ok: true, config: { ...DOODLE_PRESETS[preset], ...parsed.data } };
}

export function updateDoodleConfig(current: DoodleConfig, overrides: unknown, preset?: PresetChoice): ConfigResult<DoodleConfig> {
  const parsed = Overrides.safeParse(overrides ?? {});
  if (!parsed.success) return { ok: false, error: "Invalid Finish the Doodle settings." };
  const base = preset && preset !== "custom" ? DOODLE_PRESETS[preset] : current;
  return { ok: true, config: { ...base, ...parsed.data, preset: preset ?? (Object.keys(parsed.data).length ? "custom" : base.preset) } };
}
