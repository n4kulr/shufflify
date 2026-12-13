"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import Sketch from "./Sketch";
import { CoffeeRing, Die, Dymo, Note, Paperclip, ScribbleArrow, ScribbleStar, ShuffleArrows, Sparkle, Staples, Tape, Wordmark } from "./ui";

interface PlaylistView {
  id: string;
  name: string;
  image: string | null;
  total: number;
  owner: string;
  readable: boolean;
  owned: boolean;
  /** Set when this is a shuffled copy ("<name> 🔀"): the name of the playlist it came from. */
  copyOf: string | null;
  schedule?: {
    enabled: boolean;
    copyId: string | null;
    lastRunDate: string | null;
    lastSeed: string | null;
    lastStatus: string | null;
  };
}

interface RunView {
  id: number;
  playlist_id: string;
  playlist_name: string;
  seed: string;
  trigger: "manual" | "daily";
  track_count: number;
  status: string;
  ran_at: number;
}

interface Data {
  user: { id: string; name: string; reconnectBy: number };
  playlists: PlaylistView[];
  runs: RunView[];
}

type View = "grid" | "list";

const openUrl = (id: string) => `https://open.spotify.com/playlist/${id}`;
const VIEW_KEY = "shufflify:view";
const TAPES = ["pink", "yellow", "lilac", "green", "blue"] as const;
const TILTS = [-1.8, 1.2, -0.8, 1.6, -1.3, 0.9];

const WORDS = ["midnight", "neon", "mixtape", "cosmic", "sunset", "glitter", "static", "bubblegum", "vinyl", "dreamy", "chaos", "lucky"];
function rollSeed() {
  const r = crypto.getRandomValues(new Uint32Array(2));
  return `${WORDS[r[0] % WORDS.length]}-${r[1] % 100}`;
}

