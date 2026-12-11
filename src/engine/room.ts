import { sanitizeNickname } from "@/lib/safety";
import { randomHex, randomInt, uuid } from "./random";
import { assignRoles, sessionPointsFor } from "./session";
import {
  getRoomTypeInfo,
  type ActionResult,
  type AgeGroup,
  type AnyGameModule,
  type Award,
  type Device,
  type GameContext,
  type GameEventLike,
  type GameRegistry,
  type GameSeat,
  type HostResult,
  type ModuleResult,
  type PresetChoice,
  type Preset,
  type RoomPhase,
  type RoomCheckpoint,
  type RoomPlayer,
  type RoomSnapshot,
  type RoomType,
  type ScoringStyle,
  type SessionSnapshot,
  type SetupType,
} from "./types";

export type { RoomPhase, RoomSnapshot, PublicRoomPlayer } from "./types";

export interface RoomCallbacks {
  /** The public view: the TV and anyone not seated */
  onStateChange: (snapshot: RoomSnapshot) => void;
  /** One device's own view (only what its players may see), sent to its socket */
  onDeviceState?: (socketId: string, snapshot: RoomSnapshot) => void;
  onGameEvents: (events: GameEventLike[]) => void;
  onReaction: (payload: { playerId: string; playerName: string; emoji: string; at: number }) => void;
  /** Game-night checkpoints for analytics */
  onCheckpoint?: (checkpoint: RoomCheckpoint) => void;
}

export interface RoomOptions {
  setupType: SetupType;
  /** Optional room context (Living room, Kitchen, Classroom…) */
  roomType?: RoomType;
  /** Suite-wide difficulty; each game applies its own preset */
  difficulty: Preset;
  /** Games to play tonight, in order (ids from the registry) */
  playlist: string[];
  scoring?: ScoringStyle;
  /** Already-validated configs, by game id. Games without one use their preset. */
  configs?: Record<string, unknown>;
  /** Analytics: the night's id (from the setup screen, so setup and play link up) */
  sessionId?: string;
  /** Analytics: anonymous random id of the host's device */
  clientId?: string;
  /** Let new phones join after the first game has started (between games). Off: the room closes. */
  lateJoiners?: boolean;
}

/** Why a new phone can't join right now */
export type JoinRefusal = "locked" | "closed" | "wait" | "full" | "name";

export interface NewPlayer {
  name?: string;
  avatar?: string;
  ageGroup?: AgeGroup;
}

const SEAT_HOLD_MS = 2 * 60 * 1000;
/** "How to play" before each game; the host can skip it */
export const INTRO_MS = 10_000;
const MAX_PLAYERS = 100;
const MAX_PLAYERS_PER_DEVICE = 3;
const MAX_PLAYERS_ONE_DEVICE = 12;
const MAX_PLAYLIST = 12;
/** After a go, everyone sees how it went before the next player's clock starts */
export const INTERLUDE_MS = 2500;
/** People may join (or add someone to their phone) only between games */
const JOINABLE: readonly RoomPhase[] = ["LOBBY", "GAME_OVER", "BETWEEN_GAMES"];

type Timer = ReturnType<typeof setTimeout>;

/**
 * One live room for a whole game night: devices and players, the lifecycle
 * (lobby → intro → playing → game over → between games → … → session end),
 * timers, pause, one-device handoffs, host controls and session points.
 *
 * It knows nothing about any particular game, and it runs the same on the server
 * (one per Socket.IO room) and in the browser (one-device play, see `local-room.ts`).
 */
export class Room {
  readonly code: string;
  readonly createdAt: number;
  readonly setupType: SetupType;
  readonly roomType?: RoomType;
  lastActivityAt: number;
  phase: RoomPhase = "LOBBY";
  locked = false;
  /** New phones may join after the games have started */
  lateJoiners: boolean;
  /** The first game of this night has started */
  private nightStarted = false;
  paused = false;
  /** One device: who the device must be passed to before the clock restarts */
  handoffTo: string | null = null;
  devices: Device[] = [];
  players: RoomPlayer[] = [];
  gameId: string;
  module: AnyGameModule;
  gameState: unknown = null;
  awards: Award[] = [];
  introEndsAt: number | null = null;
  session: SessionSnapshot;

