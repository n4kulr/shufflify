import { NextResponse, type NextRequest } from "next/server";
import { getSessionUserId } from "@/lib/session";
import { newSeed } from "@/lib/shuffle";
import { runAndRecord } from "@/lib/shuffler";

export const maxDuration = 60;

export async function POST(req: NextRequest) {
  const userId = await getSessionUserId();
  if (!userId) return NextResponse.json({ error: "Not logged in" }, { status: 401 });

  const body = await req.json().catch(() => null);
  const playlistId = typeof body?.playlistId === "string" ? body.playlistId : "";
  const playlistName = typeof body?.playlistName === "string" ? body.playlistName.slice(0, 200) : "";
  const mode = body?.mode === "inplace" ? "inplace" : "copy";
  const seed = typeof body?.seed === "string" && body.seed.trim() ? body.seed.trim().slice(0, 64) : newSeed();
  if (!/^[A-Za-z0-9]{10,40}$/.test(playlistId) || !playlistName)
    return NextResponse.json({ error: "Bad request" }, { status: 400 });

  const out = await runAndRecord({ userId, playlistId, playlistName, mode, seed, trigger: "manual" });
  return out.ok ? NextResponse.json(out.result) : NextResponse.json({ error: out.error }, { status: 422 });
}
