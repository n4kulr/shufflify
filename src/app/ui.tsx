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

/** Hand-drawn squiggle underline. */
export function Squiggle({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 120 12" className={`squiggle ${className}`} fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" aria-hidden>
      <path d="M2 7c10-6 16 4 26 0s16-6 26 0 16 4 26 0 16-6 26 0 10 2 12 0" />
    </svg>
  );
}

/** Lowercase "shufflify" where the "ff" is a green shuffle-arrows sticker. */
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
    <span className={`wordmark ${size}`} role="img" aria-label="shufflify">
      <span aria-hidden>shu</span>
      <svg className="ff" viewBox="0 0 50 40" fill="none" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <g stroke="var(--ink)" strokeWidth="11">{arrows}</g>
        <g stroke="var(--green)" strokeWidth="6">{arrows}</g>
      </svg>
      <span aria-hidden>lify</span>
    </span>
  );
}
