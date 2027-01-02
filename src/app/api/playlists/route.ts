import { NextResponse } from "next/server";
import { getUser, lastRunAt, listSchedules, type Schedule } from "@/lib/db";
import { clearSession, getSessionUserId } from "@/lib/session";
import { baseName, copyName, isCopyName } from "@/lib/shuffler";
import {
  accessTokenFor,
  getMyPlaylists,
  hasAllScopes,
  hasListening,
  hasScope,
  LIKED_ID,
  LIKED_NAME,
  likedTotal,
  playlistTotal,
  ReauthRequired,
  REFRESH_TOKEN_LIFETIME_MS,
} from "@/lib/spotify";

/** When the next automatic reshuffle will run (ms): the first trigger after the interval is up. */
function nextRun(s: Schedule): number {
  const hour = 3600_000;
  const every = 15 * 60_000; // the Cloudflare cron trigger fires on every quarter hour
  const nextTrigger = Math.ceil(Date.now() / every) * every;
  const last = lastRunAt(s);
  if (last === null) return nextTrigger;
  return Math.max(nextTrigger, Math.ceil((last + Math.max(1, s.interval_hours || 24) * hour - 10 * 60_000) / every) * every);
}

const scheduleView = (s: Schedule, copyId: string | null) => ({
  enabled: !!s.enabled,
  copyId,
  intervalHours: s.interval_hours || 24,
  nextRun: s.enabled ? nextRun(s) : null,
  lastRunDate: s.last_run_date,
  lastSeed: s.last_seed,
  lastStatus: s.last_status,
  spreadArtists: !!s.spread_artists,
  skipHeard: !!s.skip_heard,
});

export async function GET() {
  const userId = await getSessionUserId();
  const user = userId && (await getUser(userId));
  if (!user) {
    // A signed cookie for an account that no longer exists: drop it so the visitor is cleanly logged out.
    if (userId) await clearSession();
    return NextResponse.json(
      { error: "Your session ended. Log in again." },
      { status: 401 },
    );
  }

  try {
    const token = await accessTokenFor(user);
    const canLiked = hasScope(user.scopes, "user-library-read");
    const [playlists, schedules, liked] = await Promise.all([
      getMyPlaylists(token),
      listSchedules(user.id),
      canLiked ? likedTotal(token).catch(() => null) : null,
    ]);
    const likedSchedule = schedules.find((s) => s.playlist_id === LIKED_ID);
    // Our "[shuffled]" copies, keyed to the schedule of the playlist they were made from.
    const parentOf = new Map(
      schedules
        .filter((s) => s.target_playlist_id)
        .map((s) => [s.target_playlist_id!, s]),
    );

    return NextResponse.json({
      // Daily shuffles stop when Spotify's 6-month refresh token dies; the UI nudges a re-login before then.
      // missingScopes: logged in before covers needed ugc-image-upload; one re-login fixes it.
      user: {
        id: user.id,
        name: user.display_name,
        reconnectBy: user.authorized_at + REFRESH_TOKEN_LIFETIME_MS,
        missingScopes: !hasAllScopes(user.scopes),
        listening: hasListening(user.scopes),
      },
      playlists: [
        // Liked Songs first: it isn't a playlist in Spotify's API, so it's added here by hand.
        {
          id: LIKED_ID,
          name: LIKED_NAME,
          image: null,
          liked: true,
          total: liked ?? 0,
          owner: user.display_name,
          readable: canLiked && liked !== null,
          needsReconnect: !canLiked,
          owned: true,
          copyOf: null,
          schedule:
            likedSchedule &&
            scheduleView(likedSchedule, likedSchedule.target_playlist_id),
        },
        ...playlists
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
              copyOf: isCopy
                ? (parent?.playlist_name ?? baseName(p.name))
                : null,
              schedule:
                s && scheduleView(s, isCopy ? p.id : s.target_playlist_id),
            };
          }),
      ],
    });
  } catch (e) {
    if (e instanceof ReauthRequired) {
      await clearSession();
      return NextResponse.json(
        { error: "Spotify access expired — please log in again." },
        { status: 401 },
      );
    }
    console.error(e);
    return NextResponse.json(
      { error: e instanceof Error ? e.message : "Failed to load playlists" },
      { status: 502 },
    );
  }
}
