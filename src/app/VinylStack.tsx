"use client";

import { useRef, useState, type CSSProperties, type PointerEvent } from "react";

const LABELS = ["#c9a7ff", "#f4e842", "#ff6fb5"];

/** SVG arc on a circle of radius r, from angle a to b (degrees, clockwise from 3 o'clock). */
function arc(r: number, a: number, b: number) {
  const pt = (deg: number) => {
    const t = (deg * Math.PI) / 180;
    return `${(r * Math.cos(t)).toFixed(2)} ${(r * Math.sin(t)).toFixed(2)}`;
  };
  return `M${pt(a)}A${r} ${r} 0 0 1 ${pt(b)}`;
}

function Record({ label }: { label: string }) {
  return (
    <>
      {/* motion lines hug the disc's edge and stay put while it spins */}
      <svg viewBox="-64 -64 128 128" className="vinyl-arcs" fill="none" stroke="var(--on-mat)" strokeWidth="3.2" strokeLinecap="round" aria-hidden>
        <path d={arc(58, 150, 185)} />
        <path d={arc(58, 195, 215)} />
        <path d={arc(58, -30, 5)} />
        <path d={arc(58, 15, 35)} />
      </svg>
      <span className="vinyl-shadow">
        <svg viewBox="-50 -50 100 100" className="vinyl-disc" aria-hidden>
          <circle r="48" fill="var(--on-mat)" />
          <circle r="44.5" fill="var(--ink)" />
          <circle r="36" fill="none" stroke="#3b3b3b" strokeWidth="1.6" />
          <circle r="29" fill="none" stroke="#3b3b3b" strokeWidth="1.6" />
          <path d="M-34-12a36 36 0 0 1 22-22" fill="none" stroke="#5a5a5a" strokeWidth="2.4" strokeLinecap="round" />
          <circle r="17" fill={label} />
          <circle r="3.2" fill="var(--ink)" />
        </svg>
      </span>
    </>
  );
}

type Spot = { x: number; y: number; rot: number; z: number };

/**
 * Three records that keep swapping places (being shuffled). Grab one to pull it out of the
 * loop: it follows the pointer and stays wherever it's dropped, still spinning.
 */
export default function VinylStack() {
  const boxRef = useRef<HTMLDivElement>(null);
  const drag = useRef<{ i: number; dx: number; dy: number } | null>(null);
  const zTop = useRef(10);
  const [spots, setSpots] = useState<(Spot | null)[]>([null, null, null]);
  const [dragging, setDragging] = useState<number | null>(null);

  function down(i: number, e: PointerEvent<HTMLSpanElement>) {
    const box = boxRef.current!.getBoundingClientRect();
    const el = e.currentTarget;
    el.setPointerCapture(e.pointerId);
    // Freeze it exactly where the animation (or the last drop) had it, then follow the pointer.
    const cs = getComputedStyle(el);
    const [x = 0, y = 0] = cs.translate === "none" ? [] : cs.translate.split(" ").map(parseFloat);
    const rot = cs.rotate === "none" ? 0 : parseFloat(cs.rotate);
    drag.current = { i, dx: e.clientX - box.left - x, dy: e.clientY - box.top - y };
    setSpots((s) => s.map((p, k) => (k === i ? { x, y, rot, z: ++zTop.current } : p)));
    setDragging(i);
  }

  function move(e: PointerEvent<HTMLSpanElement>) {
    const d = drag.current;
    if (!d) return;
    const box = boxRef.current!.getBoundingClientRect();
    const size = e.currentTarget.offsetWidth;
    // Keep it on screen.
    const x = Math.min(Math.max(e.clientX - box.left - d.dx, -box.left), window.innerWidth - box.left - size);
    const y = Math.min(Math.max(e.clientY - box.top - d.dy, -box.top), window.innerHeight - box.top - size);
    setSpots((s) => s.map((p, k) => (k === d.i && p ? { ...p, x, y } : p)));
  }

  function up() {
    drag.current = null;
    setDragging(null);
  }

  return (
    <div className="vinyl-stack" ref={boxRef}>
      {LABELS.map((label, i) => {
        const spot = spots[i];
        const style = (spot ? { translate: `${spot.x}px ${spot.y}px`, rotate: `${spot.rot}deg`, zIndex: spot.z } : { "--slot": i }) as CSSProperties;
        return (
          <span
            key={label}
            className={`vinyl${spot ? " free" : ""}${dragging === i ? " grabbed" : ""}`}
            style={style}
            onPointerDown={(e) => down(i, e)}
            onPointerMove={move}
            onPointerUp={up}
            onPointerCancel={up}
            aria-hidden
          >
            <Record label={label} />
          </span>
        );
      })}
    </div>
  );
}
