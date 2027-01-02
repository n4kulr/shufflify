import { NextResponse, type NextRequest } from "next/server";
import { safeEqual } from "@/lib/crypto";
import { dueSchedules, enabledSchedules } from "@/lib/db";
import { env } from "@/lib/env";
import { newSeed } from "@/lib/shuffle";
import { runAndRecord } from "@/lib/shuffler";

export const maxDuration = 300;

/**
 * Reshuffles every playlist that's due. Triggered every 15 minutes by a Cloudflare cron trigger (cron-worker/),
 * the only scheduled trigger, so two runs never overlap. Each run gets a fresh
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
  // Put off because the copy is playing right now: still due, so left out of this run's later batches.
  const waiting = new Set<string>();
  const key = (s: { user_id: string; playlist_id: string }) => `${s.user_id}|${s.playlist_id}`;

  // Sequential on purpose: Spotify asks scheduled jobs not to burst every user at once.
  while (!quotaHit && Date.now() - started < budgetMs) {
    const batch = (await dueSchedules(now, 10 + waiting.size)).filter((s) => !waiting.has(key(s))).slice(0, 10);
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
      else if (r.deferred) waiting.add(key(s));
      else failed++;
    }
  }

  const remaining = (await dueSchedules(now, waiting.size + 1)).some((s) => !waiting.has(key(s)));
  return NextResponse.json({ at: new Date(now).toISOString(), ok, failed, waiting: waiting.size, quotaHit, remaining, enabled: await enabledSchedules() });
}
