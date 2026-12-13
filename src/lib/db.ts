import { createClient, type Client } from "@libsql/client";
import { env } from "./env";

export interface User {
  id: string;
  display_name: string;
  refresh_token_enc: string;
  access_token: string | null;
  access_expires_at: number;
  authorized_at: number;
  /** Space-separated scopes Spotify granted at the last login (null for logins before this was stored). */
  scopes: string | null;
  /** The user's own Spotify app (PKCE), or null for Truffle's shared one. */
  client_id: string | null;
}

export interface Schedule {
  user_id: string;
  playlist_id: string;
  playlist_name: string;
  target_playlist_id: string | null;
  enabled: number;
  last_run_date: string | null;
  last_seed: string | null;
  last_status: string | null;
}

export interface Run {
  id: number;
  playlist_id: string;
  playlist_name: string;
  seed: string;
  trigger: "manual" | "daily";
  track_count: number;
  status: string;
  ran_at: number;
}

const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    display_name TEXT NOT NULL,
    refresh_token_enc TEXT NOT NULL,
    access_token TEXT,
    access_expires_at INTEGER NOT NULL DEFAULT 0,
    authorized_at INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS schedules (
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    playlist_id TEXT NOT NULL,
    playlist_name TEXT NOT NULL,
    mode TEXT NOT NULL DEFAULT 'copy', -- legacy: Truffle only writes to copies now
    target_playlist_id TEXT,
    enabled INTEGER NOT NULL DEFAULT 1,
    last_run_date TEXT,
    last_seed TEXT,
    last_status TEXT,
    PRIMARY KEY (user_id, playlist_id)
  )`,
  `CREATE TABLE IF NOT EXISTS runs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    playlist_id TEXT NOT NULL,
    playlist_name TEXT NOT NULL,
    seed TEXT NOT NULL,
    trigger TEXT NOT NULL,
    mode TEXT NOT NULL DEFAULT 'copy', -- legacy
    track_count INTEGER NOT NULL,
    status TEXT NOT NULL,
    ran_at INTEGER NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS runs_user ON runs(user_id, ran_at DESC)`,
];

let client: Client | undefined;
let ready: Promise<void> | undefined;

async function db(): Promise<Client> {
  client ??= createClient({ url: env().DATABASE_URL, authToken: env().DATABASE_AUTH_TOKEN });
  ready ??= client
    .batch(["PRAGMA foreign_keys = ON", ...SCHEMA], "write")
    // Columns added after launch. SQLite has no ADD COLUMN IF NOT EXISTS, so "duplicate column" is expected.
    .then(() => client!.execute("ALTER TABLE users ADD COLUMN scopes TEXT").catch(() => {}))
    .then(() => client!.execute("ALTER TABLE users ADD COLUMN client_id TEXT").catch(() => {}))
    .then(() => undefined);
  await ready;
  return client;
}

async function all<T>(sql: string, args: (string | number | null)[] = []): Promise<T[]> {
  const rs = await (await db()).execute({ sql, args });
  return rs.rows.map((r) => ({ ...r }) as T);
}

async function run(sql: string, args: (string | number | null)[] = []): Promise<void> {
  await (await db()).execute({ sql, args });
}

// ── users ────────────────────────────────────────────────────────────────

/** Called on every login. A login is a fresh authorization, which restarts Spotify's 6-month refresh-token clock. */
export async function upsertUser(
  u: Omit<User, "authorized_at" | "scopes" | "client_id"> & { access_token: string; scopes?: string | null; client_id?: string | null },
) {
  const now = Date.now();
  await run(
    `INSERT INTO users (id, display_name, refresh_token_enc, access_token, access_expires_at, authorized_at, created_at, scopes, client_id)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET display_name = excluded.display_name,
       refresh_token_enc = excluded.refresh_token_enc, authorized_at = excluded.authorized_at,
       access_token = excluded.access_token, access_expires_at = excluded.access_expires_at, scopes = excluded.scopes,
       client_id = excluded.client_id`,
    [u.id, u.display_name, u.refresh_token_enc, u.access_token, u.access_expires_at, now, now, u.scopes ?? null, u.client_id ?? null],
  );
}

export const getUser = async (id: string) => (await all<User>(`SELECT * FROM users WHERE id = ?`, [id]))[0];

export async function saveTokens(id: string, accessToken: string, expiresAt: number, refreshTokenEnc?: string) {
  if (refreshTokenEnc)
    await run(`UPDATE users SET access_token = ?, access_expires_at = ?, refresh_token_enc = ? WHERE id = ?`, [accessToken, expiresAt, refreshTokenEnc, id]);
  else await run(`UPDATE users SET access_token = ?, access_expires_at = ? WHERE id = ?`, [accessToken, expiresAt, id]);
}

export const deleteUser = (id: string) => run(`DELETE FROM users WHERE id = ?`, [id]);

// ── schedules ────────────────────────────────────────────────────────────

export const listSchedules = (userId: string) =>
  all<Schedule>(`SELECT * FROM schedules WHERE user_id = ?`, [userId]);

export const getSchedule = async (userId: string, playlistId: string) =>
  (await all<Schedule>(`SELECT * FROM schedules WHERE user_id = ? AND playlist_id = ?`, [userId, playlistId]))[0];

export async function upsertSchedule(userId: string, playlistId: string, playlistName: string, enabled: boolean) {
  await run(
    `INSERT INTO schedules (user_id, playlist_id, playlist_name, mode, enabled) VALUES (?, ?, ?, 'copy', ?)
     ON CONFLICT(user_id, playlist_id) DO UPDATE SET playlist_name = excluded.playlist_name,
       mode = 'copy', enabled = excluded.enabled`,
    [userId, playlistId, playlistName, enabled ? 1 : 0],
  );
}

/** Create a (disabled) schedule row if none exists, so a manual shuffle remembers its copy. */
export const ensureSchedule = (userId: string, playlistId: string, playlistName: string) =>
  run(`INSERT OR IGNORE INTO schedules (user_id, playlist_id, playlist_name, mode, enabled) VALUES (?, ?, ?, 'copy', 0)`, [userId, playlistId, playlistName]);

/** The schedule whose shuffled copy is `targetId`, if any. */
export const getScheduleByTarget = async (userId: string, targetId: string) =>
  (await all<Schedule>(`SELECT * FROM schedules WHERE user_id = ? AND target_playlist_id = ?`, [userId, targetId]))[0];

export const setTargetPlaylist = (userId: string, playlistId: string, targetId: string) =>
  run(`UPDATE schedules SET target_playlist_id = ? WHERE user_id = ? AND playlist_id = ?`, [targetId, userId, playlistId]);

export const markScheduleRun = (userId: string, playlistId: string, date: string, seed: string, status: string) =>
  run(`UPDATE schedules SET last_run_date = ?, last_seed = ?, last_status = ? WHERE user_id = ? AND playlist_id = ?`, [date, seed, status, userId, playlistId]);

/** Enabled schedules that haven't run on `date` yet. */
export const dueSchedules = (date: string, limit: number) =>
  all<Schedule>(
    `SELECT * FROM schedules WHERE enabled = 1 AND (last_run_date IS NULL OR last_run_date < ?) ORDER BY last_run_date LIMIT ?`,
    [date, limit],
  );

// ── run history ──────────────────────────────────────────────────────────

export const logRun = (userId: string, r: Omit<Run, "id" | "ran_at">) =>
  run(
    `INSERT INTO runs (user_id, playlist_id, playlist_name, seed, trigger, mode, track_count, status, ran_at) VALUES (?, ?, ?, ?, ?, 'copy', ?, ?, ?)`,
    [userId, r.playlist_id, r.playlist_name, r.seed, r.trigger, r.track_count, r.status, Date.now()],
  );

export const recentRuns = (userId: string, limit = 20) =>
  all<Run>(`SELECT * FROM runs WHERE user_id = ? ORDER BY ran_at DESC LIMIT ?`, [userId, limit]);
