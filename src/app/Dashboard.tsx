"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent, type ReactNode, type RefObject } from "react";
import Hand, { type HandControls, type Song } from "./Hand";
import Sketch from "./Sketch";
import { everyText } from "@/lib/interval";
import { loadSound, setSound, tone } from "./sound";
import { Disc, Note, Paperclip, ShuffleArrows, Wordmark } from "./ui";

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
    spreadArtists: boolean;
    skipHeard: boolean;
  };
}

interface Data {
  user: { id: string; name: string; reconnectBy: number; missingScopes: boolean; listening: boolean };
  playlists: PlaylistView[];
}

type View = "grid" | "list";
const VIEWS: View[] = ["grid", "list"];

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
/** Long enough to feel the shuffle happen, even when Spotify answers instantly. */
const MIN_SHUFFLE_MS = 2100;
/** Spotify's apps take a few seconds to see a playlist that was just written, so its link waits that long. */
const WARM_MS = 6000;
const calm = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** A playlist's own colour, for its record's label. Always the same one. */
const SPINES = ["#ff6fb5", "#4d8bff", "#f4e842", "#f3efe2", "#c9a27a", "#c9a7ff", "#ff7a5c"];
function spine(p: PlaylistView) {
  if (p.liked) return "#1ed760";
  let h = 0;
  for (const c of p.id) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return SPINES[h % SPINES.length];
}

export default function Dashboard() {
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [showAll, setShowAll] = useState(false);
  const [view, setView] = useState<View>("grid");
  const [selected, setSelected] = useState<{ id: string; from: DOMRect } | null>(null);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    try {
      const saved = localStorage.getItem(VIEW_KEY) as View;
      if (VIEWS.includes(saved)) setView(saved);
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
  const open = selected && data?.playlists.find((p) => p.id === selected.id);
  const pick = (id: string, from: DOMRect) => {
    tone(294, 0.2);
    setSelected({ id, from });
  };
  const appRef = useRef<HTMLDivElement>(null);
  useSlide(appRef, view, visible);

  async function deleteAccount() {
    await fetch("/api/account", { method: "DELETE" });
    window.location.href = "/";
  }

  return (
    <div className="app" ref={appRef}>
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
        <SoundToggle />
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
              <PlaylistList items={shuffledAlready} view={view} onPick={pick} />
            </section>
          )}

          {originals.length > 0 && (
            <section className="shelf">
              {shuffledAlready.length > 0 && <h2>originals</h2>}
              <PlaylistList items={originals} view={view} onPick={pick} />
            </section>
          )}

          {hiddenCount > 0 && (
            <button className="link more" onClick={() => setShowAll((v) => !v)}>
              {showAll ? "hide" : "show"} {hiddenCount} followed playlist{hiddenCount === 1 ? "" : "s"} (can’t shuffle those)
            </button>
          )}
        </>
      )}

      <footer>
        {data && <span>hi {data.user.name} ✿</span>}
        <form action="/api/auth/logout" method="post">
          <button type="submit" className="link">log out</button>
        </form>
        <button className="link danger" onClick={() => setDeleting(true)}>
          delete my data
        </button>
        <span className="spacer" />
        <span>
          made with &lt;3 by <a href="https://nakulr.vercel.app/" target="_blank" rel="noreferrer">nakul</a>
        </span>
      </footer>

      {open && <Panel key={open.id} p={open} listening={!!data?.user.listening} from={selected.from} onClose={() => setSelected(null)} onChanged={load} />}

      {deleting && (
        <Confirm title="delete my data?" yes="delete" onYes={deleteAccount} onNo={() => setDeleting(false)}>
          <p>Token, schedules, history. Playlists already in your Spotify stay.</p>
        </Confirm>
      )}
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

