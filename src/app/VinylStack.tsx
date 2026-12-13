"use client";

import { useEffect, useRef, useState, type CSSProperties, type PointerEvent } from "react";

const LABELS = ["#c9a7ff", "#f4e842", "#ff6fb5"];

/** The three places a record can sit: left (low), middle (raised, on top), right (low). */
const SLOTS = [
  { x: 6, y: 44, rot: -10, z: 1 },
  { x: 57, y: 4, rot: 0, z: 3 },
  { x: 108, y: 46, rot: 10, z: 2 },
];
const TICK_MS = 1600; // auto-shuffle step
const RESUME_MS = 2500; // pause after the user lets go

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
          <circle r="47" fill="var(--on-mat)" stroke="var(--on-mat)" strokeWidth="2" pathLength={1} className="draw fill" />
          <circle r="44.5" fill="var(--ink)" className="fill" style={{ "--at": "0.3s" } as CSSProperties} />
          <circle r="36" fill="none" stroke="#3b3b3b" strokeWidth="1.6" pathLength={1} className="draw" style={{ "--at": "0.4s" } as CSSProperties} />
          <circle r="29" fill="none" stroke="#3b3b3b" strokeWidth="1.6" pathLength={1} className="draw" style={{ "--at": "0.48s" } as CSSProperties} />
          <path d="M-34-12a36 36 0 0 1 22-22" fill="none" stroke="#5a5a5a" strokeWidth="2.4" strokeLinecap="round" pathLength={1} className="draw" style={{ "--at": "0.55s" } as CSSProperties} />
          <g className="label">
            <circle r="17" fill={label} />
            <circle r="3.2" fill="var(--ink)" />
          </g>
        </svg>
      </span>
    </>
  );
}

const nearestSlot = (x: number) =>
  SLOTS.reduce((best, s, i) => (Math.abs(s.x - x) < Math.abs(SLOTS[best].x - x) ? i : best), 0);

/**
 * Three records that keep swapping places (being shuffled). Drag one sideways to put it in a
 * different spot: the others slide over to make room, and it snaps in when you let go.
 */
export default function VinylStack() {
  // order[slot] = which record sits in that slot
  const [order, setOrder] = useState([0, 1, 2]);
  const [drag, setDrag] = useState<{ rec: number; x: number; y: number } | null>(null);
  const grab = useRef<{ dx: number; dy: number } | null>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  const resumeAt = useRef(0);

  // Auto-shuffle: everyone moves one spot to the right; the rightmost wraps to the left.
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const t = setInterval(() => {
      if (grab.current || Date.now() < resumeAt.current) return;
      setOrder((o) => [o[2], o[0], o[1]]);
    }, TICK_MS);
    return () => clearInterval(t);
  }, []);

  function down(rec: number, e: PointerEvent<HTMLSpanElement>) {
    e.currentTarget.setPointerCapture(e.pointerId);
    const box = boxRef.current!.getBoundingClientRect();
    const s = SLOTS[order.indexOf(rec)];
    grab.current = { dx: e.clientX - box.left - s.x, dy: e.clientY - box.top - s.y };
    setDrag({ rec, x: s.x, y: s.y });
  }

  function move(e: PointerEvent<HTMLSpanElement>) {
    const g = grab.current;
    if (!g || !drag) return;
    const box = boxRef.current!.getBoundingClientRect();
    // Stay inside the three-record layout.
    const x = Math.min(Math.max(e.clientX - box.left - g.dx, SLOTS[0].x - 14), SLOTS[2].x + 14);
    const y = Math.min(Math.max(e.clientY - box.top - g.dy, -10), 56);
    setDrag({ ...drag, x, y });
    const to = nearestSlot(x);
    if (order[to] !== drag.rec) {
      setOrder((o) => {
        const rest = o.filter((r) => r !== drag.rec);
        rest.splice(to, 0, drag.rec);
        return rest;
      });
    }
  }

  function up() {
    grab.current = null;
    resumeAt.current = Date.now() + RESUME_MS;
    setDrag(null);
  }

  return (
    <div className="vinyl-stack" ref={boxRef}>
      {LABELS.map((label, rec) => {
        const slot = SLOTS[order.indexOf(rec)];
        const held = drag?.rec === rec;
        const style = {
          translate: held ? `${drag.x}px ${drag.y}px` : `${slot.x}px ${slot.y}px`,
          rotate: `${held ? 0 : slot.rot}deg`,
          zIndex: held ? 10 : slot.z,
          "--d": `${rec * 0.14}s`, // records draw in one after another
        } as CSSProperties;
        return (
          <span
            key={label}
            className={`vinyl${held ? " grabbed" : ""}`}
            style={style}
            onPointerDown={(e) => down(rec, e)}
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
