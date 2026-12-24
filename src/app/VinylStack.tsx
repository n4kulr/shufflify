"use client";

import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type PointerEvent } from "react";

const LABELS = ["#c9a7ff", "#f4e842", "#ff6fb5"];

/** The three places a record can sit: left (low), middle (raised, on top), right (low). */
const SLOTS = [
  { x: 6, y: 44, rot: -10, z: 1 },
  { x: 57, y: 4, rot: 0, z: 3 },
  { x: 108, y: 46, rot: 10, z: 2 },
];
const TICK_MS = 4200; // auto-shuffle step
const RESUME_MS = 4000; // pause after the user lets go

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

const SIZE = 116; // one record
const clamp = (v: number, by: number) => Math.max(-by, Math.min(by, v));

/**
 * Three records that keep swapping places (being shuffled). Drag one to put it in a different spot
 * (the others slide over to make room), or throw it: it rolls across the page, bounces off the
 * edges and hops home. By touch, a sideways drag picks one up (up and down still scrolls the
 * page) and a tap makes them trade places.
 */
export default function VinylStack() {
  // order[slot] = which record sits in that slot
  const [order, setOrder] = useState([0, 1, 2]);
  const [held, setHeld] = useState<{ rec: number; flying: boolean } | null>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  const resumeAt = useRef(0);
  const frame = useRef(0);
  // The record in hand (or in the air), in the stack's own pixels.
  const grab = useRef<{ id: number; tap: boolean; x0: number; y0: number; el: HTMLElement; dx: number; dy: number; x: number; y: number; vx: number; vy: number; t: number } | null>(null);

  // Auto-shuffle: everyone moves one spot to the right; the rightmost wraps to the left.
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const t = setInterval(() => {
      if (grab.current || document.hidden || Date.now() < resumeAt.current) return;
      setOrder((o) => [o[2], o[0], o[1]]);
    }, TICK_MS);
    return () => {
      clearInterval(t);
      cancelAnimationFrame(frame.current);
    };
  }, []);

  // Rendering clears the held record's position; put it straight back.
  useLayoutEffect(() => {
    const g = grab.current;
    if (g) g.el.style.translate = `${g.x}px ${g.y}px`;
  }, [held, order]);

  /** The stack's corner on screen, and how much it's zoomed. */
  function box() {
    const b = boxRef.current!.getBoundingClientRect();
    return { left: b.left, top: b.top, k: b.width / 230 };
  }

  function down(rec: number, e: PointerEvent<HTMLSpanElement>) {
    if (e.button !== 0 || grab.current) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const { left, top, k } = box();
    const s = SLOTS[order.indexOf(rec)];
    grab.current = { id: e.pointerId, tap: e.pointerType !== "mouse", x0: e.clientX, y0: e.clientY, el: e.currentTarget, dx: (e.clientX - left) / k - s.x, dy: (e.clientY - top) / k - s.y, x: s.x, y: s.y, vx: 0, vy: 0, t: e.timeStamp };
    setHeld({ rec, flying: false });
  }

  function move(e: PointerEvent<HTMLSpanElement>) {
    const g = grab.current;
    if (!g || g.id !== e.pointerId || !held || held.flying) return;
    if (Math.hypot(e.clientX - g.x0, e.clientY - g.y0) > 8) g.tap = false;
    const { left, top, k } = box();
    const x = (e.clientX - left) / k - g.dx;
    const y = (e.clientY - top) / k - g.dy;
    const dt = Math.max(1, e.timeStamp - g.t) / 16.67;
    g.vx = g.vx * 0.5 + ((x - g.x) / dt) * 0.5;
    g.vy = g.vy * 0.5 + ((y - g.y) / dt) * 0.5;
    Object.assign(g, { x, y, t: e.timeStamp });
    g.el.style.translate = `${x}px ${y}px`;
    const to = nearestSlot(x);
    if (order[to] !== held.rec && Math.abs(x - SLOTS[1].x) < 130 && Math.abs(y) < 130) {
      setOrder((o) => {
        const rest = o.filter((r) => r !== held.rec);
        rest.splice(to, 0, held.rec);
        return rest;
      });
    }
  }

  function land() {
    grab.current = null;
    resumeAt.current = Date.now() + RESUME_MS;
    setHeld(null);
  }

  function up(e: PointerEvent<HTMLSpanElement>) {
    const g = grab.current;
    if (!g || g.id !== e.pointerId || !held || held.flying) return;
    if (g.tap && e.type === "pointerup") {
      setOrder((o) => [o[2], o[0], o[1]]);
      return land();
    }
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (e.type === "pointercancel" || calm || e.timeStamp - g.t > 80 || Math.hypot(g.vx, g.vy) < 9) return land();
    setHeld({ rec: held.rec, flying: true });
    g.vx = clamp(g.vx * 1.3, 40);
    g.vy = clamp(g.vy * 1.3, 40);
    let turn = 0;
    let left = 80; // frames in the air
    let last = performance.now();
    const fly = (now: number) => {
      const dt = Math.min((now - last) / 16.67, 2);
      last = now;
      left -= dt;
      if (left <= 0) return land();
      const b = box();
      const [x0, x1] = [-b.left / b.k, (document.documentElement.clientWidth - b.left) / b.k - SIZE];
      const [y0, y1] = [-b.top / b.k, (window.innerHeight - b.top) / b.k - SIZE];
      g.x += g.vx * dt;
      g.y += g.vy * dt;
      turn += g.vx * dt * 0.9;
      if (g.x < x0 || g.x > x1) {
        g.x = g.x < x0 ? x0 : x1;
        g.vx *= -0.8;
      }
      if (g.y < y0 || g.y > y1) {
        g.y = g.y < y0 ? y0 : y1;
        g.vy *= -0.8;
      }
      g.vx *= Math.pow(0.97, dt);
      g.vy *= Math.pow(0.97, dt);
      g.el.style.translate = `${g.x}px ${g.y}px`;
      g.el.style.rotate = `${turn}deg`;
      frame.current = requestAnimationFrame(fly);
    };
    frame.current = requestAnimationFrame(fly);
  }

  return (
    <div className="vinyl-stack" ref={boxRef}>
      {LABELS.map((label, rec) => {
        const slot = SLOTS[order.indexOf(rec)];
        const mine = held?.rec === rec;
        // While it's held or flying its position is written straight to the element, frame by frame.
        const style = {
          ...(!mine && { translate: `${slot.x}px ${slot.y}px`, rotate: `${slot.rot}deg` }),
          zIndex: mine ? 30 : slot.z,
          "--d": `${rec * 0.14}s`, // records draw in one after another
        } as CSSProperties;
        return (
          <span
            key={label}
            className={`vinyl${mine ? (held.flying ? " flying" : " grabbed") : ""}`}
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