  private readonly games: GameRegistry;
  private readonly callbacks: RoomCallbacks;
  private configs = new Map<string, unknown>();
  /** Data each game keeps between games in this room (e.g. WordShift's approved words) */
  private memory = new Map<string, unknown>();
  private activeTimer: Timer | null = null;
  private introTimer: Timer | null = null;
  /** When the clocks stopped, for a pause or a handoff */
  private stoppedAt: number | null = null;
  private lastPlayerOnTurn: string | null = null;
  /** The pause between turns on phones and TV (see `checkInterlude`) */
  interludeUntil: number | null = null;
  private interludeTimer: Timer | null = null;
  private lastTurnSeen: string | null = null;
  /** Analytics */
  sessionId: string;
  private readonly clientId?: string;
  private announced = false;
  private sessionStartedAt = Date.now();
  private gameStartedAt = 0;
  private lastProgressDone = -1;

  constructor(code: string, games: GameRegistry, options: RoomOptions, callbacks: RoomCallbacks) {
    const first = options.playlist[0];
    const module = first ? games.get(first) : undefined;
    if (!module) throw new Error("A room needs at least one installed game.");

    this.code = code;
    this.games = games;
    this.callbacks = callbacks;
    this.setupType = options.setupType;
    this.roomType = options.roomType;
    this.gameId = first;
    this.module = module;
    for (const [id, config] of Object.entries(options.configs ?? {})) this.configs.set(id, config);
    this.session = {
      playlist: [...options.playlist],
      nextIndex: 0,
      difficulty: options.difficulty,
      scoring: options.scoring ?? "solo",
      points: {},
      games: [],
      answerers: {},
    };
    this.createdAt = Date.now();
    this.lastActivityAt = this.createdAt;
    this.sessionId = options.sessionId ?? uuid();
    this.clientId = options.clientId;
    this.lateJoiners = options.lateJoiners ?? false;
  }

  // ---------- Checkpoints (analytics) ----------

  private checkpoint(kind: RoomCheckpoint["kind"], data: RoomCheckpoint["data"] = {}, gameId?: string) {
    this.callbacks.onCheckpoint?.({
      kind,
      sessionId: this.sessionId,
      setup: this.setupType,
      roomCode: this.setupType === "local" ? undefined : this.code,
      clientId: this.clientId,
      gameId,
      data,
    });
  }

  /** The night is open (call once the host, or everyone on one device, is in). */
  announce() {
    if (this.announced) return;
    this.announced = true;
    this.sessionStartedAt = Date.now();
    const roomInfo = getRoomTypeInfo(this.roomType);
    this.checkpoint("session_created", {
      players: this.players.length,
      ages: this.players.map((p) => p.ageGroup),
      playlist: this.session.playlist,
      difficulty: this.session.difficulty,
      scoring: this.session.scoring,
      ...(roomInfo ? { roomType: roomInfo.id, setting: roomInfo.setting } : {}),
    });
  }

  private progressNow(): { done: number; total: number } {
    return (this.gameState !== null && this.module.progress?.(this.gameState)) || { done: 0, total: 0 };
  }

  private gameNumber() {
    return this.session.games.length + 1;
  }

  /** A game stopped before its end (host stopped it, the night ended, or the room closed). */
  private recordAbandon(by: string) {
    if (this.phase !== "PLAYING" && this.phase !== "GAME_INTRO") return;
    const { done, total } = this.progressNow();
    this.checkpoint("game_abandoned", { by, done, total, gameNumber: this.gameNumber(), durationMs: Date.now() - this.gameStartedAt }, this.gameId);
  }

  /** The night stopped without being ended (room expired, page closed, server restarting). */
  drop(reason: string) {
    if (!this.announced || this.phase === "SESSION_END") return;
    this.recordAbandon(reason);
    this.checkpoint("session_dropped", {
      reason,
      lastPhase: this.phase,
      gamesPlayed: this.session.games.length,
      durationMs: Date.now() - this.sessionStartedAt,
    });
    this.announced = false;
  }

  touch() {
    this.lastActivityAt = Date.now();
  }

  // ---------- Devices and players ----------

  deviceBySocket(socketId: string): Device | undefined {
    return this.devices.find((d) => d.socketId === socketId);
  }

  playersOn(deviceId: string): RoomPlayer[] {
    return this.players.filter((p) => p.deviceId === deviceId);
  }

  /** Every player the device on this socket holds */
  controlledBy(socketId: string): RoomPlayer[] {
    const device = this.deviceBySocket(socketId);
    return device ? this.playersOn(device.id) : [];
  }

  getHost(): RoomPlayer | undefined {
    return this.players.find((p) => p.isHost);
  }

  isHostSocket(socketId: string): boolean {
    const host = this.getHost();
    if (!host) return false;
    return this.devices.find((d) => d.id === host.deviceId)?.socketId === socketId;
  }

