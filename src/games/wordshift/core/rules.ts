import { Dictionary, diffPositions, isPositionAllowed, isVowel } from "./dictionary";
import { MODIFIER_CARDS } from "./presets";
import { nextInt, pickRandom } from "./prng";
import {
  calculateArenaPoints,
  calculateTargetBonus,
  calculateTurnScore,
  sortPlayersByRank,
} from "./scoring";
import type {
  GameConfig,
  GameEvent,
  GameState,
  ModifierCard,
  Move,
  Player,
  RejectionReason,
  Result,
  SerializedGameState,
  Step,
  TurnRules,
} from "./types";

const BOMB_MIN_SEC = 45;
const BOMB_MAX_SEC = 90;

export function createPlayer(input: {
  id: string;
  name: string;
  avatar: string;
  ageGroup: Player["ageGroup"];
  teamId?: string;
}): Player {
  return {
    id: input.id,
    name: input.name,
    avatar: input.avatar,
    ageGroup: input.ageGroup,
    teamId: input.teamId,
    score: 0,
    hintsLeft: null,
    streak: 0,
    bestStreak: 0,
    validWords: 0,
    totalAnswerMs: 0,
    rareWordsFound: 0,
    checkmates: 0,
    fastestMs: null,
    firstPlaceStreak: 0,
  };
}

/**
 * Computes effective turn rules for a specific player, applying age-group handicaps
 * and any active Modifier Card for the current round.
 */
export function effectiveRules(
  config: GameConfig,
  player: Player,
  activeModifier: ModifierCard | null = null,
  round = 1,
  wordsSoFar = 0
): TurnRules {
  // Pass the Bomb: no per-turn timer. The holder keeps the bomb until they play a valid word,
  // so the hidden fuse is the only clock (otherwise waiting out the timer passes the bomb for free).
  let turnSeconds = config.mode === "bomb" ? null : config.turnSeconds;
  let position = config.position;
  let hintsUnlimited = config.hints === null;

  // Survival speeds up turns slightly each round
  if (config.mode === "survival" && turnSeconds !== null && round > 1) {
    turnSeconds = Math.max(8, turnSeconds - (round - 1) * 2);
  }

  // Solo Endless shrinks timer every N words
  if (config.shrinkTimerEvery && config.shrinkTimerEvery > 0 && turnSeconds !== null) {
    const steps = Math.floor(wordsSoFar / config.shrinkTimerEvery);
    turnSeconds = Math.max(8, turnSeconds - steps * 3);
  }

  // Handicaps apply in Circle, Duel, and Team modes (not Arena)
  const handicapsOn =
    config.handicaps &&
    config.mode !== "fastest" &&
    config.playStyle !== "arena";

  if (handicapsOn) {
    switch (player.ageGroup) {
      case "junior":
        if (turnSeconds !== null) turnSeconds = Math.round(turnSeconds * 2);
        position = "any";
        hintsUnlimited = true;
        break;
      case "teen":
        if (turnSeconds !== null) turnSeconds = Math.round(turnSeconds * 1.5);
        position = "any";
        break;
      case "pro":
        if (turnSeconds !== null) turnSeconds = Math.max(5, Math.round(turnSeconds * 0.5));
        position = "last";
        hintsUnlimited = false;
        break;
      case "adult":
      default:
        break;
    }
  }

  let noE = false;
  let mustChangeVowel = false;
  let doublePoints = false;

  if (activeModifier) {
    switch (activeModifier.id) {
      case "lastLetterOnly":
        // Junior players still keep friendly any-position handicap in Easy
        if (!(handicapsOn && player.ageGroup === "junior" && config.preset === "easy")) {
          position = "last";
        }
        break;
      case "lightning":
        if (turnSeconds !== null) turnSeconds = Math.max(5, Math.round(turnSeconds / 2));
        break;
      case "noE":
        noE = true;
        break;
      case "vowelSwap":
        mustChangeVowel = true;
        break;
      case "doublePoints":
        doublePoints = true;
        break;
      case "reverse":
        break;
    }
  }

  return {
    turnSeconds,
    position,
    hintsUnlimited,
    lettersPerTurn: config.lettersPerTurn,
    triesPerTurn: config.triesPerTurn,
    noE,
    mustChangeVowel,
    doublePoints,
  };
}

function initialHintsForPlayer(config: GameConfig, player: Player): number | null {
  const handicapsOn =
    config.handicaps &&
    config.mode !== "fastest" &&
    config.playStyle !== "arena";

  if (handicapsOn) {
    if (player.ageGroup === "junior") return null; // unlimited
    if (player.ageGroup === "teen") {
      return config.hints === null ? null : Math.max(config.hints, 3);
    }
    if (player.ageGroup === "pro") return 0;
  }
  return config.hints;
}

