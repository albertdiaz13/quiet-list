// Store screenshots and graphics, taken from the running app so they can be retaken after any change.
//
//   node tools/store-shots.mjs                    every screenshot and graphic
//   node tools/store-shots.mjs --only 2,5         some of them: frame numbers, a word from a frame's name
//                                                 (--only sweep), `screenshots`, or `graphics`
//   node tools/store-shots.mjs --sizes iphone-6.9,android-tall     other sizes than the default three
//   node tools/store-shots.mjs --raw /some/folder also save the bare app screens there, for aiming a frame
//
// The graphics are drawn from the logo named in store/logo.txt; change it with `node tools/use-logo.mjs <name>`,
// never here, so the store icon, the app's own icons and the mark inside the app stay one logo.
//
// It starts the app's own server on a free port with an empty in-memory database, opens the app in Chromium
// with invented lists, drives it to five moments, and sets each screen under its caption in a plain phone
// outline. What is on the screen is always the app itself; only the outline, the status bar and the caption
// are drawn here. Needs Playwright with Chromium, like the browser tests (`require('playwright')`).
import { createRequire } from 'node:module';
import { readFileSync, writeFileSync, mkdirSync, existsSync, rmSync } from 'node:fs';
import path from 'node:path';
import { root, chosenLogo, drawIcon, markSvg, wordmarkPath, markSymbol, MARK_SYMBOL } from './logo.mjs';

const require = createRequire(import.meta.url);
const { chromium, devices } = require('playwright');
const read = file => readFileSync(path.join(root, file));
const flag = (name, fallback = null) => { const at = process.argv.indexOf('--' + name); return at > 0 ? process.argv[at + 1] : fallback; };

/* ---------- what to make ---------- */
// The brand's nine colours (brand/brand-kit.html). The set runs loud to quiet, like the mark: ember, moonlight,
// violet, mint, night.
const INK = '#1b0e45', CREAM = '#fff6e0';
// `glow` lights the top left corner and `deep` settles into the bottom right; both are the same hue as the ground.
const GROUNDS = {
  ember: { ground: '#ff6fae', glow: '#ffa3cb', deep: '#f0468f', ink: INK },
  moonlight: { ground: '#ffd27a', glow: '#ffe6b0', deep: '#f7b53c', ink: INK },
  violet: { ground: '#6337d6', glow: '#8f6bff', deep: '#3f1fa3', ink: CREAM },
  mint: { ground: '#a0f2d5', glow: '#d9fff2', deep: '#58d6b4', ink: INK },
  night: { ground: '#1b0d47', glow: '#5a34bd', deep: '#0c061d', ink: CREAM },
};
// Output sizes. `screen` is the phone's width in CSS pixels, `phone` how much of the picture's width the phone
// takes, `safe` the room the app leaves at the top and bottom of its screen (status bar, home indicator).
// App Store: 6.9" and 6.3" iPhones. Google Play: 9:16, the shape its own guidance asks for; `android-tall`
// (within Play's 2.3:1 limit) is there for anyone who prefers a modern phone's shape.
const SIZES = {
  'iphone-6.9': { width: 1320, height: 2868, screen: 440, phone: 0.84, body: 'iphone', safe: [62, 34], agent: devices['iPhone 15 Pro Max']?.userAgent },
  'iphone-6.3': { width: 1206, height: 2622, screen: 402, phone: 0.84, body: 'iphone', safe: [62, 34], agent: devices['iPhone 15 Pro']?.userAgent },
  'android-phone': { width: 1440, height: 2560, screen: 412, phone: 0.74, body: 'android', safe: [0, 20], agent: devices['Pixel 7']?.userAgent },
  'android-tall': { width: 1440, height: 3120, screen: 412, phone: 0.84, body: 'android', safe: [0, 20], agent: devices['Pixel 7']?.userAgent },
};
const DEFAULT_SIZES = ['iphone-6.9', 'iphone-6.3', 'android-phone'];

/* ---------- the five frames ----------
   Each is one small function that takes the app, already open on `list` in `theme`, to the moment to show, and
   waits for that moment to be really there (an element, a stage, a state: never a guessed number of
   milliseconds). Then the picture is composed the same way for all of them (see compose below). To re-aim a
   frame, change its function and nothing else. A function may return a reason instead, when the build it is
   pointed at cannot show its moment: that frame is left out, and an old picture of it is removed. */
