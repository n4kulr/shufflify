import type { CSSProperties } from "react";

/** Four-point Y2K sparkle. */
export function Sparkle({ className = "", style }: { className?: string; style?: CSSProperties }) {
  return (
    <svg viewBox="0 0 24 24" className={`sparkle ${className}`} style={style} aria-hidden>
      <path d="M12 0C12.8 7.6 16.4 11.2 24 12C16.4 12.8 12.8 16.4 12 24C11.2 16.4 7.6 12.8 0 12C7.6 11.2 11.2 7.6 12 0Z" fill="currentColor" />
    </svg>
  );
}

/** Crossing shuffle arrows. */
export function ShuffleArrows({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={className} fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path className="arrow-a" d="M6 10.5h3.5c5 0 7.5 11 12.5 11h3.5M22.5 18l3.5 3.5-3.5 3.5" />
      <path className="arrow-b" d="M6 21.5h3.5c5 0 7.5-11 12.5-11h3.5M22.5 7l3.5 3.5-3.5 3.5" />
    </svg>
  );
}

/** Glossy green app-icon badge holding the shuffle arrows. */
export function Badge({ spinning = false }: { spinning?: boolean }) {
  return (
    <span className={`badge${spinning ? " spinning" : ""}`} aria-hidden>
      <ShuffleArrows />
    </span>
  );
}

/**
 * Logo: lowercase chrome "shufflify" where the "ff" is the shuffle arrows,
 * with green arrowheads and twinkling sparkles.
 */
export function Wordmark({ size = "sm" }: { size?: "sm" | "lg" }) {
  return (
    <span className={`wordmark ${size}`} role="img" aria-label="shufflify">
      <span className="chrome" aria-hidden>
        shu
      </span>
      <svg className="ff" viewBox="0 0 50 40" fill="none" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <defs>
          <linearGradient id="sfy-chrome" x1="0" y1="4" x2="0" y2="36" gradientUnits="userSpaceOnUse">
            <stop offset="0" stopColor="#ffffff" />
            <stop offset=".42" stopColor="#c9ced6" />
            <stop offset=".52" stopColor="#7d858f" />
            <stop offset=".68" stopColor="#e6fff0" />
            <stop offset="1" stopColor="#5df094" />
          </linearGradient>
        </defs>
        <g stroke="url(#sfy-chrome)" strokeWidth="7">
          <path className="ff-a" d="M5 9h5c11 0 14 22 25 22h4" />
          <path className="ff-b" d="M5 31h5c11 0 14-22 25-22h4" />
        </g>
        <g stroke="var(--green)" strokeWidth="6.5">
          <path className="ff-head-a" d="M39 25l6 6-6 6" />
          <path className="ff-head-b" d="M39 3l6 6-6 6" />
        </g>
      </svg>
      <span className="chrome" aria-hidden>
        lify
      </span>
      <Sparkle className="s1" />
      {size === "lg" && (
        <>
          <Sparkle className="s2" />
          <Sparkle className="s3" />
        </>
      )}
    </span>
  );
}
