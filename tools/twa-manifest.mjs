// The Android wrapper's settings (store/android/twa-manifest.json, read by Bubblewrap), kept in step with the
// web app's own manifest so the two cannot drift apart.
//
//   node tools/twa-manifest.mjs                      check the file against dist/manifest.webmanifest
//   node tools/twa-manifest.mjs --write              rewrite it from the web manifest, placeholder address kept
//   node tools/twa-manifest.mjs --host lists.example.com --out ~/quiet-list-android/twa-manifest.json
//                                                    a filled copy to build from, outside this repository
//   also: --package com.example.quietlist  --version 1.0.1  --code 2  --web-manifest <another manifest file>
//
// Nothing here talks to the network or needs Bubblewrap installed.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const flag = (name, fallback = null) => { const at = process.argv.indexOf('--' + name); return at > 0 ? process.argv[at + 1] : fallback; };
const has = name => process.argv.includes('--' + name);
const PLACEHOLDER = 'your-domain.example';
const FILE = path.join(root, 'store/android/twa-manifest.json');
// The words Java keeps for itself: Android refuses a package name with one of them as a section.
const JAVA_WORDS = new Set('abstract assert boolean break byte case catch char class const continue default do double else enum extends final finally float for goto if implements import instanceof int interface long native new package private protected public return short static strictfp super switch synchronized this throw throws transient try void volatile while true false null'.split(' '));

// Bubblewrap's own default: the address backwards, then "twa" (lists.example.com gives com.example.lists.twa).
const packageOf = host => [...host.toLowerCase().split('.').reverse().map(part => (JAVA_WORDS.has(part) ? '_' + part : part)), 'twa'].join('.').replace(/[^a-z0-9_.]/g, '_');

function twaFrom(web, { host, packageId = packageOf(host), version = '1.0.0', code = 1 }) {
  const site = `https://${host}`, at = url => new URL(url, `${site}/`);            // the web manifest's addresses are relative to the site's root
  const icon = (icons, purpose, least) => {
    const found = (icons ?? []).filter(i => (i.purpose ?? 'any').split(' ').includes(purpose) && parseInt(i.sizes, 10) >= least).sort((a, b) => parseInt(b.sizes, 10) - parseInt(a.sizes, 10))[0];
    return found ? at(found.src).href : undefined;
  };
  const start = at(web.start_url ?? '/');
  return {
    packageId, host,
    name: web.name, launcherName: web.short_name ?? web.name,
    display: web.display ?? 'standalone', orientation: web.orientation ?? 'default',
    // One colour for the status bar, the splash screen and the navigation bar, in light and dark alike: the app is dark.
    themeColor: web.theme_color, themeColorDark: web.theme_color,
    navigationColor: web.background_color, navigationColorDark: web.background_color,
    navigationDividerColor: web.background_color, navigationDividerColorDark: web.background_color,
    backgroundColor: web.background_color,
    enableNotifications: true,                       // reminders arrive as the app's own notifications
    startUrl: start.pathname + start.search,
    // The monochrome icon is what Android shows beside a notification; without one it falls back to the full icon.
    iconUrl: icon(web.icons, 'any', 512), maskableIconUrl: icon(web.icons, 'maskable', 512), monochromeIconUrl: icon(web.icons, 'monochrome', 48),
    splashScreenFadeOutDuration: 300,
    signingKey: { path: './android.keystore', alias: 'android' },        // made by Bubblewrap on the owner's computer; never in this repository
    appVersion: version, appVersionName: version, appVersionCode: code,
    // A shortcut's address is handed to Android as it stands, so it is written out in full.
    shortcuts: (web.shortcuts ?? []).map(s => ({ name: s.name, shortName: s.short_name ?? s.name.slice(0, 12), url: at(s.url).href, chosenIconUrl: icon(s.icons, 'any', 96) })),
    generatorApp: 'bubblewrap-cli',
    webManifestUrl: at('manifest.webmanifest').href,
    fallbackType: 'customtabs',
    features: {}, alphaDependencies: { enabled: false },
    enableSiteSettingsShortcut: true, isChromeOSOnly: false, isMetaQuest: false,
    fullScopeUrl: at(web.scope ?? '.').href,
    minSdkVersion: 24,                               // Android 7, the lowest Bubblewrap builds for
    fingerprints: [], additionalTrustedOrigins: [], retainedBundles: [],
    displayOverride: [], protocolHandlers: [], fileHandlers: [], launchHandlerClientMode: '',
  };
}

