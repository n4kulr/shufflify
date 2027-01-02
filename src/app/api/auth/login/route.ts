import { NextResponse, type NextRequest } from "next/server";
import { pkcePair, randomToken, sign } from "@/lib/crypto";
import { env } from "@/lib/env";
import { CLIENT_COOKIE, getSessionUser, LISTENING_COOKIE, STATE_COOKIE, stateCookieOptions } from "@/lib/session";
import { authorizeUrl, hasListening, isClientId } from "@/lib/spotify";

/**
 * Which app to log in with: `?client=<Client ID>` (from /setup), `?shared=1` (invitees on Truffle's own
 * allowlist), else whatever this browser last logged in with
 * successfully (only remembered on success, so a mistyped ID never traps anyone). A first-time visitor is sent to /setup.
 */
export async function GET(req: NextRequest) {
  // Spotify always returns to APP_URL, so the state cookie has to live there too:
  // a login started on any other host (old vercel.app alias, www) hops over first.
  const home = new URL(env().APP_URL);
  // The Host header, not nextUrl: behind `next dev -H 0.0.0.0` nextUrl reports the bind address and would loop.
  const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host");
  if (host && host !== home.host) return NextResponse.redirect(new URL(`/api/auth/login${req.nextUrl.search}`, home));

  const q = req.nextUrl.searchParams;
  const asked = q.get("client")?.trim();
  const user = await getSessionUser().catch(() => null);
  // Someone already logged in (asking for more permissions) keeps the app they're on, even without the cookie.
  const remembered = req.cookies.get(CLIENT_COOKIE)?.value ?? (user ? (user.client_id ?? "shared") : undefined);
  const choice = q.get("shared") ? "shared" : isClientId(asked) ? asked.toLowerCase() : remembered;
  if (choice !== "shared" && !isClientId(choice)) {
    return NextResponse.redirect(new URL(asked ? "/setup?bad=1" : "/setup", home));
  }

  // `?listening=1` asks for the optional listening permissions; any later login keeps asking once they were granted.
  const listening = q.get("listening") === "1" || !!req.cookies.get(LISTENING_COOKIE)?.value || hasListening(user?.scopes ?? null);
  const state = randomToken();
  let url: string;
  let verifier = "";
  if (choice === "shared") url = authorizeUrl(state, undefined, listening);
  else {
    const pkce = pkcePair();
    verifier = pkce.verifier;
    url = authorizeUrl(state, { clientId: choice, challenge: pkce.challenge }, listening);
  }

  const res = NextResponse.redirect(url);
  res.cookies.set(STATE_COOKIE, sign(`${state}|${verifier}|${choice === "shared" ? "" : choice}`), stateCookieOptions());
  return res;
}
