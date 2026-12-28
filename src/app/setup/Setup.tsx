"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import Hand, { type HandControls } from "../Hand";
import Sketch from "../Sketch";
import { Wordmark } from "../ui";
import { SETUP_SONGS } from "./songs";

const CREATE_URL = "https://developer.spotify.com/dashboard/create";
const DEMO = "/setup-demo.mp4";
const SAVE_KEY = "truffle:setup";
const isId = (s: string) => /^[0-9a-f]{32}$/i.test(s);

// Chrome's Document Picture-in-Picture: an always-on-top mini window that can hold any HTML.
type DocPip = { requestWindow(o: { width: number; height: number }): Promise<Window> };
const docPip = () => (typeof window !== "undefined" ? (window as unknown as { documentPictureInPicture?: DocPip }).documentPictureInPicture : undefined);

/** What they've done so far. Copying a value ticks its row, so the checklist mostly fills itself in. */
type Progress = { opened?: boolean; name?: boolean; desc?: boolean; redirect?: boolean; saved?: boolean };
type Key = keyof Progress;

function Tick({ on }: { on?: boolean }) {
  return (
    <span className={`tick ${on ? "on" : ""}`} aria-hidden>
      <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round">
        <path d="M3.5 8.5l3 3 6-7" />
      </svg>
    </span>
  );
}

function Field({ field, value, done, onCopied, hint }: { field: string; value: string; done?: boolean; onCopied: () => void; hint?: React.ReactNode }) {
  const [flash, setFlash] = useState(false);
  const flashTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => {
    if (flashTimer.current) clearTimeout(flashTimer.current);
  }, []);

  async function copyValue(e: React.MouseEvent<HTMLButtonElement>) {
    // Inside the floating window, use that window's clipboard (it has focus, the page doesn't).
    const nav = (e.currentTarget.ownerDocument.defaultView ?? window).navigator;
    if (!nav.clipboard) return;
    try {
      await nav.clipboard.writeText(value);
      onCopied();
      setFlash(true);
      if (flashTimer.current) clearTimeout(flashTimer.current);
      flashTimer.current = setTimeout(() => setFlash(false), 1500);
    } catch {}
  }

  return (
    <div className={`field ${done ? "done" : ""}`}>
      <div className="field-top">
        <Tick on={done} />
        <span className="field-name">{field}</span>
        {hint && <span className="field-hint">{hint}</span>}
      </div>
      <button type="button" className="copy" onClick={copyValue}>
        <Sketch />
        <code>{value}</code>
        <span className="copy-cta">{flash ? "copied ✓" : "copy"}</span>
      </button>
    </div>
  );
}

function Paste({ id, setId, onGo }: { id: string; setId: (s: string) => void; onGo: (id: string) => void }) {
  const ok = isId(id);
  return (
    <form
      action="/api/auth/login"
      className="paste"
      onSubmit={(e) => {
        e.preventDefault();
        if (ok) onGo(id);
      }}
    >
      <label className="search">
        <Sketch delay={0.3} />
        <input
          name="client"
          value={id}
          onChange={(e) => setId(e.target.value.replace(/\s/g, ""))}
          placeholder="paste your Client ID"
          autoComplete="off"
          spellCheck={false}
          aria-label="Client ID"
        />
      </label>
      {id && !ok && <small className="paste-bad">that’s not it yet: a Client ID is 32 letters and numbers</small>}
      <button type="submit" className={`btn block ${ok ? "green" : ""}`} disabled={!ok}>
        <Sketch delay={0.35} />
        log in with spotify
      </button>
    </form>
  );
}

type GuideProps = {
  redirectUri: string;
  p: Progress;
  mark: (k: Key, v?: boolean) => void;
  id: string;
  setId: (s: string) => void;
  onGo: (id: string) => void;
};

