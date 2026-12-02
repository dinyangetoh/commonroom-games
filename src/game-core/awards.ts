import type { AgeGroup, GameState, PlayerAward } from "./types";
import { sortPlayersByRank } from "./scoring";

/** Turn-time multipliers from the handicap table, so speed is judged against each player's own clock. */
const TIME_ALLOWANCE: Record<AgeGroup, number> = { junior: 2, teen: 1.5, adult: 1, pro: 0.5 };

/**
 * Computes end-of-game awards:
 * Fastest Fingers, Rarest Word, Longest Streak, Checkmate Master, Comeback Kid, Lucky Escape.
 * In Easy preset, every player is guaranteed at least one friendly award.
 */
export function computeAwards(state: GameState): PlayerAward[] {
  const awards: PlayerAward[] = [];
  const awardedPlayerIds = new Set<string>();
  const players = state.players;
  if (players.length === 0) return awards;

  // 1. Fastest Fingers
  const withSpeed = players.filter((p) => p.fastestMs !== null && p.validWords > 0);
  if (withSpeed.length > 0) {
    // With handicaps on, a Junior with double time is compared at half their raw time, and so on.
    const relativeMs = (p: (typeof withSpeed)[number]) =>
      (p.fastestMs ?? Infinity) / (state.config.handicaps ? TIME_ALLOWANCE[p.ageGroup] : 1);
    const fastest = [...withSpeed].sort((a, b) => relativeMs(a) - relativeMs(b))[0];
    if (fastest && fastest.fastestMs !== null) {
      awards.push({
        id: "fastest-fingers",
        title: "Fastest Fingers",
        description: "Lightning-quick word shift!",
        playerId: fastest.id,
        playerName: fastest.name,
        avatar: fastest.avatar,
        valueLabel: `${(fastest.fastestMs / 1000).toFixed(1)}s`,
      });
      awardedPlayerIds.add(fastest.id);
    }
  }

  // 2. Rarest Word
  const rareSteps = state.ladder.filter((s) => s.rare && s.playerId);
  if (rareSteps.length > 0) {
    const rareStep = rareSteps[rareSteps.length - 1];
    const p = players.find((pl) => pl.id === rareStep.playerId);
    if (p) {
      awards.push({
        id: "rarest-word",
        title: "Rarest Word",
        description: "Dug deep into the dictionary!",
        playerId: p.id,
        playerName: p.name,
        avatar: p.avatar,
        valueLabel: rareStep.word,
      });
      awardedPlayerIds.add(p.id);
    }
  }

  // 3. Longest Streak
  const streakLeader = [...players].sort((a, b) => b.bestStreak - a.bestStreak)[0];
  if (streakLeader && streakLeader.bestStreak >= 2) {
    awards.push({
      id: "longest-streak",
      title: "Longest Streak",
      description: "Unstoppable chain momentum!",
      playerId: streakLeader.id,
      playerName: streakLeader.name,
      avatar: streakLeader.avatar,
      valueLabel: `${streakLeader.bestStreak} in a row`,
    });
    awardedPlayerIds.add(streakLeader.id);
  }

  // 4. Checkmate Master
  const checkmateLeader = [...players].sort((a, b) => b.checkmates - a.checkmates)[0];
  if (checkmateLeader && checkmateLeader.checkmates > 0) {
    awards.push({
      id: "checkmate-master",
      title: "Checkmate Master",
      description: "Found clever dead ends!",
      playerId: checkmateLeader.id,
      playerName: checkmateLeader.name,
      avatar: checkmateLeader.avatar,
      valueLabel: `${checkmateLeader.checkmates} checkmate${checkmateLeader.checkmates > 1 ? "s" : ""}`,
    });
    awardedPlayerIds.add(checkmateLeader.id);
  }

  // 5. Comeback Kid (won without leading round 1)
  const ranked = sortPlayersByRank(players);
  const winner = ranked[0];
  if (
    winner &&
    players.length > 1 &&
    state.roundLeadHistory.length >= 2 &&
    state.roundLeadHistory[0] !== winner.id
  ) {
    awards.push({
      id: "comeback-kid",
      title: "Comeback Kid",
      description: "Came from behind to take the crown!",
      playerId: winner.id,
      playerName: winner.name,
      avatar: winner.avatar,
      valueLabel: `${winner.score} pts`,
    });
    awardedPlayerIds.add(winner.id);
  }

  // 6. Lucky Escape (played a lucky draw word or survived with 1 life)
  const luckyStep = state.ladder.find((s) => s.lucky && s.playerId);
  const survivorOneLife = players.find((p) => p.lives === 1 && !p.eliminated);
  const luckyPlayer = luckyStep
    ? players.find((p) => p.id === luckyStep.playerId)
    : survivorOneLife;
  if (luckyPlayer) {
    awards.push({
      id: "lucky-escape",
      title: "Lucky Escape",
      description: luckyStep ? "A wild doodle became a real word!" : "Hung on by a single life!",
      playerId: luckyPlayer.id,
      playerName: luckyPlayer.name,
      avatar: luckyPlayer.avatar,
      valueLabel: luckyStep ? luckyStep.word : "1 life left",
    });
    awardedPlayerIds.add(luckyPlayer.id);
  }

  // In Easy preset, every player gets at least one cheerful award
  if (state.config.preset === "easy") {
    const cheerTitles = [
      { title: "Word Explorer", desc: "Kept the chain alive and smiling!" },
      { title: "Team Spirit", desc: "Brought great energy to the table!" },
      { title: "Sharp Eyes", desc: "Spotted clever letter swaps!" },
      { title: "Rising Star", desc: "Awesome shifts from start to finish!" },
    ];
    let idx = 0;
    for (const p of players) {
      if (!awardedPlayerIds.has(p.id)) {
        const pick = cheerTitles[idx % cheerTitles.length];
        idx++;
        awards.push({
          id: `easy-cheer-${p.id}`,
          title: pick.title,
          description: pick.desc,
          playerId: p.id,
          playerName: p.name,
          avatar: p.avatar,
          valueLabel: `${p.validWords} word${p.validWords === 1 ? "" : "s"}`,
        });
      }
    }
  }

  return awards;
}