export function createGame(
  config: GameConfig,
  rawPlayers: Player[],
  dict: Dictionary,
  seed: number,
  now = Date.now()
): GameState {
  let rngState = seed || 1337;

  const players: Player[] = rawPlayers.map((p) => ({
    ...p,
    score: 0,
    lives: config.mode === "bomb" || config.mode === "survival" ? 3 : undefined,
    hintsLeft: initialHintsForPlayer(config, p),
    streak: 0,
    bestStreak: 0,
    validWords: 0,
    totalAnswerMs: 0,
    rareWordsFound: 0,
    checkmates: 0,
    fastestMs: null,
    firstPlaceStreak: 0,
    eliminated: false,
  }));

  let startWord = config.startWord?.trim().toUpperCase();
  if (!startWord || startWord.length !== config.wordLength || !dict.isWord(startWord)) {
    const [picked, nextRng] = dict.pickStartWord(rngState);
    startWord = picked;
    rngState = nextRng;
  }

  const usedWords = new Set<string>([startWord]);
  const initialStep: Step = {
    word: startWord,
    playerId: null,
    changedAt: [],
    ms: 0,
    points: 0,
    round: 1,
  };

  const firstPlayer = players[0];
  const firstRules = firstPlayer ? effectiveRules(config, firstPlayer, null, 1, 0) : null;

  let bombExplodesAt: number | null = null;
  if (config.mode === "bomb") {
    const [fuseSec, nextRng] = nextInt(rngState, BOMB_MIN_SEC, BOMB_MAX_SEC + 1);
    rngState = nextRng;
    bombExplodesAt = now + fuseSec * 1000;
  }

  // Sprint gives each player their own clock (turnSeconds), so it never uses a shared game clock.
  const gameEndsAt =
    config.mode !== "sprint" && config.end.kind === "time" && config.end.value
      ? now + config.end.value * 1000
      : null;

  const turnEndsAt = firstRules?.turnSeconds ? now + firstRules.turnSeconds * 1000 : null;

  return {
    config: {
      ...config,
      targetWord: config.targetWord?.trim().toUpperCase(),
    },
    seed,
    rngState,
    players,
    turnIndex: 0,
    turnDirection: 1,
    round: 1,
    turnsTakenInRound: 0,
    ladder: [initialStep],
    usedWords,
    turnStartedAt: now,
    turnEndsAt,
    gameStartedAt: now,
    gameEndsAt,
    bombExplodesAt,
    triesLeftThisTurn: config.triesPerTurn,
    activeHintPosition: null,
    activeModifier: null,
    arenaWindowStartedAt: config.mode === "fastest" ? now : null,
    arenaGraceEndsAt: null,
    arenaSubmissions: [],
    arenaWordIndex: 1,
    roundLeadHistory: [],
    status: "playing",
  };
}

function activePlayerCount(players: Player[]): number {
  return players.filter((p) => !p.eliminated).length;
}

function nextActiveTurnIndex(
  players: Player[],
  currentIndex: number,
  direction: 1 | -1
): number {
  const n = players.length;
  if (n <= 1) return 0;
  for (let offset = 1; offset <= n; offset++) {
    const candidate = (currentIndex + direction * offset + n * 4) % n;
    if (!players[candidate].eliminated) return candidate;
  }
  return currentIndex;
}

function drawModifierForRound(
  config: GameConfig,
  round: number,
  rngState: number
): [ModifierCard | null, number] {
  if (!config.modifierCards || config.mode === "fastest") return [null, rngState];
  if (round > 1 && round % 3 === 0) {
    const pool =
      config.preset === "easy"
        ? MODIFIER_CARDS.filter((c) => c.friendly)
        : MODIFIER_CARDS;
    return pickRandom(pool, rngState);
  }
  return [null, rngState];
}

