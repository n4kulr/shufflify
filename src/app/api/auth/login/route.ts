import { NextResponse } from "next/server";
import { randomToken } from "@/lib/crypto";
import { STATE_COOKIE, stateCookieOptions } from "@/lib/session";
import { authorizeUrl } from "@/lib/spotify";

export async function GET() {
  const state = randomToken();
  const res = NextResponse.redirect(authorizeUrl(state));
  res.cookies.set(STATE_COOKIE, state, stateCookieOptions());
  return res;
}