// Songs for the hand of cards, fetched once per playlist and kept for the session.
// Warmed when a card is pressed or hovered, so they're decoded before the panel even opens.
const songCache = new Map<string, Promise<Song[]>>();
function warmSongs(p: PlaylistView): Promise<Song[]> {
  if (!p.readable) return Promise.resolve([]);
  let hit = songCache.get(p.id);
  if (!hit) {
    hit = fetch(`/api/playlists/${p.id}/covers`)
      .then((r) => (r.ok ? r.json() : {}))
      .then((j: { songs?: Song[] }) => {
        const songs = j.songs ?? [];
        songs.forEach(({ image }) => {
          const img = new Image();
          img.src = image;
          img.decode?.().catch(() => {});
        });
        return songs;
      })
      .catch(() => {
        songCache.delete(p.id); // let a later open retry
        return [];
      });
    songCache.set(p.id, hit);
  }
  return hit;
}

/** When the layout or the search changes, cards slide from where they were to where they are now. */
function useSlide(root: RefObject<HTMLElement | null>, view: View, items: PlaylistView[]) {
  const was = useRef(new Map<string, { x: number; y: number }>());
  useLayoutEffect(() => {
    const now = new Map<string, { x: number; y: number }>();
    root.current?.querySelectorAll<HTMLElement>("li[data-id]").forEach((li) => {
      const b = li.getBoundingClientRect();
      const at = { x: b.left, y: b.top + window.scrollY };
      now.set(li.dataset.id!, at);
      const old = was.current.get(li.dataset.id!);
      if (!old || calm() || b.top > window.innerHeight * 1.5 || b.bottom < -300) return;
      const x = old.x - at.x;
      const y = old.y - at.y;
      if (Math.abs(x) + Math.abs(y) > 2)
        li.animate([{ transform: `translate(${x}px, ${y}px)` }, { transform: "none" }], { duration: 340, easing: "cubic-bezier(0.2, 0.9, 0.3, 1)" });
    });
    was.current = now;
  }, [root, view, items]);
}

/** The card under the mouse or finger leans towards it, with a soft shine. */
function lean(e: ReactPointerEvent<HTMLElement>) {
  const li = (e.target as Element).closest<HTMLElement>("li");
  if (!li) return;
  const touch = e.pointerType !== "mouse";
  if (touch) li.dataset.touched = "";
  const tilt = touch ? 2 : 1; // a fingertip hides most of the card, so it leans further
  const b = li.getBoundingClientRect();
  const x = (e.clientX - b.left) / b.width;
  const y = (e.clientY - b.top) / b.height;
  li.style.setProperty("--mx", `${x * 100}%`);
  li.style.setProperty("--my", `${y * 100}%`);
  li.style.setProperty("--ry", `${(x - 0.5) * 10 * tilt}deg`);
  li.style.setProperty("--rx", `${(0.5 - y) * 8 * tilt}deg`);
}
const unlean = (e: ReactPointerEvent<HTMLElement>) => {
  delete (e.target as Element).closest<HTMLElement>("li")?.dataset.touched;
};

const noHover = () => window.matchMedia("(hover: none)").matches;

/** Without a mouse to lean them, the grid's cards tip with the scroll and settle when it stops. */
function useScrollTilt(on: boolean) {
  const ref = useRef<HTMLUListElement>(null);
  useEffect(() => {
    if (!on || !noHover() || calm()) return;
    let y = window.scrollY;
    let tilt = 0;
    let rest: ReturnType<typeof setTimeout> | undefined;
    const set = (to: number) => {
      if (to !== tilt) ref.current?.style.setProperty("--scroll-tilt", `${(tilt = to)}deg`);
    };
    const onScroll = () => {
      const by = window.scrollY - y;
      y = window.scrollY;
      set(Math.round(Math.max(-14, Math.min(14, by * 0.5))));
      clearTimeout(rest);
      rest = setTimeout(() => set(0), 90);
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      clearTimeout(rest);
      window.removeEventListener("scroll", onScroll);
    };
  }, [on]);
  return ref;
}