function advanceTurnAndCheckRound(
  state: GameState,
  dict: Dictionary,
  now: number,
  events: GameEvent[]
): GameState {
  const aliveCount = activePlayerCount(state.players);
  if (state.config.end.kind === "lastStanding") {
    const threshold = state.players.length > 1 ? 1 : 0;
    if (aliveCount <= threshold) {
      events.push({ type: "gameOver", reason: "Last player standing!" });
      return {
        ...state,
        status: "finished",
        turnEndsAt: null,
        finishReason: "Last player standing!",
      };
    }
  }

  let { round, turnsTakenInRound, turnDirection, activeModifier, rngState } = state;
  const ladder = [...state.ladder];
  const usedWords = new Set(state.usedWords);
  const roundLeadHistory = [...state.roundLeadHistory];

  turnsTakenInRound += 1;
  const turnsPerRound = Math.max(1, aliveCount);

  if (turnsTakenInRound >= turnsPerRound) {
    // Round complete
    const leader = sortPlayersByRank(state.players)[0];
    if (leader) roundLeadHistory.push(leader.id);

    if (
      state.config.end.kind === "rounds" &&
      state.config.end.value &&
      round >= state.config.end.value
    ) {
      events.push({ type: "gameOver", reason: `Completed ${round} rounds!` });
      return {
        ...state,
        roundLeadHistory,
        status: "finished",
        turnEndsAt: null,
        finishReason: `Completed ${round} rounds!`,
      };
    }

    round += 1;
    turnsTakenInRound = 0;

    // Draw modifier card every 3 rounds if enabled
    const [card, nextRng] = drawModifierForRound(state.config, round, rngState);
    rngState = nextRng;
    activeModifier = card;
    if (card) {
      events.push({ type: "modifierDrawn", card });
      if (card.id === "reverse") {
        turnDirection = turnDirection === 1 ? -1 : 1;
      }
    }

    // Optional new word each round
    if (state.config.chainOption === "newWordEachRound") {
      const [fresh, freshRng] = dict.pickStartWord(rngState, usedWords);
      rngState = freshRng;
      usedWords.add(fresh);
      ladder.push({
        word: fresh,
        playerId: null,
        changedAt: [],
        ms: 0,
        points: 0,
        round,
      });
      events.push({ type: "newRoundWord", word: fresh, round });
    }
  }

  const nextIdx = nextActiveTurnIndex(state.players, state.turnIndex, turnDirection);
  const nextPlayer = state.players[nextIdx];
  const wordsBuilt = ladder.filter((s) => s.playerId !== null).length;
  const nextRules = effectiveRules(state.config, nextPlayer, activeModifier, round, wordsBuilt);

  const turnEndsAt = nextRules.turnSeconds !== null ? now + nextRules.turnSeconds * 1000 : null;

  return {
    ...state,
    rngState,
    round,
    turnsTakenInRound,
    turnIndex: nextIdx,
    turnDirection,
    ladder,
    usedWords,
    roundLeadHistory,
    activeModifier,
    turnStartedAt: now,
    turnEndsAt,
    triesLeftThisTurn: nextRules.triesPerTurn,
    activeHintPosition: null,
    lastRejected: undefined,
  };
}

/**
 * Sprint: each player builds their own chain from the same start word until their clock runs out.
 * When one player's sprint ends, the next player starts fresh from the start word.
 */
function endSprintTurn(
  state: GameState,
  players: Player[],
  now: number,
  events: GameEvent[]
): GameState {
  const sprintsDone = state.turnsTakenInRound + 1;
  if (sprintsDone >= state.players.length) {
    events.push({ type: "gameOver", reason: "Sprint over!" });
    return {
      ...state,
      players,
      turnsTakenInRound: sprintsDone,
      status: "finished",
      turnEndsAt: null,
      finishReason: "Sprint over!",
    };
  }

  const nextIdx = Math.min(state.turnIndex + 1, state.players.length - 1);
  const startWord = state.ladder[0].word;
  const nextRules = effectiveRules(state.config, players[nextIdx], null, state.round, 0);
  return {
    ...state,
    players,
    turnIndex: nextIdx,
    turnsTakenInRound: sprintsDone,
    ladder: [
      ...state.ladder,
      { word: startWord, playerId: null, changedAt: [], ms: 0, points: 0, round: state.round },
    ],
    usedWords: new Set([startWord]),
    turnStartedAt: now,
    turnEndsAt: nextRules.turnSeconds !== null ? now + nextRules.turnSeconds * 1000 : null,
    triesLeftThisTurn: nextRules.triesPerTurn,
    activeHintPosition: null,
    lastRejected: undefined,
  };
}

function reject(
  reason: RejectionReason,
  message: string,
  state?: GameState
): Result {
  return { ok: false, reason, message, state };
}

function formatPositionHint(rule: TurnRules["position"]): string {
  switch (rule) {
    case "first":
      return "Only the first letter can change.";
    case "last":
      return "Only the last letter can change.";
    case "firstOrLast":
      return "Only the first or last letter can change.";
    case "notSameAsLast":
      return "You cannot change the same letter position as the last move.";
    default:
      return "That letter position isn't allowed.";
  }
}

