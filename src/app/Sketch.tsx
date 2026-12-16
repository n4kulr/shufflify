"use client";

import { useEffect, useRef, useState, type CSSProperties } from "react";

/** When the last outline was told to start drawing, so a batch coming into view draws one after another. */
let queueEnd = 0;
const GAP = 0.05; // seconds between outlines entering view together

/**
 * A pen outline that draws itself around its parent, freshly wobbled every time it mounts,
 * so no two are the same. The parent needs `position: relative`; its border-radius is followed.
 * It waits until it scrolls into view, then draws, after `delay` or after the outline before it.
 * It also sets `--edge` on the parent: a clip path tracing the line's outer edge, so controls
 * that opt in (`clip-path: var(--edge)`) never show fill outside their own wobbly line.
 */
export default function Sketch({ delay = 0 }: { delay?: number }) {
  const ref = useRef<SVGSVGElement>(null);
  const [shape, setShape] = useState<{ w: number; h: number; d: [string, string | null]; len: number } | null>(null);
  const [start, setStart] = useState<number | null>(null);

  // Start drawing once on screen. Uses the element's own window, so it also works in the floating guide.
  useEffect(() => {
    const svg = ref.current;
    const win = svg?.ownerDocument.defaultView;
    if (!svg || !win?.IntersectionObserver) return setStart(delay);
    const io = new win.IntersectionObserver((entries) => {
      if (!entries.some((e) => e.isIntersecting)) return;
      io.disconnect();
      const now = performance.now() / 1000;
      const wait = Math.max(delay, queueEnd - now);
      queueEnd = now + wait + GAP;
      setStart(wait);
    });
    io.observe(svg.parentElement ?? svg);
    return () => io.disconnect();
  }, [delay]);

  useEffect(() => {
    const el = ref.current?.parentElement;
    if (!el) return;
    let size = "";
    const draw = () => {
      const w = el.offsetWidth;
      const h = el.offsetHeight;
      if (!w || !h || `${w}x${h}` === size) return;
      size = `${w}x${h}`;
      const r = Math.min(parseFloat(getComputedStyle(el).borderTopLeftRadius) || 0, h / 2, w / 2);
      // Redraws on resize keep the same mounted <path>, so the pen animation doesn't replay.
      const len = perimeter(w, h, r);
      // Small boxes get a much steadier hand: the same sub-pixel wobble reads as wonky on a short side.
      const amp = Math.min(1, Math.max(0.25, Math.min(w, h) / 160));
      const main = wobble(len, amp);
      el.style.setProperty("--edge", `path("${outline(w, h, r, main, EDGE)}")`);
      // Big cards get a faint second pass, like going over a line once; small controls just one clean stroke.
      setShape({ w, h, d: [outline(w, h, r, main), len > 700 ? outline(w, h, r, wobble(len, 1.2 * amp)) : null], len });
    };
    draw();
    const ro = new (el.ownerDocument.defaultView?.ResizeObserver ?? ResizeObserver)(draw);
    ro.observe(el);
    return () => {
      ro.disconnect();
      el.style.removeProperty("--edge");
    };
  }, []);

  const dur = shape ? Math.min(Math.max(shape.len / 900, 0.5), 1.1) : 0;
  return (
    <svg
      ref={ref}
      className={`sketch${start === null ? "" : " on"}`}
      width={shape?.w ?? 0}
      height={shape?.h ?? 0}
      style={{ "--dur": `${dur}s`, "--delay": `${start ?? delay}s` } as CSSProperties}
      aria-hidden
    >
      {shape && (
        <>
          <path d={shape.d[0]} pathLength={1} />
          {shape.d[1] && <path d={shape.d[1]} pathLength={1} className="pass2" />}
        </>
      )}
    </svg>
  );
}

const INSET = 1.5;
/** How far the clip sits outside the line's centre. Well inside its outer edge (stroke is 2.3), so the fill's anti-aliased rim stays under ink. */
const EDGE = 0.3;

function perimeter(w: number, h: number, r: number) {
  const iw = w - 2 * INSET;
  const ih = h - 2 * INSET;
  const ri = Math.max(r - INSET, 0);
  return 2 * (iw - 2 * ri) + 2 * (ih - 2 * ri) + 2 * Math.PI * ri;
}

