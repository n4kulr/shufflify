import { getSessionUser } from "@/lib/session";
import { CoffeeRing, Dymo, Note, ScribbleArrow, ScribbleStar, Sparkle, Sticker, Wordmark } from "./ui";
import VinylStack from "./VinylStack";

export const dynamic = "force-dynamic";

export default async function Home({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { error } = await searchParams;
  // Everyone starts here; signed-in users get "continue" instead of the login button.
  const signedIn = !!(await getSessionUser());

  return (
    <main className="landing">
      <header className="hero">
        <Wordmark size="lg" />
        <Dymo className="hero-tag">true random</Dymo>
        <Sparkle className="d1 yellow" />
        <Note className="d2 pink" />
        <Sparkle className="d3 green" />
        <Sticker text="no algorithm · no faves · pure luck · " tone="pink" className="hero-sticker">
          100%
          <br />
          random
        </Sticker>
      </header>
      <CoffeeRing className="landing-ring" />
      <ScribbleStar className="landing-star" />

      {error && <p className="error">{error}</p>}

      <div className="cta-row">
        <VinylStack />
        <div className="cta">
          <ScribbleArrow className="cta-arrow" />
          <a className="btn green lg" href={signedIn ? "/app" : "/api/auth/login"}>
            <svg viewBox="0 0 24 24" className="btn-icon" aria-hidden>
              <circle cx="12" cy="12" r="11" fill="var(--ink)" />
              <path d="M9.5 7.5v9l7-4.5z" fill="var(--green)" />
            </svg>
            {signedIn ? "continue" : "log in with spotify"}
          </a>
          <span className="scribble">{signedIn ? "welcome back ✿" : "it’s free ✿ originals never touched"}</span>
        </div>
      </div>

      <p className="fine">
        Not affiliated with Spotify. We keep an encrypted Spotify token only so daily reshuffles can run. You can delete it anytime.
      </p>
    </main>
  );
}
