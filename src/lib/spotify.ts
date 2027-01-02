import { decrypt, encrypt } from "./crypto";
import { getUser, saveTokens, type User } from "./db";
import { env, redirectUri } from "./env";

const ACCOUNTS = "https://accounts.spotify.com";
const API = "https://api.spotify.com/v1";

export const SCOPES = [
  "playlist-read-private",
  "playlist-read-collaborative",
  "playlist-modify-private",
  "playlist-modify-public",
  "ugc-image-upload", // the shuffled copy's cover
  "user-library-read", // Liked Songs
];

/** Only asked for once someone turns on "recently heard last" for a playlist, so nobody else has to log in again. */
export const LISTENING_SCOPES = ["user-read-currently-playing", "user-read-recently-played"];
export const hasListening = (granted: string | null) => LISTENING_SCOPES.every((s) => hasScope(granted, s));

/** Liked Songs isn't a playlist in the API; Truffle treats it as one under this made-up id (real ids are 22 chars). */
export const LIKED_ID = "likedsongs";
export const LIKED_NAME = "Liked Songs";
export const hasScope = (granted: string | null, scope: string) => (granted ?? "").split(" ").includes(scope);

export class SpotifyError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

/** The user revoked access or the refresh token expired (Spotify caps them at 6 months); they must log in again. */
export class ReauthRequired extends Error {}

/** Spotify's account-wide quota is used up. Must not be retried until Retry-After passes. */
export class QuotaExceeded extends Error {}

/** Spotify refresh tokens die 180 days after the user's original authorization, regardless of use. */
export const REFRESH_TOKEN_LIFETIME_MS = 180 * 24 * 60 * 60 * 1000;

// ── OAuth ────────────────────────────────────────────────────────────────

/**
 * Spotify caps a Personal-tier app at its owner plus 5 users, so each visitor can bring their own app:
 * `own` is their Client ID plus a PKCE challenge (no secret needed). Without it, Truffle's own app is used.
 */
export function authorizeUrl(state: string, own?: { clientId: string; challenge: string }, listening = false): string {
  const q = new URLSearchParams({
    response_type: "code",
    client_id: own?.clientId ?? env().SPOTIFY_CLIENT_ID,
    scope: [...SCOPES, ...(listening ? LISTENING_SCOPES : [])].join(" "),
    redirect_uri: redirectUri(),
    state,
    ...(own && { code_challenge_method: "S256", code_challenge: own.challenge }),
  });
  return `${ACCOUNTS}/authorize?${q}`;
}

/** A Spotify Client ID: 32 hex characters. */
export const isClientId = (s: string | null | undefined): s is string => !!s && /^[0-9a-f]{32}$/i.test(s);

interface TokenResponse {
  access_token: string;
  refresh_token?: string;
  expires_in: number;
  /** Space-separated scopes actually granted. */
  scope?: string;
}

/** Whether a login granted everything Truffle asks for (older logins predate the cover-upload scope). */
export const hasAllScopes = (granted: string | null) => {
  const have = new Set((granted ?? "").split(" "));
  return SCOPES.every((s) => have.has(s));
};

/** `clientId` set: the user's own app, a PKCE public client (client_id in the body, no secret). */
async function tokenRequest(body: Record<string, string>, clientId?: string | null): Promise<TokenResponse> {
  const headers: Record<string, string> = { "Content-Type": "application/x-www-form-urlencoded" };
  if (clientId) body = { ...body, client_id: clientId };
  else headers.Authorization = `Basic ${Buffer.from(`${env().SPOTIFY_CLIENT_ID}:${env().SPOTIFY_CLIENT_SECRET}`).toString("base64")}`;
  const res = await fetch(`${ACCOUNTS}/api/token`, {
    method: "POST",
    headers,
    body: new URLSearchParams(body),
    cache: "no-store",
  });
  if (!res.ok) {
    const json = await res.json().catch(() => ({}));
    if (json.error === "invalid_grant") throw new ReauthRequired("Spotify access expired or was revoked. Log in to Truffle again.");
    throw new SpotifyError(res.status, json.error_description ?? json.error ?? `token request failed (${res.status})`);
  }
  return (await res.json()) as TokenResponse;
}

export const exchangeCode = (code: string, own?: { clientId: string; verifier: string }) =>
  tokenRequest(
    { grant_type: "authorization_code", code, redirect_uri: redirectUri(), ...(own && { code_verifier: own.verifier }) },
    own?.clientId,
  );

/** A valid access token for the user, refreshing (and persisting any rotated refresh token) if needed. */
export async function accessTokenFor(userOrId: User | string): Promise<string> {
  const user = typeof userOrId === "string" ? await getUser(userOrId) : userOrId;
  if (!user) throw new ReauthRequired("unknown user");
  if (user.access_token && user.access_expires_at > Date.now() + 60_000) return user.access_token;

  const t = await tokenRequest({ grant_type: "refresh_token", refresh_token: decrypt(user.refresh_token_enc) }, user.client_id);
  const expiresAt = Date.now() + t.expires_in * 1000;
  await saveTokens(user.id, t.access_token, expiresAt, t.refresh_token ? encrypt(t.refresh_token) : undefined);
  user.access_token = t.access_token;
  user.access_expires_at = expiresAt;
  return t.access_token;
}

