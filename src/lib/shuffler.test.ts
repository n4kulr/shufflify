import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { beforeAll, describe, expect, it, vi } from "vitest";

// Fresh on-disk DB + config before any module reads env().
const dir = mkdtempSync(path.join(tmpdir(), "truffle-test-"));
Object.assign(process.env, {
  SPOTIFY_CLIENT_ID: "cid",
  SPOTIFY_CLIENT_SECRET: "csecret",
  APP_URL: "http://127.0.0.1:3000",
  APP_SECRET: "x".repeat(40),
  DATABASE_URL: `file:${path.join(dir, "t.db")}`,
});

const { encrypt } = await import("./crypto");
const db = await import("./db");
const { runAndRecord, runInPlaceAndRecord } = await import("./shuffler");
const { applyMoves, inPlaceMoves, shuffle } = await import("./shuffle");
const { plainDescription, syncAutoNote, withNote } = await import("./shuffler");
const sharp = (await import("sharp")).default;
const COVER_URL = "https://i.scdn.co/image/srccover";
const COVER_PNG = await sharp({ create: { width: 64, height: 64, channels: 3, background: "#e8d9b0" } }).png().toBuffer();

const SRC = "srcPlaylist0000000000";
const N = 237;
const uris = Array.from({ length: N }, (_, i) => `spotify:track:t${String(i).padStart(21, "0")}`);

/** Minimal fake of the Spotify endpoints Truffle touches. */
function fakeSpotify(
  opts: {
    localFiles?: number;
    extra?: { id: string; name: string; uris: string[] }[];
    src?: { description?: string; cover?: boolean };
    /** Each track's artist ID, as Spotify sends it on the row. */
    artist?: (uri: string) => string;
    /** What /me/player says: the last plays (newest first) and what's playing now (null: nothing, 204). */
    player?: { recent?: { uri: string; context?: string; at?: number }[]; now?: { uri: string; context?: string; playing?: boolean } | null };
  } = {},
) {
  const playlists: Record<string, string[]> = { [SRC]: [...uris] };
  const mine: { id: string; name: string; owner: { id: string }; collaborative: boolean; items: { total: number }; images?: { url: string }[] }[] = [
    { id: SRC, name: "Src", owner: { id: "u1" }, collaborative: false, items: { total: N }, ...(opts.src?.cover && { images: [{ url: COVER_URL }] }) },
  ];
  for (const e of opts.extra ?? []) {
    playlists[e.id] = [...e.uris];
    mine.push({ id: e.id, name: e.name, owner: { id: "u1" }, collaborative: false, items: { total: e.uris.length } });
  }
  const details: Record<string, { name?: string; description?: string }> = {};
  if (opts.src?.description !== undefined) details[SRC] = { description: opts.src.description };
  const calls: string[] = [];
  const created: { id: string; name: string }[] = [];
  const covers: Record<string, string> = {};
  const snapshots: Record<string, number> = {};
  const snap = (id: string) => `snap-${id}-${snapshots[id] ?? 0}`;

  const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

  vi.stubGlobal("fetch", async (input: string, init?: RequestInit) => {
    const url = new URL(input);
    const method = init?.method ?? "GET";
    if (input === COVER_URL) return new Response(new Uint8Array(COVER_PNG), { status: 200 });
    calls.push(`${method} ${url.pathname}`);
    const cover = url.pathname.match(/^\/v1\/playlists\/(\w+)\/images$/);
    if (cover && method === "PUT") {
      expect(new Headers(init?.headers).get("content-type")).toBe("image/jpeg");
      covers[cover[1]] = String(init!.body);
      return new Response(null, { status: 202 });
    }
    const body = init?.body ? JSON.parse(String(init.body)) : undefined;

    if (url.pathname === "/v1/me/player/recently-played") {
      const recent = opts.player?.recent ?? [];
      return json({
        items: recent.map((p) => ({ track: { uri: p.uri }, played_at: new Date(p.at ?? Date.now()).toISOString(), context: p.context ? { uri: p.context } : null })),
      });
    }
    if (url.pathname === "/v1/me/player/currently-playing") {
      const now = opts.player?.now;
      if (!now) return new Response(null, { status: 204 });
      return json({ is_playing: now.playing ?? true, item: { uri: now.uri }, context: now.context ? { uri: now.context } : null });
    }
    if (url.pathname === "/v1/me/playlists" && method === "GET") return json({ items: mine, next: null, total: mine.length });
    if (url.pathname === "/v1/me/playlists" && method === "POST") {
      const id = `copy${created.length + 1}`.padEnd(22, "0");
      created.push({ id, name: body.name });
      playlists[id] = [];
      mine.push({ id, name: body.name, owner: { id: "u1" }, collaborative: false, items: { total: 0 } });
      return json({ id }, 201);
    }
    const m = url.pathname.match(/^\/v1\/playlists\/(\w+)(\/items)?$/);
    if (m) {
      const [, id, items] = m;
      if (!items) {
        if (method === "GET") {
          const p = mine.find((x) => x.id === id)!;
          return json({ ...p, ...details[id], items: { total: playlists[id].length }, snapshot_id: snap(id) });
        }
        details[id] = { ...details[id], ...body }; // PUT details
        return json({});
      }
      if (method === "GET") {
        const offset = Number(url.searchParams.get("offset") ?? 0);
        const limit = Number(url.searchParams.get("limit"));
        const rows = playlists[id].slice(offset, offset + limit).map((uri, i) =>
          i + offset < (opts.localFiles ?? 0)
            ? { is_local: true, item: { uri: "spotify:local:a:b:c:1", is_local: true }, track: true }
            : { is_local: false, item: { uri, ...(opts.artist && { artists: [{ id: opts.artist(uri) }] }) }, track: true },
        );
        const next = offset + limit < playlists[id].length ? `https://api.spotify.com/v1/playlists/${id}/items?offset=${offset + limit}&limit=${limit}` : null;
        return json({ items: rows, next, total: playlists[id].length });
      }
      if (method === "PUT" && "range_start" in body) {
        // A move: Spotify keeps the moved row (and its date added), so the fake moves it too.
        expect(body.range_length).toBe(1);
        expect(body.snapshot_id).toBe(snap(id));
        const rows = playlists[id];
        const [row] = rows.splice(body.range_start, 1);
        rows.splice(body.insert_before > body.range_start ? body.insert_before - 1 : body.insert_before, 0, row);
        snapshots[id] = (snapshots[id] ?? 0) + 1;
        return json({ snapshot_id: snap(id) });
      }
      expect(body.uris.length).toBeLessThanOrEqual(100);
      if (method === "PUT") playlists[id] = [...body.uris];
      if (method === "POST") playlists[id].push(...body.uris);
      return json({ snapshot_id: "s" }, 201);
    }
    throw new Error(`unexpected ${method} ${url}`);
  });

  return { playlists, calls, created, details, covers, snapshots };
}