const FRAMES = [
  { file: '01-finish-with-a-swipe', caption: ['Finish with', 'a swipe.'], ground: 'ember', theme: 'jewel', list: 'This week', shoot: finishWithASwipe },
  { file: '02-sweep-it-clean', caption: ['Sweep it', 'clean.'], ground: 'moonlight', theme: 'jewel', list: 'Groceries', doneOpen: true, shoot: sweepItClean },
  { file: '03-earn-new-looks', caption: ['Earn', 'new looks.'], ground: 'violet', theme: 'deepsea', list: 'This week', shoot: earnNewLooks },
  { file: '04-type-it-its-dated', caption: ['Type it,', 'it’s dated.'], ground: 'mint', theme: 'light', list: 'Home', typing: true, shoot: typeItItsDated },
  { file: '05-all-your-lists', caption: ['All your lists,', 'one calm screen.'], ground: 'night', theme: 'jewel', list: 'This week', shoot: allYourLists },
];

// 1. A task part-way through the swipe that finishes it. The finger stays down, so the card stays where it is.
async function finishWithASwipe(page) {
  const card = await page.locator('#open .row .text').nth(1).boundingBox();
  await touchAndHold(page, { x: card.x + 60, y: card.y + card.height / 2 }, { dx: 150 });
  await page.waitForSelector('#open .row[data-swipe="complete"]');
}

// 2. A list whose tasks are all done, pulled up past its end and held where it arms: "Release to sweep 6 done".
//    The finger stays down, so nothing has been swept and nothing celebrates: one still, readable moment.
//    (A pull starts only at the end of the list, so the list is scrolled there first. 140px is past the point
//    where it arms on every size here, and no further, so as little of the list as possible slides under the header.)
async function sweepItClean(page) {
  const { width, height } = page.viewportSize();
  await page.evaluate(() => new Promise(done => { const list = document.getElementById('scroller'); list.scrollTop = list.scrollHeight; requestAnimationFrame(() => requestAnimationFrame(done)); }));
  await touchAndHold(page, { x: width / 2, y: height * 0.72 }, { dy: -140, steps: 20, pause: 18 });
  await page.waitForSelector('#push[data-stage="armed"]', { state: 'attached' });
}

// 3. The Rewards sheet. Only a build with the new rewards has it (`#open-rewards` on the Lists screen opens
//    `#rewards-dialog`); the Trophies sheet it replaces is not what the caption promises, so it is never shown.
async function earnNewLooks(page) {
  if (!await page.locator('#open-rewards').count()) return 'this build has no Rewards sheet (#open-rewards); it comes with the reward branch';
  await page.tap('#back');
  await page.waitForSelector('#app[data-view="home"]');
  await page.tap('#open-rewards');
  await page.waitForSelector('#rewards-dialog[open]');
}

// 4. A task being typed with its date in plain words: the chip under the field shows what was understood.
async function typeItItsDated(page) {
  await page.tap('#thought');
  await page.keyboard.type('Dentist fri 3pm', { delay: 15 });
  await page.waitForSelector('#thought-when:not([hidden])');
}

// 5. The Lists screen.
async function allYourLists(page) {
  await page.tap('#back');
  await page.waitForSelector('#app[data-view="home"]');
}

