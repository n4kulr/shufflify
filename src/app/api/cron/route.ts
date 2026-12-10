import { NextResponse, type NextRequest } from "next/server";
import { safeEqual } from "@/lib/crypto";
import { dueSchedules } from "@/lib/db";
import { env } from "@/lib/env";
import { newSeed } from "@/lib/shuffle";
import { runAndRecord, todayUtc } from "@/lib/shuffler";

export const maxDuration = 300;

/**
 * Daily job (vercel.json). Each due playlist gets a fresh random seed, which is
 * stored in its history so any day's order can be replayed from the dashboard.
 */
export async function GET(req: NextRequest) {
  const secret = env().CRON_SECRET;
  const auth = req.headers.get("authorization") ?? "";
  if (!secret || !safeEqual(auth, `Bearer ${secret}`)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const started = Date.now();
  const budgetMs = (maxDuration - 30) * 1000;
  const date = todayUtc();
  let ok = 0;
  let failed = 0;
  let quotaHit = false;

  // Sequential on purpose: Spotify asks scheduled jobs not to burst every user at once.
  while (!quotaHit && Date.now() - started < budgetMs) {
    const batch = await dueSchedules(date, 10);
    if (batch.length === 0) break;
    for (const s of batch) {
      if (quotaHit || Date.now() - started >= budgetMs) break;
      const r = await runAndRecord({
        userId: s.user_id,
        playlistId: s.playlist_id,
        playlistName: s.playlist_name,
        mode: s.mode,
        seed: newSeed(),
        trigger: "daily",
      });
      if (r.ok) ok++;
      else if (r.quota) quotaHit = true; // left unmarked, so tomorrow's run picks it up
      else failed++;
    }
  }

  const remaining = (await dueSchedules(date, 1)).length > 0;
  return NextResponse.json({ date, ok, failed, quotaHit, remaining });
}
