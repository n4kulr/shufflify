import { describe, expect, it } from "vitest";
import { newSeed, shuffle } from "./shuffle";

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
