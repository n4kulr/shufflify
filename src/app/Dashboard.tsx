"use client";

import { useCallback, useEffect, useMemo, useState } from "react";

type Mode = "copy" | "inplace";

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
    mode: Mode;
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
  mode: Mode;
  track_count: number;
  status: string;
  ran_at: number;
}

interface Data {
  user: { id: string; name: string; reconnectBy: number };
  playlists: PlaylistView[];
  runs: RunView[];
}

const openUrl = (id: string) => `https://open.spotify.com/playlist/${id}`;

export default function Dashboard() {
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [showAll, setShowAll] = useState(false);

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

  async function deleteAccount() {
    if (!confirm("Delete your Shufflify data (token, schedules, history)? Playlists already in your Spotify stay.")) return;
    await fetch("/api/account", { method: "DELETE" });
    window.location.href = "/";
  }

  return (
    <div className="app">
      <header className="topbar">
        <div className="logo">
          <Icon /> Shufflify
        </div>
        <div className="who">
          {data && <span>{data.user.name}</span>}
          <form action="/api/auth/logout" method="post">
            <button className="btn ghost sm">Log out</button>
          </form>
        </div>
      </header>

      <main>
        <section className="hint">
          <b>How to listen:</b> open a <span className="tag">· Shufflify</span> playlist in Spotify and play it with
          Spotify’s shuffle <b>off</b>. The order is already random. Daily shuffles run once a day (around 06:00 UTC), each
          with a new random seed.
        </section>

        {data && data.user.reconnectBy - Date.now() < 14 * 864e5 && (
          <p className="error">
            Spotify only lets Shufflify stay connected for 6 months at a time. Daily shuffles stop on{" "}
            {new Date(data.user.reconnectBy).toLocaleDateString(undefined, { dateStyle: "medium" })}.{" "}
            <a href="/api/auth/login">Reconnect now</a> to keep them running.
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

        {!data && !error && <p className="muted">Loading your playlists…</p>}

        {data && (
          <>
            <div className="toolbar">
              <input className="search" placeholder="Search playlists" value={query} onChange={(e) => setQuery(e.target.value)} />
              {hiddenCount > 0 && (
                <label className="check">
                  <input type="checkbox" checked={showAll} onChange={(e) => setShowAll(e.target.checked)} />
                  Show {hiddenCount} followed playlist{hiddenCount === 1 ? "" : "s"} I can’t shuffle
                </label>
              )}
            </div>

            {visible.length === 0 && <p className="muted">No playlists match.</p>}

            <div className="grid">
              {visible.map((p) => (
                <PlaylistCard key={p.id} p={p} onChanged={load} />
              ))}
            </div>

            <History runs={data.runs} />
          </>
        )}
      </main>

      <footer>
        <span>Shufflify isn’t affiliated with Spotify.</span>
        <button className="link danger" onClick={deleteAccount}>
          Delete my data
        </button>
      </footer>
    </div>
  );
}

function PlaylistCard({ p, onChanged }: { p: PlaylistView; onChanged: () => void }) {
  const [mode, setMode] = useState<Mode>(p.schedule?.mode ?? "copy");
  const [seed, setSeed] = useState("");
  const [busy, setBusy] = useState<"shuffle" | "schedule" | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string; link?: string } | null>(null);
  const daily = !!p.schedule?.enabled;

  async function shuffleNow() {
    if (mode === "inplace" && !confirm(`Rewrite “${p.name}” itself in a new order? Spotify will reset every song’s “date added”.`)) return;
    setBusy("shuffle");
    setMsg(null);
    const res = await fetch("/api/shuffle", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ playlistId: p.id, playlistName: p.name, mode, seed }),
    });
    const json = await res.json().catch(() => ({}));
    setBusy(null);
    if (!res.ok) return setMsg({ ok: false, text: json.error ?? "Shuffle failed." });
    setMsg({
      ok: true,
      text: `Shuffled ${json.trackCount} tracks · seed ${json.seed}${json.skipped ? ` · skipped ${json.skipped} unavailable` : ""}`,
      link: openUrl(json.targetPlaylistId),
    });
    onChanged();
  }

  async function setDaily(enabled: boolean, m: Mode = mode) {
    setBusy("schedule");
    await fetch("/api/schedules", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ playlistId: p.id, playlistName: p.name, mode: m, enabled }),
    });
    setBusy(null);
    onChanged();
  }

  function changeMode(m: Mode) {
    setMode(m);
    if (daily) setDaily(true, m);
  }

  return (
    <article className={`card${daily ? " on" : ""}${p.readable ? "" : " disabled"}`}>
      <div className="card-head">
        {p.image ? <img src={p.image} alt="" className="cover" /> : <div className="cover blank" />}
        <div className="meta">
          <h3 title={p.name}>{p.name}</h3>
          <span className="muted">
            {p.total} track{p.total === 1 ? "" : "s"}
            {!p.owned && ` · by ${p.owner}`}
          </span>
        </div>
        {p.schedule?.copyId && (
          <a className="open" href={openUrl(p.schedule.copyId)} target="_blank" rel="noreferrer" title="Open the Shufflify copy">
            ↗
          </a>
        )}
      </div>

      {!p.readable ? (
        <p className="muted small">Spotify only lets apps read playlists you own or collaborate on.</p>
      ) : (
        <>
          <div className="seg" role="radiogroup" aria-label="Where to write">
            <button role="radio" aria-checked={mode === "copy"} className={mode === "copy" ? "sel" : ""} onClick={() => changeMode("copy")}>
              Separate copy
            </button>
            <button
              role="radio"
              aria-checked={mode === "inplace"}
              className={mode === "inplace" ? "sel" : ""}
              disabled={!p.owned}
              title={p.owned ? "Reorders this playlist itself" : "Only for playlists you own"}
              onClick={() => changeMode("inplace")}
            >
              In place
            </button>
          </div>

          <div className="row">
            <input className="seed" placeholder="Seed (random if blank)" value={seed} maxLength={64} onChange={(e) => setSeed(e.target.value)} />
            <button className="btn primary" disabled={busy !== null} onClick={shuffleNow}>
              {busy === "shuffle" ? "Shuffling…" : "Shuffle now"}
            </button>
          </div>

          <label className="toggle">
            <input type="checkbox" checked={daily} disabled={busy !== null} onChange={(e) => setDaily(e.target.checked)} />
            <span className="track" aria-hidden />
            Reshuffle every day
          </label>

          {p.schedule?.lastRunDate && daily && (
            <p className="small muted">
              Last daily: {p.schedule.lastRunDate} · seed <code>{p.schedule.lastSeed}</code>
              {p.schedule.lastStatus !== "ok" && <span className="bad"> · {p.schedule.lastStatus}</span>}
            </p>
          )}
        </>
      )}

      {msg && (
        <p className={`small ${msg.ok ? "good" : "bad"}`}>
          {msg.text}
          {msg.link && (
            <>
              {" "}
              ·{" "}
              <a href={msg.link} target="_blank" rel="noreferrer">
                Open in Spotify
              </a>
            </>
          )}
        </p>
      )}
    </article>
  );
}

