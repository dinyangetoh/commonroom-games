import crypto from "node:crypto";
import {
  createConfigFromPreset,
  type GameConfig,
  type GameEvent,
  type GameState,
  type PlayerAward,
  type SerializedGameState,
} from "@/game-core";
import { sanitizeNickname } from "@/lib/safety";
import type { RoomPlayerSeat } from "./game-module";
import { wordShiftModule } from "./wordshift-module";

export type RoomPhase = "LOBBY" | "COUNTDOWN" | "PLAYING" | "GAME_OVER";

export interface PublicRoomPlayer {
  id: string;
  name: string;
  avatar: string;
  ageGroup: RoomPlayerSeat["ageGroup"];
  connected: boolean;
  isHost: boolean;
  sharedByPlayerId?: string;
}

export interface PendingChallenge {
  playerId: string;
  playerName: string;
  word: string;
  createdAt: number;
}

export interface RoomSnapshot {
  code: string;
  phase: RoomPhase;
  locked: boolean;
  paused: boolean;
  countdownEndsAt: number | null;
  setupType: "phones" | "tv" | "remote";
  config: GameConfig;
  players: PublicRoomPlayer[];
  game: SerializedGameState | null;
  awards: PlayerAward[];
  pendingChallenge: PendingChallenge | null;
  customWords: string[];
  serverNow: number;
}

export interface RoomCallbacks {
  onStateChange: (snapshot: RoomSnapshot) => void;
  onGameEvents: (events: GameEvent[]) => void;
  onReaction: (payload: { playerId: string; playerName: string; emoji: string; at: number }) => void;
}

const SEAT_HOLD_MS = 2 * 60 * 1000; // 2 minutes
const COUNTDOWN_MS = 3000;

export class Room {
  readonly code: string;
  readonly createdAt: number;
  lastActivityAt: number;
  phase: RoomPhase = "LOBBY";
  locked = false;
  paused = false;
  setupType: "phones" | "tv" | "remote";
  config: GameConfig;
  seats: RoomPlayerSeat[] = [];
  gameState: GameState | null = null;
  awards: PlayerAward[] = [];
  customWords: string[] = [];
  pendingChallenge: PendingChallenge | null = null;
  countdownEndsAt: number | null = null;

  private callbacks: RoomCallbacks;
  private activeTimer: NodeJS.Timeout | null = null;
  private countdownTimer: NodeJS.Timeout | null = null;
  private pausedRemainingMs: number | null = null;

  constructor(
    code: string,
    config: GameConfig,
    setupType: "phones" | "tv" | "remote",
    callbacks: RoomCallbacks
  ) {
    this.code = code;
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
    return this.seats.filter(
      (s) => s.id === primary.id || s.sharedByPlayerId === primary.id
    );
  }

