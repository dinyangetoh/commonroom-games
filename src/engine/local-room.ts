import { validateConfigs } from "./configs";
import { Room, type RoomCallbacks, type NewPlayer, type RoomOptions } from "./room";
import type { GameRegistry } from "./types";

/** One-device play: every player sits on this single "device". */
export const LOCAL_DEVICE = "local";

/**
 * A room that lives in the browser for one-device game nights. It is the same `Room`
 * the server runs, so games behave identically; only the transport is missing.
 */
export function createLocalRoom(
  games: GameRegistry,
  options: Omit<RoomOptions, "setupType" | "configs"> & { configs?: Record<string, unknown> },
  players: NewPlayer[],
  callbacks: RoomCallbacks
): { ok: true; room: Room } | { ok: false; error: string } {
  if (players.length === 0) return { ok: false, error: "Add at least one player." };
  const configs = validateConfigs(games, options.playlist, options.difficulty, options.configs);
  if (!configs.ok) return configs;

  const room = new Room("HOME", games, { ...options, setupType: "local", configs: configs.configs }, callbacks);
  for (const player of players) {
    const res = room.joinPlayer({ socketId: LOCAL_DEVICE, ...player });
    if (!res.ok) return { ok: false, error: res.error };
  }
  room.announce();
  return { ok: true, room };
}