beforeAll(async () => {
  await db.upsertUser({
    id: "u1",
    display_name: "Test",
    refresh_token_enc: encrypt("refresh"),
    access_token: "access",
    access_expires_at: Date.now() + 3600_000,
  });
});

describe("runAndRecord", () => {
  it("writes the seeded order to a copy, then reuses that copy", async () => {
    const sp = fakeSpotify();
    const req = { userId: "u1", playlistId: SRC, playlistName: "Src", seed: "abcd-efgh", trigger: "manual" as const };

    const first = await runAndRecord(req);
    expect(first.ok).toBe(true);
    if (!first.ok) return;
    const copyId = first.result.targetPlaylistId;
    expect(copyId).not.toBe(SRC);
    expect(sp.playlists[copyId]).toEqual(shuffle(uris, "abcd-efgh"));
    expect(sp.playlists[SRC]).toEqual(uris); // original untouched
    expect(sp.created[0].name).toBe("🔀 Src");
    expect(first.result.cover).toBe("set");
    expect(Buffer.from(sp.covers[copyId], "base64").subarray(0, 2)).toEqual(Buffer.from([0xff, 0xd8])); // a JPEG
    expect(sp.covers[SRC]).toBeUndefined();

    const second = await runAndRecord({ ...req, seed: "zzzz-zzzz" });
    expect(second.ok && second.result.targetPlaylistId).toBe(copyId);
    expect(sp.playlists[copyId]).toEqual(shuffle(uris, "zzzz-zzzz"));
    expect(sp.calls.filter((c) => c === "POST /v1/me/playlists")).toHaveLength(1);
    // Nothing but reads ever hit the original playlist.
    expect(sp.calls.filter((c) => c.includes(SRC) && !c.startsWith("GET"))).toEqual([]);
    expect((await db.recentRuns("u1")).map((r) => r.seed)).toEqual(["zzzz-zzzz", "abcd-efgh"]);
  });

  it("reports how far it has got, only ever forwards, and nothing listening can break it", async () => {
    fakeSpotify();
    const seen: number[] = [];
    const req = { userId: "u1", playlistId: SRC, playlistName: "Src", seed: "p", trigger: "manual" as const };
    await runAndRecord({ ...req, onProgress: (f) => seen.push(f) });
    expect(seen).toHaveLength(6); // 237 songs: three pages read, three written
    expect(seen).toEqual([...seen].sort((a, b) => a - b));
    expect(seen[0]).toBeGreaterThan(0);
    expect(seen[5]).toBeCloseTo(0.92);

    const sp = fakeSpotify();
    const r = await runAndRecord({ ...req, onProgress: () => { throw new Error("tab closed"); } });
    expect(r.ok && sp.playlists[r.result.targetPlaylistId]).toEqual(shuffle(uris, "p"));
  });

  it("skips local files in the copy and leaves the original alone", async () => {
    const sp = fakeSpotify({ localFiles: 3 });
    const r = await runAndRecord({ userId: "u1", playlistId: SRC, playlistName: "Src", seed: "s", trigger: "manual" });
    expect(r.ok && r.result.trackCount).toBe(N - 3);
    expect(r.ok && r.result.skipped).toBe(3);
    expect(sp.playlists[SRC]).toEqual(uris);
  });

  it("a schedule repeats only after its interval has passed", async () => {
    const now = Date.now();
    const hoursAgo = (n: number) => now - n * 3600e3;
    await db.upsertUser({ id: "iv", display_name: "iv", refresh_token_enc: encrypt("r"), access_token: "t", access_expires_at: Date.now() + 3600e3 });
    await db.upsertSchedule("iv", "weeklyplaylist", "W", true, 3);
    const mine = async () => (await db.dueSchedules(now, 100)).filter((s) => s.user_id === "iv");
    expect(await mine()).toHaveLength(1); // never run: due now
    await db.markScheduleRun("iv", "weeklyplaylist", hoursAgo(1), "s", "ok");
    expect(await mine()).toHaveLength(0); // 1 hour into 3
    await db.markScheduleRun("iv", "weeklyplaylist", hoursAgo(2.9), "s", "ok");
    expect(await mine()).toHaveLength(1); // close enough: the hourly trigger can be a few minutes off
    await db.markScheduleRun("iv", "weeklyplaylist", hoursAgo(3), "s", "ok");
    expect(await mine()).toHaveLength(1);
    await db.upsertSchedule("iv", "weeklyplaylist", "W", true); // toggling keeps the interval
    expect((await db.getSchedule("iv", "weeklyplaylist"))?.interval_hours).toBe(3);
    await db.upsertSchedule("iv", "weeklyplaylist", "W", false); // don't leave it due for the next test
  });

  it("daily runs mark the schedule done for today", async () => {
    fakeSpotify();
    await db.upsertSchedule("u1", SRC, "Src", true);
    expect(await db.dueSchedules(Date.now(), 10)).toHaveLength(1);
    const r = await runAndRecord({ userId: "u1", playlistId: SRC, playlistName: "Src", seed: "day1", trigger: "daily" });
    expect(r.ok).toBe(true);
    expect(await db.dueSchedules(Date.now(), 10)).toHaveLength(0);
  });
});

