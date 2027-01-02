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
  /** IANA time zone from their browser (e.g. "Australia/Sydney"), for times written into playlist descriptions. */
  tz: string | null;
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
  /** Reshuffle every this many hours (24 = daily). */
  interval_hours: number;
  /** When the last automatic run happened (ms). Older rows only have last_run_date. */
  last_run_at: number | null;
  /** 1: keep songs by the same artist apart in this playlist's copy. */
  spread_artists: number;
  /** 1: songs the user just heard go to the end of the copy's next shuffle (needs the listening scopes). */
  skip_heard: number;
  /** When the copy was last written (ms), manual runs too. */
  shuffled_at: number | null;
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
    .then(() => client!.execute("ALTER TABLE users ADD COLUMN tz TEXT").catch(() => {}))
    .then(() => client!.execute("ALTER TABLE schedules ADD COLUMN interval_hours INTEGER NOT NULL DEFAULT 24").catch(() => {}))
    .then(() => client!.execute("ALTER TABLE schedules ADD COLUMN last_run_at INTEGER").catch(() => {}))
    .then(() => client!.execute("ALTER TABLE schedules ADD COLUMN spread_artists INTEGER NOT NULL DEFAULT 0").catch(() => {}))
    .then(() => client!.execute("ALTER TABLE schedules ADD COLUMN skip_heard INTEGER NOT NULL DEFAULT 0").catch(() => {}))
    .then(() => client!.execute("ALTER TABLE schedules ADD COLUMN shuffled_at INTEGER").catch(() => {}))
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
  u: Omit<User, "authorized_at" | "scopes" | "client_id" | "tz"> & { access_token: string; scopes?: string | null; client_id?: string | null },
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

export const setUserTz = (id: string, tz: string) => run(`UPDATE users SET tz = ? WHERE id = ?`, [tz, id]);

export const deleteUser = (id: string) => run(`DELETE FROM users WHERE id = ?`, [id]);

// ── schedules ────────────────────────────────────────────────────────────

export const listSchedules = (userId: string) =>
  all<Schedule>(`SELECT * FROM schedules WHERE user_id = ?`, [userId]);

export const getSchedule = async (userId: string, playlistId: string) =>
  (await all<Schedule>(`SELECT * FROM schedules WHERE user_id = ? AND playlist_id = ?`, [userId, playlistId]))[0];

/** `intervalHours` left out keeps the schedule's current interval. */
export async function upsertSchedule(userId: string, playlistId: string, playlistName: string, enabled: boolean, intervalHours?: number) {
  const every = intervalHours ?? null;
  await run(
    `INSERT INTO schedules (user_id, playlist_id, playlist_name, mode, enabled, interval_hours) VALUES (?, ?, ?, 'copy', ?, COALESCE(?, 24))
     ON CONFLICT(user_id, playlist_id) DO UPDATE SET playlist_name = excluded.playlist_name,
       mode = 'copy', enabled = excluded.enabled, interval_hours = COALESCE(?, schedules.interval_hours)`,
    [userId, playlistId, playlistName, enabled ? 1 : 0, every, every],
  );
}

/** Create a (disabled) schedule row if none exists, so a manual shuffle remembers its copy. */
export const ensureSchedule = (userId: string, playlistId: string, playlistName: string) =>
  run(`INSERT OR IGNORE INTO schedules (user_id, playlist_id, playlist_name, mode, enabled) VALUES (?, ?, ?, 'copy', 0)`, [userId, playlistId, playlistName]);

/** A playlist's on/off shuffle options, stored as columns of its schedule. */
export type ScheduleOption = "spread_artists" | "skip_heard";
const OPTION_COLUMNS: Record<ScheduleOption, string> = { spread_artists: "spread_artists", skip_heard: "skip_heard" };

/** Switch an option on or off, creating the (disabled) schedule row if there isn't one yet. */
export async function setScheduleOption(userId: string, playlistId: string, playlistName: string, option: ScheduleOption, on: boolean) {
  await ensureSchedule(userId, playlistId, playlistName);
  await run(`UPDATE schedules SET ${OPTION_COLUMNS[option]} = ? WHERE user_id = ? AND playlist_id = ?`, [on ? 1 : 0, userId, playlistId]);
}

/** Record that the playlist's copy was just rewritten. No-op for a playlist with no schedule row. */
export const setShuffledAt = (userId: string, playlistId: string, at: number) =>
  run(`UPDATE schedules SET shuffled_at = ? WHERE user_id = ? AND playlist_id = ?`, [at, userId, playlistId]);

/** The schedule whose shuffled copy is `targetId`, if any. */
export const getScheduleByTarget = async (userId: string, targetId: string) =>
  (await all<Schedule>(`SELECT * FROM schedules WHERE user_id = ? AND target_playlist_id = ?`, [userId, targetId]))[0];

export const setTargetPlaylist = (userId: string, playlistId: string, targetId: string) =>
  run(`UPDATE schedules SET target_playlist_id = ? WHERE user_id = ? AND playlist_id = ?`, [targetId, userId, playlistId]);

export const markScheduleRun = (userId: string, playlistId: string, at: number, seed: string, status: string) =>
  run(`UPDATE schedules SET last_run_date = ?, last_run_at = ?, last_seed = ?, last_status = ? WHERE user_id = ? AND playlist_id = ?`, [
    new Date(at).toISOString().slice(0, 10),
    at,
    seed,
    status,
    userId,
    playlistId,
  ]);

/**
 * When a schedule last ran, in ms. Rows from before last_run_at only know the day; the daily job ran at 06:00 UTC.
 * SQL so dueSchedules can use it too.
 */
const LAST_RUN_SQL = `COALESCE(last_run_at, CAST(strftime('%s', last_run_date) AS INTEGER) * 1000 + 6 * 3600000)`;
/** The hourly trigger can land a few minutes early or late; anything due within this counts as due now. */
const SLACK_MS = 10 * 60_000;

/** Enabled schedules due at `now` (ms): never run, or last run at least `interval_hours` ago. */
export const dueSchedules = (now: number, limit: number) =>
  all<Schedule>(
    `SELECT * FROM schedules WHERE enabled = 1
       AND (last_run_date IS NULL OR ${LAST_RUN_SQL} + MAX(interval_hours, 1) * 3600000 <= ?)
     ORDER BY ${LAST_RUN_SQL} LIMIT ?`,
    [now + SLACK_MS, limit],
  );

/** How many schedules are switched on, due or not. */
export const enabledSchedules = async () => (await all<{ n: number }>(`SELECT COUNT(*) AS n FROM schedules WHERE enabled = 1`))[0].n;

/** When a schedule's last run happened (ms), or null if it never ran. */
export const lastRunAt = (s: Schedule) =>
  s.last_run_at ?? (s.last_run_date ? Date.parse(`${s.last_run_date}T06:00:00Z`) : null);

// ── run history ──────────────────────────────────────────────────────────

export const logRun = (userId: string, r: Omit<Run, "id" | "ran_at">) =>
  run(
    `INSERT INTO runs (user_id, playlist_id, playlist_name, seed, trigger, mode, track_count, status, ran_at) VALUES (?, ?, ?, ?, ?, 'copy', ?, ?, ?)`,
    [userId, r.playlist_id, r.playlist_name, r.seed, r.trigger, r.track_count, r.status, Date.now()],
  );

export const recentRuns = (userId: string, limit = 20) =>
  all<Run>(`SELECT * FROM runs WHERE user_id = ? ORDER BY ran_at DESC LIMIT ?`, [userId, limit]);