  /**
   * A device joins with its first player, or reconnects with its token.
   * If the socket already has a device, the player is added to it.
   */
  joinPlayer(
    params: NewPlayer & { socketId: string; deviceToken?: string; clientId?: string }
  ): { ok: true; player: RoomPlayer; device: Device; reconnected: boolean } | { ok: false; error: string; reason?: JoinRefusal } {
    this.touch();

    if (params.deviceToken) {
      const device = this.devices.find((d) => d.token === params.deviceToken);
      const first = device ? this.playersOn(device.id)[0] : undefined;
      if (device && first) {
        device.socketId = params.socketId;
        device.connected = true;
        device.disconnectedAt = null;
        this.broadcast();
        return { ok: true, player: first, device, reconnected: true };
      }
    }

    if (this.deviceBySocket(params.socketId)) {
      const added = this.addPlayer(params.socketId, params);
      if (!added.ok) return added;
      const device = this.deviceBySocket(params.socketId)!;
      return { ok: true, player: added.player, device, reconnected: false };
    }

    const check = this.canAddPlayer();
    if (!check.ok) return check;
    const nameCheck = sanitizeNickname(params.name ?? "");
    if (!nameCheck.ok) return { ok: false, error: nameCheck.error };

    const device: Device = {
      id: `d_${randomHex(5)}`,
      token: randomHex(16),
      socketId: params.socketId,
      connected: true,
      disconnectedAt: null,
    };
    const player = this.newPlayer(device.id, nameCheck.name, params);
    this.devices.push(device);
    this.players.push(player);
    if (this.announced) {
      this.checkpoint("player_joined", { ageGroup: player.ageGroup, phase: this.phase, sameScreen: false, deviceId: params.clientId ?? "" });
    }
    this.broadcast();
    return { ok: true, player, device, reconnected: false };
  }

  /** "Add another player on this phone" */
  addPlayer(socketId: string, params: NewPlayer): { ok: true; player: RoomPlayer } | { ok: false; error: string } {
    this.touch();
    const device = this.deviceBySocket(socketId);
    if (!device) return { ok: false, error: "Join the room first." };
    if (!JOINABLE.includes(this.phase)) {
      return { ok: false, error: "Players can be added between games." };
    }
    const max = this.setupType === "local" ? MAX_PLAYERS_ONE_DEVICE : MAX_PLAYERS_PER_DEVICE;
    if (this.playersOn(device.id).length >= max) {
      return { ok: false, error: `Up to ${max} players can share one screen.` };
    }
    if (this.players.length >= MAX_PLAYERS) return { ok: false, error: `The room is full (${MAX_PLAYERS} players).` };

    const nameCheck = sanitizeNickname(params.name ?? "");
    if (!nameCheck.ok) return { ok: false, error: nameCheck.error };
    const player = this.newPlayer(device.id, nameCheck.name, params);
    this.players.push(player);
    if (this.announced) this.checkpoint("player_joined", { ageGroup: player.ageGroup, phase: this.phase, sameScreen: true });
    this.broadcast();
    return { ok: true, player };
  }

  /** New phones can join: not locked, and either the games haven't started or late joiners are allowed */
  get joinOpen(): boolean {
    return !this.locked && (!this.nightStarted || this.lateJoiners);
  }

  private canAddPlayer(): { ok: true } | { ok: false; error: string; reason: JoinRefusal } {
    if (this.locked) return { ok: false, reason: "locked", error: "This room has been locked by the host." };
    if (this.nightStarted && !this.lateJoiners) {
      return { ok: false, reason: "closed", error: "The games have started, so this room is closed to new players. The host can let late arrivals in." };
    }
    if (!JOINABLE.includes(this.phase)) {
      return { ok: false, reason: "wait", error: "A game is on right now. You'll join as soon as it finishes." };
    }
    if (this.players.length >= MAX_PLAYERS) return { ok: false, reason: "full", error: `The room is full (${MAX_PLAYERS} players).` };
    return { ok: true };
  }

  private newPlayer(deviceId: string, name: string, params: NewPlayer): RoomPlayer {
    return {
      id: `p_${randomHex(5)}`,
      deviceId,
      name,
      avatar: params.avatar ?? "🦊",
      ageGroup: params.ageGroup ?? "adult",
      isHost: this.players.length === 0,
      role: "player",
    };
  }

  handleDisconnect(socketId: string) {
    const device = this.deviceBySocket(socketId);
    if (!device) return;
    device.connected = false;
    device.disconnectedAt = Date.now();
    device.socketId = null;

    // Host migration: hand host controls to a player on the next connected device
    const host = this.getHost();
    if (host?.deviceId === device.id) {
      const nextDevice = this.devices.find((d) => d.connected);
      const nextHost = nextDevice ? this.playersOn(nextDevice.id)[0] : undefined;
      if (nextHost) {
        host.isHost = false;
        nextHost.isHost = true;
      }
    }
    this.broadcast();
  }