describe("spread out artists", () => {
  // 237 tracks by 5 artists, one of them on about a third of the playlist.
  const artist = (uri: string) => {
    const n = Number(uri.slice(-5));
    return n % 3 === 0 ? "big" : `a${n % 4}`;
  };
  const neighbours = (list: string[]) => list.slice(1).filter((u, i) => artist(u) === artist(list[i])).length;

  it("is off by default, and once on keeps the copy's same-artist songs apart, manual and automatic runs alike", async () => {
    const sp = fakeSpotify({ artist });
    const req = { userId: "u2", playlistId: SRC, playlistName: "Src", seed: "spread-1", trigger: "manual" as const };
    await db.upsertUser({ id: "u2", display_name: "T2", refresh_token_enc: encrypt("r"), access_token: "access", access_expires_at: Date.now() + 3600_000 });

    const plain = await runAndRecord(req);
    if (!plain.ok) throw new Error(plain.error);
    const copyId = plain.result.targetPlaylistId;
    expect(sp.playlists[copyId]).toEqual(shuffle(uris, "spread-1"));
    expect(neighbours(sp.playlists[copyId])).toBeGreaterThan(0);

    // Set from the copy, it belongs to the original, like auto reshuffle.
    const { resolveSource } = await import("./shuffler");
    const src = await resolveSource("u2", copyId, "🔀 Src");
    await db.setScheduleOption("u2", src.playlistId, src.playlistName, "spread_artists", true);

    expect((await runAndRecord(req)).ok).toBe(true);
    const spread = sp.playlists[copyId];
    expect(neighbours(spread)).toBe(0);
    expect([...spread].sort()).toEqual([...uris].sort());
    expect(sp.playlists[SRC]).toEqual(uris);

    // Same seed, same order; and the daily job honours it too.
    expect((await runAndRecord(req)).ok).toBe(true);
    expect(sp.playlists[copyId]).toEqual(spread);
    expect((await runAndRecord({ ...req, seed: "spread-2", trigger: "daily" })).ok).toBe(true);
    expect(neighbours(sp.playlists[copyId])).toBe(0);
  });

  it("switched on for a leftover copy, it carries over when the original adopts that copy", async () => {
    const src = "spreadSrc000000000000";
    const leftover = "spreadLeft00000000000";
    const sp = fakeSpotify({ artist, extra: [{ id: src, name: "Spread", uris }, { id: leftover, name: "🔀 Spread", uris: uris.slice(0, 3) }] });
    await db.setScheduleOption("u1", leftover, "🔀 Spread", "spread_artists", true);

    const r = await runAndRecord({ userId: "u1", playlistId: src, playlistName: "Spread", seed: "adopt", trigger: "manual" });
    expect(r.ok && r.result.targetPlaylistId).toBe(leftover);
    expect(neighbours(sp.playlists[leftover])).toBe(0);
    expect((await db.getSchedule("u1", src))?.spread_artists).toBe(1);
  });
});

