# Truffle

_True shuffle._

A truly random, seeded shuffle for your Spotify playlists. It can reshuffle them automatically every day.

- **True shuffle:** Fisher–Yates driven by a seeded PRNG (SHA-256 → sfc32), so every order is equally likely.
- **Seeds:** each shuffle has a seed like `k3f9-x2pq`. Type a seed into a playlist's seed box to replay that exact order.
- **Your original playlist is never changed.** Truffle only reads it and writes the shuffled order into a private
  copy named `🔀 <playlist name>` (with the original's cover, darkened, under a shuffle icon), which it creates the first time and reuses afterwards. Local files are skipped,
  because Spotify doesn't let apps add them to playlists.
- **Auto reshuffle:** turn it on and pick how often (every hour up to every 60 days). Each run uses a fresh random seed.
  A Cloudflare Worker (`cron-worker/`) calls `/api/cron` every 15 minutes; it's the only scheduled trigger, so two runs never overlap.
  Its `CRON_SECRET` secret must match the Vercel env var (and the GitHub repo secret, for the manual "reshuffle now" workflow).
- **Liked Songs** can be shuffled too, into a `🔀 Liked Songs` playlist (needs the `user-library-read` permission).

Listen to the result with Spotify's own shuffle **off**.

## Stack

Next.js (App Router) on Vercel, libSQL (a local SQLite file in dev, Turso in production), and Vercel Cron.
Refresh tokens are AES-256-GCM encrypted at rest. Sessions are HMAC-signed cookies.

```
src/lib/shuffle.ts    seeded PRNG + Fisher–Yates (+ tests)
src/lib/spotify.ts    OAuth + Web API client (429/Retry-After handling)
src/lib/shuffler.ts   read playlist → shuffle → write the 🔀 copy + its cover; history
src/lib/db.ts         users, schedules, runs
src/app/api/*         auth, playlists, shuffle, schedules, cron
src/app/Dashboard.tsx the UI
```

## 1. Create the Spotify app

1. Go to https://developer.spotify.com/dashboard and click **Create app**. Under APIs used, choose **Web API**.
2. Add the redirect URIs:
   - `http://127.0.0.1:3000/api/auth/callback` for local dev. Spotify does not accept `localhost`; use the loopback IP.
   - `https://<your-domain>/api/auth/callback` for production.
3. Copy the **Client ID** and **Client secret**.
4. Under **User Management**, add the Spotify account email of everyone who will use the app, including yourself.

> **Spotify Personal tier limits** (this tier was called "Development Mode" before December 2026):
> - The app owner needs Spotify Premium.
> - Besides the owner, only **5 allowlisted users** can use the app. Someone who isn't on the list can still log in, but their API calls fail with a 403.
> - Apps can read only the playlists you **own or collaborate on**. To shuffle someone else's playlist, first copy its songs into a playlist of your own.
> - Spotify **refresh tokens expire 6 months after login**, no matter how often they're used. After that the daily shuffle stops
>   until you log in again. The dashboard warns you two weeks ahead.
>
> **Bring your own app:** to get past the 5-user cap, "log in with spotify" sends first-time visitors to `/setup`. There they
> create their own free Spotify app (they own it, so the cap doesn't apply to them), paste its Client ID, and log in with
> PKCE (no secret). Their Client ID is stored with their account so daily reshuffles keep refreshing through their app.
> People on your own allowlist can use "skip this" to log in with Truffle's app.
>
> To open Truffle to more people you need the **Business tier**. As of December 2026, any registered business with a public product can apply.
> Applicants go through business verification (KYB) and app review.

## 2. Run locally

```bash
cp .env.example .env.local   # fill in SPOTIFY_CLIENT_ID / SECRET, APP_SECRET (openssl rand -base64 48)
npm install
npm run dev -- -H 127.0.0.1  # open http://127.0.0.1:3000
npm test
```

Locally the data lives in `./shufflify.db`. To trigger the daily job by hand:

```bash
curl -H "Authorization: Bearer $CRON_SECRET" http://127.0.0.1:3000/api/cron
```

## 3. Deploy (Vercel + Turso)

1. Create a Turso database: `turso db create truffle`, then `turso db show --url truffle` and `turso db tokens create truffle`.
   You can also add Turso through the Vercel Marketplace.
2. Push this repo to GitHub and import it in Vercel.
3. Set these environment variables: `SPOTIFY_CLIENT_ID`, `SPOTIFY_CLIENT_SECRET`, `APP_URL=https://<your-domain>`,
   `APP_SECRET`, `DATABASE_URL=libsql://…`, `DATABASE_AUTH_TOKEN`, `CRON_SECRET`.
4. Add the production redirect URI in the Spotify dashboard.

`cron-worker/` runs `/api/cron` every 15 minutes: `cd cron-worker && npx wrangler deploy`, then `npx wrangler secret put CRON_SECRET`. Each run works
through as many due playlists as it can in 5 minutes. Playlists it doesn't reach are picked up on the next run.
