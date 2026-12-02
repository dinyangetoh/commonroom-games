import type { AgeGroup } from "@/engine/types";

/** Picture avatars (placeholders until the AI-art animal set lands). */
export const AVATAR_CHOICES = ["🦊", "🦉", "🐱", "🐸", "🐝", "🦁", "🐳", "🐼", "🐰", "🐢", "🦄", "🐙"] as const;

/** Mode-independent pastel fills; text on them is always ink (#2E2420). */
export const AVATAR_PASTELS = ["#F2B9A5", "#B8D2A8", "#F3D48E", "#AFC8E2", "#DDB3D2"] as const;

export function pastelFor(key: string): string {
  let hash = 0;
  for (let i = 0; i < key.length; i++) hash = (hash * 31 + key.charCodeAt(i)) >>> 0;
  return AVATAR_PASTELS[hash % AVATAR_PASTELS.length];
}

/** Age groups as pictures, so nobody has to read (brief §3.3). Pro is opt-in from settings. */
export const AGE_CHOICES: ReadonlyArray<{ id: AgeGroup; emoji: string; label: string; range: string }> = [
  { id: "little", emoji: "🧸", label: "Little", range: "4–5" },
  { id: "junior", emoji: "🎒", label: "Junior", range: "6–9" },
  { id: "teen", emoji: "🎧", label: "Teen", range: "10–14" },
  { id: "adult", emoji: "☕", label: "Adult", range: "15+" },
];

export const AGE_LABEL: Record<AgeGroup, string> = {
  little: "Little",
  junior: "Junior",
  teen: "Teen",
  adult: "Adult",
  pro: "Pro",
};
