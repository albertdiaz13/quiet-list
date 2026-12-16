// Runs by itself after every `npx cap copy ios` or `npx cap sync ios` (package.json, "capacitor:copy:after").
// Capacitor has just copied ../../dist into the Xcode project. This puts native-bridge.js beside that copy and
// loads it first on every page of it. dist/ itself is never touched, so the web app stays exactly as it is.
import { readFileSync, writeFileSync, copyFileSync, readdirSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

if ((process.env.CAPACITOR_PLATFORM_NAME ?? 'ios') !== 'ios') process.exit(0);
const here = path.dirname(fileURLToPath(import.meta.url));
const pages = path.resolve(process.argv[2] ?? path.join(here, 'ios/App/App/public'));        // another folder can be named, which is how tools/check-ios-bridge.mjs tries this out
if (!existsSync(path.join(pages, 'index.html'))) { console.error(`No copied app at ${pages}. Run \`npx cap add ios\` first, then \`npx cap sync ios\`.`); process.exit(1); }

const config = JSON.parse(process.env.CAPACITOR_CONFIG || readFileSync(path.join(here, 'capacitor.config.json'), 'utf8'));
const server = String(config.plugins?.QuietList?.server ?? '');
if (!/^https:\/\/[a-z0-9.-]+\/?$/i.test(server) || /\.example\/?$/.test(server)) {
  console.warn('capacitor.config.json: plugins.QuietList.server is not set to your own https address, so accounts and sync will not work in this build.');
}
const tag = `<script src="native-bridge.js" data-server="${server.replace(/[^a-z0-9.:/-]/gi, '')}"></script>`;

copyFileSync(path.join(here, 'native-bridge.js'), path.join(pages, 'native-bridge.js'));
let changed = 0;
for (const name of readdirSync(pages).filter(file => file.endsWith('.html'))) {
  const file = path.join(pages, name), html = readFileSync(file, 'utf8');
  if (html.includes('native-bridge.js') || !/<script\b/.test(html)) continue;
  writeFileSync(file, html.replace(/<script\b/, `${tag}\n<script`));        // before the page's first script, so it is there when the app starts
  changed += 1;
}
console.log(`native-bridge.js added to ${changed} page${changed === 1 ? '' : 's'} of the copied app.`);
