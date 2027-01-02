import { getSessionUser } from "@/lib/session";
import ArrowWobble from "./ArrowWobble";
import Sketch from "./Sketch";
import { Note, ScribbleArrow, ShuffleArrows, Sparkle, Wordmark } from "./ui";
import VinylStack from "./VinylStack";

export const dynamic = "force-dynamic";

export default async function Home({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { error } = await searchParams;
  // Everyone starts here; signed-in users get "continue" instead of the login button.
  const signedIn = !!(await getSessionUser());

  return (
    <>
      <main className="landing">
        <header className="hero">
          <Wordmark size="lg" tag="true shuffle" />
          <ArrowWobble />
          <Sparkle className="sticker s1 yellow" sticker />
          <Note className="sticker s2 pink" sticker />
          <Sparkle className="sticker s3 green" sticker />
        </header>

        {error && (
          <p className="error">
            <Sketch />
            {error}
          </p>
        )}

        <div className="cta-row">
          <VinylStack />
          <div className="cta">
            <ScribbleArrow className="cta-arrow" />
            <a className="btn green lg" href={signedIn ? "/app" : "/api/auth/login"}>
              <Sketch delay={0.3} />
              <svg viewBox="0 0 24 24" className="btn-icon" aria-hidden>
                <circle cx="12" cy="12" r="11" fill="var(--ink)" />
                <path d="M9.5 7.5v9l7-4.5z" fill="var(--green)" />
              </svg>
              {signedIn ? "continue" : "log in with spotify"}
            </a>
            <span className="scribble">{signedIn ? "welcome back ✿" : "it’s free ✿ originals never touched"}</span>
            <p className="pitch">
              Spotify’s shuffle isn’t truly random. Truffle shuffles with a random seed, so every song gets an equal chance.
            </p>
          </div>
        </div>
      </main>

      {/* Below the fold on purpose: the first screen is just the app. */}
      <footer className="fine-print">
        <section>
          <h2>what we keep</h2>
          <p>
            Your Spotify login token, encrypted, so daily reshuffles can run while you’re away. Plus which playlists you shuffle, their
            schedules and seeds.
          </p>
        </section>
        <section>
          <h2>what we don’t</h2>
          <p>We never change your original playlists, never read your listening history unless you turn on “recently heard last” (then only to order that playlist, never stored), and never sell or share anything. Truffle isn’t made by or affiliated with Spotify.</p>
        </section>
        <section>
          <h2>leaving</h2>
          <p>
            “delete my data” in the app wipes it all. You can also revoke access in{" "}
            <a href="https://www.spotify.com/account/apps/" target="_blank" rel="noreferrer">
              your Spotify account
            </a>
            . Shuffled copies stay in your library.
          </p>
        </section>
        <p className="fine-sign">
          <ShuffleArrows className="fine-mark" />
          <span>
            made with &lt;3 by{" "}
            <a href="https://nakulr.vercel.app/" target="_blank" rel="noreferrer">
              nakul
            </a>
          </span>
        </p>
      </footer>
    </>
  );
}