  joinPlayer(params: {
    socketId: string;
    name?: string;
    avatar?: string;
    ageGroup?: RoomPlayerSeat["ageGroup"];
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
        // Also reconnect any child sharing this parent's phone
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
    if (this.seats.length >= 100) {
      return { ok: false, error: "Room is full (100 players max)." };
    }

    const nameCheck = sanitizeNickname(params.name ?? "");
    if (!nameCheck.ok) {
      return { ok: false, error: nameCheck.error };
    }

    const id = `p_${crypto.randomBytes(5).toString("hex")}`;
    const token = crypto.randomBytes(16).toString("hex");
    const isHost = this.seats.length === 0;

    const seat: RoomPlayerSeat = {
      id,
      token,
      name: nameCheck.name,
      avatar: params.avatar ?? "🦊",
      ageGroup: params.ageGroup ?? "adult",
      socketId: params.socketId,
      connected: true,
      disconnectedAt: null,
      isHost,
    };

    this.seats.push(seat);
    this.broadcast();
    return { ok: true, seat, reconnected: false };
  }

  addSharedPlayer(
    socketId: string,
    params: { name: string; avatar: string; ageGroup: RoomPlayerSeat["ageGroup"] }
  ): { ok: true; seat: RoomPlayerSeat } | { ok: false; error: string } {
    this.touch();
    if (this.phase !== "LOBBY") {
      return { ok: false, error: "Players can only be added in the lobby." };
    }
    const parent = this.findSeatBySocket(socketId);
    if (!parent) return { ok: false, error: "Join the room first." };

    const existingShared = this.seats.filter((s) => s.sharedByPlayerId === parent.id);
    if (existingShared.length >= 2) {
      return { ok: false, error: "Up to 2 extra players can share one phone." };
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

    // Host migration: hand host controls to next connected primary player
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

  updateConfig(socketId: string, partial: Partial<GameConfig>, preset?: "easy" | "normal" | "hard" | "custom"): { ok: boolean; error?: string } {
    this.touch();
    if (!this.isHostSocket(socketId)) return { ok: false, error: "Only the host can change rules." };
    if (this.phase !== "LOBBY") return { ok: false, error: "Rules can only change in the lobby." };

    if (preset && preset !== "custom") {
      this.config = createConfigFromPreset(preset, partial);
    } else {
      this.config = {
        ...this.config,
        ...partial,
        preset: preset ?? this.config.preset,
      };
    }

    // Automatically tune playStyle if Fastest Fingers mode is selected
    if (this.config.mode === "fastest") {
      this.config.playStyle = "arena";
      if (this.config.end.kind !== "words") {
        this.config.end = { kind: "words", value: 15 };
      }
    } else if (this.config.playStyle === "arena") {
      this.config.playStyle = "circle";
    }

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
    if (this.gameState) {
      this.gameState = {
        ...this.gameState,
        players: this.gameState.players.map((p) =>
          p.id === playerId ? { ...p, name: check.name } : p
        ),
      };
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
    this.pendingChallenge = null;
    this.countdownEndsAt = Date.now() + COUNTDOWN_MS;
    this.broadcast();

    this.countdownTimer = setTimeout(() => {
      this.countdownTimer = null;
      this.countdownEndsAt = null;
      const now = Date.now();
      const seed = Math.floor(Math.random() * 1_000_000_000) || 42;
      this.gameState = wordShiftModule.create(
        this.config,
        this.seats,
        seed,
        now,
        this.customWords
      );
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
    this.gameState = null;
    this.awards = [];
    this.pendingChallenge = null;
    this.countdownEndsAt = null;
    this.broadcast();
    return { ok: true };
  }

  pauseGame(socketId: string): { ok: boolean; error?: string } {
    if (!this.isHostSocket(socketId)) return { ok: false, error: "Only the host can pause." };
    if (this.phase !== "PLAYING" || this.paused || !this.gameState) {
      return { ok: false, error: "Game isn't running." };
    }
    this.paused = true;
    const now = Date.now();
    this.pausedRemainingMs = this.gameState.turnEndsAt
      ? Math.max(1000, this.gameState.turnEndsAt - now)
      : null;
    this.clearTimers();
    this.broadcast();
    return { ok: true };
  }

  resumeGame(socketId: string): { ok: boolean; error?: string } {
    if (!this.isHostSocket(socketId)) return { ok: false, error: "Only the host can resume." };
    if (this.phase !== "PLAYING" || !this.paused || !this.gameState) {
      return { ok: false, error: "Game isn't paused." };
    }
    this.paused = false;
    const now = Date.now();
    if (this.pausedRemainingMs !== null) {
      this.gameState = {
        ...this.gameState,
        turnEndsAt: now + this.pausedRemainingMs,
      };
      this.pausedRemainingMs = null;
    }
    this.scheduleNextDeadline();
    this.broadcast();
    return { ok: true };
  }

  private resolveActorId(socketId: string, requestedPlayerId?: string): string | null {
    const controlled = this.findSeatsControlledBySocket(socketId);
    if (controlled.length === 0) return null;
    if (requestedPlayerId) {
      const match = controlled.find((s) => s.id === requestedPlayerId);
      return match ? match.id : null;
    }
    // If a shared child is currently on turn, automatically pick that seat!
    if (this.gameState && this.gameState.config.mode !== "fastest") {
      const turnPlayerId = this.gameState.players[this.gameState.turnIndex]?.id;
      const onTurnControlled = controlled.find((s) => s.id === turnPlayerId);
      if (onTurnControlled) return onTurnControlled.id;
    }
    return controlled[0].id;
  }

  submitWord(socketId: string, word: string, requestedPlayerId?: string, lucky?: boolean) {
    this.touch();
    if (this.phase !== "PLAYING" || this.paused || !this.gameState) {
      return { ok: false as const, reason: "gameFinished", message: "Game isn't active right now." };
    }
    const playerId = this.resolveActorId(socketId, requestedPlayerId);
    if (!playerId) {
      return { ok: false as const, reason: "notYourTurn", message: "You aren't seated in this room." };
    }

    const res = wordShiftModule.applyMove(
      this.gameState,
      { type: "submit", playerId, word, at: Date.now(), lucky },
      this.customWords
    );
    if (!res.ok) {
      if (res.state) {
        this.gameState = res.state;
        this.handleStateTransition();
      }
      return res;
    }

    this.gameState = res.state;
    this.pendingChallenge = null;
    this.callbacks.onGameEvents(res.events);
    this.handleStateTransition();
    return { ok: true as const };
  }

  requestHint(socketId: string, requestedPlayerId?: string) {
    this.touch();
    if (this.phase !== "PLAYING" || this.paused || !this.gameState) {
      return { ok: false as const, reason: "gameFinished", message: "Game isn't active." };
    }
    const playerId = this.resolveActorId(socketId, requestedPlayerId);
    if (!playerId) return { ok: false as const, reason: "notYourTurn", message: "Not seated." };

    const res = wordShiftModule.applyMove(
      this.gameState,
      { type: "hint", playerId, at: Date.now() },
      this.customWords
    );
    if (!res.ok) return res;
    this.gameState = res.state;
    this.callbacks.onGameEvents(res.events);
    this.broadcast();
    return { ok: true as const };
  }

  passTurn(socketId: string, requestedPlayerId?: string) {
    this.touch();
    if (this.phase !== "PLAYING" || this.paused || !this.gameState) {
      return { ok: false as const, reason: "gameFinished", message: "Game isn't active." };
    }
    const playerId = this.resolveActorId(socketId, requestedPlayerId);
    if (!playerId) return { ok: false as const, reason: "notYourTurn", message: "Not seated." };

    const res = wordShiftModule.applyMove(
      this.gameState,
      { type: "pass", playerId, at: Date.now() },
      this.customWords
    );
    if (!res.ok) return res;
    this.gameState = res.state;
    this.pendingChallenge = null;
    this.callbacks.onGameEvents(res.events);
    this.handleStateTransition();
    return { ok: true as const };
  }

  requestChallenge(socketId: string): { ok: boolean; error?: string } {
    if (this.phase !== "PLAYING" || !this.gameState?.lastRejected) {
      return { ok: false, error: "Nothing to challenge right now." };
    }
    const last = this.gameState.lastRejected;
    if (last.reason !== "notAWord") {
      return { ok: false, error: "Only dictionary rejections can be challenged." };
    }
    const controlled = this.findSeatsControlledBySocket(socketId);
    const challenger = controlled.find((s) => s.id === last.playerId);
    if (!challenger) {
      return { ok: false, error: "Only the player whose word was rejected can challenge." };
    }
    this.pendingChallenge = {
      playerId: challenger.id,
      playerName: challenger.name,
      word: last.word,
      createdAt: Date.now(),
    };
    this.broadcast();
    return { ok: true };
  }

  resolveChallenge(socketId: string, approve: boolean): { ok: boolean; error?: string } {
    if (!this.isHostSocket(socketId)) {
      return { ok: false, error: "Only the host can approve or reject challenges." };
    }
    if (!this.pendingChallenge || !this.gameState) {
      return { ok: false, error: "No pending challenge." };
    }
    const challenge = this.pendingChallenge;
    this.pendingChallenge = null;

    if (approve) {
      const upper = challenge.word.toUpperCase();
      if (!this.customWords.includes(upper)) {
        this.customWords.push(upper);
      }
      const res = wordShiftModule.applyMove(
        this.gameState,
        {
          type: "approveChallenge",
          word: upper,
          playerId: challenge.playerId,
          at: Date.now(),
        },
        this.customWords
      );
      if (res.ok) {
        this.gameState = res.state;
        this.callbacks.onGameEvents(res.events);
        this.handleStateTransition();
        return { ok: true };
      }
    }

    this.broadcast();
    return { ok: true };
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

  private handleStateTransition() {
    if (!this.gameState) return;
    if (wordShiftModule.isFinished(this.gameState)) {
      this.clearTimers();
      this.phase = "GAME_OVER";
      this.awards = wordShiftModule.getAwards(this.gameState);
    } else {
      this.scheduleNextDeadline();
    }
    this.broadcast();
  }

  private scheduleNextDeadline() {
    this.clearTimers();
    if (this.paused || !this.gameState || this.phase !== "PLAYING") return;

    const deadline = wordShiftModule.getNextDeadline(this.gameState);
    if (!deadline) return;

    const delay = Math.max(50, deadline.at - Date.now() + 20);
    this.activeTimer = setTimeout(() => {
      this.activeTimer = null;
      if (this.paused || !this.gameState || this.phase !== "PLAYING") return;
      const move =
        deadline.kind === "resolveArena"
          ? ({ type: "resolveArena", at: Date.now() } as const)
          : ({ type: "timeout", at: Date.now() } as const);
      const res = wordShiftModule.applyMove(this.gameState, move, this.customWords);
      if (res.ok) {
        this.gameState = res.state;
        this.callbacks.onGameEvents(res.events);
        this.handleStateTransition();
      }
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
      game: this.gameState ? wordShiftModule.publicView(this.gameState) : null,
      awards: this.awards,
      pendingChallenge: this.pendingChallenge,
      customWords: [...this.customWords],
      serverNow: Date.now(),
    };
  }

  broadcast() {
    this.callbacks.onStateChange(this.toSnapshot());
  }
}
