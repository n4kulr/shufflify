"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import ShuffleDeck from "./ShuffleDeck";
import Sketch from "./Sketch";
import { everyText } from "@/lib/interval";
import { Note, Paperclip, ShuffleArrows, Wordmark } from "./ui";

interface PlaylistView {
  id: string;
  name: string;
  image: string | null;
  total: number;
  owner: string;
  readable: boolean;
  /** Liked Songs: shuffled like a playlist, but has no cover or link of its own. */
  liked?: boolean;
  /** Logged in before Truffle asked for this permission (Liked Songs); one re-login fixes it. */
  needsReconnect?: boolean;
  owned: boolean;
  /** Set when this is a shuffled copy ("🔀 <name>"): the name of the playlist it came from. */
  copyOf: string | null;
  schedule?: {
    enabled: boolean;
    copyId: string | null;
    intervalHours: number;
    /** When the next automatic reshuffle runs (ms), if enabled. */
    nextRun: number | null;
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
  user: { id: string; name: string; reconnectBy: number; missingScopes: boolean };
  playlists: PlaylistView[];
  runs: RunView[];
}

type View = "grid" | "list";

/** Automatic reshuffle intervals, in hours. */
const PRESETS = [1, 3, 6, 12, 24, 72, 168, 336, 720];
const UNITS = [
  ["hours", 1],
  ["days", 24],
  ["weeks", 168],
] as const;
/** Short label for the card's corner badge. */
function everyBadge(h: number) {
  const named: Record<number, string> = { 1: "hourly", 24: "daily", 168: "weekly", 720: "monthly" };
  if (named[h]) return named[h];
  return h % 168 === 0 ? `every ${h / 168}w` : h % 24 === 0 ? `every ${h / 24}d` : `every ${h}h`;
}

const openUrl = (id: string) => `https://open.spotify.com/playlist/${id}`;
// NEXT_PUBLIC_COFFEE_URL can point a fork at its own page.
const COFFEE_URL = process.env.NEXT_PUBLIC_COFFEE_URL || "https://buymeacoffee.com/n4kulr";
const VIEW_KEY = "shufflify:view";
/** How many "shuffled already" cards the last load had, so the loading skeleton has the same shelves. */
const SHELF_KEY = "truffle:shuffled-count";

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const DECK_FILL = ["#ff6fb5", "#f4e842", "#c9a7ff", "#4d8bff", "#1ed760"];
/** Long enough to feel the shuffle happen, even when Spotify answers instantly. */
const MIN_SHUFFLE_MS = 1900;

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

  const [lastShelf, setLastShelf] = useState(0);
  useEffect(() => {
    try {
      setLastShelf(Number(localStorage.getItem(SHELF_KEY)) || 0);
    } catch {}
  }, []);
  useEffect(() => {
    if (!data) return;
    try {
      localStorage.setItem(SHELF_KEY, String(data.playlists.filter((p) => p.copyOf).length));
    } catch {}
  }, [data]);

  const visible = useMemo(() => {
    if (!data) return [];
    const q = query.trim().toLowerCase();
    return data.playlists
      .filter((p) => showAll || p.readable || p.needsReconnect)
      .filter((p) => !q || p.name.toLowerCase().includes(q))
      .sort((a, b) => b.total - a.total); // biggest first: they gain the most from a true shuffle
  }, [data, query, showAll]);

  const shuffledAlready = visible.filter((p) => p.copyOf);
  const originals = visible.filter((p) => !p.copyOf);
  const hiddenCount = data ? data.playlists.filter((p) => !p.readable).length : 0;
  const selected = data?.playlists.find((p) => p.id === selectedId) ?? null;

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
        {data && <span className="count">{visible.length} playlists</span>}
      </div>

      {data && data.user.reconnectBy - Date.now() < 14 * 864e5 && (
        <p className="error">
          <Sketch />
          Spotify makes us reconnect every 6 months. Daily shuffles stop{" "}
          {new Date(data.user.reconnectBy).toLocaleDateString(undefined, { dateStyle: "medium" })}.{" "}
          <a href="/api/auth/login">reconnect →</a>
        </p>
      )}

