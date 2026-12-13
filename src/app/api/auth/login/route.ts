import { NextResponse, type NextRequest } from "next/server";
import { pkcePair, randomToken, sign } from "@/lib/crypto";
import { env } from "@/lib/env";
import { CLIENT_COOKIE, STATE_COOKIE, stateCookieOptions } from "@/lib/session";
import { authorizeUrl, isClientId } from "@/lib/spotify";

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
  const choice = q.get("shared") ? "shared" : isClientId(asked) ? asked.toLowerCase() : req.cookies.get(CLIENT_COOKIE)?.value;
  if (choice !== "shared" && !isClientId(choice)) {
    return NextResponse.redirect(new URL(asked ? "/setup?bad=1" : "/setup", home));
  }

  const state = randomToken();
  let url: string;
  let verifier = "";
  if (choice === "shared") url = authorizeUrl(state);
  else {
    const pkce = pkcePair();
    verifier = pkce.verifier;
    url = authorizeUrl(state, { clientId: choice, challenge: pkce.challenge });
  }

  const res = NextResponse.redirect(url);
  res.cookies.set(STATE_COOKIE, sign(`${state}|${verifier}|${choice === "shared" ? "" : choice}`), stateCookieOptions());
  return res;
}
