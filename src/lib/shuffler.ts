import { type Schedule, ensureSchedule, getSchedule, getUser, getScheduleByTarget, logRun, markScheduleRun, setTargetPlaylist } from "./db";
import { everyText } from "./interval";
import { badgedCover, LIKED_COVER, shuffledCover } from "./cover";
import { inPlaceMoves, shuffle } from "./shuffle";
import {
  accessTokenFor,
  createPlaylist,
  getMyPlaylists,
  getPlaylist,
  getPlaylistEntries,
  LIKED_ID,
  LIKED_NAME,
  moveItem,
  playlistTotal,
  type OnRows,
  type PlaylistInfo,
  QuotaExceeded,
  replacePlaylistItems,
  SpotifyError,
  updatePlaylistDetails,
  uploadPlaylistCover,
} from "./spotify";

export interface ShuffleRequest {
  userId: string;
  playlistId: string;
  playlistName: string;
  seed: string;
  trigger: "manual" | "daily";
  onProgress?: OnProgress;
}

/** Told how far along a shuffle is, 0–1. Only for show: nothing it does can stop the shuffle. */
export type OnProgress = (fraction: number) => void;

const reporter = (onProgress?: OnProgress) => (from: number, to: number) => (done: number, total: number) => {
  try {
    onProgress?.(from + (to - from) * Math.min(1, total > 0 ? done / total : 1));
  } catch {}
};

export interface ShuffleResult {
  trackCount: number;
  skipped: number;
  targetPlaylistId: string;
  seed: string;
  /** The copy's tinted cover: set, skipped, or not allowed (logged in before covers needed the upload scope). */
  cover: "set" | "skipped" | "noscope" | "failed";
}

export class ShuffleRefused extends Error {}


/**
 * Copies are named "🔀 <original>". Earlier versions used "<original> 🔀" and, before that, a
 * "[shuffled] " prefix; all three are recognised, and an old-style copy is renamed on its next shuffle.
 */
export const COPY_MARK = "🔀 ";
const OLD_SUFFIX = " 🔀";
const LEGACY_PREFIX = "[shuffled] ";
export const copyName = (name: string) => `${COPY_MARK}${baseName(name)}`;
export const isCopyName = (name: string) => name.startsWith(COPY_MARK) || name.startsWith(LEGACY_PREFIX) || name.endsWith(OLD_SUFFIX);
/** "🔀 [shuffled] Mix 🔀" → "Mix". */
export function baseName(name: string) {
  for (;;) {
    if (name.startsWith(COPY_MARK)) name = name.slice(COPY_MARK.length);
    else if (name.startsWith(LEGACY_PREFIX)) name = name.slice(LEGACY_PREFIX.length);
    else if (name.endsWith(OLD_SUFFIX)) name = name.slice(0, -OLD_SUFFIX.length);
    else return name;
  }
}
const SHUFFLED_AT_OPTS: Intl.DateTimeFormatOptions = {
  day: "2-digit",
  month: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
};
const UTC_FORMATTER = new Intl.DateTimeFormat("en-GB", { ...SHUFFLED_AT_OPTS, timeZone: "UTC" });
const TZ_FORMATTERS = new Map<string, Intl.DateTimeFormat>();

function shuffledAtFormatter(tz?: string | null): Intl.DateTimeFormat {
  if (!tz || tz === "UTC") return UTC_FORMATTER;
  let fmt = TZ_FORMATTERS.get(tz);
  if (!fmt) {
    try {
      fmt = new Intl.DateTimeFormat("en-GB", { ...SHUFFLED_AT_OPTS, timeZone: tz });
      if (TZ_FORMATTERS.size < 200) TZ_FORMATTERS.set(tz, fmt);
    } catch {
      return UTC_FORMATTER;
    }
  }
  return fmt;
}

/** "16/12 17:23" in the user's own time zone (UTC if we don't know it, or it's not a real zone). */
export function shuffledAt(now: Date, tz?: string | null) {
  const parts = shuffledAtFormatter(tz).formatToParts(now);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
  return `${get("day")}/${get("month")} ${get("hour")}:${get("minute")}`;
}

type Auto = Pick<Schedule, "enabled" | "interval_hours"> | undefined;
/** A note with its ending set to " · auto shuffle: every day", or with none when auto reshuffle is off. */
export const withAuto = (note: string, s: Auto) =>
  note.replace(/ · auto shuffle: every [^·]*$/, "") + (s?.enabled ? ` · auto shuffle: every ${everyText(s.interval_hours || 24)}` : "");

/**
 * e.g. "truly shuffled by truffle.me.uk · play with shuffle off! · seed: neon-4 · last shuffled: 16/12 17:23
 * · auto shuffle: every day" (Spotify drops line breaks).
 */
