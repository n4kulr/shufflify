"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState, type Ref } from "react";
import { createPortal } from "react-dom";
import Hand, { type HandControls } from "../Hand";
import Sketch from "../Sketch";
import { Paperclip, Wordmark } from "../ui";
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
const formDone = (p: Progress) => !!(p.name && p.desc && p.redirect && p.saved);

/** The part of the demo video (seconds) that shows each thing being done. It loops while they do it. */
type Clip = readonly [from: number, to: number];
const WHOLE: Clip = [0, Infinity];
const CLIPS = { name: [1.6, 5.2], desc: [6, 9.2], redirect: [9.8, 28], id: [28.9, 32.8] } satisfies Record<string, Clip>;

function Tick({ on }: { on?: boolean }) {
  return (
    <span className={`tick ${on ? "on" : ""}`} aria-hidden>
      <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round">
        <path d="M3.5 8.5l3 3 6-7" />
      </svg>
    </span>
  );
}

function Field({ field, value, done, onCopied }: { field: string; value: string; done?: boolean; onCopied: () => void }) {
  async function copyValue(e: React.MouseEvent<HTMLButtonElement>) {
    // Inside the floating window, use that window's clipboard (it has focus, the page doesn't).
    const nav = (e.currentTarget.ownerDocument.defaultView ?? window).navigator;
    if (!nav.clipboard) return;
    try {
      await nav.clipboard.writeText(value);
      onCopied();
    } catch {}
  }

  return (
    <button type="button" className="field" onClick={copyValue}>
      <Sketch />
      <span className="field-text">
        <b>{field}</b>
        <code>{value}</code>
      </span>
      {done ? <Tick on /> : <span className="copy-cta">copy</span>}
    </button>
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
  step: number;
  setStep: (i: number) => void;
  /** The button that floats the guide; the floating copy goes without. */
  float?: React.ReactNode;
};

/** One step at a time, on a notebook page. Rendered on the page and, when floated, in the mini window. */
function Guide({ redirectUri, p, mark, id, setId, onGo, step, setStep, float }: GuideProps) {
  const done = [!!p.opened, formDone(p), isId(id)];
  return (
    <div className="controls">
      <Sketch delay={0.2} />
      <nav className="step-nav" aria-label="Steps">
        {done.map((d, i) => (
          <button
            key={i}
            type="button"
            className={d ? "done" : ""}
            aria-current={i === step ? "step" : undefined}
            aria-label={`Step ${i + 1}${d ? ", done" : ""}`}
            onClick={() => setStep(i)}
          >
            {d && i !== step ? <Tick on /> : i + 1}
          </button>
        ))}
      </nav>

      <div className="step" key={step}>
        {step === 0 && (
          <>
            <h2>open Spotify’s app page</h2>
            <p>
              Spotify only lets small apps have 5 users, so you make your own free key. Log in, accept the terms if it asks, and
              you’ll land on <b>Create app</b>.
            </p>
            <div className="actions">
              <a className="btn green lg block" href={CREATE_URL} target="_blank" rel="noreferrer" onClick={() => mark("opened")}>
                <Sketch delay={0.35} />
                open it ↗
              </a>
              {float}
            </div>
          </>
        )}

        {step === 1 && (
          <>
            <h2>fill in the form</h2>
            <div className="fields">
              <Field field="App name" value="truffle" done={p.name} onCopied={() => mark("name")} />
              <Field field="App description" value="shuffle" done={p.desc} onCopied={() => mark("desc")} />
              <div className="field skip">
                <span className="field-text">
                  <b>Website</b>
                  <code>leave it empty</code>
                </span>
              </div>
              <Field field="Redirect URIs, then press Add" value={redirectUri} done={p.redirect} onCopied={() => mark("redirect")} />
              <label className="field check">
                <Sketch />
                <input type="checkbox" checked={!!p.saved} onChange={(e) => mark("saved", e.target.checked)} />
                <span className="field-text">
                  <b>tick Web API + terms, then Save</b>
                </span>
                <Tick on={p.saved} />
              </label>
            </div>
          </>
        )}

        {step === 2 && (
          <>
            <h2>paste your Client ID</h2>
            <p>
              It’s near the top of the page you land on after <b>Save</b>. Not the secret.
            </p>
            <Paste id={id} setId={setId} onGo={onGo} />
          </>
        )}
      </div>
    </div>
  );
}

/** The demo video, looping only the part for whatever they're doing now. */
function Demo({ clip, ref }: { clip: Clip; ref?: Ref<HTMLVideoElement> }) {
  const own = useRef<HTMLVideoElement | null>(null);
  const [from, to] = clip;
  useEffect(() => {
    if (own.current) own.current.currentTime = from;
  }, [from]);
  return (
    <video
      ref={(v) => {
        own.current = v;
        if (typeof ref === "function") ref(v);
        else if (ref) ref.current = v;
      }}
      className="cover"
      src={DEMO}
      poster="/setup-demo.jpg"
      autoPlay
      muted
      loop
      playsInline
      preload="auto"
      onTimeUpdate={(e) => {
        const v = e.currentTarget;
        if (!v.seeking && (v.currentTime > to || v.currentTime < from - 0.5)) v.currentTime = from;
      }}
    />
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

  return <Hand songs={SETUP_SONGS} ref={hand} onClick={shuffle} />;
}

export default function Setup({ redirectUri, error }: { redirectUri: string; error?: string }) {
  const [id, setId] = useState("");
  const [p, setP] = useState<Progress>({});
  const [step, setStep] = useState(0);
  /** What they last copied, so the video shows where that goes. */
  const [copied, setCopied] = useState<"name" | "desc" | "redirect" | null>(null);
  const turn = useRef<ReturnType<typeof setTimeout>>(undefined);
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
      setStep(!saved.opened ? 0 : formDone(saved) ? 2 : 1);
    } catch {}
    return () => {
      clearTimeout(turn.current);
      mounted.current = false;
    };
  }, []);

  useEffect(() => () => pip?.close(), [pip]);

  const mark = (k: Key, v = true) => {
    const next = { ...pRef.current, [k]: v };
    pRef.current = next;
    setP(next);
    if (k === "name" || k === "desc" || k === "redirect") setCopied(k);
    // The page turns itself once a step is done, after a moment to see the last tick land.
    clearTimeout(turn.current);
    if (k === "opened") setStep(1);
    else if (v && formDone(next)) turn.current = setTimeout(() => setStep(2), 600);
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

  const goTo = (i: number) => {
    clearTimeout(turn.current);
    setStep(i);
  };
  const guide = { redirectUri, p, mark, id, setId, onGo: go, step, setStep: goTo };
  const field = copied ?? (!p.name ? "name" : !p.desc ? "desc" : "redirect");
  const clip = step === 0 ? WHOLE : step === 1 ? CLIPS[field] : CLIPS.id;

  return (
    <main className="setup table">
      <div className="sheet">
        <Link href="/" className="setup-home" aria-label="truffle home">
          <Wordmark />
        </Link>

        {error && (
          <p className="error">
            <Sketch />
            {error}
          </p>
        )}

        <div className="pin">
          <div className="polaroid">
            <Sketch delay={0.1} />
            <Demo clip={clip} ref={video} />
            <h1 className="tile-name">one-time setup</h1>
            <span className="tile-meta">2 minutes · needs Premium</span>
          </div>
          <Paperclip className="clip" />
        </div>

        <div className="controls-wrap">
          <Guide
            {...guide}
            float={
              <button type="button" className="btn block" onClick={popOut}>
                <Sketch delay={0.4} />
                <PopIcon /> {pip ? "close the float" : canFloat ? "float this guide" : "float the video"}
              </button>
            }
          />
        </div>

        <p className="setup-skip">
          nakul added you already? <a href="/api/auth/login?shared=1">skip this →</a>
        </p>
      </div>

      <SetupHand ticked={[p.opened, p.name, p.desc, p.redirect, p.saved, isId(id)].filter(Boolean).length} />

      {pip &&
        createPortal(
          <div className="pip">
            <Demo clip={clip} />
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
