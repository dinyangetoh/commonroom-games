import { z } from "zod";
import type { ConfigResult, Preset, PresetChoice } from "@/engine/types";
import { createConfigFromPreset, type GameConfig } from "./core";

/** Host-editable WordShift rules (untrusted input from the client). */
export const PartialConfigSchema = z
  .object({
    mode: z.enum(["classic", "target", "bomb", "sprint", "survival", "fastest"]).optional(),
    playStyle: z.enum(["circle", "duel", "team", "arena", "solo"]).optional(),
    preset: z.enum(["easy", "normal", "hard", "custom"]).optional(),
    wordLength: z.union([z.literal(3), z.literal(4), z.literal(5), z.literal(6)]).optional(),
    lettersPerTurn: z.union([z.literal(1), z.literal(2)]).optional(),
    position: z.enum(["any", "first", "last", "firstOrLast", "notSameAsLast"]).optional(),
    turnSeconds: z.number().int().min(5).max(180).nullable().optional(),
    triesPerTurn: z.number().int().min(1).max(10).nullable().optional(),
    hints: z.number().int().min(0).max(10).nullable().optional(),
    dictionary: z.enum(["kids", "everyday", "full"]).optional(),
    mistakePenalty: z.number().int().min(0).max(10).optional(),
    end: z
      .object({
        kind: z.enum(["rounds", "words", "time", "target", "lastStanding"]),
        value: z.number().int().min(1).max(3600).optional(),
      })
      .optional(),
    chainOption: z.enum(["oneLongChain", "newWordEachRound"]).optional(),
    handicaps: z.boolean().optional(),
    modifierCards: z.boolean().optional(),
    coop: z.boolean().optional(),
    targetWord: z.string().max(6).optional(),
    targetPar: z.number().int().min(1).max(20).optional(),
    startWord: z.string().max(6).optional(),
    allowedInputs: z.array(z.enum(["draw", "grid", "keyboard"])).min(1).optional(),
    graceWindowMs: z.number().int().min(500).max(5000).optional(),
    readAloud: z.boolean().optional(),
  })
  .strict();

export type PartialWordShiftConfig = z.infer<typeof PartialConfigSchema>;

/** Fastest Fingers is always an arena game; other modes never are. */
function normalize(config: GameConfig): GameConfig {
  const next = { ...config };
  if (next.mode === "fastest") {
    next.playStyle = "arena";
    if (next.end.kind !== "words") next.end = { kind: "words", value: 15 };
  } else if (next.playStyle === "arena") {
    next.playStyle = "circle";
  }
  return next;
}

export function createWordShiftConfig(preset: Preset, overrides: unknown): ConfigResult<GameConfig> {
  const parsed = PartialConfigSchema.safeParse(overrides ?? {});
  if (!parsed.success) return { ok: false, error: "Invalid rule configuration." };
  return { ok: true, config: createConfigFromPreset(preset, parsed.data as Partial<GameConfig>) };
}

export function updateWordShiftConfig(
  current: GameConfig,
  overrides: unknown,
  preset?: PresetChoice
): ConfigResult<GameConfig> {
  const parsed = PartialConfigSchema.safeParse(overrides ?? {});
  if (!parsed.success) return { ok: false, error: "Invalid rule configuration." };
  const partial = parsed.data as Partial<GameConfig>;
  const next =
    preset && preset !== "custom"
      ? createConfigFromPreset(preset, partial)
      : { ...current, ...partial, preset: preset ?? current.preset };
  return { ok: true, config: normalize(next) };
}
