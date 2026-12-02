import { generateRoomCode } from "@/lib/safety";
import { validateConfigs } from "./configs";
import { Room, type RoomCallbacks } from "./room";
import type { GameRegistry, Preset, ScoringStyle, SetupType } from "./types";

const ROOM_EXPIRE_MS = 2 * 60 * 60 * 1000; // 2 hours of inactivity

export class RoomManager {
  private rooms = new Map<string, Room>();
  private cleanupInterval: NodeJS.Timeout | null = null;

  constructor(
    private readonly games: GameRegistry,
    /** Every room's checkpoints go here (analytics) */
    private readonly onCheckpoint?: RoomCallbacks["onCheckpoint"]
  ) {
    this.cleanupInterval = setInterval(() => {
      this.cleanup();
    }, 30_000);
    if (this.cleanupInterval.unref) {
      this.cleanupInterval.unref();
    }
  }

  createRoom(
    params: {
      playlist: string[];
      difficulty: Preset;
      setupType: SetupType;
      scoring?: ScoringStyle;
      /** Untrusted per-game overrides from the host, by game id */
      configs?: Record<string, unknown>;
      sessionId?: string;
      clientId?: string;
    },
    callbacks: RoomCallbacks
  ): { ok: true; room: Room } | { ok: false; error: string } {
    const configs = validateConfigs(this.games, params.playlist, params.difficulty, params.configs);
    if (!configs.ok) return configs;

    const code = generateRoomCode(new Set(this.rooms.keys()));
    const room = new Room(
      code,
      this.games,
      {
        setupType: params.setupType,
        difficulty: params.difficulty,
        playlist: params.playlist,
        scoring: params.scoring,
        configs: configs.configs,
        sessionId: params.sessionId,
        clientId: params.clientId,
      },
      { ...callbacks, onCheckpoint: callbacks.onCheckpoint ?? this.onCheckpoint }
    );
    this.rooms.set(code, room);
    return { ok: true, room };
  }

  getRoom(code: string): Room | undefined {
    return this.rooms.get(code.trim().toUpperCase());
  }

  deleteRoom(code: string) {
    const upper = code.trim().toUpperCase();
    const room = this.rooms.get(upper);
    if (room) {
      room.clearTimers();
      this.rooms.delete(upper);
    }
  }

  getStats() {
    let totalPlayers = 0;
    for (const room of this.rooms.values()) {
      const connected = new Set(room.devices.filter((d) => d.connected).map((d) => d.id));
      totalPlayers += room.players.filter((p) => connected.has(p.deviceId)).length;
    }
    return {
      activeRooms: this.rooms.size,
      connectedPlayers: totalPlayers,
    };
  }

  cleanup(now = Date.now()) {
    for (const [code, room] of this.rooms.entries()) {
      room.pruneExpiredSeats(now);
      if (now - room.lastActivityAt > ROOM_EXPIRE_MS) {
        room.drop("room_expired");
        room.clearTimers();
        this.rooms.delete(code);
      }
    }
  }

  dispose() {
    if (this.cleanupInterval) {
      clearInterval(this.cleanupInterval);
      this.cleanupInterval = null;
    }
    for (const room of this.rooms.values()) {
      room.drop("server_restart");
      room.clearTimers();
    }
    this.rooms.clear();
  }
}