  /** TVs and laptops showing the room (they hold no players) */
  private screens = new Set<string>();
  private screensLeftAt: number | null = null;

  attachScreen(socketId: string) {
    this.screens.add(socketId);
    this.screensLeftAt = null;
  }

  detachScreen(socketId: string) {
    if (this.screens.delete(socketId) && this.screens.size === 0) this.screensLeftAt = Date.now();
  }

  /** When the last connected phone or screen left (null while anyone is connected). */
  everyoneLeftSince(): number | null {
    if (this.screens.size > 0 || this.devices.some((d) => d.connected)) return null;
    const times = [this.createdAt, ...this.devices.map((d) => d.disconnectedAt ?? this.createdAt)];
    if (this.screensLeftAt !== null) times.push(this.screensLeftAt);
    return Math.max(...times);
  }

  pruneExpiredSeats(now = Date.now()) {
    if (this.phase !== "LOBBY") return;
    const expired = new Set(
      this.devices
        .filter((d) => !d.connected && d.disconnectedAt !== null && now - d.disconnectedAt >= SEAT_HOLD_MS)
        .map((d) => d.id)
    );
    if (expired.size === 0) return;
    this.devices = this.devices.filter((d) => !expired.has(d.id));
    this.players = this.players.filter((p) => !expired.has(p.deviceId));
    this.ensureHost();
    this.broadcast();
  }

  private ensureHost() {
    if (this.players.length === 0 || this.getHost()) return;
    const connected = this.devices.find((d) => d.connected);
    const next = (connected && this.playersOn(connected.id)[0]) ?? this.players[0];
    next.isHost = true;
  }

  // ---------- Host controls ----------

  private requireHost(socketId: string, action: string): HostResult | null {
    return this.isHostSocket(socketId) ? null : { ok: false, error: `Only the host can ${action}.` };
  }

  setLocked(socketId: string, locked: boolean): HostResult {
    const denied = this.requireHost(socketId, "lock the room");
    if (denied) return denied;
    this.locked = locked;
    this.broadcast();
    return { ok: true };
  }

  /** Whether new phones may join once the games have started */
  setLateJoiners(socketId: string, allow: boolean): HostResult {
    const denied = this.requireHost(socketId, "change who can join");
    if (denied) return denied;
    this.lateJoiners = allow;
    this.broadcast();
    return { ok: true };
  }

  kickPlayer(socketId: string, playerId: string): HostResult {
    const denied = this.requireHost(socketId, "remove players");
    if (denied) return denied;
    const target = this.players.find((p) => p.id === playerId);
    if (!target) return { ok: false, error: "Player not found." };
    if (target.isHost) return { ok: false, error: "The host can't remove themselves." };
    this.players = this.players.filter((p) => p.id !== playerId);
    if (this.playersOn(target.deviceId).length === 0) {
      this.devices = this.devices.filter((d) => d.id !== target.deviceId);
    }
    this.broadcast();
    return { ok: true };
  }

  renamePlayer(socketId: string, playerId: string, newName: string): HostResult {
    const denied = this.requireHost(socketId, "rename players");
    if (denied) return denied;
    const check = sanitizeNickname(newName);
    if (!check.ok) return { ok: false, error: check.error };
    const player = this.players.find((p) => p.id === playerId);
    if (!player) return { ok: false, error: "Player not found." };
    player.name = check.name;
    if (this.gameState !== null && this.module.renamePlayer) {
      this.gameState = this.module.renamePlayer(this.gameState, playerId, check.name);
    }
    this.broadcast();
    return { ok: true };
  }

  /** The config the given game will use (its preset at tonight's difficulty unless changed). */
  configFor(gameId: string): unknown {
    if (this.configs.has(gameId)) return this.configs.get(gameId);
    const module = this.games.get(gameId);
    if (!module) return null;
    const res = module.createConfig(this.session.difficulty, {});
    if (!res.ok) return null;
    this.configs.set(gameId, res.config);
    return res.config;
  }

  updateConfig(socketId: string, overrides: unknown, preset?: PresetChoice, gameId = this.gameId): HostResult {
    this.touch();
    const denied = this.requireHost(socketId, "change the rules");
    if (denied) return denied;
    if (!JOINABLE.includes(this.phase)) return { ok: false, error: "Rules can only change between games." };
    const module = this.games.get(gameId);
    if (!module) return { ok: false, error: "That game isn't available." };

    const res = module.updateConfig(this.configFor(gameId), overrides, preset);
    if (!res.ok) return { ok: false, error: res.error };
    this.configs.set(gameId, res.config);
    this.broadcast();
    return { ok: true };
  }

