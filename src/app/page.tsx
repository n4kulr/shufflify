import { getSessionUserId } from "@/lib/session";
import Explainer from "./Explainer";
import { Dymo, Note, Sparkle, Wordmark } from "./ui";

export const dynamic = "force-dynamic";

export default async function Home({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { error } = await searchParams;
  // Everyone starts here; signed-in users get a shortcut to their playlists instead of the login button.
  const signedIn = !!(await getSessionUserId());

  const cta = (
    <div className="cta">
      <a className="btn green lg" href={signedIn ? "/app" : "/api/auth/login"}>
        <svg viewBox="0 0 24 24" className="btn-icon" aria-hidden>
          <circle cx="12" cy="12" r="11" fill="var(--ink)" />
          <path d="M9.5 7.5v9l7-4.5z" fill="var(--green)" />
        </svg>
        {signedIn ? "continue" : "log in with spotify"}
      </a>
      <span className="scribble">{signedIn ? "welcome back ✿" : "it’s free ✿ originals never touched"}</span>
    </div>
  );

  return (
    <main className={`landing${signedIn ? " signed-in" : ""}`}>
      {/* Signed in: logo + continue fill the first screen; the comic is below the fold. */}
      <section className="intro">
        <header className="hero">
          <Wordmark size="lg" />
          <Dymo className="hero-tag">true random</Dymo>
          <Sparkle className="d1 yellow" />
          <Note className="d2 pink" />
          <Sparkle className="d3 green" />
        </header>
        {error && <p className="error">{error}</p>}
        {signedIn && cta}
        {signedIn && (
          <a href="#how" className="scroll-hint">
            how it works ↓
          </a>
        )}
      </section>

      <div id="how">
        <Explainer />
      </div>

      {!signedIn && cta}

      <p className="fine">
        Not affiliated with Spotify. We keep an encrypted Spotify token only so daily reshuffles can run. You can delete it anytime.
      </p>
    </main>
  );
}