describe("recently heard last", () => {
  const LISTEN = "playlist-read-private user-read-currently-playing user-read-recently-played";
  let n = 0;
  /** A fresh user whose Src already has a copy (shuffled with "first"), with the option on. */
  async function setUp(scopes = LISTEN) {
    const userId = `h${++n}`;
    await db.upsertUser({ id: userId, display_name: "H", refresh_token_enc: encrypt("r"), access_token: "access", access_expires_at: Date.now() + 3600_000, scopes });
    const sp = fakeSpotify();
    const first = await runAndRecord({ userId, playlistId: SRC, playlistName: "Src", seed: "first", trigger: "manual" });
    if (!first.ok) throw new Error(first.error);
    await db.setScheduleOption(userId, SRC, "Src", "skip_heard", true);
    return { userId, sp, copyId: first.result.targetPlaylistId, req: { userId, playlistId: SRC, playlistName: "Src", seed: "second", trigger: "manual" as const } };
  }
  const reopen = (sp: ReturnType<typeof fakeSpotify>, player: NonNullable<Parameters<typeof fakeSpotify>[0]>["player"]) => {
    const copies = Object.entries(sp.playlists).filter(([id]) => id !== SRC);
    const next = fakeSpotify({ player, extra: copies.map(([id, u]) => ({ id, name: "🔀 Src", uris: u })) });
    return next;
  };

  it("puts everything up to the furthest song reached in the copy, plus other recent plays, at the end", async () => {
    const { sp, copyId, req } = await setUp();
    const before = sp.playlists[copyId];
    const elsewhere = uris.find((u) => before.indexOf(u) > 100)!;
    const sp2 = reopen(sp, {
      recent: [{ uri: before[20], context: `spotify:playlist:${copyId}` }, { uri: elsewhere, context: "spotify:album:x" }, { uri: before[5], context: `spotify:playlist:${copyId}` }],
      now: null,
    });
    expect((await runAndRecord(req)).ok).toBe(true);
    const heard = new Set([...before.slice(0, 21), elsewhere]);
    const after = sp2.playlists[copyId];
    expect(after.slice(-heard.size).every((u) => heard.has(u))).toBe(true);
    expect(after.slice(0, -heard.size).some((u) => heard.has(u))).toBe(false);
    // Each group stays in the seed's order.
    const plain = shuffle(uris, "second");
    expect(after).toEqual([...plain.filter((u) => !heard.has(u)), ...plain.filter((u) => heard.has(u))]);
  });

  it("plays from before the last shuffle don't say how far they got; the older playlist URI form still counts", async () => {
    const { sp, copyId, req } = await setUp();
    const before = sp.playlists[copyId];
    // Heard at index 200 of some earlier order, before this copy was last shuffled: only that song counts.
    let sp2 = reopen(sp, { recent: [{ uri: before[200], context: `spotify:playlist:${copyId}`, at: Date.now() - 86_400_000 }], now: null });
    await runAndRecord(req);
    expect(sp2.playlists[copyId].slice(0, -1)).not.toContain(before[200]);
    expect(sp2.playlists[copyId].at(-1)).toBe(before[200]);

    const now = sp2.playlists[copyId];
    sp2 = reopen(sp2, { recent: [{ uri: now[9], context: `spotify:user:h:playlist:${copyId}` }], now: null });
    await runAndRecord({ ...req, seed: "third" });
    expect(new Set(sp2.playlists[copyId].slice(-10))).toEqual(new Set(now.slice(0, 10)));
  });

  it("with spread out artists too, spreading never brings a heard song forward", async () => {
    const userId = "h-spread";
    await db.upsertUser({ id: userId, display_name: "H", refresh_token_enc: encrypt("r"), access_token: "access", access_expires_at: Date.now() + 3600_000, scopes: LISTEN });
    // Unheard songs are nearly all one artist, so spreading them would love to borrow heard ones.
    const artist = (u: string) => (Number(u.slice(-5)) < 200 ? "big" : `a${u.slice(-5)}`);
    const heardSongs = uris.filter((u) => Number(u.slice(-5)) >= 200);
    const sp = fakeSpotify({ artist, player: { recent: heardSongs.map((uri) => ({ uri })), now: null } });
    await db.setScheduleOption(userId, SRC, "Src", "spread_artists", true);
    await db.setScheduleOption(userId, SRC, "Src", "skip_heard", true);
    const r = await runAndRecord({ userId, playlistId: SRC, playlistName: "Src", seed: "s", trigger: "manual" });
    if (!r.ok) throw new Error(r.error);
    const out = sp.playlists[r.result.targetPlaylistId];
    expect(new Set(out.slice(-heardSongs.length))).toEqual(new Set(heardSongs));
  });

  it("a player error just means nothing counts as heard, but a used-up quota stops the run", async () => {
    const { sp, copyId, req } = await setUp();
    const sp2 = reopen(sp, { now: null });
    const real = globalThis.fetch;
    const failWith = (status: number, reason?: string) =>
      vi.stubGlobal("fetch", async (input: string, init?: RequestInit) =>
        input.includes("/me/player/")
          ? new Response(JSON.stringify({ error: { status, message: "no", ...(reason && { reason }) } }), { status })
          : real(input, init),
      );
    failWith(403);
    expect((await runAndRecord(req)).ok).toBe(true);
    expect(sp2.playlists[copyId]).toEqual(shuffle(uris, "second"));
    failWith(429, "QUOTA_EXCEEDED");
    expect(await runAndRecord({ ...req, seed: "third" })).toMatchObject({ ok: false, quota: true });
    expect(sp2.playlists[copyId]).toEqual(shuffle(uris, "second"));
  });

  it("does nothing without the listening permissions, when replaying a seed, or when switched off", async () => {
    const player = { recent: [{ uri: uris[0] }], now: null };
    const noScope = await setUp("playlist-read-private");
    let sp2 = reopen(noScope.sp, player);
    await runAndRecord(noScope.req);
    expect(sp2.playlists[noScope.copyId]).toEqual(shuffle(uris, "second"));

    const replay = await setUp();
    sp2 = reopen(replay.sp, player);
    await runAndRecord({ ...replay.req, replay: true });
    expect(sp2.playlists[replay.copyId]).toEqual(shuffle(uris, "second"));

    const off = await setUp();
    await db.setScheduleOption(off.userId, SRC, "Src", "skip_heard", false);
    sp2 = reopen(off.sp, player);
    await runAndRecord(off.req);
    expect(sp2.playlists[off.copyId]).toEqual(shuffle(uris, "second"));
  });

  it("an automatic reshuffle waits while the copy is playing, for up to 3 hours past due", async () => {
    const { userId, sp, copyId, req } = await setUp();
    await db.upsertSchedule(userId, SRC, "Src", true, 24);
    const before = [...sp.playlists[copyId]];
    const playing = { now: { uri: before[3], context: `spotify:playlist:${copyId}` } };
    const daily = { ...req, trigger: "daily" as const };

    // Due an hour ago: it waits, and nothing is written, logged or marked.
    await db.markScheduleRun(userId, SRC, Date.now() - 25 * 3600_000, "old", "ok");
    let sp2 = reopen(sp, playing);
    const waited = await runAndRecord(daily);
    expect(waited).toMatchObject({ ok: false, deferred: true });
    expect(sp2.playlists[copyId]).toEqual(before);
    // Waiting costs two small calls, not a read of the whole copy.
    expect(sp2.calls.filter((c) => c.includes("/items"))).toEqual([]);
    expect((await db.getSchedule(userId, SRC))?.last_seed).toBe("old");

    // Paused doesn't count as playing; and a manual shuffle never waits.
    sp2 = reopen(sp, { now: { ...playing.now, playing: false } });
    expect((await runAndRecord(daily)).ok).toBe(true);
    sp2 = reopen(sp, playing);
    expect((await runAndRecord(req)).ok).toBe(true);

    // More than 3 hours past due: it goes ahead anyway, with what's been heard at the end.
    await db.markScheduleRun(userId, SRC, Date.now() - 28 * 3600_000, "old", "ok");
    const order = [...sp2.playlists[copyId]];
    sp2 = reopen(sp2, { now: { uri: order[3], context: `spotify:playlist:${copyId}` } });
    expect((await runAndRecord(daily)).ok).toBe(true);
    expect(new Set(sp2.playlists[copyId].slice(-4))).toEqual(new Set(order.slice(0, 4)));
  });
});

