"use client";

import { useEffect, useRef } from "react";

/** Brush the big wordmark's crossing arrows with the mouse or a finger and they wobble like two strings. Renders nothing. */
export default function ArrowWobble() {
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const ff = ref.current?.closest(".hero")?.querySelector<SVGSVGElement>(".ff");
    if (!ff || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    // Paths come in two layers (ink, green) of four: the two strings first, then their arrowheads.
    const layers = [...ff.querySelectorAll("g")].map((g) => g.querySelectorAll("path"));
    const strings = [0, 1].map((i) => ({ paths: layers.map((l) => l[i]), x: 0, y: 0, vx: 0, vy: 0 }));
    const mouse = { x: 0, y: 0, vx: 0, vy: 0 };
    let running = false;
    let last = 0;
    let dead = false;

    const tick = (now: number) => {
      if (dead) return;
      const dt = Math.min((now - last) / 16.67, 2);
      last = now;
      const b = ff.getBoundingClientRect();
      const on = mouse.x > b.left - 8 && mouse.x < b.right + 8 && mouse.y > b.top - 8 && mouse.y < b.bottom + 8;
      let moving = false;
      strings.forEach((s, i) => {
        const tx = on ? Math.max(-6, Math.min(6, mouse.vx * 0.7)) : 0;
        const ty = on ? Math.max(-8, Math.min(8, mouse.vy * 0.9 + ((mouse.y - b.top) / b.height - 0.5) * (i ? 9 : 6))) : 0;
        s.vx = (s.vx + (tx - s.x) * 0.2 * dt) * Math.pow(0.86, dt);
        s.vy = (s.vy + (ty - s.y) * 0.2 * dt) * Math.pow(0.86, dt);
        s.x += s.vx * dt;
        s.y += s.vy * dt;
        if (Math.abs(s.vx) + Math.abs(s.vy) + Math.abs(tx - s.x) + Math.abs(ty - s.y) > 0.03) moving = true;
        const way = i ? -22 : 22;
        const d = `M5 ${i ? 31 : 9}h5c${11 + s.x} ${s.y} ${14 + s.x} ${way + s.y} 25 ${way}h4`;
        s.paths.forEach((p) => {
          p.style.strokeDasharray = "none"; // done drawing itself in; a bent string is longer than its dash
          p.setAttribute("d", d);
        });
      });
      mouse.vx *= Math.pow(0.8, dt);
      mouse.vy *= Math.pow(0.8, dt);
      if (moving) requestAnimationFrame(tick);
      else running = false;
    };

    const onMove = (e: PointerEvent) => {
      const touch = e.pointerType !== "mouse";
      // A finger landing plucks the strings; after that they follow how far it moved. (Not movementX: Safari leaves it at 0 for touch.)
      const landed = touch && e.type === "pointerdown";
      if (e.type === "pointerdown" && !landed) return;
      const dx = landed ? 0 : touch ? e.clientX - mouse.x : e.movementX;
      const dy = landed ? 24 : touch ? e.clientY - mouse.y : e.movementY;
      Object.assign(mouse, { vx: mouse.vx * 0.5 + dx * 0.5, vy: mouse.vy * 0.5 + dy * 0.5, x: e.clientX, y: e.clientY });
      if (running || !(e.target instanceof Element && e.target.closest(".hero"))) return;
      running = true;
      last = performance.now();
      requestAnimationFrame(tick);
    };
    // A lifted finger lets go of the strings.
    const onLift = (e: PointerEvent) => {
      if (e.pointerType !== "mouse") Object.assign(mouse, { x: -999, y: -999 });
    };
    window.addEventListener("pointermove", onMove, { passive: true });
    window.addEventListener("pointerdown", onMove, { passive: true });
    window.addEventListener("pointerup", onLift);
    window.addEventListener("pointercancel", onLift);
    return () => {
      dead = true;
      window.removeEventListener("pointerdown", onMove);
      window.removeEventListener("pointerup", onLift);
      window.removeEventListener("pointercancel", onLift);
      window.removeEventListener("pointermove", onMove);
    };
  }, []);
  return <span ref={ref} hidden />;
}
