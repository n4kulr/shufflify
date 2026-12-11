import { ensureSchedule, getSchedule, getScheduleByTarget, logRun, markScheduleRun, setTargetPlaylist } from "./db";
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

export const COPY_PREFIX = "[shuffled] ";
export const copyName = (name: string) => `${COPY_PREFIX}${name}`;
export const isCopyName = (name: string) => name.startsWith(COPY_PREFIX);
/** "[shuffled] [shuffled] Mix" → "Mix". */
export const baseName = (name: string) => {
  while (isCopyName(name)) name = name.slice(COPY_PREFIX.length);
  return name;
};
const description = (name: string, seed: string) =>
  `“${name}”, truly shuffled by Shufflify. Seed: ${seed} (${todayUtc()}). Play with shuffle OFF.`;

/**
 * Follow a "[shuffled]" copy back to the playlist it was made from, so picking a copy reshuffles
 * from its original instead of making a copy of the copy. Older versions could chain copies, so
 * this follows a few hops. Returns the input unchanged when it isn't a known copy.
 */
export async function resolveSource(userId: string, playlistId: string, playlistName: string) {
  let id = playlistId;
  let name = playlistName;
  for (let hop = 0; hop < 5; hop++) {
    const owner = await getScheduleByTarget(userId, id);
    if (!owner || owner.playlist_id === id) break;
    id = owner.playlist_id;
    name = owner.playlist_name;
  }
  return { playlistId: id, playlistName: name };
}

async function readShufflable(token: string, playlistId: string, seed: string) {
  const entries = await getPlaylistEntries(token, playlistId);
  // Local files can't be added by apps, and removed/unavailable rows have no URI: both are skipped.
  const uris = entries.filter((e) => !e.isLocal && e.uri).map((e) => e.uri!);
  if (uris.length === 0) throw new ShuffleRefused("This playlist has no shufflable tracks.");
  return { shuffled: shuffle(uris, seed), skipped: entries.length - uris.length };
}

/**
 * Fisher–Yates shuffle a playlist with `seed` into the user's "[shuffled] <name>" copy.
 *
 * - An original is only ever read; the result goes to its copy (created on first use).
 * - Picking a known copy reshuffles from its original into that same copy.
 * - Picking a copy Shufflify has no record of (e.g. after "delete my data") reshuffles it in place,
 *   rather than creating "[shuffled] [shuffled] …".
 */
export async function runShuffle(req: ShuffleRequest): Promise<ShuffleResult> {
  const token = await accessTokenFor(req.userId);
  const src = await resolveSource(req.userId, req.playlistId, req.playlistName);
  const mine = (await getMyPlaylists(token)).filter(Boolean);
  const picked = mine.find((p) => p.id === src.playlistId);

  if (picked && picked.owner.id === req.userId && isCopyName(picked.name)) {
    const { shuffled, skipped } = await readShufflable(token, picked.id, req.seed);
    await updatePlaylistDetails(token, picked.id, { description: description(baseName(picked.name), req.seed) });
    await replacePlaylistItems(token, picked.id, shuffled);
    return { trackCount: shuffled.length, skipped, targetPlaylistId: picked.id, seed: req.seed };
  }

  const { shuffled, skipped } = await readShufflable(token, src.playlistId, req.seed);
  await ensureSchedule(req.userId, src.playlistId, src.playlistName);
  const existing = (await getSchedule(req.userId, src.playlistId))?.target_playlist_id;
  let targetId: string | undefined;

  // If the user deleted (unfollowed) the copy, don't write into the void.
  if (existing && mine.some((p) => p.id === existing)) targetId = existing;
  // Otherwise adopt an unclaimed "[shuffled] <name>" left over from before, instead of making a duplicate.
  if (!targetId) {
    for (const p of mine) {
      if (p.id === src.playlistId || p.owner.id !== req.userId || p.name !== copyName(src.playlistName)) continue;
      if (await getScheduleByTarget(req.userId, p.id)) continue;
      targetId = p.id;
      break;
    }
  }

  if (targetId) {
    // Keep the copy's name in sync if the original was renamed.
    await updatePlaylistDetails(token, targetId, {
      name: copyName(src.playlistName),
      description: description(src.playlistName, req.seed),
    });
  } else {
    targetId = (await createPlaylist(token, copyName(src.playlistName), description(src.playlistName, req.seed))).id;
  }
  // Hard guarantee: never overwrite the original.
  if (targetId === src.playlistId) throw new Error("Refusing to write to the original playlist.");
  if (targetId !== existing) await setTargetPlaylist(req.userId, src.playlistId, targetId);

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
