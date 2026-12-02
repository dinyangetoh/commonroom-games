import crypto from "node:crypto";
import { sanitizeNickname } from "@/lib/safety";
import type {
  ActionResult,
  AgeGroup,
  AnyGameModule,
  Award,
  GameContext,
  GameEventLike,
  ModuleResult,
  PresetChoice,
  RoomPhase,
  RoomPlayerSeat,
  RoomSnapshot,
  SetupType,
} from "./types";

export type { RoomPhase, RoomSnapshot, PublicRoomPlayer } from "./types";

export interface RoomCallbacks {
  onStateChange: (snapshot: RoomSnapshot) => void;
  onGameEvents: (events: GameEventLike[]) => void;
  onReaction: (payload: { playerId: string; playerName: string; emoji: string; at: number }) => void;
}

const SEAT_HOLD_MS = 2 * 60 * 1000; // 2 minutes
const COUNTDOWN_MS = 3000;
const MAX_SEATS = 100;
const MAX_SHARED_PER_PHONE = 2;

/**
 * One live room: seats and devices, lifecycle, timers, pause and host controls.
 * Knows nothing about any particular game; it drives whichever `GameModule` it was given.
 */
export class Room {
  readonly code: string;
  readonly createdAt: number;
  lastActivityAt: number;
  phase: RoomPhase = "LOBBY";
  locked = false;
  paused = false;
  setupType: SetupType;
  module: AnyGameModule;
  config: unknown;
  seats: RoomPlayerSeat[] = [];
  gameState: unknown = null;
  awards: Award[] = [];
  countdownEndsAt: number | null = null;
  /** Data each game keeps between games in this room (e.g. WordShift's approved words) */
  private memory = new Map<string, unknown>();

  private callbacks: RoomCallbacks;
  private activeTimer: NodeJS.Timeout | null = null;
  private countdownTimer: NodeJS.Timeout | null = null;
  private pausedAt: number | null = null;

  constructor(
    code: string,
    module: AnyGameModule,
    config: unknown,
    setupType: SetupType,
    callbacks: RoomCallbacks
  ) {
    this.code = code;
    this.module = module;
    this.config = config;
    this.setupType = setupType;
    this.callbacks = callbacks;
    this.createdAt = Date.now();
    this.lastActivityAt = this.createdAt;
  }

  touch() {
    this.lastActivityAt = Date.now();
  }

  getHostSeat(): RoomPlayerSeat | undefined {
    return this.seats.find((s) => s.isHost);
  }

  findSeatBySocket(socketId: string): RoomPlayerSeat | undefined {
    return this.seats.find((s) => s.socketId === socketId && !s.sharedByPlayerId);
  }

  findSeatByToken(token: string): RoomPlayerSeat | undefined {
    return this.seats.find((s) => s.token === token);
  }

  findSeatsControlledBySocket(socketId: string): RoomPlayerSeat[] {
    const primary = this.findSeatBySocket(socketId);
    if (!primary) return [];
    return this.seats.filter((s) => s.id === primary.id || s.sharedByPlayerId === primary.id);
  }

  joinPlayer(params: {
    socketId: string;
    name?: string;
    avatar?: string;
    ageGroup?: AgeGroup;
    playerToken?: string;
  }): { ok: true; seat: RoomPlayerSeat; reconnected: boolean } | { ok: false; error: string } {
    this.touch();

    // Reconnect attempt via stored playerToken
    if (params.playerToken) {
      const existing = this.findSeatByToken(params.playerToken);
      if (existing) {
        existing.socketId = params.socketId;
        existing.connected = true;
        existing.disconnectedAt = null;
        // Also reconnect anyone sharing this player's phone
        for (const s of this.seats) {
          if (s.sharedByPlayerId === existing.id) {
            s.socketId = params.socketId;
            s.connected = true;
            s.disconnectedAt = null;
          }
        }
        this.broadcast();
        return { ok: true, seat: existing, reconnected: true };
      }
    }

    if (this.locked) {
      return { ok: false, error: "This room has been locked by the host." };
    }
    if (this.phase !== "LOBBY") {
      return { ok: false, error: "Game already in progress. Wait for the next round!" };
    }
    if (this.seats.length >= MAX_SEATS) {
      return { ok: false, error: `Room is full (${MAX_SEATS} players max).` };
    }

    const nameCheck = sanitizeNickname(params.name ?? "");
    if (!nameCheck.ok) {
      return { ok: false, error: nameCheck.error };
    }

    const seat: RoomPlayerSeat = {
      id: `p_${crypto.randomBytes(5).toString("hex")}`,
      token: crypto.randomBytes(16).toString("hex"),
      name: nameCheck.name,
      avatar: params.avatar ?? "🦊",
      ageGroup: params.ageGroup ?? "adult",
      socketId: params.socketId,
      connected: true,
      disconnectedAt: null,
      isHost: this.seats.length === 0,
    };

    this.seats.push(seat);
    this.broadcast();
    return { ok: true, seat, reconnected: false };
  }