export default function Dashboard() {
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [showAll, setShowAll] = useState(false);
  const [view, setView] = useState<View>("grid");
  const [selectedId, setSelectedId] = useState<string | null>(null);

  useEffect(() => {
    try {
      const saved = localStorage.getItem(VIEW_KEY);
      if (saved === "grid" || saved === "list") setView(saved);
    } catch {}
  }, []);

  function changeView(v: View) {
    setView(v);
    try {
      localStorage.setItem(VIEW_KEY, v);
    } catch {}
  }

  const load = useCallback(async () => {
    const res = await fetch("/api/playlists", { cache: "no-store" });
    const json = await res.json();
    if (res.status === 401) {
      window.location.href = `/?error=${encodeURIComponent(json.error ?? "Please log in again.")}`;
      return;
    }
    if (!res.ok) return setError(json.error ?? "Something went wrong.");
    setError(null);
    setData(json);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const visible = useMemo(() => {
    if (!data) return [];
    const q = query.trim().toLowerCase();
    return data.playlists
      .filter((p) => showAll || p.readable)
      .filter((p) => !q || p.name.toLowerCase().includes(q))
      .sort((a, b) => Number(!!b.schedule?.enabled) - Number(!!a.schedule?.enabled));
  }, [data, query, showAll]);

  const shuffledAlready = visible.filter((p) => p.copyOf);
  const originals = visible.filter((p) => !p.copyOf);
  const hiddenCount = data ? data.playlists.filter((p) => !p.readable).length : 0;
  const selected = data?.playlists.find((p) => p.id === selectedId) ?? null;
  const selectedIndex = selected ? data!.playlists.indexOf(selected) : 0;

  async function deleteAccount() {
    if (!confirm("Delete your Truffle data (token, schedules, history)? Playlists already in your Spotify stay.")) return;
    await fetch("/api/account", { method: "DELETE" });
    window.location.href = "/";
  }

  return (
    <div className="app">
      <header className="topbar">
        <a href="/" className="home" aria-label="truffle home">
          <Wordmark />
        </a>
        <label className="search">
          <Sketch delay={0.1} />
          <svg viewBox="0 0 24 24" aria-hidden>
            <circle cx="10.5" cy="10.5" r="6.5" />
            <path d="M15.5 15.5L20 20" />
          </svg>
          <input type="search" placeholder="find a playlist…" aria-label="Search playlists" value={query} onChange={(e) => setQuery(e.target.value)} />
        </label>
        <ViewToggle view={view} onChange={changeView} />
      </header>

      <div className="page-head">
        <h1>pick a playlist</h1>
        {data && <Dymo>{visible.length} playlists</Dymo>}
        <ScribbleStar className="head-star" />
      </div>

      {data && data.user.reconnectBy - Date.now() < 14 * 864e5 && (
        <p className="error">
          <Sketch />
          Spotify makes us reconnect every 6 months. Daily shuffles stop{" "}
          {new Date(data.user.reconnectBy).toLocaleDateString(undefined, { dateStyle: "medium" })}.{" "}
          <a href="/api/auth/login">reconnect →</a>
        </p>
      )}

      {error && (
        <p className="error">
          <Sketch />
          {error}{" "}
          <button className="link" onClick={load}>
            retry
          </button>
        </p>
      )}

      {!data && !error && (
        <div className="loading">
          <Die className="rolling" />
          <span>digging through your crates…</span>
        </div>
      )}

      {data && (
        <>
          {visible.length === 0 && <p className="empty">nothing here ¯\_(ツ)_/¯</p>}

          {shuffledAlready.length > 0 && (
            <section className="shelf">
              <h2>
                <span className="check">✓</span> shuffled already
              </h2>
              <PlaylistList items={shuffledAlready} all={data.playlists} view={view} onPick={setSelectedId} />
            </section>
          )}

          {originals.length > 0 && (
            <section className="shelf">
              {shuffledAlready.length > 0 && <h2>originals</h2>}
              <PlaylistList items={originals} all={data.playlists} view={view} onPick={setSelectedId} />
            </section>
          )}

          {hiddenCount > 0 && (
            <button className="link more" onClick={() => setShowAll((v) => !v)}>
              {showAll ? "hide" : "show"} {hiddenCount} followed playlist{hiddenCount === 1 ? "" : "s"} (can’t shuffle those)
            </button>
          )}

          <History runs={data.runs} playlists={data.playlists} />
        </>
      )}

      <footer>
        {data && <span>hi {data.user.name} ✿</span>}
        <form action="/api/auth/logout" method="post">
          <button className="link">log out</button>
        </form>
        <button className="link danger" onClick={deleteAccount}>
          delete my data
        </button>
        <span className="spacer" />
        <span>not affiliated with Spotify</span>
      </footer>

      {selected && <Panel key={selected.id} p={selected} tape={TAPES[selectedIndex % TAPES.length]} onClose={() => setSelectedId(null)} onChanged={load} />}
    </div>
  );
}

function PlaylistList({ items, all, view, onPick }: { items: PlaylistView[]; all: PlaylistView[]; view: View; onPick: (id: string) => void }) {
  return (
    <ul className={`playlists ${view}`} key={view}>
      {items.map((p, i) => {
        const k = all.indexOf(p); // stable tape colour + tilt per playlist
        return (
          <li key={p.id} style={{ "--i": Math.min(i, 24), "--tilt": `${TILTS[k % TILTS.length]}deg` } as CSSProperties}>
            <button className={`tile${p.readable ? "" : " locked"}`} onClick={() => onPick(p.id)}>
              <Sketch delay={0.15 + Math.min(i, 24) * 0.035} />
              {view === "grid" && <Tape tone={TAPES[k % TAPES.length]} className="top" />}
              <Cover p={p} />
              <span className="tile-text">
                <span className="tile-name">{p.name}</span>
                <span className="tile-meta">
                  {p.total} tracks{!p.owned && ` · ${p.owner}`}
                </span>
              </span>
              {p.schedule?.enabled && <span className="stamp-badge">daily</span>}
              {!p.readable && <span className="stamp-badge red">locked</span>}
            </button>
          </li>
        );
      })}
    </ul>
  );
}

function ViewToggle({ view, onChange }: { view: View; onChange: (v: View) => void }) {
  return (
    <div className="seg" role="radiogroup" aria-label="Layout">
      <Sketch delay={0.2} />
      <button role="radio" aria-checked={view === "grid"} title="Grid" onClick={() => onChange("grid")}>
        <svg viewBox="0 0 16 16" aria-hidden>
          <rect x="1.5" y="1.5" width="5" height="5" rx="1" />
          <rect x="9.5" y="1.5" width="5" height="5" rx="1" />
          <rect x="1.5" y="9.5" width="5" height="5" rx="1" />
          <rect x="9.5" y="9.5" width="5" height="5" rx="1" />
        </svg>
      </button>
      <button role="radio" aria-checked={view === "list"} title="List" onClick={() => onChange("list")}>
        <svg viewBox="0 0 16 16" aria-hidden>
          <path d="M5.5 3.5h9M5.5 8h9M5.5 12.5h9" />
          <circle cx="2" cy="3.5" r="1" />
          <circle cx="2" cy="8" r="1" />
          <circle cx="2" cy="12.5" r="1" />
        </svg>
      </button>
    </div>
  );
}

function Cover({ p }: { p: PlaylistView }) {
  return p.image ? (
    <img src={p.image} alt="" className="cover" loading="lazy" />
  ) : (
    <span className="cover blank">
      <Note />
    </span>
  );
}

function Panel({ p, tape, onClose, onChanged }: { p: PlaylistView; tape: (typeof TAPES)[number]; onClose: () => void; onChanged: () => void }) {
  const [seed, setSeed] = useState("");
  const [busy, setBusy] = useState<"shuffle" | "schedule" | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string; link?: string; note?: string } | null>(null);
  const [stamped, setStamped] = useState(0);
  const [rolls, setRolls] = useState(0);
  const [closing, setClosing] = useState(false);
  const sheetRef = useRef<HTMLDivElement>(null);
  const daily = !!p.schedule?.enabled;

  const close = useCallback(() => {
    setClosing(true);
    setTimeout(onClose, 160);
  }, [onClose]);

  useEffect(() => {
    const prevFocus = document.activeElement as HTMLElement | null;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    sheetRef.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && close();
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = prevOverflow;
      prevFocus?.focus();
    };
  }, [close]);

  async function shuffleNow() {
    setBusy("shuffle");
    setMsg(null);
    const res = await fetch("/api/shuffle", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ playlistId: p.id, playlistName: p.name, seed }),
    });
    const json = await res.json().catch(() => ({}));
    setBusy(null);
    if (!res.ok) return setMsg({ ok: false, text: json.error ?? "Shuffle failed." });
    setStamped((n) => n + 1);
    setMsg({
      ok: true,
      text: `${json.trackCount} tracks · seed ${json.seed}${json.skipped ? ` · ${json.skipped} unavailable skipped` : ""}`,
      link: openUrl(json.targetPlaylistId),
      note: json.cover === "noscope" ? "log out and back in once so Truffle can put the 🔀 cover on it" : undefined,
    });
    onChanged();
  }

  async function setDaily(enabled: boolean) {
    setBusy("schedule");
    await fetch("/api/schedules", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ playlistId: p.id, playlistName: p.name, enabled }),
    });
    setBusy(null);
    onChanged();
  }

  const copyLink = msg?.link ?? (p.schedule?.copyId ? openUrl(p.schedule.copyId) : null);

  return (
    <div className={`scrim${closing ? " closing" : ""}`} onMouseDown={(e) => e.target === e.currentTarget && close()}>
      <div className="sheet" role="dialog" aria-modal="true" aria-label={p.name} tabIndex={-1} ref={sheetRef}>
        <button className="back" onClick={close}>
          <Sketch />
          ← back
        </button>

        <div className={`polaroid big${busy === "shuffle" ? " riffling" : ""}`}>
          <Sketch delay={0.1} />
          <Tape tone={tape} className="tl" />
          <Tape tone={TAPES[(TAPES.indexOf(tape) + 2) % TAPES.length]} className="tr" />
          <Cover p={p} />
          <span className="tile-name">{p.name}</span>
          <span className="tile-meta">
            {p.total} tracks · {p.owned ? "yours" : `by ${p.owner}`}
          </span>
          {daily && <span className="stamp-badge">daily on</span>}
          {stamped > 0 && (
            <span className="stamp" key={stamped}>
              shuffled ✓
            </span>
          )}
          <Paperclip className="clip" />
          <Note className="pd1" />
          <Sparkle className="pd2 yellow" />
        </div>

        <div className="controls-wrap">
        <div className="controls">
          <Sketch delay={0.2} />
          <Staples className="staples" />
          <CoffeeRing className="ring" />
          {!p.readable ? (
            <p className="locked-note">
              <b>locked 🔒</b> Spotify only lets apps read playlists you own or collab on.
            </p>
          ) : (
            <>
              <Dymo className="target">{p.copyOf ? `↻ reshuffles this copy of ${p.copyOf}` : `→ ${p.name} 🔀`}</Dymo>

              <span className="press-me" aria-hidden>
                <ScribbleArrow />
                press
              </span>
              <button className="btn green lg block" disabled={busy !== null} onClick={shuffleNow}>
                <Sketch delay={0.45} />
                <ShuffleArrows className="btn-icon" />
                {busy === "shuffle" ? "shuffling…" : p.copyOf ? "shuffle it again" : "shuffle it"}
              </button>

              {msg && (
                <p className={`status ${msg.ok ? "good" : "bad"}`}>
                  {msg.ok ? "done! " : ""}
                  {msg.text}
                  {msg.note && <small>{msg.note}</small>}
                </p>
              )}

              <hr className="perf" />

              <label className="row toggle">
                <span className="row-icon" aria-hidden>
                  ☀︎
                </span>
                <span className="row-text">
                  daily reshuffle
                  <small>every morning</small>
                </span>
                <input type="checkbox" checked={daily} disabled={busy !== null} onChange={(e) => setDaily(e.target.checked)} />
                <span className="switch" aria-hidden />
              </label>

              <div className="row seed-row">
                <span className="row-text">
                  seed
                  <small>same seed = same order</small>
                </span>
                <span className="seed-box">
                  <input aria-label="Seed" placeholder="random" value={seed} maxLength={64} onChange={(e) => setSeed(e.target.value)} />
                  <button
                    className={`dice r${rolls % 2}`}
                    title="Roll a seed"
                    aria-label="Roll a random seed"
                    onClick={() => {
                      setRolls((n) => n + 1);
                      setSeed(rollSeed());
                    }}
                  >
                    <Sketch delay={0.6} />
                    <Die />
                  </button>
                </span>
              </div>

              {daily && p.schedule?.lastRunDate && (
                <p className="last">
                  last daily {p.schedule.lastRunDate} · <code>{p.schedule.lastSeed}</code>
                  {p.schedule.lastStatus !== "ok" && <span className="bad"> · {p.schedule.lastStatus}</span>}
                </p>
              )}

              {copyLink ? (
                <a className="hint-chip" href={copyLink} target="_blank" rel="noreferrer">
                  <Sketch delay={0.7} />
                  <ShuffleArrows className="crossed" />
                  <span>
                    open the copy, play with shuffle <b>off</b> ↗
                  </span>
                </a>
              ) : (
                <p className="hint-chip">
                  <Sketch delay={0.7} />
                  <ShuffleArrows className="crossed" />
                  <span>
                    play the copy with shuffle <b>off</b>
                  </span>
                </p>
              )}
            </>
          )}
        </div>
        </div>
      </div>
    </div>
  );
}

