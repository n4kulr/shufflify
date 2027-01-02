import { after, NextResponse, type NextRequest } from "next/server";
import { setUserTz } from "@/lib/db";
import { clearSession, getSessionUser } from "@/lib/session";
import { newSeed } from "@/lib/shuffle";
import { runAndRecord, runInPlaceAndRecord, type OnProgress } from "@/lib/shuffler";

export const maxDuration = 60;
/** An in-place shuffle makes moves for this long per request, then the browser asks again to carry on. */
const IN_PLACE_BUDGET_MS = 25_000;

export async function POST(req: NextRequest) {
  // A valid cookie isn't enough: the account may be gone (e.g. "delete my data" in another tab).
  const user = await getSessionUser();
  if (!user) {
    await clearSession();
    return NextResponse.json({ error: "Your session ended. Log in again." }, { status: 401 });
  }
  const userId = user.id;

  const body = await req.json().catch(() => null);
  const playlistId = typeof body?.playlistId === "string" ? body.playlistId : "";
  const playlistName = typeof body?.playlistName === "string" ? body.playlistName.slice(0, 200) : "";
  const seed = typeof body?.seed === "string" && body.seed.trim() ? body.seed.trim().slice(0, 64) : newSeed();
  if (!/^[A-Za-z0-9]{10,40}$/.test(playlistId) || !playlistName)
    return NextResponse.json({ error: "Bad request" }, { status: 400 });

  // Remember their time zone, so "last shuffled" in a copy's description (daily runs too) is their local time.
  const tz = typeof body?.tz === "string" ? body.tz.slice(0, 64) : "";
  if (tz && tz !== user.tz && isTimeZone(tz)) await setUserTz(userId, tz).catch(() => {});

  // Asked for as NDJSON, the answer says how far along it is while it works.
  const respond = req.headers.get("accept")?.includes("application/x-ndjson") ? stream : plain;

  if (body?.mode === "inplace") {
    const step = Number.isInteger(body.step) && body.step >= 0 ? body.step : 0;
    const snapshot = typeof body.snapshot === "string" ? body.snapshot : undefined;
    const total = Number.isInteger(body.total) ? body.total : undefined;
    return respond((onProgress) =>
      runInPlaceAndRecord({ userId, playlistId, playlistName, seed, step, snapshot, total, onProgress }, IN_PLACE_BUDGET_MS),
    );
  }

  const replay = typeof body?.seed === "string" && !!body.seed.trim();
  return respond((onProgress) => runAndRecord({ userId, playlistId, playlistName, seed, trigger: "manual", replay, onProgress }));
}

type Run = (onProgress?: OnProgress) => Promise<{ ok: true; result: object } | { ok: false; error: string }>;

async function plain(run: Run) {
  const out = await run();
  return out.ok ? NextResponse.json(out.result) : NextResponse.json({ error: out.error }, { status: 422 });
}

/**
 * One JSON object per line: `{progress: 0–1}` as it goes, then `{result}` or `{error}`. If the visitor
 * closes the tab the lines go nowhere, but the shuffle still runs to its end (`after` keeps the function up).
 */
function stream(run: Run) {
  const encoder = new TextEncoder();
  const lines = new ReadableStream<Uint8Array>({
    start(controller) {
      const send = (line: object) => {
        try {
          controller.enqueue(encoder.encode(`${JSON.stringify(line)}\n`));
        } catch {} // nobody is listening any more
      };
      send({ progress: 0 });
      let last = 0;
      const work = run((fraction) => {
        const progress = Math.floor(fraction * 100) / 100;
        if (progress > last) send({ progress: (last = progress) });
      })
        .then((out) => send(out.ok ? { result: out.result } : { error: out.error }))
        .catch(() => send({ error: "Shuffle failed." }))
        .finally(() => {
          try {
            controller.close();
          } catch {}
        });
      after(() => work);
    },
  });
  return new Response(lines, {
    headers: { "Content-Type": "application/x-ndjson; charset=utf-8", "Cache-Control": "no-store, no-transform", "X-Content-Type-Options": "nosniff" },
  });
}

function isTimeZone(tz: string) {
  try {
    new Intl.DateTimeFormat("en", { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}
