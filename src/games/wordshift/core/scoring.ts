import type { GameConfig, Player, TurnRules } from "./types";

export interface ScoreBreakdown {
  total: number;
  bonuses: string[];
}

export function calculateTurnScore(params: {
  ms: number;
  isRare: boolean;
  newStreak: number;
  rules: TurnRules;
  config: GameConfig;
  isSolo: boolean;
}): ScoreBreakdown {
  const { ms, isRare, newStreak, rules, isSolo } = params;
  let points = 10;
  const bonuses: string[] = [];

  if (ms > 0 && ms < 5000) {
    points += 5;
    bonuses.push("+5 Speed");
  } else if (ms > 0 && ms < 10000) {
    points += 3;
    bonuses.push("+3 Quick");
  }

  if (isRare) {
    points += 5;
    bonuses.push("+5 Rare Word");
  }

  if (newStreak > 0 && newStreak % 3 === 0) {
    points += 5;
    bonuses.push(`+5 Streak (${newStreak})`);
  }

  // Solo chain streak multiplier: ×1.5 at 5+, ×2 at 10+
  if (isSolo) {
    if (newStreak >= 10) {
      points = Math.round(points * 2);
      bonuses.push("×2 Chain");
    } else if (newStreak >= 5) {
      points = Math.round(points * 1.5);
      bonuses.push("×1.5 Chain");
    }
  }

  if (rules.doublePoints) {
    points *= 2;
    bonuses.push("×2 Double Points");
  }

  return { total: points, bonuses };
}

export function calculateTargetBonus(stepsUsed: number, par?: number): {
  bonus: number;
  stars: 1 | 2 | 3;
  bonuses: string[];
} {
  const targetPar = par ?? stepsUsed;
  const stepsSaved = Math.max(0, targetPar - stepsUsed);
  const bonus = 20 + stepsSaved * 10;
  const bonuses = ["+20 Target Reached"];
  if (stepsSaved > 0) {
    bonuses.push(`+${stepsSaved * 10} Under Par`);
  }

  let stars: 1 | 2 | 3 = 1;
  if (stepsUsed <= targetPar) {
    stars = 3;
  } else if (stepsUsed <= targetPar + 2) {
    stars = 2;
  }
  return { bonus, stars, bonuses };
}

export function calculateArenaPoints(
  distinctRank: number,
  isDuplicateOfWinner: boolean,
  newFirstPlaceStreak: number
): { points: number; bonuses: string[] } {
  if (isDuplicateOfWinner) {
    return { points: 0, bonuses: ["Same word as winner"] };
  }
  let points = 2;
  const bonuses: string[] = [];
  if (distinctRank === 1) {
    points = 10;
    bonuses.push("1st Place");
    if (newFirstPlaceStreak > 0 && newFirstPlaceStreak % 3 === 0) {
      points += 5;
      bonuses.push("+5 Triple First");
    }
  } else if (distinctRank === 2) {
    points = 6;
    bonuses.push("2nd in Window");
  } else if (distinctRank === 3) {
    points = 4;
    bonuses.push("3rd in Window");
  } else {
    points = 2;
    bonuses.push("Grace Window");
  }
  return { points, bonuses };
}

/**
 * Tie-breaker order from spec:
 * 1. Highest score
 * 2. Most valid words
 * 3. Fastest average answer time
 */
export function sortPlayersByRank(players: readonly Player[]): Player[] {
  return [...players].sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    if (b.validWords !== a.validWords) return b.validWords - a.validWords;
    const avgA = a.validWords > 0 ? a.totalAnswerMs / a.validWords : Infinity;
    const avgB = b.validWords > 0 ? b.totalAnswerMs / b.validWords : Infinity;
    return avgA - avgB;
  });
}

export interface ResultHeadline {
  /** Big line, e.g. "Dad wins!" or "It's a tie!" */
  title: string;
  /** Small line, e.g. "Completed 4 rounds! · Dad edges it on speed (faster average answer)." */
  subtitle: string;
}

/**
 * Game-over headline that names the winner and explains any tie-break, instead of only
 * saying how the game ended. Co-op and single-player games keep the finish reason as the title.
 */
export function getResultHeadline(
  players: readonly Player[],
  finishReason: string | undefined,
  coop = false
): ResultHeadline {
  const reason = finishReason ?? "Game over!";
  if (coop || players.length < 2) {
    return { title: reason, subtitle: "" };
  }

  const ranked = sortPlayersByRank(players);
  const [first, second] = ranked;
  if (first.score !== second.score) {
    return { title: `${first.name} wins!`, subtitle: reason };
  }

  if (first.validWords !== second.validWords) {
    return {
      title: `${first.name} wins!`,
      subtitle: `${reason} Tied on ${first.score} points, but ${first.name} made more words.`,
    };
  }

  const avg = (p: Player) => (p.validWords > 0 ? p.totalAnswerMs / p.validWords : Infinity);
  if (avg(first) !== avg(second)) {
    return {
      title: `It's a tie! ${first.name} edges it`,
      subtitle: `${reason} Same points and words, so the faster average answer decides it.`,
    };
  }

  const tied = ranked.filter((p) => p.score === first.score && p.validWords === first.validWords);
  return {
    title: "It's a dead heat!",
    subtitle: `${reason} ${tied.map((p) => p.name).join(" & ")} share the win.`,
  };
}
