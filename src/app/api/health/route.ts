import { NextResponse } from "next/server";
import { env } from "@/lib/env";

export const dynamic = "force-dynamic";

/** Setup check: reports which settings are missing (names only, never values). */
export async function GET() {
  const has = (k: string) => Boolean(process.env[k]);
  const checks = {
    SPOTIFY_CLIENT_ID: has("SPOTIFY_CLIENT_ID"),
    SPOTIFY_CLIENT_SECRET: has("SPOTIFY_CLIENT_SECRET"),
    APP_URL: has("APP_URL"),
    APP_SECRET_32_chars: (process.env.APP_SECRET ?? "").length >= 32,
    CRON_SECRET: has("CRON_SECRET"),
    database: has("DATABASE_URL") || has("TURSO_DATABASE_URL"),
    database_token: has("DATABASE_AUTH_TOKEN") || has("TURSO_AUTH_TOKEN"),
  };
  let error: string | null = null;
  try {
    env();
  } catch (e) {
    error = e instanceof Error ? e.message : String(e);
  }
  const appUrl = process.env.APP_URL?.replace(/\/$/, "");
  return NextResponse.json({
    ok: error === null && Object.values(checks).every(Boolean),
    checks,
    error,
    spotifyRedirectUri: appUrl ? `${appUrl}/api/auth/callback` : null,
  });
}