// ── Web API ──────────────────────────────────────────────────────────────

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export async function api<T = unknown>(token: string, method: string, pathOrUrl: string, body?: unknown): Promise<T> {
  const url = pathOrUrl.startsWith("https://") ? pathOrUrl : `${API}${pathOrUrl}`;
  for (let attempt = 0; ; attempt++) {
    const res = await fetch(url, {
      method,
      headers: { Authorization: `Bearer ${token}`, ...(body !== undefined && { "Content-Type": "application/json" }) },
      body: body === undefined ? undefined : JSON.stringify(body),
      cache: "no-store",
    });

    if (res.status === 429) {
      const json = await res.clone().json().catch(() => ({}));
      if (json?.error?.reason === "QUOTA_EXCEEDED")
        throw new QuotaExceeded("Spotify's API quota for this app is used up. Try again later.");
    }
    if ((res.status === 429 || res.status >= 500) && attempt < 4) {
      const retryAfter = Number(res.headers.get("retry-after"));
      await sleep(Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter * 1000 : 500 * 2 ** attempt);
      continue;
    }
    if (!res.ok) {
      const json = await res.json().catch(() => ({}));
      throw new SpotifyError(res.status, json?.error?.message ?? `${method} ${url} failed (${res.status})`);
    }
    return (res.status === 204 ? undefined : await res.json().catch(() => undefined)) as T;
  }
}

interface Page<T> {
  items: T[];
  next: string | null;
  total: number;
}

/** Told how much of a long read or write is done: `done` of `total` rows. */
export type OnRows = (done: number, total: number) => void;

async function paginate<T>(token: string, firstPath: string, onRows?: OnRows): Promise<T[]> {
  const out: T[] = [];
  let next: string | null = firstPath;
  while (next) {
    const page: Page<T> = await api<Page<T>>(token, "GET", next);
    out.push(...page.items);
    onRows?.(out.length, page.total);
    next = page.next;
  }
  return out;
}

export interface Me {
  id: string;
  display_name: string | null;
}

export const getMe = (token: string) => api<Me>(token, "GET", "/me");

export interface Playlist {
  id: string;
  name: string;
  owner: { id: string; display_name?: string | null };
  collaborative: boolean;
  images?: { url: string; width?: number | null }[] | null;
  /** Feb 2026 renamed `tracks` → `items` on simplified playlists; accept either. */
  items?: { total: number } | null;
  tracks?: { total: number } | null;
}

export const getMyPlaylists = (token: string) => paginate<Playlist>(token, "/me/playlists?limit=50");

export const playlistTotal = (p: Playlist) => p.items?.total ?? p.tracks?.total ?? 0;

export interface PlaylistEntry {
  uri: string | null; // null for removed/unavailable rows
  isLocal: boolean;
  /** Artist IDs (none for episodes and local files). */
  artists: string[];
}

type ArtistRef = { id?: string | null } | null;
const artistIds = (artists?: ArtistRef[] | null) => (artists ?? []).flatMap((a) => (a?.id ? [a.id] : []));

/** How many songs the user has liked. */
export const likedTotal = async (token: string) => (await api<{ total: number }>(token, "GET", "/me/tracks?limit=1")).total;

/** Every row of a playlist (or Liked Songs, newest first) in its current order. */
export async function getPlaylistEntries(token: string, playlistId: string, onRows?: OnRows): Promise<PlaylistEntry[]> {
  if (playlistId === LIKED_ID) {
    // Saved tracks still use `track` (the Feb 2026 `item` rename only touched playlist rows).
    type Liked = { track?: { uri?: string; is_local?: boolean; artists?: ArtistRef[] } | null };
    const rows = await paginate<Liked>(token, "/me/tracks?limit=50", onRows);
    return rows.map((r) => ({ uri: r.track?.uri ?? null, isLocal: Boolean(r.track?.is_local), artists: artistIds(r.track?.artists) }));
  }
  type Obj = { uri?: string; is_local?: boolean; artists?: ArtistRef[] } | null;
  // Feb 2026: the row's object moved from `track` to `item` (`track` is deprecated and may be a boolean).
  // `item` is null for removed/unavailable content.
  type Row = { is_local?: boolean; item?: Obj; track?: Obj | boolean };
  const rows = await paginate<Row>(token, `/playlists/${playlistId}/items?limit=100&additional_types=track,episode`, onRows);
  return rows.map((r) => {
    const obj = r.item ?? (typeof r.track === "object" ? r.track : null);
    return { uri: obj?.uri ?? null, isLocal: Boolean(r.is_local || obj?.is_local), artists: artistIds(obj?.artists) };
  });
}

