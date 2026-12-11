import type { CSSProperties } from "react";

const LABELS = ["#c9a7ff", "#f4e842", "#ff6fb5"];

function Record({ label }: { label: string }) {
  return (
    <svg viewBox="-50 -50 100 100" className="vinyl-disc" aria-hidden>
      <circle r="48" fill="var(--on-mat)" />
      <circle r="44.5" fill="var(--ink)" />
      <circle r="36" fill="none" stroke="#3b3b3b" strokeWidth="1.6" />
      <circle r="29" fill="none" stroke="#3b3b3b" strokeWidth="1.6" />
      <path d="M-34-12a36 36 0 0 1 22-22" fill="none" stroke="#5a5a5a" strokeWidth="2.4" strokeLinecap="round" />
      <circle r="17" fill={label} />
      <circle r="3.2" fill="var(--ink)" />
    </svg>
  );
}

/** Three records that keep swapping places, i.e. being shuffled. Pure CSS animation. */
export default function VinylStack() {
  return (
    <div className="vinyl-stack" aria-hidden>
      <svg viewBox="0 0 220 160" className="vinyl-arcs" fill="none" stroke="var(--on-mat)" strokeWidth="3" strokeLinecap="round">
        <path d="M16 52c-8 12-8 30 0 44" />
        <path d="M8 120c6 10 14 16 24 20" />
        <path d="M204 40c8 10 10 24 6 36" />
        <path d="M196 132c8-6 14-14 16-24" />
      </svg>
      {LABELS.map((label, i) => (
        <span key={label} className="vinyl" style={{ "--slot": i } as CSSProperties}>
          <Record label={label} />
        </span>
      ))}
    </div>
  );
}
