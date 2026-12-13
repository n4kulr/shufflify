import { NextResponse, type NextRequest } from "next/server";
import { encrypt } from "@/lib/crypto";
import { upsertUser } from "@/lib/db";
import { env } from "@/lib/env";
import { setSession, STATE_COOKIE } from "@/lib/session";
import { exchangeCode, getMe } from "@/lib/spotify";

export async function GET(req: NextRequest) {
  const url = req.nextUrl;
  const home = (error?: string) => NextResponse.redirect(`${env().APP_URL}/${error ? `?error=${encodeURIComponent(error)}` : ""}`);

  const state = url.searchParams.get("state");
  const expected = req.cookies.get(STATE_COOKIE)?.value;
  if (!state || !expected || state !== expected) return home("Login expired — please try again.");
  if (url.searchParams.get("error")) return home("Spotify login was cancelled.");

  const code = url.searchParams.get("code");
  if (!code) return home("Spotify didn't return a login code.");

  try {
    const tokens = await exchangeCode(code);
    if (!tokens.refresh_token) return home("Spotify didn't return a refresh token.");
    const me = await getMe(tokens.access_token);
    await upsertUser({
      id: me.id,
      display_name: me.display_name || me.id,
      refresh_token_enc: encrypt(tokens.refresh_token),
      access_token: tokens.access_token,
      access_expires_at: Date.now() + tokens.expires_in * 1000,
      scopes: tokens.scope ?? null,
    });
    await setSession(me.id);
  } catch (e) {
    console.error("OAuth callback failed", e);
    // Dev-mode apps reject users who aren't on the app's allowlist with a 403.
    const msg = e instanceof Error && /403|not registered|developer/i.test(e.message)
      ? "Your Spotify account isn't on this app's allowlist yet (Spotify developer mode)."
      : "Couldn't finish logging in with Spotify.";
    return home(msg);
  }

  const res = NextResponse.redirect(`${env().APP_URL}/app`);
  res.cookies.delete(STATE_COOKIE);
  return res;
}
