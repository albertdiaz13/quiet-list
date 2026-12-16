// Cloudflare Workers entry. Lists live in a D1 database; the app's files are served as static assets.
// Secrets (SETUP_CODE) are set with `wrangler secret put`, never written in this repository.
import { createApp } from './app.js';

const d1 = database => ({
  get: (sql, ...params) => database.prepare(sql).bind(...params).first(),
  all: async (sql, ...params) => (await database.prepare(sql).bind(...params).all()).results,
  run: async (sql, ...params) => ({ changes: (await database.prepare(sql).bind(...params).run()).meta.changes }),
  // Several statements as one transaction: all of them happen, or none.
  batch: async statements => { await database.batch(statements.map(([sql, ...params]) => database.prepare(sql).bind(...params))); },
});

// Reminders: VAPID_PUBLIC (in wrangler.toml) and VAPID_PRIVATE (a secret) identify this server to push services.
// Store readiness, all unset by default: OPEN_SIGNUP ("1" lets anyone create an account), SIGNUP_DAILY_CAP,
// CONTACT_EMAIL (shown on the privacy and support pages) and ASSET_LINKS (the Android app-link JSON).
let app;
const appFor = env => (app ??= createApp({
  db: d1(env.DB),
  assets: req => env.ASSETS.fetch(req),
  config: {
    setupCode: env.SETUP_CODE, passwordIterations: env.PW_ITERATIONS, origin: env.PUBLIC_ORIGIN,
    openSignup: env.OPEN_SIGNUP, signupDailyCap: env.SIGNUP_DAILY_CAP, contact: env.CONTACT_EMAIL, assetLinks: env.ASSET_LINKS,
    vapid: { publicKey: env.VAPID_PUBLIC, privateKey: env.VAPID_PRIVATE, subject: env.PUSH_SUBJECT || env.PUBLIC_ORIGIN },
  },
}));
export default {
  async fetch(request, env) {
    return appFor(env)(request, { ip: request.headers.get('cf-connecting-ip') || 'unknown' });
  },
  // A Cron Trigger runs this every minute and sends the reminders that have come due.
  async scheduled(event, env, ctx) {
    ctx.waitUntil(appFor(env).runReminders(event.scheduledTime || Date.now()).catch(error => console.error('reminders failed:', error?.constructor?.name)));
  },
};
