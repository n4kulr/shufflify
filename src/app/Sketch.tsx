"use client";

import { useEffect, useRef, useState, type CSSProperties } from "react";

/**
 * A pen outline that draws itself around its parent, freshly wobbled every time it mounts,
 * so no two are the same. The parent needs `position: relative`; its border-radius is followed.
 */
export default function Sketch({ delay = 0 }: { delay?: number }) {
  const ref = useRef<SVGSVGElement>(null);
  const [shape, setShape] = useState<{ w: number; h: number; d: [string, string]; len: number } | null>(null);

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
      setShape({ w, h, d: [outline(w, h, r, 1), outline(w, h, r, 0.6)], len: perimeter(w, h, r) });
    };
    draw();
    const ro = new ResizeObserver(draw);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const dur = shape ? Math.min(Math.max(shape.len / 1100, 0.35), 0.9) : 0;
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
          <path d={shape.d[1]} pathLength={1} className="pass2" />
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
 * One hand-drawn loop: the line drifts in and out a little (two slow random waves), starts at a
 * random spot and overshoots its own start, the way a pen never quite closes a shape.
 */
function outline(w: number, h: number, r: number, amp: number) {
  const P = perimeter(w, h, r);
  const rand = Math.random;
  const waves = [
    { k: 2 + Math.floor(rand() * 3), a: (0.8 + rand() * 0.6) * amp, p: rand() * 6.28 },
    { k: 6 + Math.floor(rand() * 5), a: (0.4 + rand() * 0.4) * amp, p: rand() * 6.28 },
  ];
  const start = rand() * P;
  const over = 10 + rand() * 18;
  const drift = (rand() < 0.5 ? -1 : 1) * (1 + rand() * 1.5) * amp;
  const step = 5;
  const pts: string[] = [];
  for (let s = 0; s <= P + over; s += step) {
    const t = (start + s) / P;
    let off = waves.reduce((sum, v) => sum + v.a * Math.sin(t * v.k * 2 * Math.PI + v.p), 0);
    off += (drift * s) / (P + over);
    const [x, y, nx, ny] = along(w, h, r, start + s);
    pts.push(`${(x + nx * off).toFixed(1)} ${(y + ny * off).toFixed(1)}`);
  }
  return `M${pts.join("L")}`;
}
