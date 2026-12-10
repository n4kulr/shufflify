const REQUIRED = ["SPOTIFY_CLIENT_ID", "SPOTIFY_CLIENT_SECRET", "APP_URL", "APP_SECRET"] as const;

type Env = Record<(typeof REQUIRED)[number], string> & {
  DATABASE_URL: string;
  DATABASE_AUTH_TOKEN?: string;
  CRON_SECRET?: string;
};

let cached: Env | undefined;

export function env(): Env {
  if (cached) return cached;
  const missing = REQUIRED.filter((k) => !process.env[k]);
  if (missing.length) throw new Error(`Missing environment variables: ${missing.join(", ")} (see .env.example)`);
  if (process.env.VERCEL && !process.env.DATABASE_URL && !process.env.TURSO_DATABASE_URL)
    throw new Error("No database configured: connect Turso to this Vercel project (or set DATABASE_URL)");
  if (process.env.APP_SECRET!.length < 32) throw new Error("APP_SECRET must be at least 32 characters");
  cached = {
    SPOTIFY_CLIENT_ID: process.env.SPOTIFY_CLIENT_ID!,
    SPOTIFY_CLIENT_SECRET: process.env.SPOTIFY_CLIENT_SECRET!,
    APP_URL: process.env.APP_URL!.replace(/\/$/, ""),
    APP_SECRET: process.env.APP_SECRET!,
    // TURSO_* are the names Vercel's Turso integration sets.
    DATABASE_URL: process.env.DATABASE_URL || process.env.TURSO_DATABASE_URL || "file:shufflify.db",
    DATABASE_AUTH_TOKEN: process.env.DATABASE_AUTH_TOKEN || process.env.TURSO_AUTH_TOKEN || undefined,
    CRON_SECRET: process.env.CRON_SECRET || undefined,
  };
  return cached;
}

export const redirectUri = () => `${env().APP_URL}/api/auth/callback`;
