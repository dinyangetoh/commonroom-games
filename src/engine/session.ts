import { AGE_ORDER, type AgeGroup, type Placement, type PlayerRole, type RoundPattern, type SetupType } from "./types";

/**
 * Session points ("Tonight's Champions", brief §3.7). Game scores are never added
 * together; each game's placements become points: 1st 10, 2nd 7, 3rd 5, everyone else 3.
 * Ties share the higher value because tied players share a rank.
 */
export const SESSION_POINTS_BY_RANK = [10, 7, 5] as const;
export const SESSION_POINTS_FOR_PLAYING = 3;

export function sessionPointsForRank(rank: number): number {
  return SESSION_POINTS_BY_RANK[rank - 1] ?? SESSION_POINTS_FOR_PLAYING;
}

export function sessionPointsFor(placements: readonly Placement[]): Record<string, number> {
  const points: Record<string, number> = {};
  for (const p of placements) points[p.playerId] = sessionPointsForRank(p.rank);
  return points;
}

/**
 * Competition ranking ("1, 1, 3") from a list already sorted best-first.
 * `same(a, b)` says whether two neighbours are tied.
 */
export function rankSorted<T extends { playerId: string }>(
  sorted: readonly T[],
  same: (a: T, b: T) => boolean
): Placement[] {
  const out: Placement[] = [];
  sorted.forEach((entry, i) => {
    const rank = i > 0 && same(sorted[i - 1], entry) ? out[i - 1].rank : i + 1;
    out.push({ playerId: entry.playerId, rank });
  });
  return out;
}

export interface Standing {
  playerId: string;
  points: number;
  rank: number;
}

/** Tonight's Champions, best first, with shared ranks for equal points. */
export function championsTable(points: Record<string, number>, playerIds: readonly string[]): Standing[] {
  const rows = playerIds
    .filter((id) => points[id] !== undefined)
    .map((id) => ({ playerId: id, points: points[id] }))
    .sort((a, b) => b.points - a.points);
  const ranks = rankSorted(rows, (a, b) => a.points === b.points);
  return rows.map((r, i) => ({ ...r, rank: ranks[i].rank }));
}

export interface RolePlayer {
  id: string;
  deviceId: string;
  ageGroup: AgeGroup;
}

/**
 * Who plays and who helps in the next game (brief §3.2):
 * - Anyone younger than the game's minimum age helps, unless nobody on their device is old enough.
 * - In everyone-at-once games only one player per device can answer. By default that is the
 *   youngest; the host can choose someone else (`answerers`). On one device ("local") every
 *   player answers in turn instead.
 */
export function assignRoles(
  players: readonly RolePlayer[],
  game: { minAge: AgeGroup; pattern: RoundPattern },
  setupType: SetupType,
  answerers: Record<string, string> = {}
): Record<string, PlayerRole> {
  const roles: Record<string, PlayerRole> = {};
  const byDevice = new Map<string, RolePlayer[]>();
  for (const p of players) {
    const list = byDevice.get(p.deviceId) ?? [];
    list.push(p);
    byDevice.set(p.deviceId, list);
  }

  for (const [deviceId, onDevice] of byDevice) {
    const oldEnough = onDevice.filter((p) => AGE_ORDER[p.ageGroup] >= AGE_ORDER[game.minAge]);
    const eligible = oldEnough.length > 0 ? oldEnough : onDevice;

    let playing: RolePlayer[] = eligible;
    if (game.pattern !== "turns" && setupType !== "local") {
      const chosen = eligible.find((p) => p.id === answerers[deviceId]);
      const youngest = [...eligible].sort((a, b) => AGE_ORDER[a.ageGroup] - AGE_ORDER[b.ageGroup])[0];
      playing = [chosen ?? youngest];
    }
    const playingIds = new Set(playing.map((p) => p.id));
    for (const p of onDevice) roles[p.id] = playingIds.has(p.id) ? "player" : "helper";
  }
  return roles;
}