// What Bubblewrap and Android will refuse, found here instead of half-way through a build.
function problemsIn(twa, webDir) {
  const problems = [];
  const colour = /^#[0-9a-f]{6}$/i, section = /^[a-zA-Z][a-zA-Z0-9_]*$/;
  const sections = String(twa.packageId).split('.');
  if (sections.length < 2 || !sections.every(part => section.test(part) && !JAVA_WORDS.has(part))) problems.push(`packageId "${twa.packageId}" needs two or more sections of letters, digits and _, each starting with a letter and none a Java keyword.`);
  for (const key of ['name', 'launcherName', 'startUrl', 'iconUrl']) if (!twa[key]) problems.push(`${key} is missing.`);
  if ((twa.launcherName ?? '').length > 12) problems.push(`launcherName "${twa.launcherName}" is over 12 characters; a launcher may cut it short.`);
  for (const key of ['themeColor', 'themeColorDark', 'navigationColor', 'navigationColorDark', 'navigationDividerColor', 'navigationDividerColorDark', 'backgroundColor']) if (!colour.test(twa[key] ?? '')) problems.push(`${key} "${twa[key]}" is not a colour like #09081c.`);
  if (!['standalone', 'minimal-ui', 'fullscreen', 'fullscreen-sticky', 'browser'].includes(twa.display)) problems.push(`display "${twa.display}" is not one Bubblewrap knows.`);
  if (!['default', 'any', 'natural', 'landscape', 'portrait', 'portrait-primary', 'portrait-secondary', 'landscape-primary', 'landscape-secondary'].includes(twa.orientation)) problems.push(`orientation "${twa.orientation}" is not one Bubblewrap knows.`);
  if (!Number.isInteger(twa.appVersionCode) || twa.appVersionCode < 1) problems.push('appVersionCode must be a whole number, 1 or more, and go up with every upload.');
  if (twa.minSdkVersion < 24) problems.push('minSdkVersion must be 24 or more.');
  // Every picture it points at must be a real PNG in dist/ of at least the size Android needs.
  const pictures = [[twa.iconUrl, 512], [twa.maskableIconUrl, 512], [twa.monochromeIconUrl, 48], ...twa.shortcuts.map(s => [s.chosenIconUrl, 96])];
  if (twa.shortcuts.length > 4) problems.push('Android takes four shortcuts at most.');
  for (const shortcut of twa.shortcuts) if (!shortcut.url.startsWith(`https://${twa.host.toLowerCase()}/`)) problems.push(`shortcut "${shortcut.name}" must open an address on ${twa.host}.`);
  for (const shortcut of twa.shortcuts) if (!shortcut.chosenIconUrl) problems.push(`shortcut "${shortcut.name}" has no icon of 96 pixels or more.`);
  for (const [url, least] of pictures) {
    if (!url) continue;
    const file = path.join(webDir, new URL(url).pathname);
    try {
      const png = readFileSync(file);
      const width = png.readUInt32BE(16), height = png.readUInt32BE(20);
      if (png.toString('latin1', 1, 4) !== 'PNG' || width < least || height < least) problems.push(`${path.relative(root, file)} is ${width}x${height}; it must be a PNG of ${least} pixels or more.`);
    } catch { problems.push(`${path.relative(root, file)} is missing: ${url} would not load.`); }
  }
  return problems;
}

const webFile = path.resolve(flag('web-manifest', path.join(root, 'dist/manifest.webmanifest')));
const web = JSON.parse(readFileSync(webFile, 'utf8'));
const host = flag('host', PLACEHOLDER), out = flag('out');
if (out && host === PLACEHOLDER) { console.error('--out needs --host with your own address, for example --host lists.example.com'); process.exit(1); }
if (!/^[a-z0-9-]+(\.[a-z0-9-]+)+$/i.test(host)) { console.error(`--host takes an address only, such as lists.example.com: no https://, no path. Got "${host}".`); process.exit(1); }
const twa = twaFrom(web, { host, packageId: flag('package') ?? undefined, version: flag('version') ?? undefined, code: flag('code') ? Number(flag('code')) : undefined });
const problems = problemsIn(twa, path.dirname(webFile));
const text = JSON.stringify(twa, null, 2) + '\n';

if (out) {
  if (problems.length) { console.error(problems.join('\n')); process.exit(1); }
  const target = path.resolve(out.replace(/^~(?=\/|$)/, homedir()));
  if (!path.relative(root, target).startsWith('..')) { console.error('Write the filled copy outside this repository: the signing key will sit beside it.'); process.exit(1); }
  mkdirSync(path.dirname(target), { recursive: true });
  writeFileSync(target, text);
  console.log(`${target}\n  package ${twa.packageId}, version ${twa.appVersion} (${twa.appVersionCode}), ${twa.shortcuts.length} shortcuts, colour ${twa.themeColor}`);
} else if (has('write')) {
  writeFileSync(FILE, text);
  console.log(`store/android/twa-manifest.json rewritten from ${path.relative(root, webFile)}.`);
  if (problems.length) { console.error(problems.join('\n')); process.exit(1); }
} else {
  const kept = JSON.parse(readFileSync(FILE, 'utf8'));
  const drift = Object.keys({ ...kept, ...twa }).filter(key => JSON.stringify(kept[key]) !== JSON.stringify(twa[key]))
    .map(key => `${key}: the file says ${JSON.stringify(kept[key])}, the web manifest gives ${JSON.stringify(twa[key])}`);
  if (drift.length || problems.length) {
    console.error([...drift, ...problems].join('\n'));
    if (drift.length) console.error('Run `node tools/twa-manifest.mjs --write` to bring the file up to date.');
    process.exit(1);
  }
  console.log(`store/android/twa-manifest.json matches ${path.relative(root, webFile)}: ${twa.name}, ${twa.shortcuts.length} shortcuts, colour ${twa.themeColor}, icons present.`);
}
