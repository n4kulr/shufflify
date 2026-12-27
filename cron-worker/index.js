// Pokes truffle's /api/cron every 15 minutes, which reshuffles whatever auto reshuffles are due.
// Cloudflare's cron triggers fire on time, unlike GitHub's scheduled workflows, which drop most runs.
// Deploy: cd cron-worker && npx wrangler deploy; secret: npx wrangler secret put CRON_SECRET (same value as on Vercel).
export default {
  async scheduled(_controller, env, ctx) {
    ctx.waitUntil(
      (async () => {
        const res = await fetch("https://truffle.me.uk/api/cron", { headers: { Authorization: `Bearer ${env.CRON_SECRET}` } });
        const body = await res.text();
        console.log(res.status, body.slice(0, 300));
        if (!res.ok) throw new Error(`cron answered ${res.status}`); // shows as a failed run in the dashboard
      })(),
    );
  },
};
