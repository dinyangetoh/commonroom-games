import { rankSorted } from "@/engine/session";
import type { Award, GameSeat, Placement } from "@/engine/types";

/** Speed bonus by order among correct answers: +5, +4, +3, +2, then +1 for everyone after. */
export function speedBonus(order: number): number {
  return Math.max(1, 5 - order);
}

/** A player as answer-round games keep them. */
export interface RoundPlayer {
  id: string;
  name: string;
  avatar: string;
  ageGroup: GameSeat["ageGroup"];
  score: number;
}

export function roundPlayersFrom(seats: readonly GameSeat[]): RoundPlayer[] {
  return seats
    .filter((s) => s.role === "player")
    .map((s) => ({ id: s.id, name: s.name, avatar: s.avatar, ageGroup: s.ageGroup, score: 0 }));
}

/**
 * On one device, everyone-at-once rounds become quick turns: the next player who hasn't
 * answered yet takes the device (the engine shows "Pass to …" and stops the clock).
 */
export function nextAnswerer(players: readonly { id: string }[], answered: (id: string) => boolean): string | null {
  return players.find((p) => !answered(p.id))?.id ?? null;
}

/** Placements by score, ties sharing a rank. */
export function placementsByScore(players: readonly { id: string; score: number }[]): Placement[] {
  const sorted = [...players].sort((a, b) => b.score - a.score).map((p) => ({ ...p, playerId: p.id }));
  return rankSorted(sorted, (a, b) => a.score === b.score);
}

export function award(
  player: { id: string; name: string; avatar: string },
  id: string,
  title: string,
  description: string,
  valueLabel: string
): Award {
  return { id, title, description, playerId: player.id, playerName: player.name, avatar: player.avatar, valueLabel };
}

/**
 * Everyone gets at least one award in a family game: the game's special awards go to
 * their winners, and anyone left over gets Great Teamwork or Never Gave Up.
 */
export function withEveryoneAwarded(
  special: Award[],
  players: readonly { id: string; name: string; avatar: string }[],
  triedEveryRound: (id: string) => boolean
): Award[] {
  const out = [...special];
  for (const p of players) {
    if (out.some((a) => a.playerId === p.id)) continue;
    out.push(
      triedEveryRound(p.id)
        ? award(p, "great-teamwork", "Great Teamwork", "Played every single round", "Every round")
        : award(p, "never-gave-up", "Never Gave Up", "Kept going all game", "Kept going")
    );
  }
  return out;
}
