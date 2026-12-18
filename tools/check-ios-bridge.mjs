// Tries the iPhone shell's bridge (store/ios/native-bridge.js) against the real app, without a Mac.
//
//   node tools/check-ios-bridge.mjs
//
// It copies dist/ the way Capacitor would, runs the shell's own copy step over it (store/ios/add-bridge.mjs),
// opens that copy in Chromium with a stand-in for Capacitor's native layer, and watches what the app and the
// bridge ask of it. This proves the wiring, not the phone: only a build in Xcode shows how it feels.
// Needs Playwright with Chromium, like the browser tests.
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import { cpSync, mkdtempSync, readFileSync, existsSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const { chromium } = createRequire(import.meta.url)('playwright');
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const SERVER = 'https://lists.check.test';                 // a made-up address; nothing is ever sent to it

// The copied app, with the bridge added exactly as `npx cap sync ios` would add it.
const copy = mkdtempSync(path.join(tmpdir(), 'quiet-list-shell-'));
cpSync(path.join(root, 'dist'), copy, { recursive: true });
execFileSync(process.execPath, [path.join(root, 'store/ios/add-bridge.mjs'), copy], { stdio: 'ignore', env: { ...process.env, CAPACITOR_PLATFORM_NAME: 'ios', CAPACITOR_CONFIG: JSON.stringify({ plugins: { QuietList: { server: SERVER } } }) } });

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.svg': 'image/svg+xml', '.woff2': 'font/woff2' };
const files = http.createServer((request, response) => {
  const name = new URL(request.url, 'http://localhost').pathname, file = path.join(copy, name === '/' ? 'index.html' : name);
  if (!file.startsWith(copy) || !existsSync(file) || !TYPES[path.extname(file)]) { response.writeHead(404).end(); return; }
  response.writeHead(200, { 'content-type': TYPES[path.extname(file)] }).end(readFileSync(file));
});
await new Promise(resolve => files.listen(0, '127.0.0.1', resolve));
const base = `http://127.0.0.1:${files.address().port}`;

// What the shell puts on the page before any script: window.Capacitor. Here it only writes down what it is asked.
// A phone has none of the web's own vibrate / badge / share, so those are taken away first. Requests that the
// bridge sends to the server are answered here, so nothing leaves this computer.
function standIn({ kept, allowed, server }) {
  for (const name of ['vibrate', 'setAppBadge', 'clearAppBadge', 'share']) delete Navigator.prototype[name];
  const prefs = JSON.parse(sessionStorage.getItem('stand-in') ?? kept);
  window.asked = [];
  window.fetched = [];
  window.Capacitor = {
    isNativePlatform: () => true,
    nativePromise: async (plugin, method, options = {}) => {
      window.asked.push([plugin, method, JSON.parse(JSON.stringify(options))]);
      if (plugin === 'Preferences') {
        if (method === 'get') return { value: prefs[options.key] ?? null };
        if (method === 'set') prefs[options.key] = options.value; else delete prefs[options.key];
        sessionStorage.setItem('stand-in', JSON.stringify(prefs));
      }
      if (method === 'checkPermissions' || method === 'requestPermissions') return { display: allowed ? 'granted' : 'prompt' };
      if (method === 'getPending') return { notifications: [{ id: 7 }] };
      return {};
    },
  };
  const real = window.fetch;
  window.fetch = (input, init) => {
    window.fetched.push(String(input));
    if (!String(input).startsWith(server)) return real(input, init);
    return Promise.resolve(new Response(JSON.stringify({ user: null, signupOpen: true, signup: 'open', mcpUrl: server + '/mcp', contact: 'hello@check.test' }), { headers: { 'content-type': 'application/json' } }));
  };
}

const browser = await chromium.launch();
const results = [];
const check = (name, ok, detail = '') => results.push({ name, ok: !!ok, detail });
async function open(kept = {}, { allowed = true, at = '/' } = {}) {
  const context = await browser.newContext({ viewport: { width: 402, height: 874 }, hasTouch: true, isMobile: true });
  await context.addInitScript(standIn, { kept: JSON.stringify(kept), allowed, server: SERVER });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(base + at);
  await page.waitForTimeout(1200);
  const asked = (plugin, method, test = () => true) => page.evaluate(() => window.asked).then(all => all.some(c => c[0] === plugin && c[1] === method && test(c[2])));
  return { page, errors, asked, close: () => context.close() };
}

try {
  // A first launch.
  let app = await open();
  await app.page.waitForSelector('#open .row');
  check('the app starts with the bridge on the page', app.errors.length === 0, app.errors.join(' | '));
  check('window.QuietNative is there, and the page is marked as native', await app.page.evaluate(() => window.QuietNative?.platform === 'ios' && document.documentElement.dataset.native === 'ios'));
  const fetched = await app.page.evaluate(() => window.fetched);
  check('/api/session is asked of the server, not of the phone', fetched.includes(`${SERVER}/api/session`), fetched.filter(url => url.includes('api/')).join(', '));
  check('the status bar is styled from the theme colour', await app.asked('StatusBar', 'setStyle', o => o.style === 'DARK'));
  // A first launch opens Start here, whose deep cobalt header takes light words. A phone used before opens in
  // its lists: the first sample list (lavender) has a pale header, so dark words over it, light ones again over
  // the Jewel room.
  const lastStyle = () => app.page.evaluate(() => window.asked.filter(c => c[0] === 'StatusBar' && c[1] === 'setStyle').at(-1)?.[2].style);
  check('light status bar words over Start here\'s deep header on a first launch', await lastStyle() === 'DARK', await lastStyle());
  await app.page.evaluate(() => { localStorage.setItem('quiet-list-ui', '{}'); localStorage.removeItem('quiet-list-v1'); });
  await app.page.reload(); await app.page.waitForSelector('#open .row'); await app.page.waitForTimeout(1200);
  check('dark status bar words over a pale list header', await lastStyle() === 'LIGHT', await lastStyle());
  await app.page.evaluate(() => { location.hash = 'overview'; });
  await app.page.waitForTimeout(800);
  check('light status bar words again over the dark Lists screen', await lastStyle() === 'DARK', await lastStyle());
  await app.page.evaluate(() => { location.hash = 'list-' + document.querySelector('#lists .tile-row').dataset.id; });
  await app.page.waitForTimeout(800);
  await app.page.locator('#open .row .check').first().tap();
  await app.page.waitForTimeout(400);
  check('finishing a task asks the phone for its success haptic (the app asks QuietNative by name)', await app.asked('Haptics', 'notification', o => o.type === 'SUCCESS'));
  await app.page.evaluate(() => document.getElementById('open-settings').click()); await app.page.waitForTimeout(500);
  check('Settings offers the Haptics switch in the shell, though the web view cannot vibrate', await app.page.isVisible('#haptics-toggle'));
  await app.page.tap('#haptics-toggle'); await app.page.evaluate(() => { window.asked = []; });
  await app.page.evaluate(() => document.getElementById('settings-close-x').click()); await app.page.waitForTimeout(400);
  await app.page.locator('#open .row:not(.done) .check').first().tap(); await app.page.waitForTimeout(400);
  check('switched off, a finished task asks the phone for nothing', !(await app.asked('Haptics', 'notification')) && !(await app.asked('Haptics', 'impact')));
  await app.page.evaluate(async () => {
    const native = window.QuietNative;
    native.haptic('success'); native.haptic('sweep'); native.haptic('arm'); native.haptic('warn');
    await native.badge(3); await native.badge(0);
    await native.share({ title: 'Quiet List', url: 'https://lists.check.test/' });
    await native.reminders.sync([{ id: 'task-1', title: 'Home', body: 'Call the dentist', at: Date.now() + 60_000 }, { id: 'task-2', title: 'Home', body: 'Already past', at: Date.now() - 1 }]);
  });
  check('haptic("success"), "sweep", "arm" and "warn"', await app.asked('Haptics', 'notification', o => o.type === 'SUCCESS') && await app.asked('Haptics', 'impact', o => o.style === 'MEDIUM')
    && await app.asked('Haptics', 'notification', o => o.type === 'WARNING'));
  check('badge(3) sets the number, badge(0) clears it', await app.asked('Badge', 'set', o => o.count === 3) && await app.asked('Badge', 'clear'));
  check('share opens the share sheet', await app.asked('Share', 'share', o => o.url === 'https://lists.check.test/'));
  check('reminders.sync replaces what was pending with what is still to come', await app.asked('LocalNotifications', 'cancel', o => o.notifications[0].id === 7)
    && await app.asked('LocalNotifications', 'schedule', o => o.notifications.length === 1 && Number.isInteger(o.notifications[0].id) && o.notifications[0].body === 'Call the dentist'));
  await app.page.evaluate(() => { Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true }); document.dispatchEvent(new Event('visibilitychange')); });
  await app.page.waitForTimeout(200);
  check('leaving the screen copies the lists to the phone\'s preferences', await app.asked('Preferences', 'set', o => o.key === 'quiet-list-v1' && o.value.includes('"lists"')));
  await app.close();

  // Notifications not allowed yet: no badge, and no question asked on the badge's account.
  app = await open({}, { allowed: false });
  await app.page.evaluate(() => navigator.setAppBadge(4));
  check('before notifications are allowed the badge stays off and nobody is asked', !(await app.asked('Badge', 'set')) && !(await app.asked('Badge', 'requestPermissions')));
  await app.close();

  // The phone emptied the web view's storage: the copy comes back.
  const kept = { version: 2, lists: [{ id: 'kept-list', name: 'Kept safe', color: 'teal', rev: 1, tasks: [{ id: 'kept-task', text: 'Still here', done: false, rev: 1 }] }] };
  app = await open({ 'quiet-list-v1': JSON.stringify(kept) });
  await app.page.waitForSelector('#open .row');
  check('lists missing from the web view come back from the phone\'s preferences', (await app.page.textContent('#title')).includes('Kept safe') && (await app.page.textContent('#open')).includes('Still here'), app.errors.join(' | '));
  await app.close();

  // A clean sweep: a download link saves nothing in a web view, so the card offers no Save image here, and the share
  // button shows only if the web view itself can hand a picture to the share sheet (store/ios/README.md, Still to build).
  const sweepable = { version: 2, lists: [{ id: 'sweep-list', name: 'Sample sweep', color: 'teal', rev: 1, tasks: [{ id: 'open-task', text: 'Sample open', done: false, rev: 1 }, { id: 'done-task', text: 'Sample done', done: true, rev: 1 }] }] };
  app = await open({ 'quiet-list-v1': JSON.stringify(sweepable) });
  await app.page.waitForFunction(() => document.getElementById('title')?.textContent.includes('Sample sweep'));
  await app.page.locator('#open .row:not(.done) .check').first().tap(); await app.page.waitForTimeout(900);
  await app.page.tap('#clear-done');
  await app.page.waitForSelector('#sweep-card.landed', { timeout: 4000 }); await app.page.waitForTimeout(600);
  check('a clean sweep\'s card offers no Save image in the shell, where a download link saves nothing', await app.page.isVisible('#sweep-card') && !(await app.page.isVisible('#sweep-share')), app.errors.join(' | '));
  await app.close();

  // The privacy page (once the store-readiness pages are in dist/) reads its contact line the same way.
  if (existsSync(path.join(copy, 'privacy.html'))) {
    app = await open({}, { at: '/privacy.html' });
    check('the privacy page reads the contact address from the server', (await app.page.textContent('[data-contact]')).includes('hello@check.test'));
    await app.close();
  }
} finally {
  await browser.close();
  files.close();
  rmSync(copy, { recursive: true, force: true });
}
for (const { name, ok, detail } of results) console.log(`${ok ? 'ok  ' : 'FAIL'}  ${name}${ok || !detail ? '' : `\n      ${detail}`}`);
const failed = results.filter(result => !result.ok).length;
console.log(failed ? `${failed} of ${results.length} failed.` : `All ${results.length} passed. This checks the wiring in a desktop browser; nothing here has run on an iPhone.`);
process.exit(failed ? 1 : 0);