const description = (seed: string, tz?: string | null, auto?: Auto) =>
  withAuto(`truly shuffled by truffle.me.uk · play with shuffle off! · seed: ${seed} · last shuffled: ${shuffledAt(new Date(), tz)}`, auto);

const NOTE_START = "truly shuffled by truffle.me.uk";
const DESCRIPTION_MAX = 300; // Spotify's limit

/** Spotify hands descriptions back HTML-escaped, with links as <a> tags; this gives the plain text. */
export function plainDescription(html: string | null | undefined): string {
  return (html ?? "")
    .replace(/<[^>]*>/g, "")
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
    .replace(/&quot;/g, '"')
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&");
}

/**
 * A playlist's own description with Truffle's note after it. An earlier note is replaced, not
 * repeated, and the owner's text is trimmed if both wouldn't fit.
 */
export function withNote(existing: string, note: string): string {
  const at = existing.indexOf(NOTE_START);
  const own = (at >= 0 ? existing.slice(0, at) : existing).replace(/[\s·]+$/, "");
  if (!own) return note;
  const room = DESCRIPTION_MAX - note.length - 3;
  const kept = own.length <= room ? own : `${own.slice(0, Math.max(0, room - 1)).trimEnd()}…`;
  return `${kept} · ${note}`;
}

/** Best-effort: a cover problem never fails the shuffle itself. */
async function setCover(
  token: string,
  playlistId: string,
  sourceImage: string | null,
  make: (image: string | null) => Promise<string> = shuffledCover,
): Promise<ShuffleResult["cover"]> {
  try {
    await uploadPlaylistCover(token, playlistId, await make(sourceImage));
    console.info("cover set", playlistId);
    return "set";
  } catch (e) {
    if (e instanceof SpotifyError && (e.status === 401 || e.status === 403)) {
      console.warn("cover upload not allowed (missing ugc-image-upload scope?)", e.status, e.message);
      return "noscope";
    }
    console.warn("cover upload failed", e);
    return "failed";
  }
}

/**
 * Follow a shuffled copy back to the playlist it was made from, so picking a copy reshuffles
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

async function readShufflable(token: string, playlistId: string, seed: string, onRows: OnRows) {
  const entries = await getPlaylistEntries(token, playlistId, onRows);
  // Local files can't be added by apps, and removed/unavailable rows have no URI: both are skipped.
  const uris = entries.filter((e) => !e.isLocal && e.uri).map((e) => e.uri!);
  if (uris.length === 0) throw new ShuffleRefused("This playlist has no shufflable tracks.");
  return { shuffled: shuffle(uris, seed), skipped: entries.length - uris.length };
}

/**
 * Fisher–Yates shuffle a playlist with `seed` into the user's "🔀 <name>" copy.
 *
 * - An original is only ever read; the result goes to its copy (created on first use).
 * - Picking a known copy reshuffles from its original into that same copy.
 * - Picking a copy Truffle has no record of (e.g. after "delete my data") reshuffles it in place,
 *   rather than creating "🔀 🔀 <name>".
 * - The copy gets the original's cover, darkened, with a shuffle icon on it. That happens on manual
 *   runs and when a copy is first made, not on every daily run. An unlinked copy finds its original
 *   by name for this; with no original, its cover is left alone.
 */