function PlaylistList({ items, view, onPick }: { items: PlaylistView[]; view: View; onPick: (id: string, from: DOMRect) => void }) {
  const gridRef = useScrollTilt(view === "grid");
  const card = (p: PlaylistView, i: number) => (
    <li key={p.id} data-id={p.id}>
      <button
        className={`tile${p.readable ? "" : " locked"}`}
        onPointerEnter={() => warmSongs(p)}
        onPointerDown={() => warmSongs(p)}
        onFocus={() => warmSongs(p)}
        onClick={(e) => onPick(p.id, e.currentTarget.getBoundingClientRect())}
      >
        <Sketch delay={0.1 + Math.min(i, 24) * 0.025} />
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
  return (
    <ul
      className={`playlists ${view}`}
      key={view}
      ref={gridRef}
      {...(view === "grid" && { onPointerDown: lean, onPointerMove: lean, onPointerUp: unlean, onPointerCancel: unlean })}
    >
      {items.map(card)}
    </ul>
  );
}

/** Shuffle noises, for whoever wants them. */
function SoundToggle() {
  const [on, setOn] = useState(false);
  useEffect(() => setOn(loadSound()), []);
  return (
    <button
      className="sound"
      aria-label="Sound"
      aria-pressed={on}
      onClick={() => {
        setSound(!on);
        setOn(!on);
      }}
    >
      <Sketch delay={0.25} />
      <svg viewBox="0 0 20 20" aria-hidden>
        <path d="M3 8v4h3l4 3.5v-11L6 8z" fill="currentColor" />
        <path d={on ? "M13 7.5c1.2 1.5 1.2 3.500 0 5M15.500 5.500c2.300 2.700 2.300 6.300 0 9" : "M13.500 8l4 4M17.500 8l-4 4"} />
      </svg>
    </button>
  );
}

function ViewToggle({ view, onChange }: { view: View; onChange: (v: View) => void }) {
  return (
    <div className="seg" role="radiogroup" aria-label="Layout">
      <Sketch delay={0.2} />
      <button role="radio" aria-checked={view === "grid"} aria-label="Grid" onClick={() => onChange("grid")}>
        <svg viewBox="0 0 16 16" aria-hidden>
          <rect x="1.5" y="1.5" width="5" height="5" rx="1" />
          <rect x="9.5" y="1.5" width="5" height="5" rx="1" />
          <rect x="1.5" y="9.5" width="5" height="5" rx="1" />
          <rect x="9.5" y="9.5" width="5" height="5" rx="1" />
        </svg>
      </button>
      <button role="radio" aria-checked={view === "list"} aria-label="List" onClick={() => onChange("list")}>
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

const NO_SONGS: Song[] = [];

type ShuffleReply = {
  error?: string;
  trackCount: number;
  skipped: number;
  targetPlaylistId: string;
  cover?: string;
  done: boolean;
  step: number;
  total: number;
  snapshot: string;
  seed: string;
  playlistId: string;
};

/** Set when we send them to log in again, so the "leave mid-shuffle?" warning stays out of the way. */
let leaving = false;

/** POST /api/shuffle, hearing how far along it is (0–1) while it works. `lost`: the connection dropped before the answer. */
async function postShuffle(body: Record<string, unknown>, onProgress: (fraction: number) => void) {
  const fail = (error?: string, lost = false) => ({ ok: false as const, error, lost });
  const res = await fetch("/api/shuffle", {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/x-ndjson" },
    body: JSON.stringify({ ...body, tz: Intl.DateTimeFormat().resolvedOptions().timeZone }),
  }).catch(() => null);
  if (!res) return fail(undefined, true);
  if (!res.ok || !res.body) {
    const json = await res.json().catch(() => null);
    // Logged out (or the account is gone): back to the front page to log in, like loading the library does.
    if (res.status === 401) {
      leaving = true;
      window.location.href = `/?error=${encodeURIComponent(json?.error ?? "Please log in again.")}`;
    }
    return fail(json?.error);
  }
  try {
    if (!res.headers.get("content-type")?.includes("ndjson")) {
      const json = (await res.json()) as ShuffleReply | null;
      return json?.targetPlaylistId || json?.playlistId ? { ok: true as const, json } : fail(json?.error);
    }
    const reader = res.body.getReader();
    const text = new TextDecoder();
    let rest = "";
    for (;;) {
      const { done, value } = await reader.read();
      rest += done ? text.decode() : text.decode(value, { stream: true });
      const lines = rest.split("\n");
      rest = lines.pop()!;
      for (const line of lines) {
        const msg = JSON.parse(line) as { progress?: number; result?: ShuffleReply; error?: string };
        if (msg.result) return { ok: true as const, json: msg.result };
        if (msg.error) return fail(msg.error);
        if (msg.progress !== undefined) onProgress(msg.progress);
      }
      if (done) return fail(undefined, true);
    }
  } catch {
    return fail(undefined, true);
  }
}

function Panel({
  p,
  listening,
  from,
  onClose,
  onChanged,
}: {
  p: PlaylistView;
  listening: boolean;
  from: DOMRect;
  onClose: () => void;
  onChanged: () => void;
}) {
  const [busy, setBusy] = useState<"shuffle" | "schedule" | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string; link?: string; note?: string } | null>(null);
  const [closing, setClosing] = useState(false);
  const [songs, setSongs] = useState<Song[] | null>(null);
  /** How much of the running shuffle is really done, 0–1. */
  const progress = useRef(0);
  const [meter, setMeter] = useState<"run" | "done" | null>(null);
  const pct = usePercent(meter, progress);
  const [warm, setWarm] = useState(false);
  const warmTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(warmTimer.current), []);
  const [stamped, setStamped] = useState<number | null>(null);
  const hand = useRef<HandControls>(null);
  const pinRef = useRef<HTMLDivElement>(null);
  const working = busy === "shuffle";
  const sheetRef = useRef<HTMLDivElement>(null);
  const daily = !!p.schedule?.enabled;
  // The switch moves as soon as it's flipped; it goes back if the save fails, and follows the server once the library reloads.
  const [flipped, setFlipped] = useState<boolean | null>(null);
  useEffect(() => setFlipped(null), [daily]);
  const auto = flipped ?? daily;
  const every = p.schedule?.intervalHours ?? 24;
  const [picking, setPicking] = useState(false);
  // Shuffle the playlist itself with moves, keeping every song's "date added". Off each time the panel opens.
  const canInPlace = !p.liked && p.readable;
  const [inPlace, setInPlace] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const spread = useOption(!!p.schedule?.spreadArtists);
  const heardLast = useOption(!!p.schedule?.skipHeard);

  // Usually already warm from pressing the card; otherwise this starts the fetch. Never swaps the cards mid-shuffle.
  useEffect(() => {
    if (working) return;
    let live = true;
    warmSongs(p).then((s) => live && setSongs(s));
    return () => {
      live = false;
    };
  }, [p, working]);

  // The polaroid flies in from the card that was picked.
  useLayoutEffect(() => {
    const pin = pinRef.current;
    if (!pin || calm()) return;
    const b = pin.getBoundingClientRect();
    const phone = window.innerWidth <= 640;
    const scale = phone ? 0.94 : Math.min(1, from.width / b.width);
    const x = phone ? 0 : from.left + from.width / 2 - (b.left + b.width / 2);
    const y = phone ? 0 : from.top + from.height / 2 - (b.top + b.height / 2);
    pin.animate([{ transform: `translate(${x}px, ${y}px) rotate(${phone ? -3 : -6}deg) scale(${scale})` }, { transform: "none" }], {
      duration: phone ? 260 : 420,
      easing: "cubic-bezier(0.2, 1.15, 0.4, 1)",
    });
  }, [from]);

  const close = useCallback(() => {
    setClosing(true);
    setTimeout(onClose, 160);
  }, [onClose]);

  useEffect(() => {
    const prevFocus = document.activeElement as HTMLElement | null;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    sheetRef.current?.focus();
    // Escape closes the interval picker first (it handles its own), then the panel; never a running shuffle.
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && !document.querySelector(".picker, .scrim.working") && close();
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = prevOverflow;
      prevFocus?.focus();
    };
  }, [close]);

  // Leaving mid-way would stop an in-place shuffle part-way through.
  useEffect(() => {
    if (!working || !inPlace) return;
    const warn = (e: BeforeUnloadEvent) => !leaving && e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [working, inPlace]);

  async function shuffleNow() {
    setConfirming(false);
    setBusy("shuffle");
    setMsg(null);
    setStamped(null);
    progress.current = 0;
    setMeter("run");
    hand.current?.start();
    const started = Date.now();
    const out = inPlace ? await runInPlace() : await runCopy();
    const wait = MIN_SHUFFLE_MS - (Date.now() - started);
    if (out.ok && wait > 0) await sleep(wait);
    await hand.current?.finish();
    if (out.ok) {
      setMeter("done");
      await sleep(400); // long enough to see 100%
    }
    setMeter(null);
    setBusy(null);
    setMsg(out);
    if (!out.ok) return;
    if (out.link) {
      setWarm(true);
      clearTimeout(warmTimer.current);
      warmTimer.current = setTimeout(() => setWarm(false), WARM_MS);
    }
    setStamped(Date.now());
    tone(90, 0.25, 0.35);
    onChanged();
  }

  /** Each in-place batch starts by saying 0 again; the meter only ever goes forwards. */
  const heard = (fraction: number) => (progress.current = Math.max(progress.current, fraction));

  async function runCopy() {
    const out = await postShuffle({ playlistId: p.id, playlistName: p.name }, heard);
    if (!out.ok) return { ok: false, text: out.error ?? (out.lost ? "Lost the connection. The shuffle may still finish." : "Shuffle failed.") };
    const { trackCount, skipped, targetPlaylistId, cover } = out.json;
    return {
      ok: true,
      text: `${trackCount} tracks${skipped ? ` · ${skipped} unavailable skipped` : ""}`,
      link: openUrl(targetPlaylistId),
      note: cover === "noscope" ? "noscope" : undefined,
    };
  }

  /** Spotify moves one song per request, so the server works in batches and this keeps asking until it's done. */
  async function runInPlace() {
    let body: Record<string, unknown> = { playlistId: p.id, playlistName: p.name, mode: "inplace" };
    for (;;) {
      const out = await postShuffle(body, heard);
      if (!out.ok) {
        const partly = body.step || progress.current > 0 ? " The playlist is partly shuffled; shuffle it again to mix it fully." : "";
        return { ok: false, text: out.error ?? `Shuffle failed.${partly}` };
      }
      const { done, step, total, snapshot, seed, playlistId } = out.json;
      if (done) return { ok: true, text: `${total} tracks · dates kept`, link: openUrl(playlistId) };
      body = { ...body, seed, step, snapshot, total };
    }
  }

  async function setDaily(enabled: boolean, intervalHours?: number) {
    setBusy("schedule");
    setMsg(null);
    setFlipped(enabled);
    const res = await fetch("/api/schedules", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ playlistId: p.id, playlistName: p.name, enabled, intervalHours }),
    }).catch(() => null);
    setBusy(null);
    if (!res?.ok) {
      setFlipped(null);
      const json = res ? await res.json().catch(() => ({})) : {};
      if (res?.status === 401) window.location.href = `/?error=${encodeURIComponent(json.error ?? "Please log in again.")}`;
      else setMsg({ ok: false, text: json.error ?? "Couldn’t save auto reshuffle. Try again." });
      return;
    }
    onChanged();
  }

  /** Save a switch. Turning on "recently heard last" without the listening permissions goes to Spotify to ask for them. */
  async function setOption(option: ReturnType<typeof useOption>, field: "spreadArtists" | "skipHeard", on: boolean) {
    setBusy("schedule");
    setMsg(null);
    option.flip(on);
    const res = await fetch("/api/schedules", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ playlistId: p.id, playlistName: p.name, [field]: on }),
    }).catch(() => null);
    setBusy(null);
    if (res?.ok && field === "skipHeard" && on && !listening) {
      window.location.href = "/api/auth/login?listening=1";
      return;
    }
    if (!res?.ok) {
      option.flip(null);
      const json = res ? await res.json().catch(() => ({})) : {};
      if (res?.status === 401) window.location.href = `/?error=${encodeURIComponent(json.error ?? "Please log in again.")}`;
      else setMsg({ ok: false, text: json.error ?? "Couldn’t save that. Try again." });
      return;
    }
    onChanged();
  }

  // A copy opens itself; an original opens its copy, once there is one.
  const copyLink = msg?.link ?? (p.copyOf ? openUrl(p.id) : p.schedule?.copyId ? openUrl(p.schedule.copyId) : null);
  const done = msg?.ok ? msg : null;

  return (
    <div className={`scrim${closing ? " closing" : ""}${working ? " working" : ""}${!p.readable || songs?.length === 0 ? " bare" : ""}`}>
      <div className="table">
      <div className="sheet" role="dialog" aria-modal="true" aria-label={p.name} tabIndex={-1} ref={sheetRef} inert={working}>
        <button className="back" onClick={close}>
          <Sketch />
          ← back
        </button>

        <div className="pin" ref={pinRef}>
          <div className="peek" aria-hidden>
            <Disc label={spine(p)} />
          </div>
          <div className="polaroid big">
            <Sketch delay={0.1} />
            <Cover p={p} />
            <span className="tile-name">{p.name}</span>
            <span className="tile-meta" aria-live="polite">
              {done ? `✓ ${done.text}` : `${p.total} tracks · ${auto ? everyBadge(every) : p.owned ? "yours" : `by ${p.owner}`}`}
            </span>
          </div>
          <Paperclip className="clip" />
          {stamped && <Postmark date={stamped} high={p.name.length > 14} />}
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
                    {working ? (
                      <>
                        shuffling… <span className="pct">{pct}%</span>
                      </>
                    ) : p.copyOf ? (
                      "shuffle it again"
                    ) : (
                      "shuffle it"
                    )}
                  </button>

                  {copyLink && (
                    <div className="open">
                      <a
                        className={`btn block${warm ? " warming" : ""}`}
                        href={warm ? undefined : copyLink}
                        aria-disabled={warm}
                        target="_blank"
                        rel="noreferrer"
                        style={{ "--warm": `${WARM_MS}ms` } as CSSProperties}
                      >
                        {warm && <i className="warm-fill" aria-hidden />}
                        <span>{done ? "Spotify ↗" : "open in Spotify ↗"}</span>
                      </a>
                      {done && (
                        <a className="btn coffee-btn" href={COFFEE_URL} target="_blank" rel="noreferrer">
                          ☕ buy me a coffee
                        </a>
                      )}
                    </div>
                  )}
                </div>

                {msg && (!msg.ok || msg.note) && (
                  <div className="after">
                    {!msg.ok && (
                      <p className="status bad" role="status">
                        {msg.text}
                      </p>
                    )}
                    {msg.note === "noscope" && (
                      <small className="after-note">
                        no cover yet: <a href="/api/auth/login">reconnect Spotify</a> once to allow it
                      </small>
                    )}
                  </div>
                )}

                <hr className="perf" />

                {!inPlace && (
                  <>
                    <InfoRow id={`spread-${p.id}`} label="spread out artists" info="Songs by the same artist won’t play back to back.">
                      <Switch
                        id={`spread-${p.id}`}
                        checked={spread.on}
                        disabled={busy !== null}
                        onChange={(on) => setOption(spread, "spreadArtists", on)}
                      />
                    </InfoRow>
                    <InfoRow
                      id={`heard-${p.id}`}
                      label="recently heard last"
                      info="Songs you just played go to the end of the next shuffle, and auto reshuffle waits until you stop listening. Spotify asks you to allow this once."
                      note={
                        heardLast.on &&
                        !listening && (
                          <small>
                            <a href="/api/auth/login?listening=1">allow in Spotify →</a>
                          </small>
                        )
                      }
                    >
                      <Switch
                        id={`heard-${p.id}`}
                        checked={heardLast.on}
                        disabled={busy !== null}
                        onChange={(on) => setOption(heardLast, "skipHeard", on)}
                      />
                    </InfoRow>
                  </>
                )}

                <InfoRow
                  id={`auto-${p.id}`}
                  label="auto reshuffle"
                  info="Reshuffles the copy on its own, with a new order every time."
                  note={auto && p.schedule?.lastRunDate && p.schedule.lastStatus !== "ok" && <small className="bad">last one failed</small>}
                >
                  {auto && (
                    <button type="button" className="every-btn" disabled={busy !== null} onClick={() => setPicking(true)}>
                      <span className="every-pre">every</span>
                      {everyText(every)}
                      <svg viewBox="0 0 12 12" className="every-caret" aria-hidden>
                        <path d="M2.5 4.5 6 8l3.5-3.5" />
                      </svg>
                    </button>
                  )}
                  <Switch
                    id={`auto-${p.id}`}
                    checked={auto}
                    disabled={busy !== null}
                    onChange={(on) => setDaily(on, on ? every : undefined)}
                  />
                </InfoRow>
              </>
            )}
          </div>
        </div>
      </div>

      <Hand songs={songs ?? NO_SONGS} ref={hand} />
      </div>

      {confirming && (
        <Confirm title="shuffle it in place?" yes="shuffle it" shuffle onYes={shuffleNow} onNo={() => setConfirming(false)}>
          <p>
            <b>{p.name}</b> itself gets reordered. Every song keeps its date added, but the order it’s in now is gone for good.
          </p>
          <p>Its cover gets a small shuffle icon in the corner, and a short note goes after its description.</p>
        </Confirm>
      )}

      {picking && (
        <IntervalPicker
          value={every}
          onPick={(h) => {
            setPicking(false);
            if (h !== every) setDaily(true, h);
          }}
          onClose={() => setPicking(false)}
        />
      )}

    </div>
  );
}

