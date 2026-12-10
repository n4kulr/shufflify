"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { Badge, ShuffleArrows, Sparkle, Wordmark } from "./ui";

interface PlaylistView {
  id: string;
  name: string;
  image: string | null;
  total: number;
  owner: string;
  readable: boolean;
  owned: boolean;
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

  const hiddenCount = data ? data.playlists.filter((p) => !p.readable).length : 0;
  const selected = data?.playlists.find((p) => p.id === selectedId) ?? null;

  async function deleteAccount() {
    if (!confirm("Delete your Shufflify data (token, schedules, history)? Playlists already in your Spotify stay.")) return;
    await fetch("/api/account", { method: "DELETE" });
    window.location.href = "/";
  }

  return (
    <div className="app">
      <header className="topbar">
        <Wordmark />
        <input className="search" type="search" placeholder="Search" aria-label="Search playlists" value={query} onChange={(e) => setQuery(e.target.value)} />
        <ViewToggle view={view} onChange={changeView} />
      </header>

      <p className="hint">
        <Sparkle /> Play the <span className="tag">[shuffled]</span> copy with Spotify’s shuffle <b>off</b>. Originals are never touched.
      </p>

      {data && data.user.reconnectBy - Date.now() < 14 * 864e5 && (
        <p className="error">
          Spotify only lets Shufflify stay connected for 6 months. Daily shuffles stop on{" "}
          {new Date(data.user.reconnectBy).toLocaleDateString(undefined, { dateStyle: "medium" })}.{" "}
          <a href="/api/auth/login">Reconnect now</a>
        </p>
      )}

      {error && (
        <p className="error">
          {error}{" "}
          <button className="link" onClick={load}>
            Retry
          </button>
        </p>
      )}

      {!data && !error && (
        <div className="loading">
          <Badge spinning />
          <span>Loading your playlists…</span>
        </div>
      )}

      {data && (
        <>
          {visible.length === 0 && <p className="muted empty">No playlists match.</p>}

          <ul className={`playlists ${view}`} key={view}>
            {visible.map((p, i) => (
              <li key={p.id} style={{ "--i": Math.min(i, 24) } as CSSProperties}>
                <button className={`tile${p.readable ? "" : " locked"}`} onClick={() => setSelectedId(p.id)}>
                  <Cover p={p} />
                  <span className="tile-text">
                    <span className="tile-name">{p.name}</span>
                    <span className="tile-meta">
                      {p.total} track{p.total === 1 ? "" : "s"}
                      {!p.owned && ` · ${p.owner}`}
                    </span>
                  </span>
                  {p.schedule?.enabled && <span className="daily-dot" title="Reshuffles daily" />}
                </button>
              </li>
            ))}
          </ul>

          {hiddenCount > 0 && (
            <button className="link quiet more" onClick={() => setShowAll((v) => !v)}>
              {showAll ? "Hide" : "Show"} {hiddenCount} followed playlist{hiddenCount === 1 ? "" : "s"} Shufflify can’t shuffle
            </button>
          )}

          <History runs={data.runs} />
        </>
      )}

      <footer>
        {data && <span>Signed in as {data.user.name}</span>}
        <form action="/api/auth/logout" method="post">
          <button className="link quiet">Log out</button>
        </form>
        <button className="link quiet danger" onClick={deleteAccount}>
          Delete my data
        </button>
        <span className="spacer" />
        <span>Not affiliated with Spotify.</span>
      </footer>

      {selected && <Panel key={selected.id} p={selected} onClose={() => setSelectedId(null)} onChanged={load} />}
    </div>
  );
}

function ViewToggle({ view, onChange }: { view: View; onChange: (v: View) => void }) {
  return (
    <div className="seg" data-view={view} role="radiogroup" aria-label="Layout">
      <button role="radio" aria-checked={view === "grid"} title="Grid" onClick={() => onChange("grid")}>
        <svg viewBox="0 0 16 16" aria-hidden>
          <rect x="1.5" y="1.5" width="5.5" height="5.5" rx="1.5" />
          <rect x="9" y="1.5" width="5.5" height="5.5" rx="1.5" />
          <rect x="1.5" y="9" width="5.5" height="5.5" rx="1.5" />
          <rect x="9" y="9" width="5.5" height="5.5" rx="1.5" />
        </svg>
      </button>
      <button role="radio" aria-checked={view === "list"} title="List" onClick={() => onChange("list")}>
        <svg viewBox="0 0 16 16" aria-hidden>
          <rect x="1.5" y="2" width="13" height="2.5" rx="1.25" />
          <rect x="1.5" y="6.75" width="13" height="2.5" rx="1.25" />
          <rect x="1.5" y="11.5" width="13" height="2.5" rx="1.25" />
        </svg>
      </button>
    </div>
  );
}

function Cover({ p, className = "" }: { p: PlaylistView; className?: string }) {
  return p.image ? (
    <img src={p.image} alt="" className={`cover ${className}`} loading="lazy" />
  ) : (
    <span className={`cover blank ${className}`}>
      <ShuffleArrows />
    </span>
  );
}

