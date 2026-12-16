// Draws the app's own icons (dist/icons/) and the mark inside the app (`#i-mark` in dist/index.html) from the
// logo named in store/logo.txt. Needs Playwright with Chromium.
//   node tools/build-icons.cjs
// To choose another logo, run `node tools/use-logo.mjs <name>` instead: it changes store/logo.txt, runs this,
// and remakes the store's icons and graphics from the same choice.
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');

(async () => {
  const { root, chosenLogo, drawIcon, markSymbol, MARK_SYMBOL } = await import('./logo.mjs');
  const logo = chosenLogo(), out = path.join(root, 'dist', 'icons');
  const browser = await chromium.launch();
  try {
    const write = (name, data) => { fs.writeFileSync(path.join(out, name), data); console.log(`dist/icons/${name}`); };
    write('icon-192.png', (await drawIcon(browser, logo, 'rounded', 192)).png);
    const rounded = await drawIcon(browser, logo, 'rounded', 512);
    write('icon-512.png', rounded.png);
    write('icon.svg', rounded.svg);                                                      // the browser tab and the privacy and support pages
    write('maskable-512.png', (await drawIcon(browser, logo, 'maskable', 512)).png);     // the phone cuts its own shape from it
    write('monochrome-512.png', (await drawIcon(browser, logo, 'monochrome', 512)).png); // Android's one-colour icon, once the web manifest lists it
    write('apple-touch-icon.png', (await drawIcon(browser, logo, 'square', 180)).png);   // iPhone rounds the corners itself
  } finally {
    await browser.close();
  }

  // The mark in the app's header and empty list. The old mark's metal gradient goes too, once nothing paints with it.
  const file = path.join(root, 'dist', 'index.html');
  let html = fs.readFileSync(file, 'utf8');
  if (!MARK_SYMBOL.test(html)) throw Error('dist/index.html has no <symbol id="i-mark"> to replace.');
  html = html.replace(MARK_SYMBOL, markSymbol(logo));
  const metal = /\s*<linearGradient id="g-metal"[\s\S]*?<\/linearGradient>/;
  const elsewhere = ['app.js', 'style.css'].some(name => fs.readFileSync(path.join(root, 'dist', name), 'utf8').includes('g-metal'));
  if (metal.test(html) && !elsewhere && !html.replace(metal, '').includes('#g-metal')) html = html.replace(metal, '').replace(/\s*<defs>\s*<\/defs>/, '');
  fs.writeFileSync(file, html);
  console.log(`dist/index.html: the in-app mark is now "${logo}".`);
  if (!fs.readFileSync(path.join(root, 'dist', 'manifest.webmanifest'), 'utf8').includes('monochrome-512.png')) {
    console.log('To use the one-colour icon on Android, add to "icons" in dist/manifest.webmanifest:\n  { "src": "icons/monochrome-512.png", "sizes": "512x512", "type": "image/png", "purpose": "monochrome" }');
  }
})().catch(error => { console.error(error.message); process.exit(1); });
