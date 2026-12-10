import { ensureSchedule, getSchedule, logRun, markScheduleRun, setTargetPlaylist, type Mode } from "./db";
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
  mode: Mode;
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

const copyName = (name: string) => `${name} · Shufflify`;
const description = (name: string, seed: string) =>
  `“${name}”, truly shuffled by Shufflify. Seed: ${seed} (${todayUtc()}). Play with shuffle OFF.`;

/**
 * Read the source playlist, Fisher–Yates shuffle it with `seed`, and write the result either
 * to the user's "<name> · Shufflify" copy (created on demand) or back over the original.
 */
export async function runShuffle(req: ShuffleRequest): Promise<ShuffleResult> {
  const token = await accessTokenFor(req.userId);
  const entries = await getPlaylistEntries(token, req.playlistId);
  const local = entries.filter((e) => e.isLocal).length;
  const uris = entries.filter((e) => !e.isLocal && e.uri).map((e) => e.uri!);
  const skipped = entries.length - uris.length;

  if (uris.length === 0) throw new ShuffleRefused("This playlist has no shufflable tracks.");
  if (req.mode === "inplace" && local > 0)
    throw new ShuffleRefused(
      `This playlist has ${local} local file(s), which Spotify doesn't let apps re-add. Use “separate copy” mode so they aren't lost.`,
    );

  const shuffled = shuffle(uris, req.seed);
  let targetId = req.playlistId;

  if (req.mode === "copy") {
    await ensureSchedule(req.userId, req.playlistId, req.playlistName, req.mode);
    const existing = (await getSchedule(req.userId, req.playlistId))?.target_playlist_id;
    // If the user deleted (unfollowed) our copy, make a fresh one instead of writing into the void.
    const stillThere = existing && (await getMyPlaylists(token)).some((p) => p.id === existing);
    if (stillThere) {
      targetId = existing;
      await updatePlaylistDetails(token, targetId, { description: description(req.playlistName, req.seed) });
    } else {
      targetId = (await createPlaylist(token, copyName(req.playlistName), description(req.playlistName, req.seed))).id;
      await setTargetPlaylist(req.userId, req.playlistId, targetId);
    }
  }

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
  mode: r.mode,
});
