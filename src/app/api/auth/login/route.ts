import { NextResponse, type NextRequest } from "next/server";
import { randomToken } from "@/lib/crypto";
import { env } from "@/lib/env";
import { STATE_COOKIE, stateCookieOptions } from "@/lib/session";
import { authorizeUrl } from "@/lib/spotify";

export async function GET(req: NextRequest) {
  // Spotify always returns to APP_URL, so the state cookie has to live there too:
  // a login started on any other host (old vercel.app alias, www) hops over first.
  const home = new URL(env().APP_URL);
  if (req.nextUrl.host !== home.host) return NextResponse.redirect(new URL("/api/auth/login", home));

  const state = randomToken();
  const res = NextResponse.redirect(authorizeUrl(state));
  res.cookies.set(STATE_COOKIE, state, stateCookieOptions());
  return res;
}