  addSharedPlayer(
    socketId: string,
    params: { name: string; avatar: string; ageGroup: AgeGroup }
  ): { ok: true; seat: RoomPlayerSeat } | { ok: false; error: string } {
    this.touch();
    if (this.phase !== "LOBBY") {
      return { ok: false, error: "Players can only be added in the lobby." };
    }
    const parent = this.findSeatBySocket(socketId);
    if (!parent) return { ok: false, error: "Join the room first." };

    const existingShared = this.seats.filter((s) => s.sharedByPlayerId === parent.id);
    if (existingShared.length >= MAX_SHARED_PER_PHONE) {
      return { ok: false, error: `Up to ${MAX_SHARED_PER_PHONE} extra players can share one phone.` };
    }

    const nameCheck = sanitizeNickname(params.name);
    if (!nameCheck.ok) return { ok: false, error: nameCheck.error };

    const seat: RoomPlayerSeat = {
      id: `p_${crypto.randomBytes(5).toString("hex")}`,
      token: crypto.randomBytes(16).toString("hex"),
      name: nameCheck.name,
      avatar: params.avatar,
      ageGroup: params.ageGroup,
      socketId,
      connected: true,
      disconnectedAt: null,
      isHost: false,
      sharedByPlayerId: parent.id,
    };
    this.seats.push(seat);
    this.broadcast();
    return { ok: true, seat };
  }

  handleDisconnect(socketId: string) {
    const controlled = this.findSeatsControlledBySocket(socketId);
    if (controlled.length === 0) return;

    const now = Date.now();
    let hostDisconnected = false;
    for (const seat of controlled) {
      seat.connected = false;
      seat.disconnectedAt = now;
      seat.socketId = null;
      if (seat.isHost) hostDisconnected = true;
    }

    // Host migration: hand host controls to the next connected primary player
    if (hostDisconnected) {
      const nextHost = this.seats.find((s) => s.connected && !s.sharedByPlayerId);
      if (nextHost) {
        for (const s of this.seats) s.isHost = false;
        nextHost.isHost = true;
      }
    }

    this.broadcast();
  }

  pruneExpiredSeats(now = Date.now()) {
    if (this.phase !== "LOBBY") return;
    const before = this.seats.length;
    this.seats = this.seats.filter(
      (s) => s.connected || (s.disconnectedAt !== null && now - s.disconnectedAt < SEAT_HOLD_MS)
    );
    if (this.seats.length !== before) {
      if (!this.seats.some((s) => s.isHost) && this.seats.length > 0) {
        const nextHost = this.seats.find((s) => !s.sharedByPlayerId) ?? this.seats[0];
        nextHost.isHost = true;
      }
      this.broadcast();
    }
  }

  isHostSocket(socketId: string): boolean {
    const host = this.getHostSeat();
    return Boolean(host && host.socketId === socketId);
  }

  updateConfig(socketId: string, overrides: unknown, preset?: PresetChoice): { ok: boolean; error?: string } {
    this.touch();
    if (!this.isHostSocket(socketId)) return { ok: false, error: "Only the host can change rules." };
    if (this.phase !== "LOBBY") return { ok: false, error: "Rules can only change in the lobby." };

    const res = this.module.updateConfig(this.config, overrides, preset);
    if (!res.ok) return { ok: false, error: res.error };
    this.config = res.config;
    this.broadcast();
    return { ok: true };
  }

  setLocked(socketId: string, locked: boolean): { ok: boolean; error?: string } {
    if (!this.isHostSocket(socketId)) return { ok: false, error: "Only the host can lock the room." };
    this.locked = locked;
    this.broadcast();
    return { ok: true };
  }

