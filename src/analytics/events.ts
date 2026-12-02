import { z } from "zod";

/**
 * Game-night checkpoints. Together they show how far each night got and where people
 * gave up. Nothing here identifies a person: no names, no accounts, just an anonymous
 * random id per device (`clientId`) and age groups.
 */
export const CHECKPOINTS = [
  /** Opened "Start a game night" */
  "setup_started",
  /** A room (phones/TV) or a one-device night was opened */
  "session_created",
  "player_joined",
  "game_started",
  "intro_skipped",
  /** A round (or a turn's worth of progress) was completed */
  "round_reached",
  "game_finished",
  /** A game stopped before its end: by the host, by the night ending, or the room closing */
  "game_abandoned",
  /** The host ended the night properly (Tonight's Champions shown) */
  "session_ended",
  /** The night stopped without ending: the room expired or the one-device page closed */
  "session_dropped",
] as const;
export type Checkpoint = (typeof CHECKPOINTS)[number];

export const AnalyticsEventSchema = z.object({
  id: z.string().uuid(),
  at: z.string().datetime(),
  kind: z.enum(CHECKPOINTS),
  /** One game night (a new one starts on "Play another game night") */
  sessionId: z.string().min(6).max(64),
  setup: z.enum(["local", "phones", "tv", "remote"]).optional(),
  roomCode: z.string().max(8).optional(),
  /** Anonymous random id kept on the host's device, to count returning households */
  clientId: z.string().max(64).optional(),
  gameId: z.string().max(40).optional(),
  /** Small numbers and labels only (counts, durations, game ids, age groups) */
  data: z.record(z.union([z.string().max(80), z.number(), z.boolean(), z.array(z.string().max(40)).max(20)])).default({}),
  /** "server" (online rooms) or "client" (one-device play, sent from the browser) */
  source: z.enum(["server", "client"]).default("server"),
});
export type AnalyticsEvent = z.infer<typeof AnalyticsEventSchema>;
export type NewAnalyticsEvent = Omit<AnalyticsEvent, "id" | "at" | "source"> & { at?: string };

/** What a client may send: a small batch of its own events. */
export const ClientBatchSchema = z.object({ events: z.array(AnalyticsEventSchema).min(1).max(50) });
