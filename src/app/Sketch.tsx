"use client";

import { useEffect, useRef, useState, type CSSProperties } from "react";

/**
 * A pen outline that draws itself around its parent, freshly wobbled every time it mounts,
 * so no two are the same. The parent needs `position: relative`; its border-radius is followed.
 */
export default function Sketch({ delay = 0 }: { delay?: number }) {
  const ref = useRef<SVGSVGElement>(null);
  const [shape, setShape] = useState<{ w: number; h: number; d: [string, string | null]; len: number } | null>(null);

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
      // Big cards get a faint second pass, like going over a line once; small controls just one clean stroke.
      setShape({ w, h, d: [outline(w, h, r, 1), len > 700 ? outline(w, h, r, 1.2) : null], len });
    };
    draw();
    const ro = new ResizeObserver(draw);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const dur = shape ? Math.min(Math.max(shape.len / 900, 0.5), 1.1) : 0;
  return (
    <svg
      ref={ref}
      className="sketch"
      width={shape?.w ?? 0}
      height={shape?.h ?? 0}
      style={{ "--dur": `${dur}s`, "--delay": `${delay}s` } as CSSProperties}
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

/**
 * One hand-drawn loop. Kept calm on purpose: the line breathes by well under a pixel (two slow
 * waves), starts near the top-left like a pen would, and closes with a short, tidy overlap.
 * Points are joined with quadratic curves through their midpoints, so there are no kinks.
 */
function outline(w: number, h: number, r: number, amp: number) {
  const P = perimeter(w, h, r);
  const rand = Math.random;
  const waves = [
    { k: 1 + Math.floor(rand() * 2), a: (0.45 + rand() * 0.25) * amp, p: rand() * 6.28 },
    { k: 3 + Math.floor(rand() * 2), a: (0.15 + rand() * 0.15) * amp, p: rand() * 6.28 },
  ];
  const start = (rand() * 0.06 - 0.03) * P; // around the top-left corner
  const over = 5 + rand() * 5;
  const drift = (rand() < 0.5 ? -1 : 1) * (0.5 + rand() * 0.5) * amp; // the end lands just beside the start
  const step = Math.max(6, Math.min(12, P / 90));
  const pts: [number, number][] = [];
  for (let s = 0; s <= P + over; s += step) {
    const t = (start + s) / P;
    let off = waves.reduce((sum, v) => sum + v.a * Math.sin(t * v.k * 2 * Math.PI + v.p), 0);
    off += (drift * s) / (P + over);
    const [x, y, nx, ny] = along(w, h, r, start + s);
    pts.push([x + nx * off, y + ny * off]);
  }
  const f = (n: number) => n.toFixed(1);
  let d = `M${f(pts[0][0])} ${f(pts[0][1])}`;
  for (let i = 1; i < pts.length - 1; i++) {
    const [x, y] = pts[i];
    const [nx, ny] = pts[i + 1];
    d += `Q${f(x)} ${f(y)} ${f((x + nx) / 2)} ${f((y + ny) / 2)}`;
  }
  const last = pts[pts.length - 1];
  return `${d}L${f(last[0])} ${f(last[1])}`;
}