/* ---------- invented sample lists ---------- */
// The app is opened at this moment every time, whatever the real date and hour: 9:41 on a Wednesday, as the
// status bar says. Then "Today 3:00 PM" is never overdue, "fri" is always two days away, and a retake on another
// day, or after three in the afternoon, comes out the same.
const MOMENT = new Date(2027, 0, 13, 9, 41);
function sampleDoc() {
  const two = n => String(n).padStart(2, '0');
  const day = (offset = 0) => { const d = new Date(MOMENT); d.setDate(d.getDate() + offset); return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`; };
  let count = 0;
  const id = () => `shot-${++count}`;
  const open = (text, extra = {}) => ({ id: id(), text, done: false, rev: 1, ...extra });
  const done = text => ({ id: id(), text, done: true, rev: 1 });
  const on = (offset, time, extra = {}) => ({ due: { date: day(offset), ...(time ? { time, at: new Date(`${day(offset)}T${time}:00`).getTime() } : {}), ...extra } });
  const list = (name, color, icon, tasks) => ({ id: id(), name, color, icon, rev: 1, tasks });
  return {
    version: 2,
    lists: [
      list('This week', 'marigold', '🎯', [
        open('Call the dentist', { ...on(0, '15:00'), star: true }), open('Pick up the parcel', on(0)), open('Pay the electricity bill', on(1)),
        open('Book train tickets for Saturday'), open('Ten minutes of stretching', on(0, null, { repeat: 'day' })),
        done('Water the plants'), done('Reply to the landlord'),
      ]),
      list('Groceries', 'green', '🛒', ['Oat milk', 'Lemons', 'Sourdough loaf', 'Olive oil', 'Dark chocolate', 'Fresh basil'].map(done)),
      list('Home', 'coral', '🏠', [
        open('Fix the squeaky door hinge'), open('Hang the new shelf', on(1)), open('Descale the kettle'), open('Water the balcony herbs', on(0, null, { repeat: 'week' })),
        open('Take the bottles to recycling'), open('Measure the window for blinds'), done('Change the hallway bulb'), done('Find the spare keys'),
      ]),
      list('Work', 'cobalt', '💼', [open('Send the March invoice', on(2)), open('Draft Thursday’s slides'), open('Book the meeting room'), done('Renew the software licence'), done('Tidy the shared folder'), done('Answer the survey')]),
      list('Weekend trip', 'aqua', '✈️', [open('Book the cabin'), open('Check the tent pegs'), open('Print the trail map'), open('Charge the headlamps'), done('Ask about the dog sitter')]),
      list('Reading list', 'plum', '📚', [open('The one about octopuses'), open('That essay on slow mornings'), done('Finish the garden book')]),
      list('Gift ideas', 'pink', '🎁', [open('Tea sampler for the neighbours'), open('A puzzle with 1,000 pieces')]),
    ],
    // 137 tasks cleared in nine clean sweeps (`tally`, where the app keeps them: six rewards earned, 33 to Party
    // poppers), and a nine-day streak today (`stats.days`). No `stats.cleared`: that is the old count of finished
    // lists, which the new rewards only carry over.
    tally: { swept: 137, sweeps: 9 },
    stats: { days: Object.fromEntries([4, 6, 3, 5, 2, 7, 4, 3, 5].map((n, back) => [day(-back), n])) },
  };
}

/* ---------- driving the app ---------- */
// One finger goes down and moves, and is never lifted: the gesture stays open for the photograph. `pause`: ms
// between moves (a slow, deliberate pull is what the app takes for a pull rather than a scroll).
async function touchAndHold(page, from, { dx = 0, dy = 0, steps = 14, pause = 14 } = {}) {
  const cdp = await page.context().newCDPSession(page);
  const send = (type, x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: [{ x, y }] });
  await send('touchStart', from.x, from.y);
  for (let i = 1; i <= steps; i++) { await send('touchMove', from.x + dx * i / steps, from.y + dy * i / steps); await page.waitForTimeout(pause); }
}
// Waits until nothing that ends is still moving (the slow drift of light behind the lists never ends, and is left
// alone). Something still going after five seconds is not waited for: compose() shows it at its end instead.
const atRest = page => page.waitForFunction(() => document.getAnimations().every(a => a.playState !== 'running' || a.effect?.getComputedTiming().endTime === Infinity), null, { timeout: 5000 })
  .catch(() => {}).then(() => page.waitForTimeout(120));
// Makes the picture one composed instant, the same at every retake: no focus ring left by a tap (unless the frame
// is about typing, where the field's own focus is what a person sees), every animation that ends shown at its end,
// every one that never ends set to its first moment, and nothing drawn frame by frame (a canvas) moving on.
async function compose(page, frame) {
  if (!frame.typing) { await page.evaluate(() => document.activeElement?.blur?.()); await atRest(page); }
  await page.evaluate(() => {
    for (const animation of document.getAnimations()) {
      try {
        if (animation.effect?.getComputedTiming().endTime === Infinity) { animation.pause(); animation.currentTime = 0; } else animation.finish();
      } catch { animation.pause(); }
    }
    window.requestAnimationFrame = () => 0;
  });
  await page.waitForTimeout(60);
}

async function capture(browser, base, doc, size, frame, layout) {
  const context = await browser.newContext({
    viewport: { width: size.screen, height: layout.view }, deviceScaleFactor: 3, hasTouch: true, isMobile: true,
    userAgent: size.agent, locale: 'en-US', colorScheme: 'dark',
  });
  await context.clock.setSystemTime(MOMENT);                    // (the clock then runs on from there as usual)
  const ui = { theme: frame.theme, activeId: doc.lists.find(l => l.name === frame.list).id, doneOpen: !!frame.doneOpen };
  await context.addInitScript(([lists, prefs, safe]) => {
    localStorage.setItem('quiet-list-v1', lists);
    localStorage.setItem('quiet-list-ui', prefs);
    // The same sparkle every time: celebrations draw from Math.random, and a retake should not reshuffle them.
    let seed = 20261216;
    Math.random = () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
    // The room a real phone asks the app to leave clear (headless Chromium reports none).
    addEventListener('DOMContentLoaded', () => { const style = document.documentElement.style; style.setProperty('--sat', safe[0] + 'px'); style.setProperty('--sab', safe[1] + 'px'); });
  }, [JSON.stringify(doc), JSON.stringify(ui), size.safe]);
  const page = await context.newPage();
  const problems = [];
  page.on('pageerror', error => problems.push(error.message));
  page.on('console', message => { if (message.type() === 'error') problems.push(message.text()); });
  try {
    await page.goto(base);
    await page.waitForSelector('#content');
    await page.evaluate(() => document.fonts.ready);
    await atRest(page);
    const skipped = await frame.shoot(page);
    if (skipped) return { skipped };
    await atRest(page);
    await compose(page, frame);
    const bar = await page.evaluate(() => document.querySelector('meta[name="theme-color"]')?.content || '#120a24');
    const png = await page.screenshot();
    if (problems.length) throw Error(`${frame.file}: the app reported ${problems.join(' | ')}`);
    return { png, bar };
  } finally {
    await context.close();
  }
}

/* ---------- the picture: caption, ground, phone outline ---------- */
const FONT = `data:font/woff2;base64,${read('dist/fonts/bricolage-grotesque-latin.woff2').toString('base64')}`;
const FACE = `@font-face { font-family: "Bricolage Grotesque"; font-weight: 200 800; src: url(${FONT}) format("woff2"); }`;
const px = n => `${Math.round(n * 100) / 100}px`;

// Everything is measured from the picture's width, so both iPhone sizes come out as the same picture.
function layoutOf(size) {
  const W = size.width, phone = W * size.phone, bezel = W * 0.0125, k = (phone - 2 * bezel) / size.screen;       // k: picture pixels per CSS pixel of the app
  const top = W * 0.43, bar = size.body === 'android' ? 30 * k : 0;                                                // Android draws its status bar above the page; iPhone lets the page run under it
  const seen = size.height - top - bezel - bar;                                                                    // how much of the app's screen is in the picture before the phone runs off the bottom
  return { W, phone, bezel, k, top, bar, left: (W - phone) / 2, view: Math.round(seen / k) };
}

// The phone's own status bar glyphs: iPhone's (signal bars, Wi-Fi arcs, a battery on its side) and Android's
// (a Wi-Fi fan, a signal wedge, an upright battery).
const STATUS = {
  iphone: `<svg viewBox="0 0 70 14" aria-hidden="true"><g fill="currentColor"><rect x="0" y="9" width="3.4" height="5" rx="1"/><rect x="5" y="6.5" width="3.4" height="7.5" rx="1"/><rect x="10" y="3.5" width="3.4" height="10.5" rx="1"/><rect x="15" y="0.5" width="3.4" height="13.5" rx="1"/></g><g fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round"><path d="M25.5 5.4a11.4 11.4 0 0 1 15 0M28.4 8.6a7 7 0 0 1 9.2 0"/></g><circle cx="33" cy="12" r="1.7" fill="currentColor"/><rect x="46.6" y="1" width="20.8" height="12" rx="3.8" fill="none" stroke="currentColor" stroke-opacity=".45" stroke-width="1.2"/><rect x="48.4" y="2.8" width="17.2" height="8.4" rx="2.3" fill="currentColor"/><path d="M68.6 5v4a2.2 2.2 0 0 0 0-4z" fill="currentColor" fill-opacity=".5"/></svg>`,
  android: `<svg viewBox="0 0 52 16" aria-hidden="true"><path d="M8 15 .4 5.9a11.8 11.8 0 0 1 15.2 0Z" fill="currentColor"/><path d="M19 15h13V2Z" fill="currentColor"/><rect x="40" y="2.2" width="8.4" height="13.6" rx="1.8" fill="none" stroke="currentColor" stroke-width="1.4"/><rect x="42.6" y=".5" width="3.2" height="2.2" rx=".7" fill="currentColor"/><rect x="41.6" y="5.6" width="5.2" height="8.6" rx=".8" fill="currentColor"/></svg>`,
};

function frameHtml(size, frame, shot) {
  const { W, phone, bezel, k, top, bar, left } = layoutOf(size), g = GROUNDS[frame.ground], iphone = size.body === 'iphone';
  const radius = (iphone ? 56 : 34) * k;
  return `<!doctype html><meta charset="utf-8"><style>
${FACE}
html, body { margin: 0; }
body { position: relative; width: ${size.width}px; height: ${size.height}px; overflow: hidden; font-family: "Bricolage Grotesque", sans-serif; color: ${g.ink};
  --ground: ${g.ground};
  background: radial-gradient(95% 42% at 8% 0%, ${g.glow}, transparent 72%), radial-gradient(120% 55% at 100% 100%, ${g.deep}, transparent 75%), var(--ground); }
h1 { position: absolute; left: ${px(left)}; right: ${px(left)}; bottom: ${px(size.height - top + W * 0.07)}; margin: 0; font-size: ${px(W * 0.134)}; line-height: 0.98; letter-spacing: -0.018em; font-weight: 800; font-variation-settings: "opsz" 96; }
h1 span { display: block; white-space: nowrap; width: max-content; }
h1 span + span { font-weight: 580; }                 /* loud to quiet: a headline loses weight as it goes (brand kit, Type) */
.phone { position: absolute; left: ${px(left)}; top: ${px(top)}; width: ${px(phone)}; height: ${px(size.height)}; border-radius: ${px(radius + bezel)} ${px(radius + bezel)} 0 0; background: #0b0814;
  box-shadow: inset 0 0 0 ${px(W * 0.0022)} #4a3f66, inset 0 0 0 ${px(W * 0.0046)} #15101f,
    0 ${px(W * 0.05)} ${px(W * 0.11)} ${px(-W * 0.012)} color-mix(in oklch, var(--ground) 34%, #05020f 66%), 0 ${px(W * 0.012)} ${px(W * 0.03)} rgb(5 2 15 / 0.28); }
.screen { position: absolute; left: ${px(bezel)}; top: ${px(bezel)}; width: ${px(phone - 2 * bezel)}; height: ${px(size.height)}; border-radius: ${px(radius)} ${px(radius)} 0 0; overflow: hidden; background: ${shot.bar}; }
.screen img { position: absolute; left: 0; top: ${px(bar)}; width: 100%; display: block; }
.status { position: absolute; left: 0; right: 0; top: 0; height: ${px((iphone ? size.safe[0] : 30) * k)}; display: flex; align-items: center; justify-content: space-between; box-sizing: border-box;
  padding: ${iphone ? `${px(8 * k)} ${px(40 * k)} 0 ${px(52 * k)}` : `0 ${px(22 * k)} 0 ${px(24 * k)}`}; color: #fff; font: 600 ${px((iphone ? 17 : 14.5) * k)}/1 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; letter-spacing: -0.01em; }
.status.dark { color: #0b0814; }
.status svg { height: ${px((iphone ? 13 : 11.5) * k)}; width: auto; }
.island { position: absolute; left: 50%; top: ${px(13.5 * k)}; width: ${px(124 * k)}; height: ${px(36 * k)}; margin-left: ${px(-62 * k)}; border-radius: 99px; background: #000; }
</style>
<h1>${frame.caption.map(line => `<span>${line}</span>`).join('')}</h1>
<div class="phone"><div class="screen"><img id="shot" src="data:image/png;base64,${shot.png.toString('base64')}" alt="">
  <div class="status" id="status"><span>${iphone ? '9:41' : '9:30'}</span>${STATUS[size.body]}</div>${iphone ? '<div class="island"></div>' : ''}</div></div>
<script>
  // A caption line too long for the phone's width is set smaller; the rest keep the one size.
  const title = document.querySelector('h1'), room = ${phone};
  document.fonts.ready.then(() => {
    const widest = Math.max(...[...title.children].map(line => line.getBoundingClientRect().width));
    if (widest > room) title.style.fontSize = parseFloat(getComputedStyle(title).fontSize) * room / widest + 'px';
    // The status bar is written in whichever of light or dark reads on what the app drew behind it.
    const shot = document.getElementById('shot');
    const read = () => {
      const canvas = Object.assign(document.createElement('canvas'), { width: 40, height: 4 });
      const ctx = canvas.getContext('2d');
      ${iphone ? `ctx.drawImage(shot, 0, 0, shot.naturalWidth, ${size.safe[0] * 3}, 0, 0, 40, 4);` : `ctx.fillStyle = '${shot.bar}'; ctx.fillRect(0, 0, 40, 4);`}
      const data = ctx.getImageData(0, 0, 40, 4).data;
      let light = 0;
      for (let i = 0; i < data.length; i += 4) light += (0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2]) / 255;
      document.getElementById('status').classList.toggle('dark', light / (data.length / 4) > 0.5);
      document.body.dataset.ready = '1';
    };
    if (shot.complete) read(); else shot.onload = read;
  });
</script>`;
}

/* ---------- graphics from the chosen logo ---------- */
function featureHtml(logo) {
  const mark = markSvg(logo, 'night'), wordmark = wordmarkPath(logo);
  return `<!doctype html><meta charset="utf-8"><style>
${FACE}
html, body { margin: 0; }
body { position: relative; width: 1024px; height: 500px; overflow: hidden; font-family: "Bricolage Grotesque", sans-serif;
  background: radial-gradient(70% 120% at 16% 0%, #5a34bd, transparent 70%), radial-gradient(60% 90% at 100% 100%, #0c061d, transparent 80%), #27125e; }
.mark { position: absolute; right: -128px; top: -40px; width: 580px; height: 580px; }
.mark svg { width: 100%; height: 100%; display: block; }
.words { position: absolute; left: 92px; top: 150px; width: 452px; }
.words svg { display: block; width: 100%; height: auto; overflow: visible; }
p { margin: 34px 0 0 4px; color: #d9cff4; font-size: 40px; font-weight: 560; letter-spacing: -0.015em; line-height: 1; }
</style>
<div class="mark">${mark}</div>
<div class="words"><svg id="words" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Quiet List">${wordmark}</svg><p>Turn the noise down.</p></div>
<script>
  // The lockup's letters, without its small mark: the picture already has the mark, large, beside them.
  const svg = document.getElementById('words'), box = svg.firstElementChild.getBBox();
  svg.setAttribute('viewBox', [box.x, box.y, box.width, box.height].join(' '));
  document.fonts.ready.then(() => { document.body.dataset.ready = '1'; });
</script>`;
}

/* ---------- writing files ---------- */
// Screenshots are saved as JPEG: the app lays a fine grain over its backgrounds, which a PNG has to store dot by
// dot (over 2 MB a picture), and at this quality the two cannot be told apart at twice life size. Both stores
// take JPEG screenshots. The icons and the feature graphic are flat colour and stay PNG.
const JPEG = { type: 'jpeg', quality: 92 };
// Whether a PNG carries transparency, read from its header: the App Store refuses an icon that does.
const hasAlpha = png => png[25] === 4 || png[25] === 6;
const opaque = (picture, width, height) => {
  if (picture.readUInt32BE(16) !== width || picture.readUInt32BE(20) !== height || hasAlpha(picture)) throw Error(`Expected a ${width}x${height} PNG without transparency.`);
  return { picture, width, height };
};
async function render(browser, html, width, height, format = { type: 'png' }) {
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 1 });
  await page.setContent(html);
  await page.waitForSelector('body[data-ready]');
  const picture = await page.screenshot(format);
  await page.close();
  return format.type === 'png' ? opaque(picture, width, height) : { picture, width, height };
}
// The store icons: the full square (each store rounds the corners itself), from the same drawing as the app's own.
const storeIcon = async (browser, logo, size) => opaque((await drawIcon(browser, logo, 'square', size)).png, size, size);
function save(file, { picture, width, height }) {
  const target = path.join(root, file);
  mkdirSync(path.dirname(target), { recursive: true });
  writeFileSync(target, picture);
  console.log(`${file}  ${width}x${height}  ${(picture.length / 1024).toFixed(0)} kB`);
}

