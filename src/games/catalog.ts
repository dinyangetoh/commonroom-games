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
    status: "coming-soon",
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
    status: "coming-soon",
  },
];

export function getCatalogEntry(id: string): GameCatalogEntry | undefined {
  return GAME_CATALOG.find((g) => g.id === id);
}