export async function runShuffle(req: ShuffleRequest): Promise<ShuffleResult> {
  // Reading and writing take about as long as each other; the rest is a handful of quick calls and the cover.
  const span = reporter(req.onProgress);
  const reading = span(0.04, 0.45);
  const writing = span(0.5, 0.92);
  const token = await accessTokenFor(req.userId);
  const tz = (await getUser(req.userId))?.tz;
  const src = await resolveSource(req.userId, req.playlistId, req.playlistName);
  const mine = (await getMyPlaylists(token)).filter(Boolean);
  const picked = mine.find((p) => p.id === src.playlistId);

  if (picked && picked.owner.id === req.userId && isCopyName(picked.name)) {
    const { shuffled, skipped } = await readShufflable(token, picked.id, req.seed, reading);
    await updatePlaylistDetails(token, picked.id, {
      name: copyName(picked.name),
      description: description(req.seed, tz, await getSchedule(req.userId, picked.id)),
    });
    await replacePlaylistItems(token, picked.id, shuffled, writing);
    // No record of its original, so find it by name to take the cover from. Never reuse the copy's
    // own image: it may already be one of ours, and dimming it again would stack.
    const base = baseName(picked.name);
    const original = mine.find((p) => p.id !== picked.id && !isCopyName(p.name) && p.name === base);
    let cover: ShuffleResult["cover"] = "skipped";
    if (original) cover = await setCover(token, picked.id, original.images?.[0]?.url ?? null);
    else if (base === LIKED_NAME) cover = await setCover(token, picked.id, LIKED_COVER);
    else console.info("cover skipped: no original named", JSON.stringify(base), "for copy", picked.id);
    return { trackCount: shuffled.length, skipped, targetPlaylistId: picked.id, seed: req.seed, cover };
  }

  const { shuffled, skipped } = await readShufflable(token, src.playlistId, req.seed, reading);
  await ensureSchedule(req.userId, src.playlistId, src.playlistName);
  const schedule = await getSchedule(req.userId, src.playlistId);
  const existing = schedule?.target_playlist_id;
  let targetId: string | undefined;
  let created = false;

  // If the user deleted (unfollowed) the copy, don't write into the void.
  if (existing && mine.some((p) => p.id === existing)) targetId = existing;
  // Otherwise adopt an unclaimed copy left over from before, instead of making a duplicate.
  if (!targetId) {
    for (const p of mine) {
      if (p.id === src.playlistId || p.owner.id !== req.userId || !isCopyName(p.name) || baseName(p.name) !== src.playlistName) continue;
      if (await getScheduleByTarget(req.userId, p.id)) continue;
      targetId = p.id;
      break;
    }
  }

  if (targetId) {
    // Keep the copy's name in sync if the original was renamed.
    await updatePlaylistDetails(token, targetId, {
      name: copyName(src.playlistName),
      description: description(req.seed, tz, schedule),
    });
  } else {
    targetId = (await createPlaylist(token, copyName(src.playlistName), description(req.seed, tz, schedule))).id;
    created = true;
  }
  // Hard guarantee: never overwrite the original.
  if (targetId === src.playlistId) throw new Error("Refusing to write to the original playlist.");
  if (targetId !== existing) await setTargetPlaylist(req.userId, src.playlistId, targetId);

  await replacePlaylistItems(token, targetId, shuffled, writing);
  const sourceImage =
    src.playlistId === LIKED_ID ? LIKED_COVER : (mine.find((p) => p.id === src.playlistId)?.images?.[0]?.url ?? null);
  const cover = req.trigger === "manual" || created ? await setCover(token, targetId, sourceImage) : "skipped";
  return { trackCount: shuffled.length, skipped, targetPlaylistId: targetId, seed: req.seed, cover };
}

/**
 * After auto reshuffle is switched on, off or to another interval: say so in the copy's description
 * now, rather than at its next shuffle. Best-effort. `playlistId` is the schedule's own playlist
 * (see `resolveSource`); one with no copy yet gets it when the copy is made.
 */
export async function syncAutoNote(userId: string, playlistId: string): Promise<void> {
  try {
    const s = await getSchedule(userId, playlistId);
    // A copy Truffle has no original for is scheduled, and reshuffled, as itself.
    const copyId = s?.target_playlist_id ?? (s && isCopyName(s.playlist_name) ? s.playlist_id : null);
    if (!copyId) return;
    const token = await accessTokenFor(userId);
    const old = plainDescription((await getPlaylist(token, copyId)).description);
    const next = withAuto(old, s);
    if (old.includes(NOTE_START) && next !== old) await updatePlaylistDetails(token, copyId, { description: next });
  } catch (e) {
    console.warn("auto shuffle note update failed", e);
  }
}

/** runShuffle + bookkeeping (history row, schedule status). Never throws. */
export async function runAndRecord(
  req: ShuffleRequest,
): Promise<{ ok: true; result: ShuffleResult } | { ok: false; error: string; quota?: boolean }> {
  try {
    const result = await runShuffle(req);
    await logRun(req.userId, { ...base(req), track_count: result.trackCount, status: "ok" });
    if (req.trigger === "daily") await markScheduleRun(req.userId, req.playlistId, Date.now(), req.seed, "ok");
    return { ok: true, result };
  } catch (e) {
    const error = e instanceof Error ? e.message : String(e);
    // Quota errors aren't the playlist's fault: don't burn today's daily run or clutter history.
    if (e instanceof QuotaExceeded) return { ok: false, error, quota: true };
    await logRun(req.userId, { ...base(req), track_count: 0, status: `error: ${error}` }).catch(() => {});
    if (req.trigger === "daily") await markScheduleRun(req.userId, req.playlistId, Date.now(), req.seed, `error: ${error}`).catch(() => {});
    return { ok: false, error };
  }
}

// ── In place ─────────────────────────────────────────────────────────────

export interface InPlaceRequest {
  userId: string;
  playlistId: string;
  playlistName: string;
  seed: string;
  /** How many moves earlier calls already made (0 to start). */
  step: number;
  /** When carrying on: the playlist's snapshot and row count after the last call. */
  snapshot?: string;
  total?: number;
  onProgress?: OnProgress;
}

