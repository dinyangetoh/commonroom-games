import { z } from "zod";
import { ROOM_TYPE_IDS } from "./types";

/** Fixed reaction set: no free text between players. */
export const REACTION_EMOJIS = ["👏", "🔥", "😂", "🤯", "🎉", "💡"] as const;

export const AgeGroupSchema = z.enum(["little", "junior", "teen", "adult", "pro"]);
export const RoomTypeSchema = z.enum(ROOM_TYPE_IDS);
const PresetSchema = z.enum(["easy", "normal", "hard"]);

const GameIdSchema = z.string().min(1).max(40);

export const RoomCreateSchema = z.object({
  /** Tonight's games, in order */
  playlist: z.array(GameIdSchema).min(1).max(12).default(["wordshift"]),
  hostName: z.string().min(1).max(24),
  avatar: z.string().min(1).max(8).default("🦊"),
  ageGroup: AgeGroupSchema.default("adult"),
  difficulty: PresetSchema.default("normal"),
  setupType: z.enum(["phones", "tv", "remote"]).default("phones"),
  roomType: RoomTypeSchema.optional(),
  scoring: z.enum(["solo", "coop"]).default("solo"),
  /** Let new phones join after the games have started */
  lateJoiners: z.boolean().default(false),
  /** Game-specific overrides by game id; validated by each game module */
  configs: z.record(GameIdSchema, z.unknown()).optional(),
  /** Analytics: the night's id from the setup screen, and the host device's anonymous id */
  sessionId: z.string().regex(/^[A-Za-z0-9_-]{6,64}$/).optional(),
  clientId: z.string().regex(/^[A-Za-z0-9_-]{6,64}$/).optional(),
});

/** A night started on the TV: tonight's games (the first phone to join can change them) */
export const ScreenRoomSchema = z.object({
  playlist: z.array(GameIdSchema).min(1).max(12),
  roomType: RoomTypeSchema.optional(),
  lateJoiners: z.boolean().default(false),
  sessionId: z.string().regex(/^[A-Za-z0-9_-]{6,64}$/).optional(),
  clientId: z.string().regex(/^[A-Za-z0-9_-]{6,64}$/).optional(),
});

export const RoomJoinSchema = z.object({
  code: z.string().min(3).max(8),
  name: z.string().min(1).max(24).optional(),
  avatar: z.string().min(1).max(8).optional(),
  ageGroup: AgeGroupSchema.optional(),
  deviceToken: z.string().max(128).optional(),
  asTv: z.boolean().optional(),
  /** Analytics: this device's anonymous id */
  clientId: z.string().regex(/^[A-Za-z0-9_-]{6,64}$/).optional(),
});

export const AddPlayerSchema = z.object({
  name: z.string().min(1).max(24),
  avatar: z.string().min(1).max(8).default("🐼"),
  ageGroup: AgeGroupSchema.default("junior"),
});

export const SetPlaylistSchema = z.object({
  playlist: z.array(GameIdSchema).min(1).max(12),
});

export const SetAnswererSchema = z.object({
  deviceId: z.string().min(1).max(40),
  playerId: z.string().min(1).max(40),
});

export const StartGameSchema = z.object({
  gameId: GameIdSchema.optional(),
});

export const RoomUpdateConfigSchema = z.object({
  gameId: GameIdSchema.optional(),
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

export const LateJoinersSchema = z.object({ allow: z.boolean() });

export const RoomLockSchema = z.object({
  locked: z.boolean(),
});

export const ReactionSchema = z.object({
  emoji: z.enum(REACTION_EMOJIS),
});