export function applyMove(state: GameState, move: Move, dict: Dictionary): Result {
  if (state.status === "finished") {
    return reject("gameFinished", "This game has already finished.");
  }

  if (state.config.mode === "fastest") {
    return applyArenaMove(state, move, dict);
  }

  const currentPlayer = state.players[state.turnIndex];
  const currentStep = state.ladder[state.ladder.length - 1];
  const currentWord = currentStep.word;
  const wordsBuilt = state.ladder.filter((s) => s.playerId !== null).length;
  const rules = effectiveRules(
    state.config,
    currentPlayer,
    state.activeModifier,
    state.round,
    wordsBuilt
  );

  // Check overall time limit (Sprint or time-limited games)
  const moveTime = move.at;
  if (state.gameEndsAt !== null && moveTime >= state.gameEndsAt && move.type === "timeout") {
    const events: GameEvent[] = [{ type: "gameOver", reason: "Time's up!" }];
    return {
      ok: true,
      state: {
        ...state,
        status: "finished",
        turnEndsAt: null,
        finishReason: "Time's up!",
      },
      events,
    };
  }

  // Pass the Bomb fuse detonation check
  if (
    state.config.mode === "bomb" &&
    state.bombExplodesAt !== null &&
    moveTime >= state.bombExplodesAt &&
    (move.type === "timeout" || move.type === "submit" || move.type === "pass")
  ) {
    const events: GameEvent[] = [];
    const players = state.players.map((p, idx) => {
      if (idx !== state.turnIndex) return p;
      const lives = Math.max(0, (p.lives ?? 3) - 1);
      return {
        ...p,
        lives,
        streak: 0,
        eliminated: lives <= 0,
      };
    });
    const victim = players[state.turnIndex];
    events.push({
      type: "bombExploded",
      playerId: victim.id,
      livesLeft: victim.lives ?? 0,
    });

    const [nextFuseSec, nextRng] = nextInt(state.rngState, BOMB_MIN_SEC, BOMB_MAX_SEC + 1);
    const updated = advanceTurnAndCheckRound(
      {
        ...state,
        players,
        rngState: nextRng,
        bombExplodesAt: moveTime + nextFuseSec * 1000,
      },
      dict,
      moveTime,
      events
    );
    return { ok: true, state: updated, events };
  }

  // HINT
  if (move.type === "hint") {
    if (move.playerId !== currentPlayer.id) {
      return reject("notYourTurn", `It's ${currentPlayer.name}'s turn.`);
    }
    if (!rules.hintsUnlimited && (currentPlayer.hintsLeft ?? 0) <= 0) {
      return reject("noHintsLeft", "No hints remaining.");
    }
    const [pos, nextRng] = dict.findHintPosition(
      currentWord,
      state.usedWords,
      rules,
      currentStep.changedAt,
      state.rngState
    );
    if (pos === null) {
      return reject("notAWord", "No valid hints left from this word.");
    }
    const players = state.players.map((p, idx) => {
      if (idx !== state.turnIndex) return p;
      return {
        ...p,
        score: Math.max(0, p.score - 3),
        hintsLeft:
          rules.hintsUnlimited || p.hintsLeft === null ? p.hintsLeft : Math.max(0, p.hintsLeft - 1),
      };
    });
    return {
      ok: true,
      state: {
        ...state,
        players,
        rngState: nextRng,
        activeHintPosition: pos,
      },
      events: [{ type: "hintRevealed", playerId: currentPlayer.id, position: pos }],
    };
  }

  // PASS or TIMEOUT
  if (move.type === "pass" || move.type === "timeout") {
    if (move.type === "pass" && move.playerId !== currentPlayer.id) {
      return reject("notYourTurn", `It's ${currentPlayer.name}'s turn.`);
    }
    if (move.type === "pass" && state.config.mode === "bomb") {
      return reject(
        "notYourTurn",
        "You can only pass the bomb with a valid word. Try a hint!"
      );
    }
    const events: GameEvent[] = [
      {
        type: "turnPassed",
        playerId: currentPlayer.id,
        reason: move.type === "pass" ? "pass" : "timeout",
      },
    ];
    const players = state.players.map((p, idx) => {
      if (idx !== state.turnIndex) return p;
      const next: Player = { ...p, streak: 0 };
      if (state.config.mode === "survival") {
        const lives = Math.max(0, (p.lives ?? 3) - 1);
        next.lives = lives;
        next.eliminated = lives <= 0;
        events.push({
          type: "lifeLost",
          playerId: p.id,
          livesLeft: lives,
          reason: move.type === "timeout" ? "Timed out" : "Passed turn",
        });
      }
      return next;
    });

    // In Solo Endless mode, a timeout ends the run!
    if (
      move.type === "timeout" &&
      state.config.playStyle === "solo" &&
      state.config.shrinkTimerEvery
    ) {
      events.push({ type: "gameOver", reason: "Time ran out!" });
      return {
        ok: true,
        state: {
          ...state,
          players,
          status: "finished",
          turnEndsAt: null,
          finishReason: "Time ran out!",
        },
        events,
      };
    }

    if (state.config.mode === "sprint") {
      return { ok: true, state: endSprintTurn(state, players, moveTime, events), events };
    }

    const updated = advanceTurnAndCheckRound({ ...state, players }, dict, moveTime, events);
    return { ok: true, state: updated, events };
  }

  if (move.type === "resolveArena") {
    return reject("notYourTurn", "Arena resolution only applies in Fastest Fingers mode.");
  }

  // SUBMIT (or host-approved CHALLENGE)
  const isApprovedChallenge = move.type === "approveChallenge";
  const playerId = move.playerId;
  if (playerId !== currentPlayer.id && !isApprovedChallenge) {
    return reject("notYourTurn", `Wait for ${currentPlayer.name}'s turn.`);
  }

  const candidate = move.word.trim().toUpperCase();
  if (candidate.length !== state.config.wordLength || !/^[A-Z]+$/.test(candidate)) {
    return handleWrongTry(state, dict, moveTime, "wrongLength", `Word must be ${state.config.wordLength} letters.`, candidate);
  }

  if (dict.isBlocked(candidate)) {
    return handleWrongTry(state, dict, moveTime, "blocked", "That word isn't allowed in WordShift.", candidate);
  }

  const changedAt = diffPositions(currentWord, candidate);
  if (changedAt.length === 0) {
    return handleWrongTry(state, dict, moveTime, "noChange", "Change at least one letter to make a new word.", candidate);
  }

  if (changedAt.length > rules.lettersPerTurn) {
    const msg =
      rules.lettersPerTurn === 1
        ? "Change only 1 letter!"
        : "Change only 1 or 2 letters!";
    return handleWrongTry(state, dict, moveTime, "tooManyChanges", msg, candidate);
  }

  if (!isPositionAllowed(changedAt, state.config.wordLength, rules.position, currentStep.changedAt)) {
    return handleWrongTry(
      state,
      dict,
      moveTime,
      "wrongPosition",
      formatPositionHint(rules.position),
      candidate
    );
  }

  if (rules.noE && candidate.includes("E")) {
    return handleWrongTry(state, dict, moveTime, "modifierViolation", "Modifier active: no letter E allowed!", candidate);
  }

  if (rules.mustChangeVowel && !changedAt.some((i) => isVowel(currentWord[i]))) {
    return handleWrongTry(state, dict, moveTime, "modifierViolation", "Modifier active: you must change a vowel!", candidate);
  }

  if (state.usedWords.has(candidate)) {
    return handleWrongTry(state, dict, moveTime, "used", `${candidate} was already used in this chain.`, candidate);
  }

  if (!isApprovedChallenge && !dict.isWord(candidate)) {
    return handleWrongTry(state, dict, moveTime, "notAWord", `${candidate} isn't in this dictionary.`, candidate);
  }

  // VALID WORD! Score and apply
  const ms = Math.max(100, moveTime - state.turnStartedAt);
  const isRare = !isApprovedChallenge && dict.isRare(candidate);
  const newStreak = currentPlayer.streak + 1;
  const breakdown = calculateTurnScore({
    ms,
    isRare,
    newStreak,
    rules,
    config: state.config,
    isSolo: state.config.playStyle === "solo",
  });

  let pointsAwarded = breakdown.total;
  const bonuses = [...breakdown.bonuses];
  const lucky = move.type === "submit" ? Boolean(move.lucky) : false;
  if (lucky) bonuses.push("Lucky!");

  const events: GameEvent[] = [];
  const usedWords = new Set(state.usedWords);
  usedWords.add(candidate);

  const newStep: Step = {
    word: candidate,
    playerId: currentPlayer.id,
    playerName: currentPlayer.name,
    changedAt,
    ms,
    points: pointsAwarded,
    bonuses,
    rare: isRare,
    lucky,
    round: state.round,
  };

  const ladder = [...state.ladder, newStep];
  const stepsUsed = ladder.filter((s) => s.playerId !== null).length;

  // Target Ladder completion check
  let coopStars = state.coopStars;
  let reachedTarget = false;
  if (
    state.config.mode === "target" &&
    state.config.targetWord &&
    candidate === state.config.targetWord
  ) {
    reachedTarget = true;
    const targetRes = calculateTargetBonus(stepsUsed, state.config.targetPar);
    if (state.config.coop) {
      coopStars = targetRes.stars;
    } else {
      pointsAwarded += targetRes.bonus;
      bonuses.push(...targetRes.bonuses);
      newStep.points = pointsAwarded;
      newStep.bonuses = bonuses;
    }
    events.push({
      type: "targetReached",
      playerId: currentPlayer.id,
      steps: stepsUsed,
      stars: targetRes.stars,
    });
  }

  // Update player stats
  let players = state.players.map((p, idx) => {
    if (idx !== state.turnIndex) return p;
    return {
      ...p,
      score: p.score + pointsAwarded,
      streak: newStreak,
      bestStreak: Math.max(p.bestStreak, newStreak),
      validWords: p.validWords + 1,
      totalAnswerMs: p.totalAnswerMs + ms,
      rareWordsFound: p.rareWordsFound + (isRare ? 1 : 0),
      fastestMs: p.fastestMs === null ? ms : Math.min(p.fastestMs, ms),
    };
  });

  events.push({
    type: "scored",
    playerId: currentPlayer.id,
    word: candidate,
    points: pointsAwarded,
    bonuses,
    changedAt,
    lucky,
  });

  // Did we finish via target reached or word count target?
  if (reachedTarget) {
    events.push({ type: "gameOver", reason: `Reached ${candidate} in ${stepsUsed} steps!` });
    return {
      ok: true,
      state: {
        ...state,
        players,
        ladder,
        usedWords,
        coopStars,
        status: "finished",
        turnEndsAt: null,
        finishReason: `Reached ${candidate} in ${stepsUsed} steps!`,
        lastRejected: undefined,
      },
      events,
    };
  }

  if (
    state.config.end.kind === "words" &&
    state.config.end.value &&
    stepsUsed >= state.config.end.value
  ) {
    events.push({
      type: "gameOver",
      reason: `Reached ${state.config.end.value} words!`,
    });
    return {
      ok: true,
      state: {
        ...state,
        players,
        ladder,
        usedWords,
        status: "finished",
        turnEndsAt: null,
        finishReason: `Reached ${state.config.end.value} words!`,
        lastRejected: undefined,
      },
      events,
    };
  }

  // Checkmate check: does ANY valid move exist from `candidate` for the next player?
  let rngState = state.rngState;
  const peekNextIdx =
    state.config.mode === "sprint"
      ? state.turnIndex
      : nextActiveTurnIndex(players, state.turnIndex, state.turnDirection);
  const peekNextPlayer = players[peekNextIdx];
  const peekRules = effectiveRules(
    state.config,
    peekNextPlayer,
    state.activeModifier,
    state.round,
    stepsUsed
  );
  const nextOptions = dict.validNextWords(candidate, usedWords, peekRules, changedAt);

  if (nextOptions.length === 0) {
    // Checkmate! +15 bonus to the player who made the dead end, and draw a fresh word!
    const checkmateBonus = 15;
    newStep.points += checkmateBonus;
    newStep.bonuses = [...(newStep.bonuses ?? []), `+${checkmateBonus} Checkmate`];
    players = players.map((p, idx) =>
      idx === state.turnIndex
        ? { ...p, score: p.score + checkmateBonus, checkmates: p.checkmates + 1 }
        : p
    );
    const [freshWord, nextRng] = dict.pickStartWord(rngState, usedWords);
    rngState = nextRng;
    usedWords.add(freshWord);
    ladder.push({
      word: freshWord,
      playerId: null,
      changedAt: [],
      ms: 0,
      points: 0,
      round: state.round,
    });
    events.push({
      type: "checkmate",
      playerId: currentPlayer.id,
      newWord: freshWord,
      bonus: checkmateBonus,
    });
  }

  if (state.config.mode === "sprint") {
    return {
      ok: true,
      state: {
        ...state,
        players,
        ladder,
        usedWords,
        rngState,
        turnStartedAt: moveTime, // speed bonus is measured per word
        triesLeftThisTurn: rules.triesPerTurn,
        activeHintPosition: null,
        lastRejected: undefined,
      },
      events,
    };
  }

  const nextState = advanceTurnAndCheckRound(
    {
      ...state,
      players,
      ladder,
      usedWords,
      rngState,
    },
    dict,
    moveTime,
    events
  );

  return { ok: true, state: nextState, events };
}

