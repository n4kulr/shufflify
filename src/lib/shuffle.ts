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

/**
 * Reorder a shuffled list so that no two neighbours share an artist, moving as little as it can.
 * Goes front to back: a song that clashes with the one before it swaps places with the nearest
 * later song that fits there. If no later song fits (one artist fills the end), the clashing song
 * goes back to the nearest earlier gap where it fits both neighbours. Anything still clashing after
 * that can't be spread and stays. It uses no randomness, so the same seed still gives the same order.
 */
export function spreadArtists<T>(items: readonly T[], artistsOf: (item: T) => readonly string[]): T[] {
  const out = items.slice();
  const artists = new Map(out.map((x) => [x, new Set(artistsOf(x))]));
  // Songs with the same artists clash with exactly the same songs, so failed searches are remembered per artist set.
  const keyOf = new Map(out.map((x) => [x, [...artists.get(x)!].sort().join("\0")]));
  const clash = (a: T, b: T) => {
    const x = artists.get(a)!;
    for (const id of artists.get(b)!) if (x.has(id)) return true;
    return false;
  };
  // Until something moves: nothing after the current spot fits beside `stuckAfter`, and no earlier gap below
  // `noGapBelow.get(key)` fits that key. Without these, a long run by one artist rescans the list for every song.
  let stuckAfter: string | null = null;
  const noGapBelow = new Map<string, number>();
  const moved = () => {
    stuckAfter = null;
    noGapBelow.clear();
  };
  for (let i = 1; i < out.length; i++) {
    if (!clash(out[i - 1], out[i])) continue;
    const prev = keyOf.get(out[i - 1])!;
    if (stuckAfter !== prev) {
      let j = i + 1;
      while (j < out.length && clash(out[i - 1], out[j])) j++;
      if (j < out.length) {
        [out[i], out[j]] = [out[j], out[i]];
        moved();
        continue;
      }
      stuckAfter = prev;
    }
    // Nothing later fits: put out[i] into the nearest earlier gap between two songs it doesn't clash with.
    const key = keyOf.get(out[i])!;
    const floor = noGapBelow.get(key) ?? 0;
    let k = i - 1;
    while (k >= floor && ((k > 0 && clash(out[k - 1], out[i])) || clash(out[k], out[i]))) k--;
    if (k >= floor) {
      out.splice(k, 0, ...out.splice(i, 1));
      moved();
    } else noGapBelow.set(key, i);
  }
  return out;
}

/**
 * The moves for shuffling n rows in place, where each move takes one row out and puts it back
 * somewhere else: move `i` takes the row at index `moves[i]` (always ≥ i) and puts it at index `i`.
 * This is Fisher–Yates done with moves instead of swaps. Each step picks a random row from the
 * part not yet shuffled, so every order is equally likely.
 * The list depends only on n and the seed, so a shuffle that stops part-way can carry on later.
 */
export function inPlaceMoves(n: number, seed: string): number[] {
  const next = createRng(`in-place:${seed}`);
  const moves: number[] = [];
  for (let i = 0; i < n - 1; i++) moves.push(i + randomBelow(next, n - i));
  return moves;
}

/** What `inPlaceMoves` does to a list (for tests and checking). */
export function applyMoves<T>(items: readonly T[], moves: readonly number[]): T[] {
  const out = items.slice();
  moves.forEach((j, i) => out.splice(i, 0, ...out.splice(j, 1)));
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