/** Recent shuffles as a stamp album: one stamp per run, with its playlist's cover and a postmark. */
function History({ runs, playlists }: { runs: RunView[]; playlists: PlaylistView[] }) {
  const [copied, setCopied] = useState<number | null>(null);
  if (runs.length === 0) return null;
  const cover = new Map(playlists.map((p) => [p.id, p.image]));

  function copy(r: RunView) {
    navigator.clipboard?.writeText(r.seed);
    setCopied(r.id);
    setTimeout(() => setCopied((c) => (c === r.id ? null : c)), 1200);
  }

  return (
    <details className="history">
      <summary>
        recent shuffles <Dymo>{runs.length}</Dymo>
      </summary>
      <div className="album">
        <Sketch />
        <p className="album-head">tap a stamp to copy its seed</p>
        <ul className="stamps">
          {runs.map((r, i) => {
            const ok = r.status === "ok";
            const img = cover.get(r.playlist_id);
            return (
              <li key={r.id} style={{ "--tilt": `${TILTS[i % TILTS.length] * 1.4}deg` } as CSSProperties}>
                <button className="pstamp" title={ok ? `Copy seed ${r.seed}` : r.status} onClick={() => copy(r)}>
                  <span className="hinge" aria-hidden />
                  <span className="stamp-face">
                    {img ? (
                      <img src={img} alt="" loading="lazy" />
                    ) : (
                      <span className="stamp-blank">
                        <Note />
                      </span>
                    )}
                    <span className="stamp-issuer">truffle</span>
                    <span className="stamp-value">{r.seed}</span>
                  </span>
                  <Postmark date={r.ran_at} label={ok ? (r.trigger === "daily" ? "daily" : "by hand") : "returned"} bad={!ok} />
                  {copied === r.id && <span className="stamp-copied">copied</span>}
                </button>
                <span className="stamp-caption">
                  <b>{r.playlist_name}</b>
                  {ok ? `${r.track_count} tracks` : r.status.replace(/^error: /, "")}
                </span>
              </li>
            );
          })}
        </ul>
      </div>
    </details>
  );
}

