import { NextResponse } from "next/server";
import { getUser, listSchedules, recentRuns } from "@/lib/db";
import { clearSession, getSessionUserId } from "@/lib/session";
import { accessTokenFor, getMyPlaylists, playlistTotal, ReauthRequired, REFRESH_TOKEN_LIFETIME_MS } from "@/lib/spotify";

export async function GET() {
  const userId = await getSessionUserId();
  const user = userId && (await getUser(userId));
  if (!user) return NextResponse.json({ error: "Not logged in" }, { status: 401 });

  try {
    const token = await accessTokenFor(user);
    const [playlists, schedules, runs] = await Promise.all([getMyPlaylists(token), listSchedules(user.id), recentRuns(user.id)]);
    const copies = new Set(schedules.map((s) => s.target_playlist_id).filter(Boolean));

    return NextResponse.json({
      // Daily shuffles stop when Spotify's 6-month refresh token dies; the UI nudges a re-login before then.
      user: { id: user.id, name: user.display_name, reconnectBy: user.authorized_at + REFRESH_TOKEN_LIFETIME_MS },
      playlists: playlists
        .filter((p) => p && !copies.has(p.id)) // hide our own "· Shufflify" copies
        .map((p) => {
          const s = schedules.find((x) => x.playlist_id === p.id);
          return {
            id: p.id,
            name: p.name,
            image: p.images?.at(-1)?.url ?? p.images?.[0]?.url ?? null,
            total: playlistTotal(p),
            owner: p.owner.display_name || p.owner.id,
            // Dev-mode apps can only read items of playlists you own or collaborate on.
            readable: p.owner.id === user.id || p.collaborative,
            owned: p.owner.id === user.id,
            schedule: s && {
              enabled: !!s.enabled,
              mode: s.mode,
              copyId: s.target_playlist_id,
              lastRunDate: s.last_run_date,
              lastSeed: s.last_seed,
              lastStatus: s.last_status,
            },
          };
        }),
      runs,
    });
  } catch (e) {
    if (e instanceof ReauthRequired) {
      await clearSession();
      return NextResponse.json({ error: "Spotify access expired — please log in again." }, { status: 401 });
    }
    console.error(e);
    return NextResponse.json({ error: e instanceof Error ? e.message : "Failed to load playlists" }, { status: 502 });
  }
}
