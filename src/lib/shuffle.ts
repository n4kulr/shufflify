import { createHash, randomBytes } from "node:crypto";

/**
 * A seeded PRNG (sfc32) whose 128-bit state comes from SHA-256 of the seed string,
 * so any string ("2026-12-11", "lucky", "k3f9-x2pq") maps to a well-mixed stream.
 */
export function createRng(seed: string): () => number {
  const h = createHash("sha256").update(seed).digest();
  let a = h.readUInt32LE(0);
  let b = h.readUInt32LE(4);
  let c = h.readUInt32LE(8);
  let d = h.readUInt32LE(12);

  const next = (): number => {
    const t = (((a + b) >>> 0) + d) >>> 0;
    d = (d + 1) >>> 0;
    a = b ^ (b >>> 9);
    b = (c + (c << 3)) >>> 0;
    c = (c << 21) | (c >>> 11);
    c = (c + t) >>> 0;
    return t;
  };

  // Discard early outputs so the state is fully mixed.
  for (let i = 0; i < 15; i++) next();
  return next;
}

/** Unbiased integer in [0, n) via rejection sampling on 32-bit output. */
function randomBelow(next: () => number, n: number): number {
  const limit = 0x1_0000_0000 - (0x1_0000_0000 % n);
  let x: number;
  do {
    x = next();
  } while (x >= limit);
  return x % n;
}

/** Fisher–Yates: every ordering is equally likely. Same seed → same order. */
export function shuffle<T>(items: readonly T[], seed: string): T[] {
  const out = items.slice();
  const next = createRng(seed);
  for (let i = out.length - 1; i > 0; i--) {
    const j = randomBelow(next, i + 1);
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

const ALPHABET = "abcdefghjkmnpqrstuvwxyz23456789"; // no look-alikes (i/l/1, o/0)

/** A short, human-friendly random seed like "k3f9-x2pq". */
export function newSeed(): string {
  const bytes = randomBytes(8);
  let s = "";
  for (let i = 0; i < 8; i++) {
    if (i === 4) s += "-";
    s += ALPHABET[bytes[i] % ALPHABET.length];
  }
  return s;
}