/** A saved switch that moves as soon as it's flipped, goes back if saving fails, and follows the server once the library reloads. */
function useOption(saved: boolean) {
  const [flipped, flip] = useState<boolean | null>(null);
  useEffect(() => flip(null), [saved]);
  return { on: flipped ?? saved, flip };
}

/** How much of the shuffle is done, in whole percent. Never runs ahead of the real progress, and eases between updates. */
function usePercent(phase: "run" | "done" | null, progress: RefObject<number>) {
  const [shown, setShown] = useState(0);
  useEffect(() => {
    if (phase !== "run") return;
    setShown(0);
    const started = Date.now();
    let at = 0;
    const t = setInterval(() => {
      const real = Math.min(progress.current, (Date.now() - started) / MIN_SHUFFLE_MS);
      at += Math.max(0, real - at) * 0.2;
      setShown(Math.min(99, Math.round(at * 100)));
    }, 60);
    return () => clearInterval(t);
  }, [phase, progress]);
  return phase === "done" ? 100 : shown;
}

/** What an in-place shuffle means, in plain words, with the how-it-works behind an ⓘ. */
function InPlaceNote() {
  const [open, setOpen, ref] = useOpenUntilAway();

  return (
    <div className="inplace-note" ref={ref}>
      <p>
        Shuffles this playlist itself instead of making a copy. Every song keeps its date added. Big playlists can take a few
        minutes, so keep this tab open.{" "}
        <InfoButton open={open} label="How it works" onClick={() => setOpen((v) => !v)} />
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

/** Open/closed state that closes itself on a tap anywhere outside `ref`. */
function useOpenUntilAway() {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    document.addEventListener("pointerdown", away);
    return () => document.removeEventListener("pointerdown", away);
  }, [open]);
  return [open, setOpen, ref] as const;
}

