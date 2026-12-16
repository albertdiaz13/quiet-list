// Runs the Quiet List server on Node 22.13+ with a local SQLite file. No dependencies.
//
//   SETUP_CODE=<long random text> node server/node.js
//
// Environment: PORT (8080), HOST (127.0.0.1), DATA_FILE (./data/quiet-list.sqlite),
// SETUP_CODE (required to create accounts; leave unset to close sign-up),
// OPEN_SIGNUP=1 (anyone may create an account, within SIGNUP_DAILY_CAP a day; default 300),
// CONTACT_EMAIL (shown on the privacy and support pages), ASSET_LINKS (Android app-link JSON),
// VAPID_PUBLIC / VAPID_PRIVATE / PUSH_SUBJECT (optional: task reminders as push notifications),
// PUBLIC_ORIGIN (e.g. https://lists.example.com when behind a TLS proxy).
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { createApp, SCHEMA, SCHEMA_2, SCHEMA_3, SCHEMA_4 } from './app.js';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'dist');
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.svg': 'image/svg+xml', '.woff2': 'font/woff2' };

export function sqliteAdapter(file) {
  if (file !== ':memory:') mkdirSync(path.dirname(file), { recursive: true });
  const database = new DatabaseSync(file);
  database.exec('PRAGMA journal_mode = WAL;');
  database.exec(SCHEMA);
  database.exec(SCHEMA_2);
  database.exec(SCHEMA_3);
  database.exec(SCHEMA_4);
  return {
    get: async (sql, ...params) => database.prepare(sql).get(...params) ?? null,
    all: async (sql, ...params) => database.prepare(sql).all(...params),
    run: async (sql, ...params) => ({ changes: Number(database.prepare(sql).run(...params).changes) }),
    // Several statements as one transaction: all of them happen, or none. Nothing else can run in between.
    batch: async statements => {
      database.exec('BEGIN');
      try { for (const [sql, ...params] of statements) database.prepare(sql).run(...params); database.exec('COMMIT'); }
      catch (error) { database.exec('ROLLBACK'); throw error; }
    },
    close: () => database.close(),
  };
}

export async function staticAssets(request) {
  const url = new URL(request.url);
  let name = decodeURIComponent(url.pathname);
  if (name === '/') name = '/index.html';
  else if (/^\/[a-z-]+$/.test(name)) name += '.html';      // /privacy is privacy.html, as on Cloudflare
  const file = path.join(root, name);
  if (!file.startsWith(root + path.sep) || !TYPES[path.extname(file)]) return new Response('Not found', { status: 404 });
  try {
    const body = await readFile(file);
    // The shell is small; always revalidate so a new version is picked up at once.
    return new Response(body, { headers: { 'content-type': TYPES[path.extname(file)], 'cache-control': 'no-cache' } });
  } catch { return new Response('Not found', { status: 404 }); }
}

export function startServer({ port = 8080, host = '127.0.0.1', dataFile = ':memory:', setupCode = '', origin = '', passwordIterations, vapid = null, remindEvery = 30_000, pushFetch,
  openSignup = false, signupDailyCap, contact = '', assetLinks = '' } = {}) {
  const db = sqliteAdapter(dataFile);
  const app = createApp({ db, assets: staticAssets, config: { setupCode, origin, passwordIterations, vapid, pushFetch, openSignup, signupDailyCap, contact, assetLinks } });
  // The stand-in for a Cron Trigger: check for reminders that have come due.
  const timer = vapid && remindEvery ? setInterval(() => app.runReminders().catch(() => {}), remindEvery) : null;
  timer?.unref?.();
  const server = http.createServer(async (req, res) => {
    try {
      const chunks = [];
      let size = 0;
      for await (const chunk of req) { size += chunk.length; if (size > 1_500_000) { res.writeHead(413).end(); return; } chunks.push(chunk); }
      const hasBody = !['GET', 'HEAD'].includes(req.method);
      const request = new Request(`http://${req.headers.host || 'localhost'}${req.url}`, { method: req.method, headers: req.headers, body: hasBody ? Buffer.concat(chunks) : undefined });
      const response = await app(request, { ip: req.socket.remoteAddress || 'unknown' });
      const headers = {};
      response.headers.forEach((value, key) => { if (key !== 'set-cookie') headers[key] = value; });
      const cookies = response.headers.getSetCookie();
      if (cookies.length) headers['set-cookie'] = cookies;
      res.writeHead(response.status, headers);
      res.end(Buffer.from(await response.arrayBuffer()));
    } catch { res.writeHead(500).end(); }
  });
  return new Promise(resolve => server.listen(port, host, () => resolve({ server, db, app, timer, url: `http://${host}:${server.address().port}` })));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { url } = await startServer({
    port: Number(process.env.PORT) || 8080, host: process.env.HOST || '127.0.0.1',
    dataFile: process.env.DATA_FILE || './data/quiet-list.sqlite', setupCode: process.env.SETUP_CODE || '', origin: process.env.PUBLIC_ORIGIN || '',
    vapid: process.env.VAPID_PRIVATE ? { publicKey: process.env.VAPID_PUBLIC, privateKey: process.env.VAPID_PRIVATE, subject: process.env.PUSH_SUBJECT || process.env.PUBLIC_ORIGIN } : null,
    openSignup: process.env.OPEN_SIGNUP, signupDailyCap: process.env.SIGNUP_DAILY_CAP, contact: process.env.CONTACT_EMAIL, assetLinks: process.env.ASSET_LINKS,
  });
  console.log(`Quiet List running at ${process.env.PUBLIC_ORIGIN || url}`);
  if (process.env.OPEN_SIGNUP === '1') console.log('OPEN_SIGNUP is on: anyone who reaches this address can create an account.');
  else if (!process.env.SETUP_CODE) console.log('SETUP_CODE is not set, so no new accounts can be created.');
}