function handleWrongTry(
  state: GameState,
  dict: Dictionary,
  now: number,
  reason: RejectionReason,
  message: string,
  word: string
): Result {
  const currentPlayer = state.players[state.turnIndex];
  let players = state.players;
  let triesLeft = state.triesLeftThisTurn;
  const events: GameEvent[] = [];

  if (state.config.mistakePenalty > 0) {
    players = players.map((p, idx) =>
      idx === state.turnIndex
        ? { ...p, score: Math.max(0, p.score - state.config.mistakePenalty) }
        : p
    );
  }

  if (state.config.mode === "survival") {
    players = players.map((p, idx) => {
      if (idx !== state.turnIndex) return p;
      const lives = Math.max(0, (p.lives ?? 3) - 1);
      return { ...p, lives, streak: 0, eliminated: lives <= 0 };
    });
    const updatedPlayer = players[state.turnIndex];
    events.push({
      type: "lifeLost",
      playerId: currentPlayer.id,
      livesLeft: updatedPlayer.lives ?? 0,
      reason: message,
    });
    const nextState = advanceTurnAndCheckRound({ ...state, players }, dict, now, events);
    return {
      ok: false,
      reason,
      message: `${message} (-1 life)`,
      state: { ...nextState, lastRejected: { playerId: currentPlayer.id, word, reason } },
    };
  }

  if (triesLeft !== null) {
    triesLeft = Math.max(0, triesLeft - 1);
    if (triesLeft === 0) {
      events.push({ type: "turnPassed", playerId: currentPlayer.id, reason: "outOfTries" });
      players = players.map((p, idx) =>
        idx === state.turnIndex ? { ...p, streak: 0 } : p
      );
      const nextState =
        state.config.mode === "sprint"
          ? endSprintTurn(state, players, now, events)
          : advanceTurnAndCheckRound({ ...state, players }, dict, now, events);
      return {
        ok: false,
        reason: "outOfTries",
        message: `${message} Out of tries — turn passes!`,
        state: { ...nextState, lastRejected: { playerId: currentPlayer.id, word, reason } },
      };
    }
  }

  return reject(reason, message, {
    ...state,
    players,
    triesLeftThisTurn: triesLeft,
    lastRejected: { playerId: currentPlayer.id, word, reason },
  });
}

