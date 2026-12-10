import { NextResponse } from "next/server";
import { deleteUser } from "@/lib/db";
import { clearSession, getSessionUserId } from "@/lib/session";

/** Forget the user entirely: tokens, schedules, history. (Shufflify copies stay in their Spotify.) */
export async function DELETE() {
  const userId = await getSessionUserId();
  if (!userId) return NextResponse.json({ error: "Not logged in" }, { status: 401 });
  await deleteUser(userId);
  await clearSession();
  return NextResponse.json({ ok: true });
}
