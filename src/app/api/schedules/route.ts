import { after, NextResponse, type NextRequest } from "next/server";
import { getSchedule, type ScheduleOption, setScheduleOption, upsertSchedule } from "@/lib/db";
import { clearSession, getSessionUser } from "@/lib/session";
import { newSeed } from "@/lib/shuffle";
import { resolveSource, runAndRecord, syncAutoNote } from "@/lib/shuffler";

/** An automatic reshuffle repeats every 1 hour to 60 days (in whole hours). */
const MAX_HOURS = 60 * 24;

// Room for the first automatic shuffle, which runs right after the switch is turned on.
export const maxDuration = 300;

/** Turn the automatic reshuffle on/off for a playlist, optionally setting how often it repeats. */
export async function PUT(req: NextRequest) {
  // A valid cookie isn't enough: with the account gone, the schedule would never run.
  const user = await getSessionUser();
  if (!user) {
    await clearSession();
    return NextResponse.json({ error: "Your session ended. Log in again." }, { status: 401 });
  }
  const userId = user.id;

  const body = await req.json().catch(() => null);
  const playlistId = typeof body?.playlistId === "string" ? body.playlistId : "";
  const playlistName = typeof body?.playlistName === "string" ? body.playlistName.slice(0, 200) : "";
  const every = body?.intervalHours;
  if (!/^[A-Za-z0-9]{10,40}$/.test(playlistId) || !playlistName || typeof body?.enabled !== "boolean")
    return NextResponse.json({ error: "Bad request" }, { status: 400 });
  if (every !== undefined && !(Number.isInteger(every) && every >= 1 && every <= MAX_HOURS))
    return NextResponse.json({ error: "Bad interval" }, { status: 400 });

  // A "[shuffled]" copy's daily switch belongs to the playlist it was made from.
  const src = await resolveSource(userId, playlistId, playlistName);
  const wasOn = !!(await getSchedule(userId, src.playlistId))?.enabled;
  await upsertSchedule(userId, src.playlistId, src.playlistName, body.enabled, every);
  after(async () => {
    // Switching it on shuffles now and starts the clock, instead of waiting hours for the next cron run.
    if (body.enabled && !wasOn)
      await runAndRecord({ userId, playlistId: src.playlistId, playlistName: src.playlistName, seed: newSeed(), trigger: "daily" });
    await syncAutoNote(userId, src.playlistId);
  });
  return NextResponse.json({ ok: true });
}

const FIELDS: Record<string, ScheduleOption> = { spreadArtists: "spread_artists", skipHeard: "skip_heard" };

/** Switch a playlist's shuffle options ("spread out artists", "recently heard last"); they apply from its next shuffle. */
export async function PATCH(req: NextRequest) {
  const user = await getSessionUser();
  if (!user) {
    await clearSession();
    return NextResponse.json({ error: "Your session ended. Log in again." }, { status: 401 });
  }
  const body = await req.json().catch(() => null);
  const playlistId = typeof body?.playlistId === "string" ? body.playlistId : "";
  const playlistName = typeof body?.playlistName === "string" ? body.playlistName.slice(0, 200) : "";
  const options = Object.entries(FIELDS).filter(([field]) => body?.[field] !== undefined);
  if (
    !/^[A-Za-z0-9]{10,40}$/.test(playlistId) ||
    !playlistName ||
    options.length === 0 ||
    options.some(([field]) => typeof body[field] !== "boolean")
  )
    return NextResponse.json({ error: "Bad request" }, { status: 400 });

  // A copy's settings belong to the playlist it was made from, like its auto reshuffle.
  const src = await resolveSource(user.id, playlistId, playlistName);
  for (const [field, option] of options) await setScheduleOption(user.id, src.playlistId, src.playlistName, option, body[field]);
  return NextResponse.json({ ok: true });
}
