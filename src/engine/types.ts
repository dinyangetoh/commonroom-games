/**
 * The game-agnostic contract between the Common Room engine and each game.
 *
 * The engine owns seats, devices, the room lifecycle, timers, pause, reconnects and host
 * controls. A game is a pure reducer behind `GameModule`; the engine never imports a game.
 * Games are handed to the engine through a `GameRegistry` (see `src/games/registry.server.ts`).
 */

/** "little" is 4–5. Games that have no Little mode map it to their youngest group. */
export type AgeGroup = "little" | "junior" | "teen" | "adult" | "pro";
export type SetupType = "phones" | "tv" | "remote";
export type Preset = "easy" | "normal" | "hard";
export type PresetChoice = Preset | "custom";

/** Accent token keys from the design hand-off (`src/ui-kit/tokens.ts`). */
export type GameAccent = "wordshift" | "odd-one-out" | "spot-the-missing" | "color-hunt" | "finish-the-doodle";

export type RoundPattern = "turns" | "simultaneous" | "showHideAnswer" | "createRevealAward";

export interface RoomPlayerSeat {
  id: string;
  token: string;
  name: string;
  avatar: string;
  ageGroup: AgeGroup;
  socketId: string | null;
  connected: boolean;
  disconnectedAt: number | null;
  isHost: boolean;
  /** Set when this player shares another player's phone (e.g. a young child) */
  sharedByPlayerId?: string;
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
  seats: readonly RoomPlayerSeat[];
  /** Whatever this game stored in room memory last time (undefined at first) */
  memory: unknown;
}

export interface ActionContext extends GameContext {
  /** Every seat the acting device controls (its own player plus anyone sharing the phone) */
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
  /** Apply untrusted overrides from the host in the lobby. */
  updateConfig(current: TConfig, overrides: unknown, preset?: PresetChoice): ConfigResult<TConfig>;

  create(config: TConfig, ctx: GameContext & { seed: number }): TState;
  /** A player action. `action` is untrusted and must be validated by the module. */
  onAction(state: TState, actorId: string, action: unknown, ctx: ActionContext): ModuleResult<TState>;
  /** A host command (e.g. accept a challenged word). `command` is untrusted. */
  onHost(state: TState, command: unknown, ctx: GameContext): ModuleResult<TState>;
  /** Called by the engine when `nextDeadline` passes. */
  onTimer(state: TState, ctx: GameContext): ModuleResult<TState>;
  nextDeadline(state: TState): number | null;

  /** What every screen may see. Must never contain hidden information (answers, fuses, seeds). */
  publicView(state: TState): TView;
  isFinished(state: TState): boolean;
  awards(state: TState): Award[];

  /** In turn-based games, the player whose turn it is (lets a shared phone act for them). */
  playerOnTurn?(state: TState): string | null;
  renamePlayer?(state: TState, playerId: string, name: string): TState;
  /** Shift clocks after a pause that started at `pausedAt`. */
  resume?(state: TState, pausedAt: number, now: number): TState;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type AnyGameModule = GameModule<any, any, any>;

export interface GameRegistry {
  get(gameId: string): AnyGameModule | undefined;
}

export type RoomPhase = "LOBBY" | "COUNTDOWN" | "PLAYING" | "GAME_OVER";

export interface PublicRoomPlayer {
  id: string;
  name: string;
  avatar: string;
  ageGroup: AgeGroup;
  connected: boolean;
  isHost: boolean;
  sharedByPlayerId?: string;
}

export interface RoomSnapshot<TConfig = unknown, TView = unknown> {
  code: string;
  gameId: string;
  phase: RoomPhase;
  locked: boolean;
  paused: boolean;
  countdownEndsAt: number | null;
  setupType: SetupType;
  config: TConfig;
  players: PublicRoomPlayer[];
  game: TView | null;
  awards: Award[];
  serverNow: number;
}

export type ActionResult = { ok: true } | { ok: false; reason: string; message: string };
