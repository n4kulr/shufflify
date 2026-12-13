"use client";

import { useState } from "react";
import Sketch from "../Sketch";
import { Wordmark } from "../ui";

const CREATE_URL = "https://developer.spotify.com/dashboard/create";

function Copy({ label, value }: { label: string; value: string }) {
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      className="copy"
      onClick={() => {
        navigator.clipboard?.writeText(value).then(() => {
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

export default function Setup({ redirectUri, error }: { redirectUri: string; error?: string }) {
  const [id, setId] = useState("");
  const clean = id.replace(/\s/g, "");
  const ok = /^[0-9a-f]{32}$/i.test(clean);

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

      <ol className="steps">
        <li>
          <Sketch />
          <h2>open Spotify’s app page</h2>
          <a className="btn" href={CREATE_URL} target="_blank" rel="noreferrer">
            <Sketch delay={0.2} />
            open it ↗
          </a>
          <p>Log in with your Spotify. If it asks, accept the terms.</p>
        </li>

        <li>
          <Sketch delay={0.1} />
          <h2>fill it in like this</h2>
          <div className="copies">
            <Copy label="App name" value="truffle" />
            <Copy label="App description" value="shuffle" />
            <Copy label="Redirect URI" value={redirectUri} />
          </div>
          <p>
            Paste the redirect URI, then press <b>Add</b>. Tick <b>Web API</b> and the terms box, then <b>Save</b>.
          </p>
        </li>

        <li>
          <Sketch delay={0.2} />
          <h2>paste your Client ID</h2>
          <p>It’s at the top of the page Spotify shows you next.</p>
          <form action="/api/auth/login" className="paste">
            <label className="search">
              <Sketch delay={0.3} />
              <input
                name="client"
                value={clean}
                onChange={(e) => setId(e.target.value)}
                placeholder="paste it here"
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
        </li>
      </ol>

      <p className="setup-skip">
        nakul added you already? <a href="/api/auth/login?shared=1">skip this →</a>
      </p>
    </main>
  );
}