  setPlaylist(socketId: string, playlist: string[]): HostResult {
    const denied = this.requireHost(socketId, "choose the games");
    if (denied) return denied;
    if (this.phase === "GAME_INTRO" || this.phase === "PLAYING") {
      return { ok: false, error: "Change the games between games." };
    }
    if (playlist.length === 0 || playlist.length > MAX_PLAYLIST || playlist.some((id) => !this.games.get(id))) {
      return { ok: false, error: "Pick between 1 and 12 installed games." };
    }
    this.session.playlist = [...playlist];
    this.session.nextIndex = 0;
    if (this.phase !== "GAME_OVER") this.selectGame(playlist[0]);
    this.broadcast();
    return { ok: true };
  }

  /** Who answers for a shared device in everyone-at-once games ("Who's helping?"). */
  setAnswerer(socketId: string, deviceId: string, playerId: string): HostResult {
    const denied = this.requireHost(socketId, "choose who answers");
    if (denied) return denied;
    if (!this.playersOn(deviceId).some((p) => p.id === playerId)) {
      return { ok: false, error: "That player isn't on that screen." };
    }
    this.session.answerers[deviceId] = playerId;
    this.broadcast();
    return { ok: true };
  }

  private selectGame(gameId: string) {
    const module = this.games.get(gameId);
    if (!module) return;
    this.gameId = gameId;
    this.module = module;
  }

  // ---------- Lifecycle ----------

  /**
   * Starts a game: the next one in the playlist, or `gameId` ("Pick a different game",
   * "Play again"). Shows the 10-second intro first.
   */
  startGame(socketId: string, gameId?: string): HostResult {
    this.touch();
    const denied = this.requireHost(socketId, "start a game");
    if (denied) return denied;
    if (!JOINABLE.includes(this.phase)) return { ok: false, error: "A game is already running." };

    const upNext = this.session.playlist[this.session.nextIndex];
    const id = gameId ?? upNext ?? this.gameId;
    const module = this.games.get(id);
    if (!module) return { ok: false, error: "That game isn't available." };
    if (this.configFor(id) === null) return { ok: false, error: "That game's settings aren't valid." };

    const roles = assignRoles(this.players, module, this.setupType, this.session.answerers);
    if (!this.players.some((p) => roles[p.id] === "player")) {
      return { ok: false, error: "Nobody can play this game yet." };
    }
    for (const p of this.players) p.role = roles[p.id];
    if (id === upNext) this.session.nextIndex += 1;

    this.clearTimers();
    this.selectGame(id);
    this.gameState = null;
    this.awards = [];
    this.paused = false;
    this.handoffTo = null;
    this.stoppedAt = null;
    this.phase = "GAME_INTRO";
    // From now on the room is closed to new phones, unless late joiners are allowed
    this.nightStarted = true;
    this.gameStartedAt = Date.now();
    this.lastProgressDone = -1;
    this.checkpoint(
      "game_started",
      {
        gameNumber: this.gameNumber(),
        players: this.players.filter((p) => p.role === "player").length,
        helpers: this.players.filter((p) => p.role === "helper").length,
        ages: this.players.filter((p) => p.role === "player").map((p) => p.ageGroup),
      },
      id
    );
    this.introEndsAt = Date.now() + INTRO_MS;
    this.introTimer = setTimeout(() => this.beginPlay(), INTRO_MS);
    this.broadcast();
    return { ok: true };
  }

  skipIntro(socketId: string): HostResult {
    const denied = this.requireHost(socketId, "skip the intro");
    if (denied) return denied;
    if (this.phase !== "GAME_INTRO") return { ok: false, error: "There's no intro showing." };
    this.checkpoint("intro_skipped", {}, this.gameId);
    this.beginPlay();
    return { ok: true };
  }

  private beginPlay() {
    if (this.phase !== "GAME_INTRO") return;
    this.clearTimers();
    this.clearInterlude();
    this.introEndsAt = null;
    this.lastPlayerOnTurn = null;
    this.lastTurnSeen = null;
    this.gameState = this.module.create(this.configFor(this.gameId), {
      ...this.context(),
      seed: randomInt(1, 1_000_000_000),
    });
    this.phase = "PLAYING";
    // One device: whoever started the game is holding it, so the first player needs no "Pass to…"
    if (this.setupType === "local" && this.module.playerOnTurn) {
      this.lastPlayerOnTurn = this.module.playerOnTurn(this.gameState);
    }
    this.afterChange();
  }

