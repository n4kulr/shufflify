import type { CSSProperties, ReactNode } from "react";

/** Four-point sparkle doodle. */
export function Sparkle({ className = "", style }: { className?: string; style?: CSSProperties }) {
  return (
    <svg viewBox="0 0 24 24" className={`doodle sparkle ${className}`} style={style} aria-hidden>
      <path
        d="M12 1C12.8 8.2 15.8 11.2 23 12C15.8 12.8 12.8 15.8 12 23C11.2 15.8 8.2 12.8 1 12C8.2 11.2 11.2 8.2 12 1Z"
        fill="currentColor"
        stroke="var(--ink)"
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/** Beamed music-note doodle. */
export function Note({ className = "", style }: { className?: string; style?: CSSProperties }) {
  return (
    <svg viewBox="0 0 24 24" className={`doodle note ${className}`} style={style} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M9 18V5l11-2v13" />
      <circle cx="6.5" cy="18" r="2.5" fill="currentColor" />
      <circle cx="17.5" cy="16" r="2.5" fill="currentColor" />
    </svg>
  );
}

/** Crossing shuffle arrows, plain stroke in currentColor. */
export function ShuffleArrows({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={className} fill="none" stroke="currentColor" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M5 10.5h3.5c5 0 7.5 11 12.5 11h4M22 18l3.5 3.5L22 25" />
      <path d="M5 21.5h3.5c5 0 7.5-11 12.5-11h4M22 7l3.5 3.5L22 14" />
    </svg>
  );
}

/** Flat die (shows five). */
export function Die({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden>
      <rect x="3" y="3" width="18" height="18" rx="4" fill="#fff" stroke="var(--ink)" strokeWidth="2" />
      {[
        [8, 8],
        [16, 8],
        [12, 12],
        [8, 16],
        [16, 16],
      ].map(([cx, cy]) => (
        <circle key={`${cx}${cy}`} cx={cx} cy={cy} r="1.7" fill="var(--ink)" />
      ))}
    </svg>
  );
}

/** Strip of washi tape. Colour comes from the `tone` class. */
export function Tape({ tone = "pink", className = "" }: { tone?: "pink" | "yellow" | "lilac" | "green" | "blue"; className?: string }) {
  return <span className={`tape ${tone} ${className}`} aria-hidden />;
}

/** Label-maker style tag. */
export function Dymo({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <span className={`dymo ${className}`}>{children}</span>;
}

/** Lowercase "truffle" (true shuffle) where the "ff" is a green shuffle-arrows sticker. */
export function Wordmark({ size = "sm" }: { size?: "sm" | "lg" }) {
  const arrows = (
    <>
      <path d="M5 9h5c11 0 14 22 25 22h4" />
      <path d="M5 31h5c11 0 14-22 25-22h4" />
      <path d="M39 25l6 6-6 6" />
      <path d="M39 3l6 6-6 6" />
    </>
  );
  return (
    <span className={`wordmark ${size}`} role="img" aria-label="truffle">
      <span aria-hidden>tru</span>
      <svg className="ff" viewBox="0 0 50 40" fill="none" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <g stroke="var(--ink)" strokeWidth="11">{arrows}</g>
        <g stroke="var(--green)" strokeWidth="6">{arrows}</g>
      </svg>
      <span aria-hidden>le</span>
    </span>
  );
}

type Doodle = { className?: string; style?: CSSProperties };

/** Bent wire paperclip. */
export function Paperclip({ className = "", style }: Doodle) {
  return (
    <svg viewBox="0 0 24 60" className={`asset paperclip ${className}`} style={style} fill="none" stroke="#8c8c8c" strokeWidth="2.6" strokeLinecap="round" aria-hidden>
      <path d="M16 18V44c0 6-8 6-8 0V10c0-8 12-8 12 0v36c0 10-16 10-16 0V20" />
    </svg>
  );
}

/** Two little staples. */
export function Staples({ className = "", style }: Doodle) {
  return (
    <svg viewBox="0 0 40 12" className={`asset staples ${className}`} style={style} fill="none" stroke="#9a9a9a" strokeWidth="2.2" strokeLinecap="round" aria-hidden>
      <path d="M2 8V4h14v4" transform="rotate(-6 9 6)" />
      <path d="M24 8V4h14v4" transform="rotate(4 31 6)" />
    </svg>
  );
}

/** Loopy hand-drawn arrow, pointing right and down. */
export function ScribbleArrow({ className = "", style }: Doodle) {
  return (
    <svg viewBox="0 0 90 60" className={`asset scribble-arrow ${className}`} style={style} fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M4 10c14-8 30-6 34 6 3 9-8 14-11 6-3-9 10-14 22-10 14 5 24 18 28 36" />
      <path d="M68 40l9 8 4-12" />
    </svg>
  );
}

/** Wonky five-point star, drawn in one stroke. */
export function ScribbleStar({ className = "", style }: Doodle) {
  return (
    <svg viewBox="0 0 40 40" className={`asset star ${className}`} style={style} fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M20 3l5 12 13 1-10 8 4 13-12-8-11 8 4-13L3 16l13-1z" />
      <path d="M20 9l3 8 8 1" opacity="0.5" />
    </svg>
  );
}

/** Coffee-mug ring stain. */
export function CoffeeRing({ className = "", style }: Doodle) {
  return (
    <svg viewBox="0 0 100 100" className={`asset coffee ${className}`} style={style} fill="none" aria-hidden>
      <circle cx="50" cy="50" r="40" stroke="#7a4a1e" strokeWidth="5" strokeDasharray="190 12 40 9" opacity="0.35" />
      <circle cx="51" cy="49" r="37" stroke="#7a4a1e" strokeWidth="1.5" strokeDasharray="80 30" opacity="0.3" />
      <circle cx="86" cy="70" r="3" fill="#7a4a1e" opacity="0.3" />
    </svg>
  );
}

/** Round sticker with text running around it. */
export function Sticker({ text, children, tone = "yellow", className = "", style }: Doodle & { text: string; children?: ReactNode; tone?: "yellow" | "pink" | "lilac" }) {
  const id = `sticker-${text.replace(/\W/g, "")}`;
  return (
    <span className={`sticker ${tone} ${className}`} style={style} aria-hidden>
      <svg viewBox="0 0 100 100">
        <defs>
          <path id={id} d="M50 50m-36 0a36 36 0 1 1 72 0a36 36 0 1 1-72 0" />
        </defs>
        <circle cx="50" cy="50" r="47" className="sticker-bg" />
        <circle cx="50" cy="50" r="47" fill="none" stroke="#fff" strokeWidth="3" strokeDasharray="4 5" opacity="0.7" />
        <text className="sticker-text">
          <textPath href={`#${id}`}>{text}</textPath>
        </text>
      </svg>
      {children && <span className="sticker-mid">{children}</span>}
    </span>
  );
}

/**
 * SVG filters the CSS points at: `#rough` makes a straight border look drawn by hand,
 * `#crayon` breaks a fill up like wax on paper.
 */
export function InkFilters() {
  return (
    <svg width="0" height="0" style={{ position: "absolute" }} aria-hidden>
      <filter id="rough" x="-5%" y="-5%" width="110%" height="110%">
        <feTurbulence type="fractalNoise" baseFrequency="0.04" numOctaves="2" seed="7" />
        <feDisplacementMap in="SourceGraphic" scale="3.5" />
      </filter>
      <filter id="crayon" x="-5%" y="-5%" width="110%" height="110%">
        <feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" seed="2" result="grain" />
        <feColorMatrix in="grain" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 -2.2 1.5" result="holes" />
        <feComposite in="SourceGraphic" in2="holes" operator="in" result="waxy" />
        <feTurbulence type="fractalNoise" baseFrequency="0.05" numOctaves="2" seed="4" result="wob" />
        <feDisplacementMap in="waxy" in2="wob" scale="4" />
      </filter>
    </svg>
  );
}