describe("already-shuffled playlists", () => {
  const creates = (calls: string[]) => calls.filter((c) => c === "POST /v1/me/playlists").length;

  it("picking a known copy reshuffles from the original into that same copy", async () => {
    const sp = fakeSpotify();
    const first = await runAndRecord({ userId: "u1", playlistId: SRC, playlistName: "Src", seed: "one", trigger: "manual" });
    if (!first.ok) throw new Error(first.error);
    const copyId = first.result.targetPlaylistId;

    const again = await runAndRecord({ userId: "u1", playlistId: copyId, playlistName: "🔀 Src", seed: "two", trigger: "manual" });
    expect(again.ok && again.result.targetPlaylistId).toBe(copyId);
    expect(sp.playlists[copyId]).toEqual(shuffle(uris, "two"));
    expect(sp.details[copyId].name).toBe("🔀 Src");
    expect(sp.details[copyId].description).toMatch(/^truly shuffled by truffle\.me\.uk · play with shuffle off! · seed: two · last shuffled: \d\d\/\d\d \d\d:\d\d · auto shuffle: every day$/);
    expect(sp.created.every((c) => c.name === "🔀 Src")).toBe(true);
    expect(sp.playlists[SRC]).toEqual(uris);
  });

  it("an unlinked copy is reshuffled in place and renamed to the new style", async () => {
    const orphan = "orphan000000000000000";
    const songs = uris.slice(0, 40);
    const sp = fakeSpotify({ extra: [{ id: orphan, name: "[shuffled] Old Mix", uris: songs }] });

    const r = await runAndRecord({ userId: "u1", playlistId: orphan, playlistName: "[shuffled] Old Mix", seed: "s1", trigger: "manual" });
    expect(r.ok && r.result.targetPlaylistId).toBe(orphan);
    expect(sp.playlists[orphan]).toEqual(shuffle(songs, "s1"));
    expect(sp.details[orphan].name).toBe("🔀 Old Mix");
    expect(r.ok && r.result.cover).toBe("skipped"); // its cover may already be ours
    expect(creates(sp.calls)).toBe(0);
  });

  it("an unlinked copy takes its cover from the original with the same name", async () => {
    const orphan = "orphanB00000000000000";
    const sp = fakeSpotify({ extra: [{ id: orphan, name: "🔀 Src", uris: uris.slice(0, 30) }] });

    const r = await runAndRecord({ userId: "u1", playlistId: orphan, playlistName: "🔀 Src", seed: "s2", trigger: "manual" });
    expect(r.ok && r.result.targetPlaylistId).toBe(orphan);
    expect(r.ok && r.result.cover).toBe("set");
    expect(Buffer.from(sp.covers[orphan], "base64").subarray(0, 2)).toEqual(Buffer.from([0xff, 0xd8]));
    expect(sp.covers[SRC]).toBeUndefined();
  });

  it("adopts a leftover (old-style) copy instead of making a duplicate", async () => {
    const src = "mixSource000000000000";
    const leftover = "leftover0000000000000";
    const songs = uris.slice(0, 25);
    const sp = fakeSpotify({
      extra: [
        { id: src, name: "Mix", uris: songs },
        { id: leftover, name: "Mix 🔀", uris: songs.slice(0, 3) }, // named the way the previous version did
      ],
    });

    const r = await runAndRecord({ userId: "u1", playlistId: src, playlistName: "Mix", seed: "s2", trigger: "manual" });
    expect(r.ok && r.result.targetPlaylistId).toBe(leftover);
    expect(sp.playlists[leftover]).toEqual(shuffle(songs, "s2"));
    expect(sp.playlists[src]).toEqual(songs);
    expect(creates(sp.calls)).toBe(0);
    expect((await db.getSchedule("u1", src))?.target_playlist_id).toBe(leftover);
    expect(sp.details[leftover].name).toBe("🔀 Mix");
  });

  it("a missing image-upload scope doesn't fail the shuffle", async () => {
    const sp = fakeSpotify();
    const realFetch = globalThis.fetch;
    vi.stubGlobal("fetch", (input: string, init?: RequestInit) =>
      input.endsWith("/images") ? Promise.resolve(new Response(JSON.stringify({ error: { message: "Insufficient client scope" } }), { status: 401 })) : realFetch(input, init),
    );
    const r = await runAndRecord({ userId: "u1", playlistId: SRC, playlistName: "Src", seed: "s3", trigger: "manual" });
    expect(r.ok && r.result.cover).toBe("noscope");
    expect(Object.keys(sp.covers)).toEqual([]);
  });
});