  /** GAME_OVER → BETWEEN_GAMES: show Tonight's Champions. */
  showChampions(socketId: string): HostResult {
    const denied = this.requireHost(socketId, "move on");
    if (denied) return denied;
    if (this.phase !== "GAME_OVER") return { ok: false, error: "The game isn't over yet." };
    this.phase = "BETWEEN_GAMES";
    this.gameState = null;
    const upNext = this.session.playlist[this.session.nextIndex];
    if (upNext) this.selectGame(upNext);
    this.broadcast();
    return { ok: true };
  }

  /** Stops the current game without scoring it. */
  abandonGame(socketId: string): HostResult {
    const denied = this.requireHost(socketId, "stop the game");
    if (denied) return denied;
    if (this.phase !== "GAME_INTRO" && this.phase !== "PLAYING") return { ok: false, error: "No game is running." };
    this.recordAbandon("host");
    this.clearTimers();
    this.resetGameClock();
    this.gameState = null;
    this.phase = this.session.games.length > 0 ? "BETWEEN_GAMES" : "LOBBY";
    this.broadcast();
    return { ok: true };
  }

  endSession(socketId: string): HostResult {
    const denied = this.requireHost(socketId, "end the game night");
    if (denied) return denied;
    if (this.phase === "SESSION_END") return { ok: true };
    this.recordAbandon("night_ended");
    this.checkpoint("session_ended", { gamesPlayed: this.session.games.length, durationMs: Date.now() - this.sessionStartedAt });
    this.announced = false;
    this.clearTimers();
    this.resetGameClock();
    this.gameState = null;
    this.phase = "SESSION_END";
    this.broadcast();
    return { ok: true };
  }

  /** After the session ends: same people, fresh scores, back to the lobby. */
  newSession(socketId: string): HostResult {
    const denied = this.requireHost(socketId, "start a new game night");
    if (denied) return denied;
    if (this.phase !== "SESSION_END") return { ok: false, error: "Finish this game night first." };
    this.session = { ...this.session, nextIndex: 0, points: {}, games: [] };
    this.awards = [];
    this.selectGame(this.session.playlist[0]);
    this.phase = "LOBBY";
    // A new night: open for joining again
    this.nightStarted = false;
    this.sessionId = uuid();
    this.announce();
    this.broadcast();
    return { ok: true };
  }

  private resetGameClock() {
    this.clearInterlude();
    this.lastTurnSeen = null;
    this.paused = false;
    this.handoffTo = null;
    this.stoppedAt = null;
    this.introEndsAt = null;
  }

  pauseGame(socketId: string): HostResult {
    const denied = this.requireHost(socketId, "pause");
    if (denied) return denied;
    if (this.phase !== "PLAYING" || this.paused || this.gameState === null) {
      return { ok: false, error: "The game isn't running." };
    }
    this.paused = true;
    this.stoppedAt ??= Date.now();
    this.clearTimers();
    this.broadcast();
    return { ok: true };
  }

  resumeGame(socketId: string): HostResult {
    const denied = this.requireHost(socketId, "resume");
    if (denied) return denied;
    if (this.phase !== "PLAYING" || !this.paused || this.gameState === null) {
      return { ok: false, error: "The game isn't paused." };
    }
    this.paused = false;
    this.restartClocks();
    this.broadcast();
    return { ok: true };
  }

  /** One device: the player the device was passed to taps "I'm ready!". */
  ready(socketId: string): HostResult {
    if (!this.handoffTo) return { ok: false, error: "Nobody is waiting." };
    if (!this.controlledBy(socketId).some((p) => p.id === this.handoffTo)) {
      return { ok: false, error: "Pass the device first." };
    }
    this.handoffTo = null;
    this.restartClocks();
    this.broadcast();
    return { ok: true };
  }

  private restartClocks() {
    if (this.paused || this.handoffTo || this.interludeUntil || this.gameState === null) return;
    if (this.stoppedAt !== null && this.module.resume) {
      this.gameState = this.module.resume(this.gameState, this.stoppedAt, Date.now());
    }
    this.stoppedAt = null;
    this.scheduleNextDeadline();
  }

  // ---------- Playing ----------

  /** Works out which player a device is acting for. Helpers never act. */
  private resolveActorId(socketId: string, requestedPlayerId?: string): string | null {
    const playing = this.controlledBy(socketId).filter((p) => p.role === "player");
    if (playing.length === 0) return null;
    if (requestedPlayerId) return playing.find((p) => p.id === requestedPlayerId)?.id ?? null;
    if (this.gameState !== null && this.module.playerOnTurn) {
      const onTurn = this.module.playerOnTurn(this.gameState);
      const match = playing.find((p) => p.id === onTurn);
      if (match) return match.id;
    }
    return playing[0].id;
  }

