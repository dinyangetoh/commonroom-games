import { generateRoomCode } from "@/lib/safety";
import { validateConfigs } from "./configs";
import { Room, type RoomCallbacks } from "./room";
import type { GameRegistry, Preset, RoomType, ScoringStyle, SetupType } from "./types";

/** A room nobody has done anything in for this long is closed */
export const ROOM_IDLE_MS = 30 * 60 * 1000;
/** A room everyone has left (phones closed or gone) is closed after this long */
export const ROOM_EMPTY_MS = 3 * 60 * 1000;
/** Maximum concurrent live rooms on one instance (protects the 1 GB container from OOM) */
export const MAX_ACTIVE_ROOMS = 500;

export class RoomManager {
  private rooms = new Map<string, Room>();
  private cleanupInterval: NodeJS.Timeout | null = null;

  constructor(
    private readonly games: GameRegistry,
    /** Every room's checkpoints go here (analytics) */
    private readonly onCheckpoint?: RoomCallbacks["onCheckpoint"],
    private readonly maxRooms = MAX_ACTIVE_ROOMS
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
      roomType?: RoomType;
      scoring?: ScoringStyle;
      /** Untrusted per-game overrides from the host, by game id */
      configs?: Record<string, unknown>;
      sessionId?: string;
      clientId?: string;
      lateJoiners?: boolean;
    },
    callbacks: RoomCallbacks
  ): { ok: true; room: Room } | { ok: false; error: string } {
    if (this.rooms.size >= this.maxRooms) {
      this.cleanup();
      if (this.rooms.size >= this.maxRooms) {
        return { ok: false, error: "The Common Room is very busy right now. Please try again in a minute." };
      }
    }
    const configs = validateConfigs(this.games, params.playlist, params.difficulty, params.configs);
    if (!configs.ok) return configs;

    const code = generateRoomCode(new Set(this.rooms.keys()));
    const room = new Room(
      code,
      this.games,
      {
        setupType: params.setupType,
        roomType: params.roomType,
        difficulty: params.difficulty,
        playlist: params.playlist,
        scoring: params.scoring,
        configs: configs.configs,
        sessionId: params.sessionId,
        clientId: params.clientId,
        lateJoiners: params.lateJoiners,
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
      const leftAt = room.everyoneLeftSince();
      const empty = leftAt !== null && now - leftAt > ROOM_EMPTY_MS;
      const idle = now - room.lastActivityAt > ROOM_IDLE_MS;
      if (empty || idle) {
        room.drop(empty ? "everyone_left" : "idle");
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