  kickPlayer(socketId: string, playerId: string): { ok: boolean; error?: string } {
    if (!this.isHostSocket(socketId)) return { ok: false, error: "Only the host can remove players." };
    const host = this.getHostSeat();
    if (host?.id === playerId) return { ok: false, error: "Host cannot kick themselves." };
    this.seats = this.seats.filter((s) => s.id !== playerId && s.sharedByPlayerId !== playerId);
    this.broadcast();
    return { ok: true };
  }

  renamePlayer(socketId: string, playerId: string, newName: string): { ok: boolean; error?: string } {
    if (!this.isHostSocket(socketId)) return { ok: false, error: "Only the host can rename players." };
    const check = sanitizeNickname(newName);
    if (!check.ok) return { ok: false, error: check.error };
    const seat = this.seats.find((s) => s.id === playerId);
    if (!seat) return { ok: false, error: "Player not found." };
    seat.name = check.name;
    if (this.gameState !== null && this.module.renamePlayer) {
      this.gameState = this.module.renamePlayer(this.gameState, playerId, check.name);
    }
    this.broadcast();
    return { ok: true };
  }

  startGame(socketId: string): { ok: boolean; error?: string } {
    this.touch();
    if (!this.isHostSocket(socketId)) return { ok: false, error: "Only the host can start the game." };
    if (this.phase !== "LOBBY" && this.phase !== "GAME_OVER") {
      return { ok: false, error: "Game is already running." };
    }
    if (this.seats.length < 1) {
      return { ok: false, error: "Need at least 1 player to start." };
    }

    this.clearTimers();
    this.phase = "COUNTDOWN";
    this.paused = false;
    this.awards = [];
    this.countdownEndsAt = Date.now() + COUNTDOWN_MS;
    this.broadcast();

    this.countdownTimer = setTimeout(() => {
      this.countdownTimer = null;
      this.countdownEndsAt = null;
      const seed = crypto.randomInt(1, 1_000_000_000);
      this.gameState = this.module.create(this.config, { ...this.context(), seed });
      this.phase = "PLAYING";
      this.scheduleNextDeadline();
      this.broadcast();
    }, COUNTDOWN_MS);

    return { ok: true };
  }

  returnToLobby(socketId: string): { ok: boolean; error?: string } {
    if (!this.isHostSocket(socketId)) return { ok: false, error: "Only the host can return to the lobby." };
    this.clearTimers();
    this.phase = "LOBBY";
    this.paused = false;
    this.pausedAt = null;
    this.gameState = null;
    this.awards = [];
    this.countdownEndsAt = null;
    this.broadcast();
    return { ok: true };
  }

  pauseGame(socketId: string): { ok: boolean; error?: string } {
    if (!this.isHostSocket(socketId)) return { ok: false, error: "Only the host can pause." };
    if (this.phase !== "PLAYING" || this.paused || this.gameState === null) {
      return { ok: false, error: "Game isn't running." };
    }
    this.paused = true;
    this.pausedAt = Date.now();
    this.clearTimers();
    this.broadcast();
    return { ok: true };
  }

  resumeGame(socketId: string): { ok: boolean; error?: string } {
    if (!this.isHostSocket(socketId)) return { ok: false, error: "Only the host can resume." };
    if (this.phase !== "PLAYING" || !this.paused || this.gameState === null) {
      return { ok: false, error: "Game isn't paused." };
    }
    this.paused = false;
    if (this.pausedAt !== null && this.module.resume) {
      this.gameState = this.module.resume(this.gameState, this.pausedAt, Date.now());
    }
    this.pausedAt = null;
    this.scheduleNextDeadline();
    this.broadcast();
    return { ok: true };
  }

  /** Works out which seat a device is acting for. */
  private resolveActorId(socketId: string, requestedPlayerId?: string): string | null {
    const controlled = this.findSeatsControlledBySocket(socketId);
    if (controlled.length === 0) return null;
    if (requestedPlayerId) {
      const match = controlled.find((s) => s.id === requestedPlayerId);
      return match ? match.id : null;
    }
    // If someone sharing this phone is on turn, act for them
    if (this.gameState !== null && this.module.playerOnTurn) {
      const onTurn = this.module.playerOnTurn(this.gameState);
      const match = controlled.find((s) => s.id === onTurn);
      if (match) return match.id;
    }
    return controlled[0].id;
  }