  /** A player action from a device. The game validates the action itself. */
  playerAction(socketId: string, action: unknown, requestedPlayerId?: string): ActionResult {
    this.touch();
    if (this.phase !== "PLAYING" || this.paused || this.gameState === null) {
      return { ok: false, reason: "gameFinished", message: "The game isn't active right now." };
    }
    if (this.handoffTo) {
      const name = this.players.find((p) => p.id === this.handoffTo)?.name ?? "the next player";
      return { ok: false, reason: "handoff", message: `Pass the device to ${name} first.` };
    }
    if (this.interludeUntil) {
      return { ok: false, reason: "interlude", message: "Next turn starting…" };
    }
    const actorId = this.resolveActorId(socketId, requestedPlayerId);
    if (!actorId) {
      return { ok: false, reason: "notYourTurn", message: "You're helping this game, so you can't answer." };
    }
    const controlledIds = this.controlledBy(socketId).map((p) => p.id);
    return this.apply(this.module.onAction(this.gameState, actorId, action, { ...this.context(), controlledIds }));
  }

  /** A host command (e.g. approve a challenged word). */
  hostCommand(socketId: string, command: unknown): ActionResult {
    this.touch();
    if (!this.isHostSocket(socketId)) return { ok: false, reason: "notHost", message: "Only the host can do that." };
    if (this.phase !== "PLAYING" || this.gameState === null) {
      return { ok: false, reason: "gameFinished", message: "The game isn't active right now." };
    }
    return this.apply(this.module.onHost(this.gameState, command, this.context()));
  }

  sendReaction(socketId: string, emoji: string) {
    const player = this.controlledBy(socketId)[0];
    if (!player) return;
    this.callbacks.onReaction({ playerId: player.id, playerName: player.name, emoji, at: Date.now() });
  }

  private seats(): GameSeat[] {
    return this.players.map(({ id, deviceId, name, avatar, ageGroup, role }) => ({
      id,
      deviceId,
      name,
      avatar,
      ageGroup,
      role,
    }));
  }

  private context(): GameContext {
    return {
      now: Date.now(),
      seats: this.seats(),
      memory: this.memory.get(this.gameId),
      scoring: this.session.scoring,
      setupType: this.setupType,
    };
  }

  private apply(res: ModuleResult<unknown>): ActionResult {
    if (!res.ok) {
      // A rejected move can still change state (e.g. a player runs out of tries)
      if (res.state !== undefined) {
        this.gameState = res.state;
        this.afterChange();
      }
      return { ok: false, reason: res.reason, message: res.message };
    }
    this.gameState = res.state;
    if (res.memory !== undefined) this.memory.set(this.gameId, res.memory);
    if (res.events && res.events.length > 0) this.callbacks.onGameEvents(res.events);
    this.afterChange();
    return { ok: true };
  }

  private afterChange() {
    if (this.gameState === null) return;
    if (this.module.isFinished(this.gameState)) {
      this.finishGame();
    } else {
      this.checkProgress();
      this.checkHandoff();
      this.checkInterlude();
      this.scheduleNextDeadline();
    }
    this.broadcast();
  }

  /** One device: when the turn moves to someone else, stop the clock until they're holding it. */
  private checkHandoff() {
    if (this.setupType !== "local" || this.gameState === null || !this.module.playerOnTurn) return;
    const onTurn = this.module.playerOnTurn(this.gameState);
    if (onTurn === this.lastPlayerOnTurn) return;
    this.lastPlayerOnTurn = onTurn;
    const playing = this.players.filter((p) => p.role === "player").length;
    if (onTurn && playing > 1) {
      this.handoffTo = onTurn;
      this.stoppedAt ??= Date.now();
      this.clearTimers();
    }
  }

  /**
   * Phones and TV: when a go ends and the turn moves to someone else, hold the clock for a
   * moment so the whole room sees how it went ("Dad: GOLD +15") before the next turn starts.
   */
  private checkInterlude() {
    if (this.setupType === "local" || this.gameState === null || !this.module.lastTurn || !this.module.playerOnTurn) return;
    const summary = this.module.lastTurn(this.gameState);
    if (!summary || summary.id === this.lastTurnSeen) return;
    this.lastTurnSeen = summary.id;
    const onTurn = this.module.playerOnTurn(this.gameState);
    if (!onTurn || onTurn === summary.playerId) return;
    this.interludeUntil = Date.now() + INTERLUDE_MS;
    this.stoppedAt ??= Date.now();
    this.clearTimers();
    this.interludeTimer = setTimeout(() => {
      this.interludeTimer = null;
      this.interludeUntil = null;
      this.restartClocks();
      this.broadcast();
    }, INTERLUDE_MS);
  }

