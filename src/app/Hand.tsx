"use client";

import { useEffect, useImperativeHandle, useRef, type Ref } from "react";
import Sketch from "./Sketch";
import { tone } from "./sound";

export interface Song {
  name: string;
  image: string;
}

export interface HandControls {
  /** Cards start trading places in the hand, and keep going until `finish`. */
  start(): void;
  /** Resolves once every card has settled into its new place. */
  finish(): Promise<void>;
}

const NOTES = [392, 440, 523, 587, 659, 784, 880];
/** Cards in the hand when it's held at the bottom; at the side, as many as the height has room for. */
const BOTTOM_CARDS = 7;
/** Enough to fill the side of a very tall screen; a short playlist's songs come round again to get there. */
const MOST_CARDS = 24;
/** How wide a card is, along the arc. */
const WIDTH = 150;
/** Furthest apart side cards can be: they still overlap, with some room to spread around the one pointed at. */
const WIDEST_GAP = 120;
/** Matches the breakpoint in globals.css: from here up the hand comes in from the right edge. */
const SIDE = "(min-width: 1200px)";
/** Half a card, from the edge it's held by to the edge with the title. */
const HALF = 96;
/** How far a card stands out of the hand: when pointed at, and when passing over another. */
const RAISED = 34;
const PASSING = 40;

