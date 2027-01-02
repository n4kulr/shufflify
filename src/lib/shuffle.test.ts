import { describe, expect, it } from "vitest";
import { newSeed, shuffle, spreadArtists } from "./shuffle";

const range = (n: number) => Array.from({ length: n }, (_, i) => i);

describe("shuffle", () => {
  it("is a permutation", () => {
    const input = range(500);
    const out = shuffle(input, "abc");
    expect(out).toHaveLength(500);
    expect([...out].sort((a, b) => a - b)).toEqual(input);
  });

  it("is deterministic per seed and differs across seeds", () => {
    expect(shuffle(range(50), "2026-12-11")).toEqual(shuffle(range(50), "2026-12-11"));
    expect(shuffle(range(50), "2026-12-11")).not.toEqual(shuffle(range(50), "2026-12-12"));
  });

  it("does not mutate the input", () => {
    const input = range(10);
    shuffle(input, "x");
    expect(input).toEqual(range(10));
  });

  it("is roughly uniform over positions", () => {
    // Where does item 0 of 5 land across 20k seeds? Each slot should get ~4000.
    const counts = [0, 0, 0, 0, 0];
    for (let s = 0; s < 20000; s++) counts[shuffle(range(5), `seed-${s}`).indexOf(0)]++;
    for (const c of counts) expect(Math.abs(c - 4000)).toBeLessThan(250);
  });

  it("handles empty and single-item lists", () => {
    expect(shuffle([], "x")).toEqual([]);
    expect(shuffle(["a"], "x")).toEqual(["a"]);
  });
});

describe("newSeed", () => {
  it("looks like xxxx-xxxx and varies", () => {
    const a = newSeed();
    expect(a).toMatch(/^[a-z2-9]{4}-[a-z2-9]{4}$/);
    expect(newSeed()).not.toEqual(a);
  });
});

describe("spreadArtists", () => {
  type Song = { id: number; artists: string[] };
  const by = (s: Song) => s.artists;
  const clashes = (list: Song[]) => list.slice(1).filter((s, i) => s.artists.some((a) => list[i].artists.includes(a))).length;
  /** `counts[k]` songs by artist k, shuffled with `seed`. */
  const playlist = (counts: number[], seed: string) =>
    shuffle(
      counts.flatMap((n, k) => Array.from({ length: n }, () => ({ artists: [`a${k}`] }))).map((s, id) => ({ id, ...s })),
      seed,
    );

  it("leaves no two songs by the same artist side by side when that's possible, and keeps every song", () => {
    for (let s = 0; s < 200; s++) {
      const list = playlist([12, 9, 6, 5, 3, 1, 1, 1], `spread-${s}`);
      const out = spreadArtists(list, by);
      expect(clashes(out)).toBe(0);
      expect(out.map((x) => x.id).sort((a, b) => a - b)).toEqual(list.map((x) => x.id).sort((a, b) => a - b));
    }
  });

  it("counts a shared featured artist as a clash", () => {
    const list = [
      { id: 0, artists: ["a", "b"] },
      { id: 1, artists: ["b"] },
      { id: 2, artists: ["c"] },
    ];
    expect(clashes(spreadArtists(list, by))).toBe(0);
  });

  it("changes nothing when nothing clashes, and is the same every time", () => {
    const list = playlist(Array(40).fill(1), "x");
    expect(spreadArtists(list, by)).toEqual(list);
    const mixed = playlist([10, 10, 10], "y");
    expect(spreadArtists(mixed, by)).toEqual(spreadArtists(mixed, by));
  });

  it("does what it can when one artist is most of the playlist", () => {
    // 10 by one artist and 4 others: at best 5 of them have to sit together (10 − (4 + 1)).
    for (let s = 0; s < 50; s++) expect(clashes(spreadArtists(playlist([10, 1, 1, 1, 1], `d-${s}`), by))).toBe(5);
  });

  it("stays quick on a huge playlist that's nearly all one artist", () => {
    const list = playlist([9000, 1000], "big");
    const started = performance.now();
    expect(clashes(spreadArtists(list, by))).toBe(9000 - 1001);
    expect(performance.now() - started).toBeLessThan(500);
  });

  it("songs with no artists never clash", () => {
    const list = [{ id: 0, artists: [] }, { id: 1, artists: [] }];
    expect(spreadArtists(list, by)).toEqual(list);
  });
});
