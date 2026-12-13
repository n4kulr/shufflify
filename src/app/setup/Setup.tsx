"use client";

import { useRef, useState } from "react";
import { createPortal } from "react-dom";
import Sketch from "../Sketch";
import { Wordmark } from "../ui";

const CREATE_URL = "https://developer.spotify.com/dashboard/create";
const DEMO = "/setup-demo.mp4";
const isId = (s: string) => /^[0-9a-f]{32}$/i.test(s);

// Chrome's Document Picture-in-Picture: an always-on-top mini window that can hold any HTML.
type DocPip = { requestWindow(o: { width: number; height: number }): Promise<Window> };
const docPip = () => (typeof window !== "undefined" ? (window as unknown as { documentPictureInPicture?: DocPip }).documentPictureInPicture : undefined);

function Copy({ label, value }: { label: string; value: string }) {
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      className="copy"
      onClick={(e) => {
        // Inside the floating window, use that window's clipboard (it has focus, the page doesn't).
        const nav = (e.currentTarget.ownerDocument.defaultView ?? window).navigator;
        nav.clipboard?.writeText(value).then(() => {
          setDone(true);
          setTimeout(() => setDone(false), 1500);
        });
      }}
    >
      <Sketch />
      <span className="copy-label">{label}</span>
      <code>{value}</code>
      <span className="copy-cta">{done ? "copied ✓" : "copy"}</span>
    </button>
  );
}

function Copies({ redirectUri }: { redirectUri: string }) {
  return (
    <div className="copies">
      <Copy label="App name" value="truffle" />
      <Copy label="App description" value="shuffle" />
      <Copy label="Redirect URI" value={redirectUri} />
    </div>
  );
}

function Paste({ id, setId, onGo }: { id: string; setId: (s: string) => void; onGo?: (id: string) => void }) {
  const ok = isId(id);
  return (
    <form
      action="/api/auth/login"
      className="paste"
      onSubmit={(e) => {
        if (!onGo) return;
        e.preventDefault();
        onGo(id);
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
      <button className={`btn block ${ok ? "green" : ""}`} disabled={!ok}>
        <Sketch delay={0.35} />
        log in with spotify
      </button>
    </form>
  );
}

/** Copies this page's styles and font classes into the floating window so it looks the same. */
function dress(w: Window) {
  for (const sheet of Array.from(document.styleSheets)) {
    try {
      const style = w.document.createElement("style");
      // The floating window has no URL of its own, so root-relative font/image URLs must be made absolute.
      style.textContent = Array.from(sheet.cssRules, (r) => r.cssText)
        .join("\n")
        .replace(/url\((["']?)\//g, `url($1${location.origin}/`);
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
  w.document.documentElement.className = document.documentElement.className;
  w.document.body.className = "pip-body";
}

export default function Setup({ redirectUri, error }: { redirectUri: string; error?: string }) {
  const [id, setId] = useState("");
  const [pip, setPip] = useState<Window | null>(null);
  const video = useRef<HTMLVideoElement>(null);

  // "open it": opens Spotify in a new tab and, where the browser can, floats the guide on top of it.
  async function float() {
    const dp = docPip();
    if (!dp || pip) return;
    try {
      const w = await dp.requestWindow({ width: 380, height: 620 });
      dress(w);
      w.addEventListener("pagehide", () => setPip(null));
      setPip(w);
    } catch {
      /* not allowed here: the page itself still has everything */
    }
  }

  // "pop it out": the demo floats over whatever tab they switch to. Safari only allows this synchronously
  // inside the tap itself (no awaiting first), so every branch below fires straight away.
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
    window.location.href = `/api/auth/login?client=${encodeURIComponent(clientId)}`;
    window.focus();
  };

  return (
    <main className="setup">
      <a href="/" className="setup-home" aria-label="truffle home">
        <Wordmark />
      </a>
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

      <div className="demo">
        <Sketch />
        <video ref={video} src={DEMO} poster="/setup-demo.jpg" autoPlay muted loop playsInline preload="auto" />
        <button type="button" className="btn demo-pop" onClick={popVideo}>
          <Sketch delay={0.2} />
          <PopIcon /> pop it out
        </button>
      </div>

      <ol className="steps">
        <li>
          <Sketch />
          <h2>open Spotify’s app page</h2>
          <a className="btn green" href={CREATE_URL} target="_blank" rel="noreferrer" onClick={float}>
            <Sketch delay={0.2} />
            open it ↗
          </a>
          <p>Log in with your Spotify. If it asks, accept the terms.</p>
        </li>

        <li>
          <Sketch delay={0.1} />
          <h2>fill it in like this</h2>
          <Copies redirectUri={redirectUri} />
          <p>
            Paste the redirect URI, then press <b>Add</b>. Tick <b>Web API</b> and the terms box, then <b>Save</b>.
          </p>
        </li>

        <li>
          <Sketch delay={0.2} />
          <h2>paste your Client ID</h2>
          <p>It’s at the top of the page Spotify shows you next.</p>
          <Paste id={id} setId={setId} onGo={go} />
        </li>
      </ol>

      <p className="setup-skip">
        nakul added you already? <a href="/api/auth/login?shared=1">skip this →</a>
      </p>

      {pip &&
        createPortal(
          <div className="pip">
            <video src={DEMO} autoPlay muted loop playsInline />
            <h2>fill it in like this</h2>
            <Copies redirectUri={redirectUri} />
            <p>
              then <b>Add</b>, tick <b>Web API</b> + terms, <b>Save</b>.
            </p>
            <h2>then paste your Client ID</h2>
            <Paste id={id} setId={setId} onGo={go} />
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
