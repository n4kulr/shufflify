import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

Object.assign(process.env, {
  SPOTIFY_CLIENT_ID: "cid",
  SPOTIFY_CLIENT_SECRET: "csecret",
  APP_URL: "http://127.0.0.1:3000",
  APP_SECRET: "x".repeat(40),
  DATABASE_URL: "file::memory:",
});

const getSessionUser = vi.fn();
vi.mock("@/lib/session", async (original) => ({ ...(await original<typeof import("@/lib/session")>()), getSessionUser }));

const { GET } = await import("./route");
const OWN = "0123456789abcdef0123456789abcdef";

/** Where the login sends the browser, and the scopes it asks Spotify for. */
async function login(query = "", cookies: Record<string, string> = {}) {
  const res = await GET(
    new NextRequest(`http://127.0.0.1:3000/api/auth/login${query}`, {
      headers: { host: "127.0.0.1:3000", cookie: Object.entries(cookies).map(([k, v]) => `${k}=${v}`).join("; ") },
    }),
  );
  const to = new URL(res.headers.get("location")!);
  return { to, scopes: (to.searchParams.get("scope") ?? "").split(" ").filter(Boolean) };
}
const LISTEN = ["user-read-currently-playing", "user-read-recently-played"];

beforeEach(() => getSessionUser.mockResolvedValue(null));

describe("login permissions", () => {
  it("doesn't ask for the listening permissions unless asked, or granted before", async () => {
    expect((await login("", { truffle_client: "shared" })).scopes).not.toContain(LISTEN[0]);
    expect((await login("?listening=1", { truffle_client: "shared" })).scopes).toEqual(expect.arrayContaining(LISTEN));
    // Granted in this browser before: a plain login after the session ran out keeps them.
    expect((await login("", { truffle_client: OWN, truffle_listening: "1" })).scopes).toEqual(expect.arrayContaining(LISTEN));
    // Logged in with them granted, but no cookie.
    getSessionUser.mockResolvedValue({ id: "u", client_id: null, scopes: `playlist-read-private ${LISTEN.join(" ")}` });
    expect((await login("", { truffle_client: "shared" })).scopes).toEqual(expect.arrayContaining(LISTEN));
  });

  it("someone logged in without the app cookie keeps their own app instead of being sent to setup", async () => {
    expect((await login("?listening=1")).to.pathname).toBe("/setup");
    getSessionUser.mockResolvedValue({ id: "u", client_id: OWN, scopes: "" });
    const own = await login("?listening=1");
    expect(own.to.host).toBe("accounts.spotify.com");
    expect(own.to.searchParams.get("client_id")).toBe(OWN);
    getSessionUser.mockResolvedValue({ id: "u", client_id: null, scopes: "" });
    expect((await login("?listening=1")).to.searchParams.get("client_id")).toBe("cid");
  });
});