      {data?.user.missingScopes && (
        <p className="notice">
          <Sketch />
          <span>Reconnect Spotify once to unlock Liked Songs and 🔀 covers.</span>
          <a className="btn" href="/api/auth/login">
            reconnect
          </a>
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

      {!data && !error && <Placeholders view={view} shuffled={lastShelf} />}

      {data && (
        <>
          {visible.length === 0 && <p className="empty">nothing here ¯\_(ツ)_/¯</p>}

          {shuffledAlready.length > 0 && (
            <section className="shelf">
              <h2>
                <span className="check">✓</span> shuffled already
              </h2>
              <PlaylistList items={shuffledAlready} view={view} onPick={setSelectedId} />
            </section>
          )}

          {originals.length > 0 && (
            <section className="shelf">
              {shuffledAlready.length > 0 && <h2>originals</h2>}
              <PlaylistList items={originals} view={view} onPick={setSelectedId} />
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
          <button type="submit" className="link">log out</button>
        </form>
        <button className="link danger" onClick={deleteAccount}>
          delete my data
        </button>
        <span className="spacer" />
        <span>
          made with &lt;3 by <a href="https://nakulr.vercel.app/" target="_blank" rel="noreferrer">nakul</a>
        </span>
      </footer>

      {selected && <Panel key={selected.id} p={selected} onClose={() => setSelectedId(null)} onChanged={load} />}
    </div>
  );
}

/**
 * Placeholder cards in the shape of the real ones while the library loads. If the last visit had a
 * "shuffled already" shelf, the skeleton has it too, so nothing jumps when the real cards arrive.
 */
function Placeholders({ view, shuffled }: { view: View; shuffled: number }) {
  const cards = (n: number, from = 0) => (
    <ul className={`playlists ${view} skeleton`} aria-hidden>
      {Array.from({ length: n }, (_, i) => (
        <li key={i} style={{ "--i": from + i } as CSSProperties}>
          <span className="tile">
            <span className="cover" />
            <span className="tile-text">
              <span className="bone" />
              <span className="bone short" />
            </span>
          </span>
        </li>
      ))}
    </ul>
  );
  const rest = view === "grid" ? 8 : 6;
  if (shuffled <= 0) return <div aria-busy="true" aria-label="Loading playlists">{cards(rest)}</div>;
  const n = Math.min(shuffled, 8);
  return (
    <div aria-busy="true" aria-label="Loading playlists">
      <section className="shelf">
        <h2>
          <span className="check">✓</span> shuffled already
        </h2>
        {cards(n)}
      </section>
      <section className="shelf">
        <h2>originals</h2>
        {cards(rest, n)}
      </section>
    </div>
  );
}

// Song covers for the shuffle animation, fetched once per playlist and kept for the session.
// Warmed when a card is pressed or hovered, so they're decoded before the panel even opens.
const coverCache = new Map<string, Promise<string[]>>();
function warmCovers(p: PlaylistView): Promise<string[]> {
  if (!p.readable) return Promise.resolve([]);
  let hit = coverCache.get(p.id);
  if (!hit) {
    hit = fetch(`/api/playlists/${p.id}/covers`)
      .then((r) => (r.ok ? r.json() : { covers: [] }))
      .then((j: { covers?: string[] }) => {
        const urls = (j.covers ?? []).slice(0, 6);
        urls.forEach((u) => {
          const img = new Image();
          img.src = u;
          img.decode?.().catch(() => {});
        });
        return urls;
      })
      .catch(() => {
        coverCache.delete(p.id); // let a later open retry
        return [];
      });
    coverCache.set(p.id, hit);
  }
  return hit;
}

function PlaylistList({ items, view, onPick }: { items: PlaylistView[]; view: View; onPick: (id: string) => void }) {
  return (
    <ul className={`playlists ${view}`} key={view}>
      {items.map((p, i) => {
        return (
          <li key={p.id} style={{ "--i": Math.min(i, 24) } as CSSProperties}>
            <button
              className={`tile${p.readable ? "" : " locked"}`}
              onPointerEnter={() => warmCovers(p)}
              onPointerDown={() => warmCovers(p)}
              onFocus={() => warmCovers(p)}
              onClick={() => onPick(p.id)}
            >
              <Sketch delay={0.15 + Math.min(i, 24) * 0.035} />
              <Cover p={p} />
              <span className="tile-text">
                <span className="tile-name">{p.name}</span>
                <span className="tile-meta">
                  {p.total} tracks{!p.owned && ` · ${p.owner}`}
                </span>
              </span>
              {p.schedule?.enabled && <span className="stamp-badge">{everyBadge(p.schedule.intervalHours)}</span>}
              {p.needsReconnect ? (
                <span className="stamp-badge">reconnect</span>
              ) : (
                !p.readable && <span className="stamp-badge red">locked</span>
              )}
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
  if (p.liked)
    return (
      <span className="cover liked">
        <svg viewBox="0 0 24 24" aria-hidden>
          <path d="M12 21s-7.5-4.6-9.6-9.3C.9 8.4 3 4.5 6.6 4.5c2.2 0 3.7 1.2 5.4 3.2 1.7-2 3.2-3.2 5.4-3.2 3.6 0 5.7 3.9 4.2 7.2C19.5 16.4 12 21 12 21z" />
        </svg>
      </span>
    );
  return p.image ? (
    <img src={p.image} alt="" className="cover" loading="lazy" />
  ) : (
    <span className="cover blank">
      <Note />
    </span>
  );
}

function Panel({ p, onClose, onChanged }: { p: PlaylistView; onClose: () => void; onChanged: () => void }) {
  const [busy, setBusy] = useState<"shuffle" | "schedule" | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string; link?: string; note?: string } | null>(null);
  const [closing, setClosing] = useState(false);
  const [covers, setCovers] = useState<string[]>([]);
  const [deck, setDeck] = useState<"run" | "done" | null>(null);
  const sheetRef = useRef<HTMLDivElement>(null);
  const daily = !!p.schedule?.enabled;
  const every = p.schedule?.intervalHours ?? 24;
  const [picking, setPicking] = useState(false);
  // Shuffle the playlist itself with moves, keeping every song's "date added". Off each time the panel opens.
  const canInPlace = !p.liked && p.readable;
  const [inPlace, setInPlace] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [progress, setProgress] = useState<{ step: number; moves: number } | null>(null);

  // Usually already warm from pressing the card; otherwise this starts the fetch.
  useEffect(() => {
    let live = true;
    warmCovers(p).then((urls) => live && setCovers(urls));
    return () => {
      live = false;
    };
  }, [p]);

  const deckCovers =
    covers.length >= 4 ? covers : [...covers, ...(p.image ? [p.image] : []), ...DECK_FILL].slice(0, 5);

  const close = useCallback(() => {
    setClosing(true);
    setTimeout(onClose, 160);
  }, [onClose]);

  useEffect(() => {
    const prevFocus = document.activeElement as HTMLElement | null;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    sheetRef.current?.focus();
    // Escape closes the interval picker first (it handles its own), then the panel.
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && !document.querySelector(".picker") && close();
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = prevOverflow;
      prevFocus?.focus();
    };
  }, [close]);

  // Leaving mid-way would stop an in-place shuffle part-way through.
  useEffect(() => {
    if (!progress) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [progress]);

  const post = async (body: Record<string, unknown>) => {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    const res = await fetch("/api/shuffle", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...body, tz }),
    }).catch(() => null);
    // Logged out (or the account is gone): back to the front page to log in, like loading the library does.
    if (res?.status === 401) {
      const json = await res.json().catch(() => ({}));
      window.location.href = `/?error=${encodeURIComponent(json.error ?? "Please log in again.")}`;
    }
    return res;
  };

  async function shuffleNow() {
    setConfirming(false);
    setBusy("shuffle");
    setMsg(null);
    setDeck("run");
    const started = Date.now();
    const out = inPlace ? await runInPlace() : await runCopy();
    const wait = MIN_SHUFFLE_MS - (Date.now() - started);
    if (wait > 0) await sleep(wait);
    if (out.ok) {
      setDeck("done"); // square the deck up before revealing the result
      await sleep(650);
    }
    setDeck(null);
    setProgress(null);
    setBusy(null);
    setMsg(out);
    if (out.ok) onChanged();
  }

  async function runCopy() {
    const res = await post({ playlistId: p.id, playlistName: p.name });
    const json = res ? await res.json().catch(() => ({})) : {};
    if (!res?.ok) return { ok: false, text: json.error ?? "Shuffle failed." };
    return {
      ok: true,
      text: `${json.trackCount} tracks${json.skipped ? ` · ${json.skipped} unavailable skipped` : ""}`,
      link: openUrl(json.targetPlaylistId),
      note: json.cover === "noscope" ? "noscope" : undefined,
    };
  }

  /** Spotify moves one song per request, so the server works in batches and this keeps asking until it's done. */
  async function runInPlace() {
    let body: Record<string, unknown> = { playlistId: p.id, playlistName: p.name, mode: "inplace" };
    setProgress({ step: 0, moves: Math.max(p.total - 1, 1) });
    for (;;) {
      const res = await post(body);
      const json = res ? await res.json().catch(() => ({})) : {};
      if (!res?.ok) {
        const partly = body.step ? " The playlist is partly shuffled; shuffle it again to mix it fully." : "";
        return { ok: false, text: json.error ?? `Shuffle failed.${partly}` };
      }
      setProgress({ step: json.step, moves: json.moves });
      if (json.done) return { ok: true, text: `${json.total} tracks · dates kept`, link: openUrl(json.playlistId) };
      body = { ...body, seed: json.seed, step: json.step, snapshot: json.snapshot, total: json.total };
    }
  }

  async function setDaily(enabled: boolean, intervalHours?: number) {
    setBusy("schedule");
    setMsg(null);
    const res = await fetch("/api/schedules", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ playlistId: p.id, playlistName: p.name, enabled, intervalHours }),
    }).catch(() => null);
    setBusy(null);
    if (!res?.ok) {
      const json = res ? await res.json().catch(() => ({})) : {};
      if (res?.status === 401) window.location.href = `/?error=${encodeURIComponent(json.error ?? "Please log in again.")}`;
      else setMsg({ ok: false, text: json.error ?? "Couldn’t save auto reshuffle. Try again." });
      return;
    }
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

        <div className="pin">
          <div className="polaroid big">
            <Sketch delay={0.1} />
            <Cover p={p} />
            <span className="tile-name">{p.name}</span>
            <span className="tile-meta">
              {p.total} tracks · {p.owned ? "yours" : `by ${p.owner}`}
              {daily && ` · ${everyBadge(every)}`}
            </span>
          </div>
          <Paperclip className="clip" />
        </div>

        <div className="controls-wrap">
          <div className="controls">
            <Sketch delay={0.2} />
            {p.needsReconnect ? (
              <p className="locked-note">
                <b>One more permission.</b> Truffle needs to see your liked songs. <a href="/api/auth/login">Reconnect Spotify →</a>
              </p>
            ) : !p.readable ? (
              <p className="locked-note">
                <b>Locked.</b> Spotify doesn’t let apps read this one.
              </p>
            ) : (
              <>
                {canInPlace && (
                  <label className="row toggle">
                    <span className="row-text">
                      keep dates added
                      <small>{inPlace ? "can’t be undone" : "shuffle this playlist itself, no copy"}</small>
                    </span>
                    <input type="checkbox" checked={inPlace} disabled={busy !== null} onChange={(e) => setInPlace(e.target.checked)} />
                    <span className="switch" aria-hidden />
                  </label>
                )}

                {inPlace ? (
                  <InPlaceNote />
                ) : !p.copyOf && (
                  <div className="flow" aria-label={`Your playlist stays untouched. The shuffle goes into ${p.schedule?.copyId ? "your copy" : "a new playlist"}, 🔀 ${p.name}.`}>
                    <span className="flow-item">
                      <Cover p={p} />
                      <span className="flow-text">
                        <b>{p.name}</b>
                        <small>untouched</small>
                      </span>
                    </span>
                    <span className="flow-arrow" aria-hidden>
                      →
                    </span>
                    <span className="flow-item">
                      <span className="flow-copy">
                        <Cover p={p} />
                        <ShuffleArrows className="flow-copy-icon" />
                      </span>
                      <span className="flow-text">
                        <b>{p.name}</b>
                        <small className="new">{p.schedule?.copyId ? "your copy" : "new playlist"}</small>
                      </span>
                    </span>
                  </div>
                )}

                <div className="actions">
                  <button className="btn green lg block" disabled={busy !== null} onClick={() => (inPlace ? setConfirming(true) : shuffleNow())}>
                    <Sketch delay={0.35} />
                    <ShuffleArrows className="btn-icon" />
                    {busy === "shuffle" ? "shuffling…" : p.copyOf ? "shuffle it again" : "shuffle it"}
                  </button>

                  {copyLink && (
                    <div className="open">
                      <a className="btn block" href={copyLink} target="_blank" rel="noreferrer">
                        open in Spotify ↗
                      </a>
                    </div>
                  )}
                </div>

                {msg && (
                  <div className="after">
                    <p className={`status ${msg.ok ? "good" : "bad"}`} role="status">
                      {msg.ok ? "✓ " : ""}
                      {msg.text}
                    </p>
                    {msg.ok && (
                      <a className="btn coffee-btn" href={COFFEE_URL} target="_blank" rel="noreferrer">
                        ☕ buy me a coffee
                      </a>
                    )}
                    {msg.note === "noscope" && (
                      <small className="after-note">
                        no cover yet: <a href="/api/auth/login">reconnect Spotify</a> once to allow it
                      </small>
                    )}
                  </div>
                )}

                <hr className="perf" />

                {(() => {
                  const text = (
                    <span className="row-text">
                      auto reshuffle
                      <small>
                        {daily ? "enabled!" : "repeat on an interval"}
                        {daily && p.schedule?.lastRunDate && p.schedule.lastStatus !== "ok" && <span className="bad"> · last one failed</span>}
                      </small>
                    </span>
                  );
                  // Off: a switch. On: the switch's spot becomes "every 6 hours ▾"; turning off happens in its pop-up.
                  return daily ? (
                    <div className="row">
                      {text}
                      <button type="button" className="every-btn" disabled={busy !== null} onClick={() => setPicking(true)}>
                        <span className="every-pre">every</span>
                        {everyText(every)}
                        <svg viewBox="0 0 12 12" className="every-caret" aria-hidden>
                          <path d="M2.5 4.5 6 8l3.5-3.5" />
                        </svg>
                      </button>
                    </div>
                  ) : (
                    <label className="row toggle">
                      {text}
                      <input type="checkbox" checked={false} disabled={busy !== null} onChange={() => setDaily(true, every)} />
                      <span className="switch" aria-hidden />
                    </label>
                  );
                })()}
              </>
            )}
          </div>
        </div>
      </div>

      {confirming && <ConfirmInPlace name={p.name} onYes={shuffleNow} onNo={() => setConfirming(false)} />}

      {picking && (
        <IntervalPicker
          value={every}
          onPick={(h) => {
            setPicking(false);
            if (h !== every) setDaily(true, h);
          }}
          onOff={() => {
            setPicking(false);
            setDaily(false);
          }}
          onClose={() => setPicking(false)}
        />
      )}

      {deck && (
        <div className="deck-overlay" role="status" aria-live="polite">
          <ShuffleDeck covers={deckCovers} done={deck === "done"} />
          <p>
            {deck === "done"
              ? "shuffled ✓"
              : progress && progress.moves > 50
                ? `shuffling… ${Math.round((100 * progress.step) / progress.moves)}%`
                : "shuffling…"}
          </p>
        </div>
      )}
    </div>
  );
}

/** What an in-place shuffle means, in plain words, with the how-it-works behind an ⓘ. */
function InPlaceNote() {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    document.addEventListener("pointerdown", away);
    return () => document.removeEventListener("pointerdown", away);
  }, [open]);

  return (
    <div className="inplace-note" ref={ref}>
      <p>
        Shuffles this playlist itself instead of making a copy. Every song keeps its date added. Big playlists can take a few
        minutes, so keep this tab open.{" "}
        <button type="button" className="info-btn" aria-expanded={open} aria-label="How it works" onClick={() => setOpen((v) => !v)}>
          <svg viewBox="0 0 16 16" aria-hidden>
            <circle cx="8" cy="4.6" r="1.25" />
            <path d="M8 7.4v4.6" />
          </svg>
        </button>
      </p>
      {open && (
        <div className="info-card" role="note">
          <b>How it works</b>
          <p>
            Spotify only lets apps move one song at a time. So instead of making a new playlist, Truffle moves each song to a random
            new spot in this one. Nothing is deleted or re-added, which is why every song keeps its date added. It’s also why bigger
            playlists take a while. Once it’s done, the old order can’t be brought back.
          </p>
        </div>
      )}
    </div>
  );
}

/** Are-you-sure for an in-place shuffle, in the same paper pop-up as the interval picker. */
function ConfirmInPlace({ name, onYes, onNo }: { name: string; onYes: () => void; onNo: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    ref.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.stopPropagation();
      onNo();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [onNo]);

  return (
    <div className="picker-scrim" onMouseDown={(e) => e.target === e.currentTarget && onNo()}>
      <div className="picker confirm" role="alertdialog" aria-modal="true" aria-label="Shuffle in place?" tabIndex={-1} ref={ref}>
        <Sketch />
        <h2>shuffle it in place?</h2>
        <p>
          <b>{name}</b> itself gets reordered. Every song keeps its date added, but the order it’s in now is gone for good.
        </p>
        <p>Its cover gets a small shuffle icon in the corner, and a short note goes after its description.</p>
        <div className="confirm-actions">
          <button type="button" className="btn" onClick={onNo}>
            <Sketch delay={0.15} />
            cancel
          </button>
          <button type="button" className="btn green" onClick={onYes}>
            <Sketch delay={0.25} />
            <ShuffleArrows className="btn-icon" />
            shuffle it
          </button>
        </div>
      </div>
    </div>
  );
}

/** Pop-up for how often the auto reshuffle repeats: common picks, or any number of hours/days/weeks. */
function IntervalPicker({
  value,
  onPick,
  onOff,
  onClose,
}: {
  value: number;
  onPick: (hours: number) => void;
  onOff: () => void;
  onClose: () => void;
}) {
  const start = [...UNITS].reverse().find(([, h]) => value % h === 0) ?? UNITS[0];
  const [unit, setUnit] = useState<number>(start[1]);
  const [n, setN] = useState(String(value / start[1]));
  const hours = Math.round(Number(n) * unit);
  const ok = Number.isInteger(Number(n)) && hours >= 1 && hours <= 1440;
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    ref.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.stopPropagation();
      onClose();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [onClose]);