function InfoButton({ open, label, onClick }: { open: boolean; label: string; onClick: () => void }) {
  return (
    <button type="button" className="info-btn" aria-expanded={open} aria-label={label} onClick={onClick}>
      <svg viewBox="0 0 16 16" aria-hidden>
        <circle cx="8" cy="4.6" r="1.25" />
        <path d="M8 7.4v4.6" />
      </svg>
    </button>
  );
}

function Switch({ id, checked, disabled, onChange }: { id: string; checked: boolean; disabled: boolean; onChange: (on: boolean) => void }) {
  return (
    <label className="toggle switch-hit">
      <input id={id} type="checkbox" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
      <span className="switch" aria-hidden />
    </label>
  );
}

/** A switch row whose ⓘ opens a one-line explanation under it. The ⓘ sits outside the label, so tapping it never flips the switch. */
function InfoRow({ id, label, info, note, children }: { id: string; label: string; info: string; note?: ReactNode; children: ReactNode }) {
  const [open, setOpen, ref] = useOpenUntilAway();
  return (
    <div ref={ref}>
      <div className="row">
        <span className="row-text">
          <label className="toggle" htmlFor={id}>
            {label}
          </label>
          <InfoButton open={open} label={`What ${label} does`} onClick={() => setOpen((v) => !v)} />
          {note}
        </span>
        {children}
      </div>
      {open && (
        <div className="info-card" role="note">
          <p>{info}</p>
        </div>
      )}
    </div>
  );
}

