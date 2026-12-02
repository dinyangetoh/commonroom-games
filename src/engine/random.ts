/** Randomness that works on the server (Node 20+) and in the browser. */
function bytes(n: number): Uint8Array {
  return globalThis.crypto.getRandomValues(new Uint8Array(n));
}

export function randomHex(byteCount: number): string {
  return Array.from(bytes(byteCount), (b) => b.toString(16).padStart(2, "0")).join("");
}

/** A unique id (UUID v4). */
export function uuid(): string {
  return globalThis.crypto.randomUUID();
}

/** Uniform integer in [min, max). */
export function randomInt(min: number, max: number): number {
  const span = max - min;
  const [n] = globalThis.crypto.getRandomValues(new Uint32Array(1));
  return min + (n % span);
}