export interface InPlaceProgress {
  done: boolean;
  step: number;
  /** Moves in the whole shuffle (rows − 1). */
  moves: number;
  /** Once done: whether the playlist's cover got its corner shuffle icon (skipped if it already had one). */
  cover?: ShuffleResult["cover"];
  total: number;
  snapshot: string;
  seed: string;
  playlistId: string;
}

/**
 * Shuffle a playlist where it is, by moving its rows (see `inPlaceMoves`), so every row keeps its
 * "date added". Spotify moves one row per request, so a long playlist takes many calls: this makes
 * moves until `budgetMs` is used up and reports how far it got, and the caller carries on from there.
 * If the playlist was changed in between (its snapshot moved on), it stops rather than scramble it.
 */
export async function shuffleInPlace(req: InPlaceRequest, budgetMs: number): Promise<InPlaceProgress> {
  if (req.playlistId === LIKED_ID) throw new ShuffleRefused("Spotify doesn’t let apps reorder Liked Songs.");
  const started = Date.now();
  const token = await accessTokenFor(req.userId);
  const p = await getPlaylist(token, req.playlistId);
  if (p.owner.id !== req.userId && !p.collaborative)
    throw new ShuffleRefused("Only playlists you own (or collaborative ones) can be shuffled in place.");
  const total = playlistTotal(p);
  if (req.step > 0 && (p.snapshot_id !== req.snapshot || total !== req.total))
    throw new ShuffleRefused("The playlist changed while it was being shuffled, so Truffle stopped part-way. Shuffle it again to mix it fully.");
  if (total < 2) throw new ShuffleRefused("This playlist is too short to shuffle.");

  const moved = reporter(req.onProgress)(0, 1);
  const moves = inPlaceMoves(total, req.seed);
  let snapshot = p.snapshot_id;
  let i = req.step;
  // Always make at least one move, so every call gets somewhere.
  do {
    const j = moves[i];
    if (j !== i) snapshot = (await moveItem(token, p.id, j, i, snapshot)).snapshot_id ?? snapshot;
    i++;
    moved(i, moves.length);
  } while (i < moves.length && Date.now() - started < budgetMs);

  const done = i >= moves.length;
  const cover = done ? await markShuffledInPlace(token, req, p) : undefined;
  return { done, step: i, moves: moves.length, total, snapshot, seed: req.seed, playlistId: p.id, ...(cover && { cover }) };
}

/**
 * After an in-place shuffle: Truffle's note goes after the playlist's own description, and the cover
 * gets a small shuffle icon in its corner. The note doubles as the marker that the icon is already
 * there, so shuffling again updates the note but never stacks a second icon. Best-effort: neither
 * can fail the shuffle.
 */
async function markShuffledInPlace(token: string, req: InPlaceRequest, p: PlaylistInfo): Promise<ShuffleResult["cover"]> {
  const existing = plainDescription(p.description);
  const tz = (await getUser(req.userId))?.tz;
  try {
    await updatePlaylistDetails(token, p.id, { description: withNote(existing, description(req.seed, tz)) });
  } catch (e) {
    console.warn("in-place description update failed", e);
  }
  const image = p.images?.[0]?.url;
  if (existing.includes(NOTE_START) || !image) return "skipped";
  return setCover(token, p.id, image, (img) => badgedCover(img!));
}

/** shuffleInPlace + a history row once it finishes or fails. Never throws. */
export async function runInPlaceAndRecord(
  req: InPlaceRequest,
  budgetMs: number,
): Promise<{ ok: true; result: InPlaceProgress } | { ok: false; error: string; quota?: boolean }> {
  const row = { playlist_id: req.playlistId, playlist_name: req.playlistName, seed: req.seed, trigger: "manual" as const };
  try {
    const result = await shuffleInPlace(req, budgetMs);
    if (result.done) await logRun(req.userId, { ...row, track_count: result.total, status: "ok" });
    return { ok: true, result };
  } catch (e) {
    let error = e instanceof Error ? e.message : String(e);
    if (req.step > 0 && !(e instanceof ShuffleRefused)) error += " The playlist is partly shuffled; shuffle it again to mix it fully.";
    if (e instanceof QuotaExceeded) return { ok: false, error, quota: true };
    await logRun(req.userId, { ...row, track_count: 0, status: `error: ${error}` }).catch(() => {});
    return { ok: false, error };
  }
}

const base = (r: ShuffleRequest) => ({
  playlist_id: r.playlistId,
  playlist_name: r.playlistName,
  seed: r.seed,
  trigger: r.trigger,
});