describe("last shuffled time", () => {
  it("is written in the user's time zone, falling back to UTC", async () => {
    const { shuffledAt } = await import("./shuffler");
    const t = new Date("2026-12-16T06:23:00Z");
    expect(shuffledAt(t, "Australia/Sydney")).toBe("16/12 17:23");
    expect(shuffledAt(t, null)).toBe("16/12 06:23");
    expect(shuffledAt(t, "Not/AZone")).toBe("16/12 06:23");
  });
});

describe("in-place shuffle", () => {
  const req = { userId: "u1", playlistId: SRC, playlistName: "Src", seed: "keep", step: 0 };

  it("the moves give every order and are fixed by the seed", () => {
    expect(inPlaceMoves(5, "a")).toEqual(inPlaceMoves(5, "a"));
    const seen = new Set<string>();
    for (let k = 0; k < 2000; k++) seen.add(applyMoves([1, 2, 3, 4], inPlaceMoves(4, `s${k}`)).join(""));
    expect(seen.size).toBe(24);
  });

  it("reorders the playlist itself by moving rows, in batches, never replacing them", async () => {
    const sp = fakeSpotify({ localFiles: 2 });
    let body: Parameters<typeof runInPlaceAndRecord>[0] = req;
    let calls = 0;
    for (;;) {
      calls++;
      const r = await runInPlaceAndRecord(body, 0); // no time budget: one move per call
      if (!r.ok) throw new Error(r.error);
      if (r.result.done) break;
      body = { ...body, step: r.result.step, snapshot: r.result.snapshot, total: r.result.total };
    }
    expect(calls).toBe(N - 1);
    expect(sp.playlists[SRC]).toEqual(applyMoves(uris, inPlaceMoves(N, "keep")));
    expect(sp.playlists[SRC]).not.toEqual(uris);
    // Only moves: no PUT/POST of uris, so dates added (and local files) survive.
    expect(sp.calls.filter((c) => c === "POST /v1/playlists/" + SRC + "/items")).toEqual([]);
    expect(sp.created).toEqual([]);
    expect((await db.recentRuns("u1"))[0]).toMatchObject({ seed: "keep", track_count: N, status: "ok" });
  });

  it("finishes in one call when there is time", async () => {
    const sp = fakeSpotify();
    const seen: number[] = [];
    const r = await runInPlaceAndRecord({ ...req, onProgress: (f) => seen.push(f) }, 60_000);
    expect(r.ok && r.result.done).toBe(true);
    expect(seen).toHaveLength(N - 1); // one per move
    expect(seen.at(-1)).toBe(1);
    expect(sp.playlists[SRC]).toEqual(applyMoves(uris, inPlaceMoves(N, "keep")));
  });

  it("stops if the playlist changed between batches", async () => {
    const sp = fakeSpotify();
    const first = await runInPlaceAndRecord(req, 0);
    if (!first.ok) throw new Error(first.error);
    sp.snapshots[SRC] += 5; // edited in Spotify meanwhile
    const r = await runInPlaceAndRecord({ ...req, step: first.result.step, snapshot: first.result.snapshot, total: first.result.total }, 0);
    expect(r.ok).toBe(false);
    expect(!r.ok && r.error).toMatch(/changed while it was being shuffled/);
  });

  it("refuses Liked Songs and playlists the user can't edit", async () => {
    const other = "otherPlaylist00000000";
    const sp = fakeSpotify({ extra: [{ id: other, name: "Theirs", uris: uris.slice(0, 5) }] });
    const liked = await runInPlaceAndRecord({ ...req, playlistId: "likedsongs" }, 0);
    expect(!liked.ok && liked.error).toMatch(/Liked Songs/);
    const realFetch = globalThis.fetch;
    vi.stubGlobal("fetch", async (input: string, init?: RequestInit) => {
      const res = await realFetch(input, init);
      if (!input.endsWith(`/playlists/${other}`)) return res;
      return new Response(JSON.stringify({ ...(await res.json()), owner: { id: "someone" }, collaborative: false }), { status: 200 });
    });
    const theirs = await runInPlaceAndRecord({ ...req, playlistId: other }, 0);
    expect(!theirs.ok && theirs.error).toMatch(/own/);
    expect(sp.playlists[other]).toEqual(uris.slice(0, 5));
  });

  it("once done, adds Truffle's note after the playlist's own description and a corner icon to its cover", async () => {
    const sp = fakeSpotify({ src: { description: "late night stuff &amp; songs i can&#x27;t skip", cover: true } });
    const r = await runInPlaceAndRecord(req, 60_000);
    expect(r.ok && r.result.done && r.result.cover).toBe("set");
    expect(sp.details[SRC].name).toBeUndefined(); // name left alone
    expect(sp.details[SRC].description).toMatch(/^late night stuff & songs i can't skip · truly shuffled by truffle\.me\.uk · play with shuffle off! · seed: keep · last shuffled: /);
    expect(Buffer.from(sp.covers[SRC], "base64").subarray(0, 2)).toEqual(Buffer.from([0xff, 0xd8]));

    // Again: the note is replaced, not repeated, and the cover doesn't get a second icon.
    delete sp.covers[SRC];
    const again = await runInPlaceAndRecord({ ...req, seed: "twice" }, 60_000);
    expect(again.ok && again.result.cover).toBe("skipped");
    expect(sp.covers[SRC]).toBeUndefined();
    expect(sp.details[SRC].description).toMatch(/^late night stuff & songs i can't skip · truly shuffled by truffle\.me\.uk · .* seed: twice · /);
    expect(sp.details[SRC].description!.match(/truffle\.me\.uk/g)).toHaveLength(1);
  });

  it("a playlist with no description or cover just gets the note", async () => {
    const sp = fakeSpotify();
    const r = await runInPlaceAndRecord(req, 60_000);
    expect(r.ok && r.result.cover).toBe("skipped");
    expect(sp.details[SRC].description).toMatch(/^truly shuffled by truffle\.me\.uk/);
    expect(sp.covers[SRC]).toBeUndefined();
  });

  it("nothing is marked until the last batch", async () => {
    const sp = fakeSpotify({ src: { description: "mine", cover: true } });
    const r = await runInPlaceAndRecord(req, 0);
    expect(r.ok && r.result.done).toBe(false);
    expect(sp.details[SRC].description).toBe("mine");
    expect(sp.covers[SRC]).toBeUndefined();
  });
});

describe("in-place description", () => {
  it("reads Spotify's escaped HTML as plain text", () => {
    expect(plainDescription(`rock &amp; roll &quot;hits&quot; &#x2F; <a href="spotify:playlist:x">more</a> &#39;90s`)).toBe(`rock & roll "hits" / more '90s`);
    expect(plainDescription(null)).toBe("");
  });

  it("keeps the whole thing within Spotify's 300 characters, trimming the owner's text", () => {
    const note = "truly shuffled by truffle.me.uk · seed: x";
    const out = withNote("a".repeat(400), note);
    expect(out.length).toBeLessThanOrEqual(300);
    expect(out.endsWith(` · ${note}`)).toBe(true);
    expect(out).toContain("…");
  });
});

describe("auto shuffle in the description", () => {
  it("appears on automatic runs and follows the switch straight away", async () => {
    const src = "autoSource00000000000";
    const sp = fakeSpotify({ extra: [{ id: src, name: "Auto", uris: uris.slice(0, 5) }] });
    await db.upsertSchedule("u1", src, "Auto", true, 72);
    await syncAutoNote("u1", src); // no copy yet: nothing to write
    expect(sp.calls).toEqual([]);

    await runAndRecord({ userId: "u1", playlistId: src, playlistName: "Auto", seed: "a", trigger: "daily" });
    const copy = (await db.getSchedule("u1", src))!.target_playlist_id!;
    await runAndRecord({ userId: "u1", playlistId: src, playlistName: "Auto", seed: "b", trigger: "daily" });
    const on = sp.details[copy].description!;
    expect(on).toMatch(/seed: b · last shuffled: \d\d\/\d\d \d\d:\d\d · auto shuffle: every 3 days$/);

    await db.upsertSchedule("u1", src, "Auto", true, 24);
    await syncAutoNote("u1", src);
    expect(sp.details[copy].description).toBe(on.replace("3 days", "day"));

    await db.upsertSchedule("u1", src, "Auto", false);
    await syncAutoNote("u1", src);
    expect(sp.details[copy].description).toBe(on.replace(" · auto shuffle: every 3 days", ""));
    expect(sp.details[src]).toBeUndefined(); // the original is never written to
  });

  it("covers a copy with no known original, and leaves descriptions that aren't Truffle's alone", async () => {
    const orphan = "autoOrphan00000000000";
    const sp = fakeSpotify({ extra: [{ id: orphan, name: "🔀 Lost", uris: uris.slice(0, 5) }] });
    await db.upsertSchedule("u1", orphan, "🔀 Lost", true, 1);
    sp.details[orphan] = { description: "my own words" };
    await syncAutoNote("u1", orphan);
    expect(sp.details[orphan].description).toBe("my own words");
    await runAndRecord({ userId: "u1", playlistId: orphan, playlistName: "🔀 Lost", seed: "c", trigger: "daily" });
    expect(sp.details[orphan].description).toMatch(/ · auto shuffle: every hour$/);
    await db.upsertSchedule("u1", orphan, "🔀 Lost", false);
  });
});