/* ---------- run ---------- */
const logo = chosenLogo();
const sizes = flag('sizes', DEFAULT_SIZES.join(',')).split(',');
for (const name of sizes) if (!SIZES[name]) { console.error(`--sizes takes: ${Object.keys(SIZES).join(', ')}`); process.exit(1); }
// --only: frame numbers ("2"), words from a frame's file name ("sweep"), "screenshots" or "graphics", comma-separated.
const only = flag('only')?.toLowerCase().split(',').map(word => word.trim()).filter(Boolean) ?? null, raw = flag('raw');
const isNumber = word => /^\d+$/.test(word);
const frameWanted = (frame, n) => !only || only.some(word => word === 'screenshots' || word === String(n) || (!isNumber(word) && word !== 'graphics' && frame.file.includes(word)));
const graphicWanted = file => !only || only.some(word => word === 'graphics' || (!isNumber(word) && word !== 'screenshots' && path.basename(file).includes(word)));
if (FRAMES.some(frameWanted) && read('dist/index.html').toString().match(MARK_SYMBOL)?.[0] !== markSymbol(logo)) {
  console.warn(`Note: the mark inside the app (dist/index.html) is not the "${logo}" logo of store/logo.txt, so these screenshots show a
different logo from the store icon. Run \`node tools/use-logo.mjs ${logo}\` first, then retake them.`);
}

