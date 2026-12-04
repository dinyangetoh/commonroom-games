import { z } from "zod";

/**
 * Everything we record. Nothing identifies a person: no names, no accounts. A device is a
 * random id kept on that device (`clientId`), a visit is one stretch of use (it ends after
 * a couple of minutes of inactivity), and a night is one game night (`sessionId`).
 */
export const EVENT_KINDS = [
  // ---- Visits (time in the app)
  /** A new visit started (with the device's type, OS, browser, screen, installed or not) */
  "visit_started",
  /** A page was opened */
  "page_view",
  /** Still here and active (every minute while in use), so time in the app can be measured */
  "visit_ping",
  /** The app was added to the home screen */
  "app_installed",
  // ---- Game nights (checkpoints)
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
  /** The night stopped without ending: everyone left, room idle, page closed, server restart */
  "session_dropped",
] as const;
export type EventKind = (typeof EVENT_KINDS)[number];

/** Kept for code that only deals with game-night checkpoints */
export const CHECKPOINTS = EVENT_KINDS;
export type Checkpoint = EventKind;

const Id = z.string().regex(/^[A-Za-z0-9_-]{6,64}$/);

export const AnalyticsEventSchema = z
  .object({
    id: z.string().uuid(),
    at: z.string().datetime(),
    kind: z.enum(EVENT_KINDS),
    /** One game night (a new one starts on "Play another game night") */
    sessionId: Id.optional(),
    /** One visit: a stretch of using the app, ended by a couple of minutes of inactivity */
    visitId: Id.optional(),
    /** The device: a random id kept on it (not a fingerprint) */
    clientId: Id.optional(),
    setup: z.enum(["local", "phones", "tv", "remote"]).optional(),
    roomCode: z.string().max(8).optional(),
    gameId: z.string().max(40).optional(),
    /** Small values only (counts, durations, game ids, age groups, device details) */
    data: z
      .record(z.union([z.string().max(160), z.number(), z.boolean(), z.array(z.string().max(40)).max(20)]))
      .default({}),
    /** "server" (online rooms) or "client" (sent from the browser) */
    source: z.enum(["server", "client"]).default("server"),
  })
  .refine((e) => e.sessionId || e.visitId, "An event belongs to a night or a visit.");
export type AnalyticsEvent = z.infer<typeof AnalyticsEventSchema>;
export type NewAnalyticsEvent = Omit<AnalyticsEvent, "id" | "at" | "source"> & { at?: string };

/** What a client may send: a small batch of its own events. */
export const ClientBatchSchema = z.object({ events: z.array(AnalyticsEventSchema).min(1).max(50) });
