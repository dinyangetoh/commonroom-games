import type { RoomClient } from "../session/room-client";

/**
 * Whether this phone should read prompts aloud (brief §3.10): on one device, or on a
 * phone holding a Little or Junior player when there's no TV doing it for the room.
 */
export function phoneShouldSpeak(client: RoomClient): boolean {
  const young = client.snapshot.players.some(
    (p) => client.myPlayerIds.includes(p.id) && (p.ageGroup === "little" || p.ageGroup === "junior")
  );
  if (client.local) return client.snapshot.players.some((p) => p.ageGroup === "little" || p.ageGroup === "junior");
  return young && client.snapshot.setupType !== "tv";
}