// The app's Node server reads its database through node:sqlite, which still announces itself as experimental
// on every start. That one notice is left out; anything else is printed as usual.
const warned = process.listeners('warning');
process.removeAllListeners('warning');
process.on('warning', warning => { if (!(warning.name === 'ExperimentalWarning' && /SQLite/i.test(warning.message))) for (const tell of warned) tell(warning); });
const { startServer } = await import('../server/node.js');

const running = await startServer({ port: 0 });                 // port 0: any free port; the database is in memory and starts empty
const browser = await chromium.launch();
try {
  const doc = sampleDoc();
  for (const name of sizes) {
    const size = SIZES[name], layout = layoutOf(size);
    for (const [index, frame] of FRAMES.entries()) {
      const file = `store/screenshots/${name}/${frame.file}.jpg`;
      if (!frameWanted(frame, index + 1)) continue;
      const shot = await capture(browser, running.url, doc, size, frame, layout);
      if (shot.skipped) {
        console.log(`${file}  left out: ${shot.skipped}`);
        if (existsSync(path.join(root, file))) { rmSync(path.join(root, file)); console.log(`  (the old ${file} is removed, so it cannot be uploaded by mistake)`); }
        continue;
      }
      if (raw) { mkdirSync(raw, { recursive: true }); writeFileSync(path.join(raw, `${name}-${frame.file}.png`), shot.png); }
      save(file, await render(browser, frameHtml(size, frame, shot), size.width, size.height, JPEG));
    }
  }
  const graphics = [
    ['store/graphics/play-feature-graphic-1024x500.png', () => render(browser, featureHtml(logo), 1024, 500)],
    ['store/graphics/play-icon-512.png', () => storeIcon(browser, logo, 512)],
    ['store/graphics/app-store-icon-1024.png', () => storeIcon(browser, logo, 1024)],
  ];
  for (const [file, make] of graphics) if (graphicWanted(file)) save(file, await make());
  if (graphics.some(([file]) => graphicWanted(file))) console.log(`Graphics drawn from the "${logo}" logo (store/logo.txt).`);
} finally {
  await browser.close();
  running.server.close();
  running.db.close();
}