/** `s`: distance along the hand's arc from its middle. `o`: how far out of the hand. `h`: 0–1, pointed at. */
type Axis = "s" | "o" | "h";
interface Card {
  el: HTMLElement;
  at: Record<Axis, number>;
  v: Record<Axis, number>;
  /** Out of the hand while trading places: over (+) or under (-) the others. */
  lift: number;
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
 * A hand of the playlist's songs, held at the bottom of the screen, or filling the right edge on wide ones.
 * During a shuffle the cards stay in the hand and trade places.
 * Moved by springs in one animation loop, which stops whenever nothing is moving.
 */
export default function Hand({ songs, ref, onClick }: { songs: Song[]; ref: Ref<HandControls>; onClick?: () => void }) {
  const boxRef = useRef<HTMLDivElement>(null);
  const engine = useRef<ReturnType<typeof createHand> | null>(null);
  const cards = songs.length ? Array.from({ length: Math.max(MOST_CARDS, songs.length) }, (_, i) => songs[i % songs.length]) : [];

  useEffect(() => {
    const hand = createHand(boxRef.current!, songs.length);
    engine.current = hand;
    return () => {
      engine.current = null;
      hand.stop();
    };
  }, [songs]);

  useImperativeHandle(
    ref,
    () => ({
      start: () => engine.current?.start(),
      finish: async () => engine.current?.finish(),
    }),
    [],
  );

  return (
    <div className="hand" ref={boxRef} onClick={onClick} aria-hidden>
      {cards.map((c, i) => (
        <div key={i} className="hcard">
          <div className="hface">
            <Sketch />
            <div className="hsong">
              <span>{c.name}</span>
              <img src={c.image} alt="" draggable={false} />
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}

function createHand(box: HTMLElement, songs: number) {
  const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const ab = new AbortController();
  const cards: Card[] = [...box.querySelectorAll<HTMLElement>(".hcard")].map((el, i) => ({
    el,
    at: { s: 0, o: -400, h: 0 }, // dealt in from off the edge
    v: { s: 0, o: 0, h: 0 },
    lift: 0,
    hold: 10 + i * 2,
  }));
  /** The hand from one end to the other; cards past `count` wait out of sight. */
  let order = cards.slice();

  // ── where things are ──
  let rect = box.getBoundingClientRect();
  let side = false;
  let size = 1;
  let count = 0;
  let gap = 0; // between neighbours, along the arc
  let R = 430; // radius of the arc
  let pivot = { x: 0, y: 0 }; // its centre, from the middle of the box's top edge
  const measure = () => {
    rect = box.getBoundingClientRect();
    side = window.matchMedia(SIDE).matches;
    box.classList.toggle("side", side);
    if (side) {
      const table = box.parentElement!;
      const height = table.clientHeight;
      const sheet = table.querySelector(".sheet")?.getBoundingClientRect();
      const free = sheet ? rect.right - sheet.right - 12 : 0;
      // As far in as there's room for beside the sheet, up to showing whole cards. Side cards
      // are longer than that (see .side .hface), so one standing out of the hand still reaches the screen's edge.
      const inset = Math.max(48, Math.min(HALF, free - HALF - PASSING));
      const span = height + 120; // the end cards hang off the top and bottom, so the hand never stops short of a corner
      size = 1;
      const fewest = Math.ceil(span / WIDEST_GAP) + 1;
      count = Math.min(cards.length, Math.max(fewest, Math.min(songs, Math.floor(span / 84) + 1)));
      gap = span / Math.max(1, count - 1);
      R = Math.max(430, (height * height) / 320); // flat enough that the hand is only ~40px further out at the corners
      pivot = { x: rect.width / 2 + R - inset, y: height / 2 };
    } else {
      const phone = rect.width < 640;
      size = phone ? 0.8 : 1;
      count = Math.min(songs, BOTTOM_CARDS);
      gap = phone ? 52.5 : 71;
      R = 430;
      pivot = { x: 0, y: phone ? 527 : 542 };
    }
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
  function hovered() {
    if (busy || !mouse.free || !count) return -1;
    const dx = mouse.x - (rect.left + rect.width / 2) - pivot.x;
    const dy = mouse.y - rect.top - pivot.y;
    const far = Math.hypot(dx, dy);
    const i = ((side ? Math.atan2(dy, -dx) : Math.atan2(dx, -dy)) * R) / gap + (count - 1) / 2;
    return far > R - 110 && far < R + 100 * size && i > -1 && i < count ? Math.max(0, Math.min(count - 1, Math.round(i))) : -1;
  }

  function tick(now: number) {
    if (dead) return;
    const dt = last ? Math.min((now - last) / 16.67, 2) : 1;
    last = now;
    let moving = busy;

    const hot = hovered();
    const spread = side ? Math.max(0, Math.min(gap * 0.35, WIDTH - 10 - gap)) : gap * 0.35; // at the side, never far enough to see between them
    order.forEach((c, i) => {
      const up = i === hot;
      const goal = { s: (Math.min(i, count - 1) - (count - 1) / 2) * gap, o: i < count ? c.lift * size : -400, h: up ? 1 : 0 };
      if (up) goal.o = RAISED * size;
      else if (hot >= 0) goal.s += (Math.sign(i - hot) * spread) / Math.abs(i - hot);
      if (c.hold > 0) {
        c.hold -= dt;
        moving = true;
      } else {
        for (const key of ["s", "o", "h"] as const) {
          if (still) {
            c.at[key] = goal[key];
            continue;
          }
          c.v[key] = (c.v[key] + (goal[key] - c.at[key]) * 0.12 * dt) * Math.pow(0.74, dt);
          c.at[key] += c.v[key] * dt;
          const fine = key === "h" ? 0.002 : 0.05;
          if (Math.abs(c.v[key]) > fine || Math.abs(goal[key] - c.at[key]) > fine) moving = true;
          else {
            c.at[key] = goal[key];
            c.v[key] = 0;
          }
        }
      }
      const a = c.at.s / R;
      const out = R + c.at.o;
      const x = side ? pivot.x - Math.cos(a) * out : Math.sin(a) * out;
      const y = side ? pivot.y + Math.sin(a) * out : pivot.y - Math.cos(a) * out;
      const turn = (a * 180) / Math.PI;
      c.el.style.visibility = i < count ? "visible" : "hidden";
      c.el.style.zIndex = String(i + (up || c.lift > 0 ? 40 : 0));
      c.el.style.transform = `translate(${x}px,${y}px) rotate(${side ? -90 - turn : turn}deg) scale(${size * (1 + c.at.h * 0.05)})`;
    });
    if (moving) requestAnimationFrame(tick);
    else running = false;
  }

  const on = { signal: ab.signal, passive: true } as const;
  window.addEventListener("resize", measure, on);
  box.closest(".scrim")?.addEventListener("scroll", measure, on);
  window.addEventListener("scroll", measure, on);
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

  // ── the shuffle ──
  const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
  let finishing = false;
  let shuffling: Promise<void> = Promise.resolve();

  /** Pairs of nearby cards swap places, one passing over the other. */
  function trade() {
    const left = new Set(Array.from({ length: count }, (_, i) => i));
    for (const i of mixed([...left])) {
      if (!left.delete(i)) continue;
      const near = [...left].filter((j) => Math.abs(j - i) <= 4);
      if (!near.length) continue;
      const j = near[Math.floor(Math.random() * near.length)];
      left.delete(j);
      order[i].lift = PASSING;
      order[j].lift = -PASSING / 2;
      [order[i], order[j]] = [order[j], order[i]];
    }
    tone(NOTES[Math.floor(Math.random() * NOTES.length)], 0.12, 0.1);
  }

  async function shuffle() {
    for (const c of cards) c.hold = 0;
    for (let round = 0; !dead && !finishing; round++) {
      trade();
      await wait(240);
      for (const c of cards) c.lift = 0;
      await wait(140);
      // A long shuffle rests between trades instead of flapping away the whole time.
      for (let rest = round < 8 ? 0 : 700; rest > 0 && !dead && !finishing; rest -= 50) await wait(50);
    }
  }

  return {
    start() {
      if (busy || dead) return;
      busy = true;
      finishing = false;
      wake();
      if (!still) shuffling = shuffle();
    },
    async finish() {
      finishing = true;
      await shuffling;
      if (dead) return;
      if (still) order = [...mixed(order.slice(0, count)), ...order.slice(count)];
      else await wait(250);
      busy = false;
      wake();
    },
    stop() {
      dead = true;
      clearTimeout(drop);
      ab.abort();
      ro.disconnect();
    },
  };
}
