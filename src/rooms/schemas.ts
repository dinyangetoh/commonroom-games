import { z } from "zod";
import { REACTION_EMOJIS } from "@/game-core";

export const AgeGroupSchema = z.enum(["junior", "teen", "adult", "pro"]);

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

export const RoomCreateSchema = z.object({
  hostName: z.string().min(1).max(24),
  avatar: z.string().min(1).max(8).default("🦊"),
  ageGroup: AgeGroupSchema.default("adult"),
  preset: z.enum(["easy", "normal", "hard"]).default("normal"),
  setupType: z.enum(["phones", "tv", "remote"]).default("phones"),
  config: PartialConfigSchema.optional(),
});

export const RoomJoinSchema = z.object({
  code: z.string().min(3).max(8),
  name: z.string().min(1).max(24).optional(),
  avatar: z.string().min(1).max(8).optional(),
  ageGroup: AgeGroupSchema.optional(),
  playerToken: z.string().max(128).optional(),
  asTv: z.boolean().optional(),
});

export const AddSharedPlayerSchema = z.object({
  name: z.string().min(1).max(24),
  avatar: z.string().min(1).max(8).default("🐼"),
  ageGroup: AgeGroupSchema.default("junior"),
});

export const RoomUpdateConfigSchema = z.object({
  preset: z.enum(["easy", "normal", "hard", "custom"]).optional(),
  config: PartialConfigSchema,
});

export const GameSubmitSchema = z.object({
  word: z.string().min(1).max(12),
  playerId: z.string().optional(),
  lucky: z.boolean().optional(),
});

export const GamePlayerActionSchema = z.object({
  playerId: z.string().optional(),
});

export const PlayerKickSchema = z.object({
  playerId: z.string().min(1),
});

export const PlayerRenameSchema = z.object({
  playerId: z.string().min(1),
  name: z.string().min(1).max(24),
});

export const RoomLockSchema = z.object({
  locked: z.boolean(),
});

export const ReactionSchema = z.object({
  emoji: z.enum(REACTION_EMOJIS),
});

export const ChallengeResolveSchema = z.object({
  approve: z.boolean(),
});
