import { NextResponse } from "next/server";
import { getSessionUserId } from "@/lib/session";
import { accessTokenFor, getSongs } from "@/lib/spotify";

/** A few songs (title + cover) from a playlist, for the hand of cards. Purely cosmetic: failures return []. */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const userId = await getSessionUserId();
  if (!userId) return NextResponse.json({ error: "Not logged in" }, { status: 401 });
  const { id } = await params;
  if (!/^[A-Za-z0-9]{10,40}$/.test(id)) return NextResponse.json({ error: "Bad request" }, { status: 400 });
  try {
    const songs = await getSongs(await accessTokenFor(userId), id);
    return NextResponse.json({ songs }, { headers: { "Cache-Control": "private, max-age=300" } });
  } catch {
    return NextResponse.json({ songs: [] });
  }
}
