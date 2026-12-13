"use client";

import { useEffect, useState, type CSSProperties } from "react";

const TICK_MS = 430;

function shuffled(n: number, not: number[]) {
  const a = Array.from({ length: n }, (_, i) => i);
  for (let tries = 0; tries < 5; tries++) {
    for (let i = n - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    if (a.some((v, i) => v !== not[i])) break;
  }
  return a;
}

/**
 * Song covers riffled like a deck of cards: they split into two piles, then fan back out in a
 * new random order, over and over until `done`, when they square up into one neat stack.
 */
export default function ShuffleDeck({ covers, done }: { covers: string[]; done: boolean }) {
  const n = covers.length;
  // order[k] = which card sits at fan position k
  const [order, setOrder] = useState(() => Array.from({ length: n }, (_, i) => i));
  const [split, setSplit] = useState(false);

  useEffect(() => {
    if (done || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let tick = 0;
    const t = setInterval(() => {
      tick++;
      if (tick % 2) setSplit(true);
      else {
        setOrder((o) => shuffled(n, o));
        setSplit(false);
      }
    }, TICK_MS);
    return () => clearInterval(t);
  }, [done, n]);

  const mid = (n - 1) / 2;
  return (
    <div className={`deck${done ? " done" : ""}`} aria-hidden>
      {covers.map((src, card) => {
        const k = order.indexOf(card);
        let x = (k - mid) * 30;
        let y = Math.abs(k - mid) * 6;
        let r = (k - mid) * 6;
        let z = k;
        if (done) {
          x = (k - mid) * 1.5;
          y = -k * 1.5;
          r = (k % 2 ? 1 : -1) * (1 + k * 0.6);
        } else if (split) {
          // Cut the deck: alternating cards go left/right, so merging interleaves them.
          const left = k % 2 === 0;
          const depth = Math.floor(k / 2);
          x = (left ? -58 : 58) + depth * 3;
          y = -depth * 3;
          r = left ? -9 : 9;
          z = depth;
        }
        return (
          <span key={src + card} className="deck-card" style={{ "--x": `${x}px`, "--y": `${y}px`, "--r": `${r}deg`, zIndex: z } as CSSProperties}>
            {src.startsWith("#") ? <span className="deck-blank" style={{ background: src }} /> : <img src={src} alt="" />}
          </span>
        );
      })}
    </div>
  );
}
