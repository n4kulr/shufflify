"use client";

import { useEffect, useImperativeHandle, useMemo, useRef, type Ref } from "react";
import Sketch from "./Sketch";
import { tone } from "./sound";
import { ShuffleArrows } from "./ui";

export interface Song {
  name: string;
  image: string;
}

export interface HandControls {
  /** Gather the hand into a deck and keep riffling it until `finish`. */
  start(): void;
  /** Lay the new order out (or, if it failed, just pick the cards back up). Resolves once they're seen. */
  finish(ok: boolean, onLaidOut?: () => void): Promise<void>;
  /** Back to the edge of the table. */
  putAway(): Promise<void>;
}

const BLANKS = ["#ff6fb5", "#f4e842", "#c9a7ff", "#4d8bff", "#1ed760"];
const BITS = ["#1ed760", "#f4e842", "#ff6fb5", "#c9a7ff"];
const NOTES = [392, 440, 523, 587, 659, 784, 880];
const DEG = 180 / Math.PI;
/** Radius of the arc the cards are held on. */
const REACH = 430;
/** From here up the hand comes in from the right edge, so the bottom of the page stays clear. */
const SIDE_MIN = 1200;

type Axis = "x" | "y" | "r" | "f" | "h";
type Spot = { x: number; y: number; r: number; f: number; z: number; s?: number };
interface Card {
  el: HTMLElement;
  inner: HTMLElement;
  blank: boolean;
  at: Record<Axis, number>;
  v: Record<Axis, number>;
  to: Spot | null;
  /** Frames to wait before moving, so they arrive one after another. */
  hold: number;
}

