import animals from "./packs/animals.json";
import clothes from "./packs/clothes.json";
import doodles from "./packs/doodles.json";
import kitchen from "./packs/kitchen.json";
import naija from "./packs/naija.json";
import nature from "./packs/nature.json";
import oddSets from "./packs/odd-one-out.json";
import toys from "./packs/toys.json";
import vehicles from "./packs/vehicles.json";
import {
  DoodlePromptSchema,
  OddSetSchema,
  PicturePackSchema,
  type DoodlePrompt,
  type OddSet,
  type PictureItem,
  type PicturePack,
} from "./schema";

export type { DoodlePrompt, OddSet, PictureItem, PicturePack } from "./schema";

/**
 * Content packs, checked with Zod when first loaded. New packs ship by adding a JSON file
 * here; later the same files can be fetched by URL from a CDN with no change to games.
 */
export const PICTURE_PACKS: readonly PicturePack[] = [animals, kitchen, toys, vehicles, naija, nature, clothes].map(
  (raw) => PicturePackSchema.parse(raw)
);

const pictures = new Map<string, PictureItem>();
for (const pack of PICTURE_PACKS) for (const item of pack.items) if (!pictures.has(item.id)) pictures.set(item.id, item);

export function getPicture(id: string): PictureItem | undefined {
  return pictures.get(id);
}

export function getPack(id: string): PicturePack | undefined {
  return PICTURE_PACKS.find((p) => p.id === id);
}

export const ODD_SETS: readonly OddSet[] = OddSetSchema.array().parse(oddSets);
export const DOODLE_PROMPTS: readonly DoodlePrompt[] = DoodlePromptSchema.array().parse(doodles);

/** Every picture id a set or pack refers to must exist (checked by tests). */
export function missingPictureIds(): string[] {
  const missing = new Set<string>();
  for (const set of ODD_SETS) {
    for (const id of [...set.items, set.oddId, ...set.alternatives.map((a) => a.id)]) {
      if (!pictures.has(id)) missing.add(id);
    }
    if (!set.items.includes(set.oddId)) missing.add(`${set.id}: odd not in items`);
  }
  return [...missing];
}
