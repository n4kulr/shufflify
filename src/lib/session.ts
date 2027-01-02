import { cookies } from "next/headers";
import { sign, unsign } from "./crypto";
import { getUser } from "./db";
import { env } from "./env";

const COOKIE = "shufflify_session";
const MAX_AGE = 60 * 60 * 24 * 30; // 30 days

const secure = () => env().APP_URL.startsWith("https://");

export async function setSession(userId: string) {
  const expires = Math.floor(Date.now() / 1000) + MAX_AGE;
  (await cookies()).set(COOKIE, sign(`${userId}|${expires}`), {
    httpOnly: true,
    secure: secure(),
    sameSite: "lax",
    path: "/",
    maxAge: MAX_AGE,
  });
}

/** The signed-in Spotify user id, or null. */
export async function getSessionUserId(): Promise<string | null> {
  const raw = (await cookies()).get(COOKIE)?.value;
  const value = raw && unsign(raw);
  if (!value) return null;
  const [userId, expires] = value.split("|");
  return Number(expires) > Date.now() / 1000 ? userId : null;
}

/**
 * The signed-in user's account, or null. A valid cookie isn't enough: the account may be gone
 * (data deleted from another browser, or a database reset), and then the visitor is logged out.
 */
export async function getSessionUser() {
  const id = await getSessionUserId();
  return (id && (await getUser(id))) || null;
}

export async function clearSession() {
  (await cookies()).delete(COOKIE);
}

export const STATE_COOKIE = "shufflify_oauth_state";
export const stateCookieOptions = () => ({ httpOnly: true, secure: secure(), sameSite: "lax" as const, path: "/", maxAge: 600 });

/** Which Spotify app this browser logs in with: a Client ID, "shared" (Truffle's, for invitees), or unset (→ /setup). */
export const CLIENT_COOKIE = "truffle_client";
/** Set once this browser has granted the optional listening permissions, so any later login asks for them again. */
export const LISTENING_COOKIE = "truffle_listening";
export const clientCookieOptions = () => ({ httpOnly: true, secure: secure(), sameSite: "lax" as const, path: "/", maxAge: 60 * 60 * 24 * 365 });
