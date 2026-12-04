"use client";

import { FAMILY_CODE_ALPHABET, FAMILY_CODE_LENGTH, type NamesEntry } from "./docs";

/**
 * The family code, made on the device. From it the device derives:
 * - a lookup hash (sent to the server to find the household; the server stores a hash of it), and
 * - an AES-GCM key that encrypts names (never leaves the device).
 * Without the code the server can't read the names, and neither can anyone who copies the database.
 */

const enc = new TextEncoder();
const LOOKUP_LABEL = "crg-family-lookup-v1:";
const KEY_ID_LABEL = "crg-family-key-id-v1:";
const KEY_SALT = enc.encode("crg-family-names-v1");
const KEY_ITERATIONS = 150_000;

const b64url = (bytes: ArrayBuffer | Uint8Array) =>
  btoa(String.fromCharCode(...new Uint8Array(bytes)))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
const fromB64url = (s: string) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));

/** WebCrypto needs a secure page (HTTPS or localhost); plain-HTTP Wi-Fi addresses don't have it. */
export function cryptoAvailable(): boolean {
  return typeof globalThis.crypto?.subtle?.digest === "function";
}

export function generateFamilyCode(): string {
  const out: string[] = [];
  const n = FAMILY_CODE_ALPHABET.length;
  const limit = 256 - (256 % n); // reject the top so every character is equally likely
  while (out.length < FAMILY_CODE_LENGTH) {
    for (const b of crypto.getRandomValues(new Uint8Array(32))) {
      if (b < limit && out.length < FAMILY_CODE_LENGTH) out.push(FAMILY_CODE_ALPHABET[b % n]);
    }
  }
  return out.join("");
}

const sha256 = async (text: string) => crypto.subtle.digest("SHA-256", enc.encode(text));

/** What the server sees: enough to find the household, useless for reading names */
export async function lookupFor(code: string): Promise<string> {
  return b64url(await sha256(LOOKUP_LABEL + code));
}

/** A short public id for the key, so devices can tell which code encrypted a backup */
export async function keyIdFor(code: string): Promise<string> {
  return b64url(await sha256(KEY_ID_LABEL + code)).slice(0, 16);
}

const keys = new Map<string, Promise<CryptoKey>>();
export function keyFor(code: string): Promise<CryptoKey> {
  if (!keys.has(code)) {
    keys.set(
      code,
      crypto.subtle
        .importKey("raw", enc.encode(code), "PBKDF2", false, ["deriveKey"])
        .then((base) =>
          crypto.subtle.deriveKey(
            { name: "PBKDF2", hash: "SHA-256", salt: KEY_SALT, iterations: KEY_ITERATIONS },
            base,
            { name: "AES-GCM", length: 256 },
            false,
            ["encrypt", "decrypt"]
          )
        )
    );
  }
  return keys.get(code)!;
}

/** Encrypts one name, bound to its person (an entry can't be swapped onto someone else) */
export async function encryptName(key: CryptoKey, memberId: string, name: string, updatedAt: number): Promise<NamesEntry> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = await crypto.subtle.encrypt({ name: "AES-GCM", iv, additionalData: enc.encode(memberId) }, key, enc.encode(name));
  return { iv: b64url(iv), ct: b64url(ct), updatedAt };
}

/** null if this key didn't encrypt it (a different family code) or it was tampered with */
export async function decryptName(key: CryptoKey, memberId: string, entry: NamesEntry): Promise<string | null> {
  try {
    const plain = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: fromB64url(entry.iv), additionalData: enc.encode(memberId) },
      key,
      fromB64url(entry.ct)
    );
    return new TextDecoder().decode(plain);
  } catch {
    return null;
  }
}