/**
 * Arena Fastest Fingers mode:
 * Everyone submits against the same word simultaneously.
 * First valid answer opens the grace window (default 2s) and becomes the next word.
 * Other valid, DIFFERENT words within the grace window score 6, 4, 2 pts.
 */
function applyArenaMove(state: GameState, move: Move, dict: Dictionary): Result {
  const currentStep = state.ladder[state.ladder.length - 1];
  const currentWord = currentStep.word;
  const rules = effectiveRules(state.config, state.players[0], null, state.round, state.arenaWordIndex);

  if (move.type === "resolveArena" || move.type === "timeout") {
    const events: GameEvent[] = [];
    const winnerSub = state.arenaSubmissions[0];
    const ladder = [...state.ladder];
    const usedWords = new Set(state.usedWords);
    let rngState = state.rngState;
    let nextWord: string;

    if (winnerSub) {
      nextWord = winnerSub.word;
      usedWords.add(nextWord);
      ladder.push({
        word: nextWord,
        playerId: winnerSub.playerId,
        playerName: winnerSub.playerName,
        changedAt: winnerSub.changedAt,
        ms: winnerSub.ms,
        points: winnerSub.points,
        round: state.arenaWordIndex,
      });

      // Ensure nextWord has playable neighbours, else draw a fresh word
      const options = dict.validNextWords(nextWord, usedWords, rules, winnerSub.changedAt);
      if (options.length === 0) {
        const [fresh, nextRng] = dict.pickStartWord(rngState, usedWords);
        rngState = nextRng;
        nextWord = fresh;
        usedWords.add(fresh);
        ladder.push({
          word: fresh,
          playerId: null,
          changedAt: [],
          ms: 0,
          points: 0,
          round: state.arenaWordIndex + 1,
        });
      }
    } else {
      const [fresh, nextRng] = dict.pickStartWord(rngState, usedWords);
      rngState = nextRng;
      nextWord = fresh;
      usedWords.add(fresh);
      ladder.push({
        word: fresh,
        playerId: null,
        changedAt: [],
        ms: 0,
        points: 0,
        round: state.arenaWordIndex + 1,
      });
    }

    events.push({
      type: "arenaWordResolved",
      nextWord,
      submissions: state.arenaSubmissions,
    });

    const maxWords = state.config.end.value ?? 15;
    if (state.arenaWordIndex >= maxWords) {
      events.push({ type: "gameOver", reason: `Completed all ${maxWords} Arena words!` });
      return {
        ok: true,
        state: {
          ...state,
          ladder,
          usedWords,
          rngState,
          arenaSubmissions: [],
          arenaGraceEndsAt: null,
          turnEndsAt: null,
          status: "finished",
          finishReason: `Completed all ${maxWords} Arena words!`,
        },
        events,
      };
    }

    const nextTurnEndsAt = state.config.turnSeconds
      ? move.at + state.config.turnSeconds * 1000
      : null;

    return {
      ok: true,
      state: {
        ...state,
        ladder,
        usedWords,
        rngState,
        round: state.arenaWordIndex + 1,
        arenaWordIndex: state.arenaWordIndex + 1,
        arenaSubmissions: [],
        arenaWindowStartedAt: move.at,
        arenaGraceEndsAt: null,
        turnStartedAt: move.at,
        turnEndsAt: nextTurnEndsAt,
      },
      events,
    };
  }

  if (move.type !== "submit") {
    return reject("notYourTurn", "Submit a word to race in Arena mode!");
  }

  const playerIdx = state.players.findIndex((p) => p.id === move.playerId);
  if (playerIdx === -1) return reject("notYourTurn", "Player not found.");
  const player = state.players[playerIdx];

  if (state.arenaSubmissions.some((s) => s.playerId === player.id)) {
    return reject("alreadyAnswered", "You already submitted for this word!");
  }

  if (state.arenaGraceEndsAt !== null && move.at > state.arenaGraceEndsAt) {
    return reject("notYourTurn", "The grace window for this word has closed.");
  }

  const candidate = move.word.trim().toUpperCase();
  if (candidate.length !== state.config.wordLength || !/^[A-Z]+$/.test(candidate)) {
    return reject("wrongLength", `Word must be ${state.config.wordLength} letters.`);
  }
  if (dict.isBlocked(candidate)) {
    return reject("blocked", "That word isn't allowed.");
  }
  const changedAt = diffPositions(currentWord, candidate);
  if (changedAt.length === 0) {
    return reject("noChange", "Change at least one letter.");
  }
  if (changedAt.length > rules.lettersPerTurn) {
    return reject("tooManyChanges", `Change at most ${rules.lettersPerTurn} letter(s).`);
  }
  if (state.usedWords.has(candidate)) {
    return reject("used", `${candidate} was already used.`);
  }
  if (!dict.isWord(candidate)) {
    return reject("notAWord", `${candidate} isn't in this dictionary.`);
  }

  const ms = Math.max(50, move.at - (state.arenaWindowStartedAt ?? state.turnStartedAt));
  const winnerSub = state.arenaSubmissions[0];
  const isWinner = !winnerSub;
  const isDuplicateOfWinner = Boolean(winnerSub && winnerSub.word === candidate);
  const distinctScoringCount = state.arenaSubmissions.filter((s) => !s.duplicateOfWinner).length;
  const rank = isDuplicateOfWinner ? state.arenaSubmissions.length + 1 : distinctScoringCount + 1;
  const newFirstPlaceStreak = isWinner ? player.firstPlaceStreak + 1 : 0;

  const { points, bonuses } = calculateArenaPoints(
    rank,
    isDuplicateOfWinner,
    newFirstPlaceStreak
  );

  const sub = {
    playerId: player.id,
    playerName: player.name,
    word: candidate,
    changedAt,
    at: move.at,
    ms,
    points,
    rank,
    duplicateOfWinner: isDuplicateOfWinner,
  };

  const players = state.players.map((p, idx) => {
    if (idx !== playerIdx) {
      return isWinner ? { ...p, firstPlaceStreak: 0 } : p;
    }
    return {
      ...p,
      score: p.score + points,
      validWords: p.validWords + (points > 0 ? 1 : 0),
      totalAnswerMs: p.totalAnswerMs + ms,
      fastestMs: p.fastestMs === null ? ms : Math.min(p.fastestMs, ms),
      firstPlaceStreak: newFirstPlaceStreak,
      streak: points > 0 ? p.streak + 1 : p.streak,
      bestStreak: Math.max(p.bestStreak, points > 0 ? p.streak + 1 : p.streak),
    };
  });

  const graceWindowMs = state.config.graceWindowMs ?? 2000;
  const arenaGraceEndsAt = isWinner ? move.at + graceWindowMs : state.arenaGraceEndsAt;
  const events: GameEvent[] = [];

  if (isWinner) {
    events.push({ type: "arenaWinner", playerId: player.id, word: candidate, points });
  }
  events.push({
    type: "scored",
    playerId: player.id,
    word: candidate,
    points,
    bonuses,
    changedAt,
  });

  return {
    ok: true,
    state: {
      ...state,
      players,
      arenaSubmissions: [...state.arenaSubmissions, sub],
      arenaGraceEndsAt,
    },
    events,
  };
}

export function serializeGameState(state: GameState): SerializedGameState {
  return {
    ...state,
    usedWords: Array.from(state.usedWords),
  };
}

export function deserializeGameState(raw: SerializedGameState): GameState {
  return {
    ...raw,
    usedWords: new Set(raw.usedWords),
  };
}

export function getRankings(state: GameState): Player[] {
  return sortPlayersByRank(state.players);
}
