import { createConfigFromPreset, type GameConfig } from "@/game-core";
import { generateRoomCode } from "@/lib/safety";
import { Room, type RoomCallbacks } from "./room";

const ROOM_EXPIRE_MS = 2 * 60 * 60 * 1000; // 2 hours of inactivity

export class RoomManager {
  private rooms = new Map<string, Room>();
  private cleanupInterval: NodeJS.Timeout | null = null;

  constructor() {
    this.cleanupInterval = setInterval(() => {
      this.cleanup();
    }, 30_000);
    if (this.cleanupInterval.unref) {
      this.cleanupInterval.unref();
    }
  }

  createRoom(
    preset: "easy" | "normal" | "hard",
    setupType: "phones" | "tv" | "remote",
    partialConfig: Partial<GameConfig> | undefined,
    callbacks: RoomCallbacks
  ): Room {
    const existingCodes = new Set(this.rooms.keys());
    const code = generateRoomCode(existingCodes);
    const config = createConfigFromPreset(preset, partialConfig);
    const room = new Room(code, config, setupType, callbacks);
    this.rooms.set(code, room);
    return room;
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
      totalPlayers += room.seats.filter((s) => s.connected).length;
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
      room.clearTimers();
    }
    this.rooms.clear();
  }
}
