import { getSessionUserId } from "@/lib/session";
import Dashboard from "./Dashboard";

export const dynamic = "force-dynamic";

export default async function Home({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { error } = await searchParams;
  if (await getSessionUserId()) return <Dashboard />;

  return (
    <main className="landing">
      <div className="logo big">
        <ShuffleIcon /> Shufflify
      </div>
      <h1>
        A <em>truly</em> random shuffle
        <br />
        for your Spotify playlists.
      </h1>
      <p className="lede">
        Spotify’s shuffle isn’t really random. Shufflify does a proper Fisher–Yates shuffle with a random seed and writes the
        result into a playlist for you. It can do it fresh every morning, too.
      </p>
      {error && <p className="error">{error}</p>}
      <a className="btn primary lg" href="/api/auth/login">
        Log in with Spotify
      </a>
      <ol className="steps">
        <li>
          <b>Pick playlists.</b> Any playlist you own or collaborate on.
        </li>
        <li>
          <b>Shuffle.</b> Every order is equally likely. Each shuffle has a seed you can replay.
        </li>
        <li>
          <b>Listen with shuffle off.</b> Shufflify makes a “[shuffled]” copy of your playlist and leaves the original untouched. Play the copy front to back.
        </li>
      </ol>
      <p className="fine">
        Shufflify only touches playlists you choose. It stores an encrypted Spotify token so the daily shuffle can run while
        you’re away. You can delete your data at any time.
      </p>
    </main>
  );
}

function ShuffleIcon() {
  return (
    <svg viewBox="0 0 24 24" width="1em" height="1em" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M16 3h5v5M4 20 21 3M21 16v5h-5M15 15l6 6M4 4l5 5" />
    </svg>
  );
}