/** The three steps as a checklist. Rendered on the page and, when floated, in the mini window. */
export function Guide({ redirectUri, p, mark, id, setId, onGo }: GuideProps) {
  const formDone = !!(p.name && p.desc && p.redirect && p.saved);
  const done = [!!p.opened, formDone, isId(id)];
  const current = done.indexOf(false);
  const cls = (i: number) => (done[i] ? "done" : i === current ? "now" : "");
  const toggleForm = () => (["name", "desc", "redirect", "saved"] as Key[]).forEach((k) => mark(k, !formDone));

  return (
    <ol className="steps">
      <li className={cls(0)}>
        <Sketch />
        <button type="button" className="step-num" onClick={() => mark("opened", !p.opened)} aria-label={done[0] ? "mark step 1 not done" : "mark step 1 done"}>
          {done[0] ? <Tick on /> : 1}
        </button>
        <h2>open Spotify’s app page</h2>
        <a className="btn green" href={CREATE_URL} target="_blank" rel="noreferrer" onClick={() => mark("opened", true)}>
          <Sketch delay={0.2} />
          open it ↗
        </a>
        <p>Log in with your Spotify. If it asks, accept the terms. You’ll land on a form called <b>Create app</b>.</p>
      </li>

      <li className={cls(1)}>
        <Sketch delay={0.1} />
        <button type="button" className="step-num" onClick={toggleForm} aria-label={formDone ? "mark step 2 not done" : "mark step 2 done"}>
          {formDone ? <Tick on /> : 2}
        </button>
        <h2>fill in the form, top to bottom</h2>
        <div className="fields">
          <Field field="App name" value="truffle" done={p.name} onCopied={() => mark("name")} />
          <Field field="App description" value="shuffle" done={p.desc} onCopied={() => mark("desc")} />
          <div className="field skip">
            <div className="field-top">
              <Tick on />
              <span className="field-name">Website</span>
              <span className="field-hint">leave it empty</span>
            </div>
          </div>
          <Field
            field="Redirect URIs"
            value={redirectUri}
            done={p.redirect}
            onCopied={() => mark("redirect")}
            hint={
              <>
                <b>not</b> Website · then press <b>Add</b>
              </>
            }
          />
          <label className={`field check ${p.saved ? "done" : ""}`}>
            <input type="checkbox" checked={!!p.saved} onChange={(e) => mark("saved", e.target.checked)} />
            <Tick on={p.saved} />
            <span>
              tick <b>Web API</b> and the terms box, then press <b>Save</b>
            </span>
          </label>
        </div>
      </li>

      <li className={cls(2)}>
        <Sketch delay={0.2} />
        <span className="step-num">{done[2] ? <Tick on /> : 3}</span>
        <h2>paste your Client ID</h2>
        <p className="lead">
          After <b>Save</b>, Spotify shows your app. Copy the <b>Client ID</b> near the top (not the secret).
        </p>
        <Paste id={id} setId={setId} onGo={onGo} />
      </li>
    </ol>
  );
}

/** Copies this page's styles and font classes into the floating window so it looks the same. */
function dress(w: Window) {
  for (const sheet of Array.from(document.styleSheets)) {
    try {
      const style = w.document.createElement("style");
      // The floating window has no URL of its own, so every url() must be made absolute. Next's font
      // files are linked relative to their stylesheet ("../media/x.woff2"), so resolve against that.
      const base = sheet.href ?? location.href;
      style.textContent = Array.from(sheet.cssRules, (r) => r.cssText)
        .join("\n")
        // Each url() is matched whole, quotes included, so a url() inside a data: image (the paper
        // grain's filter="url(%23n)") is never touched: rewriting that one turned the cards black.
        .replace(/url\(\s*(?:"([^"]*)"|'([^']*)'|([^)"'\s]*))\s*\)/g, (m, dq?: string, sq?: string, bare?: string) => {
          const u = dq ?? sq ?? bare ?? "";
          return /^(data:|blob:|#|[a-z][a-z0-9+.-]*:)/i.test(u) ? m : `url("${new URL(u, base).href}")`;
        });
      w.document.head.append(style);
    } catch {
      if (sheet.href) {
        const link = w.document.createElement("link");
        link.rel = "stylesheet";
        link.href = sheet.href;
        w.document.head.append(link);
      }
    }
  }
  w.document.title = "truffle setup";
  w.document.documentElement.className = document.documentElement.className;
  w.document.body.className = "pip-body";
}

/**
 * Something of Truffle to play with before there's a login: the cards shuffle once they've been dealt,
 * whenever they're tapped, and each time `ticked` (how much of the setup is done) goes up.
 */
function SetupHand({ ticked }: { ticked: number }) {
  const hand = useRef<HandControls>(null);
  const playing = useRef(false);
  const shuffle = useCallback(async () => {
    if (playing.current) return;
    playing.current = true;
    hand.current?.start();
    await new Promise((r) => setTimeout(r, 1100));
    await hand.current?.finish();
    playing.current = false;
  }, []);

  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const dealt = setTimeout(shuffle, 1500);
    return () => clearTimeout(dealt);
  }, [shuffle]);

  const was = useRef(ticked);
  useEffect(() => {
    if (ticked > was.current) shuffle();
    was.current = ticked;
  }, [ticked, shuffle]);

  return (
    <div className="setup-hand" onClick={shuffle}>
      <Hand songs={SETUP_SONGS} ref={hand} />
    </div>
  );
}