function mixed<T>(list: T[]): T[] {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/**
 * A hand of the playlist's songs, held at the bottom of the screen (from the right on wide ones).
 * When a shuffle starts the cards are gathered face down, riffled, then laid out in a new order.
 * Moved by springs in one animation loop, which stops whenever nothing is moving.
 */
export default function Hand({ songs, ref }: { songs: Song[]; ref: Ref<HandControls> }) {
  const boxRef = useRef<HTMLDivElement>(null);
  const engine = useRef<ReturnType<typeof createHand> | null>(null);
  // A playlist with next to no covers still gets a deck to shuffle: plain cards, out of sight until then.
  const cards = useMemo(
    () => (songs.length >= 4 ? songs : [...songs, ...BLANKS.slice(songs.length).map((color) => ({ color }))]),
    [songs],
  );

  useEffect(() => {
    const hand = createHand(boxRef.current!);
    engine.current = hand;
    return () => {
      engine.current = null;
      hand.stop();
    };
  }, [cards]);

  useImperativeHandle(
    ref,
    () => ({
      start: () => engine.current?.start(),
      finish: async (ok, onLaidOut) => engine.current?.finish(ok, onLaidOut),
      putAway: async () => engine.current?.putAway(),
    }),
    [],
  );

  return (
    <div className="hand" ref={boxRef} aria-hidden>
      {cards.map((c, i) => (
        <div key={i} className="hcard" data-blank={"color" in c ? "" : undefined}>
          <div className="hcard-in">
            <div className="hface">
              <Sketch />
              {"color" in c ? (
                <span className="hblank" style={{ background: c.color }} />
              ) : (
                <div className="hsong">
                  <span>{c.name}</span>
                  <img src={c.image} alt="" draggable={false} />
                </div>
              )}
            </div>
            <div className="hface hback">
              <Sketch />
              <span>
                <ShuffleArrows />
              </span>
            </div>
          </div>
        </div>
      ))}
      {Array.from({ length: 8 }, (_, i) => (
        <span key={`bit${i}`} className="hbit" style={{ color: BITS[i % BITS.length] }}>
          <ShuffleArrows />
        </span>
      ))}
    </div>
  );
}

function createHand(box: HTMLElement) {
  const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const ab = new AbortController();
  const zero = () => ({ x: 0, y: 0, r: 0, f: 0, h: 0 });
  const cards: Card[] = [...box.querySelectorAll<HTMLElement>(".hcard")].map((el, i) => ({
    el,
    inner: el.querySelector<HTMLElement>(".hcard-in")!,
    blank: el.dataset.blank !== undefined,
    at: zero(),
    v: zero(),
    to: null,
    hold: 10 + i * 3,
  }));
  const bits = [...box.querySelectorAll<HTMLElement>(".hbit")];
  let order = cards.slice();

  // ── where things are ──
  let rect = box.getBoundingClientRect();
  let side = false;
  let phone = false;
  let pivotY = 0; // side hand: the height it fans around, level with the polaroid
  const size = () => (phone ? 0.8 : 1);
  const step = () => (phone ? 7 : 9.5);
  const measure = () => {
    rect = box.getBoundingClientRect();
    side = rect.width >= SIDE_MIN;
    phone = rect.width < 640;
    const pin = box.parentElement?.querySelector(".pin")?.getBoundingClientRect();
    pivotY = pin ? pin.top + pin.height / 2 - rect.top : window.innerHeight / 2;
    if (!busy) box.classList.toggle("side", side);
    wake();
  };

  // ── the loop ──
  let dead = false;
  let busy = false;
  let running = false;
  let last = 0;
  const mouse = { x: -1, y: -1, free: false };

  function wake() {
    if (running || dead) return;
    running = true;
    last = 0;
    requestAnimationFrame(tick);
  }

  /** Which card the mouse or finger is over, by angle around the hand's pivot; steadier than the moving cards themselves. */
  function hovered(n: number) {
    if (busy || !mouse.free || !n) return -1;
    const cx = rect.left + rect.width / 2;
    const dx = mouse.x - cx;
    const dy = mouse.y - rect.top;
    const out = side ? rect.width / 2 + 382 - dx : dx;
    const up = side ? dy - pivotY : (phone ? 527 : 542) - dy;
    const far = Math.hypot(out, up);
    const i = (Math.atan2(side ? up : out, side ? out : up) * DEG) / step() + (n - 1) / 2;
    return far > 320 && far < REACH + 100 * size() && i > -1 && i < n ? Math.max(0, Math.min(n - 1, Math.round(i))) : -1;
  }

  function tick(now: number) {
    if (dead) return;
    const dt = last ? Math.min((now - last) / 16.67, 2) : 1;
    last = now;
    let moving = busy;

    const held = order.filter((c) => !c.blank);
    const hot = hovered(held.length);
    order.forEach((c, z) => {
      if (c.hold > 0) {
        c.hold -= dt;
        moving = true;
      }
      const p = held.indexOf(c);
      const up = p >= 0 && p === hot;
      let t = c.to;
      if (!t) {
        let a = (Math.max(p, 0) - (held.length - 1) / 2) * step();
        if (hot >= 0 && !up) a += (Math.sign(p - hot) * step() * 0.35) / Math.abs(p - hot);
        const R = REACH + (up ? 34 * size() : 0) - (p < 0 ? 400 : 0); // blanks wait out of sight
        const sin = Math.sin(a / DEG) * R;
        const cos = Math.cos(a / DEG) * R;
        t = side
          ? { x: rect.width / 2 + 382 - cos, y: pivotY + sin, r: -90 - a, f: 0, z: z + (up ? 20 : 0) }
          : { x: sin, y: (phone ? 527 : 542) - cos, r: a, f: 0, z: z + (up ? 20 : 0) };
      }
      if (c.hold <= 0) {
        const goal = { x: t.x, y: t.y, r: t.r, f: t.f, h: up ? 1 : 0 };
        const k = c.to ? 0.17 : 0.12;
        const d = c.to ? 0.7 : 0.74;
        for (const key of ["x", "y", "r", "f", "h"] as const) {
          if (still) {
            c.at[key] = goal[key];
            continue;
          }
          c.v[key] = (c.v[key] + (goal[key] - c.at[key]) * k * dt) * Math.pow(d, dt);
          c.at[key] += c.v[key] * dt;
          const fine = key === "h" ? 0.002 : 0.05;
          if (Math.abs(c.v[key]) > fine || Math.abs(goal[key] - c.at[key]) > fine) moving = true;
          else {
            c.at[key] = goal[key];
            c.v[key] = 0;
          }
        }
      }
      c.el.style.zIndex = String(t.z);
      c.el.style.transform = `translate(${c.at.x}px,${c.at.y}px) rotate(${c.at.r}deg) scale(${size() * (1 + c.at.h * 0.05) * (c.to ? (c.to.s ?? 1.12) : 1)})`;
      c.inner.style.transform = c.at.f ? `perspective(900px) rotateY(${c.at.f}deg)` : "";
    });
    if (moving) requestAnimationFrame(tick);
    else running = false;
  }

  const on = { signal: ab.signal, passive: true } as const;
  window.addEventListener("resize", measure, on);
  box.closest(".scrim")?.addEventListener("scroll", measure, on);
  const ro = new ResizeObserver(measure);
  ro.observe(box.parentElement ?? box); // the page growing or shrinking moves the hand
  let drop: ReturnType<typeof setTimeout> | undefined;
  const point = (e: PointerEvent) => {
    const over = e.target instanceof Element && !e.target.closest(".controls-wrap,.pin,button,.picker-scrim");
    Object.assign(mouse, { x: e.clientX, y: e.clientY, free: over });
    clearTimeout(drop);
    if (!busy) wake();
  };
  const letGo = () => ((mouse.free = false), wake());
  window.addEventListener("pointermove", point, on);
  window.addEventListener("pointerdown", point, on); // a finger can riffle through the hand, or tap one card up
  window.addEventListener(
    "pointerup",
    (e) => {
      if (e.pointerType === "mouse") return;
      clearTimeout(drop);
      drop = setTimeout(letGo, 600); // stays up long enough to be read
    },
    on,
  );
  window.addEventListener("pointercancel", letGo, on);
  document.documentElement.addEventListener("pointerleave", (e) => e.pointerType === "mouse" && letGo(), on);

  measure();
  // Dealt in from off the edge.
  for (const c of cards) Object.assign(c.at, side ? { x: rect.width / 2 + 160, y: pivotY, r: -90 } : { x: 0, y: 420 });

  // ── the shuffle ──
  const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
  const middle = () => window.innerHeight / 2 - rect.top - 30;
  let finishing = false;
  let riffling: Promise<void> = Promise.resolve();

  async function riffle() {
    order.forEach((c) => (c.hold = 0));
    for (let i = 0; i < order.length; i++) {
      order[i].to = { x: i * 1.5, y: middle() - i * 2, r: 0, f: 180, z: order.length - i };
      await wait(32);
    }
    await wait(330);
    box.classList.remove("side"); // the faces turn upright while nobody can see them
    while (!dead) {
      order = mixed(order);
      order.forEach((c, i) => {
        const way = i % 2 ? 1 : -1;
        c.to = { x: way * (phone ? 78 : 104), y: middle() - i, r: way * 9, f: 180, z: i };
      });
      await wait(260);
      for (let i = 0; i < order.length && !dead; i++) {
        order[i].to = { x: 0, y: middle() - i * 3, r: 0, f: 180, z: 10 + i };
        order[i].v.y = -15;
        tone(240 + i * 30, 0.06, 0.1, "square");
        await wait(50);
      }
      // A long shuffle rests between riffles instead of flapping away the whole time.
      for (let rest = finishing ? 130 : 900; rest > 0 && !dead; rest -= 50) {
        await wait(50);
        if (finishing) break;
      }
      if (finishing) return;
    }
  }

  function burst() {
    const y = window.innerHeight / 2 - rect.top;
    bits.forEach((b) => {
      const a = Math.random() * Math.PI * 2;
      const far = 90 + Math.random() * 130;
      const x = Math.cos(a) * far;
      const up = Math.sin(a) * far - 60;
      const spin = (Math.random() - 0.5) * 360;
      b.animate(
        [
          { transform: `translate(0px, ${y}px) scale(0.6)`, opacity: 1, easing: "cubic-bezier(0.2, 0.8, 0.4, 1)" },
          { transform: `translate(${x}px, ${y + up}px) rotate(${spin}deg)`, opacity: 1, offset: 0.55, easing: "ease-in" },
          { transform: `translate(${x * 1.15}px, ${y + up + 150}px) rotate(${spin * 1.6}deg)`, opacity: 0 },
        ],
        { duration: 1000 },
      );
    });
  }

  return {
    start() {
      if (busy || dead) return;
      busy = true;
      finishing = false;
      measure();
      if (!still) riffling = riffle();
    },
    async finish(ok: boolean, onLaidOut?: () => void) {
      finishing = true;
      await riffling;
      if (dead) return;
      if (still) {
        if (!ok) return;
        order = mixed(order);
        onLaidOut?.();
        return wait(600);
      }
      if (!ok) return;
      for (let i = 0; i < order.length; i++) {
        // One row on a wide screen; four over three on a phone.
        const top = i < 4;
        const mid = (order.length - 1) / 2;
        const k = phone ? (top ? i - 1.5 : i - 4 - (order.length - 5) / 2) : i - mid;
        order[i].to = phone
          ? { x: k * Math.min(88, (rect.width - 126) / 3), y: middle() + (top ? -82 : 82), r: k * 3, f: 0, z: i, s: 0.86 }
          : { x: k * 92, y: middle() + Math.abs(k) * 6, r: k * 3, f: 0, z: i };
        tone(NOTES[i % 7], 0.35);
        await wait(60);
      }
      await wait(230);
      if (dead) return;
      onLaidOut?.();
      burst();
      await wait(650);
    },
    async putAway() {
      if (dead) return;
      if (side && !still) {
        // Off the right edge, then back in as the new hand.
        order.forEach((c) => (c.to = { x: rect.width / 2 + 260, y: c.at.y, r: c.at.r, f: c.at.f > 90 ? 180 : 0, z: 1 }));
        await wait(300);
        box.classList.add("side");
        order.forEach((c) => {
          Object.assign(c.at, { y: pivotY, r: -90, f: 0 });
          c.v = zero();
        });
      }
      busy = false;
      for (const c of order) {
        c.to = null;
        wake();
        if (!still) await wait(40);
      }
      measure();
    },
    stop() {
      dead = true;
      clearTimeout(drop);
      ab.abort();
      ro.disconnect();
    },
  };
}