function History({ runs }: { runs: RunView[] }) {
  if (runs.length === 0) return null;
  return (
    <section className="history">
      <h2>Recent shuffles</h2>
      <p className="muted small">To replay an order, paste its seed into that playlist’s seed box.</p>
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>When</th>
              <th>Playlist</th>
              <th>Seed</th>
              <th>Type</th>
              <th>Tracks</th>
              <th>Status</th>
            </tr>
          </thead>
          <tbody>
            {runs.map((r) => (
              <tr key={r.id}>
                <td>{new Date(r.ran_at).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })}</td>
                <td>{r.playlist_name}</td>
                <td>
                  <code className="copyable" title="Copy seed" onClick={() => navigator.clipboard?.writeText(r.seed)}>
                    {r.seed}
                  </code>
                </td>
                <td>{r.trigger === "daily" ? "Daily" : "Manual"}{r.mode === "inplace" ? " · in place" : ""}</td>
                <td>{r.track_count || "—"}</td>
                <td className={r.status === "ok" ? "good" : "bad"}>{r.status === "ok" ? "✓" : r.status.replace(/^error: /, "")}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function Icon() {
  return (
    <svg viewBox="0 0 24 24" width="1em" height="1em" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M16 3h5v5M4 20 21 3M21 16v5h-5M15 15l6 6M4 4l5 5" />
    </svg>
  );
}
