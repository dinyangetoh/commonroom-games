import type { GameConfig, JourneyLevel, ModifierCard, PresetKey } from "./types";

export const AVATARS = [
  "🦊",
  "🐼",
  "🦁",
  "🐸",
  "🦉",
  "🐙",
  "🦋",
  "🐢",
  "🦄",
  "🐝",
  "🐧",
  "🐨",
  "🐯",
  "🦖",
  "🐳",
  "🌻",
] as const;

export const REACTION_EMOJIS = ["👏", "🔥", "😂", "🤯", "🎉", "💡"] as const;

export const MODIFIER_CARDS: ModifierCard[] = [
  {
    id: "doublePoints",
    name: "Double Points",
    description: "Every valid word this round scores 2× points!",
    friendly: true,
  },
  {
    id: "reverse",
    name: "Reverse Order",
    description: "Turn order flips to go the other way!",
    friendly: true,
  },
  {
    id: "vowelSwap",
    name: "Vowel Swap",
    description: "You must change a vowel (A, E, I, O, U).",
    friendly: false,
  },
  {
    id: "noE",
    name: "No Letter E",
    description: "Your new word cannot contain the letter E.",
    friendly: false,
  },
  {
    id: "lastLetterOnly",
    name: "Last Letter Only",
    description: "Only the final letter can change this round.",
    friendly: false,
  },
  {
    id: "lightning",
    name: "Lightning Round",
    description: "Turn timer is cut in half for one electric round!",
    friendly: false,
  },
];

export const PRESET_CONFIGS: Record<Exclude<PresetKey, "custom">, GameConfig> = {
  easy: {
    mode: "classic",
    playStyle: "circle",
    preset: "easy",
    wordLength: 4,
    lettersPerTurn: 1,
    position: "any",
    turnSeconds: 60,
    triesPerTurn: null,
    hints: null,
    dictionary: "kids",
    mistakePenalty: 0,
    end: { kind: "rounds", value: 6 }, // matches the "Standard" game-length card
    chainOption: "oneLongChain",
    handicaps: true,
    modifierCards: false,
    allowedInputs: ["draw", "grid", "keyboard"],
    graceWindowMs: 2000,
    readAloud: false,
  },
  normal: {
    mode: "classic",
    playStyle: "circle",
    preset: "normal",
    wordLength: 4,
    lettersPerTurn: 1,
    position: "any",
    turnSeconds: 30,
    triesPerTurn: null,
    hints: 2,
    dictionary: "everyday",
    mistakePenalty: 0,
    end: { kind: "rounds", value: 6 },
    chainOption: "oneLongChain",
    handicaps: true,
    modifierCards: false,
    allowedInputs: ["draw", "grid", "keyboard"],
    graceWindowMs: 2000,
    readAloud: false,
  },
  hard: {
    mode: "classic",
    playStyle: "circle",
    preset: "hard",
    wordLength: 5,
    lettersPerTurn: 2,
    position: "notSameAsLast",
    turnSeconds: 15,
    triesPerTurn: 3,
    hints: 0,
    dictionary: "full",
    mistakePenalty: 2,
    end: { kind: "rounds", value: 6 },
    chainOption: "oneLongChain",
    handicaps: true,
    modifierCards: true,
    allowedInputs: ["grid", "keyboard", "draw"],
    graceWindowMs: 2000,
    readAloud: false,
  },
};

export const GAME_LENGTH_PRESETS = {
  quick: {
    label: "Quick",
    subtitle: "3 rounds · ~5 min",
    end: { kind: "rounds" as const, value: 3 },
  },
  standard: {
    label: "Standard",
    subtitle: "6 rounds · ~12 min",
    end: { kind: "rounds" as const, value: 6 },
  },
  long: {
    label: "Long",
    subtitle: "20-word chain · ~20 min",
    end: { kind: "words" as const, value: 20 },
  },
  arena: {
    label: "Arena Event",
    subtitle: "15 words · 30s each",
    end: { kind: "words" as const, value: 15 },
  },
};

export function createConfigFromPreset(
  preset: Exclude<PresetKey, "custom">,
  overrides: Partial<GameConfig> = {}
): GameConfig {
  const base = PRESET_CONFIGS[preset];
  const merged: GameConfig = {
    ...base,
    ...overrides,
    end: overrides.end ?? { ...base.end },
    allowedInputs: overrides.allowedInputs ?? [...base.allowedInputs],
  };

  // Mode-aware sensible defaults when mode is switched
  if (overrides.mode === "target" && !overrides.end) {
    merged.end = { kind: "target" };
  } else if (overrides.mode === "bomb" && !overrides.end) {
    merged.end = { kind: "lastStanding" };
  } else if (overrides.mode === "survival" && !overrides.end) {
    merged.end = { kind: "lastStanding" };
  } else if (overrides.mode === "sprint" && !overrides.end) {
    merged.end = { kind: "time", value: 60 };
    merged.turnSeconds = 60;
  } else if (overrides.mode === "fastest") {
    merged.playStyle = "arena";
    if (!overrides.end) merged.end = { kind: "words", value: 15 };
  }

  return merged;
}

