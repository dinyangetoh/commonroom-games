import type { REACTION_EMOJIS } from "@/engine/schemas";
import type { PresetChoice, RoomSnapshot } from "@/engine/types";

/**
 * Everything a screen can ask the room to do. Online it becomes Socket.IO events;
 * on one device it calls the in-browser Room directly. Screens never know which.
 */
export interface RoomControls {
  action(action: unknown, playerId?: string): void;
  host(command: unknown): void;
  start(gameId?: string): void;
  skipIntro(): void;
  abandon(): void;
  pause(): void;
  resume(): void;
  ready(): void;
  champions(): void;
  endSession(): void;
  newSession(): void;
  updateConfig(overrides: unknown, preset?: PresetChoice, gameId?: string): void;
  setPlaylist(gameIds: string[]): void;
  setAnswerer(deviceId: string, playerId: string): void;
  lock(locked: boolean): void;
  /** Let new phones join after the games have started */
  lateJoiners(allow: boolean): void;
  kick(playerId: string): void;
  react(emoji: (typeof REACTION_EMOJIS)[number]): void;
}

export interface RoomClient {
  snapshot: RoomSnapshot;
  /** The device this screen is; null for the TV */
  myDeviceId: string | null;
  /** Players on this device */
  myPlayerIds: string[];
  isHost: boolean;
  /** One device passed round the room */
  local: boolean;
  controls: RoomControls;
  error: string | null;
  /** Bumps when a move is rejected, to shake the input */
  shakeKey: number;
  banner: string | null;
  clearError(): void;
}
