/**
 * The game-agnostic contract between the Common Room engine and each game.
 *
 * The engine owns devices, players, the game-night lifecycle, timers, pause, handoffs,
 * reconnects, host controls and session scoring. A game is a pure reducer behind
 * `GameModule`; the engine never imports a game. Games reach the engine through a
 * `GameRegistry` (`src/games/registry.server.ts` online, `registry.local.ts` on one device).
 */

/** "little" is 4–5. Games that have no Little mode map it to their youngest group. */
export type AgeGroup = "little" | "junior" | "teen" | "adult" | "pro";
export const AGE_GROUPS: readonly AgeGroup[] = ["little", "junior", "teen", "adult", "pro"];
export const AGE_ORDER: Record<AgeGroup, number> = { little: 0, junior: 1, teen: 2, adult: 3, pro: 4 };

/** Where the family is playing (brief §3.2). "local" is one device passed round. */
export type SetupType = "local" | "phones" | "tv" | "remote";
export type RoomSetting = "indoor" | "outdoor" | "other";
export type RoomType = "living-room" | "kitchen" | "classroom" | "hangout" | "coffee-shop" | "outdoors" | "other";

export interface RoomTypeInfo {
  id: RoomType;
  label: string;
  /** Natural phrase used in room greetings ("Join the Living Room!") */
  placeName: string;
  icon: string;
  setting: RoomSetting;
}

export const ROOM_TYPES: readonly RoomTypeInfo[] = [
  { id: "living-room", label: "Living room", placeName: "the Living Room", icon: "🛋️", setting: "indoor" },
  { id: "kitchen", label: "Kitchen", placeName: "the Kitchen", icon: "🍽️", setting: "indoor" },
  { id: "classroom", label: "Classroom", placeName: "the Classroom", icon: "🏫", setting: "indoor" },
  { id: "hangout", label: "Hangout", placeName: "the Hangout", icon: "🎉", setting: "indoor" },
  { id: "coffee-shop", label: "Coffee shop", placeName: "the Coffee Shop", icon: "☕", setting: "outdoor" },
  { id: "outdoors", label: "Outdoors", placeName: "the Great Outdoors", icon: "🌳", setting: "outdoor" },
  { id: "other", label: "Other", placeName: "the Common Room", icon: "✨", setting: "other" },
] as const;

export const ROOM_TYPE_IDS = ["living-room", "kitchen", "classroom", "hangout", "coffee-shop", "outdoors", "other"] as const;

export function getRoomTypeInfo(id?: string | null): RoomTypeInfo | undefined {
  return ROOM_TYPES.find((r) => r.id === id);
}

export type Preset = "easy" | "normal" | "hard";
export type PresetChoice = Preset | "custom";
/** "solo" = everyone for themselves. Teams arrive with a later phase. */
export type ScoringStyle = "solo" | "coop";

/** Accent token keys from the design hand-off (`src/ui-kit/tokens.ts`). */
export type GameAccent = "wordshift" | "odd-one-out" | "spot-the-missing" | "color-hunt" | "finish-the-doodle";

export type RoundPattern = "turns" | "simultaneous" | "showHideAnswer" | "createRevealAward";

/** A helper sits with a player on their device: can point and talk, never taps, never scores. */
export type PlayerRole = "player" | "helper";

/** A screen connected to the room. Holds one or more players. */
export interface Device {
  id: string;
  /** Lets this device reconnect to its seats after a refresh or dropped connection */
  token: string;
  socketId: string | null;
  connected: boolean;
  disconnectedAt: number | null;
}

/** A person in the room for the whole game night. */
export interface RoomPlayer {
  id: string;
  deviceId: string;
  name: string;
  avatar: string;
  ageGroup: AgeGroup;
  isHost: boolean;
  /** Worked out for each game (see `assignRoles`) */
  role: PlayerRole;
}

/** What a game sees of each person in the room. */
export interface GameSeat {
  id: string;
  deviceId: string;
  name: string;
  avatar: string;
  ageGroup: AgeGroup;
  role: PlayerRole;
}

export interface Award {
  id: string;
  title: string;
  description: string;
  playerId: string;
  playerName: string;
  avatar: string;
  valueLabel: string;
}

/** 1 = first. Tied players share a rank (1, 1, 3…). Helpers are never placed. */
export interface Placement {
  playerId: string;
  rank: number;
}

/**
 * How the last go went, shown before the next player's turn ("Dad: GOLD +15").
 * `id` changes with every go so screens know when to show a new one.
 */
export interface TurnSummary {
  id: string;
  playerId: string;
  /** Big line: the word played, "Found 3 of 4", "Time ran out" */
  title: string;
  /** Shown as letter tiles when set (WordShift words) */
  tiles?: string;
  detail?: string;
  points: number | null;
  outcome: "good" | "miss";
}

/** Games emit their own event types; the engine only forwards them. */
export interface GameEventLike {
  type: string;
}

export type ModuleResult<TState> =
  | {
      ok: true;
      state: TState;
      events?: GameEventLike[];
      /** Replaces this game's room memory (data kept between games in the same room) */
      memory?: unknown;
    }
  | { ok: false; reason: string; message: string; state?: TState };

export type ConfigResult<TConfig> = { ok: true; config: TConfig } | { ok: false; error: string };

export interface GameContext {
  now: number;
  /** Everyone in the room this game, with their role. Only role "player" takes part. */
  seats: readonly GameSeat[];
  /** Whatever this game stored in room memory last time (undefined at first) */
  memory: unknown;
  scoring: ScoringStyle;
  /** One device ("local") turns everyone-at-once rounds into quick turns with handoffs */
  setupType: SetupType;
}

