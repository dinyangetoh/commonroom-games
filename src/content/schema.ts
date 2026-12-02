import { z } from "zod";

export const COLOURS = ["red", "orange", "yellow", "green", "blue", "purple", "pink", "brown", "black", "white"] as const;
export type Colour = (typeof COLOURS)[number];

const AgeGroupSchema = z.enum(["little", "junior", "teen", "adult", "pro"]);

/**
 * One picture (brief §3.9). `emoji` is the placeholder shown until the AI art for
 * `image` exists; screens prefer `image` when it is set.
 */
export const PictureItemSchema = z.object({
  id: z.string().regex(/^[a-z0-9-]+$/),
  label: z.string().min(1),
  emoji: z.string().min(1),
  image: z.string().optional(),
  colours: z.array(z.enum(COLOURS)).default([]),
  categories: z.array(z.string()).min(1),
  minAge: AgeGroupSchema.default("little"),
  locales: z.array(z.string()).optional(),
});
export type PictureItem = z.infer<typeof PictureItemSchema>;

export const PicturePackSchema = z.object({
  id: z.string(),
  title: z.string(),
  /** Scene name for Spot the Missing Piece ("Breakfast table") */
  scene: z.string(),
  items: z.array(PictureItemSchema).min(4),
});
export type PicturePack = z.infer<typeof PicturePackSchema>;

/** One Odd One Out round: hand-written so the "why" is always a good one. */
export const OddSetSchema = z.object({
  id: z.string(),
  items: z.array(z.string()).min(3).max(6),
  oddId: z.string(),
  reason: z.string(),
  alternatives: z.array(z.object({ id: z.string(), reason: z.string() })).default([]),
  minAge: AgeGroupSchema.default("little"),
  /** 1 concrete (animals vs vehicles) … 3 abstract (things that float) */
  level: z.number().int().min(1).max(3).default(1),
});
export type OddSet = z.infer<typeof OddSetSchema>;

/** Finish the Doodle: a starter outline (SVG path in a 100×100 box) and a prompt. */
export const DoodlePromptSchema = z.object({
  id: z.string(),
  prompt: z.string(),
  icon: z.string(),
  /** SVG path data, drawn as a dashed starter outline */
  outline: z.string(),
  level: z.number().int().min(1).max(3).default(1),
});
export type DoodlePrompt = z.infer<typeof DoodlePromptSchema>;
