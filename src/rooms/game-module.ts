import type { GameEvent, Player, PlayerAward } from "@/game-core";

export interface RoomPlayerSeat {
  id: string;
  token: string;
  name: string;
  avatar: string;
  ageGroup: Player["ageGroup"];
  socketId: string | null;
  connected: boolean;
  disconnectedAt: number | null;
  isHost: boolean;
  /** Optional parent socketId when sharing a phone with a young child */
  sharedByPlayerId?: string;
}

/**
 * Game-agnostic interface so rooms/ knows about players, turns, and timers,
 * while WordShift (and future suite games like SentenceShift or Odd One Out)
 * plug straight into the same room engine.
 */
export interface GameModule<TConfig, TState, TMove, TPublicView> {
  readonly id: string;
  readonly name: string;
  create(
    config: TConfig,
    players: RoomPlayerSeat[],
    seed: number,
    now: number,
    customWords?: string[]
  ): TState;
  applyMove(
    state: TState,
    move: TMove,
    customWords?: string[]
  ):
    | { ok: true; state: TState; events: GameEvent[] }
    | { ok: false; reason: string; message: string; state?: TState };
  publicView(state: TState): TPublicView;
  isFinished(state: TState): boolean;
  getAwards(state: TState): PlayerAward[];
  /** Next server deadline (epoch ms) when a timeout or grace-window resolution must fire */
  getNextDeadline(state: TState): { at: number; kind: "timeout" | "resolveArena" } | null;
}
