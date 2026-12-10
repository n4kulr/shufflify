import { getSessionUserId } from "@/lib/session";
import Dashboard from "./Dashboard";
import { Wordmark } from "./ui";

export const dynamic = "force-dynamic";

export default async function Home({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { error } = await searchParams;
  if (await getSessionUserId()) return <Dashboard />;

  return (
    <main className="landing">
      <div className="landing-hero">
        <Wordmark size="lg" />
        <p className="tagline">a truly random shuffle</p>
        {error && <p className="error">{error}</p>}
        <a className="btn gloss lg" href="/api/auth/login">
          Log in with Spotify
        </a>
      </div>

      <ol className="steps">
        <li>
          <span>01</span>Pick a playlist
        </li>
        <li>
          <span>02</span>Shuffle it, for real
        </li>
        <li>
          <span>03</span>Play the copy, shuffle off
        </li>
      </ol>

      <p className="fine">
        Spotify’s shuffle isn’t really random. Shufflify does a seeded Fisher–Yates shuffle into a “[shuffled]” copy and can
        redo it every morning. Your originals are never touched. Shufflify stores an encrypted Spotify token so the daily
        shuffle can run, and you can delete your data at any time.
      </p>
    </main>
  );
}