export default function Setup({ redirectUri, error }: { redirectUri: string; error?: string }) {
  const [id, setId] = useState("");
  const [p, setP] = useState<Progress>({});
  const [pip, setPip] = useState<Window | null>(null);
  const [canFloat, setCanFloat] = useState(false);
  const video = useRef<HTMLVideoElement>(null);
  const pRef = useRef<Progress>({});
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    setCanFloat(!!docPip());
    try {
      const saved = JSON.parse(localStorage.getItem(SAVE_KEY) || "{}") as Progress;
      pRef.current = saved;
      setP(saved);
    } catch {}
    return () => {
      mounted.current = false;
    };
  }, []);

  useEffect(() => () => pip?.close(), [pip]);

  const mark = (k: Key, v = true) => {
    const next = { ...pRef.current, [k]: v };
    pRef.current = next;
    setP(next);
    try {
      localStorage.setItem(SAVE_KEY, JSON.stringify(next));
    } catch {}
  };

  // Pop out: Chrome floats the whole checklist (video, copy buttons, paste box) above every tab;
  // other browsers float just the video. This button does only that, so "open it" always opens Spotify
  // (a click can't do both: each one uses up the browser's permission to open a window).
  function popOut() {
    const dp = docPip();
    if (dp) {
      if (pip) return pip.close();
      dp.requestWindow({ width: 420, height: 720 })
        .then((w) => {
          if (!mounted.current) {
            w.close();
            return;
          }
          dress(w);
          w.addEventListener("pagehide", () => setPip(null));
          setPip(w);
        })
        .catch(popVideo);
      return;
    }
    popVideo();
  }

  // Safari only allows video picture-in-picture synchronously inside the tap (no awaiting first).
  function popVideo() {
    const v = video.current as
      | (HTMLVideoElement & { webkitSupportsPresentationMode?: (m: string) => boolean; webkitSetPresentationMode?: (m: string) => void })
      | null;
    if (!v) return;
    v.muted = true;
    v.play().catch(() => {});
    if (document.pictureInPictureElement === v) {
      document.exitPictureInPicture().catch(() => {});
    } else if (v.webkitSupportsPresentationMode?.("picture-in-picture") && v.webkitSetPresentationMode) {
      v.webkitSetPresentationMode("picture-in-picture"); // Safari, macOS and iOS
    } else if (document.pictureInPictureEnabled) {
      v.requestPictureInPicture().catch(() => v.requestFullscreen?.().catch(() => {}));
    } else {
      v.requestFullscreen?.().catch(() => {});
    }
  }

  const go = (clientId: string) => {
    pip?.close();
    try {
      localStorage.removeItem(SAVE_KEY);
    } catch {}
    window.location.href = `/api/auth/login?client=${encodeURIComponent(clientId)}`;
    window.focus();
  };

  const guide = { redirectUri, p, mark, id, setId, onGo: go };

  return (
    <main className="setup">
      <Link href="/" className="setup-home" aria-label="truffle home">
        <Wordmark />
      </Link>
      <h1>one-time setup</h1>
      <p className="setup-why">
        Spotify only lets small apps have 5 users, so you make your own free key. 2 minutes, just once. (Needs Spotify Premium.)
      </p>

      {error && (
        <p className="error">
          <Sketch />
          {error}
        </p>
      )}

      <SetupHand ticked={[p.opened, p.name, p.desc, p.redirect, p.saved, isId(id)].filter(Boolean).length} />

      <div className="demo">
        <Sketch />
        <video ref={video} src={DEMO} poster="/setup-demo.jpg" autoPlay muted loop playsInline preload="auto" />
        <button type="button" className="btn demo-pop" onClick={popOut}>
          <Sketch delay={0.2} />
          <PopIcon /> {pip ? "close the float" : canFloat ? "float this guide" : "pop it out"}
        </button>
      </div>
      {canFloat && !pip && (
        <p className="setup-tip">
          tip: press <b>float this guide</b> first. It stays on top while you’re on Spotify, with the copy buttons right there.
        </p>
      )}

      <Guide {...guide} />

      <p className="setup-skip">
        nakul added you already? <a href="/api/auth/login?shared=1">skip this →</a>
      </p>

      {pip &&
        createPortal(
          <div className="pip">
            <div className="pip-head">
              <b>truffle setup</b>
              <span>{[p.opened, p.name && p.desc && p.redirect && p.saved, isId(id)].filter(Boolean).length} of 3 done</span>
            </div>
            <video src={DEMO} autoPlay muted loop playsInline />
            <Guide {...guide} />
          </div>,
          pip.document.body,
        )}
    </main>
  );
}

function PopIcon() {
  return (
    <svg viewBox="0 0 24 24" className="btn-icon" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <rect x="3" y="5" width="18" height="14" rx="2" />
      <rect x="12" y="12" width="7" height="5" rx="1" fill="currentColor" />
    </svg>
  );
}