  return (
    <div className="picker-scrim" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="picker" role="dialog" aria-modal="true" aria-label="Reshuffle every" tabIndex={-1} ref={ref}>
        <h2>reshuffle every…</h2>
        <div className="picker-grid">
          {PRESETS.map((h) => (
            <button key={h} type="button" aria-pressed={h === value} onClick={() => onPick(h)}>
              {everyText(h)}
            </button>
          ))}
        </div>
        <form
          className="picker-custom"
          onSubmit={(e) => {
            e.preventDefault();
            if (ok) onPick(hours);
          }}
        >
          <span>or every</span>
          <input type="number" inputMode="numeric" min={1} value={n} onChange={(e) => setN(e.target.value)} aria-label="How many" />
          <select value={unit} onChange={(e) => setUnit(Number(e.target.value))} aria-label="Unit">
            {UNITS.map(([label, h]) => (
              <option key={h} value={h}>
                {label}
              </option>
            ))}
          </select>
          <button type="submit" className="btn green" disabled={!ok}>
            <Sketch />
            set
          </button>
        </form>
        {!ok && <small className="picker-note">pick 1 hour to 60 days</small>}
        <button type="button" className="link danger picker-off" onClick={onOff}>
          turn auto reshuffle off
        </button>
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
        recent shuffles <span className="count">{runs.length}</span>
      </summary>
      <div className="album">
        <Sketch />
        <p className="album-head">tap a stamp to copy its seed</p>
        <ul className="stamps">
          {runs.map((r) => {
            const ok = r.status === "ok";
            const img = cover.get(r.playlist_id);
            return (
              <li key={r.id}>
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
                  <Postmark date={r.ran_at} label={ok ? (r.trigger === "daily" ? "auto" : "by hand") : "returned"} bad={!ok} />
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
