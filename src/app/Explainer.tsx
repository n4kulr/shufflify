import type { CSSProperties } from "react";
import { Tape } from "./ui";

const C = { pink: "#ff6fb5", blue: "#4d8bff", yellow: "#f4e842", green: "#1ed760", lilac: "#c9a7ff", red: "#ff4d3d" };
type Tone = keyof typeof C;

/** Flat vinyl record: ink disc, two groove rings, coloured label. */
function Record({ x, y, r = 19, tone, className, style }: { x: number; y: number; r?: number; tone: Tone; className?: string; style?: CSSProperties }) {
  return (
    <g className={className} style={style} transform={`translate(${x} ${y})`}>
      <g className="spin">
        <circle r={r} fill="var(--ink)" />
        <circle r={r * 0.78} fill="none" stroke="#3a3a3a" strokeWidth="1.2" />
        <circle r={r * 0.6} fill="none" stroke="#3a3a3a" strokeWidth="1.2" />
        <circle r={r * 0.42} fill={C[tone]} />
        <path d={`M${-r * 0.42} 0a${r * 0.42} ${r * 0.42} 0 0 1 ${r * 0.42}-${r * 0.42}`} fill="none" stroke="#fff" strokeOpacity=".6" strokeWidth="2" />
        <circle r={r * 0.1} fill="var(--paper)" />
      </g>
    </g>
  );
}

/** 01: Spotify's shuffle keeps landing on the same stuff. */
function Repeats() {
  const row: Tone[] = ["pink", "blue", "pink", "blue"];
  return (
    <svg viewBox="0 0 200 120" className="panel-art" aria-hidden>
      {row.map((t, i) => (
        <Record key={i} x={31 + i * 46} y={76} tone={t} className="hop" style={{ "--d": `${i * 0.18}s` } as CSSProperties} />
      ))}
      {/* "again?" speech bubble over the repeat */}
      <g className="bubble" transform="translate(112 8)">
        <path d="M0 6a6 6 0 0 1 6-6h52a6 6 0 0 1 6 6v18a6 6 0 0 1-6 6H22l-10 9 2-9H6a6 6 0 0 1-6-6z" fill="#fff" stroke="var(--ink)" strokeWidth="2.2" strokeLinejoin="round" />
        <text x="32" y="20" textAnchor="middle" className="svg-hand">
          again?!
        </text>
      </g>
    </svg>
  );
}

/** 02: we roll a real random order into a separate copy. */
function TrueShuffle() {
  const row: Tone[] = ["yellow", "pink", "lilac", "green"];
  return (
    <svg viewBox="0 0 200 120" className="panel-art" aria-hidden>
      <g className="die" transform="translate(84 4)">
        <rect width="32" height="32" rx="7" fill="#fff" stroke="var(--ink)" strokeWidth="2.5" />
        {[
          [9, 9],
          [23, 9],
          [16, 16],
          [9, 23],
          [23, 23],
        ].map(([cx, cy]) => (
          <circle key={`${cx}${cy}`} cx={cx} cy={cy} r="2.6" fill="var(--ink)" />
        ))}
      </g>
      {row.map((t, i) => (
        <Record key={t} x={31 + i * 46} y={84} tone={t} className="drop" style={{ "--d": `${0.5 + i * 0.12}s` } as CSSProperties} />
      ))}
    </svg>
  );
}

/** 03: hit play with shuffle switched off. */
function ShuffleOff() {
  return (
    <svg viewBox="0 0 200 120" className="panel-art" aria-hidden>
      <g className="play" transform="translate(58 60)">
        <circle r="30" fill="var(--green)" stroke="var(--ink)" strokeWidth="2.5" />
        <path d="M-9-14v28l23-14z" fill="var(--ink)" strokeLinejoin="round" />
      </g>
      {/* shuffle switch, off */}
      <g transform="translate(110 42)">
        <rect width="74" height="36" rx="18" fill="#eae3d2" stroke="var(--ink)" strokeWidth="2.5" />
        <circle className="knob" cx="18" cy="18" r="12" fill="#fff" stroke="var(--ink)" strokeWidth="2.2" />
        <path d="M38 13h3c4 0 5 10 9 10h4M51 20l3 3-3 3M38 23h3c4 0 5-10 9-10h4M51 10l3 3-3 3" fill="none" stroke="var(--ink)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
        <text x="37" y="56" textAnchor="middle" className="svg-mono off">
          OFF
        </text>
      </g>
    </svg>
  );
}

const PANELS = [
  { n: "01", tone: "pink", dot: "yellow", caption: "spotify shuffle repeats stuff", Art: Repeats },
  { n: "02", tone: "lilac", dot: "green", caption: "we shuffle a copy for real", Art: TrueShuffle },
  { n: "03", tone: "yellow", dot: "blue", caption: "play it with shuffle off", Art: ShuffleOff },
] as const;

/** Three-panel comic strip: the problem, what we do, how to listen. */
export default function Explainer() {
  return (
    <ol className="comic">
      {PANELS.map(({ n, tone, dot, caption, Art }, i) => (
        <li key={n} className="comic-panel" style={{ "--i": i } as CSSProperties}>
          <Tape tone={tone} className="top" />
          <span className={`num ${dot}`}>{n}</span>
          <div className="comic-frame">
            <Art />
          </div>
          <p className="caption">{caption}</p>
        </li>
      ))}
    </ol>
  );
}
