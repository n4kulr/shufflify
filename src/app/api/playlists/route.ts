import { NextResponse } from "next/server";
import { getUser, listSchedules, recentRuns } from "@/lib/db";
import { clearSession, getSessionUserId } from "@/lib/session";
import { baseName, copyName, isCopyName } from "@/lib/shuffler";
import { accessTokenFor, getMyPlaylists, hasAllScopes, playlistTotal, ReauthRequired, REFRESH_TOKEN_LIFETIME_MS } from "@/lib/spotify";

export async function GET() {
  const userId = await getSessionUserId();
  const user = userId && (await getUser(userId));
  if (!user) {
    // A signed cookie for an account that no longer exists: drop it so the visitor is cleanly logged out.
    if (userId) await clearSession();
    return NextResponse.json({ error: "Your session ended. Log in again." }, { status: 401 });
  }

  try {
    const token = await accessTokenFor(user);
    const [playlists, schedules, runs] = await Promise.all([getMyPlaylists(token), listSchedules(user.id), recentRuns(user.id)]);
    // Our "[shuffled]" copies, keyed to the schedule of the playlist they were made from.
    const parentOf = new Map(schedules.filter((s) => s.target_playlist_id).map((s) => [s.target_playlist_id!, s]));

    return NextResponse.json({
      // Daily shuffles stop when Spotify's 6-month refresh token dies; the UI nudges a re-login before then.
      // missingScopes: logged in before covers needed ugc-image-upload; one re-login fixes it.
      user: {
        id: user.id,
        name: user.display_name,
        reconnectBy: user.authorized_at + REFRESH_TOKEN_LIFETIME_MS,
        missingScopes: !hasAllScopes(user.scopes),
      },
      playlists: playlists
        .filter((p) => p)
        .map((p) => {
          const parent = parentOf.get(p.id);
          const owned = p.owner.id === user.id;
          const isCopy = !!parent || (owned && isCopyName(p.name));
          // A copy shows (and toggles) its original's daily schedule; an unlinked copy has its own.
          const s = parent ?? schedules.find((x) => x.playlist_id === p.id);
          return {
            id: p.id,
            // Old-style copies ("[shuffled] X", "X 🔀") show as "🔀 X" now; Spotify catches up on their next shuffle.
            name: isCopy ? copyName(p.name) : p.name,
            image: p.images?.[0]?.url ?? null, // largest first; covers render big in grid view
            total: playlistTotal(p),
            owner: p.owner.display_name || p.owner.id,
            // Dev-mode apps can only read items of playlists you own or collaborate on.
            readable: owned || p.collaborative,
            owned,
            copyOf: isCopy ? (parent?.playlist_name ?? baseName(p.name)) : null,
            schedule: s && {
              enabled: !!s.enabled,
              copyId: isCopy ? p.id : s.target_playlist_id,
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
