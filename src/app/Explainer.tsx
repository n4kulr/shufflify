import { Tape } from "./ui";

const C = { pink: "#ff6fb5", blue: "#4d8bff", yellow: "#f4e842", green: "#1ed760", lilac: "#c9a7ff" };
type Tone = keyof typeof C;

/** One track as a flat coloured bar with a note dot and a "title" line. */
function Bar({ x, y, w = 92, tone, className }: { x: number; y: number; w?: number; tone: Tone; className?: string }) {
  return (
    <g className={className} transform={`translate(${x} ${y})`}>
      <rect width={w} height="16" rx="4" fill={C[tone]} stroke="var(--ink)" strokeWidth="2" />
      <circle cx="9" cy="8" r="3" fill="var(--ink)" />
      <path d={`M18 8h${w - 30}`} stroke="var(--ink)" strokeWidth="2.5" strokeLinecap="round" />
    </g>
  );
}

const ORDER: Tone[] = ["pink", "blue", "yellow", "green", "lilac"];

function PlaysFavorites() {
  return (
    <svg viewBox="0 0 200 130" className="panel-art" aria-hidden>
      {ORDER.map((t, i) => (
        <Bar key={t} x={54} y={10 + i * 22} tone={t} className={i === 0 || i === 2 ? "fav" : "dim"} />
      ))}
      {/* the same two tracks keep looping */}
      <path className="loop" d="M50 18c-22 0-22 44 0 44" fill="none" stroke="var(--ink)" strokeWidth="2.5" strokeLinecap="round" />
      <path d="M44 56l7 6-7 6" fill="none" stroke="var(--ink)" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
      <path className="loop" d="M150 62c22 0 22-44 0-44" fill="none" stroke="var(--ink)" strokeWidth="2.5" strokeLinecap="round" />
      <path d="M156 12l-7 6 7 6" fill="none" stroke="var(--ink)" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
      {/* dizzy face */}
      <g transform="translate(170 104)">
        <circle r="14" fill="#fff" stroke="var(--ink)" strokeWidth="2" />
        <path d="M-7-5l4 4m0-4l-4 4M3-5l4 4m0-4l-4 4" stroke="var(--ink)" strokeWidth="1.8" strokeLinecap="round" />
        <path d="M-6 7c2-2 4 2 6 0s4-2 6 0" fill="none" stroke="var(--ink)" strokeWidth="1.8" strokeLinecap="round" />
      </g>
    </svg>
  );
}

function ShuffleCopy() {
  const scrambled: Tone[] = ["green", "pink", "lilac", "blue", "yellow"];
  return (
    <svg viewBox="0 0 200 130" className="panel-art" aria-hidden>
      {ORDER.map((t, i) => (
        <Bar key={t} x={6} y={22 + i * 19} w={56} tone={t} />
      ))}
      <g className="cross" fill="none" strokeLinecap="round" strokeLinejoin="round">
        <g stroke="var(--ink)" strokeWidth="9">
          <path d="M68 54h4c9 0 11 22 20 22h6M96 70l6 6-6 6M68 76h4c9 0 11-22 20-22h6M96 48l6 6-6 6" />
        </g>
        <g stroke="var(--green)" strokeWidth="5">
          <path d="M68 54h4c9 0 11 22 20 22h6M96 70l6 6-6 6M68 76h4c9 0 11-22 20-22h6M96 48l6 6-6 6" />
        </g>
      </g>
      <g className="die" transform="translate(74 4)">
        <rect width="24" height="24" rx="5" fill="#fff" stroke="var(--ink)" strokeWidth="2" />
        <circle cx="7" cy="7" r="2" fill="var(--ink)" />
        <circle cx="17" cy="7" r="2" fill="var(--ink)" />
        <circle cx="12" cy="12" r="2" fill="var(--ink)" />
        <circle cx="7" cy="17" r="2" fill="var(--ink)" />
        <circle cx="17" cy="17" r="2" fill="var(--ink)" />
      </g>
      <rect x="110" y="8" width="84" height="118" rx="6" fill="#fff" stroke="var(--ink)" strokeWidth="2" />
      <text x="152" y="24" textAnchor="middle" className="svg-mono">
        [shuffled]
      </text>
      {scrambled.map((t, i) => (
        <Bar key={t} x={118} y={32 + i * 18} w={68} tone={t} className="drop" />
      ))}
    </svg>
  );
}

function ShuffleOff() {
  return (
    <svg viewBox="0 0 200 130" className="panel-art" aria-hidden>
      <rect x="40" y="6" width="120" height="26" rx="6" fill="#fff" stroke="var(--ink)" strokeWidth="2" />
      <circle cx="56" cy="19" r="8" fill="var(--green)" stroke="var(--ink)" strokeWidth="2" />
      <path d="M53.5 15v8l6-4z" fill="var(--ink)" />
      <rect x="70" y="16" width="80" height="6" rx="3" fill="#e9e3d3" />
      <rect className="progress" x="70" y="16" width="34" height="6" rx="3" fill="var(--ink)" />
      {(["pink", "blue", "yellow"] as Tone[]).map((t, i) => (
        <g key={t}>
          <text x="40" y={56 + i * 26} textAnchor="middle" className="svg-mono big">
            {i + 1}
          </text>
          <Bar x={52} y={44 + i * 26} w={86} tone={t} />
        </g>
      ))}
      {/* shuffle icon, crossed out */}
      <g transform="translate(150 60)">
        <path d="M2 8h4c6 0 8 16 14 16h6M22 20l4 4-4 4M2 24h4c6 0 8-16 14-16h6M22 4l4 4-4 4" fill="none" stroke="var(--ink)" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
        <path className="slash" d="M-2 0l32 32M30 0L-2 32" stroke="var(--red)" strokeWidth="4" strokeLinecap="round" />
        <text x="14" y="50" textAnchor="middle" className="svg-mono red">
          OFF
        </text>
      </g>
    </svg>
  );
}

const PANELS = [
  { n: "01", tone: "pink", dot: "yellow", caption: "spotify plays favorites", Art: PlaysFavorites },
  { n: "02", tone: "lilac", dot: "green", caption: "we shuffle a copy", Art: ShuffleCopy },
  { n: "03", tone: "yellow", dot: "blue", caption: "play it with shuffle off", Art: ShuffleOff },
] as const;

/** Three-panel comic strip: why Spotify's shuffle is meh, what we do, how to listen. */
export default function Explainer() {
  return (
    <ol className="comic">
      {PANELS.map(({ n, tone, dot, caption, Art }, i) => (
        <li key={n} className="comic-panel" style={{ "--i": i } as React.CSSProperties}>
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
