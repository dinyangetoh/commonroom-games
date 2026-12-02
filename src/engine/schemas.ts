import { z } from "zod";

/** Fixed reaction set: no free text between players. */
export const REACTION_EMOJIS = ["👏", "🔥", "😂", "🤯", "🎉", "💡"] as const;

export const AgeGroupSchema = z.enum(["little", "junior", "teen", "adult", "pro"]);
const PresetSchema = z.enum(["easy", "normal", "hard"]);

export const RoomCreateSchema = z.object({
  gameId: z.string().min(1).max(40).default("wordshift"),
  hostName: z.string().min(1).max(24),
  avatar: z.string().min(1).max(8).default("🦊"),
  ageGroup: AgeGroupSchema.default("adult"),
  preset: PresetSchema.default("normal"),
  setupType: z.enum(["phones", "tv", "remote"]).default("phones"),
  /** Game-specific overrides; validated by the game module */
  config: z.unknown().optional(),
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
  /** Game-specific overrides; validated by the game module */
  config: z.unknown(),
});

/** A player action; the payload is validated by the game module. */
export const GameActionSchema = z.object({
  playerId: z.string().max(64).optional(),
  action: z.object({ type: z.string().min(1).max(40) }).passthrough(),
});

/** A host command; the payload is validated by the game module. */
export const GameHostSchema = z.object({
  command: z.object({ type: z.string().min(1).max(40) }).passthrough(),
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