/** Are-you-sure, in the same paper pop-up as the interval picker. */
function Confirm({ title, yes, shuffle, onYes, onNo, children }: { title: string; yes: string; shuffle?: boolean; onYes: () => void; onNo: () => void; children: ReactNode }) {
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
      <div className="picker confirm" role="alertdialog" aria-modal="true" aria-label={title} tabIndex={-1} ref={ref}>
        <Sketch />
        <h2>{title}</h2>
        {children}
        <div className="confirm-actions">
          <button type="button" className="btn" onClick={onNo}>
            <Sketch delay={0.15} />
            cancel
          </button>
          <button type="button" className={`btn${shuffle ? " green" : ""}`} onClick={onYes}>
            <Sketch delay={0.25} />
            {shuffle && <ShuffleArrows className="btn-icon" />}
            {yes}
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
  onClose,
}: {
  value: number;
  onPick: (hours: number) => void;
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
        <Sketch />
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
      </div>
    </div>
  );
}

/** Thumped onto the polaroid after a shuffle: a round cancellation mark, date in the middle, wavy lines trailing off. */
function Postmark({ date, high }: { date: number; high: boolean }) {
  const d = new Date(date);
  const day = d.toLocaleDateString(undefined, { month: "short", day: "numeric" }).toUpperCase();
  const id = `pm-${date}`;
  return (
    <svg viewBox="0 0 150 70" className={`postmark${high ? " high" : ""}`} aria-hidden>
      <defs>
        <path id={id} d="M12 35a23 23 0 0 1 46 0" />
      </defs>
      <circle cx="35" cy="35" r="30" />
      <circle cx="35" cy="35" r="19" strokeWidth="1.4" />
      <text fontSize="9" letterSpacing="1">
        <textPath href={`#${id}`} startOffset="50%" textAnchor="middle">
          BY HAND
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