  /** A round (or a word, in WordShift) completed since the last checkpoint. */
  private checkProgress() {
    const { done, total } = this.progressNow();
    if (done <= this.lastProgressDone) return;
    if (this.lastProgressDone >= 0) this.checkpoint("round_reached", { done, total }, this.gameId);
    this.lastProgressDone = done;
  }

  private finishGame() {
    const { total } = this.progressNow();
    this.checkpoint(
      "game_finished",
      { gameNumber: this.gameNumber(), durationMs: Date.now() - this.gameStartedAt, total },
      this.gameId
    );
    this.clearTimers();
    this.resetGameClock();
    this.phase = "GAME_OVER";
    this.awards = this.module.awards(this.gameState);

    const playing = new Set(this.players.filter((p) => p.role === "player").map((p) => p.id));
    const placements = this.module.placements(this.gameState).filter((p) => playing.has(p.playerId));
    const points = sessionPointsFor(placements);
    for (const [id, pts] of Object.entries(points)) {
      this.session.points[id] = (this.session.points[id] ?? 0) + pts;
    }
    this.session.games.push({ gameId: this.gameId, placements, awards: this.awards, points });
  }

  private scheduleNextDeadline() {
    if (this.activeTimer) clearTimeout(this.activeTimer);
    this.activeTimer = null;
    if (this.paused || this.handoffTo || this.interludeUntil || this.gameState === null || this.phase !== "PLAYING") return;

    const at = this.module.nextDeadline(this.gameState);
    if (at === null) return;

    const delay = Math.max(50, at - Date.now() + 20);
    this.activeTimer = setTimeout(() => {
      this.activeTimer = null;
      if (this.paused || this.handoffTo || this.gameState === null || this.phase !== "PLAYING") return;
      const res = this.module.onTimer(this.gameState, this.context());
      if (res.ok) this.apply(res);
    }, delay);
  }

  clearTimers() {
    if (this.activeTimer) clearTimeout(this.activeTimer);
    if (this.introTimer) clearTimeout(this.introTimer);
    this.activeTimer = null;
    this.introTimer = null;
  }

  private clearInterlude() {
    if (this.interludeTimer) clearTimeout(this.interludeTimer);
    this.interludeTimer = null;
    this.interludeUntil = null;
  }

  /** The room as one device sees it, or the public (TV) view when `deviceId` is omitted. */
  toSnapshot(deviceId?: string | null): RoomSnapshot {
    const connected = new Map(this.devices.map((d) => [d.id, d.connected]));
    return {
      code: this.code,
      phase: this.phase,
      locked: this.locked,
      lateJoiners: this.lateJoiners,
      joinOpen: this.joinOpen,
      paused: this.paused,
      handoffTo: this.handoffTo,
      sessionId: this.sessionId,
      lastTurn: this.gameState !== null && this.module.lastTurn ? this.module.lastTurn(this.gameState) : null,
      interludeUntil: this.interludeUntil,
      setupType: this.setupType,
      ...(this.roomType ? { roomType: this.roomType } : {}),
      gameId: this.gameId,
      config: this.configFor(this.gameId),
      introEndsAt: this.introEndsAt,
      players: this.players.map((p) => ({
        id: p.id,
        deviceId: p.deviceId,
        name: p.name,
        avatar: p.avatar,
        ageGroup: p.ageGroup,
        isHost: p.isHost,
        role: p.role,
        connected: connected.get(p.deviceId) ?? false,
      })),
      devices: this.devices.map((d) => ({
        id: d.id,
        connected: d.connected,
        playerIds: this.playersOn(d.id).map((p) => p.id),
      })),
      game: this.gameView(deviceId ?? null),
      awards: this.awards,
      session: structuredClone(this.session),
      serverNow: Date.now(),
    };
  }

  private gameView(deviceId: string | null): unknown {
    if (this.gameState === null) return null;
    if (deviceId && this.module.playerView) {
      const players = this.playersOn(deviceId);
      return this.module.playerView(this.gameState, players.map((p) => p.id), { isHost: players.some((p) => p.isHost) });
    }
    return this.module.publicView(this.gameState);
  }

  broadcast() {
    this.callbacks.onStateChange(this.toSnapshot());
    if (!this.callbacks.onDeviceState) return;
    for (const device of this.devices) {
      if (device.socketId) this.callbacks.onDeviceState(device.socketId, this.toSnapshot(device.id));
    }
  }
}