  /** A player action from a device. The game validates the action itself. */
  playerAction(socketId: string, action: unknown, requestedPlayerId?: string): ActionResult {
    this.touch();
    if (this.phase !== "PLAYING" || this.paused || this.gameState === null) {
      return { ok: false, reason: "gameFinished", message: "Game isn't active right now." };
    }
    const actorId = this.resolveActorId(socketId, requestedPlayerId);
    if (!actorId) {
      return { ok: false, reason: "notYourTurn", message: "You aren't seated in this room." };
    }
    const controlledIds = this.findSeatsControlledBySocket(socketId).map((s) => s.id);
    const res = this.module.onAction(this.gameState, actorId, action, { ...this.context(), controlledIds });
    return this.apply(res);
  }

  /** A host command (e.g. approve a challenged word). */
  hostCommand(socketId: string, command: unknown): ActionResult {
    this.touch();
    if (!this.isHostSocket(socketId)) {
      return { ok: false, reason: "notHost", message: "Only the host can do that." };
    }
    if (this.phase !== "PLAYING" || this.gameState === null) {
      return { ok: false, reason: "gameFinished", message: "Game isn't active right now." };
    }
    return this.apply(this.module.onHost(this.gameState, command, this.context()));
  }

  sendReaction(socketId: string, emoji: string) {
    const seat = this.findSeatBySocket(socketId);
    if (!seat) return;
    this.callbacks.onReaction({
      playerId: seat.id,
      playerName: seat.name,
      emoji,
      at: Date.now(),
    });
  }

  private context(): GameContext {
    return { now: Date.now(), seats: this.seats, memory: this.memory.get(this.module.id) };
  }

  private apply(res: ModuleResult<unknown>): ActionResult {
    if (!res.ok) {
      // A rejected move can still change state (e.g. a player runs out of tries)
      if (res.state !== undefined) {
        this.gameState = res.state;
        this.handleStateTransition();
      }
      return { ok: false, reason: res.reason, message: res.message };
    }
    this.gameState = res.state;
    if (res.memory !== undefined) this.memory.set(this.module.id, res.memory);
    if (res.events && res.events.length > 0) this.callbacks.onGameEvents(res.events);
    this.handleStateTransition();
    return { ok: true };
  }

  private handleStateTransition() {
    if (this.gameState === null) return;
    if (this.module.isFinished(this.gameState)) {
      this.clearTimers();
      this.phase = "GAME_OVER";
      this.awards = this.module.awards(this.gameState);
    } else {
      this.scheduleNextDeadline();
    }
    this.broadcast();
  }

  private scheduleNextDeadline() {
    this.clearTimers();
    if (this.paused || this.gameState === null || this.phase !== "PLAYING") return;

    const at = this.module.nextDeadline(this.gameState);
    if (at === null) return;

    const delay = Math.max(50, at - Date.now() + 20);
    this.activeTimer = setTimeout(() => {
      this.activeTimer = null;
      if (this.paused || this.gameState === null || this.phase !== "PLAYING") return;
      const res = this.module.onTimer(this.gameState, this.context());
      if (res.ok) this.apply(res);
    }, delay);
  }

  clearTimers() {
    if (this.activeTimer) {
      clearTimeout(this.activeTimer);
      this.activeTimer = null;
    }
    if (this.countdownTimer) {
      clearTimeout(this.countdownTimer);
      this.countdownTimer = null;
    }
  }

  toSnapshot(): RoomSnapshot {
    return {
      code: this.code,
      gameId: this.module.id,
      phase: this.phase,
      locked: this.locked,
      paused: this.paused,
      countdownEndsAt: this.countdownEndsAt,
      setupType: this.setupType,
      config: this.config,
      players: this.seats.map((s) => ({
        id: s.id,
        name: s.name,
        avatar: s.avatar,
        ageGroup: s.ageGroup,
        connected: s.connected,
        isHost: s.isHost,
        sharedByPlayerId: s.sharedByPlayerId,
      })),
      game: this.gameState === null ? null : this.module.publicView(this.gameState),
      awards: this.awards,
      serverNow: Date.now(),
    };
  }

  broadcast() {
    this.callbacks.onStateChange(this.toSnapshot());
  }
}