/** World 1: "First Steps" — directly from the WordShift Pitch & Feature Spec */
export const JOURNEY_WORLD_1: JourneyLevel[] = [
  {
    world: 1,
    level: 1,
    title: "Warm Up",
    subtitle: "3 letters, any position, 60s",
    config: {
      mode: "classic",
      playStyle: "solo",
      preset: "easy",
      wordLength: 3,
      position: "any",
      turnSeconds: 60,
      hints: null,
      dictionary: "kids",
      end: { kind: "words", value: 5 },
      startWord: "CAT",
    },
    starGoals: {
      oneStar: 3,
      twoStar: 4,
      threeStar: 5,
      metric: "words",
      label: "Build a 5-word chain",
    },
  },
  {
    world: 1,
    level: 2,
    title: "Cat to Dog",
    subtitle: "Target Ladder: CAT → DOG",
    config: {
      mode: "target",
      playStyle: "solo",
      preset: "easy",
      wordLength: 3,
      position: "any",
      turnSeconds: null,
      hints: null,
      dictionary: "kids",
      end: { kind: "target" },
      coop: true,
      startWord: "CAT",
      targetWord: "DOG",
      targetPar: 3,
    },
    starGoals: {
      oneStar: 6,
      twoStar: 5,
      threeStar: 3,
      metric: "steps",
      label: "Reach DOG in 3 steps",
    },
  },
  {
    world: 1,
    level: 3,
    title: "Four-Letter Flow",
    subtitle: "4 letters, any position, 45s",
    config: {
      mode: "classic",
      playStyle: "solo",
      preset: "easy",
      wordLength: 4,
      position: "any",
      turnSeconds: 45,
      hints: 3,
      dictionary: "kids",
      end: { kind: "words", value: 8 },
      startWord: "COLD",
    },
    starGoals: {
      oneStar: 4,
      twoStar: 6,
      threeStar: 8,
      metric: "words",
      label: "Build an 8-word chain",
    },
  },
  {
    world: 1,
    level: 4,
    title: "Warming Up",
    subtitle: "Target Ladder: COLD → WARM",
    config: {
      mode: "target",
      playStyle: "solo",
      preset: "easy",
      wordLength: 4,
      position: "any",
      turnSeconds: null,
      hints: 3,
      dictionary: "kids",
      end: { kind: "target" },
      coop: true,
      startWord: "COLD",
      targetWord: "WARM",
      targetPar: 4,
    },
    starGoals: {
      oneStar: 8,
      twoStar: 6,
      threeStar: 4,
      metric: "steps",
      label: "Reach WARM in 4 steps",
    },
  },
  {
    world: 1,
    level: 5,
    title: "Tail Spin",
    subtitle: "4 letters, last letter only!",
    config: {
      mode: "classic",
      playStyle: "solo",
      preset: "normal",
      wordLength: 4,
      position: "last",
      turnSeconds: 45,
      hints: 3,
      dictionary: "everyday",
      end: { kind: "words", value: 6 },
      startWord: "COLD",
    },
    starGoals: {
      oneStar: 3,
      twoStar: 5,
      threeStar: 6,
      metric: "words",
      label: "6 words changing only the last letter",
    },
  },
  {
    world: 1,
    level: 6,
    title: "60-Second Sprint",
    subtitle: "Build the longest chain in 60 seconds",
    config: {
      mode: "sprint",
      playStyle: "solo",
      preset: "normal",
      wordLength: 4,
      position: "any",
      turnSeconds: 60,
      hints: 2,
      dictionary: "everyday",
      end: { kind: "time", value: 60 },
      startWord: "SHIP",
    },
    starGoals: {
      oneStar: 5,
      twoStar: 8,
      threeStar: 12,
      metric: "words",
      label: "Chain 12 words in 60s",
    },
  },
  {
    world: 1,
    level: 7,
    title: "Head to Tail",
    subtitle: "Target Ladder: HEAD → TAIL",
    config: {
      mode: "target",
      playStyle: "solo",
      preset: "normal",
      wordLength: 4,
      position: "any",
      turnSeconds: null,
      hints: 2,
      dictionary: "everyday",
      end: { kind: "target" },
      coop: true,
      startWord: "HEAD",
      targetWord: "TAIL",
      targetPar: 5,
    },
    starGoals: {
      oneStar: 9,
      twoStar: 7,
      threeStar: 5,
      metric: "steps",
      label: "Reach TAIL in 5 steps",
    },
  },
  {
    world: 1,
    level: 8,
    title: "Under Pressure",
    subtitle: "4 letters, 30s timer, 2 hints only",
    config: {
      mode: "classic",
      playStyle: "solo",
      preset: "normal",
      wordLength: 4,
      position: "any",
      turnSeconds: 30,
      hints: 2,
      dictionary: "everyday",
      end: { kind: "words", value: 10 },
      startWord: "LAKE",
    },
    starGoals: {
      oneStar: 5,
      twoStar: 8,
      threeStar: 10,
      metric: "words",
      label: "Build a 10-word chain",
    },
  },
  {
    world: 1,
    level: 9,
    title: "Wild Cards",
    subtitle: "4 letters + Modifier Cards!",
    config: {
      mode: "classic",
      playStyle: "solo",
      preset: "normal",
      wordLength: 4,
      position: "any",
      turnSeconds: 35,
      hints: 2,
      dictionary: "everyday",
      modifierCards: true,
      end: { kind: "words", value: 10 },
      startWord: "STAR",
    },
    starGoals: {
      oneStar: 5,
      twoStar: 8,
      threeStar: 10,
      metric: "words",
      label: "10 words with Modifier Cards",
    },
  },
  {
    world: 1,
    level: 10,
    title: "Boss: Stone to Shark",
    subtitle: "5 letters Target Ladder: STONE → SHARK",
    config: {
      mode: "target",
      playStyle: "solo",
      preset: "normal",
      wordLength: 5,
      position: "any",
      turnSeconds: null,
      hints: 2,
      dictionary: "everyday",
      end: { kind: "target" },
      coop: true,
      startWord: "STONE",
      targetWord: "SHARK",
      targetPar: 4,
    },
    starGoals: {
      oneStar: 8,
      twoStar: 6,
      threeStar: 4,
      metric: "steps",
      label: "Defeat the Boss in 4 steps",
    },
  },
];
