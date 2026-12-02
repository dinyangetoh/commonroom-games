/**
 * Pure seeded PRNG (Mulberry32) — returns [value in 0..1, nextState].
 * Never uses Math.random(), so every game can be replayed deterministically
 * from its seed and move sequence.
 */
export function nextRandom(state: number): [number, number] {
  let t = (state + 0x6d2b79f5) | 0;
  const nextState = t;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  const value = ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  return [value, nextState];
}

export function nextInt(state: number, minInclusive: number, maxExclusive: number): [number, number] {
  const [val, nextState] = nextRandom(state);
  const span = Math.max(1, maxExclusive - minInclusive);
  return [minInclusive + Math.floor(val * span), nextState];
}

export function pickRandom<T>(items: readonly T[], state: number): [T, number] {
  if (items.length === 0) {
    throw new Error("Cannot pick from an empty array");
  }
  const [idx, nextState] = nextInt(state, 0, items.length);
  return [items[idx], nextState];
}
