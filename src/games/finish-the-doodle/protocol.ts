import { z } from "zod";
import type { RoomSnapshot } from "@/engine/types";
import type { DoodleConfig } from "./config";

/** Crayon colours: ink, tomato, mustard, leaf, sky, plum. */
export const DOODLE_COLOURS = ["#2E2420", "#C8472A", "#E3A72F", "#3E7A3A", "#2F6FAE", "#9A3F86"] as const;

/** One stroke: colour index, width, and x,y pairs in a 1000×1000 box. */
export const StrokeSchema = z.object({
  c: z.number().int().min(0).max(DOODLE_COLOURS.length - 1),
  w: z.number().int().min(4).max(60),
  p: z.array(z.number().int().min(0).max(1000)).min(2).max(4000),
});
export type Stroke = z.infer<typeof StrokeSchema>;

/** Kept small: at most 300 strokes and 8,000 points per drawing. */
export const DrawingSchema = z
  .array(StrokeSchema)
  .max(300)
  .refine((strokes) => strokes.reduce((n, s) => n + s.p.length / 2, 0) <= 8000, "That drawing is too big.");

export const AWARDS = [
  { id: "funniest", title: "Funniest", icon: "😂" },
  { id: "most-colourful", title: "Most Colourful", icon: "🌈" },
  { id: "wildest", title: "Wildest", icon: "🤪" },
  { id: "best-animal", title: "Best Animal", icon: "🐾" },
  { id: "most-creative", title: "Most Creative", icon: "💡" },
  { id: "cutest", title: "Cutest", icon: "🥰" },
] as const;
export type AwardId = (typeof AWARDS)[number]["id"];
export const BRAVE_ARTIST = { id: "brave-artist", title: "Brave Artist", icon: "🎨" } as const;

export interface DoodleEntry {
  ownerId: string;
  strokes: Stroke[];
  /** Award ids this drawing has received (with repeats) */
  awards: string[];
}

export interface DoodleView {
  phase: "draw" | "gallery" | "awards" | "finished";
  phaseEndsAt: number | null;
  prompt: { text: string; icon: string; outline: string };
  /** Who has finished drawing (never what they drew, until the gallery) */
  submittedIds: string[];
  turn: string | null;
  /** Gallery: the drawing on the TV now, and how far through we are */
  current: DoodleEntry | null;
  shown: number;
  total: number;
  /** Host only: the drawings still to come, so one can be hidden before the TV shows it */
  upcoming: Array<{ ownerId: string; strokes: Stroke[]; hidden: boolean }>;
  /** Awards phase and after: every drawing that was shown */
  entries: DoodleEntry[];
  /** Awards this device's players have given: awarderId → { awardId: ownerId } */
  myGiven: Record<string, Record<string, string>>;
  /** How many awards each of this device's players may give */
  tokens: number;
  doneIds: string[];
  players: Array<{ id: string; name: string; avatar: string; ageGroup: string }>;
}

export type DoodleSnapshot = RoomSnapshot<DoodleConfig, DoodleView>;

export type DoodleAction =
  | { type: "submit"; strokes: Stroke[] }
  | { type: "award"; awardId: AwardId; ownerId: string }
  | { type: "doneAwarding" };

export type DoodleHostCommand = { type: "hide"; ownerId: string; hidden: boolean } | { type: "next" };
