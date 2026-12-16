// Chooses the logo and remakes everything that shows it, in one go:
//   node tools/use-logo.mjs luna          (settle, luna, sweep or queue)
// 1. store/logo.txt: the one place the choice is kept;
// 2. dist/icons/ and the mark inside the app, in dist/index.html (tools/build-icons.cjs);
// 3. preview/quiet-list.html, which carries the same mark (tools/build-preview.mjs);
// 4. store/graphics/: both store icons and the Play feature graphic (tools/store-shots.mjs --only graphics).
// It does not retake the screenshots (they show the mark too) or deploy: the list of what is left is printed at
// the end. Needs Playwright with Chromium.
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { root, CHOICE, LOGOS, checkLogo } from './logo.mjs';

const logo = process.argv[2];
try { checkLogo(logo); } catch { console.error(`Usage: node tools/use-logo.mjs <${Object.keys(LOGOS).join('|')}>`); process.exit(1); }

const file = path.join(root, CHOICE);
writeFileSync(file, readFileSync(file, 'utf8').replace(/^(?!#).*\S.*$/m, logo));
console.log(`${CHOICE}: ${logo}`);
const run = (...args) => execFileSync(process.execPath, args.map(arg => (arg.startsWith('tools/') ? path.join(root, arg) : arg)), { stdio: 'inherit', cwd: root });
run('tools/build-icons.cjs');
run('tools/build-preview.mjs');
run('tools/store-shots.mjs', '--only', 'graphics');
console.log(`
Every icon, the in-app mark and the store graphics are now "${logo}". Still to do, in this order:
  1. Commit and deploy, so https://YOUR-DOMAIN/icons/ serves the new icons (Bubblewrap and phones read them there).
  2. Retake the screenshots, which show the in-app mark: node tools/store-shots.mjs
  3. Android: build the app after the deploy (store/android/README.md). One already built keeps its old icon until rebuilt.
  4. iPhone: drop store/graphics/app-store-icon-1024.png on AppIcon in Xcode again (store/ios/README.md).
  5. Upload store/graphics/ to the Play listing.`);
