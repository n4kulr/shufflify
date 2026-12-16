import { NextResponse, type NextRequest } from "next/server";
import { setUserTz } from "@/lib/db";
import { clearSession, getSessionUser } from "@/lib/session";
import { newSeed } from "@/lib/shuffle";
import { runAndRecord, runInPlaceAndRecord } from "@/lib/shuffler";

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

  if (body?.mode === "inplace") {
    const step = Number.isInteger(body.step) && body.step >= 0 ? body.step : 0;
    const snapshot = typeof body.snapshot === "string" ? body.snapshot : undefined;
    const total = Number.isInteger(body.total) ? body.total : undefined;
    const out = await runInPlaceAndRecord({ userId, playlistId, playlistName, seed, step, snapshot, total }, IN_PLACE_BUDGET_MS);
    return out.ok ? NextResponse.json(out.result) : NextResponse.json({ error: out.error }, { status: 422 });
  }

  const out = await runAndRecord({ userId, playlistId, playlistName, seed, trigger: "manual" });
  return out.ok ? NextResponse.json(out.result) : NextResponse.json({ error: out.error }, { status: 422 });
}

function isTimeZone(tz: string) {
  try {
    new Intl.DateTimeFormat("en", { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}
