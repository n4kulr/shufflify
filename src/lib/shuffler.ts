import { ensureSchedule, getSchedule, logRun, markScheduleRun, setTargetPlaylist } from "./db";
import { shuffle } from "./shuffle";
import {
  accessTokenFor,
  createPlaylist,
  getMyPlaylists,
  getPlaylistEntries,
  QuotaExceeded,
  replacePlaylistItems,
  updatePlaylistDetails,
} from "./spotify";

export interface ShuffleRequest {
  userId: string;
  playlistId: string;
  playlistName: string;
  seed: string;
  trigger: "manual" | "daily";
}

export interface ShuffleResult {
  trackCount: number;
  skipped: number;
  targetPlaylistId: string;
  seed: string;
}

export class ShuffleRefused extends Error {}

export const todayUtc = () => new Date().toISOString().slice(0, 10);

export const copyName = (name: string) => `[shuffled] ${name}`;
const description = (name: string, seed: string) =>
  `“${name}”, truly shuffled by Shufflify. Seed: ${seed} (${todayUtc()}). Play with shuffle OFF.`;

/**
 * Read the source playlist, Fisher–Yates shuffle it with `seed`, and write the result to the
 * user's "[shuffled] <name>" copy (created on first use). The source playlist is only ever read.
 */
export async function runShuffle(req: ShuffleRequest): Promise<ShuffleResult> {
  const token = await accessTokenFor(req.userId);
  const entries = await getPlaylistEntries(token, req.playlistId);
  // Local files can't be added by apps, and removed/unavailable rows have no URI: both are skipped.
  const uris = entries.filter((e) => !e.isLocal && e.uri).map((e) => e.uri!);
  const skipped = entries.length - uris.length;

  if (uris.length === 0) throw new ShuffleRefused("This playlist has no shufflable tracks.");

  const shuffled = shuffle(uris, req.seed);
  let targetId: string;

  await ensureSchedule(req.userId, req.playlistId, req.playlistName);
  const existing = (await getSchedule(req.userId, req.playlistId))?.target_playlist_id;
  // If the user deleted (unfollowed) the copy, make a fresh one instead of writing into the void.
  const stillThere = existing && (await getMyPlaylists(token)).some((p) => p.id === existing);
  if (stillThere) {
    targetId = existing;
    // Keep the copy's name in sync if the original was renamed.
    await updatePlaylistDetails(token, targetId, {
      name: copyName(req.playlistName),
      description: description(req.playlistName, req.seed),
    });
  } else {
    targetId = (await createPlaylist(token, copyName(req.playlistName), description(req.playlistName, req.seed))).id;
    await setTargetPlaylist(req.userId, req.playlistId, targetId);
  }

  // Hard guarantee: never overwrite the original.
  if (targetId === req.playlistId) throw new Error("Refusing to write to the original playlist.");

  await replacePlaylistItems(token, targetId, shuffled);
  return { trackCount: shuffled.length, skipped, targetPlaylistId: targetId, seed: req.seed };
}

/** runShuffle + bookkeeping (history row, schedule status). Never throws. */
export async function runAndRecord(
  req: ShuffleRequest,
): Promise<{ ok: true; result: ShuffleResult } | { ok: false; error: string; quota?: boolean }> {
  try {
    const result = await runShuffle(req);
    await logRun(req.userId, { ...base(req), track_count: result.trackCount, status: "ok" });
    if (req.trigger === "daily") await markScheduleRun(req.userId, req.playlistId, todayUtc(), req.seed, "ok");
    return { ok: true, result };
  } catch (e) {
    const error = e instanceof Error ? e.message : String(e);
    // Quota errors aren't the playlist's fault: don't burn today's daily run or clutter history.
    if (e instanceof QuotaExceeded) return { ok: false, error, quota: true };
    await logRun(req.userId, { ...base(req), track_count: 0, status: `error: ${error}` }).catch(() => {});
    if (req.trigger === "daily") await markScheduleRun(req.userId, req.playlistId, todayUtc(), req.seed, `error: ${error}`).catch(() => {});
    return { ok: false, error };
  }
}

const base = (r: ShuffleRequest) => ({
  playlist_id: r.playlistId,
  playlist_name: r.playlistName,
  seed: r.seed,
  trigger: r.trigger,
});
