export type AgeGroup = "junior" | "teen" | "adult" | "pro";

export type GameMode =
  | "classic"
  | "target"
  | "bomb"
  | "sprint"
  | "survival"
  | "fastest";

export type PlayStyle = "circle" | "duel" | "team" | "arena" | "solo";

export type WordLength = 3 | 4 | 5 | 6;

export type PositionRule =
  | "any"
  | "first"
  | "last"
  | "firstOrLast"
  | "notSameAsLast";

export type DictLevel = "kids" | "everyday" | "full";

export type InputMethod = "draw" | "grid" | "keyboard";

export type ChainOption = "oneLongChain" | "newWordEachRound";

export type PresetKey = "easy" | "normal" | "hard" | "custom";

export type ModifierCardId =
  | "vowelSwap"
  | "noE"
  | "lastLetterOnly"
  | "reverse"
  | "doublePoints"
  | "lightning";

export interface ModifierCard {
  id: ModifierCardId;
  name: string;
  description: string;
  friendly: boolean;
}

export interface EndCondition {
  kind: "rounds" | "words" | "time" | "target" | "lastStanding";
  value?: number;
}

export interface Player {
  id: string;
  name: string;
  avatar: string;
  ageGroup: AgeGroup;
  teamId?: string;
  score: number;
  lives?: number; // Survival & Pass the Bomb
  hintsLeft: number | null; // null = unlimited
  streak: number; // consecutive valid turns
  bestStreak: number;
  validWords: number;
  totalAnswerMs: number;
  rareWordsFound: number;
  checkmates: number;
  fastestMs: number | null;
  firstPlaceStreak: number; // Arena Fastest Fingers
  eliminated?: boolean;
  disconnected?: boolean;
}

export interface GameConfig {
  mode: GameMode;
  playStyle: PlayStyle;
  preset: PresetKey;
  wordLength: WordLength;
  lettersPerTurn: 1 | 2; // 2 = Wild Shift (1 or 2 letters)
  position: PositionRule;
  turnSeconds: number | null; // null = no timer
  triesPerTurn: number | null; // null = unlimited within timer
  hints: number | null; // per player; null = unlimited
  dictionary: DictLevel;
  mistakePenalty: number; // 0 or 2
  end: EndCondition;
  chainOption: ChainOption;
  handicaps: boolean;
  modifierCards: boolean;
  coop?: boolean; // Co-op Target Ladder
  targetWord?: string;
  targetPar?: number;
  startWord?: string;
  allowedInputs: InputMethod[];
  graceWindowMs?: number; // Arena grace window (default 2000ms)
  readAloud?: boolean;
  customWords?: string[];
  /** For Endless solo mode: shrink timer every N words */
  shrinkTimerEvery?: number;
}

export interface Step {
  word: string;
  playerId: string | null;
  playerName?: string;
  changedAt: number[];
  ms: number;
  points: number;
  bonuses?: string[];
  rare?: boolean;
  lucky?: boolean;
  round: number;
}

export interface ArenaSubmission {
  playerId: string;
  playerName: string;
  word: string;
  changedAt: number[];
  at: number;
  ms: number;
  points: number;
  rank: number;
  duplicateOfWinner?: boolean;
}

export interface TurnRules {
  turnSeconds: number | null;
  position: PositionRule;
  hintsUnlimited: boolean;
  lettersPerTurn: 1 | 2;
  triesPerTurn: number | null;
  noE: boolean;
  mustChangeVowel: boolean;
  doublePoints: boolean;
}

export interface GameState {
  config: GameConfig;
  seed: number;
  rngState: number;
  players: Player[];
  turnIndex: number;
  turnDirection: 1 | -1;
  round: number;
  turnsTakenInRound: number;
  ladder: Step[]; // ladder[0] = start word
  usedWords: Set<string>;
  turnStartedAt: number;
  turnEndsAt: number | null;
  gameStartedAt: number;
  gameEndsAt: number | null;
  /** Pass the Bomb hidden fuse epoch ms */
  bombExplodesAt: number | null;
  triesLeftThisTurn: number | null;
  activeHintPosition: number | null;
  activeModifier: ModifierCard | null;
  /** Arena Fastest Fingers state for current word */
  arenaWindowStartedAt: number | null;
  arenaGraceEndsAt: number | null;
  arenaSubmissions: ArenaSubmission[];
  arenaWordIndex: number;
  /** Target Ladder co-op star rating (1-3) when finished */
  coopStars?: number;
  /** History of score snapshots per round for Comeback Kid award */
  roundLeadHistory: string[];
  /** Last rejected word (eligible for host Challenge approval) */
  lastRejected?: { playerId: string; word: string; reason: RejectionReason };
  status: "playing" | "finished";
  finishReason?: string;
}

/** JSON-safe serialized GameState (used over Socket.IO and localStorage) */
export interface SerializedGameState extends Omit<GameState, "usedWords"> {
  usedWords: string[];
}

export type RejectionReason =
  | "notAWord"
  | "blocked"
  | "used"
  | "wrongLength"
  | "noChange"
  | "tooManyChanges"
  | "wrongPosition"
  | "notYourTurn"
  | "modifierViolation"
  | "gameFinished"
  | "alreadyAnswered"
  | "outOfTries"
  | "noHintsLeft";

export type GameEvent =
  | {
      type: "scored";
      playerId: string;
      word: string;
      points: number;
      bonuses: string[];
      changedAt: number[];
      lucky?: boolean;
    }
  | { type: "checkmate"; playerId: string; newWord: string; bonus: number }
  | { type: "turnPassed"; playerId: string; reason: "pass" | "timeout" | "outOfTries" }
  | { type: "hintRevealed"; playerId: string; position: number }
  | { type: "modifierDrawn"; card: ModifierCard }
  | { type: "bombExploded"; playerId: string; livesLeft: number }
  | { type: "lifeLost"; playerId: string; livesLeft: number; reason: string }
  | { type: "newRoundWord"; word: string; round: number }
  | { type: "arenaWinner"; playerId: string; word: string; points: number }
  | { type: "arenaWordResolved"; nextWord: string; submissions: ArenaSubmission[] }
  | { type: "targetReached"; playerId: string; steps: number; stars?: number }
  | { type: "gameOver"; reason: string };

export type Move =
  | { type: "submit"; playerId: string; word: string; at: number; lucky?: boolean }
  | { type: "hint"; playerId: string; at: number }
  | { type: "pass"; playerId: string; at: number }
  | { type: "timeout"; at: number }
  | { type: "resolveArena"; at: number }
  | { type: "approveChallenge"; word: string; playerId: string; at: number };

export type Result =
  | { ok: true; state: GameState; events: GameEvent[] }
  | { ok: false; reason: RejectionReason; message: string; state?: GameState };

export interface PlayerAward {
  id: string;
  title: string;
  description: string;
  playerId: string;
  playerName: string;
  avatar: string;
  valueLabel: string;
}

export interface WordPack {
  level: DictLevel;
  length: WordLength;
  words: string[];
  rareWords: string[];
  startWords: string[];
  graph: Record<string, string[]>;
}

export interface TargetPair {
  start: string;
  target: string;
  par: number;
  length: WordLength;
  level: DictLevel;
  samplePath: string[];
}

export interface JourneyLevel {
  world: number;
  level: number;
  title: string;
  subtitle: string;
  config: Partial<GameConfig>;
  starGoals: {
    oneStar: number;
    twoStar: number;
    threeStar: number;
    metric: "words" | "steps";
    label: string;
  };
}
