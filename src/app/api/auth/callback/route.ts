import { NextResponse, type NextRequest } from "next/server";
import { encrypt, unsign } from "@/lib/crypto";
import { upsertUser } from "@/lib/db";
import { env } from "@/lib/env";
import { CLIENT_COOKIE, clientCookieOptions, LISTENING_COOKIE, setSession, STATE_COOKIE } from "@/lib/session";
import { exchangeCode, getMe, hasListening } from "@/lib/spotify";

export async function GET(req: NextRequest) {
  const url = req.nextUrl;
  const go = (path: string, error?: string) =>
    NextResponse.redirect(`${env().APP_URL}${path}${error ? `?error=${encodeURIComponent(error)}` : ""}`);

  const raw = req.cookies.get(STATE_COOKIE)?.value;
  const [expected, verifier, clientId] = (raw && unsign(raw))?.split("|") ?? [];
  const state = url.searchParams.get("state");
  if (!state || !expected || state !== expected) return go("/", "Login expired — please try again.");
  if (url.searchParams.get("error")) return go("/", "Spotify login was cancelled.");

  const code = url.searchParams.get("code");
  if (!code) return go("/", "Spotify didn't return a login code.");

  const own = clientId ? { clientId, verifier } : undefined;
  let listening = false;
  try {
    const tokens = await exchangeCode(code, own);
    if (!tokens.refresh_token) return go("/", "Spotify didn't return a refresh token.");
    listening = hasListening(tokens.scope ?? null);
    const me = await getMe(tokens.access_token);
    await upsertUser({
      id: me.id,
      display_name: me.display_name || me.id,
      refresh_token_enc: encrypt(tokens.refresh_token),
      access_token: tokens.access_token,
      access_expires_at: Date.now() + tokens.expires_in * 1000,
      scopes: tokens.scope ?? null,
      client_id: clientId || null,
    });
    await setSession(me.id);
  } catch (e) {
    console.error("OAuth callback failed", e);
    const text = e instanceof Error ? e.message : "";
    // Personal-tier apps answer 403 for any Spotify account that isn't the owner or allowlisted.
    if (/403|not registered|developer/i.test(text))
      return own
        ? go("/setup", "Spotify blocked that login. Log in with the same Spotify account that created the app (it needs Premium).")
        : go("/setup", "You're not on Truffle's invite list. Make your own key below instead (takes 2 minutes).");
    if (own && /client/i.test(text)) return go("/setup", "Spotify didn't accept that Client ID. Check it and try again.");
    return go("/", "Couldn't finish logging in with Spotify.");
  }

  const res = NextResponse.redirect(`${env().APP_URL}/app`);
  res.cookies.delete(STATE_COOKIE);
  res.cookies.set(CLIENT_COOKIE, clientId || "shared", clientCookieOptions());
  if (listening) res.cookies.set(LISTENING_COOKIE, "1", clientCookieOptions());
  return res;
}