export interface ActionContext extends GameContext {
  /** Every player the acting device holds */
  controlledIds: readonly string[];
}

export interface GameModule<TConfig = unknown, TState = unknown, TView = unknown> {
  readonly id: string;
  readonly title: string;
  readonly accent: GameAccent;
  readonly minAge: AgeGroup;
  readonly pattern: RoundPattern;

  /** Build a config from a preset plus untrusted overrides from the client. */
  createConfig(preset: Preset, overrides: unknown): ConfigResult<TConfig>;
  /** Apply untrusted overrides from the host between games. */
  updateConfig(current: TConfig, overrides: unknown, preset?: PresetChoice): ConfigResult<TConfig>;

  create(config: TConfig, ctx: GameContext & { seed: number }): TState;
  /** A player action. `action` is untrusted and must be validated by the module. */
  onAction(state: TState, actorId: string, action: unknown, ctx: ActionContext): ModuleResult<TState>;
  /** A host command (e.g. accept a challenged word). `command` is untrusted. */
  onHost(state: TState, command: unknown, ctx: GameContext): ModuleResult<TState>;
  /** Called by the engine when `nextDeadline` passes. */
  onTimer(state: TState, ctx: GameContext): ModuleResult<TState>;
  nextDeadline(state: TState): number | null;

  /** What every screen may see (the TV). Must never contain hidden information (answers, fuses, seeds). */
  publicView(state: TState): TView;
  /**
   * What one device may see: its own players' choices, grids or drawings, never anyone's
   * answer before the reveal. Defaults to `publicView`.
   */
  playerView?(state: TState, playerIds: readonly string[], device: { isHost: boolean }): TView;
  isFinished(state: TState): boolean;
  /** Final placements of everyone with role "player"; the engine turns these into session points. */
  placements(state: TState): Placement[];
  awards(state: TState): Award[];

  /** How far the game has got, for checkpoints ("round 3 of 8"). `total` 0 when open-ended. */
  progress?(state: TState): { done: number; total: number } | null;
  /** How the last go went, shown before the next turn (handoff screen, turn card). */
  lastTurn?(state: TState): TurnSummary | null;
  /** In turn-based games, the player whose turn it is (drives shared phones and handoffs). */
  playerOnTurn?(state: TState): string | null;
  renamePlayer?(state: TState, playerId: string, name: string): TState;
  /** Shift clocks after a pause (or a one-device handoff) that started at `pausedAt`. */
  resume?(state: TState, pausedAt: number, now: number): TState;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type AnyGameModule = GameModule<any, any, any>;

export interface GameRegistry {
  get(gameId: string): AnyGameModule | undefined;
}

export type RoomPhase = "LOBBY" | "GAME_INTRO" | "PLAYING" | "GAME_OVER" | "BETWEEN_GAMES" | "SESSION_END";

export interface PublicRoomPlayer {
  id: string;
  deviceId: string;
  name: string;
  avatar: string;
  ageGroup: AgeGroup;
  isHost: boolean;
  role: PlayerRole;
  connected: boolean;
}

export interface PublicDevice {
  id: string;
  connected: boolean;
  playerIds: string[];
}

/** One finished game inside the session. */
export interface GameRecord {
  gameId: string;
  placements: Placement[];
  awards: Award[];
  /** Session points each player gained from this game */
  points: Record<string, number>;
}

export interface SessionSnapshot {
  playlist: string[];
  /** Index in `playlist` of the next game to play */
  nextIndex: number;
  difficulty: Preset;
  scoring: ScoringStyle;
  /** Tonight's Champions: session points so far */
  points: Record<string, number>;
  games: GameRecord[];
  /** Who answers on each shared device in everyone-at-once games */
  answerers: Record<string, string>;
}

export interface RoomSnapshot<TConfig = unknown, TView = unknown> {
  code: string;
  phase: RoomPhase;
  locked: boolean;
  /** New phones may join after the games have started (host setting) */
  lateJoiners: boolean;
  /** New phones can join right now (not locked, and games not started or late joiners allowed) */
  joinOpen: boolean;
  paused: boolean;
  /** One device: the player the device must be passed to before the clock restarts */
  handoffTo: string | null;
  /** This game night's unique id (analytics links a device's visit to the nights it joined) */
  sessionId: string;
  /** How the last go went (shown before the next turn) */
  lastTurn: TurnSummary | null;
  /** Phones and TV: the short pause after a go, before the next player's clock starts */
  interludeUntil: number | null;
  setupType: SetupType;
  /** Optional room context chosen on setup (Living room, Kitchen, Classroom…) */
  roomType?: RoomType;
  /** The game being played, or the one that will start next */
  gameId: string;
  config: TConfig;
  introEndsAt: number | null;
  players: PublicRoomPlayer[];
  devices: PublicDevice[];
  game: TView | null;
  /** Awards from the last finished game */
  awards: Award[];
  session: SessionSnapshot;
  serverNow: number;
}

/**
 * A game-night checkpoint for analytics (no names: counts, game ids and age groups only).
 * The server turns these into stored events; one-device play sends them from the browser.
 */
export interface RoomCheckpoint {
  kind:
    | "session_created"
    | "player_joined"
    | "game_started"
    | "intro_skipped"
    | "round_reached"
    | "game_finished"
    | "game_abandoned"
    | "session_ended"
    | "session_dropped";
  sessionId: string;
  setup: SetupType;
  roomCode?: string;
  clientId?: string;
  gameId?: string;
  data: Record<string, string | number | boolean | string[]>;
}

export type ActionResult = { ok: true } | { ok: false; reason: string; message: string };
export type HostResult = { ok: boolean; error?: string };