/** Overwrite a playlist's contents with `uris`, in order (100 per request). */
export async function replacePlaylistItems(token: string, playlistId: string, uris: string[], onRows?: OnRows) {
  await api(token, "PUT", `/playlists/${playlistId}/items`, { uris: uris.slice(0, 100) });
  onRows?.(Math.min(100, uris.length), uris.length);
  for (let i = 100; i < uris.length; i += 100) {
    await api(token, "POST", `/playlists/${playlistId}/items`, { uris: uris.slice(i, i + 100) });
    onRows?.(Math.min(i + 100, uris.length), uris.length);
  }
}

export interface PlaylistInfo extends Playlist {
  snapshot_id: string;
  /** HTML-escaped by Spotify (e.g. `&#x27;`), and may hold links as `<a>` tags. */
  description?: string | null;
}

export const getPlaylist = (token: string, playlistId: string) => api<PlaylistInfo>(token, "GET", `/playlists/${playlistId}`);

/**
 * Move one row of a playlist from index `from` to just before index `before`. Unlike replacing the
 * contents, a move keeps the row's "date added" and "added by", and works for local files too.
 */
export const moveItem = (token: string, playlistId: string, from: number, before: number, snapshotId?: string) =>
  api<{ snapshot_id: string }>(token, "PUT", `/playlists/${playlistId}/items`, {
    range_start: from,
    insert_before: before,
    range_length: 1,
    ...(snapshotId && { snapshot_id: snapshotId }),
  });

export const createPlaylist = (token: string, name: string, description: string) =>
  api<{ id: string }>(token, "POST", "/me/playlists", { name, description, public: false });

export const updatePlaylistDetails = (token: string, playlistId: string, details: { name?: string; description?: string }) =>
  api(token, "PUT", `/playlists/${playlistId}`, details);

/** Set a playlist's cover. `jpegBase64` must be a base64 JPEG of at most 256 KB. */
export async function uploadPlaylistCover(token: string, playlistId: string, jpegBase64: string) {
  const res = await fetch(`${API}/playlists/${playlistId}/images`, {
    method: "PUT",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "image/jpeg" },
    body: jpegBase64,
    cache: "no-store",
  });
  if (!res.ok) {
    const json = await res.json().catch(() => ({}));
    throw new SpotifyError(res.status, json?.error?.message ?? `cover upload failed (${res.status})`);
  }
}

export interface Song {
  name: string;
  image: string;
}

/** Up to `max` songs with covers (about 300px) from the first 50 rows of a playlist: distinct covers first, then repeats. */
export async function getSongs(token: string, playlistId: string, max = 16): Promise<Song[]> {
  type Img = { url: string; width?: number | null };
  type Obj = { name?: string; album?: { images?: Img[] }; images?: Img[] } | null;
  type Row = { item?: Obj; track?: Obj | boolean };
  const path = playlistId === LIKED_ID ? "/me/tracks?limit=50" : `/playlists/${playlistId}/items?limit=50&additional_types=track,episode`;
  const page = await api<{ items: Row[] }>(token, "GET", path);
  const songs = new Map<string, Song>();
  const repeats: Song[] = [];
  for (const r of page.items ?? []) {
    const obj = r.item ?? (typeof r.track === "object" ? r.track : null);
    const imgs = obj?.album?.images ?? obj?.images ?? [];
    // Largest first; take the first that's ~300px or smaller, else the smallest there is.
    const pick = imgs.find((i) => (i.width ?? 0) <= 320) ?? imgs[imgs.length - 1];
    if (!pick?.url) continue;
    const song = { name: obj?.name ?? "", image: pick.url };
    if (songs.has(pick.url)) repeats.push(song);
    else songs.set(pick.url, song);
    if (songs.size >= max) break;
  }
  return [...songs.values(), ...repeats].slice(0, max);
}

// ── Listening ────────────────────────────────────────────────────────────

export interface NowPlaying {
  /** e.g. "spotify:playlist:<id>", or null when not playing from a playlist/album/artist. */
  contextUri: string | null;
  uri: string | null;
  playing: boolean;
}

/** What the user is playing right now, or null when nothing is (Spotify answers 204). */
export async function getNowPlaying(token: string): Promise<NowPlaying | null> {
  type Reply = { is_playing?: boolean; context?: { uri?: string } | null; item?: { uri?: string } | null };
  const r = await api<Reply | undefined>(token, "GET", "/me/player/currently-playing?additional_types=track,episode");
  if (!r) return null;
  return { contextUri: r.context?.uri ?? null, uri: r.item?.uri ?? null, playing: !!r.is_playing };
}

export interface Play {
  uri: string;
  contextUri: string | null;
  /** When it was played (ms). */
  playedAt: number;
}

/** The user's last 50 plays, newest first (Spotify's limit). */
export async function getRecentlyPlayed(token: string): Promise<Play[]> {
  type Reply = { items?: { track?: { uri?: string } | null; context?: { uri?: string } | null; played_at?: string }[] };
  const r = await api<Reply | undefined>(token, "GET", "/me/player/recently-played?limit=50");
  return (r?.items ?? []).flatMap((x) =>
    x.track?.uri ? [{ uri: x.track.uri, contextUri: x.context?.uri ?? null, playedAt: Date.parse(x.played_at ?? "") || 0 }] : [],
  );
}