/** Round cancellation mark: label around the top, date in the middle, wavy lines trailing off. */
function Postmark({ date, label, bad }: { date: number; label: string; bad: boolean }) {
  const d = new Date(date);
  const day = d.toLocaleDateString(undefined, { month: "short", day: "numeric" }).toUpperCase();
  const id = `pm-${date}`;
  return (
    <svg viewBox="0 0 150 70" className={`postmark${bad ? " bad" : ""}`} aria-hidden>
      <defs>
        <path id={id} d="M12 35a23 23 0 0 1 46 0" />
      </defs>
      <circle cx="35" cy="35" r="30" />
      <circle cx="35" cy="35" r="19" strokeWidth="1.4" />
      <text fontSize="9" letterSpacing="1">
        <textPath href={`#${id}`} startOffset="50%" textAnchor="middle">
          {label.toUpperCase()}
        </textPath>
      </text>
      <text x="35" y="39" fontSize="11" textAnchor="middle">
        {day}
      </text>
      <text x="35" y="55" fontSize="7" textAnchor="middle">
        {d.getFullYear()}
      </text>
      <path d="M68 20c9-5 17 5 26 0s17-5 26 0 17 5 26 0" />
      <path d="M68 30c9-5 17 5 26 0s17-5 26 0 17 5 26 0" />
      <path d="M68 40c9-5 17 5 26 0s17-5 26 0 17 5 26 0" />
      <path d="M68 50c9-5 17 5 26 0s17-5 26 0 17 5 26 0" />
    </svg>
  );
}
