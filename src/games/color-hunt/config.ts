import { z } from "zod";
import type { ConfigResult, Preset, PresetChoice } from "@/engine/types";

export const HUNT_COLOURS = ["red", "blue", "yellow", "green", "purple"] as const;
export const HUNT_SHAPES = ["circle", "square", "triangle", "star", "heart"] as const;
export type HuntColour = (typeof HUNT_COLOURS)[number];
export type HuntShape = (typeof HUNT_SHAPES)[number];

export const HuntConfigSchema = z.object({
  rounds: z.number().int().min(2).max(10),
  /** Grid side for Teens and up (Little 3, Junior 4) */
  grid: z.union([z.literal(4), z.literal(5)]),
  roundSeconds: z.number().int().min(8).max(40),
  revealSeconds: z.number().int().min(3).max(10),
  /** Combined rules ("BLUE TRIANGLES") for Teens and up */
  combined: z.boolean(),
  /** Swap colour rules for shape rules */
  colourBlind: z.boolean(),
  preset: z.enum(["easy", "normal", "hard", "custom"]),
});
export type HuntConfig = z.infer<typeof HuntConfigSchema>;

export const HUNT_PRESETS: Record<Preset, HuntConfig> = {
  easy: { rounds: 4, grid: 4, roundSeconds: 25, revealSeconds: 5, combined: false, colourBlind: false, preset: "easy" },
  normal: { rounds: 5, grid: 4, roundSeconds: 20, revealSeconds: 5, combined: true, colourBlind: false, preset: "normal" },
  hard: { rounds: 6, grid: 5, roundSeconds: 15, revealSeconds: 5, combined: true, colourBlind: false, preset: "hard" },
};

const Overrides = HuntConfigSchema.partial();

export function createHuntConfig(preset: Preset, overrides: unknown): ConfigResult<HuntConfig> {
  const parsed = Overrides.safeParse(overrides ?? {});
  if (!parsed.success) return { ok: false, error: "Invalid Color & Shape Hunt settings." };
  return { ok: true, config: { ...HUNT_PRESETS[preset], ...parsed.data } };
}

export function updateHuntConfig(current: HuntConfig, overrides: unknown, preset?: PresetChoice): ConfigResult<HuntConfig> {
  const parsed = Overrides.safeParse(overrides ?? {});
  if (!parsed.success) return { ok: false, error: "Invalid Color & Shape Hunt settings." };
  const base = preset && preset !== "custom" ? HUNT_PRESETS[preset] : current;
  return { ok: true, config: { ...base, ...parsed.data, preset: preset ?? (Object.keys(parsed.data).length ? "custom" : base.preset) } };
}
