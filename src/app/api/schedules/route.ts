import { NextResponse, type NextRequest } from "next/server";
import { upsertSchedule } from "@/lib/db";
import { getSessionUserId } from "@/lib/session";

/** Turn the daily shuffle on/off for a playlist and pick where it writes. */
export async function PUT(req: NextRequest) {
  const userId = await getSessionUserId();
  if (!userId) return NextResponse.json({ error: "Not logged in" }, { status: 401 });

  const body = await req.json().catch(() => null);
  const playlistId = typeof body?.playlistId === "string" ? body.playlistId : "";
  const playlistName = typeof body?.playlistName === "string" ? body.playlistName.slice(0, 200) : "";
  if (!/^[A-Za-z0-9]{10,40}$/.test(playlistId) || !playlistName || typeof body?.enabled !== "boolean")
    return NextResponse.json({ error: "Bad request" }, { status: 400 });

  await upsertSchedule(userId, playlistId, playlistName, body.mode === "inplace" ? "inplace" : "copy", body.enabled);
  return NextResponse.json({ ok: true });
}
