/** Randomness that works on the server (Node 20+) and in the browser. */
function bytes(n: number): Uint8Array {
  return globalThis.crypto.getRandomValues(new Uint8Array(n));
}

export function randomHex(byteCount: number): string {
  return Array.from(bytes(byteCount), (b) => b.toString(16).padStart(2, "0")).join("");
}

/** A unique id (UUID v4). Falls back to getRandomValues on plain HTTP (e.g. local Wi-Fi). */
export function uuid(): string {
  if (typeof globalThis.crypto?.randomUUID === "function") {
    return globalThis.crypto.randomUUID();
  }
  const b = bytes(16);
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  const hex = Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

/** Uniform integer in [min, max). */
export function randomInt(min: number, max: number): number {
  const span = max - min;
  const [n] = globalThis.crypto.getRandomValues(new Uint32Array(1));
  return min + (n % span);
}
