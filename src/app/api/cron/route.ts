import { NextResponse, type NextRequest } from "next/server";
import { safeEqual } from "@/lib/crypto";
import { dueSchedules, enabledSchedules } from "@/lib/db";
import { env } from "@/lib/env";
import { newSeed } from "@/lib/shuffle";
import { runAndRecord } from "@/lib/shuffler";

export const maxDuration = 300;

/**
 * Reshuffles every playlist that's due. Triggered about hourly by GitHub Actions (.github/workflows/cron.yml)
 * and daily by Vercel Cron as a backup (vercel.json; Hobby only allows daily). Each run gets a fresh
 * random seed, stored in history so any order can be replayed. `enabled` in the reply tells "nothing due"
 * apart from "nobody has auto reshuffle on".
 */
export async function GET(req: NextRequest) {
  const secret = env().CRON_SECRET;
  const auth = req.headers.get("authorization") ?? "";
  if (!secret || !safeEqual(auth, `Bearer ${secret}`)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const started = Date.now();
  const budgetMs = (maxDuration - 30) * 1000;
  const now = Date.now();
  let ok = 0;
  let failed = 0;
  let quotaHit = false;

  // Sequential on purpose: Spotify asks scheduled jobs not to burst every user at once.
  while (!quotaHit && Date.now() - started < budgetMs) {
    const batch = await dueSchedules(now, 10);
    if (batch.length === 0) break;
    for (const s of batch) {
      if (quotaHit || Date.now() - started >= budgetMs) break;
      const r = await runAndRecord({
        userId: s.user_id,
        playlistId: s.playlist_id,
        playlistName: s.playlist_name,
        seed: newSeed(),
        trigger: "daily",
      });
      if (r.ok) ok++;
      else if (r.quota) quotaHit = true; // left unmarked, so the next run picks it up
      else failed++;
    }
  }

  const remaining = (await dueSchedules(now, 1)).length > 0;
  return NextResponse.json({ at: new Date(now).toISOString(), ok, failed, quotaHit, remaining, enabled: await enabledSchedules() });
}