function Panel({ p, onClose, onChanged }: { p: PlaylistView; onClose: () => void; onChanged: () => void }) {
  const [seed, setSeed] = useState("");
  const [busy, setBusy] = useState<"shuffle" | "schedule" | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string; link?: string } | null>(null);
  const [burst, setBurst] = useState(0);
  const [closing, setClosing] = useState(false);
  const sheetRef = useRef<HTMLDivElement>(null);
  const daily = !!p.schedule?.enabled;

  const close = useCallback(() => {
    setClosing(true);
    setTimeout(onClose, 180);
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
    setBurst((n) => n + 1);
    setMsg({
      ok: true,
      text: `Shuffled ${json.trackCount} tracks · seed ${json.seed}${json.skipped ? ` · skipped ${json.skipped} unavailable` : ""}`,
      link: openUrl(json.targetPlaylistId),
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

  return (
    <div className={`scrim${closing ? " closing" : ""}`} onMouseDown={(e) => e.target === e.currentTarget && close()}>
      <div className="sheet" role="dialog" aria-modal="true" aria-label={p.name} tabIndex={-1} ref={sheetRef}>
        <button className="close" onClick={close} aria-label="Close">
          ×
        </button>

        <div className={`deck${busy === "shuffle" ? " riffling" : ""}`}>
          {p.image && <img src={p.image} alt="" className="ghost g1" />}
          {p.image && <img src={p.image} alt="" className="ghost g2" />}
          <Cover p={p} className="hero" />
          {burst > 0 && (
            <span className="burst" key={burst} aria-hidden>
              {Array.from({ length: 8 }, (_, i) => (
                <Sparkle key={i} style={{ "--a": `${i * 45}deg` } as CSSProperties} />
              ))}
            </span>
          )}
        </div>

        <h2 className="sheet-title">{p.name}</h2>
        <p className="sheet-meta">
          {p.total} track{p.total === 1 ? "" : "s"} · {p.owned ? "yours" : `by ${p.owner}`}
        </p>

        {!p.readable ? (
          <p className="muted small center">Spotify only lets apps read playlists you own or collaborate on, so this one can’t be shuffled.</p>
        ) : (
          <>
            <button className="btn gloss lg block" disabled={busy !== null} onClick={shuffleNow}>
              <ShuffleArrows className="btn-icon" />
              {busy === "shuffle" ? "Shuffling…" : "Shuffle now"}
            </button>

            {msg && (
              <p className={`status ${msg.ok ? "good" : "bad"}`}>
                {msg.text}
                {msg.link && (
                  <>
                    {" · "}
                    <a href={msg.link} target="_blank" rel="noreferrer">
                      Open in Spotify ↗
                    </a>
                  </>
                )}
              </p>
            )}

            <div className="sheet-rows">
              <label className="toggle">
                <span>
                  Reshuffle daily
                  <small>Every morning, around 06:00 UTC</small>
                </span>
                <input type="checkbox" checked={daily} disabled={busy !== null} onChange={(e) => setDaily(e.target.checked)} />
                <span className="track" aria-hidden />
              </label>

              <label className="seed-row">
                <span>
                  Seed
                  <small>Blank = random. Reuse one to replay an order.</small>
                </span>
                <input className="seed" placeholder="random" value={seed} maxLength={64} onChange={(e) => setSeed(e.target.value)} />
              </label>
            </div>

            {daily && p.schedule?.lastRunDate && (
              <p className="muted small center">
                Last daily {p.schedule.lastRunDate} · seed <code>{p.schedule.lastSeed}</code>
                {p.schedule.lastStatus !== "ok" && <span className="bad"> · {p.schedule.lastStatus}</span>}
              </p>
            )}

            {p.schedule?.copyId && (
              <a className="copy-link" href={openUrl(p.schedule.copyId)} target="_blank" rel="noreferrer">
                Open <b>[shuffled] {p.name}</b> ↗
              </a>
            )}
          </>
        )}
      </div>
    </div>
  );
}

function History({ runs }: { runs: RunView[] }) {
  if (runs.length === 0) return null;
  return (
    <details className="history">
      <summary>
        Recent shuffles <span className="count">{runs.length}</span>
      </summary>
      <p className="muted small">Click a seed to copy it.</p>
      <div className="table-wrap">
        <table>
          <tbody>
            {runs.map((r) => (
              <tr key={r.id}>
                <td className="muted">{new Date(r.ran_at).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })}</td>
                <td>{r.playlist_name}</td>
                <td>
                  <code className="copyable" title="Copy seed" onClick={() => navigator.clipboard?.writeText(r.seed)}>
                    {r.seed}
                  </code>
                </td>
                <td className="muted">{r.trigger === "daily" ? "daily" : "manual"}</td>
                <td className="muted">{r.track_count || "—"}</td>
                <td className={r.status === "ok" ? "good" : "bad"}>{r.status === "ok" ? "✓" : r.status.replace(/^error: /, "")}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </details>
  );
}