/** Point and outward normal at distance `s` along a rounded rect, starting top-left, clockwise. */
function along(w: number, h: number, r: number, s: number): [number, number, number, number] {
  const x0 = INSET;
  const y0 = INSET;
  const iw = w - 2 * INSET;
  const ih = h - 2 * INSET;
  const ri = Math.max(r - INSET, 0);
  const ew = iw - 2 * ri;
  const eh = ih - 2 * ri;
  const q = (Math.PI * ri) / 2;
  const corner = (cx: number, cy: number, a0: number, t: number): [number, number, number, number] => {
    const a = a0 + (t / (q || 1)) * (Math.PI / 2);
    return [cx + ri * Math.cos(a), cy + ri * Math.sin(a), Math.cos(a), Math.sin(a)];
  };
  const P = 2 * ew + 2 * eh + 4 * q;
  s = ((s % P) + P) % P;
  if (s < ew) return [x0 + ri + s, y0, 0, -1];
  s -= ew;
  if (s < q) return corner(x0 + iw - ri, y0 + ri, -Math.PI / 2, s);
  s -= q;
  if (s < eh) return [x0 + iw, y0 + ri + s, 1, 0];
  s -= eh;
  if (s < q) return corner(x0 + iw - ri, y0 + ih - ri, 0, s);
  s -= q;
  if (s < ew) return [x0 + iw - ri - s, y0 + ih, 0, 1];
  s -= ew;
  if (s < q) return corner(x0 + ri, y0 + ih - ri, Math.PI / 2, s);
  s -= q;
  if (s < eh) return [x0, y0 + ih - ri - s, -1, 0];
  s -= eh;
  return corner(x0 + ri, y0 + ri, Math.PI, s);
}

type Wobble = { waves: { k: number; a: number; p: number }[]; start: number };

/** The random part of a line, kept separate so the clip path can trace exactly the same wobble. */
function wobble(P: number, amp: number): Wobble {
  const rand = Math.random;
  return {
    waves: [
      { k: 1 + Math.floor(rand() * 2), a: (0.45 + rand() * 0.25) * amp, p: rand() * 6.28 },
      { k: 3 + Math.floor(rand() * 2), a: (0.15 + rand() * 0.15) * amp, p: rand() * 6.28 },
    ],
    start: (rand() * 0.04 - 0.02) * P, // around the top-left corner, like a pen would
  };
}

/**
 * One hand-drawn loop. Kept calm on purpose: the line breathes by well under a pixel (two slow
 * waves that repeat exactly once per lap), and starts near the top-left like a pen would.
 * Straight sides are sampled sparsely, corners densely, so corners stay truly round. Points are
 * joined with quadratic curves through their midpoints and the loop is closed, so there are no
 * kinks and no seam where it ends. With `grow`, it's the region out to `grow` px beyond the line.
 */
function outline(w: number, h: number, r: number, wb: Wobble, grow = 0) {
  const P = perimeter(w, h, r);
  const ri = Math.max(r - INSET, 0);
  const ew = w - 2 * INSET - 2 * ri;
  const eh = h - 2 * INSET - 2 * ri;
  const q = (Math.PI * ri) / 2;
  const sideStep = Math.max(6, Math.min(12, P / 90));
  // Positions along the loop: each piece split evenly, corners into ~2px steps.
  const at: number[] = [];
  let s0 = 0;
  for (const [len, corner] of [[ew, 0], [q, 1], [eh, 0], [q, 1], [ew, 0], [q, 1], [eh, 0], [q, 1]] as const) {
    if (len <= 0) continue;
    const n = corner ? Math.max(4, Math.ceil(len / 2)) : Math.max(1, Math.ceil(len / sideStep));
    for (let k = 0; k < n; k++) at.push(s0 + (len * k) / n);
    s0 += len;
  }
  // Begin where the pen starts.
  const from = (((wb.start % P) + P) % P);
  let first = at.findIndex((v) => v >= from);
  if (first < 0) first = 0;
  const order = [...at.slice(first), ...at.slice(0, first)];

  const pts = order.map((sv): [number, number] => {
    const t = sv / P;
    const off = wb.waves.reduce((sum, v) => sum + v.a * Math.sin(t * v.k * 2 * Math.PI + v.p), 0) + grow;
    const [x, y, nx, ny] = along(w, h, r, sv);
    return [x + nx * off, y + ny * off];
  });
  const f = (n: number) => n.toFixed(2);
  const mid = (a: [number, number], b: [number, number]) => `${f((a[0] + b[0]) / 2)} ${f((a[1] + b[1]) / 2)}`;
  const n = pts.length;
  let d = `M${mid(pts[n - 1], pts[0])}`;
  for (let i = 0; i < n; i++) d += `Q${f(pts[i][0])} ${f(pts[i][1])} ${mid(pts[i], pts[(i + 1) % n])}`;
  return `${d}Z`;
}
