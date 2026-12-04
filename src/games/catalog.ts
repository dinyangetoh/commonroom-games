import type { AgeGroup, GameAccent, RoundPattern } from "@/engine/types";

/**
 * Client-safe list of the suite's games: what the Home shelf and game pickers show.
 * Server modules live in `registry.server.ts`.
 */
export interface GameCatalogEntry {
  id: string;
  title: string;
  /** For tight spots such as the phone shelf */
  shortTitle: string;
  /** One line for the game shelf */
  tagline: string;
  accent: GameAccent;
  icon: string;
  minAge: AgeGroup;
  ageLabel: string;
  pattern: RoundPattern;
  status: "ready" | "coming-soon";
  /** Rough length of one game, for the playlist */
  minutes: number;
  /** The 10-second intro: three pictured steps and one spoken line */
  howToPlay: { steps: ReadonlyArray<{ icon: string; text: string }>; spoken: string };
  /** Where the game's own page lives while the game-night flow is being built */
  href?: string;
}

export const GAME_CATALOG: readonly GameCatalogEntry[] = [
  {
    id: "wordshift",
    title: "WordShift",
    shortTitle: "WordShift",
    tagline: "Change one letter to make a new word. Pass it on!",
    accent: "wordshift",
    icon: "🔤",
    minAge: "junior",
    ageLabel: "6+",
    pattern: "turns",
    status: "ready",
    minutes: 8,
    howToPlay: {
      steps: [
        { icon: "🔤", text: "Look at the word" },
        { icon: "☝️", text: "Change one letter" },
        { icon: "✨", text: "Make a new word and pass it on" },
      ],
      spoken: "WordShift! Change one letter to make a new word, then pass it on.",
    },
    href: "/games/wordshift",
  },
  {
    id: "odd-one-out",
    title: "Odd One Out",
    shortTitle: "Odd One Out",
    tagline: "Which picture doesn't belong? Then tell the room why.",
    accent: "odd-one-out",
    icon: "🧩",
    minAge: "little",
    ageLabel: "4+",
    pattern: "simultaneous",
    href: "/host?game=odd-one-out",
    status: "ready",
    minutes: 6,
    howToPlay: {
      steps: [
        { icon: "👀", text: "Look at the pictures" },
        { icon: "👆", text: "Tap the one that doesn't belong" },
        { icon: "🗣️", text: "Tell the room why!" },
      ],
      spoken: "Odd One Out! Tap the picture that doesn't belong, then tell the room why.",
    },
  },
  {
    id: "spot-the-missing",
    title: "Spot the Missing Piece",
    shortTitle: "Spot the Missing",
    tagline: "Look closely. Something disappears. What was it?",
    accent: "spot-the-missing",
    icon: "🔍",
    minAge: "little",
    ageLabel: "4+",
    pattern: "showHideAnswer",
    href: "/host?game=spot-the-missing",
    status: "ready",
    minutes: 5,
    howToPlay: {
      steps: [
        { icon: "👀", text: "Look closely" },
        { icon: "🙈", text: "Something disappears" },
        { icon: "👆", text: "Tap what was missing" },
      ],
      spoken: "Spot the Missing Piece! Look closely. Something will disappear. Tap what was missing.",
    },
  },
  {
    id: "color-hunt",
    title: "Color & Shape Hunt",
    shortTitle: "Shape Hunt",
    tagline: "Tap every tile that matches the rule. Fast fingers!",
    accent: "color-hunt",
    icon: "🔷",
    minAge: "little",
    ageLabel: "4+",
    pattern: "simultaneous",
    href: "/host?game=color-hunt",
    status: "ready",
    minutes: 5,
    howToPlay: {
      steps: [
        { icon: "👂", text: "Hear your rule" },
        { icon: "👆", text: "Tap every tile that matches" },
        { icon: "⚡", text: "Find them all first for a bonus" },
      ],
      spoken: "Color and Shape Hunt! Listen to your rule, then tap every tile that matches. Find them all first for a bonus!",
    },
  },
  {
    id: "finish-the-doodle",
    title: "Finish the Doodle",
    shortTitle: "Doodle",
    tagline: "Turn a squiggle into something wonderful. Every drawing wins!",
    accent: "finish-the-doodle",
    icon: "🖍️",
    minAge: "little",
    ageLabel: "4+",
    pattern: "createRevealAward",
    href: "/host?game=finish-the-doodle",
    status: "ready",
    minutes: 6,
    howToPlay: {
      steps: [
        { icon: "✏️", text: "Finish the drawing" },
        { icon: "📺", text: "See everyone's on the TV" },
        { icon: "🏅", text: "Give out awards" },
      ],
      spoken: "Finish the Doodle! Turn the starter shape into something wonderful. Then we'll look at everyone's drawings and give out awards.",
    },
  },
];

export function getCatalogEntry(id: string): GameCatalogEntry | undefined {
  return GAME_CATALOG.find((g) => g.id === id);
}

export const READY_GAMES = GAME_CATALOG.filter((g) => g.status === "ready");
