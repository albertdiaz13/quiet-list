// Browser tests for the primary flows. Needs Playwright with Chromium available to `require`.
// Touch is driven through real touch events (Chrome DevTools Protocol), not synthetic clicks.
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const { chromium, devices } = require('playwright');

const root = path.join(__dirname, '..');
const SETUP = 'e2e-setup-code-not-a-real-secret';
// The single-file preview, wrapped the way a host page would wrap it (no server behind it).
const previewServer = http.createServer((req, res) => {
  res.setHeader('content-type', 'text/html');
  res.end('<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"></head><body>'
    + fs.readFileSync(path.join(root, 'preview/quiet-list.html'), 'utf8') + '</body></html>');
});
let previewBase;

// Every look in Settings ("Match phone" resolves to one of these).
const THEMES = ['jewel', 'noir', 'neon', 'aurora', 'deepsea', 'blossom', 'moonstone', 'gilt', 'sunset', 'light'];
const results = [];
let sample;                // the app's own sample lists (dist/model.js), loaded before the scenarios run
// Collects which sound cues the app asked for, and whether the engine accepted them.
const CUE_RECORDER = () => {
  window.__cues = []; window.__finales = [];
  document.addEventListener('quiet:cue', e => window.__cues.push(e.detail.name + (e.detail.played ? '' : ':skipped')));
  document.addEventListener('quiet:finale', e => window.__finales.push(e.detail.kind + (e.detail.shown ? '' : ':still')));
};
const cues = page => page.evaluate(() => window.__cues.splice(0));
// A device that has used the app before (it has settings): it opens in the sample lists, as every scenario but the
// first-run ones expects. A device with nothing stored starts in "Start here" instead.
const USED_BEFORE = () => { if (!localStorage.getItem('quiet-list-ui')) localStorage.setItem('quiet-list-ui', '{}'); };
let base;
let e2e = null;            // the test server's database, app and the pushes it sent (reminders scenario)
const openTexts = page => page.$$eval('#open .row .t, #open .row .edit-text', nodes => nodes.map(n => n.value ?? n.textContent));
const center = async (page, selector) => {
  const box = await page.locator(selector).first().boundingBox();
  return { x: box.x + box.width / 2, y: box.y + box.height / 2, box };
};
// Settings keeps theme, task cards and surface one tap deeper (Look → Fine-tune), and the assistant connection
// under Advanced: each opens its panel when it is closed.
const reveal = (page, id) => page.evaluate(id => { const b = document.getElementById(id); if (b.getAttribute('aria-expanded') !== 'true') b.click(); }, id).then(() => page.waitForTimeout(350));
const fineTune = page => reveal(page, 'fine-tune');
// Moves one finger through the given points.
async function finger(page, points, { hold = 0, steps = 10 } = {}) {
  const cdp = await page.context().newCDPSession(page);
  const send = (type, p) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: p ? [{ x: p.x, y: p.y }] : [] });
  await send('touchStart', points[0]);
  if (hold) await page.waitForTimeout(hold);
  for (let i = 1; i < points.length; i++) {
    for (let s = 1; s <= steps; s++) {
      await send('touchMove', { x: points[i - 1].x + (points[i].x - points[i - 1].x) * s / steps, y: points[i - 1].y + (points[i].y - points[i - 1].y) * s / steps });
      await page.waitForTimeout(12);
    }
  }
  await page.waitForTimeout(40);
  await send('touchEnd');
  await cdp.detach();
  await page.waitForTimeout(700);
}

async function run(name, contextOptions, body, url = '/') {
  if (process.env.ONLY && !new RegExp(process.env.ONLY, 'i').test(name)) return;      // ONLY=theme node tests/e2e.cjs
  const browser = await chromium.launch();
  const { theme, fixture, expected, firstRun, ...deviceOptions } = contextOptions;       // `expected`: console messages the scenario causes on purpose
  const context = await browser.newContext(deviceOptions);
  if (fixture) await context.addInitScript(doc => { if (!localStorage.getItem('quiet-list-v1')) localStorage.setItem('quiet-list-v1', doc); }, JSON.stringify(fixture));
  if (contextOptions.theme) await context.addInitScript(theme => { if (!localStorage.getItem('quiet-list-ui')) localStorage.setItem('quiet-list-ui', JSON.stringify({ theme })); }, contextOptions.theme);
  if (!firstRun) await context.addInitScript(USED_BEFORE);
  await context.addInitScript(CUE_RECORDER);
  const page = await context.newPage();
  const problems = [];
  page.on('console', m => { if (['error', 'warning'].includes(m.type()) && !expected?.test(m.text())) problems.push(m.text()); });
  page.on('pageerror', e => problems.push('pageerror: ' + e.message));
  try {
    await page.goto(url === '/preview' ? previewBase : base + url);
    await page.waitForSelector('#open .row');
    await page.waitForTimeout(450);
    await body(page);
    assert.deepEqual(problems, [], 'console errors or CSP violations');
    results.push(['ok', name]);
  } catch (error) {
    results.push(['FAIL', name, error.message.split('\n').slice(0, 22).join('\n   ')]);
    await page.screenshot({ path: path.join(root, 'tests', `fail-${name.replace(/\W+/g, '-')}.png` ) }).catch(() => {});
  }
  await browser.close();
}

const layoutChecks = async page => {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  assert.ok(overflow <= 0, 'no sideways scroll');
  const small = await page.$$eval('#list button, #list input', nodes => nodes.filter(n => n.offsetParent && !n.closest('[inert]'))
    .map(n => { const target = n.closest('label') || n; const r = target.getBoundingClientRect(); return { id: n.id || n.className, w: r.width, h: r.height }; })
    .filter(r => (r.w < 44 || r.h < 44) && !/^$/.test(r.id) && r.id !== 'add-btn' && !/pager/.test(r.id)));
  const realSmall = small.filter(r => r.w < 28 || r.h < 28);
  assert.deepEqual(realSmall, [], 'touch targets');
  // A whole fingertip (44px) where the app now gives one: the header's buttons, the pager dots (seven or eight of them
  // share a narrow phone, at 36px at least), the editing tools and the row and step controls.
  const fingertip = await page.$$eval('#list-bar button, #pager button, .edit-tools button, #list .handle, #list .row-x, #list .step-x, #list .steps-chip, #done-toggle',
    nodes => nodes.filter(n => n.offsetParent && !n.closest('[inert]')).map(n => { const r = n.getBoundingClientRect(), crowded = n.parentNode.id === 'pager' && n.parentNode.children.length > 6;
      const after = getComputedStyle(n, '::after'), reach = after.position === 'absolute' ? Math.max(0, -parseFloat(after.top) || 0) : 0;      // (a dot's reach upward is drawn by ::after)
      return { id: n.id || n.className || 'pager dot', w: r.width, h: r.height + reach, need: crowded ? 36 : 44 }; }).filter(r => r.w < r.need || r.h < 44));
  assert.deepEqual(fingertip, [], 'touch targets of 44px');
  // The dots' reach never lands on the list under them, nor on the count above them.
  assert.deepEqual(await page.evaluate(() => [...document.querySelectorAll('#pager button')].filter(n => n.offsetParent).flatMap(n => {
    const r = n.getBoundingClientRect(), x = r.left + r.width / 2, list = document.getElementById('scroller').getBoundingClientRect(), count = document.getElementById('count').getBoundingClientRect();
    return [list.top + 1, count.bottom - 1].filter(y => y > 0 && y < innerHeight && document.elementFromPoint(x, y)?.closest('#pager')).map(y => `${n.getAttribute('aria-label')} at ${Math.round(y)}`);
  })), [], 'pager dots keep off the list and the count');
  const unnamed = await page.$$eval('button, input, textarea', nodes => nodes.filter(n => n.type !== 'file' && !n.hidden
    && !(n.getAttribute('aria-label') || n.textContent.trim() || (n.id && document.querySelector(`label[for="${n.id}"]`))
      || n.closest('label')?.textContent.trim() || document.getElementById(n.getAttribute('aria-labelledby') || '')?.textContent.trim())).map(n => n.outerHTML.slice(0, 80)));
  assert.deepEqual(unnamed, [], 'every control has an accessible name');
};

const touchFlows = async page => {
  await layoutChecks(page);
  const start = await openTexts(page);
  assert.equal(start.length, 5);

  // add with the + button
  await page.tap('#fab');
  assert.equal(await page.evaluate(() => document.activeElement.id), 'thought');
  await page.keyboard.type('Buy stamps');
  await page.keyboard.press('Enter');
  await page.waitForTimeout(500);
  assert.equal((await openTexts(page))[0], 'Buy stamps');
  assert.equal(await page.evaluate(() => document.activeElement.id), 'thought', 'stays ready for the next thought');
  await page.locator('#title').tap();

  // pull down to add
  await page.evaluate(() => document.activeElement.blur());
  const top = await center(page, '#open .row:nth-child(2) .text');
  await finger(page, [top, { x: top.x, y: top.y + 190 }]);
  assert.equal(await page.evaluate(() => document.activeElement.id), 'thought', 'pull focuses the capture field');
  await page.evaluate(() => document.activeElement.blur());
  // a short pull does nothing
  await finger(page, [top, { x: top.x, y: top.y + 50 }]);
  assert.notEqual(await page.evaluate(() => document.activeElement.id), 'thought');

  // swipe right completes
  let row = await center(page, '#open .row:nth-child(1) .text');
  await finger(page, [row, { x: row.x + 170, y: row.y + 4 }]);
  assert.deepEqual(await openTexts(page), start);
  assert.match(await page.textContent('#count'), /5 open · 2 done/);
  // a short swipe springs back
  row = await center(page, '#open .row:nth-child(1) .text');
  await finger(page, [row, { x: row.x + 40, y: row.y }]);
  assert.deepEqual(await openTexts(page), start);

  // swipe left deletes, Undo restores
  await finger(page, [row, { x: row.x - 170, y: row.y }]);
  assert.deepEqual(await openTexts(page), start.slice(1));
  assert.equal(await page.isVisible('#toast'), true);
  await page.tap('#toast-undo');
  await page.waitForTimeout(400);
  assert.deepEqual(await openTexts(page), start);

  // vertical scroll gesture must not swipe or edit anything
  await finger(page, [row, { x: row.x + 6, y: row.y - 120 }]);
  assert.deepEqual(await openTexts(page), start);
  assert.equal(await page.locator('.card.editing').count(), 0);
  await page.evaluate(() => { document.getElementById('scroller').scrollTop = 0; });

  // drag by the grip: first item to third place
  const grip = await center(page, '#open .row:nth-child(1) .handle');
  const third = await center(page, '#open .row:nth-child(3) .handle');
  await finger(page, [grip, { x: grip.x, y: third.y + 12 }]);
  assert.deepEqual(await openTexts(page), [start[1], start[2], start[0], start[3], start[4]]);

  // press and hold, then drag: last item to the top
  const last = await center(page, '#open .row:nth-child(5) .text');
  const first = await center(page, '#open .row:nth-child(1) .text');
  await finger(page, [last, { x: last.x, y: first.y - 14 }], { hold: 560 });
  assert.deepEqual(await openTexts(page), [start[4], start[1], start[2], start[0], start[3]]);
  assert.equal(await page.locator('.card.editing').count(), 0, 'drag does not open the editor');

  // tap to edit in place
  await page.tap('#open .row:nth-child(1) button.text');
  await page.keyboard.type(' today');
  await page.tap('.tool-save');
  assert.equal((await openTexts(page))[0], start[4] + ' today');

  // swipe the title bar to change list, and back
  const bar = await center(page, '#title');
  await finger(page, [bar, { x: bar.x - 150, y: bar.y }]);
  assert.equal(await page.textContent('#title'), 'Weekend');
  await finger(page, [bar, { x: bar.x + 150, y: bar.y }]);
  assert.equal(await page.textContent('#title'), 'Brain dump');

  // home and back, including the browser's own Back
  await page.tap('#back');
  await page.waitForTimeout(450);
  assert.equal(await page.getAttribute('#app', 'data-view'), 'home');
  assert.equal(await page.evaluate(() => document.getElementById('list').inert), true);
  await layoutChecks(page);
  await page.tap('#lists .tile-row:nth-child(4) .tile-open');
  await page.waitForTimeout(450);
  assert.equal(await page.textContent('#title'), 'Gift ideas');
  assert.equal(await page.getAttribute('#empty', 'data-kind'), 'fresh');
  assert.ok((await page.textContent('#empty-text')).length > 20, 'a new empty list greets you with an encouraging line');
  await page.goBack();
  await page.waitForTimeout(450);
  assert.equal(await page.getAttribute('#app', 'data-view'), 'home');
  await page.goForward();
  await page.waitForTimeout(450);
  assert.equal(await page.textContent('#title'), 'Gift ideas');

  // finishing the only item shows the all-done state
  await page.tap('#thought');
  await page.keyboard.type('A candle');
  await page.keyboard.press('Enter');
  await page.waitForTimeout(400);
  await page.tap('#open .check');
  await page.waitForTimeout(900);
  assert.equal(await page.textContent('#empty-title'), 'All done');
  assert.match(await page.textContent('#done-toggle'), /1 done/);

  // survives a reload, in this browser
  await page.reload();
  await page.waitForSelector('#done-wrap:not([hidden])');
  assert.equal(await page.textContent('#title'), 'Gift ideas');
  assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('quiet-list-v1')).lists[0].tasks.filter(t => !t.done)[0].text), start[4] + ' today');
};

const keyboardFlows = async page => {
  await layoutChecks(page);
  const start = await openTexts(page);
  await page.keyboard.press('n');
  await page.keyboard.type('<img src=x onerror="document.title=\'pwned\'"><b>bold</b>');
  await page.keyboard.press('Enter');
  await page.waitForTimeout(400);
  assert.equal((await openTexts(page))[0], '<img src=x onerror="document.title=\'pwned\'"><b>bold</b>');
  assert.equal(await page.locator('#open img, #open b').count(), 0, 'typed markup stays text');
  assert.doesNotMatch(await page.title(), /pwned/);

  // tick with the keyboard
  await page.keyboard.press('Tab'); // Add button is hidden when empty, so this lands on the first tick box
  assert.match(await page.evaluate(() => document.activeElement.getAttribute('aria-label')), /^Done: <img/);
  await page.keyboard.press('Space');
  await page.waitForTimeout(900);
  assert.deepEqual(await openTexts(page), start);
  assert.notEqual(await page.evaluate(() => document.activeElement.tagName), 'BODY', 'focus is not lost');

  // reorder with arrows on the grip
  await page.focus('#open .row:nth-child(1) .handle');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('ArrowDown');
  await page.waitForTimeout(350);
  assert.deepEqual(await openTexts(page), [start[1], start[2], start[0], start[3], start[4]]);
  assert.match(await page.evaluate(() => document.activeElement.getAttribute('aria-label')), /^Reorder: Find the charger/);
  assert.match(await page.textContent('#live'), /Moved to 3 of 5/);
  await page.keyboard.press('ArrowUp');
  await page.keyboard.press('ArrowUp');
  await page.keyboard.press('ArrowUp');
  assert.deepEqual(await openTexts(page), start);

  // edit: Enter saves, Escape discards, emptying deletes (with undo)
  await page.focus('#open .row:nth-child(2) button.text');
  await page.keyboard.press('Enter');
  await page.keyboard.type(' neatly');
  await page.keyboard.press('Enter');
  assert.equal((await openTexts(page))[1], start[1] + ' neatly');
  await page.keyboard.press('Enter');
  await page.keyboard.type(' zzz');
  await page.keyboard.press('Escape');
  assert.equal((await openTexts(page))[1], start[1] + ' neatly');
  await page.keyboard.press('Enter');
  await page.keyboard.press('Control+a');
  await page.keyboard.press('Backspace');
  await page.keyboard.press('Enter');
  await page.waitForTimeout(500);
  assert.equal((await openTexts(page)).length, 4);
  await page.keyboard.press('Control+z');
  await page.waitForTimeout(300);
  assert.equal((await openTexts(page)).length, 5);

  // mouse click outside saves an open edit without eating the click
  await page.click('#open .row:nth-child(1) button.text');
  await page.keyboard.type('!');
  await page.click('#open .row:nth-child(3) button.text');
  assert.equal((await openTexts(page))[0], start[0] + '!');
  assert.equal(await page.locator('#open .row:nth-child(3) .card.editing').count(), 1);
  await page.keyboard.press('Escape');

  assert.equal(await page.evaluate(() => getComputedStyle(document.querySelector('#lists .tile-row[aria-current="true"] .tile')).outlineStyle), 'solid', 'the open list is marked in the sidebar');
  assert.equal(await page.evaluate(() => getComputedStyle(document.querySelector('#lists .tile-row:not([aria-current]) .tile')).outlineStyle), 'none');
  // lists: create, rename, recolour, delete, undo
  await page.click('#new-list');
  await page.keyboard.type('Errands');
  await page.check('#color-sky');
  await page.keyboard.press('Enter');
  await page.waitForTimeout(300);
  assert.equal(await page.textContent('#title'), 'Errands');
  assert.equal(await page.locator('#lists .tile-row').count(), 5);
  assert.equal(await page.evaluate(() => document.documentElement.style.getPropertyValue('--h')), '240');
  await page.click('#list-more');
  await page.fill('#list-name', '   ');
  await page.click('#list-save');
  assert.match(await page.textContent('#list-error'), /name/);
  await page.fill('#list-name', 'Errands & bits');
  await page.click('#list-save');
  assert.equal(await page.textContent('#title'), 'Errands & bits');
  await page.click('#list-more');
  await page.click('#list-delete');
  await page.click('#list-confirm-yes');
  await page.waitForTimeout(300);
  assert.equal(await page.locator('#lists .tile-row').count(), 4);
  await page.click('#toast-undo');
  assert.equal(await page.locator('#lists .tile-row').count(), 5);
  await page.keyboard.press('[');
  assert.equal(await page.textContent('#title'), 'Gift ideas');

  // done section: show, reopen, clear
  await page.click('#lists .tile-row:nth-child(1) .tile-open');
  await page.click('#done-toggle');
  assert.equal(await page.locator('#done .row').count(), 2);
  await page.click('#done .row:nth-child(1) .check');
  await page.waitForTimeout(400);
  assert.equal(await page.locator('#done .row').count(), 1);
  await page.click('#clear-done');
  assert.equal(await page.isVisible('#done-wrap'), false);

  // pasting several lines adds them in order
  await page.focus('#thought');
  await page.evaluate(() => {
    const data = new DataTransfer();
    data.setData('text', '- milk\n- eggs\n\n3. flour');
    document.getElementById('thought').dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }));
  });
  // nothing is added until the split has been looked at
  await page.waitForTimeout(400);
  assert.ok(await page.evaluate(() => document.getElementById('paste-dialog').open), 'the review sheet opens');
  assert.equal((await openTexts(page)).includes('milk'), false);
  assert.deepEqual(await page.$$eval('#paste-items input', n => n.map(i => i.value)), ['milk', 'eggs', 'flour']);
  await page.click('#paste-add'); await page.waitForTimeout(500);
  assert.deepEqual((await openTexts(page)).slice(0, 3), ['milk', 'eggs', 'flour']);

  // a second tab in the same browser picks the change up
  const other = await page.context().newPage();
  await other.goto(page.url());
  await other.waitForSelector('#open .row');
  await other.keyboard.press('n');
  await other.keyboard.type('From another tab');
  await other.keyboard.press('Enter');
  await page.waitForTimeout(400);
  assert.equal((await openTexts(page))[0], 'From another tab');
  await other.close();

  // restore: a bad file is refused, the sample reset asks first
  await page.click('#open-settings');
  await page.setInputFiles('#file', { name: 'bad.json', mimeType: 'application/json', buffer: Buffer.from('{"version":2,"lists":[{"id":"a"}]}') });
  await page.waitForTimeout(200);
  assert.match(await page.textContent('#settings-status'), /A list in this file cannot be read, so nothing was changed/);
  assert.equal(await page.isVisible('#settings-confirm'), false);
  await page.click('#reset');
  await page.click('#settings-confirm-yes');
  assert.equal((await openTexts(page)).length, 5);
};

const reducedMotion = async page => {
  await page.click('#open .row:nth-child(1) .check');
  await page.waitForTimeout(60);
  assert.equal((await openTexts(page)).length, 4, 'completes at once');
  // A fade is opacity only, however it was started: a transition, a named animation, or one made in script.
  const moving = () => page.evaluate(() => document.getAnimations().filter(a => a.playState === 'running' && (a.transitionProperty ? /transform|translate|scale|rotate|clip/.test(a.transitionProperty)
    : a.animationName ? a.animationName !== 'fade-in' : a.effect.getKeyframes().some(frame => Object.keys(frame).some(key => /transform|translate|scale|rotate|clipPath/.test(key))))).length);
  assert.equal(await moving(), 0, 'nothing moves (short fades are allowed)');
  assert.equal(await page.locator('.spark').count(), 0, 'no sparks');
  // The tick is still seen: the finished task stays where it was for a beat, ticked and struck through, then fades. It never travels.
  assert.deepEqual(await page.evaluate(() => { const copy = document.querySelector('.row-ghost'); return copy && [getComputedStyle(copy.querySelector('.card')).transform, copy.querySelector('.check input').checked, copy.classList.contains('completing')]; }),
    ['none', true, true], 'the finished task is shown ticked, in place');
  await page.waitForTimeout(400);
  assert.equal(await page.locator('.row-ghost').count(), 0, 'and is gone a moment later');
  const row = await center(page, '#open .row:nth-child(1) .text');
  await page.mouse.move(row.x, row.y); await page.mouse.down(); await page.mouse.move(row.x + 80, row.y, { steps: 4 }); await page.mouse.move(row.x + 200, row.y, { steps: 4 }); await page.mouse.up();
  await page.waitForTimeout(80);
  assert.equal((await openTexts(page)).length, 3, 'swipe still works');
  while (await page.locator('#open .row').count()) { await page.click('#open .row:nth-child(1) .check'); await page.waitForTimeout(80); }
  assert.deepEqual(await page.evaluate(() => window.__finales), [], 'finishing the list plays no finale');
  assert.equal(await page.textContent('#empty-title'), 'All done');
  // the clean sweep: its finale is not animated, and what was earned is given as a still card, numbers already in place
  await page.click('#clear-done'); await page.waitForTimeout(200);
  assert.deepEqual(await page.evaluate(() => window.__finales), ['confetti:still'], 'the finale is not animated');
  assert.equal(await page.isVisible('#finale'), false);
  assert.equal(await page.isVisible('#sweep-card'), true, 'the reward is still given, in words');
  assert.deepEqual(await page.evaluate(() => ['sweep-plus', 'sweep-total', 'sweep-next', 'sweep-count'].map(id => document.getElementById(id).textContent)), ['+6', '6', 'Fireworks unlocked', 'Your first clean sweep']);
  assert.equal(await moving(), 0);
  assert.equal(await page.locator('.plus-fly, .spark').count(), 0);
};

const previewBundle = async page => {
  await layoutChecks(page);
  await page.tap('#fab');
  await page.keyboard.type('Works in the bundle');
  await page.keyboard.press('Enter');
  await page.waitForTimeout(400);
  assert.equal((await openTexts(page))[0], 'Works in the bundle');
};

const smallAndDark = async page => {
  await layoutChecks(page);
  await page.tap('#open .row:nth-child(1) button.text');
  await layoutChecks(page);
  const contrast = await page.evaluate(() => {
    // rough WCAG contrast of body text against the row surface, computed by the browser
    const lum = c => { const x = document.createElement('canvas').getContext('2d'); x.fillStyle = c; x.fillRect(0, 0, 1, 1);
      const [r, g, b] = [...x.getImageData(0, 0, 1, 1).data].map(v => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
      return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
    const ratio = (a, b) => { const [hi, lo] = [lum(a), lum(b)].sort((p, q) => q - p); return (hi + 0.05) / (lo + 0.05); };
    const s = getComputedStyle(document.documentElement);
    const v = n => s.getPropertyValue(n).trim();
    return { text: ratio(v('--ink'), v('--surface')), muted: ratio(v('--muted'), v('--bg')), accent: ratio(v('--on-accent'), v('--accent')), tile: ratio(v('--on-tile'), v('--tile')) };
  });
  for (const [name, value] of Object.entries(contrast)) assert.ok(value >= 4.5, `${name} contrast ${value.toFixed(2)}`);
};


/* ---------- account, sync and assistant flows (sample data only) ---------- */
const waitFor = async (check, label, ms = 15000) => {
  const end = Date.now() + ms;
  for (;;) { if (await check()) return; if (Date.now() > end) throw Error('timed out: ' + label); await new Promise(r => setTimeout(r, 250)); }
};
const titles = page => page.$$eval('#lists .tile-name', nodes => nodes.map(n => n.textContent));
// A new account is shown its recovery code once; note it and confirm, as a person would.
async function saveRecoveryCode(page) {
  await page.waitForSelector('#account-dialog[open] #acct-code:not([hidden])');
  const code = (await page.$$eval('#acct-code span', spans => spans.map(s => s.textContent))).join('-');
  assert.match(code, /^[A-HJKMNP-TV-Z2-9]{5}(-[A-HJKMNP-TV-Z2-9]{5}){3}$/);
  await page.evaluate(() => document.getElementById('acct-submit').click());      // not a mouse click: a pointer left resting there would later sit over the toast
  await page.waitForSelector('#account-dialog:not([open])', { state: 'attached' });
  return code;
}
async function signIn(page, { create = false } = {}) {
  await page.evaluate(() => document.getElementById('open-settings').click());
  await page.waitForSelector('#login-form:not([hidden])');
  if (create) await page.click('#signup-toggle');
  await page.fill('#login-name', 'sample-owner');
  await page.fill('#login-password', 'correct horse battery staple');
  if (create) await page.fill('#login-setup', SETUP);
  await page.click('#login-submit');
  await page.waitForSelector('#account-in:not([hidden])');
  if (create) await saveRecoveryCode(page);
}
const closeSettings = page => page.evaluate(() => document.getElementById('settings-dialog').close());
const addThought = async (page, text) => { await page.fill('#thought', text); await page.keyboard.press('Enter'); await page.waitForTimeout(350); };

async function accountFlows() {
  const browser = await chromium.launch();
  const problems = [];
  const device = async (name, options, url = base + '/') => {
    const context = await browser.newContext(options);
    await context.addInitScript(USED_BEFORE);
    await context.addInitScript(CUE_RECORDER);
    const page = await context.newPage();
    page.on('console', m => { if (m.type() === 'error' && !/ERR_INTERNET_DISCONNECTED|Failed to load resource: the server responded with a status of 401/.test(m.text())) problems.push(`${name}: ${m.text()}`); });
    page.on('pageerror', e => problems.push(`${name} pageerror: ${e.message}`));
    await page.goto(url);
    await page.waitForSelector('#open .row, #empty:not([hidden])', { state: 'attached' });
    return { context, page };
  };
  let iphone, pixel;
  const step = async (name, body) => {
    try { await body(); results.push(['ok', name]); }
    catch (error) { results.push(['FAIL', name, error.message.split('\n').slice(0, 26).join('\n   ')]); if (process.env.SHOTS) { await iphone.page.screenshot({ path: process.env.SHOTS + '/syncA.png' }).catch(() => {}); await pixel.page.screenshot({ path: process.env.SHOTS + '/syncB.png' }).catch(() => {}); } throw error; }
  };
  try {
    iphone = await device('iphone', devices['iPhone 13']);
    pixel = await device('pixel', devices['Pixel 7']);
    const A = iphone.page, B = pixel.page;

    await step('Installable: manifest, icons and offline worker are served', async () => {
      const manifest = await A.evaluate(async () => (await fetch(document.querySelector('link[rel=manifest]').href)).json());
      assert.equal(manifest.display, 'standalone');
      for (const icon of manifest.icons) assert.equal(await A.evaluate(async src => (await fetch(src)).status, icon.src), 200);
      assert.ok(manifest.icons.some(i => i.sizes === '192x192') && manifest.icons.some(i => i.sizes === '512x512'));
      await A.evaluate(() => navigator.serviceWorker.ready);
      assert.equal(await A.evaluate(async () => (await fetch(document.querySelector('link[rel=apple-touch-icon]').href)).status), 200);
    });

    await step('Before sign-in: lists are local, and the app says so', async () => {
      await addThought(A, 'Written before signing in');
      await A.evaluate(() => document.getElementById('back').click());
      assert.match(await A.textContent('#sync-line'), /this browser only/);
      assert.equal(await A.isVisible('#sync-action'), true);
    });

    await step('Create account on phone 1; local lists are offered, copied, and kept', async () => {
      const localBefore = await A.evaluate(() => localStorage.getItem('quiet-list-v1'));
      await signIn(A, { create: true });
      await A.waitForSelector('#migrate:not([hidden])');
      assert.match(await A.textContent('#migrate-text'), /4 lists with 13 tasks/);
      await A.click('#migrate-yes');
      await waitFor(async () => (await titles(A)).length === 5, 'copied lists appear');
      assert.deepEqual(await titles(A), ['Brain dump', 'Brain dump', 'Weekend', 'Someday', 'Gift ideas']);
      assert.equal(await A.evaluate(() => localStorage.getItem('quiet-list-v1')), localBefore, 'browser-local lists untouched');
      await closeSettings(A);
      await waitFor(async () => /Synced to your account \(sample-owner\)/.test(await A.textContent('#sync-line')), 'synced status');
    });

    await step('Phone 2 signs in and sees the same lists', async () => {
      await signIn(B);
      await closeSettings(B);
      await waitFor(async () => (await titles(B)).length === 5, 'lists on second device');
      await B.evaluate(() => document.getElementById('back').click());
      await B.tap('#lists .tile-row:nth-child(2) .tile-open');
      await waitFor(async () => (await openTexts(B))[0] === 'Written before signing in', 'migrated item visible on phone 2');
    });

    await step('A task added on phone 2 appears on phone 1 without a reload', async () => {
      await A.tap('#lists .tile-row:nth-child(2) .tile-open');
      await A.evaluate(() => window.__cues.splice(0));
      await addThought(B, 'Added on the Pixel');
      await waitFor(async () => (await openTexts(A))[0] === 'Added on the Pixel', 'phone 1 receives it');
      assert.deepEqual(await A.evaluate(() => window.__cues), [], 'a change arriving from another device makes no sound');
    });

    await step('Swipe-complete on phone 1 shows as done on phone 2', async () => {
      await A.waitForTimeout(500);                 // let the arrival animation finish before aiming a finger at the row
      assert.equal((await openTexts(A))[0], 'Added on the Pixel');
      const row = await center(A, '#open .row:nth-child(1) .text');
      await finger(A, [row, { x: row.x + 170, y: row.y }]);
      await waitFor(async () => !(await openTexts(B)).includes('Added on the Pixel'), 'phone 2 sees completion');
      assert.match(await B.textContent('#count'), /2 done/);
    });

    await step('Delete then Undo on phone 1 never reaches the server', async () => {
      await A.waitForTimeout(500);
      const before = await openTexts(A);
      const row = await center(A, '#open .row:nth-child(1) .text');
      await finger(A, [row, { x: row.x - 170, y: row.y }]);
      assert.equal((await openTexts(A)).length, before.length - 1);
      await A.tap('#toast-undo');
      await A.waitForTimeout(1500);
      assert.deepEqual(await openTexts(A), before);
      assert.deepEqual(await openTexts(B), before);
    });

    await step('Offline on phone 2: app reopens, change waits, then syncs', async () => {
      await pixel.context.setOffline(true);
      await B.reload();
      await B.waitForSelector('#open .row');
      await addThought(B, 'Thought while offline');
      await B.evaluate(() => document.getElementById('back').click());
      await waitFor(async () => /Offline\. 1 change waiting/.test(await B.textContent('#sync-line')), 'offline status');
      assert.ok(!(await openTexts(A)).includes('Thought while offline'));
      await pixel.context.setOffline(false);
      await B.evaluate(() => dispatchEvent(new Event('online')));
      await waitFor(async () => (await openTexts(A))[0] === 'Thought while offline', 'phone 1 receives the offline change');
      await waitFor(async () => /Synced to your account/.test(await B.textContent('#sync-line')), 'synced again');
    });

    await step('Insert-at-position, move, Recently deleted and tasks cleared all sync', async () => {
      await A.waitForTimeout(600);
      await B.tap('#lists .tile-row:nth-child(2) .tile-open'); await B.waitForTimeout(500);     // phone 2 was on the Lists screen
      await A.focus('#open .row:nth-child(1) button.text'); await A.keyboard.press('+');
      await A.keyboard.type('Inserted second'); await A.keyboard.press('Enter');
      await waitFor(async () => (await openTexts(B))[1] === 'Inserted second', 'phone 2 sees it in the same position');
      // move it to the first list from phone 2; phone 1 loses it
      await B.tap('#open .row:nth-child(2) button.text'); await B.tap('.tool-move'); await B.waitForTimeout(400);
      await B.tap('#move-targets .target-btn:nth-child(1)');
      await waitFor(async () => !(await openTexts(A)).includes('Inserted second'), 'phone 1 sees the move', 20000);
      // delete a task on phone 1; restore it from the bin on phone 2
      await A.waitForTimeout(500);
      const gone = (await openTexts(A))[0];
      const row = await center(A, '#open .row:nth-child(1) .text');
      await finger(A, [row, { x: row.x - 170, y: row.y }]);
      await waitFor(async () => !(await openTexts(B)).includes(gone), 'phone 2 sees the delete (after the Undo window)', 25000);
      await B.evaluate(() => document.getElementById('back').click()); await B.waitForTimeout(400);
      await B.evaluate(() => document.getElementById('open-settings').click()); await B.waitForTimeout(400);
      assert.equal(await B.textContent('#open-trash'), 'Recently deleted (1)');
      await B.evaluate(() => document.getElementById('open-trash').click()); await B.waitForTimeout(400);
      await B.tap('#trash-list li:nth-child(1) button');
      await waitFor(async () => (await openTexts(A))[0] === gone, 'phone 1 gets the restored task back');
      await B.evaluate(() => { document.getElementById('trash-dialog').close(); document.getElementById('settings-dialog').close(); });
      // finish and sweep a list on phone 2: a clean sweep there; on phone 1 the count arrives without a card, a finale or a sound
      await B.tap('#lists .tile-row:nth-child(5) .tile-open'); await B.waitForTimeout(400);
      await addThought(B, 'One small thing');
      await B.tap('#title'); await B.tap('#open .row:nth-child(1) .check'); await B.waitForTimeout(900);
      assert.equal(await B.textContent('#empty-title'), 'All done');
      await A.evaluate(() => { window.__cues.splice(0); window.__finales.splice(0); window.__moments = []; document.addEventListener('quiet:moment', e => window.__moments.push(e.detail.kind)); });
      await A.evaluate(() => document.getElementById('back').click()); await A.waitForTimeout(400);
      assert.equal(await A.textContent('#tally-chip'), 'Rewards', 'nothing cleared yet on phone 1');
      await B.tap('#clear-done'); await B.waitForTimeout(1200);
      assert.equal(await B.isVisible('#sweep-card'), true, 'phone 2, whose sweep it was, gets the clean-sweep card');
      assert.deepEqual(await B.evaluate(() => window.__finales.splice(0)), ['confetti']);
      await B.tap('#sweep-card'); await B.waitForTimeout(400);
      await waitFor(async () => (await A.textContent('#tally-chip')) === '1 cleared', 'phone 1 shows the same count (after the Undo window)', 25000);
      assert.deepEqual(await A.evaluate(() => [window.__finales, window.__moments, window.__cues.filter(c => /sweep|unlock|clear/.test(c)), document.getElementById('moment').hidden, document.getElementById('tally').hidden]), [[], [], [], true, true], 'nothing is celebrated on the other phone');
      await A.tap('#lists .tile-row:nth-child(2) .tile-open'); await A.waitForTimeout(400);
      await B.evaluate(() => document.getElementById('back').click()); await B.waitForTimeout(400);
    });

    let tokens, clientId, listId;
    await step('Assistant connects through the consent screen (OAuth + PKCE)', async () => {
      const crypto = require('node:crypto');
      const redirectUri = previewBase + 'callback';      // stands in for the assistant's own return page
      const reg = await (await fetch(base + '/oauth/register', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ client_name: 'Sample Assistant', redirect_uris: [redirectUri] }) })).json();
      clientId = reg.client_id;
      const verifier = crypto.randomBytes(32).toString('base64url');
      const query = new URLSearchParams({ response_type: 'code', client_id: clientId, redirect_uri: redirectUri, code_challenge: crypto.createHash('sha256').update(verifier).digest('base64url'), code_challenge_method: 'S256', state: 's1', scope: 'lists:read lists:write', resource: base + '/mcp' });
      const tab = await iphone.context.newPage();
      await tab.goto(`${base}/oauth/authorize?${query}`);
      assert.match(await tab.textContent('h1'), /Connect Sample Assistant\?/);
      assert.match(await tab.textContent('main'), /cannot empty Recently deleted/);
      await tab.click('button[value=allow]');
      await tab.waitForURL(url => url.href.startsWith(redirectUri), { timeout: 8000 });
      const returned = new URL(tab.url());
      assert.equal(returned.searchParams.get('iss'), base);
      assert.equal(returned.searchParams.get('state'), 's1');
      const res = await fetch(base + '/oauth/token', { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ grant_type: 'authorization_code', code: returned.searchParams.get('code'), client_id: clientId, redirect_uri: redirectUri, code_verifier: verifier }) });
      assert.equal(res.status, 200);
      tokens = await res.json();
      await tab.close();
    });

    const call = async (name, args = {}) => {
      const res = await fetch(base + '/mcp', { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${tokens.access_token}` }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }) });
      return res.status === 200 ? (await res.json()).result : { status: res.status };
    };
    await step('Assistant reads lists, adds, edits and completes; both phones show it', async () => {
      const lists = (await call('list_lists')).structuredContent.lists;
      assert.equal(lists.length, 5);
      listId = lists[1].id;
      const tasks = (await call('get_list', { list_id: listId })).structuredContent.tasks;
      assert.equal(tasks[0].text, 'Thought while offline');
      const added = (await call('add_task', { list_id: listId, text: 'Added by the assistant' })).structuredContent.added;
      await waitFor(async () => (await openTexts(A))[0] === 'Added by the assistant', 'phone 1 shows assistant task');
      await call('edit_task', { list_id: listId, task_id: added.id, text: 'Edited by the assistant' });
      await waitFor(async () => (await openTexts(A))[0] === 'Edited by the assistant', 'phone 1 shows the edit');
      await call('complete_task', { list_id: listId, task_id: tasks[0].id });
      await waitFor(async () => !(await openTexts(A)).includes('Thought while offline'), 'phone 1 shows completion');
      await B.tap('#lists .tile-row:nth-child(2) .tile-open');
      await waitFor(async () => (await openTexts(B))[0] === 'Edited by the assistant', 'phone 2 too');
    });

    const toHome = async page => { if (await page.getAttribute('#app', 'data-view') === 'list') { await page.evaluate(() => document.getElementById('back').click()); await page.waitForTimeout(450); } };
    const openNamed = async (page, name) => {
      await toHome(page);
      await page.evaluate(n => [...document.querySelectorAll('#lists .tile-row')].find(r => r.querySelector('.tile-name').textContent === n).querySelector('.tile-open').click(), name);
      await page.waitForTimeout(500);
    };
    await step('Assistant suggests a tidy-up: shown one by one, applied only when approved, on both phones', async () => {
      const open = (await call('get_list', { list_id: listId })).structuredContent.tasks.filter(t => !t.done);
      const twin = (await call('add_task', { list_id: listId, text: open[1].text + ' (again)' })).structuredContent.added;
      await waitFor(async () => (await openTexts(A)).includes(twin.text), 'the duplicate reaches phone 1');
      const before = await openTexts(A);
      const order = [open[open.length - 1].id, ...open.slice(0, -1).map(t => t.id)];
      const asked = await call('suggest_tidy_up', { list_id: listId, merges: [{ keep_task_id: open[1].id, duplicate_task_ids: [twin.id], merged_text: open[1].text + ' (once)', reason: 'The same task twice' }], new_order: { task_ids: order, reason: 'Quickest first' } });
      assert.equal(asked.isError, false);
      assert.equal(asked.structuredContent.queued, 2);
      // suggesting changes nothing
      await toHome(A);
      await waitFor(async () => await A.isVisible('#tidy-open'), 'the suggestions are announced on the Lists screen');
      assert.equal((await A.textContent('#tidy-count')).trim(), '2 suggestions from your assistant');
      assert.deepEqual((await call('get_list', { list_id: listId })).structuredContent.tasks.filter(t => !t.done).map(t => t.text).sort(), [...before].sort(), 'the list itself is untouched');
      await A.tap('#tidy-open'); await A.waitForTimeout(500);
      assert.equal(await A.locator('#tidy-list .tidy-card').count(), 2);
      const merge = await A.textContent('#tidy-list .tidy-card:nth-child(1)');
      assert.match(merge, /Merge duplicates/); assert.match(merge, /The same task twice/); assert.match(merge, /Reworded as/); assert.match(merge, /\(once\)/); assert.match(merge, /Move to Recently deleted/); assert.match(merge, /\(again\)/);
      const reorder = await A.textContent('#tidy-list .tidy-card:nth-child(2)');
      assert.match(reorder, /New order/); assert.match(reorder, /Now/); assert.match(reorder, /Suggested/);
      // approve the merge only
      await A.tap('#tidy-list .tidy-card:nth-child(1) .tidy-yes'); await A.waitForTimeout(500);
      assert.equal(await A.locator('#tidy-list .tidy-card').count(), 1, 'the approved one is gone; the other still waits');
      assert.match(await A.textContent('#tidy-note'), /Merged in/);
      assert.equal(await A.isVisible('#tidy-undo'), true, 'an approved change can be undone');
      // dismiss the reorder: the order stays as it was
      await A.tap('#tidy-list .tidy-card:nth-child(1) .tidy-no'); await A.waitForTimeout(400);
      assert.equal(await A.locator('#tidy-list .tidy-card').count(), 0);
      assert.match(await A.textContent('#tidy-note'), /No suggestions waiting/);
      await A.evaluate(() => document.getElementById('tidy-dialog').close());
      assert.equal(await A.isVisible('#tidy-open'), false);
      const merged = before.filter(t => t !== twin.text).map(t => (t === open[1].text ? open[1].text + ' (once)' : t));
      await waitFor(async () => JSON.stringify((await call('get_list', { list_id: listId })).structuredContent.tasks.filter(t => !t.done).map(t => t.text)) === JSON.stringify(merged), 'the server has the merge and the old order', 25000);
      await waitFor(async () => JSON.stringify(await openTexts(B)) === JSON.stringify(merged), 'phone 2 shows the merge and the old order', 25000);
      await A.evaluate(() => document.getElementById('open-settings').click()); await A.waitForTimeout(400);
      assert.match(await A.textContent('#open-trash'), /Recently deleted \(\d+\)/);
      await A.evaluate(() => document.getElementById('open-trash').click()); await A.waitForTimeout(400);
      assert.ok((await A.textContent('#trash-list')).includes(twin.text), 'the merged-away duplicate can be restored');
      await A.evaluate(() => { document.getElementById('trash-dialog').close(); document.getElementById('settings-dialog').close(); });
      // a suggestion that no longer fits can only be dismissed
      const now = (await call('get_list', { list_id: listId })).structuredContent.tasks.filter(t => !t.done);
      await call('suggest_tidy_up', { list_id: listId, new_order: { task_ids: [now[1].id, now[0].id], reason: 'Swap the first two' } });
      await call('complete_task', { list_id: listId, task_id: now[1].id });
      await waitFor(async () => await A.isVisible('#tidy-open'), 'the new suggestion arrives');
      await waitFor(async () => { await A.evaluate(() => document.getElementById('tidy-open').click()); await A.waitForTimeout(300); const stale = await A.locator('#tidy-list .stale').count(); if (!stale) await A.evaluate(() => document.getElementById('tidy-dialog').close()); return stale === 1; }, 'it is marked as no longer fitting');
      assert.equal(await A.locator('#tidy-list .tidy-yes').count(), 0);
      await A.tap('#tidy-list .tidy-no'); await A.waitForTimeout(300);
      await A.evaluate(() => document.getElementById('tidy-dialog').close());
    });

    await step('Owner sees the connection and can cut it off', async () => {
      await A.evaluate(() => document.getElementById('open-settings').click());
      await reveal(A, 'advanced-toggle');
      await A.waitForSelector('#connections button');
      assert.match(await A.textContent('#connections'), /Sample Assistant.*Can read and change your lists.*returns to 127\.0\.0\.1/s);
      assert.equal(await A.textContent('#mcp-url'), base + '/mcp');
      await A.click('#connections button');
      await waitFor(async () => /No assistant is connected/.test(await A.textContent('#connections')), 'disconnected');
      assert.equal((await call('list_lists')).status, 401);
    });

    let guest, inviteUrl;
    await step('Sharing: the owner invites one person to one list; the link is shown once', async () => {
      await closeSettings(A); await A.waitForTimeout(300);
      await openNamed(A, 'Someday');
      await A.tap('#list-more'); await A.waitForTimeout(500);
      assert.match(await A.textContent('#share-note'), /Invite one person to this list\..*every other list stays private/);
      await A.tap('#share-invite');
      await A.waitForSelector('#share-link:not([hidden])');
      inviteUrl = await A.textContent('#share-url');
      assert.match(inviteUrl, new RegExp('^' + base.replace(/[.]/g, '\\.') + '/#join-[A-Za-z0-9_-]{20,}$'));
      assert.match(await A.textContent('#share-status'), /works once and lasts 7 days\. It is shown only now/);
      await layoutChecks(A);
      // closing and reopening: waiting, but the link itself is not shown again from the server
      await A.evaluate(() => document.getElementById('list-dialog').close()); await A.reload(); await A.waitForSelector('#open .row'); await A.waitForTimeout(600);
      await A.tap('#list-more'); await A.waitForTimeout(500);
      assert.match(await A.textContent('#share-note'), /An invitation is waiting to be used/);
      assert.equal(await A.isVisible('#share-link'), false);
      await A.evaluate(() => document.getElementById('list-dialog').close());
    });

    await step('Sharing: the invited person creates an account from the link and gets that one list only', async () => {
      guest = await device('guest', devices['Pixel 7'], inviteUrl);          // opened cold, the way a tapped link arrives
      const G = guest.page;
      await G.waitForSelector('#join-dialog[open]');
      await waitFor(async () => /sample-owner invited you to the list “Someday”/.test(await G.textContent('#join-text')), 'the invitation says who and what');
      assert.match(await G.textContent('#join-text'), /Nothing else of yours, or of theirs, is shared/);
      await layoutChecks(G);
      await G.fill('#join-name', 'sample-guest');
      await G.fill('#join-password', 'another long sample passphrase');
      await G.click('#join-submit');
      await waitFor(async () => await title(G) === 'Someday', 'the guest lands in the shared list');
      assert.equal(await isOpen(G, 'join-dialog'), false);
      await saveRecoveryCode(G);                                              // an account made from an invitation gets its code too
      assert.match(await G.textContent('#count'), /Shared by sample-owner|sample-owner/);
      await toHome(G);
      assert.deepEqual(await titles(G), ['Brain dump', 'Someday'], 'their own starter list plus the shared one; none of the owner\'s other lists');
      assert.equal(await G.evaluate(() => location.hash.includes('join-')), false, 'the code does not linger in the address');
      // the owner sees who joined
      await waitFor(async () => { await A.evaluate(() => document.getElementById('list-more').click()); await A.waitForTimeout(300); const note = await A.textContent('#share-note'); await A.evaluate(() => document.getElementById('list-dialog').close()); return /Shared with sample-guest/.test(note); }, 'the owner sees the guest', 20000);
      assert.match(await A.textContent('#count'), /sample-guest/);
      // the link is spent
      const again = await device('stranger', devices['iPhone 13']);
      await again.page.goto(inviteUrl);                                       // this time into an app that is already open
      await again.page.waitForSelector('#join-dialog[open]');
      await waitFor(async () => !/Checking/.test(await again.page.textContent('#join-text')), 'the spent link is answered');
      assert.equal(await again.page.isVisible('#join-submit'), false, 'a used invitation offers nothing');
      await again.context.close();
      problems.splice(0, problems.length, ...problems.filter(p => !/stranger: .*40[0-9]/.test(p)));
    });

    await step('Sharing: both people add, complete and reorder; changes reach the other within seconds', async () => {
      const G = guest.page;
      await openNamed(G, 'Someday');
      const start = await openTexts(A);
      await addThought(G, 'Added by the guest');
      await waitFor(async () => (await openTexts(A))[0] === 'Added by the guest', 'the owner sees the guest\'s task', 20000);
      await G.evaluate(() => document.activeElement.blur());
      await addThought(A, 'Added by the owner');
      await waitFor(async () => (await openTexts(G))[0] === 'Added by the owner', 'the guest sees the owner\'s task', 20000);
      await A.evaluate(() => document.activeElement.blur());
      // the guest completes one with a swipe; the owner sees it done
      await G.waitForTimeout(600);
      const row = await center(G, '#open .row:nth-child(2) .text');
      await finger(G, [row, { x: row.x + 170, y: row.y + 4 }]);
      await waitFor(async () => !(await openTexts(A)).includes('Added by the guest'), 'completion crosses over', 20000);
      // the owner adds a step; the guest sees and ticks it
      await A.focus('#open .row:nth-child(1) button.text'); await A.keyboard.press('s'); await A.waitForTimeout(300);
      await A.keyboard.type('Shared step'); await A.keyboard.press('Enter'); await A.waitForTimeout(200);
      await A.evaluate(() => document.activeElement.blur());
      await waitFor(async () => /0\/1 step/.test(await G.textContent('#open .row:nth-child(1)')), 'the step reaches the guest', 20000);
      await G.tap('#open .row:nth-child(1) .steps-chip'); await G.waitForTimeout(350);
      await G.tap('#open .row:nth-child(1) .step .check'); await G.waitForTimeout(300);
      await waitFor(async () => /1\/1 step/.test(await A.textContent('#open .row:nth-child(1)')), 'the tick reaches the owner', 20000);
      assert.equal((await openTexts(A)).length, start.length + 1);
      // phone 2 of the owner sees the same list too
      await openNamed(B, 'Someday');
      await waitFor(async () => (await openTexts(B))[0] === 'Added by the owner', 'the owner\'s other phone agrees', 20000);
    });

    await step('Sharing: the guest cannot rename, recolour, delete or move things out; other lists stay private', async () => {
      const G = guest.page;
      await G.tap('#list-more'); await G.waitForTimeout(500);
      assert.equal(await G.isDisabled('#list-name'), true);
      assert.equal(await G.locator('#swatches input:not(:disabled)').count(), 0);
      assert.equal(await G.isVisible('#list-save'), false);
      assert.equal(await G.isVisible('#list-delete'), false);
      assert.match(await G.textContent('#share-note'), /sample-owner shares this list with you.*None of your other lists are visible to them/);
      assert.equal(await G.textContent('#share-end'), 'Leave this list');
      await G.evaluate(() => document.getElementById('list-dialog').close());
      // forcing it through the API is refused by the server, not just hidden
      const forced = await G.evaluate(async () => {
        const state = await (await fetch('/api/state')).json();
        const shared = state.doc.lists.find(l => l.name === 'Someday');
        const send = async op => { const res = await fetch('/api/ops', { method: 'POST', headers: { 'content-type': 'application/json', 'x-quiet': '1' }, body: JSON.stringify({ baseVersion: state.version, ops: [{ opId: crypto.randomUUID(), op }] }) }); return { status: res.status, body: await res.json() }; };
        const rename = await send({ type: 'update_list', listId: shared.id, name: 'Taken over' });
        const remove = await send({ type: 'delete_list', listId: shared.id });
        const after = await (await fetch('/api/state')).json();
        return { rename: JSON.stringify(rename.body.results ?? rename.body), remove: JSON.stringify(remove.body.results ?? remove.body), names: after.doc.lists.map(l => l.name), sent: state.doc.lists.map(l => l.name) };
      });
      assert.match(forced.rename, /Only the list's owner can do that/, 'the server itself refuses a rename by the guest');
      assert.match(forced.remove, /Only the list's owner can do that/, 'and a delete');
      assert.deepEqual(forced.names, ['Brain dump', 'Someday'], 'nothing changed');
      assert.deepEqual(forced.sent, ['Brain dump', 'Someday'], 'the server sends the guest only their own lists and the shared one');
      problems.splice(0, problems.length, ...problems.filter(p => !/guest: .*40[0-9]/.test(p)));
      assert.equal(await title(A), 'Someday', 'still named as the owner named it');
      // the owner's private lists were never sent to the guest's device
      const kept = await G.evaluate(() => JSON.stringify(Object.entries(localStorage)));
      for (const secret of ['Written before signing in', 'Gift ideas', 'Edited by the assistant']) assert.equal(kept.includes(secret), false, `"${secret}" is not on the guest's device`);
    });

    await step('Sharing: the owner stops sharing; the list leaves the guest and stays whole for the owner', async () => {
      const G = guest.page;
      const mine = await openTexts(A);
      await A.tap('#list-more'); await A.waitForTimeout(500);
      assert.equal(await A.textContent('#share-end'), 'Stop sharing');
      await A.tap('#share-end');
      assert.match(await A.textContent('#share-end'), /Tap again to confirm/);
      await A.tap('#share-end');
      await waitFor(async () => /Sharing has ended/.test(await A.textContent('#share-status')), 'sharing ends');
      await A.evaluate(() => document.getElementById('list-dialog').close());
      assert.deepEqual(await openTexts(A), mine, 'every task is still with the owner');
      await waitFor(async () => { await toHome(G); return JSON.stringify(await titles(G)) === JSON.stringify(['Brain dump']); }, 'the list leaves the guest\'s device', 25000);
      assert.equal((await G.evaluate(() => JSON.stringify(Object.entries(localStorage)))).includes('Added by the owner'), false, 'and its tasks are gone from the guest\'s device copy');
      await guest.context.close();
      await toHome(A);
    });

    await step('Sign out removes the account copy from the device and brings back local lists', async () => {
      await A.evaluate(() => document.getElementById('open-settings').click());
      await A.waitForSelector('#account-in:not([hidden])');
      await A.click('#logout');
      await waitFor(async () => (await titles(A)).length === 4, 'local lists return');
      assert.equal(await A.evaluate(() => localStorage.getItem('quiet-list-account')), null);
      await closeSettings(A);
      await A.evaluate(() => document.querySelector('.tile-open').click());
      await waitFor(async () => (await openTexts(A))[0] === 'Written before signing in', 'local item still there');
      const cookies = await iphone.context.cookies();
      assert.equal(cookies.length, 0, 'session cookie cleared');
      const other = await pixel.context.cookies();
      assert.ok(other[0].httpOnly && other[0].sameSite === 'Lax', 'session cookie is HttpOnly, SameSite=Lax');
      assert.equal((await B.evaluate(() => document.cookie)), '', 'page scripts cannot read the session');
    });

    assert.deepEqual(problems, [], 'console errors');
  } catch { /* recorded by step */ }
  if (problems.length) results.push(['FAIL', 'console clean', problems.slice(0, 5).join('\n   ')]);
  await browser.close();
}


/* ---------- this round: paging between lists, list swipes, sound, settings sheet ---------- */
const inView = (page, selector) => page.evaluate(sel => { const r = document.querySelector(sel).getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight && r.left >= 0 && r.right <= innerWidth && r.height > 0; }, selector);
const title = page => page.textContent('#title');

const pagingAndSound = async page => {
  // nothing may sound, and no audio engine may exist, before the first touch
  assert.equal(await page.getAttribute('html', 'data-audio'), 'idle');
  assert.deepEqual(await cues(page), []);
  const start = await openTexts(page);
  const blank = async () => { const box = await page.locator('#done-wrap').boundingBox(); return { x: 195, y: Math.min(box.y + box.height + 40, page.viewportSize().height - 30) }; };   // empty space under the tasks

  // 1. swipe left on empty space: next list slides in
  let from = await blank();
  await finger(page, [from, { x: from.x - 190, y: from.y + 6 }]);
  assert.equal(await title(page), 'Weekend');
  assert.ok((await cues(page)).includes('nav'), 'list switch has its own cue');
  assert.equal(await page.locator('.pane.ghost').count(), 0, 'the travelling copy is removed');
  assert.equal(await page.evaluate(() => document.getElementById('list').style.transform), '');
  // 2. swipe right on the add field (not focused): back again
  const field = await center(page, '#capture');
  await finger(page, [field, { x: field.x + 190, y: field.y }]);
  assert.equal(await title(page), 'Brain dump');
  assert.notEqual(await page.evaluate(() => document.activeElement.id), 'thought', 'the swipe did not open the keyboard');
  // 3. a short or slow sideways nudge springs back
  from = await blank();
  await finger(page, [from, { x: from.x - 60, y: from.y }], { steps: 30 });
  assert.equal(await title(page), 'Brain dump');
  // 4. first list has nothing to its left: resists and stays
  await finger(page, [from, { x: from.x + 200, y: from.y }]);
  assert.equal(await title(page), 'Brain dump');
};

const gestureConflicts = async page => {
  const start = await openTexts(page);
  const blankY = async () => { const box = await page.locator('#open').boundingBox(); return box.y + box.height + 70; };
  // edge start: ignored by list paging
  let y = await blankY();
  await finger(page, [{ x: 10, y }, { x: 250, y }]);
  assert.equal(await title(page), 'Brain dump', 'left-edge start does nothing');
  await finger(page, [{ x: 382, y }, { x: 120, y }]);
  assert.equal(await title(page), 'Brain dump', 'right-edge start does nothing');
  // a sideways swipe that starts ON a task acts on the task, and never changes list
  let row = await center(page, '#open .row:nth-child(1) .text');
  await finger(page, [row, { x: row.x - 190, y: row.y }]);
  assert.equal(await title(page), 'Brain dump');
  assert.deepEqual(await openTexts(page), start.slice(1), 'task deleted by its own swipe');
  await page.tap('#toast-undo'); await page.waitForTimeout(500);
  row = await center(page, '#open .row:nth-child(2) .text');
  await finger(page, [row, { x: row.x + 190, y: row.y }]);
  assert.equal(await title(page), 'Brain dump');
  assert.equal((await openTexts(page)).length, start.length - 1, 'task completed by its own swipe');
  // a vertical drag on empty space never changes list, even when it wanders sideways
  y = await blankY();
  await finger(page, [{ x: 200, y }, { x: 150, y: y - 160 }]);
  assert.equal(await title(page), 'Brain dump');
  await page.evaluate(() => { document.getElementById('scroller').scrollTop = 0; });
  // pull-to-add still works from empty space, and does not page
  y = await blankY();
  await finger(page, [{ x: 200, y: y - 40 }, { x: 214, y: y + 170 }]);
  assert.equal(await title(page), 'Brain dump');
  assert.equal(await page.evaluate(() => document.activeElement.id), 'thought', 'pull-to-add focused the add field');
  await page.evaluate(() => document.activeElement.blur());
  // a sideways swipe right after still pages (no gesture got stuck)
  y = await blankY();
  await finger(page, [{ x: 300, y }, { x: 100, y }]);
  assert.equal(await title(page), 'Weekend');
  // hold-to-drag on a task still reorders on the new list
  const names = await openTexts(page);
  const last = await center(page, '#open .row:nth-child(3) .text'), first = await center(page, '#open .row:nth-child(1) .text');
  await finger(page, [last, { x: last.x, y: first.y - 14 }], { hold: 560 });
  assert.deepEqual(await openTexts(page), [names[2], names[0], names[1]]);
  assert.equal(await title(page), 'Weekend');
  // dots still work, with the slide
  await page.tap('#pager button:nth-child(4)'); await page.waitForTimeout(600);
  assert.equal(await title(page), 'Gift ideas');
};

const listSwipes = async page => {
  await page.tap('#back'); await page.waitForTimeout(500);
  await cues(page);
  const tile = n => center(page, `#lists .tile-row:nth-child(${n}) .tile-open`);
  // swipe LEFT on a list: asks first, says tasks go too, and Keep it changes nothing
  let t = await tile(2);
  await finger(page, [t, { x: t.x - 170, y: t.y }]);
  assert.equal(await page.isVisible('#confirm-dialog'), true);
  assert.equal(await page.textContent('#confirm-title'), 'Delete “Weekend”?');
  assert.match(await page.textContent('#confirm-text'), /deletes the list and the 3 tasks in it \(3 open, 0 done\)/);
  assert.equal(await page.locator('#lists .tile-row').count(), 4, 'nothing is deleted before the answer');
  assert.ok(await inView(page, '#confirm-yes') && await inView(page, '#confirm-no'));
  await page.tap('#confirm-no'); await page.waitForTimeout(300);
  assert.equal(await page.locator('#lists .tile-row').count(), 4);
  assert.equal(await page.getAttribute('#app', 'data-view'), 'home', 'the swipe did not open the list');
  // confirm: gone, with Undo
  await finger(page, [t, { x: t.x - 170, y: t.y }]);
  await page.tap('#confirm-yes'); await page.waitForTimeout(500);
  assert.deepEqual(await page.$$eval('#lists .tile-name', n => n.map(x => x.textContent)), ['Brain dump', 'Someday', 'Gift ideas']);
  assert.ok((await cues(page)).includes('delete'));
  await page.tap('#toast-undo'); await page.waitForTimeout(500);
  assert.deepEqual(await page.$$eval('#lists .tile-name', n => n.map(x => x.textContent)), ['Brain dump', 'Weekend', 'Someday', 'Gift ideas']);
  assert.equal(await page.textContent('#lists .tile-row:nth-child(2) .tile-count'), '3 open', 'its tasks came back with it');
  // a short swipe springs back and asks nothing
  t = await tile(2);
  await finger(page, [t, { x: t.x - 40, y: t.y }]);
  assert.equal(await page.isVisible('#confirm-dialog'), false);

  // swipe RIGHT on a list: quick add without opening it
  t = await tile(4);
  await finger(page, [t, { x: t.x + 170, y: t.y }]);
  assert.equal(await page.isVisible('#quick-dialog'), true);
  assert.equal(await page.textContent('#quick-title'), 'Add to Gift ideas');
  assert.equal(await page.evaluate(() => document.activeElement.id), 'quick-text');
  await page.keyboard.type('A candle'); await page.keyboard.press('Enter');
  await page.keyboard.type('Good socks'); await page.keyboard.press('Enter');
  assert.match(await page.textContent('#quick-status'), /Added 2 tasks/);
  assert.ok(await inView(page, '#quick-done'));
  await page.tap('#quick-done'); await page.waitForTimeout(300);
  assert.equal(await page.textContent('#lists .tile-row:nth-child(4) .tile-count'), '2 open');
  assert.equal(await page.getAttribute('#app', 'data-view'), 'home');
  await page.tap('#lists .tile-row:nth-child(4) .tile-open'); await page.waitForTimeout(500);
  assert.deepEqual(await openTexts(page), ['Good socks', 'A candle']);
  // vertical scrolling over the tiles and hold-to-drag reordering still work
  await page.tap('#back'); await page.waitForTimeout(500);
  const a = { ...(await tile(1)), x: 300 }, c = await tile(3);         // the card, not its name (holding the name renames)
  await finger(page, [a, { x: a.x, y: c.y + 20 }], { hold: 560 });
  assert.deepEqual(await page.$$eval('#lists .tile-name', n => n.map(x => x.textContent)), ['Weekend', 'Someday', 'Brain dump', 'Gift ideas']);
  assert.equal(await page.isVisible('#confirm-dialog') || await page.isVisible('#quick-dialog'), false);
};

const onlyListCannotGo = async page => {
  await page.click('#open-settings'); await page.click('#reset'); await page.click('#settings-confirm-yes');
  for (let i = 0; i < 3; i++) { await page.focus('#lists .tile-row:nth-child(1) .tile-open'); await page.keyboard.press('Delete'); await page.click('#confirm-yes'); await page.waitForTimeout(250); }
  assert.equal(await page.locator('#lists .tile-row').count(), 1);
  await page.focus('#lists .tile-row .tile-open'); await page.keyboard.press('Delete'); await page.waitForTimeout(200);
  assert.equal(await page.isVisible('#confirm-dialog'), false);
  assert.match(await page.textContent('#toast-text'), /only list/);
  assert.equal(await page.locator('#lists .tile-row').count(), 1);
  // keyboard quick add
  await page.focus('#lists .tile-row .tile-open'); await page.keyboard.press('+');
  await page.keyboard.type('From the keyboard'); await page.keyboard.press('Enter'); await page.keyboard.press('Escape');
  assert.match(await page.textContent('#lists .tile-row .tile-count'), /open/);
};

const soundRules = async page => {
  assert.equal(await page.getAttribute('html', 'data-audio'), 'idle', 'no audio engine before a touch');
  await page.waitForTimeout(600);
  assert.deepEqual(await cues(page), [], 'silent on load');
  await page.tap('#fab');
  await page.keyboard.type('Hear this'); await page.keyboard.press('Enter'); await page.waitForTimeout(300);
  let heard = await cues(page);
  assert.ok(heard.includes('add') && !heard.some(c => c.endsWith(':skipped')), 'cues play after the first touch: ' + heard);
  assert.notEqual(await page.getAttribute('html', 'data-audio'), 'idle');
  await page.tap('#title');
  await page.tap('#open .row:nth-child(1) .check'); await page.waitForTimeout(900);
  assert.ok((await cues(page)).includes('done'));
  // Quiet mode in Settings: clearly labelled, a switch that is on when sounds are off, takes effect at once, survives a reload
  await page.tap('#back'); await page.waitForTimeout(400);
  await page.tap('#open-settings'); await page.waitForTimeout(400);
  assert.equal(await page.getAttribute('#sound-toggle', 'role'), 'switch');
  assert.equal(await page.getAttribute('#sound-toggle', 'aria-checked'), 'false', 'Quiet mode starts off: sounds play');
  assert.equal(await page.textContent('#sound-label'), 'Quiet modeTurns off sound effects.');
  await page.tap('#sound-toggle');
  assert.equal(await page.getAttribute('#sound-toggle', 'aria-checked'), 'true');
  assert.match(await page.textContent('#settings-status'), /^Quiet mode is on\. Sound effects are off\.$/);
  assert.equal(await page.getAttribute('html', 'data-audio'), 'off');
  assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('quiet-list-ui')).sound), false, 'kept under the same name as before, so an earlier choice carries over');
  await page.tap('#settings-close'); await page.waitForTimeout(300);
  await cues(page);
  await page.tap('#lists .tile-row:nth-child(1) .tile-open'); await page.waitForTimeout(400);
  await page.tap('#open .row:nth-child(1) .check'); await page.waitForTimeout(900);
  heard = await cues(page);
  assert.ok(heard.length > 0 && heard.every(c => c.endsWith(':skipped')), 'every cue is skipped when off: ' + heard);
  await page.reload(); await page.waitForSelector('#open .row');
  await page.tap('#fab'); await page.keyboard.type('Still quiet'); await page.keyboard.press('Enter'); await page.waitForTimeout(300);
  assert.ok((await cues(page)).every(c => c.endsWith(':skipped')), 'still off after reload');
  assert.equal(await page.getAttribute('html', 'data-audio'), 'off');
  // Quiet mode off again: plays a sample
  await page.tap('#title'); await page.tap('#back'); await page.waitForTimeout(400);
  await page.tap('#open-settings'); await page.waitForTimeout(400);
  assert.equal(await page.getAttribute('#sound-toggle', 'aria-checked'), 'true', 'still on after the reload');
  await page.tap('#sound-toggle');
  assert.equal(await page.getAttribute('#sound-toggle', 'aria-checked'), 'false');
  assert.match(await page.textContent('#settings-status'), /^Quiet mode is off\. Sound effects are back\.$/);
  assert.ok((await cues(page)).includes('done'), 'turning Quiet mode off plays a sample');
};

const settingsSheet = keyboardOpen => async page => {
  await page.tap('#back'); await page.waitForTimeout(450);
  await page.tap('#open-settings'); await page.waitForTimeout(450);
  const m = await page.evaluate(() => { const d = document.getElementById('settings-dialog').getBoundingClientRect(), b = document.getElementById('settings-body'); return { top: d.top, bottom: d.bottom, vh: innerHeight, scrolls: b.scrollHeight > b.clientHeight + 20, dialogScrolls: document.getElementById('settings-dialog').scrollHeight > document.getElementById('settings-dialog').clientHeight + 1 }; });
  assert.ok(m.top >= 0 && m.bottom <= m.vh, `sheet fits the screen (${Math.round(m.top)}..${Math.round(m.bottom)} of ${m.vh})`);
  assert.ok(m.scrolls, 'the middle scrolls');
  assert.ok(!m.dialogScrolls, 'only the middle scrolls, not the whole sheet');
  assert.ok(await inView(page, '#settings-close'), 'Done is on screen without scrolling');
  assert.ok(await inView(page, '#settings-close-x'), 'so is the close button');
  const done = await page.locator('#settings-close').boundingBox();
  assert.ok(done.height >= 44 && done.width >= 64, 'Done is a full-size target');
  // scroll the middle to the very end: Done has not moved, and the last control is reachable
  await page.evaluate(() => { const b = document.getElementById('settings-body'); b.scrollTop = b.scrollHeight; });
  assert.ok(await inView(page, '#settings-close'));
  assert.deepEqual(await page.locator('#settings-close').boundingBox(), done);
  if (!keyboardOpen) { assert.ok(await inView(page, '#about-support'), 'bottom of the content can be scrolled into view'); }
  // the page behind does not scroll sideways or grow
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  // Done really dismisses
  await page.tap('#settings-close'); await page.waitForTimeout(300);
  assert.equal(await page.isVisible('#settings-dialog'), false);
  // so does the X, and so does tapping outside
  await page.tap('#open-settings'); await page.waitForTimeout(300); await page.tap('#settings-close-x'); await page.waitForTimeout(300);
  assert.equal(await page.isVisible('#settings-dialog'), false);
  if (!keyboardOpen) {
    await page.tap('#open-rewards'); await page.waitForTimeout(600);
    const sheetTop = (await page.locator('#rewards-dialog').boundingBox()).y;
    if (sheetTop > 30) { await page.touchscreen.tap(20, Math.floor(sheetTop / 2)); await page.waitForTimeout(350); assert.equal(await page.isVisible('#rewards-dialog'), false, 'tap outside closes'); }
    else await page.tap('#rewards-dialog .sheet-head [data-close]');
    await page.waitForTimeout(300);
    // appearance: light theme applies, persists, and keeps text readable
    await page.tap('#open-settings'); await page.waitForTimeout(300);
    await fineTune(page);
    await page.check('#theme-light', { force: true });
    assert.equal(await page.getAttribute('html', 'data-theme'), 'light');
    await page.tap('#settings-close');
    await page.reload(); await page.waitForSelector('#lists .tile-row');       // (it starts on the screen it was left on: the Lists screen)
    assert.equal(await page.getAttribute('html', 'data-theme'), 'light');
  }
};

const shrinkLikeKeyboard = async page => {
  // An on-screen keyboard leaves roughly this much of a phone visible.
  await page.setViewportSize({ width: 390, height: 360 });
  await page.waitForTimeout(200);
  await settingsSheet(true)(page);
  // signing in with the keyboard up: the field being typed in and Done are both visible
  await page.tap('#open-settings'); await page.waitForTimeout(300);
  await page.focus('#login-password');
  await page.evaluate(() => document.getElementById('login-password').scrollIntoView({ block: 'center' }));
  assert.ok(await inView(page, '#login-password') && await inView(page, '#settings-close'));
  // the smaller sheets fit too
  await page.tap('#settings-close'); await page.waitForTimeout(300);
  await page.tap('#new-list'); await page.waitForTimeout(300);
  assert.ok(await inView(page, '#list-save') && await inView(page, '#list-name'), 'New list sheet: name and Create visible');
  await page.tap('#list-cancel');
};


/* ---------- this round: two-finger insert, Lists-screen creation, runs, rewards, search, move, bin, themes ---------- */
// Two fingers moving together, through real touch events.
async function twoFingers(page, from, to, { steps = 12 } = {}) {
  const cdp = await page.context().newCDPSession(page);
  const send = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map((p, id) => ({ x: p.x, y: p.y, id })) });
  await send('touchStart', [from[0]]);
  await page.waitForTimeout(30);
  await send('touchStart', from);
  for (let i = 1; i <= steps; i++) {
    await send('touchMove', from.map((p, k) => ({ x: p.x + (to[k].x - p.x) * i / steps, y: p.y + (to[k].y - p.y) * i / steps })));
    await page.waitForTimeout(14);
  }
  await page.waitForTimeout(60);
  await send('touchEnd', []);
  await cdp.detach();
  await page.waitForTimeout(650);
}
const tileNames = page => page.$$eval('#lists .tile-name', n => n.map(x => x.textContent));
const zoomLevel = page => page.evaluate(() => window.visualViewport.scale);

const spreadToInsertTask = async page => {
  const start = await openTexts(page);
  const r2 = await center(page, '#open .row:nth-child(2) .text'), r3 = await center(page, '#open .row:nth-child(3) .text');
  // spread apart between rows 2 and 3: a slot opens there and a new task is typed straight into it
  await twoFingers(page, [r2, r3], [{ x: r2.x, y: r2.y - 60 }, { x: r3.x, y: r3.y + 60 }]);
  assert.equal(await page.locator('#open .row.draft').count(), 1, 'a draft row opened');
  assert.equal(await page.evaluate(() => [...document.querySelectorAll('#open > .row')].findIndex(li => li.classList.contains('draft'))), 2, 'exactly between rows 2 and 3');
  assert.equal(await page.evaluate(() => document.activeElement.className), 'edit-text draft-text');
  assert.equal(await zoomLevel(page), 1, 'the page did not zoom');
  assert.equal(await title(page), 'Brain dump');
  assert.ok((await cues(page)).includes('spread'));
  await page.keyboard.type('Squeezed in between'); await page.keyboard.press('Enter'); await page.waitForTimeout(400);
  const after = [start[0], start[1], 'Squeezed in between', start[2], start[3], start[4]];
  assert.deepEqual(await openTexts(page), after);
  // above the first row, and cancelling
  const r1 = await center(page, '#open .row:nth-child(1) .text');
  await twoFingers(page, [{ x: r1.x, y: r1.y - 26 }, { x: r1.x + 30, y: r1.y + 6 }], [{ x: r1.x, y: r1.y - 90 }, { x: r1.x + 30, y: r1.y + 80 }]);
  assert.equal(await page.evaluate(() => [...document.querySelectorAll('#open > .row')].findIndex(li => li.classList.contains('draft'))), 0);
  await page.tap('.draft-cancel'); await page.waitForTimeout(300);
  assert.deepEqual(await openTexts(page), after, 'cancel adds nothing');
  // things that must NOT insert: a small spread, a pinch-in, a sideways two-finger stretch, two fingers scrolling together
  const a = await center(page, '#open .row:nth-child(2) .text'), b = await center(page, '#open .row:nth-child(3) .text');
  await twoFingers(page, [a, b], [{ x: a.x, y: a.y - 12 }, { x: b.x, y: b.y + 12 }]);
  await twoFingers(page, [{ x: a.x, y: a.y - 60 }, { x: b.x, y: b.y + 60 }], [a, b]);
  await twoFingers(page, [{ x: a.x - 20, y: a.y }, { x: a.x + 20, y: b.y }], [{ x: a.x - 130, y: a.y }, { x: a.x + 130, y: b.y }]);
  await twoFingers(page, [a, b], [{ x: a.x, y: a.y - 80 }, { x: b.x, y: b.y - 80 }]);
  assert.equal(await page.locator('#open .row.draft').count(), 0);
  assert.deepEqual(await openTexts(page), after);
  assert.equal(await zoomLevel(page), 1);
  await page.evaluate(() => { document.getElementById('scroller').scrollTop = 0; });
  // one-finger gestures are unharmed afterwards
  const row = await center(page, '#open .row:nth-child(1) .text');
  await finger(page, [row, { x: row.x + 180, y: row.y }]);
  assert.deepEqual(await openTexts(page), after.slice(1), 'swipe-to-complete still works');
  const blank = await page.locator('#open').boundingBox();
  await finger(page, [{ x: 300, y: blank.y + blank.height + 60 }, { x: 90, y: blank.y + blank.height + 60 }]);
  assert.equal(await title(page), 'Weekend', 'paging still works');
  await page.tap('#pager button:nth-child(1)'); await page.waitForTimeout(600);
  // where zoom is kept and where it is given to the gesture
  assert.deepEqual(await page.evaluate(() => [getComputedStyle(document.getElementById('list')).touchAction, getComputedStyle(document.getElementById('open')).touchAction, getComputedStyle(document.getElementById('home')).touchAction]), ['pan-y pinch-zoom', 'pan-y', 'auto']);
  assert.ok(!/user-scalable|maximum-scale/.test(await page.getAttribute('meta[name=viewport]', 'content')), 'browser zoom is not switched off page-wide');
  // without gestures: + on a focused task, and the Insert button on an open task
  await page.focus('#open .row:nth-child(1) button.text'); await page.keyboard.press('+');
  await page.keyboard.type('Keyboard insert'); await page.keyboard.press('Enter'); await page.waitForTimeout(350);
  assert.equal((await openTexts(page))[1], 'Keyboard insert');
  await page.tap('#open .row:nth-child(3) button.text'); await page.tap('.tool-insert'); await page.waitForTimeout(300);
  assert.equal(await page.evaluate(() => [...document.querySelectorAll('#open > .row')].findIndex(li => li.classList.contains('draft'))), 3);
  await page.keyboard.type('Button insert'); await page.tap('.draft-add'); await page.waitForTimeout(350);
  const final = await openTexts(page);
  assert.equal(final[3], 'Button insert');
  await page.reload(); await page.waitForSelector('#open .row');
  assert.deepEqual(await openTexts(page), final, 'positions survive a reload');
};

const listsScreenCreation = async page => {
  await page.tap('#back'); await page.waitForTimeout(500);
  const make = async name => { await page.keyboard.type(name); await page.keyboard.press('Enter'); await page.waitForTimeout(500); assert.equal(await title(page), name); await page.tap('#back'); await page.waitForTimeout(500); };   // typing: the dock is tucked away, the header carries the way back
  // pull down: a new list at the top
  const first = await center(page, '#lists .tile-row:nth-child(1) .tile-open');
  await finger(page, [first, { x: first.x + 8, y: first.y + 190 }]);
  assert.equal(await page.isVisible('#list-dialog'), true, 'pull opened New list');
  await make('Top one');
  assert.equal((await tileNames(page))[0], 'Top one');
  // a short pull does nothing
  await finger(page, [first, { x: first.x, y: first.y + 40 }]);
  assert.equal(await page.isVisible('#list-dialog'), false);
  // tap the empty space below the lists: a new list at the end
  const vh = await page.evaluate(() => innerHeight);
  const below = await page.locator('.fineprint').boundingBox();
  assert.ok(below.y + below.height + 40 < vh, 'there is empty space to tap');
  await page.touchscreen.tap(200, Math.min(vh - 20, below.y + below.height + 60)); await page.waitForTimeout(400);
  assert.equal(await page.isVisible('#list-dialog'), true, 'tap on empty space offers a new list');
  await make('Last one');
  assert.equal((await tileNames(page)).at(-1), 'Last one');
  // tapping a list or the gaps between lists does not
  const t2 = await page.locator('#lists .tile-row:nth-child(2)').boundingBox();
  await page.touchscreen.tap(200, t2.y + t2.height + 5); await page.waitForTimeout(300);
  assert.equal(await page.isVisible('#list-dialog'), false, 'the gap between two lists is not "empty space below"');
  // (Phones snap a tap in a narrow gap to the nearest list, so this may have opened one. Go back if so.)
  if (await page.getAttribute('#app', 'data-view') === 'list') { await page.tap('#back'); await page.waitForTimeout(500); }
  await page.evaluate(() => { document.getElementById('home-scroll').scrollTop = 0; });
  // spread two fingers between lists 2 and 3: a new list right there
  const a = await center(page, '#lists .tile-row:nth-child(2) .tile-open'), b = await center(page, '#lists .tile-row:nth-child(3) .tile-open');
  await twoFingers(page, [a, b], [{ x: a.x, y: a.y - 55 }, { x: b.x, y: b.y + 55 }]);
  assert.equal(await page.isVisible('#list-dialog'), true, 'spread opened New list');
  assert.equal(await zoomLevel(page), 1);
  await make('Middle one');
  const names = await tileNames(page);
  assert.deepEqual(names.slice(0, 4), ['Top one', 'Brain dump', 'Middle one', 'Weekend']);
  // the button is still there and still works; a new empty list greets you
  await page.tap('#new-list'); await page.waitForTimeout(300);
  await page.keyboard.type('Via the button'); await page.keyboard.press('Enter'); await page.waitForTimeout(500);
  assert.equal(await page.getAttribute('#empty', 'data-kind'), 'fresh');
  const words = [await page.textContent('#empty-title'), await page.textContent('#empty-text')];
  assert.ok(words[0].length > 4 && words[1].length > 20, 'encouraging words on a new list: ' + words);
  await page.reload(); await page.waitForSelector('#empty:not([hidden])');
  assert.deepEqual([await page.textContent('#empty-title'), await page.textContent('#empty-text')], words, 'the same words each time for the same list');
  await page.tap('#back'); await page.waitForTimeout(400);
  assert.deepEqual((await tileNames(page)).slice(0, 4), names.slice(0, 4), 'order survives a reload');
  // list swipes still work after all that (the screen had scrolled to show the newest list)
  await page.evaluate(() => { document.getElementById('home-scroll').scrollTop = 0; });
  const t = await center(page, '#lists .tile-row:nth-child(1) .tile-open');
  await finger(page, [t, { x: t.x - 170, y: t.y }]);
  assert.equal(await page.textContent('#confirm-title'), 'Delete “Top one”?');
  await page.tap('#confirm-no');
};

const runsAndRewards = async page => {
  await page.addInitScript(() => { window.__steps = []; document.addEventListener('quiet:cue', e => { if (e.detail.name === 'done' || e.detail.name === 'clear') window.__steps.push(e.detail.step ?? null); }); });
  await page.reload(); await page.waitForSelector('#open .row');
  const tick = async () => { await page.tap('#open .row:nth-child(1) .check'); await page.waitForTimeout(820); };
  await tick(); assert.equal(await page.isVisible('#combo'), false, 'one on its own shows no counter');
  await tick(); assert.equal(await page.textContent('#combo'), '×2');
  await tick(); assert.equal(await page.textContent('#combo'), '×3');
  assert.deepEqual(await page.evaluate(() => window.__steps.splice(0)), [0, 1, 2], 'each completion in the run is one step higher');
  await page.waitForTimeout(3600);
  assert.equal(await page.isVisible('#combo'), false, 'the counter leaves after a pause');
  await tick();
  assert.deepEqual(await page.evaluate(() => window.__steps.splice(0)), [0], 'a pause resets the run');
  // finishing a whole list: a small moment and an invitation; no finale, nothing earned. Sweeping it is what counts.
  await page.addInitScript(() => { window.__moments = []; document.addEventListener('quiet:moment', e => window.__moments.push(e.detail.kind)); });
  await page.reload(); await page.waitForSelector('#open .row');
  const stats = () => page.evaluate(() => JSON.parse(localStorage.getItem('quiet-list-v1')).tally ?? null);
  const earned = async () => { const s = await stats(); return [s?.swept ?? 0, s?.sweeps ?? 0]; };
  await page.tap('#back'); await page.waitForTimeout(450); await page.tap('#lists .tile-row:nth-child(4) .tile-open'); await page.waitForTimeout(500);
  await page.tap('#fab'); await page.keyboard.type('A candle'); await page.keyboard.press('Enter'); await page.waitForTimeout(300); await page.tap('#title');
  await page.evaluate(() => { window.__finales.splice(0); window.__cues.splice(0); window.__moments.splice(0); });
  await page.tap('#open .row:nth-child(1) .check'); await page.waitForTimeout(900);
  assert.deepEqual(await page.evaluate(() => [window.__finales.splice(0), window.__moments.splice(0)]), [[], ['alldone']], 'no finale: its own small moment');
  let heard = await cues(page);
  assert.ok(heard.includes('clear') && !heard.includes('cleansweep') && !heard.includes('unlock'), 'the all-done sound, not the clean-sweep one: ' + heard);
  assert.equal(await page.textContent('#empty-title'), 'All done');
  assert.equal(await page.textContent('#empty-text'), 'Pull up to sweep clean');
  assert.equal(await page.textContent('#count'), 'All done');
  assert.deepEqual(await page.evaluate(() => { const b = document.getElementById('clear-done'); return [b.hasAttribute('data-ready'), b.textContent.trim(), b.getAttribute('aria-label')]; }), [true, 'Sweep clean', 'Sweep clean, 1 done task'], 'the Sweep button steps forward, named starting with its words');
  assert.deepEqual(await earned(), [0, 0], 'finishing a list earns nothing by itself');
  // un-ticking and re-ticking the same task still earns nothing
  await page.tap('#done-toggle'); await page.tap('#done .row:nth-child(1) .check'); await page.waitForTimeout(500);
  assert.equal(await page.evaluate(() => document.getElementById('clear-done').hasAttribute('data-ready')), false, 'with something open again, Sweep is an ordinary button (and hidden, with nothing done)');
  await page.tap('#open .row:nth-child(1) .check'); await page.waitForTimeout(1000);
  assert.deepEqual(await earned(), [0, 0]);
  // the sweep: one task cleared, one clean sweep, the chosen finale, and afterwards the list is all quiet
  await page.evaluate(() => { window.__finales.splice(0); window.__cues.splice(0); window.__moments.splice(0); });
  await page.tap('#clear-done'); await page.waitForTimeout(1200);
  assert.deepEqual(await page.evaluate(() => [window.__finales.splice(0), window.__moments.splice(0)]), [['confetti'], ['cleansweep']]);
  assert.ok((await cues(page)).includes('cleansweep'));
  assert.deepEqual(await earned(), [1, 1]);
  assert.deepEqual(await page.evaluate(() => ['sweep-plus', 'sweep-total', 'sweep-next', 'sweep-count'].map(id => document.getElementById(id).textContent)), ['+1', '1', '4 to Fireworks', 'Your first clean sweep']);
  await page.tap('#sweep-card'); await page.waitForTimeout(500);
  assert.equal(await page.isVisible('#moment'), false, 'a touch sends the card away');
  assert.equal(await page.textContent('#empty-title'), 'All quiet');
  assert.equal(await page.textContent('#count'), 'All quiet');
  await page.tap('#back'); await page.waitForTimeout(450);
  assert.equal(await page.textContent('#tally-chip'), '1 cleared');
  await page.tap('#tally-chip'); await page.waitForTimeout(400);
  assert.equal(await page.textContent('#rw-total'), '1');
  assert.deepEqual(await page.evaluate(() => { const row = document.querySelector('#rw-path .rung[data-id="fireworks"]'); return [row.dataset.state, row.querySelector('small').textContent, row.querySelector('.rung-main').getAttribute('aria-disabled')]; }), ['next', 'Locked. Finale · 5 cleared · 4 to go', ''], 'Fireworks is next, at 5');
  assert.ok(await inView(page, '#rewards-dialog [data-close].solid-btn'));
  await page.tap('#rewards-dialog [data-close].solid-btn'); await page.waitForTimeout(300);
  await page.reload(); await page.waitForSelector('#lists .tile-row');          // the app reopens on the Lists screen it was left on
  assert.equal(await page.getAttribute('#app', 'data-view'), 'home');
  await page.waitForTimeout(450);
  assert.equal(await page.textContent('#tally-chip'), '1 cleared', 'the count survives a reload');
  assert.equal(await page.textContent('#lists .tile-row:nth-child(4) .tile-count'), 'All quiet', 'and so does the swept list\'s rest');
};
const searchMovePickBin = async page => {
  const start = await openTexts(page);
  // pick one for me
  await page.tap('#pick'); await page.waitForTimeout(400);
  const picked = await page.textContent('#pick-task');
  assert.ok(start.includes(picked));
  await page.tap('#pick-again'); await page.waitForTimeout(300);
  const second = await page.textContent('#pick-task');
  assert.ok(start.includes(second) && second !== picked, 'Another gives a different task');
  await page.tap('#pick-done'); await page.waitForTimeout(1000);
  assert.deepEqual(await openTexts(page), start.filter(t => t !== second), '"Done it" completed exactly that task');
  // move a task to another list, and undo it
  let now = await openTexts(page);
  await page.tap('#open .row:nth-child(1) button.text'); await page.tap('.tool-move'); await page.waitForTimeout(400);
  assert.deepEqual(await page.$$eval('#move-targets .target-btn span', n => n.map(x => x.textContent)), ['Weekend', 'Someday', 'Gift ideas']);
  await page.tap('#move-targets .target-btn:nth-child(1)'); await page.waitForTimeout(500);
  assert.deepEqual(await openTexts(page), now.slice(1));
  assert.match((await page.textContent('#toast-text')).replace(/[\u2068\u2069]/g, ''), /Moved to “Weekend”/);      // (the name is isolated for right-to-left names)
  await page.tap('#back'); await page.waitForTimeout(450);
  assert.equal(await page.textContent('#lists .tile-row:nth-child(2) .tile-count'), '4 open');
  // search across lists
  await page.fill('#search-text', 'door'); await page.waitForTimeout(200);
  assert.equal(await page.textContent('#results-note'), '1 match');
  assert.equal(await page.isVisible('#lists'), false);
  assert.equal(await page.textContent('#results .result mark'), 'door');
  assert.match(await page.textContent('#results .result small'), /Weekend/);
  await page.fill('#search-text', 'zzzz'); await page.waitForTimeout(200);
  assert.equal(await page.textContent('#results-note'), 'Nothing matches that.');
  await page.fill('#search-text', 'FERN'); await page.waitForTimeout(200);       // a finished task, any letter case
  assert.match(await page.textContent('#results .result small'), /Brain dump · done/);
  await page.tap('#results .result'); await page.waitForTimeout(600);
  assert.equal(await title(page), 'Brain dump');
  assert.equal(await page.locator('#done .row.found').count(), 1, 'the found task is shown and highlighted');
  assert.equal(await page.inputValue('#search-text'), '');
  // recently deleted: a task, then a whole list, restored from the bin
  now = await openTexts(page);
  const row = await center(page, '#open .row:nth-child(1) .text');
  await finger(page, [row, { x: row.x - 180, y: row.y }]);
  assert.deepEqual(await openTexts(page), now.slice(1));
  await page.tap('#back'); await page.waitForTimeout(450);
  await page.focus('#lists .tile-row:nth-child(3) .tile-open'); await page.keyboard.press('Delete'); await page.tap('#confirm-yes'); await page.waitForTimeout(400);
  assert.deepEqual(await tileNames(page), ['Brain dump', 'Weekend', 'Gift ideas']);
  await page.tap('#open-settings'); await page.waitForTimeout(400);
  assert.equal(await page.textContent('#open-trash'), 'Recently deleted (2)');
  await page.evaluate(() => document.getElementById('open-trash').scrollIntoView()); await page.tap('#open-trash'); await page.waitForTimeout(400);
  assert.match(await page.textContent('#trash-list'), /Someday.*A whole list, with 3 tasks/s);
  assert.match(await page.textContent('#trash-list'), new RegExp(now[0].replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '.*From Brain dump', 's'));
  assert.ok(await inView(page, '#trash-dialog [data-close].solid-btn'));
  await page.tap('#trash-list li:nth-child(1) button'); await page.waitForTimeout(300);
  await page.tap('#trash-list li:nth-child(1) button'); await page.waitForTimeout(300);
  assert.match(await page.textContent('#trash-note'), /Nothing here/);
  await page.tap('#trash-dialog [data-close].solid-btn'); await page.waitForTimeout(450);    // (a second tap on the same spot sooner is a double tap)
  await page.tap('#settings-close'); await page.waitForTimeout(300);
  assert.deepEqual(await tileNames(page), ['Brain dump', 'Weekend', 'Gift ideas', 'Someday'], 'the list is back, with its tasks');
  assert.equal(await page.textContent('#lists .tile-row:nth-child(4) .tile-count'), '3 open');
  await page.tap('#lists .tile-row:nth-child(1) .tile-open'); await page.waitForTimeout(450);
  assert.equal((await openTexts(page))[0], now[0], 'the task is back in its list');
  await page.reload(); await page.waitForSelector('#open .row');
  assert.equal((await openTexts(page))[0], now[0]);
};

const themesAndTextSize = async page => {
  const pairs = () => page.evaluate(() => {
    const lum = c => { const x = document.createElement('canvas').getContext('2d'); x.fillStyle = c; x.fillRect(0, 0, 1, 1);
      const [r, g, b] = [...x.getImageData(0, 0, 1, 1).data].map(v => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
      return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
    const ratio = (a, b) => { const [hi, lo] = [lum(a), lum(b)].sort((p, q) => q - p); return (hi + 0.05) / (lo + 0.05); };
    const worst = {};
    // every list colour, against every surface text sits on
    for (const tile of document.querySelectorAll('#lists .tile-row')) {
      const s = getComputedStyle(tile), v = n => s.getPropertyValue(n).trim();
      const found = { text: ratio(v('--ink'), v('--surface-hi')), textLow: ratio(v('--ink'), v('--surface-lo')), muted: ratio(v('--muted'), v('--bg')), mutedOnSunk: ratio(v('--muted'), v('--sunk')), accent: ratio(v('--on-accent'), v('--accent')), tile: ratio(v('--on-tile'), v('--tile')), tileDeep: ratio(v('--on-tile'), v('--tile2')), accentOnBg: ratio(v('--accent'), v('--bg')) };
      for (const [k, x] of Object.entries(found)) worst[k] = Math.min(worst[k] ?? 99, x);
    }
    return worst;
  });
  await page.tap('#back'); await page.waitForTimeout(450);
  for (const theme of THEMES) {
    await page.tap('#open-settings'); await page.waitForTimeout(350);
    await fineTune(page);
    await page.check('#theme-' + theme, { force: true });
    assert.equal(await page.getAttribute('html', 'data-theme'), theme);
    assert.ok(await inView(page, '#settings-close'));
    await page.tap('#settings-close'); await page.waitForTimeout(350);
    for (const [name, value] of Object.entries(await pairs())) assert.ok(value >= (name === 'accentOnBg' ? 3 : 4.5), `${theme}: ${name} contrast ${value.toFixed(2)}`);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), theme + ': no sideways scroll');
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/theme-${theme}.png` });
  }
  await page.tap('#open-settings'); await page.waitForTimeout(300);
  await fineTune(page);
  await page.check('#theme-neon', { force: true });
  await page.check('#size-xl', { force: true });
  assert.equal(await page.evaluate(() => getComputedStyle(document.documentElement).fontSize), '20px');
  assert.ok(await inView(page, '#settings-close'), 'Done still reachable at the largest text size');
  await page.tap('#settings-close');
  await page.reload(); await page.waitForSelector('#lists .tile-row');         // (it starts on the screen it was left on: the Lists screen)
  assert.equal(await page.getAttribute('html', 'data-theme'), 'neon');
  assert.equal(await page.getAttribute('html', 'data-size'), 'xl');
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'largest text does not overflow sideways');
  await layoutChecks(page);
};


// Sound packs: the choice in Settings, each pack's own phrase, every cue voiced by the chosen pack, and the choice kept.
const soundPacks = async page => {
  const listen = () => { window.__voiced = []; document.addEventListener('quiet:cue', e => window.__voiced.push(`${e.detail.name}:${e.detail.pack}${e.detail.played ? '' : ':skipped'}`)); };
  await page.addInitScript(listen); await page.evaluate(listen);
  const voiced = () => page.evaluate(() => window.__voiced.splice(0));
  await page.tap('#back'); await page.waitForTimeout(450);
  await page.tap('#open-settings'); await page.waitForTimeout(450);
  assert.deepEqual(await page.$$eval('#sounds-choice input', nodes => nodes.map(n => n.value)), ['classic', 'glass', 'wood', 'arcade', 'hush']);
  assert.deepEqual(await page.$$eval('#sounds-choice label', nodes => nodes.map(n => n.textContent)), ['Classic', 'Glass', 'Wood', 'Arcade', 'Hush']);
  assert.equal(await page.isChecked('#sounds-classic'), true, 'Classic is where everyone starts');
  const small = await page.$$eval('#sounds-choice label', nodes => nodes.map(n => n.getBoundingClientRect()).filter(r => r.width < 44 || r.height < 44).length);
  assert.equal(small, 0, 'each pack is a full-size touch target');
  await voiced();
  for (const pack of ['glass', 'wood', 'arcade', 'hush']) {
    await page.tap('#sounds-' + pack); await page.waitForTimeout(200);
    assert.equal(await page.isChecked('#sounds-' + pack), true);
    assert.deepEqual(await voiced(), [`demo:${pack}`], 'choosing a pack plays its own phrase');
  }
  assert.match(await page.textContent('#settings-status'), /Sounds: Hush/);
  assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('quiet-list-ui')).sounds), 'hush');
  await fineTune(page); await voiced();
  await page.check('#theme-noir', { force: true });
  assert.deepEqual(await voiced(), ['theme:hush'], 'a change of look is heard, in the chosen pack');
  await page.check('#theme-jewel', { force: true });
  await page.tap('#settings-close'); await page.waitForTimeout(350);
  await page.tap('#lists .tile-row:nth-child(1) .tile-open'); await page.waitForTimeout(450);
  await voiced();
  await page.tap('#open .row:nth-child(1) .check'); await page.waitForTimeout(800);
  let heard = await voiced();
  assert.ok(heard.includes('done:hush') && heard.every(h => h.endsWith(':hush')), 'cues are voiced by the chosen pack: ' + heard);
  // kept across a reload; a pack name this version does not know falls back to Classic
  await page.reload(); await page.waitForSelector('#open .row');
  await page.tap('#fab'); await page.keyboard.type('Sample for the quiet pack'); await page.keyboard.press('Enter'); await page.waitForTimeout(300);
  heard = await voiced();
  assert.ok(heard.includes('add:hush'), 'still Hush after a reload: ' + heard);
  await page.evaluate(() => { const ui = JSON.parse(localStorage.getItem('quiet-list-ui')); localStorage.setItem('quiet-list-ui', JSON.stringify({ ...ui, sounds: 'kazoo' })); });
  await page.reload(); await page.waitForSelector('#open .row');
  await page.tap('#fab'); await page.keyboard.type('Sample for the first pack'); await page.keyboard.press('Enter'); await page.waitForTimeout(300);
  heard = await voiced();
  assert.ok(heard.includes('add:classic'), 'an unknown pack plays as Classic: ' + heard);
  await page.tap('#title'); await page.tap('#back'); await page.waitForTimeout(450);
  await page.tap('#open-settings'); await page.waitForTimeout(450);
  assert.equal(await page.isChecked('#sounds-classic'), true);
  // with sound switched off a pack can still be chosen; nothing plays
  await page.tap('#sound-toggle'); await voiced();
  await page.tap('#sounds-wood'); await page.waitForTimeout(150);
  assert.deepEqual(await voiced(), ['demo:wood:skipped']);
  assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('quiet-list-ui')).sounds), 'wood');
  await layoutChecks(page);
};


/* ---------- this round: safe areas, bottom sheets, live colour preview, no-wait motion, card material ---------- */
// Pretends to be an iPhone with a Dynamic Island: 59px at the top, 34px at the bottom.
const withInsets = (page, top = 59, bottom = 34) => page.evaluate(([t, b]) => { const r = document.documentElement; r.style.setProperty('--sat', t + 'px'); r.style.setProperty('--sab', b + 'px'); }, [top, bottom]);
const box = async (page, selector) => page.evaluate(sel => { const e = [...document.querySelectorAll(sel)].find(n => n.getClientRects().length); if (!e) return null; const r = e.getBoundingClientRect(); return { top: r.top, bottom: r.bottom, left: r.left, right: r.right, height: r.height, width: r.width }; }, selector);

const safeAreas = async page => {
  await withInsets(page);
  const vh = await page.evaluate(() => innerHeight), SAT = 59, SAB = 34;
  // the app itself sits below the island and above the home indicator
  assert.ok((await box(page, '#back')).top >= SAT, 'header below the island');
  assert.ok((await box(page, '#fab')).bottom <= vh - SAB, 'add button above the home indicator');
  await page.tap('#back'); await page.waitForTimeout(450);
  const check = async (name, dialog, { closeBy }) => {
    await page.waitForTimeout(550);
    const sheet = await box(page, dialog);
    assert.ok(sheet, name + ' is open');
    assert.ok(sheet.top >= SAT + 8, `${name}: top edge ${Math.round(sheet.top)} clears the island (${SAT})`);
    assert.ok(Math.abs(sheet.bottom - vh) <= 1, `${name}: attached to the bottom edge`);
    const title = await box(page, `${dialog} h2`);
    assert.ok(title.top >= SAT + 8 && title.bottom <= vh, `${name}: title fully visible`);
    const x = await box(page, `${dialog} .sheet-head .icon-btn`);
    if (x) assert.ok(x.top >= SAT + 8 && x.height >= 44 && x.width >= 44 && x.right <= await page.evaluate(() => innerWidth), `${name}: close button visible and full size`);
    for (const button of await page.$$eval(`${dialog} .sheet-foot button`, n => n.filter(b => b.getClientRects().length).map(b => { const r = b.getBoundingClientRect(); return { text: b.textContent, bottom: r.bottom, top: r.top }; }))) {
      assert.ok(button.bottom <= vh - SAB && button.top >= SAT, `${name}: "${button.text}" clears the home indicator (${Math.round(button.bottom)} of ${vh})`);
    }
    const body = await page.evaluate(sel => { const b = document.querySelector(sel + ' .sheet-body'); return { scrolls: b.scrollHeight > b.clientHeight + 4, sheetScrolls: document.querySelector(sel).scrollHeight > document.querySelector(sel).clientHeight + 1 }; }, dialog);
    assert.ok(!body.sheetScrolls, `${name}: only the middle scrolls`);
    if (body.scrolls) {      // long content: its last element can be brought into view above the footer
      await page.evaluate(sel => { const b = document.querySelector(sel + ' .sheet-body'); b.scrollTop = b.scrollHeight; }, dialog);
      const last = await page.evaluate(sel => { const b = document.querySelector(sel + ' .sheet-body'); const r = b.lastElementChild.getBoundingClientRect(), v = b.getBoundingClientRect(); return r.bottom <= v.bottom + 1; }, dialog);
      assert.ok(last, `${name}: the end of the content is reachable`);
    }
    await closeBy();
    await page.waitForTimeout(450);
    assert.equal(await page.isVisible(dialog), false, `${name}: dismissed`);
    assert.equal(await page.locator('.sheet-ghost, .sheet-scrim').count(), 0, `${name}: nothing left behind`);
  };
  await page.tap('#open-settings');
  await check('Settings', '#settings-dialog', { closeBy: () => page.tap('#settings-close-x') });
  await page.tap('#open-settings');
  await check('Settings again', '#settings-dialog', { closeBy: () => page.tap('#settings-close') });
  await page.tap('#open-rewards');
  await check('Rewards', '#rewards-dialog', { closeBy: () => page.tap('#rewards-dialog .sheet-foot [data-close]') });
  await page.tap('#new-list');
  await check('New list', '#list-dialog', { closeBy: () => page.keyboard.press('Escape') });
  await page.focus('#lists .tile-row:nth-child(2) .tile-open'); await page.keyboard.press('+');
  await check('Quick add', '#quick-dialog', { closeBy: () => page.tap('#quick-close-x') });
  await page.focus('#lists .tile-row:nth-child(2) .tile-open'); await page.keyboard.press('Delete');
  await check('Delete confirmation', '#confirm-dialog', { closeBy: () => page.tap('#confirm-no') });
  await page.tap('#open-settings'); await page.waitForTimeout(500);
  await page.evaluate(() => document.getElementById('open-trash').scrollIntoView()); await page.tap('#open-trash');
  await check('Recently deleted', '#trash-dialog', { closeBy: () => page.tap('#trash-dialog .sheet-head [data-close]') });
  await page.tap('#settings-close'); await page.waitForTimeout(450);
  await page.tap('#lists .tile-row:nth-child(1) .tile-open'); await page.waitForTimeout(500);
  await page.tap('#pick');
  await check('Just this one', '#pick-dialog', { closeBy: () => page.tap('#pick-dialog .sheet-head [data-close]') });
  await page.tap('#open .row:nth-child(1) button.text'); await page.tap('.tool-move');
  await check('Move to', '#move-dialog', { closeBy: () => page.tap('#move-dialog .sheet-foot [data-close]') });
  // the banner and the run counter also stay out of the island
  await page.keyboard.press('Escape');
  await page.tap('#open .row:nth-child(1) .check'); await page.waitForTimeout(500); await page.tap('#open .row:nth-child(1) .check'); await page.waitForTimeout(300);
  assert.ok((await box(page, '#combo')).top >= SAT, 'run counter below the island');
};

const sheetDismissal = async page => {
  await withInsets(page);
  await page.tap('#pick'); await page.waitForTimeout(600);
  const grab = await box(page, '#pick-dialog .sheet-grab');
  const start = { x: (grab.left + grab.right) / 2, y: (grab.top + grab.bottom) / 2 };
  // a short tug springs back
  await finger(page, [start, { x: start.x, y: start.y + 40 }], { steps: 14 });
  assert.equal(await page.isVisible('#pick-dialog'), true, 'a short drag does not dismiss');
  assert.equal(await page.evaluate(() => document.getElementById('pick-dialog').style.transform), '');
  // a real drag down dismisses
  await finger(page, [start, { x: start.x + 4, y: start.y + 190 }]);
  assert.equal(await page.isVisible('#pick-dialog'), false, 'dragging the handle down dismisses');
  // dragging by the title bar works too; the X inside it is still a button
  await page.tap('#pick'); await page.waitForTimeout(600);
  const head = await box(page, '#pick-dialog h2');
  await finger(page, [{ x: head.left + 30, y: head.top + 10 }, { x: head.left + 30, y: head.top + 210 }]);
  assert.equal(await page.isVisible('#pick-dialog'), false);
  await page.tap('#pick'); await page.waitForTimeout(600);
  await page.tap('#pick-dialog .sheet-head [data-close]'); await page.waitForTimeout(400);
  assert.equal(await page.isVisible('#pick-dialog'), false, 'X closes');
  // tap on the dimmed area above a short sheet
  await page.tap('#pick'); await page.waitForTimeout(600);
  const top = (await box(page, '#pick-dialog')).top;
  assert.ok(top > 200, 'a short sheet leaves the screen above it visible');
  await page.touchscreen.tap(60, Math.floor(top / 2)); await page.waitForTimeout(400);
  assert.equal(await page.isVisible('#pick-dialog'), false, 'tap outside closes');
  // focus returns to what opened it, and the list underneath works straight away
  assert.equal(await page.evaluate(() => document.activeElement.id), 'pick');
  const n = (await openTexts(page)).length;
  await page.tap('#open .row:nth-child(1) .check'); await page.waitForTimeout(600);
  assert.equal((await openTexts(page)).length, n - 1);
  // with the keyboard up (less of the screen visible) a sheet still fits and its buttons are reachable
  await page.tap('#back'); await page.waitForTimeout(400);
  await page.setViewportSize({ width: 393, height: 420 }); await page.waitForTimeout(250);
  await page.tap('#new-list'); await page.waitForTimeout(600);
  const vh = await page.evaluate(() => innerHeight);
  const sheet = await box(page, '#list-dialog'), save = await box(page, '#list-save'), name = await box(page, '#list-name');
  assert.ok(sheet.top >= 59 + 8 && sheet.bottom <= vh + 1, `fits the visible area (${Math.round(sheet.top)}..${Math.round(sheet.bottom)} of ${vh})`);
  assert.ok(save.bottom <= vh && save.top >= sheet.top, 'Create is on screen');
  await page.evaluate(() => document.getElementById('list-name').scrollIntoView({ block: 'center' }));
  assert.ok((await box(page, '#list-name')).bottom <= (await box(page, '#list-dialog .sheet-foot')).top + 1, 'the field being typed in is not under the buttons');
  assert.ok(name.height >= 44);
};

const colourPreview = async page => {
  await page.tap('#back'); await page.waitForTimeout(450);
  const before = await page.$$eval('#lists .tile-name', n => n.length);
  await page.tap('#new-list'); await page.waitForTimeout(500);
  assert.ok(await inView(page, '#list-preview'), 'the preview card is on screen');
  assert.deepEqual([await page.textContent('#preview-name'), await page.textContent('#preview-count')], ['New list', 'Empty']);
  await page.keyboard.type('Gaming');
  assert.equal(await page.textContent('#preview-name'), 'Gaming', 'the name is previewed as it is typed');
  const look = sel => page.evaluate(s => { const t = document.querySelector(s); const c = getComputedStyle(t); return { bg: c.backgroundImage, border: c.borderColor, color: c.color, radius: c.borderRadius, name: getComputedStyle(t.querySelector('.tile-name')).font }; }, sel);   // the list's colour washes the whole card
  const seen = new Set();
  for (const [colour, gem, hue] of [['sky', 'Sky', '240'], ['rose', 'Ruby', '25'], ['sage', 'Sage', '150'], ['teal', 'Lagoon', '195']]) {
    await page.check('#color-' + colour, { force: true }); await page.waitForTimeout(350);
    assert.equal(await page.textContent('#colour-name'), gem, 'the colour is named');
    assert.equal(await page.evaluate(() => document.getElementById('list-preview').style.getPropertyValue('--h')), hue);
    seen.add((await look('#list-preview .tile')).bg);
  }
  assert.equal(seen.size, 4, 'each colour visibly changes the preview');
  assert.equal(await page.$$eval('#lists .tile-name', n => n.length), before, 'nothing is saved while previewing');
  const preview = await look('#list-preview .tile');
  await page.tap('#list-save'); await page.waitForTimeout(600);
  assert.equal(await title(page), 'Gaming');
  await page.tap('#back'); await page.waitForTimeout(700);
  const made = await look('#lists .tile-row:last-child .tile');
  assert.deepEqual(made, preview, 'the saved card is painted exactly like its preview');
  // editing: the preview shows the real count; picking a colour and cancelling changes nothing
  await page.tap('#lists .tile-row:nth-child(2) .tile-open'); await page.waitForTimeout(500);
  await page.tap('#list-more'); await page.waitForTimeout(500);
  assert.deepEqual([await page.textContent('#preview-name'), await page.textContent('#preview-count')], ['Weekend', '3 open']);
  await page.check('#color-rose', { force: true }); await page.waitForTimeout(300);
  assert.equal(await page.textContent('#colour-name'), 'Ruby');
  await page.tap('#list-cancel'); await page.waitForTimeout(400);
  assert.equal(await page.evaluate(() => document.documentElement.style.getPropertyValue('--h')), '60', 'cancelled: the list keeps its colour');
  await page.tap('#list-more'); await page.waitForTimeout(500);
  assert.equal(await page.textContent('#colour-name'), 'Peach', 'reopening shows the saved colour, not the abandoned pick');
  await page.check('#color-teal', { force: true }); await page.tap('#list-save'); await page.waitForTimeout(400);
  assert.equal(await page.evaluate(() => document.documentElement.style.getPropertyValue('--h')), '195', 'saved: the list takes the new colour');
  await page.reload(); await page.waitForSelector('#open .row');
  assert.equal(await page.evaluate(() => document.documentElement.style.getPropertyValue('--h')), '195');
};

const noWaiting = async page => {
  const start = await openTexts(page);
  // the list has already moved on within a frame or two of the tap
  await page.tap('#open .row:nth-child(1) .check');
  await page.waitForTimeout(60);
  assert.deepEqual(await openTexts(page), start.slice(1), 'the row is gone from the list at once');
  assert.equal(await page.locator('.row-ghost').count(), 1, 'its leaving copy is still on its way out');
  // three quick ticks in a row all land, each on a different task
  await page.tap('#open .row:nth-child(1) .check'); await page.waitForTimeout(90);
  await page.tap('#open .row:nth-child(1) .check'); await page.waitForTimeout(90);
  await page.tap('#open .row:nth-child(1) .check'); await page.waitForTimeout(700);
  assert.deepEqual(await openTexts(page), start.slice(4), 'rapid ticks are not swallowed by animation');
  assert.equal(await page.locator('.row-ghost').count(), 0, 'leaving copies clean up after themselves');
  assert.equal(await page.textContent('#combo'), '×4');
  // swipe-complete and swipe-delete: also immediate
  await page.tap('#fab'); for (const t of ['one', 'two', 'three']) { await page.keyboard.type(t); await page.keyboard.press('Enter'); await page.waitForTimeout(150); }
  await page.tap('#title'); await page.waitForTimeout(300);
  let row = await center(page, '#open .row:nth-child(1) .text');
  const cdp = await page.context().newCDPSession(page);
  const touch = (type, p) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: p ? [p] : [] });
  await touch('touchStart', row); for (let i = 1; i <= 8; i++) { await touch('touchMove', { x: row.x + i * 22, y: row.y }); await page.waitForTimeout(10); } await touch('touchEnd');
  await page.waitForTimeout(70);
  assert.equal((await openTexts(page))[0], 'two', 'swipe-complete updates the list at once');
  await page.waitForTimeout(600);
  // going back folds the list into its tile and the Lists screen is usable immediately
  await page.tap('#back'); await page.waitForTimeout(90);
  assert.equal(await page.getAttribute('#app', 'data-view'), 'home');
  await page.tap('#lists .tile-row:nth-child(2) .tile-open'); await page.waitForTimeout(600);
  assert.equal(await title(page), 'Weekend', 'a tap during the fold animation is honoured');
  // card material: no hard-edged split left, and the open-list marker is gone on phones
  await page.tap('#back'); await page.waitForTimeout(600);
  const paint = await page.evaluate(() => { const t = document.querySelector('#lists .tile-row[aria-current="true"] .tile'); return { before: getComputedStyle(t, '::before').backgroundImage, base: getComputedStyle(t).backgroundImage, outline: getComputedStyle(t).outlineStyle, afterWidth: getComputedStyle(t, '::after').width }; });
  assert.ok(!/(\d+(\.\d+)?%)\s*,\s*[^,]+\s+\1/.test(paint.before) && !/34\.2%/.test(paint.before + paint.base), 'no two colour stops at the same position (that is what drew the hard line)');
  assert.equal(paint.outline, 'none', 'no open-list marker on a phone');
  assert.ok(parseFloat(paint.afterWidth) > 300, 'the old 5px bar is gone (the pseudo-element is now the full-width light pass)');
};

const frameTimes = async page => {
  // A paging drag with the processor slowed 4x, as a rough stand-in for a mid-range phone.
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  await page.evaluate(() => { window.__frames = []; let last = performance.now(); const tick = now => { window.__frames.push(now - last); last = now; window.__raf = requestAnimationFrame(tick); }; window.__raf = requestAnimationFrame(tick); });
  const y = (await page.locator('#open').boundingBox()); const from = { x: 320, y: y.y + y.height + 60 };
  for (let round = 0; round < 3; round++) {
    await finger(page, [from, { x: 60, y: from.y }], { steps: 24 });
    await finger(page, [{ x: 80, y: from.y }, { x: 340, y: from.y }], { steps: 24 });
  }
  // three ticks, 250ms apart: on rows 1, 2, 1, since two taps that quick on one spot are a double tap, which counts once
  for (const n of [1, 2, 1]) { await page.tap(`#open .row:nth-child(${n}) .check`); await page.waitForTimeout(250); }
  const frames = await page.evaluate(() => { cancelAnimationFrame(window.__raf); return window.__frames.slice(5); });
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
  const sorted = [...frames].sort((a, b) => a - b);
  const p = q => sorted[Math.floor(sorted.length * q)];
  const report = { frames: frames.length, median: +p(0.5).toFixed(1), p95: +p(0.95).toFixed(1), worst: +sorted.at(-1).toFixed(1), over50ms: frames.filter(f => f > 50).length };
  console.log('   frame times, CPU slowed 4x (ms):', JSON.stringify(report));
  assert.ok(report.median <= 20, 'median frame within ~one 60Hz frame: ' + report.median);
  assert.ok(report.p95 <= 50, '95% of frames under 50ms: ' + report.p95);
};


/* ---------- this round: steps, smart paste, focus, top-edge swipe, surfaces, reward previews, shortcuts, existing data ---------- */
const { existingData } = require('./fixture.cjs');
// One finger under manual control, so the screen can be inspected in the middle of a gesture.
async function liveFinger(page) {
  const cdp = await page.context().newCDPSession(page);
  let at = null;
  const send = (type, p) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: p ? [{ x: p.x, y: p.y }] : [] });
  return {
    down: async p => { at = p; await send('touchStart', p); },
    to: async (p, steps = 12) => { for (let s = 1; s <= steps; s++) { await send('touchMove', { x: at.x + (p.x - at.x) * s / steps, y: at.y + (p.y - at.y) * s / steps }); await page.waitForTimeout(14); } at = p; },
    up: async () => { await page.waitForTimeout(40); await send('touchEnd'); await cdp.detach(); await page.waitForTimeout(700); },
  };
}
const isOpen = (page, id) => page.evaluate(i => document.getElementById(i).open, id);
const chipText = (page, n) => page.textContent(`#open .row:nth-child(${n}) .steps-chip`);
const stepTexts = page => page.$$eval('#open .step-text:not(.step-new)', n => n.map(i => i.value));
const stored = page => page.evaluate(() => JSON.parse(localStorage.getItem('quiet-list-v1')));

const stepsFlow = async page => {
  const start = await openTexts(page);
  // a part-way left swipe shows the steps mark, not the delete mark; letting go there opens the steps
  let row = await center(page, '#open .row:nth-child(2) .text');
  let f = await liveFinger(page);
  await f.down(row); await f.to({ x: row.x - 66, y: row.y + 2 });
  assert.equal(await page.getAttribute('#open .row:nth-child(2)', 'data-zone'), 'steps');
  assert.equal(await page.getAttribute('#open .row:nth-child(2)', 'data-armed'), null, 'not armed to delete yet');
  await f.up();
  assert.deepEqual(await openTexts(page), start, 'nothing was deleted');
  assert.equal(await page.evaluate(() => document.activeElement.classList.contains('step-new')), true, 'ready to type the first step');
  await cues(page);
  for (const text of ['Check the drawer', 'Ask at the shop', 'Try the box in the hall']) { await page.keyboard.type(text); await page.keyboard.press('Enter'); await page.waitForTimeout(250); }
  assert.deepEqual(await stepTexts(page), ['Check the drawer', 'Ask at the shop', 'Try the box in the hall']);
  assert.equal(await page.locator('#open .step-new').count(), 0, 'three is the limit');
  assert.match(await page.textContent('#open .steps-note'), /3 steps is the limit/);
  assert.equal((await chipText(page, 2)).trim(), '0/3 steps');
  await page.evaluate(() => document.activeElement.blur());
  await layoutChecks(page);
  // ticking a step counts it, plays its own small sound, and does not complete the task
  await cues(page);
  await page.tap('#open .row:nth-child(2) .step:nth-child(1) .check'); await page.waitForTimeout(300);
  assert.equal((await chipText(page, 2)).trim(), '1/3 steps');
  assert.deepEqual(await cues(page), ['step']);
  assert.deepEqual(await openTexts(page), start, 'the task itself is still open');
  // editing a step's words, then leaving the field, keeps them
  await page.tap('#open .row:nth-child(2) .step:nth-child(2) .step-text');
  await page.keyboard.press('End'); await page.keyboard.type(' tomorrow');
  await page.tap('#title'); await page.waitForTimeout(350);
  assert.equal((await stepTexts(page))[1], 'Ask at the shop tomorrow');
  // removing one makes room again
  await page.tap('#open .row:nth-child(2) .step:nth-child(3) .step-x'); await page.waitForTimeout(300);
  assert.equal((await stepTexts(page)).length, 2);
  assert.equal(await page.locator('#open .step-new').count(), 1);
  await page.evaluate(() => document.activeElement.blur());
  // everything is stored, and comes back after a reload (collapsed, with the count on the chip)
  await page.reload(); await page.waitForSelector('#open .row'); await page.waitForTimeout(400);
  assert.equal((await chipText(page, 2)).trim(), '1/2 steps');
  assert.equal(await page.locator('#open .steps').count(), 0);
  const saved = (await stored(page)).lists[0].tasks.find(t => t.text === start[1]);
  assert.deepEqual(saved.steps.map(s => [s.text, s.done]), [['Check the drawer', true], ['Ask at the shop tomorrow', false]]);
  await page.tap('#open .row:nth-child(2) .steps-chip'); await page.waitForTimeout(350);
  assert.equal(await page.locator('#open .steps').count(), 1, 'the chip opens them without a swipe');
  await page.tap('#open .row:nth-child(2) .steps-chip'); await page.waitForTimeout(350);
  assert.equal(await page.locator('#open .steps').count(), 0);

  // the swipes that existed before still do exactly what they did
  row = await center(page, '#open .row:nth-child(3) .text');
  await finger(page, [row, { x: row.x - 26, y: row.y + 2 }]);                          // too short: springs back
  assert.deepEqual(await openTexts(page), start);
  assert.equal(await page.locator('#open .steps').count(), 0);
  f = await liveFinger(page);
  await f.down(row); await f.to({ x: row.x - 190, y: row.y + 3 });
  assert.notEqual(await page.getAttribute('#open .row:nth-child(3)', 'data-armed'), null, 'past the old threshold it is armed to delete');
  await f.up();
  assert.equal((await openTexts(page)).includes(start[2]), false, 'a full left swipe still deletes');
  await page.tap('#toast-undo'); await page.waitForTimeout(500);
  assert.deepEqual(await openTexts(page), start, 'and Undo still brings it back');
  // a full left swipe that comes back before letting go cancels, as before
  f = await liveFinger(page);
  await f.down(row); await f.to({ x: row.x - 190, y: row.y + 3 }); await f.to({ x: row.x - 10, y: row.y + 3 }); await f.up();
  assert.deepEqual(await openTexts(page), start);
  assert.equal(await page.locator('#open .steps').count(), 0);
  // completing a task keeps its steps; the done row shows them as a count
  row = await center(page, '#open .row:nth-child(2) .text');
  await finger(page, [row, { x: row.x + 170, y: row.y + 4 }]);
  assert.equal((await openTexts(page)).includes(start[1]), false);
  await page.evaluate(() => { const d = document.querySelector('#done-wrap details, #done-wrap'); if (d && 'open' in d) d.open = true; });
  assert.match(await page.evaluate(() => document.querySelector('#done .steps-chip, #done-list .steps-chip, [data-done] .steps-chip')?.textContent ?? ''), /1\/2 steps/);
  assert.equal(await page.evaluate(() => document.querySelector('[data-done] .steps-chip').tagName), 'SPAN', 'not a control on a finished task');
};

const stepsKeyboard = async page => {
  const start = await openTexts(page);
  await page.focus('#open .row:nth-child(1) button.text'); await page.keyboard.press('s'); await page.waitForTimeout(300);
  assert.equal(await page.evaluate(() => document.activeElement.classList.contains('step-new')), true, 'S opens the steps of the focused task');
  await page.keyboard.type('Only step'); await page.keyboard.press('Enter'); await page.waitForTimeout(250);
  await page.keyboard.press('Enter'); await page.waitForTimeout(300);                       // Enter on the empty field closes them
  assert.equal(await page.locator('#open .steps').count(), 0);
  assert.equal((await chipText(page, 1)).trim(), '0/1 step');
  assert.equal(await page.evaluate(() => document.activeElement.classList.contains('steps-chip')), true, 'focus returns to the chip');
  await page.keyboard.press('Enter'); await page.waitForTimeout(300);
  assert.equal(await page.locator('#open .steps').count(), 1);
  await page.focus('#open .step .check input'); await page.keyboard.press('Space'); await page.waitForTimeout(250);
  assert.equal((await chipText(page, 1)).trim(), '1/1 step');
  // Escape in a step field leaves what was there and closes
  await page.focus('#open .step .step-text'); await page.keyboard.type('zzz'); await page.keyboard.press('Escape'); await page.waitForTimeout(300);
  assert.equal(await page.locator('#open .steps').count(), 0);
  assert.equal((await stored(page)).lists[0].tasks.find(t => t.text === start[0]).steps[0].text, 'Only step');
  // the same thing from the task's own toolbar
  await page.click('#open .row:nth-child(2) button.text'); await page.waitForTimeout(300);
  await page.click('#open .row:nth-child(2) .tool-steps'); await page.waitForTimeout(350);
  assert.equal(await page.evaluate(() => document.activeElement.classList.contains('step-new')), true);
  assert.deepEqual(await openTexts(page), start);
  await layoutChecks(page);
};

const smartPaste = async page => {
  const wideScreen = page.viewportSize().width >= 900;
  const tap = sel => (wideScreen ? page.click(sel) : page.tap(sel));
  const start = await openTexts(page);
  await tap('#list-more'); await page.waitForTimeout(450);
  await tap('#paste-open'); await page.waitForTimeout(500);
  assert.equal(await isOpen(page, 'paste-dialog'), true);
  assert.equal(await isOpen(page, 'list-dialog'), false);
  assert.equal(await page.isDisabled('#paste-add'), true, 'nothing to add yet');
  await page.fill('#paste-source', 'Notes from Tuesday:\n- [ ] renew the bus pass\n- [x] water the plants\n2. email Sam about the shed; measure the window\n\n   \n• buy string');
  assert.deepEqual(await page.$$eval('#paste-items input', n => n.map(i => i.value)), ['Notes from Tuesday:', 'renew the bus pass', 'water the plants', 'email Sam about the shed; measure the window', 'buy string']);
  assert.equal(await page.textContent('#paste-add'), 'Add 5 tasks');
  // a different split of the same note
  await page.check('#paste-commas', { force: true });
  assert.equal(await page.locator('#paste-items li').count(), 6, 'commas and semicolons split too');
  await page.check('#paste-lines', { force: true });
  assert.equal(await page.locator('#paste-items li').count(), 5);
  // edit the proposal: drop the heading, reword one, join two, add one by hand
  await tap('#paste-items li:nth-child(1) .paste-x');
  await page.fill('#paste-items li:nth-child(1) input', 'Renew the bus pass online');
  await tap('#paste-items li:nth-child(3) .paste-join');
  assert.deepEqual(await page.$$eval('#paste-items input', n => n.map(i => i.value)), ['Renew the bus pass online', 'water the plants email Sam about the shed; measure the window', 'buy string']);
  await tap('#paste-more'); await page.keyboard.type('Added by hand');
  await tap('#paste-more');                                                          // an empty row is simply ignored
  assert.equal(await page.textContent('#paste-add'), 'Add 4 tasks');
  assert.deepEqual(await openTexts(page), start, 'still nothing added to the list');
  await layoutChecks(page);
  await page.evaluate(() => document.activeElement.blur());
  await tap('#paste-add'); await page.waitForTimeout(600);
  assert.equal(await isOpen(page, 'paste-dialog'), false);
  assert.deepEqual(await openTexts(page), ['Renew the bus pass online', 'water the plants email Sam about the shed; measure the window', 'buy string', 'Added by hand', ...start]);
  assert.match(await page.textContent('#toast-text'), /Added 4 tasks/);
  await tap('#toast-undo'); await page.waitForTimeout(500);
  assert.deepEqual(await openTexts(page), start, 'one Undo takes the whole batch back');
  // closing the sheet adds nothing; a one-line paste into the capture field is just text, as before
  await tap('#list-more'); await page.waitForTimeout(450); await tap('#paste-open'); await page.waitForTimeout(450);
  await page.fill('#paste-source', 'one\ntwo');
  await page.evaluate(() => document.getElementById('paste-dialog').close()); await page.waitForTimeout(300);
  assert.deepEqual(await openTexts(page), start);
  if (wideScreen) await page.focus('#thought'); else await tap('#fab');
  const pasted = await page.evaluate(() => { const data = new DataTransfer(); data.setData('text', 'just one line, with a comma');
    return document.getElementById('thought').dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true })); });
  assert.equal(pasted, true, 'a single line is left to the browser');
  assert.equal(await isOpen(page, 'paste-dialog'), false);
};

const focusFlow = (calm = false) => async page => {
  const start = await openTexts(page);
  await page.click('#focus-open'); await page.waitForTimeout(500);
  assert.equal(await isOpen(page, 'focus-pick-dialog'), true);
  assert.equal(await page.textContent('#focus-pick-title'), 'Choose three');
  assert.equal(await page.isDisabled('#focus-start'), true);
  const pick = async sel => { await page.locator(sel).first().evaluate(n => n.click()); await page.waitForTimeout(120); };
  await pick('#focus-pick-list input[type=checkbox]:not(:checked)');
  await pick('#focus-pick-list input[type=checkbox]:not(:checked)');
  assert.equal(await page.isDisabled('#focus-start'), true, 'two is not three');
  assert.match(await page.textContent('#focus-pick-note'), /2 of 3 chosen/);
  // the third comes from another list
  await page.evaluate(() => { document.querySelector('#focus-pick-list details').open = true; });
  await pick('#focus-pick-list details input[type=checkbox]');
  assert.equal(await page.isDisabled('#focus-start'), false);
  assert.equal(await page.locator('#focus-pick-list input:not(:checked):not(:disabled)').count(), 0, 'a fourth cannot be chosen');
  await layoutChecks(page);
  await page.click('#focus-start'); await page.waitForTimeout(600);
  assert.equal(await isOpen(page, 'focus-dialog'), true);
  const names = await page.$$eval('#focus-cards .focus-card b', n => n.map(b => b.textContent));
  assert.deepEqual(names.slice(0, 2), start.slice(0, 2));
  assert.equal(names.length, 3);
  assert.equal(await page.textContent('#focus-title'), 'Just these three');
  // full-screen: the stage covers the whole window and nothing behind it can be reached
  const cover = await page.evaluate(() => { const r = document.getElementById('focus-dialog').getBoundingClientRect(); return [Math.round(r.left), Math.round(r.top), Math.round(r.width) >= innerWidth, Math.round(r.height) >= innerHeight]; });
  assert.deepEqual(cover, [0, 0, true, true]);
  await layoutChecks(page);
  // hide and come back: the session is kept, and the dock says so
  await page.click('#focus-hide'); await page.waitForTimeout(400);
  assert.equal(await isOpen(page, 'focus-dialog'), false);
  assert.notEqual(await page.getAttribute('#focus-open', 'data-on'), null);
  await page.reload(); await page.waitForSelector('#open .row'); await page.waitForTimeout(400);
  assert.notEqual(await page.getAttribute('#focus-open', 'data-on'), null, 'survives a reload');
  await page.click('#focus-open'); await page.waitForTimeout(500);
  assert.equal(await isOpen(page, 'focus-dialog'), true, 'the button goes straight back to the session');
  await page.evaluate(() => { window.__cues.splice(0); window.__finales.splice(0); });
  // finish them: two are ordinary, the third is the moment
  await page.click('#focus-cards .focus-card:nth-child(1) .check'); await page.waitForTimeout(350);
  assert.match(await page.textContent('#focus-progress'), /1 of 3 done/);
  await page.click('#focus-cards .focus-card:nth-child(2)'); await page.waitForTimeout(350);          // the whole card is a target
  assert.match(await page.textContent('#focus-progress'), /2 of 3 done/);
  assert.deepEqual(await page.evaluate(() => window.__finales), [], 'no celebration before the last one');
  // changing your mind is allowed
  await page.click('#focus-cards .focus-card:nth-child(2) .check'); await page.waitForTimeout(300);
  assert.match(await page.textContent('#focus-progress'), /1 of 3 done/);
  await page.click('#focus-cards .focus-card:nth-child(2) .check'); await page.waitForTimeout(300);
  await page.evaluate(() => window.__cues.splice(0));
  await page.click('#focus-cards .focus-card:nth-child(3) .check'); await page.waitForTimeout(500);
  assert.deepEqual(await page.evaluate(() => window.__finales), [calm ? 'focus:still' : 'focus'], 'its own celebration, not a list finale');
  assert.ok((await cues(page)).includes('focus'), 'and its own sound');
  assert.equal(await page.textContent('#focus-title'), 'Three for three.');
  assert.equal(await page.textContent('#focus-kicker'), 'Focus complete');
  assert.equal(await page.isVisible('#focus-done-text'), true);
  assert.equal(await page.isVisible('#focus-canvas'), !calm, calm ? 'no animation with Reduce Motion' : 'the celebration is drawn');
  assert.equal(await page.evaluate(() => document.activeElement.id), 'focus-again');
  await page.click('#focus-again'); await page.waitForTimeout(500);
  assert.equal(await isOpen(page, 'focus-dialog'), false);
  assert.equal(await page.getAttribute('#focus-open', 'data-on'), null, 'the session is over');
  assert.deepEqual(await openTexts(page), start.slice(2), 'the two from this list are done');
  assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('quiet-list-ui')).focus), null);
  // ending early leaves the tasks alone
  await page.click('#focus-open'); await page.waitForTimeout(450);
  await pick('#focus-pick-list input[type=checkbox]:not(:checked)'); await pick('#focus-pick-list input[type=checkbox]:not(:checked)'); await pick('#focus-pick-list input[type=checkbox]:not(:checked)');
  await page.click('#focus-start'); await page.waitForTimeout(500);
  await page.click('#focus-end'); await page.waitForTimeout(400);
  assert.equal(await isOpen(page, 'focus-dialog'), false);
  assert.deepEqual(await openTexts(page), start.slice(2));
  assert.equal(await page.getAttribute('#focus-open', 'data-on'), null);
};

const topEdgeSwipe = async page => {
  await withInsets(page);
  // (runs on the 21-list fixture: its first list is long, so there is real scrolling to protect, and has done tasks, so a
  // pull-up sweep could go off by mistake: none may, so every sweep and every sweep stage of the pull-up is recorded)
  await page.evaluate(() => { window.__swept = []; document.addEventListener('quiet:sweep', e => window.__swept.push('sweep ' + e.detail.listId)); document.addEventListener('quiet:push', e => { if (e.detail.stage === 'sweep') window.__swept.push(e.detail.stage); }); });
  const doneCounts = () => page.evaluate(() => JSON.parse(localStorage.getItem('quiet-list-v1') ?? 'null')?.lists.map(l => l.tasks.filter(t => t.done).length) ?? null);
  const doneBefore = await doneCounts();
  const noSweep = async gesture => {
    assert.deepEqual(await page.evaluate(() => window.__swept), [], `${gesture}: no pull-up sweep went off`);
    assert.deepEqual(await doneCounts(), doneBefore, `${gesture}: no done task was swept away`);
  };
  const scrollTop = () => page.evaluate(() => document.getElementById('scroller').scrollTop);
  const hint = () => page.isVisible('#release-hint');
  const view = () => page.getAttribute('#app', 'data-view');
  const x = 200, low = 640;
  // 1. an ordinary upward scroll that stops well short of the top: scrolls, no hint, stays put
  let f = await liveFinger(page);
  await f.down({ x, y: low }); await f.to({ x, y: 300 }, 16);
  assert.equal(await hint(), false);
  await f.up();
  assert.ok(await scrollTop() > 150, 'the list scrolled as usual');
  assert.equal(await view(), 'list');
  await noSweep('an ordinary scroll');
  // 2. all the way to the top edge: the hint appears only there; coming back down cancels
  f = await liveFinger(page);
  await f.down({ x, y: low }); await f.to({ x, y: 200 }, 16);
  assert.equal(await hint(), false, 'not yet: the finger is nowhere near the edge');
  await f.to({ x: x + 6, y: 70 }, 10);
  assert.equal(await hint(), true, 'at the top edge the hint shows');
  assert.equal(await page.textContent('#release-hint'), 'Release to view all lists');
  await page.waitForTimeout(260);                              // let it finish arriving before measuring
  const hintBox = await box(page, '#release-hint');
  assert.ok(hintBox.top >= 59, 'the hint sits below the island');
  await f.to({ x, y: 320 }, 10);
  assert.equal(await hint(), false, 'moving back hides it');
  await f.up();
  assert.equal(await view(), 'list', 'released after moving back: nothing happens');
  await noSweep('to the edge and back');
  // 3. to the edge and released there: back to all lists
  await page.evaluate(() => window.__cues.splice(0));
  f = await liveFinger(page);
  await f.down({ x, y: low }); await f.to({ x: x - 8, y: 64 }, 22);
  await page.waitForSelector('#release-hint', { state: 'visible', timeout: 1500 }).catch(() => {});   // the last move can arrive a frame late
  assert.equal(await hint(), true);
  await page.waitForTimeout(120);
  await f.up();
  assert.equal(await view(), 'home');
  assert.ok((await cues(page)).includes('back'));
  assert.equal(await hint(), false);
  await noSweep('to the edge and released');
  await page.tap('#lists .tile-row:nth-child(1) .tile-open'); await page.waitForTimeout(600);
  // 4. things that must not trigger it
  f = await liveFinger(page);                                   // starts in the upper part of the screen
  await f.down({ x, y: 300 }); await f.to({ x, y: 62 }, 14);
  assert.equal(await hint(), false, 'a short reach from the upper half is not the gesture');
  await f.up(); assert.equal(await view(), 'list');
  f = await liveFinger(page);                                   // a diagonal drag that happens to end near the top
  await f.down({ x: 30, y: 560 }); await f.to({ x: 385, y: 66 }, 16);
  assert.equal(await hint(), false, 'a slanted drag is not the gesture');
  await f.up();
  await page.waitForTimeout(400);
  await noSweep('a short reach, and a slanted drag');
  if (await view() !== 'list') { await page.tap('#lists .tile-row:nth-child(1) .tile-open'); await page.waitForTimeout(600); }
  await page.evaluate(() => { document.getElementById('scroller').scrollTop = 0; });
  // with a sheet open the gesture is off
  await page.tap('#list-more'); await page.waitForTimeout(450);
  f = await liveFinger(page);
  await f.down({ x, y: low }); await f.to({ x, y: 64 }, 14);
  assert.equal(await hint(), false);
  await f.up();
  await page.evaluate(() => document.getElementById('list-dialog').close()); await page.waitForTimeout(300);
  assert.equal(await view(), 'list');
  await noSweep('with a sheet open');
  // 5. the neighbours still work: pull to add, swipe to complete, paging
  const top = await center(page, '#open .row:nth-child(2) .text');
  await finger(page, [top, { x: top.x, y: top.y + 190 }]);
  assert.equal(await page.evaluate(() => document.activeElement.id), 'thought', 'pull-to-add is untouched');
  await page.evaluate(() => document.activeElement.blur());
  const before = await openTexts(page);
  const row = await center(page, '#open .row:nth-child(1) .text');
  await finger(page, [row, { x: row.x + 170, y: row.y + 4 }]);
  assert.equal((await openTexts(page)).length, before.length - 1, 'swipe to complete is untouched');
  const name = await title(page);
  await finger(page, [{ x: 330, y: 150 }, { x: 60, y: 156 }]);
  assert.notEqual(await title(page), name, 'paging between lists is untouched');
};

// While the keyboard is up the dock steps aside; the way back to all lists must still be one tap away.
const wayBackWhileTyping = async page => {
  // the back button lives in the top bar, so the keyboard never hides it
  assert.equal(await page.isVisible('#back'), true);
  assert.equal(await page.locator('#back-top').count(), 0, 'no second back button any more');
  await page.tap('#fab'); await page.waitForTimeout(350);
  assert.equal(await page.evaluate(() => document.activeElement.id), 'thought');
  assert.equal(await page.isVisible('#back'), true, 'still there while typing');
  const target = await box(page, '#back');
  assert.ok(target.width >= 44 && target.height >= 44, 'a full-size touch target');
  assert.ok(target.top >= 0 && target.bottom <= 120, 'top of the screen, clear of the keyboard');
  await page.keyboard.type('half a thought');
  await page.tap('#back'); await page.waitForTimeout(600);
  assert.equal(await page.getAttribute('#app', 'data-view'), 'home');
  assert.notEqual(await page.evaluate(() => document.activeElement.id), 'thought', 'the keyboard is let go');
  // and the same from a step field
  await page.tap('#lists .tile-row:nth-child(1) .tile-open'); await page.waitForTimeout(500);
  await page.focus('#open .row:nth-child(1) button.text'); await page.keyboard.press('s'); await page.waitForTimeout(350);
  assert.equal(await page.isVisible('#back'), true);
  await page.tap('#back'); await page.waitForTimeout(600);
  assert.equal(await page.getAttribute('#app', 'data-view'), 'home');
};

const topEdgeCalm = async page => {            // desktop width + Reduce Motion: the gesture is touch-only, and the Lists screen is always there
  assert.equal(await page.isVisible('#release-hint'), false);
  assert.equal(await page.isVisible('#lists'), true);
};

// Measures contrast from real pixels. Two photographs are taken, one as shown and one with the chosen elements'
// glyphs hidden. Where the two differ is exactly where text (or an icon) is drawn; the second photograph says
// what is really behind it there: the surface, whatever shows through it, blur and all.
async function renderedContrast(page, selector) {
  const ready = await page.evaluate(sel => {
    if (document.activeElement?.matches('input, textarea')) { getSelection().removeAllRanges(); document.activeElement.blur(); }    // a caret or selection is not the surface
    // only text nothing else is drawn over: a name sliding under the dock is covered, not unreadable
    const clear = n => { const r = n.getBoundingClientRect(); return [[r.left + 2, r.top + 2], [r.right - 2, r.top + 2], [r.left + 2, r.bottom - 2], [r.right - 2, r.bottom - 2], [(r.left + r.right) / 2, (r.top + r.bottom) / 2]]
      .every(([x, y]) => { const top = document.elementFromPoint(x, y); return top && (n.contains(top) || top.contains(n)); }); };
    let count = 0;
    for (const n of document.querySelectorAll(sel)) {
      const r = n.getBoundingClientRect();
      if (!n.getClientRects().length || r.width <= 2 || r.height <= 2 || r.top < 0 || r.bottom > innerHeight || r.left < 0 || r.right > innerWidth || !clear(n)) continue;
      n.dataset.probe = String(count++);
    }
    return count;
  }, selector);
  if (!ready) return [];
  await page.waitForTimeout(60);
  const shown = (await page.screenshot({ type: 'png', scale: 'css' })).toString('base64');
  const targets = await page.evaluate(() => {
    const probe = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
    const rgba = c => { probe.clearRect(0, 0, 1, 1); probe.fillStyle = c; probe.fillRect(0, 0, 1, 1); return [...probe.getImageData(0, 0, 1, 1).data]; };
    return [...document.querySelectorAll('[data-probe]')].map(n => {
      const r = n.getBoundingClientRect(), color = rgba(getComputedStyle(n).color);
      n.style.setProperty('transition', 'none', 'important'); n.style.setProperty('color', 'transparent', 'important'); n.style.setProperty('-webkit-text-fill-color', 'transparent', 'important'); n.style.setProperty('caret-color', 'transparent', 'important');
      return { name: (n.id || n.className.baseVal || n.className || n.tagName).toString().split(' ')[0] + ':' + (n.textContent || n.value || '').trim().slice(0, 18), color, x: r.left, y: r.top, w: r.width, h: r.height };
    });
  });
  await page.waitForTimeout(120);
  const hidden = (await page.screenshot({ type: 'png', scale: 'css' })).toString('base64');
  return page.evaluate(async ([shown, hidden, targets]) => {
    const load = async png => { const img = new Image(); img.src = 'data:image/png;base64,' + png; await img.decode();
      const canvas = document.createElement('canvas'); canvas.width = img.width; canvas.height = img.height;
      const ctx = canvas.getContext('2d', { willReadFrequently: true }); ctx.drawImage(img, 0, 0); return ctx; };
    const [a, b] = [await load(shown), await load(hidden)];
    const lin = v => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
    const lum = ([r, g, bl]) => 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(bl);
    const out = [];
    for (const t of targets) {
      const box = [Math.floor(t.x), Math.floor(t.y), Math.max(1, Math.floor(t.w)), Math.max(1, Math.floor(t.h))];
      const with_ = a.getImageData(...box).data, without = b.getImageData(...box).data;
      const alpha = t.color[3] / 255; let worst = 99, glyphs = 0;
      for (let i = 0; i < with_.length; i += 4) {
        if (Math.abs(with_[i] - without[i]) + Math.abs(with_[i + 1] - without[i + 1]) + Math.abs(with_[i + 2] - without[i + 2]) < 60) continue;      // not under a glyph
        glyphs++;
        const bg = [without[i], without[i + 1], without[i + 2]];
        const fg = t.color.slice(0, 3).map((v, k) => v * alpha + bg[k] * (1 - alpha));
        const [hi, lo] = [lum(fg), lum(bg)].sort((p, q) => q - p);
        worst = Math.min(worst, (hi + 0.05) / (lo + 0.05));
      }
      if (glyphs) out.push({ name: t.name, worst, glyphs });
    }
    for (const n of document.querySelectorAll('[data-probe]')) { for (const prop of ['color', '-webkit-text-fill-color', 'caret-color', 'transition']) n.style.removeProperty(prop); delete n.dataset.probe; }
    return out;
  }, [shown, hidden, targets]);
}
// the theme veil is a passing dissolve over the old colour; measure what stays once it is gone
const settled = page => page.waitForFunction(() => !document.querySelector('.look-veil') && !document.getAnimations().some(a => a.playState === 'running' && a.effect?.target?.closest?.('#lists')), null, { timeout: 4000 }).catch(() => {});
const setSurface = (page, surface, glass, theme) => page.evaluate(([surface, glass, theme]) => {
  const pick = id => { const n = document.getElementById(id); n.checked = true; n.dispatchEvent(new Event('change', { bubbles: true })); };
  pick('theme-' + theme); pick('surface-' + surface);
  const level = document.getElementById('glass-level');
  if (surface === 'glass') { level.value = String(glass); level.dispatchEvent(new Event('input', { bubbles: true })); level.dispatchEvent(new Event('change', { bubbles: true })); }
}, [surface, glass, theme]);

const surfaces = async page => {
  const wideScreen = page.viewportSize().width >= 900;
  const tap = sel => (wideScreen ? page.click(sel) : page.tap(sel));
  const home = async () => { if (await page.isVisible('#back')) { await page.tap('#back'); await page.waitForTimeout(350); } };
  // (runs on the 21-list fixture, so task text really scrolls underneath the dock)
  // the control itself
  await home();
  await tap('#open-settings'); await page.waitForTimeout(450);
  await fineTune(page);
  assert.equal(await page.isChecked('#surface-solid'), true, 'solid is where everyone starts');
  assert.equal(await page.isDisabled('#glass-level'), true);
  assert.equal(await page.getAttribute('html', 'data-surface'), 'solid');
  await page.check('#surface-glass', { force: true });
  assert.equal(await page.getAttribute('html', 'data-surface'), 'glass');
  assert.equal(await page.isDisabled('#glass-level'), false);
  assert.ok(await inView(page, '#settings-close'));
  await page.focus('#glass-level'); await page.keyboard.press('End');
  assert.equal(await page.textContent('#glass-value'), '100%');
  assert.equal(await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--glass').trim()), '1');
  await page.keyboard.press('Home');
  assert.equal(await page.textContent('#glass-value'), '10%');
  await page.reload(); await page.waitForSelector('#lists .tile-row'); await page.waitForTimeout(300);
  assert.equal(await page.getAttribute('html', 'data-surface'), 'glass', 'the choice is remembered');
  assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('quiet-list-ui')).glass), 10);
  assert.equal(await page.evaluate(() => getComputedStyle(document.getElementById('settings-dialog')).backdropFilter.includes('blur')), true, 'sheets (and the phone dock) blur what is behind them');
  assert.ok(await page.evaluate(() => { const probe = document.createElement('canvas').getContext('2d'); probe.fillStyle = getComputedStyle(document.querySelector('.tile')).backgroundColor; probe.fillRect(0, 0, 1, 1); return probe.getImageData(0, 0, 1, 1).data[3]; }) < 250, 'cards let the room show through');

  const worst = {};
  const note = (key, list) => { for (const t of list) { const k = key + ' ' + t.name; if (t.worst < (worst[key]?.worst ?? 99)) worst[key] = { worst: t.worst, where: k }; } };
  for (const theme of THEMES) {
    for (const [surface, glass] of [['solid', 0], ['glass', 10], ['glass', 55], ['glass', 100]]) {
      await setSurface(page, surface, glass, theme);
      const tag = `${theme}/${surface}${glass || ''}`;
      // Lists screen: names, counts, the dock
      await home();
      await settled(page);       // tiles fade in when the Lists screen appears; measure what stays, not the fade
      note('text ' + tag, await renderedContrast(page, '#lists .tile-name, #lists .tile-count, #home .brand, #sync-line'));
      note('icon ' + tag, await renderedContrast(page, '#home-dock .dock-btn:not(.primary)'));
      // a list: task text, count, steps chip, dock over scrolled rows
      await tap('#lists .tile-row:nth-child(1) .tile-open'); await page.waitForTimeout(450);
      await page.evaluate(() => { document.getElementById('scroller').scrollTop = 260; }); await page.waitForTimeout(150);
      note('text ' + tag, await renderedContrast(page, '#open .row .t, #count, #title'));
      note('icon ' + tag, await renderedContrast(page, '#list-dock .dock-btn:not(.primary), #open .row .grip'));
      // a banner over the darkest header a list can have (navy): both its lines, against what really shows through it
      await page.evaluate(() => {
        const root = document.documentElement.style, banner = document.getElementById('banner');
        window.__header = ['--cl', '--cc', '--h', '--h2'].map(name => [name, root.getPropertyValue(name)]);
        for (const [name, value] of [['--cl', 0.36], ['--cc', 0.12], ['--h', 265], ['--h2', 279]]) root.setProperty(name, value);
        document.getElementById('banner-title').textContent = '7-day streak'; document.getElementById('banner-text').textContent = 'A whole week. Look at you go.';
        banner.style.pointerEvents = 'auto'; banner.hidden = false;      // (it ignores touches; the probe needs to find it)
      });
      await page.waitForTimeout(520);
      const onBanner = await renderedContrast(page, '#banner-title, #banner-text');
      assert.equal(onBanner.length, 2, `${tag}: both lines of the banner were measured`);
      note('text ' + tag, onBanner);
      await page.evaluate(() => {
        const banner = document.getElementById('banner'); banner.hidden = true; banner.style.pointerEvents = '';
        for (const [name, value] of window.__header) document.documentElement.style.setProperty(name, value);
      });
      // a sheet over the list: labels, notes, fields
      await tap('#list-more'); await page.waitForTimeout(450);
      note('text ' + tag, await renderedContrast(page, '#list-dialog h2, #list-dialog label.sr + input, #list-name, #share-note, #paste-open, #pin-label, #list-cancel, #colour-name'));
      await page.evaluate(() => document.getElementById('list-dialog').close()); await page.waitForTimeout(250);
    }
  }
  const failures = Object.entries(worst).filter(([key, v]) => v.worst < (key.startsWith('icon') ? 3 : 4.5)).map(([, v]) => `${v.where} ${v.worst.toFixed(2)}`);
  const lowest = kind => Object.entries(worst).filter(([k]) => k.startsWith(kind)).sort((a, b) => a[1].worst - b[1].worst)[0];
  console.log(`   rendered contrast (${page.viewportSize().width}px), lowest text: ${lowest('text')[1].where} ${lowest('text')[1].worst.toFixed(2)}; lowest icon: ${lowest('icon')[1].where} ${lowest('icon')[1].worst.toFixed(2)}`);
  assert.deepEqual(failures, [], 'text is at least 4.5:1 and icons 3:1 against the pixels really behind them, at every transparency level');
};

const goHome = async page => { if (await page.isVisible('#back')) { await page.click('#back'); await page.waitForTimeout(400); } };
const shortcuts = async page => {
  const manifest = await page.evaluate(async () => (await fetch(document.querySelector('link[rel=manifest]').href)).json());
  assert.deepEqual(manifest.shortcuts.map(s => [s.name, s.url]), [['Add a task', './?shortcut=add'], ['Open pinned list', './?shortcut=pinned']]);
  for (const s of manifest.shortcuts) for (const icon of s.icons) assert.equal(await page.evaluate(async src => (await fetch(src)).status, icon.src), 200);
  // "Add a task": lands in Brain dump with the add sheet up, wherever the app was left (a first-run device has no Brain dump, so the name promises none)
  await page.tap('#back'); await page.waitForTimeout(350);
  await page.tap('#lists .tile-row:nth-child(3) .tile-open'); await page.waitForTimeout(450);
  await page.goto(base + '/?shortcut=add'); await page.waitForSelector('#open .row'); await page.waitForTimeout(600);
  assert.equal(await title(page), 'Brain dump');
  assert.equal(await isOpen(page, 'quick-dialog'), true);
  assert.equal(await page.evaluate(() => document.activeElement.id), 'quick-text');
  assert.equal(await page.evaluate(() => location.search), '', 'the marker is dropped, so a reload does not repeat it');
  await page.keyboard.type('From the home screen'); await page.keyboard.press('Enter'); await page.waitForTimeout(400);
  await page.evaluate(() => document.getElementById('quick-dialog').close()); await page.waitForTimeout(300);
  assert.equal((await openTexts(page))[0], 'From the home screen');
  // "Open pinned list": nothing pinned yet says how to pin
  await page.goto(base + '/?shortcut=pinned'); await page.waitForSelector('#lists .tile-row'); await page.waitForTimeout(600);
  assert.equal(await page.getAttribute('#app', 'data-view'), 'home');
  assert.match(await page.textContent('#toast-text'), /No pinned list yet/);
  // pin Weekend from its options
  await page.tap('#lists .tile-row:nth-child(2) .tile-open'); await page.waitForTimeout(450);
  await page.tap('#list-more'); await page.waitForTimeout(450);
  assert.equal(await page.getAttribute('#pin-toggle', 'aria-checked'), 'false');
  await page.tap('#pin-toggle');
  assert.equal(await page.getAttribute('#pin-toggle', 'aria-checked'), 'true');
  await page.evaluate(() => document.getElementById('list-dialog').close());
  await page.tap('#back'); await page.waitForTimeout(350);
  await page.goto(base + '/?shortcut=pinned'); await page.waitForSelector('#open .row'); await page.waitForTimeout(600);
  assert.equal(await title(page), 'Weekend');
  assert.equal(await page.getAttribute('#app', 'data-view'), 'list');
  // pinning another list moves the pin (only one)
  await page.tap('#back'); await page.waitForTimeout(350);
  await page.tap('#lists .tile-row:nth-child(3) .tile-open'); await page.waitForTimeout(450);
  await page.tap('#list-more'); await page.waitForTimeout(450);
  assert.equal(await page.getAttribute('#pin-toggle', 'aria-checked'), 'false');
  await page.tap('#pin-toggle');
  await page.evaluate(() => document.getElementById('list-dialog').close());
  await page.goto(base + '/?shortcut=pinned'); await page.waitForSelector('#open .row'); await page.waitForTimeout(600);
  assert.equal(await title(page), 'Someday');
  // an unknown shortcut is ignored
  await page.goto(base + '/?shortcut=nonsense'); await page.waitForSelector('#open .row'); await page.waitForTimeout(400);
  assert.equal(await page.evaluate(() => location.search), '');
};

// The app as it will meet a long-used account: old-shape data, many lists, nothing lost or rewritten by looking.
const existingDataFlow = async page => {
  const old = existingData();
  const before = await page.evaluate(() => localStorage.getItem('quiet-list-v1'));
  assert.equal(before, JSON.stringify(old), 'opening the app does not rewrite what is stored');
  await layoutChecks(page);
  if (await page.getAttribute('#app', 'data-view') === 'list' && await page.isVisible('#back')) { await page.click('#back'); await page.waitForTimeout(400); }
  assert.deepEqual(await tileNames(page), old.lists.map(l => l.name));
  const counts = await page.$$eval('#lists .tile-count', n => n.map(c => c.textContent.trim()));
  const expectCount = l => { const open = l.tasks.filter(t => !t.done).length, done = l.tasks.length - open; return !l.tasks.length ? 'Empty' : open ? `${open} open` : 'All done'; };
  for (const [i, l] of old.lists.entries()) assert.ok(counts[i].startsWith(expectCount(l).split(' ')[0]), `list ${i + 1}: "${counts[i]}" should start like "${expectCount(l)}"`);
  assert.equal(await page.textContent('#tally-chip'), '45 cleared', 'nine lists cleared before this version count as 45 tasks cleared');
  await page.click('#open-rewards'); await page.waitForTimeout(400);
  assert.deepEqual(await page.evaluate(() => ['rw-total', 'rw-next', 'rw-left', 'rw-sweeps'].map(id => document.getElementById(id).textContent)), ['45', 'Next: Petal storm', '5 to go', '9 clean sweeps']);
  assert.deepEqual(await page.$$eval('#rw-path .rung', rows => rows.map(r => `${r.dataset.id}:${r.dataset.state}`).slice(0, 6)), ['confetti:use', 'fireworks:open', 'glass:open', 'neon:open', 'petals:next', 'wood:locked'], 'what 45 reaches is unlocked; the rest of the path is ahead');
  assert.equal(await page.locator('#rw-path .rung[data-state="locked"]').count(), 11);
  await page.evaluate(() => document.getElementById('rewards-dialog').close());
  assert.equal(await page.evaluate(() => localStorage.getItem('quiet-list-v1')), before, 'and looking changes nothing that is stored');
  await page.click('#open-settings'); await page.waitForTimeout(400);
  assert.equal(await page.textContent('#open-trash'), 'Recently deleted (3)');
  await page.evaluate(() => document.getElementById('settings-dialog').close()); await page.waitForTimeout(250);
  // open the biggest list: every task, in order, with its completion state
  await page.click('#lists .tile-row:nth-child(1) .tile-open'); await page.waitForTimeout(500);
  const big = old.lists[0];
  assert.deepEqual(await openTexts(page), big.tasks.filter(t => !t.done).map(t => t.text));
  assert.equal(await page.locator('#list [data-done]').count(), big.tasks.filter(t => t.done).length);
  assert.equal(await page.locator('#open .steps-chip').count(), 0, 'old tasks do not grow a steps marker');
  assert.equal(await page.evaluate(() => localStorage.getItem('quiet-list-v1')), before, 'still not rewritten after browsing');
  // one ordinary change touches one task only
  await page.click('#open .row:nth-child(1) .check'); await page.waitForTimeout(900);
  const after = await stored(page);
  const expected = JSON.parse(before);
  const t = expected.lists[0].tasks[0]; t.done = true; t.rev += 1;
  const today = await page.evaluate(() => { const x = new Date(); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`; });
  expected.stats = { ...expected.stats, days: { [today]: 1 } };            // the one tick also counts toward today's streak
  expected.streak = { days: { [today]: 1 } };                              // and starts the long record beside it
  const sorted = doc => ({ ...doc, lists: doc.lists.map(l => ({ ...l, tasks: [...l.tasks].sort((a, b) => a.id.localeCompare(b.id)) })) });
  assert.deepEqual(sorted(after), sorted(expected), 'everything else is exactly as it was');
  await layoutChecks(page);
};

/* ---------- round 5: top bar, card styles, colours and icons, due dates, streak, edge paging, pull home ---------- */
const pick = (page, id) => page.evaluate(id => { const n = document.getElementById(id); n.checked = true; n.dispatchEvent(new Event('change', { bubbles: true })); }, id);
const topBar = async page => {
  // nothing is drawn over the rows: the header ends where the list starts, and the last row is reachable
  const wideScreen = page.viewportSize().width >= 900;
  for (let i = 0; i < 6; i++) { await (wideScreen ? page.click('#thought') : page.tap('#fab')); await page.keyboard.type('Sample filler ' + i); await page.keyboard.press('Enter'); await page.waitForTimeout(200); }
  await page.evaluate(() => document.activeElement.blur());
  await page.evaluate(() => { const s = document.getElementById('scroller'); s.scrollTop = s.scrollHeight; }); await page.waitForTimeout(400);
  const geo = await page.evaluate(() => {
    const bar = document.getElementById('list-bar').getBoundingClientRect(), scroller = document.getElementById('scroller').getBoundingClientRect();
    const rows = [...document.querySelectorAll('#open .row, #done-wrap')].filter(n => n.getClientRects().length);
    const last = rows[rows.length - 1].getBoundingClientRect();
    const covered = rows.filter(n => { const r = n.getBoundingClientRect(); if (r.bottom < scroller.top || r.top > innerHeight) return false;
      const y = Math.min(Math.max(r.top + r.height / 2, scroller.top + 2), innerHeight - 2), top = document.elementFromPoint(r.left + r.width / 2, y);
      return top && !n.contains(top); }).length;
    return { barBottom: bar.bottom, scrollerTop: scroller.top, lastBottom: last.bottom, height: innerHeight, covered, docks: document.querySelectorAll('.dock').length,
      inBar: ['back', 'pick', 'focus-open', 'list-more', 'fab'].every(id => document.getElementById('list-bar').contains(document.getElementById(id))) };
  });
  assert.ok(geo.barBottom <= geo.scrollerTop + 1, 'the header sits above the rows, not over them');
  assert.ok(geo.lastBottom <= geo.height, 'the last row scrolls fully into view');
  assert.equal(geo.covered, 0, 'no visible row has anything drawn over its middle');
  assert.equal(geo.inBar, true, 'every list action is in the top bar');
  if (!wideScreen) {
    // the title has its own line under the actions, so a long name never fights the buttons
    const t = await page.evaluate(() => { const a = document.getElementById('fab').getBoundingClientRect(), t = document.getElementById('title').getBoundingClientRect(); return { fabBottom: a.bottom, titleTop: t.top }; });
    assert.ok(t.titleTop >= t.fabBottom - 2);
    await page.tap('#back'); await page.waitForTimeout(500);
    const home = await page.evaluate(() => ['home-search', 'open-rewards', 'open-settings', 'home-add'].every(id => document.querySelector('#home .bar').contains(document.getElementById(id))));
    assert.equal(home, true, 'Home actions are in its top bar');
  }
  await layoutChecks(page);
};

const cardStyles = async page => {
  const worst = {};
  const note = (key, list) => { for (const t of list) if (t.worst < (worst[key]?.worst ?? 99)) worst[key] = { worst: t.worst, where: key + ' ' + t.name }; };
  await page.tap('#open .row:nth-child(1) .check input'); await page.waitForTimeout(700);      // a done row too
  await page.tap('#done-toggle'); await page.waitForTimeout(300);
  for (const style of ['candy', 'ocean', 'sunset', 'mint', 'neon', 'paper', 'list']) {
    for (const theme of THEMES) {
      for (const [surface, glass] of [['solid', 0], ['glass', 100]]) {
        await page.evaluate(([style, theme, surface, glass]) => {
          const ui = JSON.parse(localStorage.getItem('quiet-list-ui') || '{}');
          localStorage.setItem('quiet-list-ui', JSON.stringify({ ...ui, cards: style, theme, surface, glass }));
        }, [style, theme, surface, glass]);
        await page.evaluate(() => { document.getElementById('cards-choice'); });
        await setSurface(page, surface, glass || 55, theme);
        await pick(page, 'cards-' + style);
        await page.waitForTimeout(80);
        assert.equal(await page.getAttribute('html', 'data-cards'), style);
        const key = `${style}/${theme}/${surface}`;
        note(key, await renderedContrast(page, '#open .row .t, #done .row .t, #open .steps-chip, #open .due-chip'));
      }
    }
  }
  const failing = Object.values(worst).filter(w => w.worst < 4.5);
  assert.deepEqual(failing, [], 'every card style keeps 4.5:1 text on every theme and surface');
  const low = Object.values(worst).sort((a, b) => a.worst - b.worst)[0];
  results.push(['  ', `card styles, lowest text: ${low.where} ${low.worst.toFixed(2)}`]);
  // a style paints cards whatever the list colour, and is remembered
  await pick(page, 'cards-candy');
  const bg = () => page.evaluate(() => getComputedStyle(document.querySelector('#open .card')).backgroundImage);
  const first = await bg();
  assert.match(first, /gradient/);
  await page.evaluate(() => document.getElementById('settings-dialog')?.close?.());
  await page.reload(); await page.waitForSelector('#open .row'); await page.waitForTimeout(300);
  assert.equal(await page.getAttribute('html', 'data-cards'), 'candy');
  await page.tap('#back'); await page.waitForTimeout(400);
  await page.tap('#lists .tile-row:nth-child(2) .tile-open'); await page.waitForTimeout(500);
  assert.equal(await bg(), first, 'another list, another colour: the same card style');
  await layoutChecks(page);
};


// ---- round 6: thirty colours, each solid and readable in every theme ----
const everyColour = async page => {
  const keys = await page.evaluate(() => [...document.querySelectorAll('#swatches input')].map(n => n.value));
  assert.equal(keys.length, 30);
  await page.evaluate(keys => {
    const doc = JSON.parse(localStorage.getItem('quiet-list-v1'));
    const base = doc.lists[0];
    doc.lists = keys.map((color, i) => ({ ...JSON.parse(JSON.stringify(base)), id: 'c' + i, name: 'Sample ' + color, color,
      tasks: base.tasks.slice(0, 1 + (i % 4)).map((t, j) => ({ ...t, id: `c${i}-${j}`, done: j < i % 3 })) }));
    localStorage.setItem('quiet-list-v1', JSON.stringify(doc));
  }, keys);
  await page.reload(); await page.waitForSelector('#lists .tile-row', { state: 'attached' }); await page.waitForTimeout(400); if (await page.isVisible('#back')) await page.tap('#back'); await page.waitForTimeout(600);
  // the colours really differ: no two tiles paint the same, and lemon is a light, saturated yellow
  const paints = await page.$$eval('#lists .tile', n => n.map(t => getComputedStyle(t).backgroundImage));
  assert.equal(new Set(paints).size, 30, 'thirty different tiles');
  const worst = {};
  for (const theme of THEMES) {
    await setSurface(page, 'solid', 0, theme);
    for (const start of [0, 8, 16, 24]) {
      await page.evaluate(i => { const t = document.querySelectorAll('#lists .tile-row')[i]; t.scrollIntoView({ block: 'start' }); scrollBy(0, -90); }, start);
      await page.waitForTimeout(250);
      for (const t of await renderedContrast(page, '#lists .tile-name, #lists .tile-count')) if (t.worst < (worst[theme]?.worst ?? 99)) worst[theme] = t;
    }
    assert.ok(worst[theme].worst >= 4.5, `${theme}: ${worst[theme].name} ${worst[theme].worst.toFixed(2)}`);
  }
  console.log('   list colours, lowest text on a tile: ' + Object.entries(worst).map(([k, t]) => `${k} ${t.name} ${t.worst.toFixed(2)}`).join('; '));
  // inside each list, the coloured header keeps its words readable
  for (const theme of ['jewel', 'light']) {
    await setSurface(page, 'solid', 0, theme);
    let low = { worst: 99 };
    for (let i = 0; i < keys.length; i++) {
      await page.tap(`#lists .tile-row:nth-child(${i + 1}) .tile-open`); await page.waitForTimeout(450);
      for (const t of await renderedContrast(page, '#title, #count')) if (t.worst < low.worst) low = { ...t, key: keys[i] };
      await page.tap('#back'); await page.waitForTimeout(350);
    }
    assert.ok(low.worst >= 4.5, `${theme} header on ${low.key}: ${low.name} ${low.worst.toFixed(2)}`);
    console.log(`   ${theme}: lowest list header text ${low.key} ${low.worst.toFixed(2)}`);
  }
  // the button in the list sheet carries each colour and stays readable on it
  await setSurface(page, 'solid', 0, 'jewel');
  await page.tap('#home-add'); await page.waitForTimeout(450);
  let low = { worst: 99 };
  for (const key of keys) {
    await page.check('#color-' + key, { force: true }); await page.waitForTimeout(80);
    const [t] = await renderedContrast(page, '#list-save');
    if (t && t.worst < low.worst) low = { ...t, key };
  }
  assert.ok(low.worst >= 4.5, `Create on ${low.key}: ${low.worst.toFixed(2)}`);
  console.log(`   lowest Create button contrast: ${low.key} ${low.worst.toFixed(2)}`);
};


// ---- round 6: dates typed into tasks, repeats, stars, the icon badge, harmonise, the coloured list header ----
const roundSix = async page => {
  const wideScreen = page.viewportSize().width >= 900;
  const tapIt = sel => (wideScreen ? page.click(sel) : page.tap(sel));
  await page.addInitScript(() => {
    window.__badges = [];
    navigator.setAppBadge = n => { window.__badges.push(n); return Promise.resolve(); };
    navigator.clearAppBadge = () => { window.__badges.push(0); return Promise.resolve(); };
  });
  await page.reload(); await page.waitForSelector('#open .row'); await page.waitForTimeout(300);
  const saved = () => page.evaluate(() => JSON.parse(localStorage.getItem('quiet-list-v1')));
  const listNow = async () => (await saved()).lists.find(l => l.name === 'Brain dump');
  const rowText = n => page.textContent(`#open .row:nth-child(${n}) .t`);
  // 1. a date typed into the task becomes its due date
  await tapIt('#thought'); await page.keyboard.type('Sample dentist fri 3pm');
  assert.equal(await page.isVisible('#thought-when'), true, 'the date read is shown before adding');
  assert.match(await page.textContent('#thought-when .when-text'), /3:00/);
  await page.keyboard.press('Enter'); await page.waitForTimeout(400);
  assert.equal(await rowText(1), 'Sample dentist', 'the date words leave the task');
  let task = (await listNow()).tasks.find(t => t.text === 'Sample dentist');
  assert.equal(task.due.time, '15:00');
  assert.equal(new Date(task.due.date + 'T12:00').getDay(), 5, 'a Friday');
  assert.equal(await page.isVisible('#thought-when'), false);
  // ...and tapping the chip keeps the words as typed
  await page.keyboard.type('Lunch at 3');
  assert.equal(await page.isVisible('#thought-when'), true);
  await tapIt('#thought-when'); await page.waitForTimeout(150);
  assert.equal(await page.isVisible('#thought-when'), false);
  assert.equal(await page.evaluate(() => document.activeElement.id), 'thought', 'the keyboard stays');
  await page.keyboard.press('Enter'); await page.waitForTimeout(400);
  assert.equal(await rowText(1), 'Lunch at 3');
  assert.equal('due' in (await listNow()).tasks.find(t => t.text === 'Lunch at 3'), false);
  await page.evaluate(() => document.activeElement.blur());
  // 2. a weekly task comes back a week on when finished; Undo puts it back
  await tapIt('#open .row:nth-child(2) .due-chip'); await page.waitForTimeout(400);
  await tapIt('#due-repeat [data-repeat="week"]');
  assert.equal(await page.getAttribute('#due-repeat [data-repeat="week"]', 'aria-checked'), 'true');
  await tapIt('#due-save'); await page.waitForTimeout(500);
  assert.equal(await page.getAttribute('#open .row:nth-child(2) .due-chip', 'data-repeat'), 'week');
  const first = (await listNow()).tasks.find(t => t.text === 'Sample dentist').due;
  const doneBefore = Object.values((await saved()).stats?.days ?? {}).reduce((a, b) => a + b, 0);
  await tapIt('#open .row:nth-child(2) .check input'); await page.waitForTimeout(700);
  task = (await listNow()).tasks.find(t => t.text === 'Sample dentist');
  assert.equal(task.done, false, 'it stays open');
  const days = (a, b) => Math.round((new Date(b + 'T12:00') - new Date(a + 'T12:00')) / 864e5);
  assert.equal(days(first.date, task.due.date) % 7, 0); assert.ok(days(first.date, task.due.date) >= 7);
  assert.equal(task.due.time, '15:00'); assert.equal(task.due.repeat, 'week');
  assert.equal(Object.values((await saved()).stats.days).reduce((a, b) => a + b, 0), doneBefore + 1, 'it counts for the streak');
  assert.match(await page.textContent('#toast-text'), /^Done\. Back /);
  await tapIt('#toast-undo'); await page.waitForTimeout(400);
  assert.equal((await listNow()).tasks.find(t => t.text === 'Sample dentist').due.date, first.date, 'Undo brings the date back');
  // 3. a star pins a task to the top and Focus offers it first
  const fourth = await rowText(4);
  await tapIt('#open .row:nth-child(4) button.text'); await page.waitForTimeout(250);
  await tapIt('#open .row:nth-child(4) .tool-star'); await page.waitForTimeout(600);
  assert.equal(await rowText(1), fourth, 'pinned to the top');
  assert.equal(await page.getAttribute('#open .row:nth-child(1)', 'data-star'), '');
  assert.equal(await page.locator('#open .row:nth-child(1) .star-mark').count(), 1);
  const starred = (await listNow()).tasks.find(t => t.text === fourth);
  assert.equal(starred.star, true);
  await tapIt('#focus-open'); await page.waitForTimeout(500);
  assert.equal(await page.isChecked(`#focus-pick-list input[data-task="${starred.id}"]`), true, 'starred tasks are chosen first');
  await page.evaluate(() => document.getElementById('focus-pick-dialog').close()); await page.waitForTimeout(300);
  // 4. the home-screen badge follows what is due today or overdue
  await tapIt('#open .row:nth-child(3) button.text'); await page.waitForTimeout(250);
  await tapIt('#open .row:nth-child(3) .tool-due'); await page.waitForTimeout(400);
  await tapIt('#due-quick [data-day="today"]'); await page.waitForTimeout(500);
  const dueNow = await page.evaluate(() => { const today = new Date().toLocaleDateString('en-CA'); let n = 0;
    for (const l of JSON.parse(localStorage.getItem('quiet-list-v1')).lists) for (const t of l.tasks) if (!t.done && t.due && t.due.date <= today) n++; return n; });
  assert.ok(dueNow >= 1);
  assert.equal(await page.evaluate(() => window.__badges.at(-1)), dueNow, 'the badge shows the count');
  // 5. the list's header wears its colour and its bar fills as things get done
  const bar = await page.evaluate(() => { const b = document.getElementById('list-bar'); return { bg: getComputedStyle(b).backgroundImage, p: b.style.getPropertyValue('--p') }; });
  assert.match(bar.bg, /gradient/);
  const l = await listNow();
  assert.equal(bar.p, String(Math.round(100 * l.tasks.filter(t => t.done).length / l.tasks.length)));
  // 6. the Today tile, then harmonise all lists and undo it
  if (!wideScreen) { await page.tap('#back'); await page.waitForTimeout(600); }
  assert.equal(await page.isVisible('#due-open'), true);
  assert.match(await page.textContent('#due-open .today-count'), /due today|overdue/);        // late in the day a task with a time is already overdue
  const before = (await saved()).lists.map(x => x.color);
  await tapIt('#open-settings'); await page.waitForTimeout(400);
  await page.evaluate(() => document.getElementById('harmony').scrollIntoView({ block: 'center' }));
  await tapIt('#harmony [data-harmony="pastel"]'); await page.waitForTimeout(400);
  const pastel = ['pink', 'peach', 'butter', 'mint', 'aqua', 'sky', 'lavender', 'sage', 'silver', 'mauve'];
  assert.deepEqual((await saved()).lists.map(x => x.color), before.map((_, i) => pastel[i % pastel.length]));
  await page.evaluate(() => document.getElementById('settings-dialog').close()); await page.waitForTimeout(300);
  await tapIt('#toast-undo'); await page.waitForTimeout(400);
  assert.deepEqual((await saved()).lists.map(x => x.color), before, 'Undo restores every colour');
  await layoutChecks(page);
};

// Round 7: rename by holding the name, tap under the last task to add, sweep done tasks (two-tier swipe,
// pull up), swept tasks counted toward rewards, and finale previews.
const roundSeven = async page => {
  const saved = () => page.evaluate(() => JSON.parse(localStorage.getItem('quiet-list-v1')));
  const byName = async name => (await saved()).lists.find(l => l.name === name);
  const tally = async () => (await saved()).tally?.swept ?? 0;
  await page.waitForSelector('#open .row');
  // 1. hold the title of the open list: it turns into a field, already selected
  const head = await center(page, '#title');
  await finger(page, [head], { hold: 700 });
  assert.equal(await page.locator('#title .rename-field').count(), 1, 'holding the title renames in place');
  assert.equal(await page.evaluate(() => document.activeElement.classList.contains('rename-field')), true);
  assert.equal(await page.evaluate(() => { const f = document.activeElement; return f.selectionEnd - f.selectionStart; }), 'Brain dump'.length, 'the old name is selected');
  await page.keyboard.type('Sample inbox'); await page.keyboard.press('Enter'); await page.waitForTimeout(500);
  assert.equal(await page.textContent('#title'), 'Sample inbox');
  assert.ok(await byName('Sample inbox'), 'saved');
  assert.match(await page.textContent('#toast-text'), /Renamed to/);
  // Escape leaves the name as it was
  await finger(page, [head], { hold: 700 });
  await page.keyboard.type('Never mind'); await page.keyboard.press('Escape'); await page.waitForTimeout(300);
  assert.equal(await page.textContent('#title'), 'Sample inbox');
  // 2. tap the empty space under the last task: a new task at the end
  await page.evaluate(() => { const s = document.getElementById('scroller'); s.scrollTop = s.scrollHeight; }); await page.waitForTimeout(200);
  const tail = await page.locator('#tail').boundingBox();
  await page.touchscreen.tap(tail.x + tail.width / 2, tail.y + 40); await page.waitForTimeout(400);
  assert.equal(await page.locator('#open > .row.draft').count(), 1, 'a new card opens');
  assert.equal(await page.evaluate(() => document.querySelector('#open > .row:last-child').classList.contains('draft')), true, 'as the last task');
  await page.keyboard.type('Sample last thing'); await page.keyboard.press('Enter'); await page.waitForTimeout(400);
  assert.equal((await openTexts(page)).at(-1), 'Sample last thing');
  // tapping there while typing only closes the keyboard
  await page.touchscreen.tap(tail.x + tail.width / 2, tail.y + 40); await page.waitForTimeout(300);
  assert.equal(await page.locator('#open > .row.draft').count(), 0);
  // 3. pull up past the bottom: clears the done tasks, and counts
  await page.evaluate(() => { document.getElementById('scroller').scrollTop = 0; }); await page.waitForTimeout(200);
  const first = await center(page, '#open .row:nth-child(1) .text');
  await finger(page, [first, { x: first.x + 180, y: first.y }]); await page.waitForTimeout(500);
  let list = await byName('Sample inbox');
  const doneBefore = list.tasks.filter(t => t.done).length;
  assert.ok(doneBefore >= 2);
  let before = await tally();
  await page.evaluate(() => { const s = document.getElementById('scroller'); s.scrollTop = s.scrollHeight; }); await page.waitForTimeout(200);
  const box = await page.locator('#scroller').boundingBox();
  const from = { x: box.x + box.width / 2, y: box.y + box.height * 0.6 };      // clear of the toast at the bottom
  await page.evaluate(() => window.__finales.splice(0));
  const pull = await hand(page);
  await pull.down(from); await pull.to({ x: from.x, y: from.y - 260 }, 16); await page.waitForTimeout(200); await pull.up();
  list = await byName('Sample inbox');
  assert.equal(list.tasks.filter(t => t.done).length, 0, 'done tasks cleared');
  assert.equal(await tally(), before + doneBefore, 'and every one of them counts toward rewards');
  assert.match(await page.textContent('#toast-text'), new RegExp(`^Swept ${doneBefore} done tasks$`));
  assert.deepEqual(await page.evaluate(() => window.__finales.splice(0)), [], 'tasks are still open: no finale');
  assert.deepEqual([await page.isVisible('#tally'), await page.isVisible('#banner'), await page.isVisible('#moment')], [true, false, false], 'a small pill says what it added up to');
  // Undo takes the count back too
  await page.tap('#toast-undo'); await page.waitForTimeout(400);
  assert.equal(await tally(), before);
  assert.equal(await page.isVisible('#tally'), false);
  assert.equal((await byName('Sample inbox')).tasks.filter(t => t.done).length, doneBefore);
  // 4. Lists screen: hold a list's name to rename it; holding elsewhere on the card still picks it up
  await page.tap('#back'); await page.waitForTimeout(600);
  const name = await center(page, '#lists .tile-row:nth-child(2) .tile-name');
  await finger(page, [name], { hold: 700 });
  assert.equal(await page.locator('#lists .tile-row:nth-child(2) .rename-field').count(), 1);
  await page.keyboard.type('Sample weekend'); await page.keyboard.press('Enter'); await page.waitForTimeout(500);
  assert.equal(await page.textContent('#lists .tile-row:nth-child(2) .tile-name'), 'Sample weekend');
  const count = await center(page, '#lists .tile-row:nth-child(3) .tile-count');
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: count.x, y: count.y }] });
  await page.waitForTimeout(650);
  assert.equal(await page.locator('#lists .tile-row.dragging').count(), 1, 'holding the card (not its name) lifts it to reorder');
  assert.equal(await page.locator('#lists .rename-field').count(), 0);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await cdp.detach(); await page.waitForTimeout(500);
  // 5. swipe a list left: first stop clears its done tasks, the full swipe still asks to delete it
  const tile = await center(page, '#lists .tile-row:nth-child(1) .tile-open');
  before = await tally();
  await finger(page, [tile, { x: tile.x - 150, y: tile.y }]); await page.waitForTimeout(400);
  assert.equal(await page.isVisible('#confirm-dialog'), false, 'the first stop does not delete');
  assert.equal((await byName('Sample inbox')).tasks.filter(t => t.done).length, 0);
  assert.equal(await tally(), before + doneBefore);
  assert.equal(await page.locator('#lists .tile-row:nth-child(1)[data-can-sweep]').count(), 0, 'nothing left to sweep');
  await finger(page, [tile, { x: tile.x - 150, y: tile.y }]); await page.waitForTimeout(300);
  assert.equal(await page.isVisible('#confirm-dialog'), true, 'with nothing done, the swipe is the delete one');
  await page.tap('#confirm-no'); await page.waitForTimeout(300);
  // a list with done tasks: the long swipe goes past the sweep to delete
  const other = await byName('Sample weekend');
  await page.evaluate(id => { document.querySelector(`#lists .tile-row[data-id="${id}"]`).setAttribute('data-can-sweep', ''); }, other.id);
  const t2 = await center(page, '#lists .tile-row:nth-child(2) .tile-open');
  await finger(page, [t2, { x: t2.x - 300, y: t2.y }], { steps: 14 }); await page.waitForTimeout(300);
  assert.equal(await page.isVisible('#confirm-dialog'), true, 'the far stop still deletes, after asking');
  await page.tap('#confirm-no'); await page.waitForTimeout(300);
  // 6. Rewards: every rung can be previewed, finales play inside the sheet, and previewing chooses nothing
  await page.tap('#open-rewards'); await page.waitForTimeout(500);
  assert.equal(await page.textContent('#rw-total'), String(await tally()));
  assert.equal(await page.locator('#rw-path .rung').count(), 16);
  assert.equal(await page.locator('#rw-path .preview-btn').count(), 16, 'every reward can be previewed');
  assert.equal(await page.locator('#rw-path .rung[data-id="balloons"]').count(), 0, 'Balloons is gone');
  const ui = await page.evaluate(() => localStorage.getItem('quiet-list-ui'));
  for (const kind of ['fireworks', 'petals', 'poppers', 'stars', 'supernova']) {
    await page.evaluate(k => document.querySelector(`#rw-path .rung[data-id="${k}"] .preview-btn`).click(), kind); await page.waitForTimeout(200);
    assert.equal(await page.evaluate(() => window.__finales.at(-1)), kind);
    assert.deepEqual([await page.isVisible('#rewards-canvas'), await page.isVisible('#finale')], [true, false], 'inside the sheet, never on the main screen');
  }
  assert.equal(await page.evaluate(() => localStorage.getItem('quiet-list-ui')), ui, 'previewing chooses nothing');
  await page.waitForTimeout(3400);
  assert.equal(await page.isVisible('#rewards-canvas'), false, 'the preview cleans up after itself');
  await layoutChecks(page);
};

const coloursAndIcons = async page => {
  await page.tap('#back'); await page.waitForTimeout(400);
  await page.tap('#home-add'); await page.waitForTimeout(450);
  assert.equal(await page.locator('#swatches input').count(), 30);
  const names = await page.$$eval('#swatches input', n => n.map(x => x.getAttribute('aria-label')));
  for (const gem of ['Lemon', 'Tangerine', 'Garnet', 'Navy', 'Onyx', 'Pearl', 'Plum']) assert.ok(names.includes(gem), gem);
  assert.equal(new Set(names).size, 30, 'every colour has its own name');
  const rows = await page.$$eval('#swatches .swatch', n => new Set(n.map(x => Math.round(x.getBoundingClientRect().top))).size);
  assert.equal(rows, 5, 'five rows of six');
  await page.keyboard.type('Garden sample');
  await page.check('#color-plum', { force: true });
  await page.check('#icons input[value="🌱"]', { force: true });
  assert.equal(await page.textContent('#colour-name'), 'Plum');
  assert.equal(await page.textContent('#preview-mark .mark-icon'), '🌱', 'the preview shows the icon');
  const sideways = await page.$eval('#list-dialog .sheet-body', n => n.scrollWidth - n.clientWidth);
  assert.ok(sideways <= 1, `the icon row scrolls on its own, the sheet never sideways (${sideways}px)`);
  await page.tap('#list-save'); await page.waitForTimeout(700);
  assert.equal(await page.getAttribute('#title', 'data-icon'), '🌱');
  await page.tap('#back'); await page.waitForTimeout(500);
  const tile = page.locator('#lists .tile-row', { hasText: 'Garden sample' });
  assert.equal(await tile.locator('.mark-icon').textContent(), '🌱');
  // change the icon, then remove it
  await tile.locator('.tile-open').tap(); await page.waitForTimeout(500);
  await page.tap('#list-more'); await page.waitForTimeout(400);
  assert.equal(await page.isChecked('#icons input[value="🌱"]'), true);
  await page.check('#icons input[value=""]', { force: true });
  await page.tap('#list-save'); await page.waitForTimeout(500);
  assert.equal(await page.getAttribute('#title', 'data-icon'), '');
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('quiet-list-v1')).lists.find(l => l.name === 'Garden sample'));
  assert.equal(saved.color, 'plum'); assert.equal('icon' in saved, false);
  // tiles: coloured, with a progress ring
  await page.tap('#back'); await page.waitForTimeout(500);
  assert.ok(await page.locator('#lists .tile-mark .ring').count() >= 4);
  assert.match(await page.evaluate(() => getComputedStyle(document.querySelector('#lists .tile')).backgroundImage), /gradient/, 'list cards carry their colour');
  await layoutChecks(page);
};

const dueDates = async page => {
  const wideScreen = page.viewportSize().width >= 900;
  const tapIt = sel => (wideScreen ? page.click(sel) : page.tap(sel));
  const home = async () => { if (!wideScreen) { await page.tap('#back'); await page.waitForTimeout(500); } };
  const row = n => `#open .row:nth-child(${n})`;
  const setDue = async (n, day) => { await tapIt(row(n) + ' button.text'); await page.waitForTimeout(250); await tapIt(row(n) + ' .tool-due'); await page.waitForTimeout(400); await tapIt(`#due-quick [data-day="${day}"]`); await page.waitForTimeout(500); };
  await setDue(1, 'tomorrow');
  assert.equal(await page.textContent(row(1) + ' .due-chip'), 'Tomorrow');
  assert.equal(await page.getAttribute(row(1) + ' .due-chip', 'data-when'), 'later');
  await setDue(2, 'today');
  assert.equal(await page.getAttribute(row(2) + ' .due-chip', 'data-when'), 'today');
  // a date in the past, with a time: overdue
  await tapIt(row(3) + ' button.text'); await page.waitForTimeout(250); await tapIt(row(3) + ' .tool-due'); await page.waitForTimeout(400);
  await page.fill('#due-date', '2020-05-04'); await page.fill('#due-time', '08:15');
  assert.equal(await page.getAttribute('#due-remind', 'aria-checked'), 'true', 'a time turns "Remind me" on');
  await tapIt('#due-save'); await page.waitForTimeout(500);
  assert.equal(await page.getAttribute(row(3) + ' .due-chip', 'data-when'), 'late');
  const stored = await page.evaluate(() => JSON.parse(localStorage.getItem('quiet-list-v1')).lists[0].tasks.filter(t => t.due).map(t => t.due));
  assert.equal(stored.length, 3);
  assert.ok(stored.some(d => d.date === '2020-05-04' && d.time === '08:15' && d.remind === true && typeof d.at === 'number'));
  // the Lists screen counts them, and opens the agenda
  await home();
  assert.equal(await page.textContent('#due-open .today-count'), '1 due today · 1 overdue');
  assert.equal(await page.getAttribute('#due-open', 'data-late'), '', 'overdue turns the Today tile red');
  await tapIt('#due-open'); await page.waitForTimeout(500);
  assert.deepEqual(await page.$$eval('#agenda-body h3', n => n.map(x => x.textContent)), ['Overdue', 'Today', 'Next 7 days']);
  await tapIt('#agenda-body .agenda-group[data-when="late"] .agenda-item'); await page.waitForTimeout(800);
  assert.equal(await page.getAttribute('#app', 'data-view'), 'list');
  // tapping the chip reopens the sheet; Remove clears the date
  await tapIt(row(3) + ' .due-chip'); await page.waitForTimeout(400);
  assert.equal(await page.inputValue('#due-date'), '2020-05-04');
  await tapIt('#due-clear'); await page.waitForTimeout(500);
  assert.equal(await page.locator(row(3) + ' .due-chip').count(), 0);
  // finishing a dated task: it stops counting as due
  await tapIt(row(2) + ' .check input'); await page.waitForTimeout(900);
  await home();
  assert.equal(await page.isVisible('#due-open'), false, 'nothing due or overdue now');
  await layoutChecks(page);
};

const streakAndCombo = async page => {
  const tick = () => page.locator('#open > .row:not(.row-ghost):not(.completing) .check input').first().tap();
  await page.tap('#back'); await page.waitForTimeout(400);
  assert.equal(await page.textContent('#pulse .pulse-chip.done'), '0 done today');
  assert.equal(await page.locator('#pulse .streak').count(), 0);
  await page.tap('#lists .tile-row:nth-child(1) .tile-open'); await page.waitForTimeout(500);
  await tick(); await page.waitForTimeout(250);
  await tick(); await page.waitForTimeout(250);
  assert.ok(await page.locator('#open .card.wave').count() > 0, 'a quick second tick sends a wave down the list');
  await page.waitForTimeout(900);
  await page.tap('#back'); await page.waitForTimeout(500);
  assert.equal(await page.textContent('#pulse .pulse-chip.done'), '2 done today');
  assert.equal(await page.textContent('#pulse .streak'), '1-day streak');
  // two earlier days make a three-day streak, celebrated on the next tick
  await page.evaluate(() => {
    const doc = JSON.parse(localStorage.getItem('quiet-list-v1'));
    const d = n => { const x = new Date(); x.setDate(x.getDate() - n); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`; };
    doc.stats = { ...doc.stats, days: { [d(2)]: 1, [d(1)]: 3 } };
    localStorage.setItem('quiet-list-v1', JSON.stringify(doc));
  });
  await page.reload(); await page.waitForSelector('#lists .tile-row'); await page.waitForTimeout(400);
  if (await page.getAttribute('#app', 'data-view') === 'home') { await page.tap('#lists .tile-row:nth-child(1) .tile-open'); await page.waitForTimeout(500); }
  await tick(); await page.waitForTimeout(1200);
  assert.equal(await page.textContent('#banner-title'), '3-day streak');
  assert.ok((await cues(page)).includes('streak'), 'the milestone has its own cue');
  await page.tap('#back'); await page.waitForTimeout(400);
  assert.equal(await page.getAttribute('#pulse .streak', 'data-hot'), '1', 'three days and up: the flame warms');
};

const edgePaging = async page => {
  const title = () => page.textContent('#title');
  const first = await title();
  const row = await center(page, '#open .row:nth-child(2) .text');
  const width = page.viewportSize().width;
  // from the right-hand strip, over a task: the next list
  await finger(page, [{ x: width - 40, y: row.y }, { x: 60, y: row.y + 6 }]);
  const second = await title();
  assert.notEqual(second, first, 'a swipe from the edge strip switches lists even over a task');
  assert.equal(await page.locator('#open .row[data-swipe]').count(), 0);
  // from the left-hand strip: back again
  const row2 = await center(page, '#open .row:nth-child(1) .text');
  await finger(page, [{ x: 40, y: row2.y }, { x: width - 60, y: row2.y + 6 }]);
  assert.equal(await title(), first);
  // the middle still belongs to the task: a swipe right completes it
  const before = (await openTexts(page)).length;
  const mid = await center(page, '#open .row:nth-child(1) .text');
  await finger(page, [{ x: width / 2 - 60, y: mid.y }, { x: width / 2 + 130, y: mid.y + 4 }]);
  assert.equal(await title(), first, 'still on the same list');
  assert.equal((await openTexts(page)).length, before - 1, 'the task was completed');
  // first list: nothing to the left, it springs back
  const r = await center(page, '#open .row:nth-child(1) .text');
  await finger(page, [{ x: 40, y: r.y }, { x: width - 60, y: r.y }]);
  assert.equal(await title(), first);
  await layoutChecks(page);
};

const pullHome = async page => {
  const row = await center(page, '#open .row:nth-child(1) .text');
  // a short pull still adds
  await finger(page, [row, { x: row.x, y: row.y + 190 }]);
  assert.equal(await page.evaluate(() => document.activeElement.id), 'thought');
  await page.evaluate(() => document.activeElement.blur()); await page.waitForTimeout(300);
  // pulled further: the hint changes, and letting go goes to all lists
  const cdp = await page.context().newCDPSession(page);
  const touch = (type, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x: row.x, y }] });
  await touch('touchStart', row.y);
  for (let y = row.y; y <= row.y + 330; y += 15) { await touch('touchMove', y); await page.waitForTimeout(12); }
  assert.equal(await page.textContent('#pull-text'), 'Release for all lists');
  assert.equal(await page.getAttribute('#pull use', 'href'), '#i-lists');
  // back up a little: adding again
  for (let y = row.y + 330; y >= row.y + 200; y -= 15) { await touch('touchMove', y); await page.waitForTimeout(12); }
  assert.equal(await page.textContent('#pull-text'), 'Release to add');
  for (let y = row.y + 200; y <= row.y + 340; y += 15) { await touch('touchMove', y); await page.waitForTimeout(12); }
  await touch('touchEnd'); await cdp.detach(); await page.waitForTimeout(900);
  assert.equal(await page.getAttribute('#app', 'data-view'), 'home');
  assert.notEqual(await page.evaluate(() => document.activeElement.id), 'thought', 'no keyboard on the way home');
};

const remindersFlow = async page => {
  // stands in for the phone: permission granted, a push subscription with real-shaped keys
  await page.evaluate(async () => {
    const pair = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
    const raw = new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey));
    const b64 = b => btoa(String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    const sub = { endpoint: 'https://push.example.net/e2e-device', toJSON() { return { endpoint: this.endpoint, keys: { p256dh: b64(raw), auth: b64(crypto.getRandomValues(new Uint8Array(16))) } }; }, options: {}, unsubscribe: async () => true };
    Object.defineProperty(Notification, 'permission', { get: () => window.__perm ?? 'default', configurable: true });
    Notification.requestPermission = async () => (window.__perm = 'granted');
    const ready = await navigator.serviceWorker.ready;
    Object.defineProperty(ready, 'pushManager', { value: { getSubscription: async () => window.__sub ?? null, subscribe: async () => (window.__sub = sub) }, configurable: true });
  });
  await page.tap('#back'); await page.waitForTimeout(400);
  await page.tap('#open-settings'); await page.waitForTimeout(400);
  assert.match(await page.textContent('#reminders-status'), /Sign in to get reminders/);
  assert.equal(await page.isVisible('#reminders-on'), false);
  // signed in: turn reminders on for this device
  await page.click('#signup-toggle');
  await page.fill('#login-name', 'reminder-sample'); await page.fill('#login-password', 'correct horse battery staple'); await page.fill('#login-setup', SETUP);
  await page.click('#login-submit'); await page.waitForSelector('#account-in:not([hidden])'); await saveRecoveryCode(page); await page.waitForTimeout(600);
  await page.evaluate(() => document.getElementById('reminders').scrollIntoView({ block: 'center' }));
  assert.match(await page.textContent('#reminders-status'), /Off for this device/);
  await page.tap('#reminders-on'); await page.waitForTimeout(800);
  assert.match(await page.textContent('#reminders-status'), /On for this device/);
  const sub = await e2e.db.get("SELECT s.endpoint FROM push_subs s JOIN users u ON u.id = s.user_id WHERE u.username = 'reminder-sample'");
  assert.equal(sub?.endpoint, 'https://push.example.net/e2e-device', 'the server keeps this device');
  await page.tap('#reminders-test'); await page.waitForTimeout(600);
  assert.match(await page.textContent('#settings-status'), /Test sent to 1 device/);
  assert.equal(e2e.pushed.at(-1)?.url, 'https://push.example.net/e2e-device');
  await page.evaluate(() => document.getElementById('settings-dialog').close()); await page.waitForTimeout(300);
  // a task with a time and "Remind me" reaches the server's reminder index, and is sent when it comes due
  await page.tap('#lists .tile-row:nth-child(1) .tile-open'); await page.waitForTimeout(500);
  await page.fill('#thought', 'Sample reminder task'); await page.keyboard.press('Enter'); await page.waitForTimeout(300);
  await page.evaluate(() => document.activeElement.blur());
  await page.tap('#open .row:nth-child(1) button.text'); await page.waitForTimeout(250);
  await page.tap('#open .row:nth-child(1) .tool-due'); await page.waitForTimeout(400);
  const soon = await page.evaluate(() => { const d = new Date(Date.now() + 3 * 3600_000); const p = n => String(n).padStart(2, '0'); return { date: `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`, time: `${p(d.getHours())}:${p(d.getMinutes())}` }; });
  await page.fill('#due-date', soon.date); await page.fill('#due-time', soon.time);
  assert.match(await page.textContent('#due-remind-note'), /notification at that time/);
  await page.tap('#due-save'); await page.waitForTimeout(400);
  let row = null;
  for (let i = 0; i < 30 && !row; i++) { await page.waitForTimeout(300); row = await e2e.db.get("SELECT r.at FROM reminders r JOIN users u ON u.id = r.user_id WHERE u.username = 'reminder-sample' AND r.sent = 0"); }
  assert.ok(row, 'synced to the server as a reminder');
  const before = e2e.pushed.length;
  assert.deepEqual(await e2e.app.runReminders(row.at + 1000), { sent: 1 });
  assert.equal(e2e.pushed.length, before + 1);
  assert.equal(e2e.pushed.at(-1).headers['content-encoding'], 'aes128gcm');
  // signing out forgets this device
  await page.tap('#back'); await page.waitForTimeout(400);
  await page.tap('#open-settings'); await page.waitForTimeout(400);
  await page.click('#logout'); await page.waitForTimeout(800);
  assert.equal(await e2e.db.get("SELECT 1 AS x FROM push_subs WHERE endpoint = 'https://push.example.net/e2e-device'"), null);
};

/* ---------- round 8: the paging header, pulling up to sweep, list swipe stops ---------- */
// Invented lists for the gesture scenarios: a long one and a short one with done tasks, and two with nothing done.
function gestureData() {
  let n = 0;
  const gid = (kind, k) => `${kind}0000000-0000-4000-8000-${String(k).padStart(12, '0')}`;
  const task = (text, done = false) => ({ id: gid('e', ++n), text, done, rev: 1 });
  const many = (count, words, done) => Array.from({ length: count }, (_, i) => task(`${words} ${i + 1}`, done));
  return { version: 2, lists: [
    { id: gid('f', 1), name: 'Sample long', color: 'teal', rev: 1, tasks: [...many(16, 'Sample long task', false), ...many(6, 'Sample finished task', true)] },
    { id: gid('f', 2), name: 'Sample short', color: 'gold', icon: '🌱', rev: 1, tasks: [...many(2, 'Sample short task', false), ...many(3, 'Sample short done', true)] },
    { id: gid('f', 3), name: 'Sample nothing done, with a name long enough to wrap', color: 'rose', rev: 1, tasks: many(3, 'Sample open task', false) },
    { id: gid('f', 4), name: 'Sample long nothing done', color: 'navy', rev: 1, tasks: many(18, 'Sample plain task', false) },
  ], tally: { swept: 2000, sweeps: 0, lists: 0 } };            // well up the reward ladder: every theme can be chosen, and no sweep here reaches a reward (those have scenarios of their own)
}
const savedLists = page => page.evaluate(() => JSON.parse(localStorage.getItem('quiet-list-v1')).lists);
const doneCounts = async page => (await savedLists(page)).map(l => l.tasks.filter(t => t.done).length);
// A finger that can stop anywhere, be taken away by the system, or be joined by a second one.
async function hand(page) {
  const cdp = await page.context().newCDPSession(page);
  let at = null;
  const send = (type, points) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: points });
  return {
    down: async p => { at = { ...p }; await send('touchStart', [at]); },
    to: async (p, steps = 10) => { const from = at; for (let s = 1; s <= steps; s++) { at = { x: from.x + (p.x - from.x) * s / steps, y: from.y + (p.y - from.y) * s / steps }; await send('touchMove', [at]); await page.waitForTimeout(14); } await page.waitForTimeout(60); },
    up: async (rest = 700) => { await page.waitForTimeout(40); await send('touchEnd', []); await cdp.detach(); await page.waitForTimeout(rest); },
    cancel: async () => { await send('touchCancel', []); await cdp.detach(); await page.waitForTimeout(700); },
    second: async p => { await send('touchStart', [at, p]); await page.waitForTimeout(80); },
    lift: async () => { await send('touchEnd', []); await cdp.detach(); await page.waitForTimeout(700); },
  };
}

// A finger at real speeds: its moves are sent on this side's own clock (about 120 a second unless `hz` says
// otherwise), with no round trip in between. `path` is [[ms, y], ...]; a leg whose ends are level is a hold;
// `slowing` makes each leg ease to a stop, as a finger that means to stop does.
async function stroke(page, x, path, { slowing = false, hz = 120 } = {}) {
  const cdp = await page.context().newCDPSession(page);
  const send = (type, points) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: points }).catch(() => {});
  const began = performance.now();
  const until = async at => { const left = began + at - performance.now(); if (left > 0) await new Promise(resolve => setTimeout(resolve, left)); };
  send('touchStart', [{ x, y: path[0][1] }]);
  for (let i = 1; i < path.length; i++) {
    const [t0, y0] = path[i - 1], [t1, y1] = path[i];
    if (y0 === y1) continue;
    const moves = Math.max(1, Math.round((t1 - t0) * hz / 1000));
    for (let m = 1; m <= moves; m++) { const k = m / moves; await until(t0 + (t1 - t0) * k); send('touchMove', [{ x, y: y0 + (y1 - y0) * (slowing ? 1 - (1 - k) ** 2 : k) }]); }
  }
  await until(path.at(-1)[0]);
  await send('touchEnd', []);
  await cdp.detach();
  await page.waitForTimeout(800);
}

// 1. While two lists travel together, the incoming one's header is the real header: same places, same sizes,
//    its bar on the header's edge and never across the count; and nothing moves when the real list takes over.
const pagingHeader = async page => {
  const header = selector => page.evaluate(sel => {
    const pane = document.querySelector(sel), bar = pane.querySelector('.bar'), frame = bar.getBoundingClientRect();
    const scale = frame.width / bar.offsetWidth;                                             // a travelling pane is drawn a little smaller
    const lag = new DOMMatrixReadOnly(getComputedStyle(pane.querySelector('.bar-title')).transform).m41;   // the title trails its pane while it travels
    const rel = (node, dx = 0) => { const r = node.getBoundingClientRect(); return [(r.left - frame.left) / scale - dx, (r.top - frame.top) / scale, r.width / scale, r.height / scale].map(v => Math.round(Math.round(v * 100) / 50) / 2); };   // (to the hundredth first: a quarter pixel divided by the scale is 186.7499…, not a different place)
    const part = name => pane.querySelector(name);
    return { words: part('.title').textContent + ' / ' + part('.count').textContent, icon: getComputedStyle(part('.title'), '::before').content, size: [bar.offsetWidth, bar.offsetHeight],
      title: rel(part('.title'), lag), count: rel(part('.count'), lag), progress: rel(part('.progress')), fill: rel(part('.progress i')), back: rel(part('.back-btn')), add: rel(part('.dock-btn.primary')),
      barOverCount: part('.progress').getBoundingClientRect().top < part('.count').getBoundingClientRect().bottom - 0.5 };
  }, selector);
  // (ambient light that was already running, such as the glint on +, is not something the landing started)
  const moving = () => page.evaluate(() => document.getElementById('list').getAnimations({ subtree: true })
    .filter(a => a.playState === 'running' && a.effect.getTiming().iterations !== Infinity && !/^shimmer/.test(a.animationName)).map(a => a.animationName || a.transitionProperty));
  const check = async label => {
    for (let step = 0; step < 4; step++) {                         // on through the lists, turning round at the last one
      const here = await page.evaluate(() => [...document.querySelectorAll('#pager button')].findIndex(dot => dot.getAttribute('aria-current')));
      const direction = here < 3 && step < 3 ? 1 : -1;
      const y = 150, from = direction > 0 ? 330 : 60;
      const f = await hand(page);
      await f.down({ x: from, y }); await f.to({ x: from - direction * 170, y }, 12);
      const real = await header('#list'), ghost = await header('.pane.ghost');
      assert.equal(real.barOverCount, false, `${label}: the open list's bar stays clear of its count while travelling`);
      assert.equal(ghost.barOverCount, false, `${label}: the incoming list's bar never crosses its count (${ghost.words})`);
      assert.ok(ghost.progress[1] > ghost.count[1] + ghost.count[3], 'the bar sits below the count line');
      const clocks = await page.evaluate(() => [document.getElementById('fab'), document.querySelector('.pane.ghost .dock-btn.primary')].map(n => n.getAnimations({ subtree: true }).find(a => a.effect.pseudoElement)?.startTime));
      // the glint on + plays twice as a screen arrives and then rests: while it plays, both headers keep one time
      if (step === 0) assert.ok(clocks[0] != null, `${label}: the glint on + is playing as the list arrives (so the next check is not empty)`);
      assert.ok(clocks[0] != null ? clocks[0] === clocks[1] : clocks[1] == null, `the glint on + keeps one time across both headers (${clocks})`);
      await f.to({ x: from - direction * 250, y }, 6);
      await f.up(0);
      await page.waitForFunction(() => !document.querySelector('.pane.ghost'), null, { timeout: 2000 });
      const landed = await header('#list');
      assert.deepEqual(await moving(), [], `${label}: nothing fades, rises or fills when the real list takes over`);
      assert.equal(await page.evaluate(() => document.getElementById('open').classList.contains('stagger')), false);
      assert.deepEqual(landed, ghost, `${label}: the travelling header is the real header (${ghost.words})`);
      await page.waitForTimeout(450);
      assert.deepEqual(await header('#list'), landed, 'and it stays exactly there');
    }
  };
  await check('default look');
  // every text size, another theme, another card style, the Done section open
  await page.evaluate(() => localStorage.setItem('quiet-list-ui', JSON.stringify({ theme: 'light', size: 'xl', cards: 'candy', doneOpen: true })));
  await page.reload(); await page.waitForSelector('#open .row'); await page.waitForTimeout(400);
  await check('light, largest text, Candy cards');
  await page.evaluate(() => localStorage.setItem('quiet-list-ui', JSON.stringify({ theme: 'neon', size: 's', surface: 'glass', glass: 80 })));
  await page.reload(); await page.waitForSelector('#open .row'); await page.waitForTimeout(400);
  await withInsets(page);
  await check('Neon, smallest text, glass, with the island and home indicator');
  // the dots and the keyboard use the same hand-over
  await page.tap('#pager button:nth-child(1)');
  await page.waitForFunction(() => !document.querySelector('.pane.ghost') && document.getElementById('title').textContent === 'Sample long', null, { timeout: 2000 });
  assert.deepEqual(await moving(), []);
  // the icon pops when it is chosen, not when its list merely comes into view
  assert.equal(await page.evaluate(() => document.getElementById('title').classList.contains('pop')), false);
};

// Paging keeps up with the hand: a flick made before the last slide has settled still counts, and after a
// nudge that was let go the next touch does not wait for the glide back.
const pagingKeepsUp = async page => {
  const y = 150, clean = async () => {
    assert.equal(await page.locator('.pane.ghost').count(), 0, 'no travelling copy is left behind');
    assert.deepEqual(await page.evaluate(() => { const l = document.getElementById('list'); return [l.style.transform, l.classList.contains('nav-drag'), l.classList.contains('nav-settle')]; }), ['', false, false]);
  };
  let f = await hand(page);
  await f.down({ x: 330, y }); await f.to({ x: 120, y }, 6); await f.up(0);
  f = await hand(page);                                             // at once: the first slide is still on its way
  await f.down({ x: 330, y });
  assert.equal(await page.locator('.pane.ghost').count(), 1, 'the first slide is still settling when the second flick begins');
  await f.to({ x: 120, y }, 6); await f.up(0);
  await page.waitForTimeout(1200);
  assert.match(await page.textContent('#title'), /^Sample nothing done/, 'two flicks, two lists on: neither was dropped');
  await clean();
  // a slow nudge, let go: the pane glides back, and a task can be swiped straight away
  f = await hand(page);
  await f.down({ x: 330, y }); await f.to({ x: 270, y }, 20); await f.up(0);
  const row = await center(page, '#open .row:nth-child(1) .text');
  f = await hand(page);
  await f.down(row); await f.to({ x: row.x + 170, y: row.y }, 6); await f.up();
  assert.match(await page.textContent('#title'), /^Sample nothing done/);
  assert.deepEqual(await doneCounts(page), [6, 3, 1, 0], 'the swipe right after the nudge was not ignored');
  await clean();
  // a slow nudge, let go, and caught again while it glides back: the drag carries on and turns the page
  f = await hand(page);
  await f.down({ x: 300, y }); await f.to({ x: 200, y }, 30); await f.up(0);
  f = await hand(page);
  await f.down({ x: 300, y }); await f.to({ x: 285, y }, 2);
  const caught = await page.evaluate(() => new DOMMatrixReadOnly(getComputedStyle(document.getElementById('list')).transform).m41);
  assert.equal(await page.textContent('#title'), 'Sample nothing done, with a name long enough to wrap', 'the nudge itself turned no page');
  assert.ok(caught < -15.5, `caught where it was, not snapped back to rest first (${Math.round(caught)}px for a 15px move)`);
  await f.to({ x: 90, y }, 8); await f.up();
  assert.equal(await page.textContent('#title'), 'Sample long nothing done');
  await clean();
};

// 2. At the end of a list, keep pulling up: the done tasks are swept.
const pullUpSweep = calmMode => async page => {
  await page.evaluate(() => {
    window.__push = []; window.__buzz = [];
    document.addEventListener('quiet:push', e => window.__push.push(e.detail.stage));
    navigator.vibrate = pattern => { window.__buzz.push(pattern); return true; };
  });
  const stages = () => page.evaluate(() => window.__push.splice(0));
  const buzzes = () => page.evaluate(() => window.__buzz.splice(0));
  const lifted = () => page.evaluate(() => Math.round(-new DOMMatrixReadOnly(getComputedStyle(document.getElementById('content')).transform).m42) + 0);
  const pill = () => page.evaluate(() => { const p = document.getElementById('push'), seen = +getComputedStyle(p).opacity;
    return { seen, stage: p.dataset.stage ?? '', words: [...p.querySelectorAll('.push-words span')].filter(s => +getComputedStyle(s).opacity > 0.5).map(s => s.textContent).join('|'), box: p.querySelector('.push-pill').getBoundingClientRect().toJSON() }; });
  const toEnd = () => page.evaluate(() => { const s = document.getElementById('scroller'); s.scrollTop = s.scrollHeight; });
  const atRest = async () => {
    assert.equal(await lifted(), 0, 'the list is back at rest');
    assert.equal((await pill()).seen, 0, 'the pill has gone');
    assert.equal(await page.evaluate(() => document.getElementById('content').style.transform), '');
    assert.equal(await page.evaluate(() => document.getElementById('list').classList.contains('pushing')), false);
  };
  const x = 195, vh = page.viewportSize().height, low = vh - 90;
  const settle = () => page.waitForTimeout(160);                           // (it arms as the finger slows from a brisk pull, not while it is still travelling)
  const held = () => page.evaluate(() => document.getElementById('list').classList.contains('held') && getComputedStyle(document.getElementById('scroller')).overflowY === 'hidden');
  assert.deepEqual(await doneCounts(page), [6, 3, 0, 0]);

  // a. an ordinary scroll in the middle of a long list is just a scroll
  let f = await hand(page);
  await f.down({ x, y: low }); await f.to({ x, y: low - 220 }, 14);
  assert.deepEqual(await stages(), []);
  assert.equal((await pill()).seen, 0);
  await f.up();
  assert.ok(await page.evaluate(() => document.getElementById('scroller').scrollTop) > 120, 'it scrolled');

  // b. one continuous scroll that reaches the end and keeps going: the pill rises, arms, and letting go sweeps
  await page.evaluate(() => { const s = document.getElementById('scroller'); s.scrollTop = s.scrollHeight - s.clientHeight - 110; });
  await page.waitForTimeout(150);
  f = await hand(page);
  await f.down({ x, y: low });
  await f.to({ x, y: low - 80 }, 10);
  assert.deepEqual(await stages(), [], 'still scrolling: nothing yet');
  await f.to({ x, y: low - 170 }, 12);                                     // the list ran out on the way; the finger is past it now
  assert.deepEqual(await stages(), ['pull']);
  let now = await pill();
  assert.ok(now.seen > 0.5 && /^Pull up to sweep 6 done$/.test(now.words), 'the pill says what pulling will do: ' + JSON.stringify(now.words));
  if (!calmMode) assert.ok(await lifted() > 12, 'the list follows the finger past its end');
  await f.to({ x, y: low - 330 }, 14); await settle();
  assert.deepEqual(await stages(), ['armed']);
  now = await pill();
  assert.equal(now.words, 'Release to sweep 6 done');
  assert.ok(now.box.bottom <= vh && now.box.top > vh * 0.6 && now.box.left >= 8 && now.box.right <= 382, 'the pill sits at the bottom edge, fully on screen');
  assert.deepEqual(await buzzes(), [6], 'one tick of the phone at the moment it arms (a sweep is not a deletion: a tick, not the firmer arm)');
  await cues(page);
  await page.evaluate(() => {                                              // (where the "+6" sets out from)
    window.__flew = [];
    new MutationObserver(changes => { for (const change of changes) for (const node of change.addedNodes) if (node.classList?.contains('plus-fly')) window.__flew.push(parseFloat(node.style.top) + document.getElementById('app').getBoundingClientRect().top); })
      .observe(document.getElementById('app'), { childList: true });
  });
  await f.up();
  assert.deepEqual(await stages(), ['sweep']);
  assert.deepEqual(await doneCounts(page), [0, 3, 0, 0], 'the done tasks are swept');
  await page.waitForTimeout(200);
  const flew = await page.evaluate(() => window.__flew);
  if (calmMode) assert.deepEqual(flew, [], 'with Reduce Motion nothing travels');
  else assert.ok(flew.length === 1 && flew[0] > vh * 0.6, `the "+6" sets out from the pill that was let go, at the bottom, never from the header the list scrolls under (${flew})`);
  assert.match(await page.textContent('#toast-text'), /^Swept 6 done tasks$/);
  assert.ok((await cues(page)).includes('sweep'));
  await atRest();
  await page.tap('#toast-undo'); await page.waitForTimeout(500);
  assert.deepEqual(await doneCounts(page), [6, 3, 0, 0], 'Undo brings them back');
  await page.evaluate(() => document.getElementById('toast').hidden = true);

  // ...and coming back from past the end in that same touch, the list comes back with the finger (the browser
  // is scrolling it back up underneath: it must not slip away); below where it ran out, it is a plain scroll again
  await page.evaluate(() => { const s = document.getElementById('scroller'); s.scrollTop = s.scrollHeight - s.clientHeight - 110; });
  await page.waitForTimeout(150);
  await stages();
  const doneTop = () => page.evaluate(() => Math.round(document.getElementById('done-wrap').getBoundingClientRect().top));
  const fromEnd = () => page.evaluate(() => { const s = document.getElementById('scroller'); return Math.round(s.scrollHeight - s.clientHeight - s.scrollTop); });
  f = await hand(page);
  await f.down({ x, y: low }); await f.to({ x, y: low - 230 }, 34);                // (at a pulling pace: a scroll that arrives faster starts no pull until it slows)
  const there = await doneTop();
  assert.equal(await held(), true, 'the browser has this touch, so its own scroll is switched off for as long as the pull lasts');
  await f.to({ x, y: low - 330 }, 12);
  assert.ok(await doneTop() < there || calmMode, 'further up, further lifted');
  // coming back: the browser may not scroll the list back up under the finger (it would, a frame ahead of anything drawn, and the list would shake)
  for (const back of [310, 290, 270, 250, 230]) {
    await f.to({ x, y: low - back }, 3);
    assert.ok(await fromEnd() <= 1, `still at its end with the finger back at ${back} (${await fromEnd()}px short)`);
  }
  assert.ok(Math.abs(await doneTop() - there) <= 1, `back at the same height, the list is back at the same place (${await doneTop()} against ${there})`);
  await f.to({ x, y: low - 60 }, 12);
  assert.equal((await stages()).at(-1), 'back');
  assert.equal(await lifted(), 0);
  assert.equal(await held(), false);
  assert.ok(await fromEnd() > 20, 'and from there the same touch scrolls the list as usual');
  // ...and when that same touch goes up again, it pulls again
  await f.to({ x, y: low - 330 }, 36); await settle();
  assert.deepEqual(await stages(), ['pull', 'armed'], 'the same touch can pull again after coming back');
  assert.equal(await held(), true);
  await f.to({ x, y: low - 60 }, 20);
  assert.equal((await stages()).at(-1), 'back');
  await f.up();
  await atRest();
  assert.deepEqual(await doneCounts(page), [6, 3, 0, 0]);
  assert.equal(await page.isVisible('#toast'), false);

  // c. starting at the end: it follows at once, arms at a firm stop, and un-arms if the finger comes back
  await toEnd(); await page.waitForTimeout(150);
  await stages(); await buzzes(); await cues(page);
  f = await hand(page);
  await f.down({ x, y: low }); await f.to({ x, y: low - 40 }, 8);
  assert.deepEqual(await stages(), ['pull']);
  if (!calmMode) { const up = await lifted(); assert.ok(up >= 24 && up <= 34, `close to 1:1 at first (${up}px for 34px past the end)`); }
  else assert.equal(await lifted(), 0, 'Reduce Motion: the list stays put');
  await f.to({ x, y: low - 150 }, 12); await settle();
  assert.deepEqual(await stages(), ['armed']);
  if (!calmMode) { const up = await lifted(); assert.ok(up > 60 && up < 144, `and firmer the further it goes (${up}px for 144px)`); }
  assert.deepEqual(await buzzes(), [6]);
  assert.deepEqual((await cues(page)).filter(c => /^(tick|arm)/.test(c)), ['arm'], 'and one soft tick: the arming cue');
  await f.to({ x, y: low - 240 }, 8);
  assert.deepEqual(await stages(), [], 'pulling further changes nothing');
  await f.to({ x, y: low - 45 }, 12);
  assert.deepEqual(await stages(), ['pull'], 'coming back un-arms');
  assert.match((await pill()).words, /^Pull up to sweep/);
  assert.deepEqual(await buzzes(), []);
  await f.up();
  assert.deepEqual(await stages(), ['back']);
  assert.deepEqual(await doneCounts(page), [6, 3, 0, 0], 'let go early: nothing is swept');
  await atRest();
  assert.equal(await page.locator('#open > .row.draft').count(), 0, 'and the release is not taken for a tap on the space below');
  assert.equal(await page.isVisible('#toast'), false);
  // ...and a touch that comes back below where it began (a scroll again) can still pull, without lifting
  f = await hand(page);
  await f.down({ x, y: low - 80 }); await f.to({ x, y: low - 230 }, 14); await settle();
  assert.deepEqual(await stages(), ['pull', 'armed']);
  await f.to({ x, y: low - 20 }, 20);
  assert.deepEqual(await stages(), ['pull', 'back']);
  await f.to({ x, y: low - 250 }, 40); await settle();
  assert.deepEqual(await stages(), ['pull', 'armed'], 'up again in the same touch: the pill is back and arms');
  await f.cancel();
  assert.deepEqual(await stages(), ['cancel']);
  await atRest();
  assert.deepEqual(await doneCounts(page), [6, 3, 0, 0]);
  await toEnd(); await page.waitForTimeout(150);

  // d. the system takes the touch away, or a second finger lands: everything is put back
  f = await hand(page);
  await f.down({ x, y: low }); await f.to({ x, y: low - 170 }, 12); await settle();
  assert.deepEqual(await stages(), ['pull', 'armed']);
  await f.cancel();
  assert.deepEqual(await stages(), ['cancel']);
  await atRest();
  f = await hand(page);
  await f.down({ x, y: low }); await f.to({ x, y: low - 170 }, 12); await settle();
  await f.second({ x: x - 90, y: low - 200 });
  assert.deepEqual(await stages(), ['pull', 'armed', 'cancel']);
  await f.lift();
  await atRest();
  assert.deepEqual(await doneCounts(page), [6, 3, 0, 0]);
  assert.equal(await page.getAttribute('#app', 'data-view'), 'list');

  // e. never while a task is being edited, or the list is being renamed
  await page.tap('#done-toggle'); await page.waitForTimeout(200);                // (opens the Done section: the end of the list is now its last done task)
  await page.evaluate(() => { document.getElementById('scroller').scrollTop = 0; }); await page.waitForTimeout(100);
  await page.tap('#open .row:nth-child(1) button.text'); await page.waitForTimeout(250);
  await toEnd(); await page.waitForTimeout(150);
  f = await hand(page);
  await f.down({ x, y: low }); await f.to({ x, y: low - 180 }, 10); await f.up();
  assert.deepEqual(await stages(), [], 'not while editing');
  await page.keyboard.press('Escape'); await page.waitForTimeout(250);
  await page.evaluate(() => document.activeElement?.blur?.());
  const space = await page.locator('#tail').boundingBox();                       // a new task being typed under the last one
  await page.touchscreen.tap(space.x + space.width / 2, space.y + 40); await page.waitForTimeout(400);
  assert.equal(await page.locator('#open > .row.draft').count(), 1);
  await page.keyboard.type('Sample half typed');                                  // (an empty one closes as the list is pulled: [z-asks])
  await toEnd(); await page.waitForTimeout(150);
  f = await hand(page);
  await f.down({ x, y: low }); await f.to({ x, y: low - 180 }, 10); await f.up();
  assert.deepEqual(await stages(), [], 'not while drafting');
  await page.keyboard.press('Escape'); await page.waitForTimeout(250);
  await finger(page, [await center(page, '#title')], { hold: 700 });             // the list's name being typed
  assert.equal(await page.locator('#title .rename-field').count(), 1);
  await toEnd(); await page.waitForTimeout(150);
  f = await hand(page);
  await f.down({ x, y: low }); await f.to({ x, y: low - 180 }, 10); await f.up();
  assert.deepEqual(await stages(), [], 'not while renaming');
  await page.keyboard.press('Escape'); await page.waitForTimeout(250);
  assert.equal(await page.textContent('#title'), 'Sample long');
  await page.tap('#done-toggle'); await page.waitForTimeout(200);

  // f. a short list (nothing to scroll): the same pull works from anywhere on it
  await page.tap('#pager button:nth-child(2)'); await page.waitForTimeout(700);
  assert.match(await page.textContent('#title'), /^Sample short/);
  assert.ok(await page.evaluate(() => { const s = document.getElementById('scroller'); return s.scrollHeight <= s.clientHeight + 1; }), 'this list does not scroll');
  await stages();
  f = await hand(page);
  await f.down({ x, y: vh * 0.62 }); await f.to({ x, y: vh * 0.62 - 60 }, 8);
  assert.deepEqual(await stages(), ['pull']);
  assert.match((await pill()).words, /^Pull up to sweep 3 done$/);
  await f.to({ x, y: vh * 0.62 - 170 }, 10); await settle();
  assert.deepEqual(await stages(), ['armed']);
  await f.up();
  assert.deepEqual(await stages(), ['sweep']);
  assert.deepEqual(await doneCounts(page), [6, 0, 0, 0]);
  await atRest();
  // g. with nothing done there is nothing to sweep: no pill, the list does not move
  f = await hand(page);
  await f.down({ x, y: vh * 0.62 }); await f.to({ x, y: vh * 0.62 - 180 }, 10);
  assert.deepEqual(await stages(), []);
  assert.equal((await pill()).seen, 0);
  assert.equal(await lifted(), 0);
  await f.up();
  await page.tap('#toast-undo'); await page.waitForTimeout(500);
  assert.deepEqual(await doneCounts(page), [6, 3, 0, 0]);
  await page.evaluate(() => document.getElementById('toast').hidden = true);

  // h. its neighbours are untouched: pull down to add, a task's own swipe, paging, and the swipe to the top edge
  let row = await center(page, '#open .row:nth-child(1) .text');
  await finger(page, [row, { x: row.x, y: row.y + 190 }]);
  assert.equal(await page.evaluate(() => document.activeElement.id), 'thought', 'pull down still adds');
  await page.evaluate(() => document.activeElement.blur()); await page.waitForTimeout(200);
  assert.deepEqual(await stages(), []);
  row = await center(page, '#open .row:nth-child(2) .text');
  await finger(page, [row, { x: row.x + 170, y: row.y - 5 }]);
  assert.deepEqual(await doneCounts(page), [6, 4, 0, 0], 'a task still swipes right to done');
  assert.deepEqual(await stages(), []);
  // the top edge outranks it: carried all the way up, the pill steps aside for "Release to view all lists"
  f = await hand(page);
  await f.down({ x, y: vh * 0.7 }); await f.to({ x, y: vh * 0.7 - 160 }, 10); await settle();
  assert.deepEqual(await stages(), ['pull', 'armed']);
  await f.to({ x: x + 4, y: 20 }, 16);
  assert.equal(await page.isVisible('#release-hint'), true);
  assert.deepEqual(await stages(), ['yield']);
  await page.waitForTimeout(320);                                                // (it fades out of the way)
  assert.equal((await pill()).seen, 0, 'one offer at a time');
  await f.to({ x, y: 200 }, 8);                                             // back down from the edge: the sweep is on offer again
  assert.equal(await page.isVisible('#release-hint'), false);
  assert.deepEqual(await stages(), ['armed']);
  await f.to({ x: x + 4, y: 20 }, 10);
  await page.waitForTimeout(120);
  await f.up();
  assert.equal(await page.getAttribute('#app', 'data-view'), 'home', 'released at the top edge: back to all lists');
  assert.deepEqual(await doneCounts(page), [6, 4, 0, 0], 'and nothing was swept');
  // paging from the end of a list still pages
  await page.tap('#lists .tile-row:nth-child(2) .tile-open'); await page.waitForTimeout(600);
  await stages();
  await finger(page, [{ x: 330, y: vh * 0.7 }, { x: 80, y: vh * 0.7 - 8 }]);
  assert.match(await page.textContent('#title'), /^Sample nothing done/);
  assert.deepEqual(await stages(), []);
  // a long list with nothing done: pulling past its end shows nothing
  await page.tap('#pager button:nth-child(4)'); await page.waitForTimeout(700);
  await toEnd(); await page.waitForTimeout(150);
  f = await hand(page);
  await f.down({ x, y: low }); await f.to({ x, y: low - 200 }, 10);
  assert.deepEqual(await stages(), []);
  assert.equal((await pill()).seen, 0);
  await f.up();

  // i. the button twin: always there when something is done, named for what it does
  await page.tap('#pager button:nth-child(1)'); await page.waitForTimeout(700);
  await toEnd(); await page.waitForTimeout(150);
  assert.equal(await page.getAttribute('#done-toggle', 'aria-expanded'), 'false');
  assert.ok(await inView(page, '#clear-done'), 'Sweep is on show even with the Done section closed');
  assert.equal(await page.getAttribute('#clear-done', 'aria-label'), 'Sweep 6 done tasks');
  const target = await page.locator('#clear-done').boundingBox();
  assert.ok(target.height >= 44 && target.width >= 44, 'a full-size target');
  await page.tap('#clear-done'); await page.waitForTimeout(500);
  assert.deepEqual(await doneCounts(page), [0, 4, 0, 0]);
  assert.match(await page.textContent('#toast-text'), /^Swept 6 done tasks$/);
  assert.notEqual(await page.evaluate(() => document.activeElement.id), 'thought', 'sweeping does not pop the keyboard open');
  await layoutChecks(page);
};

// 2b. A pull is told from a scroll by its pace. Flicks and fast scrolls that run past the end of a list never
//     sweep it, never arm it and make no sound; a pull that settles still sweeps. Fingers move at real speeds here.
const pullOrScroll = async page => {
  await page.evaluate(() => { window.__push = []; document.addEventListener('quiet:push', e => window.__push.push(e.detail.stage)); });
  const stages = () => page.evaluate(() => window.__push.splice(0));
  const x = 195, vh = page.viewportSize().height, low = vh - 100;
  const shortOfEnd = async px => { await page.evaluate(px => { const s = document.getElementById('scroller'); s.scrollTop = s.scrollHeight - s.clientHeight - px; }, px); await page.waitForTimeout(250); };
  const up = (...legs) => legs.map(([at, by]) => [at, low - by]);
  const untouched = async label => {
    const seen = await stages();
    assert.ok(!seen.includes('armed') && !seen.includes('sweep'), `${label}: neither armed nor swept (${seen.join(', ') || 'no pull at all'})`);
    assert.deepEqual(await doneCounts(page), [6, 3, 0, 0], label);
    assert.equal(await page.isVisible('#toast'), false, `${label}: no toast`);
    assert.deepEqual((await cues(page)).filter(cue => /tick|arm|sweep|unlock/.test(cue)), [], `${label}: no sound`);
    assert.deepEqual(await page.evaluate(() => [document.getElementById('content').style.transform, document.getElementById('list').className, +getComputedStyle(document.getElementById('push')).opacity]), ['', 'pane', 0], `${label}: everything is back at rest`);
  };
  const swept = async (label, counts) => {
    assert.deepEqual(await stages(), ['pull', 'armed', 'sweep'], label);
    assert.deepEqual(await doneCounts(page), counts, label);
    await page.tap('#toast-undo'); await page.waitForTimeout(500);
    await page.evaluate(() => document.getElementById('toast').hidden = true);
    await cues(page);
  };
  await cues(page);
  // flicks from the end of the list: the way anyone checks whether there is more below
  await shortOfEnd(0);
  await stroke(page, x, up([0, 0], [90, 150]));  await untouched('a 150px flick at the end');
  await stroke(page, x, up([0, 0], [60, 120]));  await untouched('a short, sharp flick at the end');
  await stroke(page, x, up([0, 0], [130, 260])); await untouched('a long flick at the end');
  await stroke(page, x, up([0, 0], [250, 200])); await untouched('a slower flick at the end');
  // scroll flicks that reach the end on their way and overshoot it
  await shortOfEnd(60);  await stroke(page, x, up([0, 0], [150, 300])); await untouched('a flick that reaches the end 60px in');
  await shortOfEnd(150); await stroke(page, x, up([0, 0], [150, 300])); await untouched('a flick that reaches the end 150px in');
  await shortOfEnd(60);  await stroke(page, x, up([0, 0], [250, 250])); await untouched('a slower one that reaches the end');
  // a scroll that overshoots, slows to a stop and is held there: its momentum is no part of a pull
  await shortOfEnd(60);  await stroke(page, x, up([0, 0], [250, 250], [550, 250]), { slowing: true }); await untouched('a scroll that runs past the end and stops');
  await shortOfEnd(100); await stroke(page, x, up([0, 0], [220, 300], [520, 300])); await untouched('a fast scroll that stops dead past the end');
  // the same flicks as a test rig sends them, 20 moves a second and lifted at once
  for (const [before, travel, ms] of [[60, 250, 250], [0, 200, 220], [0, 120, 220], [150, 300, 290]]) {
    await shortOfEnd(before);
    await stroke(page, x, up([0, 0], [ms, travel]), { hz: 20 });
    await untouched(`a coarse ${travel}px flick from ${before}px short of the end`);
  }
  // armed just as the finger lifts: it said "Release to sweep", with its sound and tick, so letting go sweeps
  const armAt = await page.evaluate(() => Math.max(72, Math.min(120, document.getElementById('scroller').clientHeight * 0.16)));
  await shortOfEnd(0);
  await stroke(page, x, up([0, 0], [(armAt + 10) * 5, armAt + 10]));                 // a slow, even pull that lifts 20ms past the stop
  await swept('let go the instant it armed: what it said it would do, it does', [0, 3, 0, 0]);
  await shortOfEnd(0);
  // pulls that settle do sweep: slowing to a stop and held a beat; brisk, stopped, held; and in one motion that slows as it goes
  await stroke(page, x, up([0, 0], [350, 140], [500, 140]), { slowing: true }); await swept('a pull that slows to a stop and is held', [0, 3, 0, 0]);
  await shortOfEnd(0);
  await stroke(page, x, up([0, 0], [200, 160], [450, 160])); await swept('a brisk pull, stopped and held', [0, 3, 0, 0]);
  await shortOfEnd(0);
  await stroke(page, x, up([0, 0], [380, 180]), { slowing: true }); await swept('one motion that slows as it goes, lifted as it stops', [0, 3, 0, 0]);
  // a slow scroll that arrives at the end and carries on into a pull, in one touch
  await shortOfEnd(60);
  await stroke(page, x, up([0, 0], [900, 260], [1050, 260])); await swept('a slow scroll that carries on into a pull', [0, 3, 0, 0]);
  // a fast scroll that arrives, pauses, and then pulls on: the pull counts from where the finger slowed
  await shortOfEnd(60);
  await stroke(page, x, up([0, 0], [160, 200], [460, 200], [810, 330], [960, 330])); await swept('a fast arrival, a pause, then a pull', [0, 3, 0, 0]);
  // a list too short to scroll: a flick anywhere on it, over a task too, is only a flick
  await page.tap('#pager button:nth-child(2)'); await page.waitForTimeout(700);
  await stages(); await cues(page);
  const row = await center(page, '#open .row:nth-child(1) .text');
  await stroke(page, row.x, [[0, row.y + 60], [80, row.y - 90]]); await untouched('short list: a flick over a task');
  await stroke(page, x, [[0, vh * 0.7], [140, vh * 0.7 - 220]]); await untouched('short list: a long flick');
  await stroke(page, x, [[0, vh * 0.7], [200, vh * 0.7 - 110]], { hz: 20 }); await untouched('short list: a coarse fidget');
  await stroke(page, x, [[0, vh * 0.7], [350, vh * 0.7 - 140], [520, vh * 0.7 - 140]], { slowing: true }); await swept('short list: a pull that settles', [6, 0, 0, 0]);
};

// 2c. Letting go of an armed pull with the Done section open. The done rows leave in a wave while the list closes
//     up as one piece; the screen is never bare; and the pill has stepped out before the toast comes in.
const sweepLeaves = async page => {
  const x = 195, vh = page.viewportSize().height, low = vh - 90;
  const watch = () => page.evaluate(() => {
    window.__frames = null;
    document.addEventListener('quiet:push', function heard(e) {
      if (e.detail.stage !== 'sweep') return;
      document.removeEventListener('quiet:push', heard);
      const frames = [], began = performance.now(), box = document.getElementById('scroller').getBoundingClientRect();
      const tick = () => {
        const onShow = node => { const at = node.getBoundingClientRect(); return at.bottom > box.top + 4 && at.top < box.bottom - 4 && at.left < box.right - 24 && +getComputedStyle(node).opacity > 0.12; };
        const toast = document.getElementById('toast'), content = document.getElementById('content');
        frames.push({ at: Math.round(performance.now() - began), top: content.getBoundingClientRect().top,
          pill: +getComputedStyle(document.getElementById('push')).opacity, toast: toast.hidden ? 0 : +getComputedStyle(toast).opacity,
          leaving: document.querySelectorAll('.swept-away .row').length, open: [...document.querySelectorAll('#open .row')].filter(onShow).length, rows: [...document.querySelectorAll('#open .row, .swept-away .row')].filter(onShow).length,
          glides: content.getAnimations().length, rowMoves: [...document.querySelectorAll('#open .row')].filter(node => node.getAnimations().length).length, done: document.querySelectorAll('#done .row').length });
        if (performance.now() - began < 700) requestAnimationFrame(tick); else window.__frames = frames;
      };
      tick();
    });
  });
  await page.tap('#done-toggle'); await page.waitForTimeout(250);
  await page.evaluate(() => { const s = document.getElementById('scroller'); s.scrollTop = s.scrollHeight; }); await page.waitForTimeout(200);
  assert.equal(await page.locator('#open .row').evaluateAll((rows, box) => rows.filter(row => row.getBoundingClientRect().bottom > box.y + 8).length, await page.locator('#scroller').boundingBox()), 0, 'the done rows fill the screen: no open task is in view before the sweep');
  await watch();
  const f = await hand(page);
  await f.down({ x, y: low }); await f.to({ x, y: low - 170 }, 14); await page.waitForTimeout(300);
  await f.up(900);
  const frames = await page.evaluate(() => window.__frames);
  assert.ok(frames && frames.length > 20, 'the release was watched frame by frame');
  const redrawn = frames.findIndex(frame => frame.done === 0);
  assert.ok(redrawn >= 1 && frames[redrawn].at <= 120, `the pill answers first; the list is redrawn a couple of frames on (${frames[redrawn]?.at}ms)`);
  const after = frames.slice(redrawn), busy = after.filter(frame => frame.at < 480);
  assert.ok(after[0].leaving >= 3, `the done rows on show are still there, leaving (${after[0].leaving})`);
  for (const frame of busy) assert.ok(frame.rows >= 1, `never a bare screen: ${JSON.stringify(frame)}`);
  assert.ok(busy.some(frame => frame.open >= 1 && frame.leaving >= 1), 'the open tasks arrive while the done ones are still leaving');
  assert.ok(after.every(frame => frame.rowMoves === 0), 'no task is moved on its own: the list closes up as one piece');
  assert.ok(after[0].glides === 1, 'in one glide');
  for (let i = 1; i < after.length; i++) assert.ok(after[i].top >= after[i - 1].top - 0.5, `and only ever downward (${after[i - 1].top} then ${after[i].top} at ${after[i].at}ms)`);
  assert.ok(after.at(-1).top - after[0].top > 120, `a long way: ${Math.round(after.at(-1).top - after[0].top)}px`);
  assert.equal(after.at(-1).leaving, 0, 'the leaving rows are gone at the end');
  // the pill and the toast share a spot: never both on show at once
  for (const frame of frames) assert.ok(frame.pill < 0.25 || frame.toast < 0.25, `the pill has stepped out before the toast comes in: ${JSON.stringify(frame)}`);
  assert.ok(frames[0].pill > 0.5 && frames.at(-1).toast > 0.95);
  assert.equal(await page.locator('.swept-away').count(), 0);
  assert.deepEqual(await page.evaluate(() => [document.getElementById('content').style.transform, document.getElementById('content').getAnimations().length, document.getElementById('list').className]), ['', 0, 'pane']);
  assert.deepEqual(await doneCounts(page), [0, 3, 0, 0]);
  // the Sweep button does the same thing the same way
  await page.tap('#toast-undo'); await page.waitForTimeout(500);
  await page.evaluate(() => { const s = document.getElementById('scroller'); s.scrollTop = s.scrollHeight; }); await page.waitForTimeout(200);
  await page.evaluate(() => {
    const content = document.getElementById('content'), top = () => content.getBoundingClientRect().top;
    document.addEventListener('click', () => { window.__button = { before: top() }; }, { capture: true, once: true });
    document.addEventListener('quiet:sweep', () => Object.assign(window.__button, { begins: top(), leaving: document.querySelectorAll('.swept-away .row').length, glides: content.getAnimations().length, rowMoves: [...document.querySelectorAll('#open .row')].filter(node => node.getAnimations().length).length }), { once: true });
  });
  await page.tap('#clear-done');
  await page.waitForTimeout(900);
  const button = await page.evaluate(() => ({ ...window.__button, rests: document.getElementById('content').getBoundingClientRect().top }));
  assert.deepEqual([button.leaving >= 3, button.glides, button.rowMoves], [true, 1, 0], `the button: the done rows leave the same way, and the list closes up as one piece (${JSON.stringify(button)})`);
  assert.ok(Math.abs(button.begins - button.before) <= 1 && button.rests - button.before > 60, `starting from where it was and gliding to its new end (${JSON.stringify(button)})`);
  assert.equal(await page.locator('.swept-away').count(), 0);
  assert.deepEqual(await doneCounts(page), [0, 3, 0, 0]);
  await layoutChecks(page);
};

// 2d. The third of a second in which a list is still arriving: a tap goes through to it, a swipe on one of its
//     tasks is not a page turn, a nudge is not a flick; and words waiting in the field travel with the lists.
const pagingSettle = async page => {
  const y = 150, title = () => page.textContent('#title');
  const flickOn = async () => { const f = await hand(page); await f.down({ x: 330, y }); await f.to({ x: 150, y }, 4); await f.up(0); };
  const first = () => page.tap('#pager button:nth-child(1)').then(() => page.waitForTimeout(800));
  const onItsWay = async () => assert.equal(await page.locator('.pane.ghost').count(), 1, 'the list is still arriving');
  // a tap on + while the list is still gliding in: it lands, and the field is ready
  await flickOn(); await page.waitForTimeout(110); await onItsWay();
  await page.touchscreen.tap(355, 30); await page.waitForTimeout(60);
  assert.deepEqual([await title(), await page.evaluate(() => document.activeElement.id), await page.locator('.pane.ghost').count()], ['Sample short', 'thought', 0], 'the tap on + went through to the list that was arriving');
  await page.evaluate(() => document.activeElement.blur()); await page.waitForTimeout(500);
  // a tap on Back
  await first();
  await flickOn(); await page.waitForTimeout(110); await onItsWay();
  await page.touchscreen.tap(30, 30); await page.waitForTimeout(700);
  assert.equal(await page.getAttribute('#app', 'data-view'), 'home', 'the tap on Back went through');
  await page.tap('#lists .tile-row:nth-child(1) .tile-open'); await page.waitForTimeout(700);
  // a tap on a task's circle, aimed where it is seen
  await flickOn(); await page.waitForTimeout(140); await onItsWay();
  const circle = await page.evaluate(() => { const g = document.querySelector('.pane.ghost .row .check').getBoundingClientRect(); return { x: g.left + g.width / 2, y: g.top + g.height / 2 }; });
  await page.touchscreen.tap(circle.x, circle.y); await page.waitForTimeout(900);
  assert.deepEqual([await title(), await doneCounts(page)], ['Sample short', [6, 4, 0, 0]], 'the tap on a task of the arriving list completed that task');
  await page.tap('#toast-undo').catch(() => {}); await page.waitForTimeout(400);
  // a swipe on one of the arriving list's tasks is not a page turn (it used to send the app back a list)
  await first();
  await flickOn(); await page.waitForTimeout(110); await onItsWay();
  const row = await page.evaluate(() => { const g = document.querySelector('.pane.ghost .row').getBoundingClientRect(); return { x: 120, y: g.top + g.height / 2 }; });
  let f = await hand(page);
  await f.down(row); await f.to({ x: 300, y: row.y }, 6); await f.up(0);
  await page.waitForTimeout(1000);
  assert.equal(await title(), 'Sample short', 'still on the list that was arriving');
  // off a task, a slow nudge during the slide is not a flick: nothing more is turned
  await first();
  await flickOn(); await page.waitForTimeout(40);
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 300, y }] });
  for (let i = 1; i <= 5; i++) { await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: 300 - i * 9, y }] }); await page.waitForTimeout(40); }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await cdp.detach();
  await page.waitForTimeout(1000);
  assert.equal(await title(), 'Sample short', 'a 45px nudge while the list arrives turns no further page');
  // ...while a real flick there still counts
  await first();
  await flickOn(); await flickOn();
  await page.waitForTimeout(1200);
  assert.match(await title(), /^Sample nothing done/);
  assert.equal(await page.locator('.pane.ghost').count(), 0);
  // words typed but not yet added stay in the field from list to list: the list travelling in shows them too, with Add and the date read from them
  await first();
  await page.fill('#thought', 'Sample call back friday 3pm'); await page.evaluate(() => document.activeElement.blur()); await page.waitForTimeout(400);
  assert.equal(await page.isVisible('#thought-when'), true);
  f = await hand(page);
  await f.down({ x: 330, y: 110 }); await f.to({ x: 40, y: 110 }, 14); await page.waitForTimeout(250);
  const part = pane => page.evaluate(sel => {
    const root = document.querySelector(sel), frame = root.getBoundingClientRect(), scale = frame.width / root.offsetWidth;
    const at = name => { const node = root.querySelector(name); if (!node || node.hidden) return null; const r = node.getBoundingClientRect(), look = getComputedStyle(node); return { left: Math.round((r.left - frame.left) / scale), top: Math.round((r.top - frame.top) / scale), width: Math.round(r.width / scale), seen: look.visibility === 'visible' && +look.opacity > 0.9 }; };
    return { words: root.querySelector('.capture input').value, add: at('.add-btn'), chip: at('.when-chip'), date: root.querySelector('.when-chip:not([hidden]) .when-text')?.textContent ?? null, row: at('.row') };
  }, pane);
  const travelling = await part('.pane.ghost');
  await f.up();
  assert.equal(await title(), 'Sample short');
  const landed = await part('#list');
  assert.deepEqual([travelling.words, travelling.add.seen, travelling.date], ['Sample call back friday 3pm', true, landed.date], 'the travelling list carries the unsent words, the Add button and the date chip');
  assert.ok(landed.date, 'the date chip is still there after landing');
  for (const name of ['add', 'chip', 'row']) for (const side of ['left', 'top', 'width']) assert.ok(Math.abs(travelling[name][side] - landed[name][side]) <= 1, `${name} ${side}: ${travelling[name][side]} travelling, ${landed[name][side]} landed`);
};

// 3. Swiping a list on the Lists screen: two stops to the left (sweep, then delete), one to the right (add).
const listSwipeStops = async page => {
  await page.tap('#back'); await page.waitForTimeout(600);
  await page.evaluate(() => { window.__buzz = []; navigator.vibrate = pattern => { window.__buzz.push(pattern); return true; }; });
  const buzzes = () => page.evaluate(() => window.__buzz.splice(0));
  const state = n => page.evaluate(n => {
    const row = document.querySelector(`#lists .tile-row:nth-child(${n})`), card = row.querySelector('.tile');
    const shown = [...row.querySelectorAll('.act')].filter(a => +getComputedStyle(a).opacity > 0.5);
    return { swipe: row.dataset.swipe ?? '', zone: row.dataset.zone ?? '', armed: row.hasAttribute('data-armed'), x: Math.round(card.getBoundingClientRect().left - row.getBoundingClientRect().left),
      mark: shown.map(a => a.className.replace('act for-', '')).join(','), words: shown.filter(a => +getComputedStyle(a.querySelector('b')).opacity > 0.5).map(a => a.textContent).join(','), paint: getComputedStyle(row).backgroundColor };
  }, n);
  const tile = async n => center(page, `#lists .tile-row:nth-child(${n}) .tile-open`);
  const width = (await page.locator('#lists .tile-row:nth-child(1)').boundingBox()).width, near = Math.min(96, width * 0.3), far = Math.min(240, width * 0.62);
  let t = await tile(1);
  await cues(page);
  // on the way: the card is under the finger, the strip is quiet, the mark says where this is heading
  let f = await hand(page);
  await f.down(t); await f.to({ x: t.x - 60, y: t.y }, 8); await page.waitForTimeout(250);
  let s = await state(1);
  assert.equal(s.x, -60, 'under the finger, 1:1');
  assert.deepEqual([s.swipe, s.zone, s.armed, s.words], ['delete', '', false, '']);
  const quiet = s.paint;
  assert.deepEqual(await buzzes(), []);
  // the first stop catches the card: gold, the sweep mark and what it will do; one tick
  await f.to({ x: t.x - near - 14, y: t.y }, 8); await page.waitForTimeout(450);
  s = await state(1);
  assert.deepEqual([s.zone, s.armed, s.mark, s.words], ['sweep', false, 'sweep', 'Sweep 6 done']);
  assert.ok(s.x <= -(near + 26), `the card is drawn on to the stop, ahead of the finger (${s.x})`);
  assert.notEqual(s.paint, quiet, 'the strip takes the stop\'s colour');
  assert.deepEqual(await buzzes(), [6]);
  assert.deepEqual((await cues(page)).filter(c => /^(tick|arm)/.test(c)), ['arm'], 'a stop is armed: the arming tick, once');
  const held = s.x;
  await f.to({ x: t.x - near - 74, y: t.y }, 8); await page.waitForTimeout(450);
  s = await state(1);
  assert.equal(s.zone, 'sweep');
  assert.ok(held - s.x > 8 && held - s.x < 30, `and holds there, giving only a little (${held - s.x}px for 60px of finger)`);
  assert.deepEqual(await buzzes(), []);
  // carried on: the far stop, red, the bin and its words; another tick
  await f.to({ x: t.x - far - 20, y: t.y }, 10); await page.waitForTimeout(450);
  s = await state(1);
  assert.deepEqual([s.zone, s.armed, s.mark, s.words], ['', true, 'delete', 'Delete list']);
  assert.ok(s.x <= -(far + 26), `the card jumps on to the far stop (${s.x})`);
  assert.deepEqual(await buzzes(), [10], 'the delete stop arms: the firmer knock');
  // and back to the first stop
  await f.to({ x: t.x - far + 40, y: t.y }, 8); await page.waitForTimeout(450);
  s = await state(1);
  assert.deepEqual([s.zone, s.armed, s.words], ['sweep', false, 'Sweep 6 done']);
  assert.deepEqual(await buzzes(), [6]);
  // let go there: swept, no questions. The row is kept as it was let go: its card closes over the same gold strip
  // and words, frame after frame (the screen is redrawn underneath, and none of that may show), then all is as it began
  const gold = s.paint;
  await page.evaluate(() => {
    const row = document.querySelector('#lists .tile-row:nth-child(1)');
    row.dataset.kept = '';
    document.addEventListener('quiet:sweep', () => {
      const frames = window.__frames = [], began = performance.now();
      const tick = () => {
        const now = document.querySelector('#lists .tile-row:nth-child(1)'), card = now.querySelector('.tile'), words = now.querySelector('.for-sweep');
        frames.push({ x: card.getBoundingClientRect().left - now.getBoundingClientRect().left, kept: 'kept' in now.dataset, paint: getComputedStyle(now).backgroundColor, words: words.textContent, seen: +getComputedStyle(words).opacity, count: now.querySelector('.tile-count').textContent });
        if (performance.now() - began < 420) requestAnimationFrame(tick);
      };
      tick();
    }, { once: true });
  });
  await f.up(0);
  await page.waitForTimeout(60);
  s = await state(1);
  assert.ok(s.x < -40, `the card is still closing from where it was let go (${s.x})`);
  assert.deepEqual([s.zone, s.words, s.paint], ['sweep', 'Sweep 6 done', gold]);
  await page.waitForTimeout(700);
  const closing = (await page.evaluate(() => window.__frames)).filter(frame => frame.x < -3);
  assert.ok(closing.length >= 6, `the close was watched (${closing.length} frames with the strip on show)`);
  for (const frame of closing) assert.deepEqual([frame.kept, frame.paint, frame.words, frame.seen > 0.9], [true, gold, 'Sweep 6 done', true], `while the strip shows it is the same gold strip with the same words: ${JSON.stringify(frame)}`);
  for (let i = 1; i < closing.length; i++) assert.ok(closing[i].x >= closing[i - 1].x - 0.5, 'the card only closes');
  assert.ok(closing.every(frame => !/done/.test(frame.count)), `the card already shows the new count as it closes (${closing[0].count})`);
  assert.deepEqual(await state(1), { swipe: '', zone: '', armed: false, x: 0, mark: '', words: '', paint: 'rgba(0, 0, 0, 0)' });
  assert.equal(await page.isVisible('#confirm-dialog'), false);
  assert.deepEqual(await doneCounts(page), [0, 3, 0, 0]);
  assert.match(await page.textContent('#toast-text'), /^Swept 6 done tasks$/);
  await page.tap('#toast-undo'); await page.waitForTimeout(500);
  // a second finger landing while the card is held at a stop calls the swipe off: lifting then does nothing
  t = await tile(1);
  f = await hand(page);
  await f.down(t); await f.to({ x: t.x - near - 30, y: t.y }, 8); await page.waitForTimeout(300);
  assert.equal((await state(1)).zone, 'sweep');
  await f.second({ x: t.x - 40, y: t.y + 260 });
  assert.equal((await state(1)).zone, '', 'the stop lets go the moment the second finger lands');
  await f.lift();
  assert.deepEqual(await state(1), { swipe: '', zone: '', armed: false, x: 0, mark: '', words: '', paint: 'rgba(0, 0, 0, 0)' });
  assert.deepEqual(await doneCounts(page), [6, 3, 0, 0], 'nothing was swept');
  assert.equal(await page.isVisible('#toast'), false);
  assert.equal(await page.isVisible('#confirm-dialog'), false);
  // the touch is taken away at a stop: nothing happens, nothing is left behind
  t = await tile(1);
  f = await hand(page);
  await f.down(t); await f.to({ x: t.x - near - 30, y: t.y }, 8);
  assert.equal((await state(1)).zone, 'sweep');
  await f.cancel();
  assert.deepEqual(await state(1), { swipe: '', zone: '', armed: false, x: 0, mark: '', words: '', paint: 'rgba(0, 0, 0, 0)' });
  assert.deepEqual(await doneCounts(page), [6, 3, 0, 0]);
  // nothing done on a list: its only stop to the left is delete, which still asks
  t = await tile(3);
  f = await hand(page);
  await f.down(t); await f.to({ x: t.x - 50, y: t.y }, 6); await page.waitForTimeout(250);
  assert.equal((await state(3)).mark, 'delete');
  await f.to({ x: t.x - near - 20, y: t.y }, 6); await page.waitForTimeout(400);
  s = await state(3);
  assert.deepEqual([s.armed, s.words], [true, 'Delete list']);
  await f.up();
  assert.equal(await page.isVisible('#confirm-dialog'), true);
  await page.tap('#confirm-no'); await page.waitForTimeout(300);
  // to the right: one stop, add a task
  f = await hand(page);
  await f.down(t); await f.to({ x: t.x + near + 20, y: t.y }, 8); await page.waitForTimeout(400);
  s = await state(3);
  assert.deepEqual([s.swipe, s.armed, s.mark, s.words], ['complete', true, 'add', 'Add a task']);
  assert.ok(s.x >= near + 26);
  await f.up();
  assert.equal(await page.isVisible('#quick-dialog'), true);
  await page.tap('#quick-done'); await page.waitForTimeout(300);
  await layoutChecks(page);
};
// 4. Everything sweeping draws keeps its contrast: the pill (idle and armed), the Sweep button, and the three swipe stops.
const sweepContrast = async page => {
  const low = page.viewportSize().height - 90, x = 195, worst = [];
  const note = (where, list) => { assert.ok(list.length, `${where}: something was measured`); for (const t of list) worst.push({ where: `${where} ${t.name}`, ratio: t.worst }); };
  await page.evaluate(() => { document.getElementById('push').style.pointerEvents = 'auto'; });      // (so the measuring can tell nothing is drawn over it)
  for (const theme of ['jewel', 'noir', 'neon', 'aurora', 'sunset', 'light']) {
    for (const [surface, glass] of [['solid', 0], ['glass', 100]]) {
      await setSurface(page, surface, glass, theme);
      const tag = `${theme}/${surface}`;
      await page.evaluate(() => { const s = document.getElementById('scroller'); s.scrollTop = s.scrollHeight; }); await page.waitForTimeout(200);
      note(tag, await renderedContrast(page, '#clear-done'));
      let f = await hand(page);
      await f.down({ x, y: low }); await f.to({ x, y: low - 62 }, 8); await page.waitForTimeout(350);
      note(tag + ' idle pill', await renderedContrast(page, '#push-pull, .push-icon'));
      await f.to({ x, y: low - 190 }, 8); await page.waitForTimeout(450);
      note(tag + ' armed pill', await renderedContrast(page, '#push-go, .push-icon'));
      await f.cancel();
      await page.tap('#back'); await page.waitForTimeout(600);
      await settled(page);
      const t = await center(page, '#lists .tile-row:nth-child(1) .tile-open');
      f = await hand(page);
      await f.down(t); await f.to({ x: t.x - 125, y: t.y }, 8); await page.waitForTimeout(450);
      note(tag + ' sweep stop', await renderedContrast(page, '#lists .tile-row:nth-child(1) .for-sweep'));
      await f.to({ x: t.x - 270, y: t.y }, 8); await page.waitForTimeout(450);
      note(tag + ' delete stop', await renderedContrast(page, '#lists .tile-row:nth-child(1) .for-delete'));
      await f.to({ x: t.x + 130, y: t.y }, 10); await page.waitForTimeout(450);
      note(tag + ' add stop', await renderedContrast(page, '#lists .tile-row:nth-child(1) .for-add'));
      await f.cancel();
      await page.tap('#lists .tile-row:nth-child(1) .tile-open'); await page.waitForTimeout(600);
    }
  }
  worst.sort((a, b) => a.ratio - b.ratio);
  console.log(`   sweep surfaces, lowest contrast: ${worst[0].where} ${worst[0].ratio.toFixed(2)} (${worst.length} measured)`);
  assert.deepEqual(worst.filter(w => w.ratio < 4.5).map(w => `${w.where} ${w.ratio.toFixed(2)}`), [], 'text and marks are at least 4.5:1 against the pixels really behind them');
  assert.deepEqual(await doneCounts(page), [6, 3, 0, 0], 'measuring swept nothing');
};
// The keyboard twins on the Lists screen, and typing a new name there is only typing.
const listKeys = async page => {
  await page.focus('#lists .tile-row:nth-child(1) .tile-open');
  await page.keyboard.press('s'); await page.waitForTimeout(300);
  assert.deepEqual(await doneCounts(page), [0, 3, 0, 0], 'S sweeps the focused list');
  assert.match(await page.textContent('#toast-text'), /^Swept 6 done tasks$/);
  await page.click('#toast-undo'); await page.waitForTimeout(300);
  await page.dblclick('#lists .tile-row:nth-child(2) .tile-name'); await page.waitForTimeout(200);
  assert.equal(await page.locator('#lists .rename-field').count(), 1);
  await page.keyboard.press('End'); await page.keyboard.press('Backspace'); await page.keyboard.type('s+'); await page.waitForTimeout(200);
  assert.equal(await page.isVisible('#confirm-dialog') || await page.isVisible('#quick-dialog'), false, 'Backspace, S and + in the name field are only keys');
  assert.deepEqual(await doneCounts(page), [6, 3, 0, 0]);
  await page.keyboard.press('Enter'); await page.waitForTimeout(300);
  assert.equal(await page.textContent('#lists .tile-row:nth-child(2) .tile-name'), 'Sample shors+');
};

/* ---------- accounts and store readiness: recovery code, password, sign out everywhere, deletion, the public pages ---------- */
const storeAccount = async page => {
  const name = 'store-sample', first = 'correct horse battery staple', second = 'a second sample passphrase', third = 'third time is the charm';
  const cookieFor = async password => {            // another device signing in, straight at the server
    const res = await fetch(base + '/api/login', { method: 'POST', headers: { 'content-type': 'application/json', 'x-quiet': '1' }, body: JSON.stringify({ username: name, password }) });
    return res.status === 200 ? res.headers.getSetCookie()[0].split(';')[0] : null;
  };
  const stateWith = async cookie => (await fetch(base + '/api/state', { headers: { cookie } })).status;
  const openJob = async id => { await page.evaluate(i => document.getElementById(i).scrollIntoView({ block: 'center' }), id); await page.tap('#' + id); await page.waitForSelector('#account-dialog[open]'); await page.waitForTimeout(450); };
  const jobError = () => page.textContent('#acct-error');
  const rows = table => e2e.db.all(`SELECT * FROM ${table}`);

  // local lists first, with something to recognise them by
  await addThought(page, 'Kept through it all');
  await page.tap('#back'); await page.waitForTimeout(400);
  await page.tap('#open-settings'); await page.waitForTimeout(450);
  // About sits at the very end: version, Privacy, Support; "Delete account" only once signed in
  await page.evaluate(() => { const b = document.getElementById('settings-body'); b.scrollTop = b.scrollHeight; });
  assert.ok(await inView(page, '#about-support'));
  assert.match(await page.textContent('#about-version'), /^\d+\.\d+\.\d+$/);
  assert.deepEqual(await page.$$eval('#about-links a', links => links.filter(a => !a.hidden).map(a => [a.textContent, a.getAttribute('href')])), [['Privacy', 'privacy.html?from=settings'], ['Support', 'support.html?from=settings']]);
  assert.equal(await page.evaluate(() => document.querySelector('#settings-body > :last-child').id), 'about', 'About is the last thing in Settings');

  // when the server says sign-up is open to everyone, the form asks for no setup code (the server's answer is stood in for here)
  await closeSettings(page);
  await page.route('**/api/session', async route => { const real = await route.fetch(); await route.fulfill({ response: real, json: { ...(await real.json()), signupOpen: true, signup: 'open' } }); });
  await page.tap('#open-settings'); await page.waitForTimeout(600);
  await page.evaluate(() => document.getElementById('account').scrollIntoView());
  await page.click('#signup-toggle');
  assert.equal(await page.isVisible('#login-setup'), false, 'no setup code field');
  assert.match(await page.textContent('#signup-hint'), /at least 12 characters\. No email needed/);
  assert.equal(await page.isVisible('#signup-hint'), true);
  assert.equal(await page.textContent('#signup-toggle'), 'Sign in instead');
  const actions = await page.$$eval('#login-form .dialog-actions button', buttons => buttons.map(b => Math.round(b.getBoundingClientRect().height)));
  assert.ok(actions.every(h => h <= 56), `the two buttons each stay on one line (${actions})`);
  await page.click('#signup-toggle');
  await page.unroute('**/api/session');
  await closeSettings(page);
  await page.tap('#open-settings'); await page.waitForTimeout(600);

  // create the account: no "Forgot password?" while signing up, and the recovery code is shown once
  await page.evaluate(() => document.getElementById('account').scrollIntoView());
  assert.equal(await page.isVisible('#forgot-open'), true);
  await page.click('#signup-toggle');
  assert.equal(await page.isVisible('#forgot-open'), false);
  assert.equal(await page.isVisible('#login-setup'), true, 'this server asks for its setup code');
  await page.fill('#login-name', name); await page.fill('#login-password', first); await page.fill('#login-setup', SETUP);
  await page.click('#login-submit');
  await page.waitForSelector('#account-dialog[open] #acct-code:not([hidden])'); await page.waitForTimeout(500);
  assert.equal(await page.textContent('#acct-title'), 'Your recovery code');
  const code1 = (await page.$$eval('#acct-code span', spans => spans.map(s => s.textContent))).join('-');
  assert.match(code1, /^[A-HJKMNP-TV-Z2-9]{5}(-[A-HJKMNP-TV-Z2-9]{5}){3}$/);
  assert.equal(await page.isVisible('#acct-cancel'), false);
  assert.equal(await page.isVisible('#acct-close'), false);
  await page.touchscreen.tap(30, 30); await page.waitForTimeout(350);
  assert.equal(await isOpen(page, 'account-dialog'), true, 'a stray tap outside does not lose the code');
  const sheet = await page.locator('#account-dialog').boundingBox();
  assert.ok(sheet.y >= 0 && sheet.y + sheet.height <= 844 + 1, 'the sheet fits the screen');
  for (const id of ['acct-copy', 'acct-submit']) { const box = await page.locator('#' + id).boundingBox(); assert.ok(box.height >= 44 && box.width >= 44, `${id} is a full-size target`); }
  await page.tap('#acct-copy'); await page.waitForTimeout(200);
  assert.equal(await page.evaluate(() => navigator.clipboard.readText()), code1, 'Copy puts the whole code on the clipboard');
  assert.equal(await page.textContent('#acct-copy'), 'Copied');
  await page.tap('#acct-submit'); await page.waitForTimeout(450);
  assert.equal(await isOpen(page, 'account-dialog'), false);
  assert.equal(await page.evaluate(code => document.documentElement.innerHTML.includes(code.slice(0, 5)), code1), false, 'and it is not left in the page afterwards');
  // this browser's own lists are offered, copied, and so belong to the account too
  await page.waitForSelector('#migrate:not([hidden])');
  await page.click('#migrate-yes'); await page.waitForTimeout(500);
  assert.deepEqual(await titles(page), ['Brain dump', 'Brain dump', 'Weekend', 'Someday', 'Gift ideas']);

  // signed in: one tidy group, and About gains "Delete account"
  assert.deepEqual(await page.$$eval('#account-in .manage button', buttons => buttons.map(b => b.textContent)), ['Change password', 'Recovery code', 'Sign out on this device', 'Sign out everywhere', 'Delete account…']);
  for (const box of await page.$$eval('#account-in .manage button', buttons => buttons.map(b => b.getBoundingClientRect().height))) assert.ok(box >= 44);
  assert.equal(await page.isVisible('#about-delete'), true);
  assert.equal(await page.getAttribute('#about-delete', 'href'), 'delete-account.html?from=settings');

  // change password: mistakes are explained in the sheet; success signs other devices out and keeps this one
  const tablet = await cookieFor(first);
  assert.equal(await stateWith(tablet), 200);
  await openJob('account-password');
  assert.equal(await page.evaluate(() => document.activeElement.id), 'acct-current', 'ready to type');
  await page.fill('#acct-current', 'not the password'); await page.fill('#acct-next', second);
  await page.tap('#acct-submit'); await page.waitForTimeout(400);
  assert.match(await jobError(), /not your current password/);
  await page.fill('#acct-current', first); await page.fill('#acct-next', 'too short');
  await page.tap('#acct-submit'); await page.waitForTimeout(200);
  assert.match(await jobError(), /at least 12 characters/);
  assert.equal(await stateWith(tablet), 200, 'nothing has changed yet');
  await page.fill('#acct-next', second);
  await page.tap('#acct-submit');
  await waitFor(async () => !(await isOpen(page, 'account-dialog')), 'the sheet closes when the password is changed');
  assert.match(await page.textContent('#settings-status'), /Password changed/);
  assert.equal(await stateWith(tablet), 401, 'the other device is signed out');
  assert.equal(await cookieFor(first), null, 'the old password no longer signs in');
  assert.equal(await page.isVisible('#account-in'), true, 'this device stays signed in');

  // every word added for accounts keeps its contrast: six themes, solid and fully frosted, measured from the pixels
  const lowest = { ratio: 99, where: '' };
  const measure = async (label, selector, atLeast) => {
    const found = await renderedContrast(page, selector);
    assert.ok(found.length >= atLeast, `${label}: measured ${found.length} of at least ${atLeast} pieces of text`);
    for (const t of found) if (t.worst < lowest.ratio) Object.assign(lowest, { ratio: t.worst, where: `${label} ${t.name}` });
    return found.filter(t => t.worst < 4.5).map(t => `${label} ${t.name} ${t.worst.toFixed(2)}`);
  };
  const faint = [];
  for (const theme of ['jewel', 'noir', 'neon', 'aurora', 'sunset', 'light']) {
    for (const [surface, glass] of [['solid', 0], ['glass', 100]]) {
      await setSurface(page, surface, glass, theme); await page.waitForTimeout(150);
      const at = `${theme} ${surface}`;
      await page.evaluate(() => document.getElementById('manage-title').scrollIntoView({ block: 'start' })); await page.waitForTimeout(80);
      faint.push(...await measure(`${at} manage`, '#manage-title, #account-in .manage button', 6));
      await page.evaluate(() => { const b = document.getElementById('settings-body'); b.scrollTop = b.scrollHeight; }); await page.waitForTimeout(80);
      faint.push(...await measure(`${at} about`, '#about-title, #about-links a, .about-version', 5));
      await openJob('account-password');
      await page.tap('#acct-submit'); await page.waitForTimeout(150);            // nothing typed: explained in the sheet, no request made
      assert.match(await jobError(), /Type your current password/);
      faint.push(...await measure(`${at} password sheet`, '#acct-title, #acct-lead, #acct-form label, #acct-next-show, #acct-next-hint, #acct-error, #acct-cancel, #acct-submit', 8));
      await page.evaluate(() => document.getElementById('account-dialog').close()); await page.waitForTimeout(260);
      await openJob('account-delete');
      await page.fill('#acct-current', 'x'); await page.evaluate(() => document.activeElement.blur()); await page.waitForTimeout(260);     // the button finishes waking up
      faint.push(...await measure(`${at} delete sheet`, '#acct-title, #acct-lead, #acct-erased li, #acct-kept, #acct-form label, #acct-cancel, #acct-submit', 11));
      await page.evaluate(() => document.getElementById('account-dialog').close()); await page.waitForTimeout(260);
      await openJob('account-recovery');
      await page.fill('#acct-current', second); await page.tap('#acct-submit');
      await page.waitForSelector('#acct-code:not([hidden])'); await page.waitForTimeout(200);
      faint.push(...await measure(`${at} code sheet`, '#acct-title, #acct-lead, #acct-code span, #acct-copy, #acct-submit', 8));
      await page.tap('#acct-submit'); await page.waitForTimeout(260);
    }
  }
  assert.deepEqual(faint, [], 'text contrast of at least 4.5:1 everywhere');
  results.push(['  ', `account screens, lowest text contrast: ${lowest.where} ${lowest.ratio.toFixed(2)}`]);
  await setSurface(page, 'solid', 0, 'jewel'); await page.waitForTimeout(150);

  // a new recovery code replaces the first
  await openJob('account-recovery');
  await page.fill('#acct-current', second);
  await page.tap('#acct-submit');
  await page.waitForSelector('#acct-code:not([hidden])'); await page.waitForTimeout(300);
  const code2 = (await page.$$eval('#acct-code span', spans => spans.map(s => s.textContent))).join('-');
  assert.notEqual(code2, code1);
  await page.tap('#acct-submit'); await page.waitForTimeout(400);

  // sign out everywhere: says it includes this device, then does it
  const laptop = await cookieFor(second);
  await openJob('account-signout-all');
  assert.match(await page.textContent('#acct-lead'), /including this one/);
  await page.tap('#acct-submit');
  await page.waitForSelector('#login-form:not([hidden])');
  assert.equal(await stateWith(laptop), 401);
  assert.equal((await e2e.db.all('SELECT 1 FROM sessions s JOIN users u ON u.id = s.user_id WHERE u.username = ?', name)).length, 0, 'no session is left on the server');
  assert.equal(await page.evaluate(() => localStorage.getItem('quiet-list-account')), null);
  assert.deepEqual(await titles(page), ['Brain dump', 'Weekend', 'Someday', 'Gift ideas'], 'this browser\'s own lists are back, as after any sign-out');

  // forgot password: the first code is dead, the current one sets a new password and signs in
  await page.evaluate(() => document.getElementById('account').scrollIntoView());
  await page.fill('#login-name', name);
  await page.tap('#forgot-open'); await page.waitForSelector('#account-dialog[open]'); await page.waitForTimeout(450);
  assert.equal(await page.inputValue('#acct-user'), name, 'the username typed in the sign-in form is carried over');
  assert.equal(await page.evaluate(() => document.activeElement.id), 'acct-code-in');
  await page.fill('#acct-code-in', code1); await page.fill('#acct-next', third);
  await page.tap('#acct-submit'); await page.waitForTimeout(400);
  assert.match(await jobError(), /do not match/);
  await page.fill('#acct-code-in', code2.toLowerCase().replaceAll('-', ' '));
  await page.tap('#acct-submit');
  await page.waitForSelector('#acct-code:not([hidden])'); await page.waitForTimeout(300);
  assert.match(await page.textContent('#acct-lead'), /signed in with your new password/);
  const code3 = (await page.$$eval('#acct-code span', spans => spans.map(s => s.textContent))).join('-');
  assert.ok(code3 !== code2 && /^[A-HJKMNP-TV-Z2-9-]{23}$/.test(code3), 'a fresh code replaces the used one');
  await page.tap('#acct-submit'); await page.waitForTimeout(400);
  await page.waitForSelector('#account-in:not([hidden])');
  assert.equal(await cookieFor(second), null);
  assert.notEqual(await cookieFor(third), null);
  await closeSettings(page);
  await waitFor(async () => (await titles(page)).length === 5, 'the account\'s lists are back');

  // something made while signed in, so the kept copy can be told from the old local lists
  await page.tap('#lists .tile-row:nth-child(1) .tile-open'); await page.waitForTimeout(450);
  await addThought(page, 'Added while signed in');
  await page.tap('#back'); await page.waitForTimeout(400);
  await waitFor(async () => /Synced to your account/.test(await page.textContent('#sync-line')), 'synced');
  const userId = (await e2e.db.get('SELECT id FROM users WHERE username = ?', name)).id;
  assert.ok((await rows('docs')).some(r => r.user_id === userId && r.json.includes('Added while signed in')));

  // delete the account: plain words, a disabled button until the password is typed, a wrong password changes nothing
  await page.tap('#open-settings'); await page.waitForTimeout(450);
  await openJob('account-delete');
  const words = await page.textContent('#acct-body');
  for (const said of [/for good/, /cannot be undone/, /username, password and recovery code/, /synced lists/, /Sharing/, /Reminders/, /Assistant connections/, /stay on this device as a local copy/]) assert.match(words, said);
  assert.equal(await page.isDisabled('#acct-submit'), true, 'nothing to press until a password is typed');
  assert.match(await page.getAttribute('#acct-submit', 'class'), /danger/);
  await page.fill('#acct-current', 'not the password');
  assert.equal(await page.isDisabled('#acct-submit'), false);
  await page.tap('#acct-submit'); await page.waitForTimeout(450);
  assert.match(await jobError(), /nothing was deleted/);
  assert.ok(await inView(page, '#acct-error'), 'the reason is on screen');
  assert.equal((await rows('users')).filter(r => r.id === userId).length, 1);
  await page.fill('#acct-current', third);
  await page.tap('#acct-submit');
  await waitFor(async () => !(await isOpen(page, 'settings-dialog')), 'both sheets close');
  assert.match(await page.textContent('#toast-text'), /Your account is deleted\. Your lists are still here, on this device only\./);
  assert.equal(await page.isVisible('#toast-undo'), false);
  // the lists are still on the device, as its own
  assert.deepEqual(await titles(page), ['Brain dump', 'Brain dump', 'Weekend', 'Someday', 'Gift ideas']);
  const kept = await page.evaluate(() => localStorage.getItem('quiet-list-v1'));
  assert.ok(kept.includes('Added while signed in') && kept.includes('Kept through it all'));
  assert.equal(await page.evaluate(() => localStorage.getItem('quiet-list-account')), null);
  assert.match(await page.textContent('#sync-line'), /this browser only/);
  assert.equal((await page.context().cookies()).length, 0, 'the sign-in cookie is gone');
  // and the server has no row for that account anywhere
  for (const table of ['users', 'sessions', 'docs', 'oauth_codes', 'oauth_grants', 'oauth_tokens', 'shares', 'push_subs', 'reminders', 'recovery', 'throttle']) {
    assert.equal((await rows(table)).filter(r => JSON.stringify(r).includes(userId) || JSON.stringify(r).includes(name)).length, 0, `${table} holds nothing of the deleted account`);
  }
  assert.equal(await cookieFor(third), null);
  // a reload shows the same lists: they really are stored here
  await page.reload(); await page.waitForSelector('#lists .tile-row'); await page.waitForTimeout(500);
  assert.deepEqual(await titles(page), ['Brain dump', 'Brain dump', 'Weekend', 'Someday', 'Gift ideas']);
  await page.tap('#lists .tile-row:nth-child(1) .tile-open'); await page.waitForTimeout(450);
  assert.equal((await openTexts(page))[0], 'Added while signed in');
  // signed out again, the sign-in form is back and About no longer offers "Delete account"
  await page.tap('#back'); await page.waitForTimeout(400);
  await page.tap('#open-settings'); await page.waitForTimeout(450);
  assert.equal(await page.isVisible('#login-form'), true);
  assert.equal(await page.isVisible('#about-delete'), false);
  await layoutChecks(page);
};

/* ---------- accounts: the safety nets. A code that cannot be swiped away, a deletion whose answer is lost,
   and a device that was signed out from somewhere else ---------- */
const storeSafety = async page => {
  const password = 'lantern harbour quartz 41';
  const phone = { ...devices['iPhone 13'], viewport: { width: 390, height: 844 } };
  const toAccount = async p => {
    if (await isOpen(p, 'settings-dialog')) await closeSettings(p);
    await p.evaluate(() => { location.hash = 'overview'; }); await p.waitForTimeout(350);
    await p.tap('#open-settings'); await p.waitForTimeout(450);
    await p.evaluate(() => document.getElementById('account').scrollIntoView({ block: 'start' })); await p.waitForTimeout(120);
  };
  const signUp = async (p, name, { saveCode = true } = {}) => {
    await toAccount(p);
    await p.click('#signup-toggle');
    await p.fill('#login-name', name); await p.fill('#login-password', password); await p.fill('#login-setup', SETUP); await p.click('#login-submit');
    await p.waitForSelector('#account-dialog[open] #acct-code:not([hidden])'); await p.waitForTimeout(450);
    if (!saveCode) return;
    await p.tap('#acct-submit'); await p.waitForTimeout(350);
    if (await p.isVisible('#migrate-no')) await p.click('#migrate-no');
    await closeSettings(p); await p.waitForTimeout(250);
  };
  const others = [];
  const secondDevice = async name => {               // another phone, signed in to the same account
    const context = await page.context().browser().newContext(phone);
    await context.addInitScript(USED_BEFORE);
    const p = await context.newPage();
    p.problems = [];
    p.on('pageerror', e => p.problems.push(e.message));
    others.push(p);
    await p.goto(base + '/'); await p.waitForSelector('#open .row'); await toAccount(p);
    await p.fill('#login-name', name); await p.fill('#login-password', password); await p.click('#login-submit');
    await p.waitForSelector('#account-in:not([hidden])');
    if (await p.isVisible('#migrate-no')) await p.click('#migrate-no');
    await closeSettings(p); await p.waitForTimeout(250);
    return p;
  };
  const addSynced = async (p, text) => {              // a task in the account's first list, sent to the server
    if (await isOpen(p, 'settings-dialog')) { await closeSettings(p); await p.waitForTimeout(250); }
    await p.evaluate(() => { location.hash = 'list-' + JSON.parse(localStorage.getItem('quiet-list-account')).base.lists[0].id; }); await p.waitForTimeout(400);
    await addThought(p, text);
    await waitFor(() => p.evaluate(t => (JSON.parse(localStorage.getItem('quiet-list-account')).base.lists[0].tasks ?? []).some(task => task.text === t), text), `"${text}" reaches the account`);
  };
  const holds = (p, text) => p.evaluate(t => ({ own: (localStorage.getItem('quiet-list-v1') || '').includes(t), account: (localStorage.getItem('quiet-list-account') || '').includes(t), aside: localStorage.getItem('quiet-list-kept') !== null }), text);
  const exists = async name => !!(await e2e.db.get('SELECT 1 AS x FROM users WHERE username = ?', name));
  const signedOutElsewhere = async p => {             // the device notices on its next look at the server
    await p.evaluate(() => window.dispatchEvent(new Event('focus')));
    await waitFor(async () => /Signed out/.test(await p.textContent('#sync-line')), 'the other device notices it is signed out');
  };
  const codeShowing = p => p.evaluate(() => (document.getElementById('account-dialog').open && !document.getElementById('acct-code').hidden ? document.getElementById('acct-code').innerText.replace(/\s/g, '') : ''));
  const swipeDown = async (p, selector) => { const from = await center(p, selector); await finger(p, [{ x: from.x - 60, y: from.y }, { x: from.x - 60, y: from.y + 240 }]); };

  // --- the recovery code: one way out ---
  await signUp(page, 'safety-code', { saveCode: false });
  const code = await codeShowing(page);
  assert.match(code, /^[A-HJKMNP-TV-Z2-9]{20}$/);
  await page.touchscreen.tap(30, 30); await page.waitForTimeout(350);
  assert.equal(await codeShowing(page), code, 'a tap outside');
  // a reload (or closing the tab) asks first; staying keeps the code on screen
  const leaving = page.waitForEvent('dialog');
  await page.evaluate(() => setTimeout(() => location.reload(), 0));
  const asked = await leaving;
  assert.equal(asked.type(), 'beforeunload', 'the browser asks before a reload throws the code away');
  await asked.dismiss(); await page.waitForTimeout(400);
  assert.equal(await codeShowing(page), code, 'staying keeps the code');
  const guarded = () => page.evaluate(() => { const leave = new Event('beforeunload', { cancelable: true }); dispatchEvent(leave); return leave.defaultPrevented; });
  assert.equal(await guarded(), true);
  await page.keyboard.press('Escape'); await page.waitForTimeout(450);
  assert.equal(await codeShowing(page), code, 'Escape, which is also what the phone\'s back gesture sends');
  await page.keyboard.press('Escape'); await page.waitForTimeout(450);
  await page.keyboard.press('Escape'); await page.waitForTimeout(450);
  assert.equal(await codeShowing(page), code, 'Escape again and again: a browser may close the sheet by force, and then the same code is shown again');
  await swipeDown(page, '#acct-title');
  assert.equal(await codeShowing(page), code, 'a swipe down by the title');
  await swipeDown(page, '#account-dialog .sheet-grab');
  assert.equal(await codeShowing(page), code, 'a swipe down by the handle');
  await page.evaluate(() => document.getElementById('account-dialog').close()); await page.waitForTimeout(500);
  assert.equal(await codeShowing(page), code, 'and anything else that closes it');
  assert.match(await page.textContent('#acct-error'), /Save the code first/);
  const reshown = await page.locator('#account-dialog').boundingBox();
  assert.ok(reshown.y >= 0 && reshown.y + reshown.height <= 845, 'the sheet still fits the screen with its reminder');
  await page.tap('#acct-submit'); await page.waitForTimeout(450);
  assert.equal(await isOpen(page, 'account-dialog'), false, '"I have saved it" is the way out');
  assert.equal(await page.evaluate(c => document.documentElement.innerHTML.includes(c.slice(0, 5)), code), false, 'and the code is gone from the page');
  assert.equal(await guarded(), false, 'and leaving the app is no longer asked about');
  if (await page.isVisible('#migrate-no')) await page.click('#migrate-no');
  // every other sheet still closes the usual ways
  await toAccount(page);
  assert.equal(await page.evaluate(() => document.activeElement !== document.body), true, 'the keyboard is somewhere in Settings');
  await page.tap('#account-password'); await page.waitForTimeout(450);
  await page.keyboard.press('Escape'); await page.waitForTimeout(400);
  assert.equal(await isOpen(page, 'account-dialog'), false, 'Escape closes the Change password sheet');
  await page.tap('#account-password'); await page.waitForTimeout(450);
  await swipeDown(page, '#acct-title');
  assert.equal(await isOpen(page, 'account-dialog'), false, 'and a swipe down does too');

  // --- a new password can be read before it is set ---
  await page.tap('#account-password'); await page.waitForTimeout(450);
  await page.fill('#acct-next', 'a passphrase with a typo in it');
  assert.equal(await page.getAttribute('#acct-next', 'type'), 'password');
  const show = await page.locator('#acct-next-show').boundingBox(), field = await page.locator('#acct-next').boundingBox();
  assert.ok(show.height >= 44 && show.width >= 44, 'Show is a full-size target');
  assert.ok(show.x >= field.x && show.x + show.width <= field.x + field.width + 1 && show.y >= field.y - 1 && show.y + show.height <= field.y + field.height + 1, 'and sits inside the field it belongs to');
  await page.tap('#acct-next-show');
  assert.deepEqual([await page.getAttribute('#acct-next', 'type'), await page.textContent('#acct-next-show'), await page.getAttribute('#acct-next-show', 'aria-label'), await page.inputValue('#acct-next')],
    ['text', 'Hide', 'Hide the new password', 'a passphrase with a typo in it']);
  assert.equal(await page.evaluate(() => document.activeElement.id), 'acct-next', 'typing carries on in the field');
  await page.tap('#acct-next-show');
  assert.deepEqual([await page.getAttribute('#acct-next', 'type'), await page.textContent('#acct-next-show')], ['password', 'Show']);
  await page.tap('#acct-next-show');
  await page.evaluate(() => document.getElementById('account-dialog').close()); await page.waitForTimeout(350);
  await page.tap('#account-password'); await page.waitForTimeout(450);
  assert.deepEqual([await page.getAttribute('#acct-next', 'type'), await page.inputValue('#acct-next')], ['password', ''], 'a reopened sheet starts hidden and empty');
  assert.match(await page.textContent('#acct-lead'), /Lists already on those devices stay visible there/);
  await page.evaluate(() => document.getElementById('account-dialog').close()); await page.waitForTimeout(350);

  // --- a server that answers changes with an error is asked again less and less often, not every few milliseconds ---
  const tries = [];
  await page.route('**/api/ops', route => { tries.push(Date.now()); return route.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ error: 'Busy. Try again.' }) }); });
  await closeSettings(page); await page.waitForTimeout(250);
  await page.evaluate(() => { location.hash = 'list-' + JSON.parse(localStorage.getItem('quiet-list-account')).base.lists[0].id; }); await page.waitForTimeout(400);
  await addThought(page, 'Sent once the server is well');
  await page.waitForTimeout(3000);
  assert.ok(tries.length >= 1 && tries.length <= 2, `${tries.length} tries in 3 seconds, where there used to be about fifty`);
  await page.unroute('**/api/ops');
  await waitFor(() => page.evaluate(() => !JSON.parse(localStorage.getItem('quiet-list-account')).queue.length), 'sent on a later try, once the server is well', 12000);

  // --- deleting when the answer never arrives: the lists are on the device all the same ---
  await addSynced(page, 'Kept through a dropped connection');
  const tablet = await secondDevice('safety-code');
  await waitFor(async () => (await holds(tablet, 'Kept through a dropped connection')).account, 'the other device has the lists');
  await toAccount(page);
  await page.route('**/api/account/delete', async route => { await route.fetch().catch(() => {}); await route.abort('connectionreset'); });      // the server acts; the answer is lost
  await page.tap('#account-delete'); await page.waitForTimeout(450);
  await page.fill('#acct-current', password); await page.tap('#acct-submit');
  await waitFor(async () => !(await isOpen(page, 'settings-dialog')), 'the app works out that the account is gone and finishes');
  await page.unroute('**/api/account/delete');
  assert.equal(await exists('safety-code'), false, 'the server did delete the account');
  assert.match(await page.textContent('#toast-text'), /Your account is deleted\. Your lists are still here, on this device only\./);
  assert.deepEqual(await holds(page, 'Kept through a dropped connection'), { own: true, account: false, aside: false }, 'the lists are this device\'s own');
  assert.match(await page.textContent('#sync-line'), /this browser only/);

  // --- the other device of that account: signed out, and never stuck ---
  await signedOutElsewhere(tablet);
  await toAccount(tablet);
  assert.match(await tablet.textContent('#login-intro'), /signed out of “safety-code” on this device\. Its lists are still here/);
  assert.equal(await tablet.inputValue('#login-name'), 'safety-code');
  assert.deepEqual(await tablet.$$eval('#account-out button', buttons => buttons.filter(b => b.offsetParent).map(b => [b.textContent, b.getBoundingClientRect().height >= 44])),
    [['Keep these lists on this device', true], ['Remove them from this device', true]]);
  assert.equal(await tablet.isVisible('#account-in'), false);
  // the words for this state keep their contrast, in every look
  const faint = [];
  for (const theme of ['jewel', 'noir', 'neon', 'aurora', 'sunset', 'light']) {
    for (const [surface, glass] of [['solid', 0], ['glass', 100]]) {
      await setSurface(tablet, surface, glass, theme); await tablet.waitForTimeout(150);
      await tablet.evaluate(() => document.getElementById('account-out').scrollIntoView({ block: 'center' })); await tablet.waitForTimeout(80);
      const found = await renderedContrast(tablet, '#account-out .note, #account-out button');
      assert.equal(found.length, 3);
      faint.push(...found.filter(t => t.worst < 4.5).map(t => `${theme} ${surface} ${t.name} ${t.worst.toFixed(2)}`));
    }
  }
  assert.deepEqual(faint, [], 'text contrast of at least 4.5:1 in the signed-out state');
  await setSurface(tablet, 'solid', 0, 'jewel'); await tablet.waitForTimeout(150);
  // signing in again cannot work (the account is gone), and signing in as someone else never throws the lists away
  await tablet.evaluate(() => document.getElementById('account').scrollIntoView({ block: 'start' }));
  await tablet.fill('#login-password', password); await tablet.click('#login-submit'); await tablet.waitForTimeout(500);
  assert.match(await tablet.textContent('#login-error'), /Wrong username or password/);
  await fetch(base + '/api/signup', { method: 'POST', headers: { 'content-type': 'application/json', 'x-quiet': '1' }, body: JSON.stringify({ username: 'safety-other', password, setupCode: SETUP }) });
  await tablet.fill('#login-name', 'Safety-Other'); await tablet.fill('#login-password', password); await tablet.click('#login-submit'); await tablet.waitForTimeout(500);
  assert.match(await tablet.textContent('#login-error'), /still holds the lists of “safety-code”, who is signed out\. Below, choose to keep or remove them first/);
  assert.equal((await holds(tablet, 'Kept through a dropped connection')).account, true, 'nothing was discarded');
  // "Remove" explains what it would mean, and can be backed out of
  await tablet.tap('#account-forget'); await tablet.waitForTimeout(450);
  assert.equal(await tablet.textContent('#acct-title'), 'Remove from this device');
  assert.match(await tablet.textContent('#acct-lead'), /If it was deleted, this is the only copy: keep the lists or download a backup first/);
  assert.equal(await tablet.evaluate(() => document.getElementById('acct-submit').classList.contains('danger')), true);
  await tablet.tap('#acct-cancel'); await tablet.waitForTimeout(350);
  assert.equal((await holds(tablet, 'Kept through a dropped connection')).account, true);
  // "Keep these lists on this device": they become the device's own, and the device can start again
  await tablet.tap('#account-keep'); await tablet.waitForTimeout(500);
  assert.deepEqual(await holds(tablet, 'Kept through a dropped connection'), { own: true, account: false, aside: false });
  assert.match(await tablet.textContent('#settings-status'), /Kept\. These lists now belong to this device only/);
  assert.match(await tablet.textContent('#sync-line'), /this browser only/);
  assert.equal(await tablet.isVisible('#account-out'), false);
  assert.equal(await tablet.isVisible('#signup-toggle'), true, 'an account can be made again');
  assert.match(await tablet.textContent('#login-intro'), /^Sign in to keep your lists on your account/);
  assert.equal(await tablet.evaluate(() => document.activeElement.id), 'account-title', 'the keyboard stays in the Account section');
  await closeSettings(tablet);

  // --- signed out everywhere: the other device can clear itself, and the account is untouched ---
  await signUp(page, 'safety-lent');
  await addSynced(page, 'Not for other eyes');
  await tablet.goto(base + '/'); await tablet.waitForSelector('#open .row'); await toAccount(tablet);
  await tablet.fill('#login-name', 'safety-lent'); await tablet.fill('#login-password', password); await tablet.click('#login-submit');
  await tablet.waitForSelector('#account-in:not([hidden])');
  if (await tablet.isVisible('#migrate-no')) await tablet.click('#migrate-no');
  await toAccount(page);
  await page.tap('#account-signout-all'); await page.waitForTimeout(450);
  assert.match(await page.textContent('#acct-lead'), /including this one\. Lists already on another device stay visible there until they are removed on that device/);
  await page.tap('#acct-submit');
  await waitFor(async () => !(await isOpen(page, 'account-dialog')), 'signed out everywhere');
  assert.equal(await page.evaluate(() => document.activeElement.id), 'account-title', 'focus stays in the Account section, not at the top of the page');
  assert.deepEqual(await holds(page, 'Not for other eyes'), { own: false, account: false, aside: false });
  // while Settings is open on the other device it changes under the person's eyes: no stale Manage account rows
  assert.equal(await tablet.isVisible('#account-in'), true);
  await signedOutElsewhere(tablet);
  await waitFor(() => tablet.isVisible('#account-out'), 'the open Settings sheet shows the signed-out choices');
  assert.equal(await tablet.isVisible('#account-in'), false);
  assert.equal((await holds(tablet, 'Not for other eyes')).account, true, 'the lists are still on it, as the sheet said');
  await tablet.tap('#account-forget'); await tablet.waitForTimeout(450);
  await tablet.tap('#acct-submit'); await tablet.waitForTimeout(500);
  assert.deepEqual(await holds(tablet, 'Not for other eyes'), { own: false, account: false, aside: false }, 'removed from this device');
  assert.match(await tablet.textContent('#settings-status'), /Removed\./);
  assert.equal(await tablet.evaluate(() => document.activeElement.id), 'account-title');
  assert.equal(await exists('safety-lent'), true, 'the account itself is untouched');
  await tablet.fill('#login-name', 'safety-lent'); await tablet.fill('#login-password', password); await tablet.click('#login-submit');
  await tablet.waitForSelector('#account-in:not([hidden])');
  assert.equal((await holds(tablet, 'Not for other eyes')).account, true, 'signing in again brings the lists back');
  // a session that belongs to someone else (signed in by another door in the same browser) never replaces the lists
  // this device holds: it shows as signed out, and what happens to them stays the person's choice. That other account
  // is busier (a higher version), and an edit made here is still waiting to be sent: neither may cross over.
  await closeSettings(tablet);
  await tablet.route('**/api/ops', route => (route.request().headers()['x-quiet-user'] ? route.abort('connectionreset') : route.continue()));     // the app's own edits wait
  await tablet.evaluate(() => { location.hash = 'list-' + JSON.parse(localStorage.getItem('quiet-list-account')).base.lists[0].id; }); await tablet.waitForTimeout(400);
  await addThought(tablet, 'Waiting for safety-lent');
  await tablet.evaluate(() => document.activeElement.blur());
  assert.equal(await tablet.evaluate(async body => (await fetch('/api/login', { method: 'POST', headers: { 'content-type': 'application/json', 'x-quiet': '1' }, body })).status, JSON.stringify({ username: 'safety-other', password })), 200);
  assert.equal(await tablet.evaluate(async () => {
    const { doc } = await (await fetch('/api/state')).json();
    const ops = Array.from({ length: 12 }, (_, i) => ({ opId: crypto.randomUUID(), op: { type: 'add_item', listId: doc.lists[0].id, id: crypto.randomUUID(), text: `Someone else's task ${i}` } }));
    return (await fetch('/api/ops', { method: 'POST', headers: { 'content-type': 'application/json', 'x-quiet': '1' }, body: JSON.stringify({ ops }) })).status;
  }), 200);
  await tablet.unroute('**/api/ops');
  await tablet.reload(); await tablet.waitForSelector('#open .row', { state: 'attached' });
  await waitFor(async () => /Signed out/.test(await tablet.textContent('#sync-line')), 'someone else\'s session is not taken for this account\'s');
  await tablet.waitForTimeout(800);
  const held = await tablet.evaluate(() => { const cache = JSON.parse(localStorage.getItem('quiet-list-account')); return { username: cache.username, text: JSON.stringify(cache.base), queue: cache.queue.map(entry => entry.op.text) }; });
  assert.equal(held.username, 'safety-lent');
  assert.ok(held.text.includes('Not for other eyes') && !held.text.includes('Someone else'), 'the lists it held are still on it, and are still its own');
  assert.deepEqual(held.queue, ['Waiting for safety-lent'], 'the waiting edit is still waiting, for its own account');
  assert.equal(await tablet.evaluate(() => document.body.innerText.includes('Someone else')), false, 'the other account\'s tasks are not shown as this one\'s');
  const otherDoc = (await e2e.db.get("SELECT json FROM docs WHERE user_id = (SELECT id FROM users WHERE username = 'safety-other')")).json;
  assert.equal(otherDoc.includes('Waiting for safety-lent'), false, 'and nothing typed here reached the other account');
  await toAccount(tablet);
  assert.match(await tablet.textContent('#login-intro'), /signed out of “safety-lent”/);
  await tablet.fill('#login-password', password); await tablet.click('#login-submit');
  await tablet.waitForSelector('#account-in:not([hidden])');
  assert.match(await tablet.textContent('#account-name'), /^safety-lent$/);
  await waitFor(async () => (await e2e.db.get("SELECT json FROM docs WHERE user_id = (SELECT id FROM users WHERE username = 'safety-lent')")).json.includes('Waiting for safety-lent'), 'signed in again, the waiting edit reaches its own account');

  // --- a deletion sent just as the connection goes, with no way to ask the server afterwards ---
  await tablet.evaluate(() => document.getElementById('account').scrollIntoView({ block: 'start' }));
  await tablet.route('**/api/account/delete', async route => { await route.fetch().catch(() => {}); await route.abort('connectionreset'); });
  for (const path of ['**/api/session', '**/api/state', '**/api/logout']) await tablet.route(path, route => route.abort('connectionreset'));
  await tablet.tap('#account-delete'); await tablet.waitForTimeout(450);
  await tablet.fill('#acct-current', password); await tablet.tap('#acct-submit');
  await waitFor(async () => /Could not reach the server/.test(await tablet.textContent('#acct-error')), 'the sheet says it could not reach the server');
  assert.match(await tablet.textContent('#acct-error'), /Your lists stay on this device either way/);
  assert.equal(await exists('safety-lent'), false, 'the server had deleted the account before the connection dropped');
  assert.deepEqual(await holds(tablet, 'Not for other eyes'), { own: false, account: true, aside: true }, 'the lists were set aside before the request went out');
  // signing out by hand at this point used to throw the last copy away
  await tablet.evaluate(() => document.getElementById('account-dialog').close()); await tablet.waitForTimeout(350);
  await tablet.tap('#logout');
  await waitFor(async () => /Signed out\./.test(await tablet.textContent('#settings-status')), 'signed out on this device');
  assert.match(await tablet.textContent('#settings-status'), /never answered, so its lists were kept on this device/);
  assert.deepEqual(await holds(tablet, 'Not for other eyes'), { own: true, account: false, aside: false });
  for (const path of ['**/api/account/delete', '**/api/session', '**/api/state', '**/api/logout']) await tablet.unroute(path);

  // --- a sheet left open in one tab while another tab of the same browser signs in to a different account (the same
  // password, as people reuse them): the account on screen is the only one a request can touch, and nothing is lost ---
  for (const name of ['twin-one', 'twin-two']) {
    assert.equal((await fetch(base + '/api/signup', { method: 'POST', headers: { 'content-type': 'application/json', 'x-quiet': '1' }, body: JSON.stringify({ username: name, password, setupCode: SETUP }) })).status, 201);
  }
  const sameBrowser = await page.context().browser().newContext(phone);
  await sameBrowser.addInitScript(USED_BEFORE);
  const tab = await sameBrowser.newPage(), otherTab = await sameBrowser.newPage();
  for (const p of [tab, otherTab]) { p.problems = []; p.on('pageerror', e => p.problems.push(e.message)); others.push(p); }
  const accountRequests = [];
  tab.on('request', r => { if (r.url().includes('/api/account/')) accountRequests.push([new URL(r.url()).pathname, r.headers()['x-quiet-user']]); });
  const signInAs = async (p, name) => {
    await toAccount(p);
    await p.fill('#login-name', name); await p.fill('#login-password', password); await p.click('#login-submit');
    await p.waitForSelector('#account-in:not([hidden])');
    if (await p.isVisible('#migrate-no')) await p.click('#migrate-no');
  };
  const passwordWorks = async name => (await fetch(base + '/api/login', { method: 'POST', headers: { 'content-type': 'application/json', 'x-quiet': '1' }, body: JSON.stringify({ username: name, password }) })).status === 200;
  const twoId = (await e2e.db.get("SELECT id FROM users WHERE username = 'twin-two'")).id;
  await tab.goto(base + '/'); await tab.waitForSelector('#open .row');
  await signInAs(tab, 'twin-one');
  await toAccount(tab);
  await tab.tap('#account-delete'); await tab.waitForTimeout(450);
  // another tab opens on the same account, signs out, and in again as the second account
  await otherTab.goto(base + '/');
  await waitFor(async () => /Synced to your account \(twin-one\)/.test(await otherTab.textContent('#sync-line')), 'the second tab opens on the same account');
  await toAccount(otherTab);
  await otherTab.click('#logout'); await otherTab.waitForSelector('#login-form:not([hidden])');
  await signInAs(otherTab, 'twin-two');
  assert.equal(await otherTab.textContent('#account-name'), 'twin-two');
  // back in the first tab, which has not looked at the server since: the deletion is refused, and changes nothing
  await tab.bringToFront();
  assert.match(await tab.textContent('#sync-line'), /Synced to your account \(twin-one\)/);
  await tab.fill('#acct-current', password); await tab.tap('#acct-submit');
  await waitFor(async () => /different account/.test(await tab.textContent('#acct-error')), 'the sheet says why nothing happened');
  assert.match(await tab.textContent('#acct-error'), /^This browser is now signed in to a different account, so nothing was changed\. Sign in as “twin-one” again first\.$/);
  assert.deepEqual(accountRequests, [['/api/account/delete', 'twin-one']], 'the request named the account on screen');
  assert.ok(await exists('twin-one') && await exists('twin-two'), 'neither account was deleted');
  assert.ok(await inView(tab, '#acct-error'));
  await waitFor(async () => /Signed out/.test(await tab.textContent('#sync-line')), 'and the first tab now shows it is signed out');
  assert.equal(await tab.evaluate(() => localStorage.getItem('quiet-list-kept')), null, 'no deletion is waiting to be settled');
  assert.equal(await otherTab.evaluate(async () => (await fetch('/api/state', { headers: { 'x-quiet-user': 'twin-two' } })).status), 200, 'the second account is still signed in');
  assert.ok((await e2e.db.get('SELECT 1 AS x FROM docs WHERE user_id = ?', twoId)), 'and its lists are still on the server');
  await tab.evaluate(() => document.getElementById('account-dialog').close()); await tab.waitForTimeout(350);
  // the same again, after the first tab has noticed: a sheet still open there sends nothing at all
  await signInAs(tab, 'twin-one');
  await toAccount(tab);
  await tab.tap('#account-password'); await tab.waitForTimeout(450);
  await tab.fill('#acct-current', password); await tab.fill('#acct-next', 'a new passphrase for the twin');
  await otherTab.bringToFront();
  await otherTab.evaluate(() => window.dispatchEvent(new Event('focus')));
  await waitFor(async () => /Signed out/.test(await otherTab.textContent('#sync-line')), 'the second tab sees the first account signed in');
  await signInAs(otherTab, 'twin-two');
  await tab.bringToFront();
  await tab.evaluate(() => window.dispatchEvent(new Event('focus')));
  await waitFor(async () => /Signed out/.test(await tab.textContent('#sync-line')), 'the first tab notices');
  accountRequests.length = 0;
  await tab.tap('#acct-submit'); await tab.waitForTimeout(500);
  assert.match(await tab.textContent('#acct-error'), /^This device is signed out of “twin-one”, so nothing was changed\. Close this and sign in again first\.$/);
  assert.deepEqual(accountRequests, [], 'no request was sent');
  assert.ok(await passwordWorks('twin-one') && await passwordWorks('twin-two'), 'both passwords are as they were');
  await sameBrowser.close();

  // --- and the app closed before any answer at all: it works it out the next time it opens ---
  await signUp(page, 'safety-closed');
  await addSynced(page, 'Found again on reopening');
  await toAccount(page);
  await page.route('**/api/account/delete', async route => { await route.fetch().catch(() => {}); });       // never answered
  for (const path of ['**/api/session', '**/api/state']) await page.route(path, route => route.abort('connectionreset'));
  await page.tap('#account-delete'); await page.waitForTimeout(450);
  await page.fill('#acct-current', password); await page.tap('#acct-submit');
  await waitFor(async () => !(await exists('safety-closed')), 'the server deletes the account while the app is still waiting');
  assert.deepEqual(await holds(page, 'Found again on reopening'), { own: false, account: true, aside: true });
  const reopened = await page.context().newPage();                    // the same phone, the app opened afresh
  others.push(reopened);
  reopened.problems = [];
  reopened.on('pageerror', e => reopened.problems.push(e.message));
  await page.close({ runBeforeUnload: false });
  await reopened.goto(base + '/'); await reopened.waitForSelector('#open .row');
  await waitFor(async () => (await holds(reopened, 'Found again on reopening')).own, 'the reopened app takes the lists as its own');
  assert.deepEqual(await holds(reopened, 'Found again on reopening'), { own: true, account: false, aside: false });
  assert.match(await reopened.textContent('#toast-text'), /Your account is deleted\. Your lists are still here, on this device only\./);
  assert.match(await reopened.textContent('#sync-line'), /this browser only/);
  for (const p of others) assert.deepEqual(p.problems, [], 'no script errors on the other screens');
  await tablet.context().close();
};

const storePages = async page => {
  const overflow = () => page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  // the install manifest has what a store listing and an Android wrapper read, and its colours are the default theme's own ground
  const installed = await page.evaluate(async () => {
    const probe = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
    probe.fillStyle = getComputedStyle(document.documentElement).getPropertyValue('--bg').trim(); probe.fillRect(0, 0, 1, 1);
    const ground = '#' + [...probe.getImageData(0, 0, 1, 1).data].slice(0, 3).map(v => v.toString(16).padStart(2, '0')).join('');
    probe.fillStyle = getComputedStyle(document.getElementById('list')).getPropertyValue('--bar-top').trim(); probe.fillRect(0, 0, 1, 1);
    const header = '#' + [...probe.getImageData(0, 0, 1, 1).data].slice(0, 3).map(v => v.toString(16).padStart(2, '0')).join('');
    return { ground, header, theme: document.documentElement.dataset.theme, meta: document.querySelector('meta[name=theme-color]').content, manifest: await (await fetch(document.querySelector('link[rel=manifest]').href)).json() };
  });
  assert.equal(installed.theme, 'jewel');
  const { manifest } = installed;
  assert.equal(manifest.theme_color, installed.ground, 'theme colour is the default theme\'s ground');
  assert.equal(manifest.background_color, installed.ground, 'so the splash screen and the first frame are one colour');
  assert.equal(installed.meta, installed.header, 'with a list open, the phone\'s toolbar is its header\'s colour');
  assert.deepEqual([manifest.id, manifest.start_url, manifest.scope, manifest.display, manifest.orientation], ['./', './', './', 'standalone', 'portrait']);
  assert.ok(manifest.name === 'Quiet List' && manifest.short_name.length <= 12 && manifest.description.length >= 20 && manifest.description.length <= 132);
  assert.ok(manifest.icons.some(i => i.purpose === 'maskable' && i.sizes === '512x512') && manifest.icons.some(i => !i.purpose && i.sizes === '512x512') && manifest.icons.some(i => i.sizes === '192x192'));
  assert.ok(manifest.shortcuts.length >= 1 && manifest.shortcuts.every(s => s.name && s.url && s.icons?.length));
  // from Settings › About, in the same window, with a visible way back that returns to About
  await page.tap('#back'); await page.waitForTimeout(400);
  assert.equal(await page.evaluate(() => document.querySelector('meta[name=theme-color]').content), installed.ground, 'and on the Lists screen, the room\'s ground');
  await page.tap('#open-settings'); await page.waitForTimeout(450);
  await page.evaluate(() => { const b = document.getElementById('settings-body'); b.scrollTop = b.scrollHeight; });
  await page.tap('#about-privacy');
  await page.waitForSelector('h1'); await page.waitForTimeout(400);
  assert.match(page.url(), /privacy(\.html)?\?from=settings$/);
  assert.equal(await page.textContent('h1'), 'Privacy');
  assert.equal(await overflow(), 0);
  const back = await page.locator('.back').boundingBox();
  assert.ok(back.height >= 44 && back.y >= 0 && back.y + back.height <= 100, 'the way back is at the top, full size');
  await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight)); await page.waitForTimeout(150);
  assert.ok((await page.locator('.back').boundingBox()).y >= 0, 'and stays on screen while reading');
  assert.equal(await page.textContent('[data-contact]'), 'Contact details will be added before the public launch.');
  await page.tap('.back');
  await page.waitForSelector('#settings-dialog[open]'); await page.waitForTimeout(500);
  assert.ok(await inView(page, '#about-privacy'), 'back in Settings, at About');
  assert.equal(await page.evaluate(() => location.search), '', 'the marker is dropped from the address');
  assert.equal(await page.evaluate(() => location.hash), '#overview', 'and the app is on the Lists screen, where Settings was opened from');
  // one page to another on the way, then back: still the Lists screen, and the phone's own Back never lands on a page already left
  await page.tap('#about-privacy');
  await page.waitForSelector('h1'); await page.waitForTimeout(300);
  await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight)); await page.waitForTimeout(150);
  await page.tap('.foot a[href*="support"]');
  await page.waitForSelector('h1'); await page.waitForTimeout(300);
  assert.match(page.url(), /support(\.html)?\?from=settings$/);
  assert.equal(await page.textContent('h1'), 'Support');
  await page.tap('.back');
  await page.waitForSelector('#settings-dialog[open]'); await page.waitForTimeout(500);
  assert.ok(await inView(page, '#about-support'));
  await closeSettings(page); await page.waitForTimeout(350);
  assert.equal(await page.evaluate(() => location.hash), '#overview');
  assert.equal(await page.isVisible('#lists .tile-name'), true, 'closing Settings leaves the Lists screen');
  await page.goBack(); await page.waitForTimeout(500);
  assert.ok(!/privacy|support|delete-account/.test(page.url()), `the phone's Back goes to the app, not to a page already left (${page.url()})`);
  await page.waitForSelector('#open .row', { state: 'attached' });

  for (const width of [390, 320]) {
    await page.setViewportSize({ width, height: width === 390 ? 844 : 568 });
    for (const [file, heading] of [['privacy.html', 'Privacy'], ['support.html', 'Support'], ['delete-account.html', 'Delete your account']]) {
      await page.goto(`${base}/${file}`); await page.waitForSelector('h1'); await page.waitForTimeout(250);
      assert.equal(await page.textContent('h1'), heading);
      assert.equal(await overflow(), 0, `${file} at ${width}px has no sideways scroll`);
      assert.equal(await page.getAttribute('.back', 'href'), './', 'opened on its own, the way back is the app');
      const small = await page.$$eval('a', links => links.filter(a => a.closest('.top, .foot, .card')).map(a => a.getBoundingClientRect().height).filter(h => h < 44));
      assert.deepEqual(small, [], 'links that stand alone are full-size targets');
      assert.equal(await page.evaluate(() => getComputedStyle(document.querySelector('h1')).fontFamily.includes('Bricolage')), true, 'the app\'s own typeface');
      assert.deepEqual(await page.$$eval('.foot nav a', links => links.map(a => a.textContent)), ['Privacy', 'Support', 'Delete account']);
    }
  }
  // every line of every page keeps its contrast, in the dark look and the light one (measured from the pixels, screen by screen)
  await page.setViewportSize({ width: 390, height: 844 });
  const lowest = { ratio: 99, where: '' }, faint = [];
  for (const theme of ['jewel', 'light', 'blossom', 'moonstone']) {           // (Blossom and Moonstone have their own look on these pages)
    await page.evaluate(theme => localStorage.setItem('quiet-list-ui', JSON.stringify({ ...JSON.parse(localStorage.getItem('quiet-list-ui') || '{}'), theme })), theme);
    for (const file of ['privacy.html', 'support.html', 'delete-account.html']) {
      await page.goto(`${base}/${file}`); await page.waitForSelector('h1'); await page.waitForTimeout(250);
      assert.equal(await page.getAttribute('html', 'data-theme'), theme === 'jewel' ? null : theme);
      const height = await page.evaluate(() => document.documentElement.scrollHeight);
      let measured = 0;
      for (let y = 0; y < height; y += 640) {
        await page.evaluate(y => scrollTo(0, y), y); await page.waitForTimeout(60);
        const found = await renderedContrast(page, '.back, h1, .lede, h2, main p, main li, main a, .foot a, .foot p');
        measured += found.length;
        for (const t of found) {
          if (t.worst < lowest.ratio) Object.assign(lowest, { ratio: t.worst, where: `${file} ${theme} ${t.name}` });
          if (t.worst < 4.5) faint.push(`${file} ${theme} ${t.name} ${t.worst.toFixed(2)}`);
        }
      }
      assert.ok(measured >= 12, `${file}: measured ${measured} pieces of text`);
    }
  }
  assert.deepEqual(faint, [], 'text contrast of at least 4.5:1 on the pages');
  results.push(['  ', `account pages, lowest text contrast: ${lowest.where} ${lowest.ratio.toFixed(2)}`]);
  await page.evaluate(() => localStorage.setItem('quiet-list-ui', JSON.stringify({ ...JSON.parse(localStorage.getItem('quiet-list-ui') || '{}'), theme: 'jewel' })));
  // the support page says so while sign-up is not open to everyone (this server asks for a setup code)
  await page.goto(`${base}/support.html`); await page.waitForSelector('h1'); await page.waitForTimeout(300);
  assert.equal(await page.isVisible('[data-closed-signup]'), true);
  // the delete page opens the app at Settings › Account
  await page.goto(`${base}/delete-account.html`); await page.waitForSelector('.go');
  assert.equal(await page.$$eval('.steps li', items => items.length), 3, 'three steps');
  await page.tap('.go');
  await page.waitForSelector('#settings-dialog[open]'); await page.waitForTimeout(500);
  assert.ok(await inView(page, '#account-title'), 'Settings opens at Account');
  assert.equal(await page.evaluate(() => location.search), '');
  // a light theme chosen in the app carries over to the pages
  await fineTune(page);
  await page.check('#theme-light', { force: true });
  await page.goto(`${base}/privacy.html`); await page.waitForSelector('h1');
  assert.equal(await page.getAttribute('html', 'data-theme'), 'light');
  // offline, the pages still open from the app's saved files
  await page.goto(base + '/'); await page.waitForSelector('#lists .tile-row', { state: 'attached' });
  await page.evaluate(() => navigator.serviceWorker.ready); await page.waitForTimeout(800);
  await page.context().setOffline(true);
  for (const [file, heading] of [['support.html', 'Support'], ['privacy.html', 'Privacy'], ['delete-account.html', 'Delete your account']]) {
    await page.goto(`${base}/${file}`); await page.waitForSelector('h1');
    assert.equal(await page.textContent('h1'), heading, `${file} opens offline`);
    assert.equal(await page.evaluate(() => getComputedStyle(document.body).backgroundColor !== 'rgba(0, 0, 0, 0)'), true, 'with its stylesheet');
  }
  await page.context().setOffline(false);
  // when the server cannot be asked for the contact address, the page says so instead of guessing
  await page.route('**/api/meta', route => route.abort());
  await page.goto(`${base}/support.html`); await page.waitForSelector('h1'); await page.waitForTimeout(400);
  assert.match(await page.textContent('[data-contact]'), /could not be loaded just now/);
  await page.unroute('**/api/meta');
};

/* ---------- round 8: rewards. Tasks cleared, the moments a sweep earns, the Rewards sheet, locks in Settings ---------- */
// Invented lists for the reward scenarios. The first is the one on show: `open` open tasks and `done` done ones, in a
// warm colour (the hardest one for contrast). The others: a partly done list, a finished one, and one with nothing done.
// `stats` as the app keeps them, with the tallies (swept, sweeps) given among them for short; they are stored in `tally`.
function rewardData({ open = 3, done = 4, stats = null } = {}) {
  let n = 0;
  const rid = (kind, k) => `${kind}0000000-0000-4000-8000-${String(k).padStart(12, '0')}`;
  const task = (text, isDone = false) => ({ id: rid('h', ++n), text, done: isDone, rev: 1 });
  const many = (count, words, isDone) => Array.from({ length: count }, (_, i) => task(`${words} ${i + 1}`, isDone));
  return { version: 2, lists: [
    { id: rid('g', 1), name: 'Sample today', color: 'marigold', rev: 1, tasks: [...many(open, 'Sample open task', false), ...many(done, 'Sample done task', true)] },
    { id: rid('g', 2), name: 'Sample errands', color: 'teal', rev: 1, tasks: [...many(2, 'Sample errand', false), ...many(2, 'Sample errand done', true)] },
    { id: rid('g', 3), name: 'Sample garden', color: 'green', rev: 1, tasks: many(3, 'Sample garden job', true) },
    { id: rid('g', 4), name: 'Sample someday', color: 'rose', rev: 1, tasks: many(2, 'Sample someday idea', false) },
  ], ...tallied(stats) };
}
const tallied = stats => {
  if (!stats) return {};
  const { swept, sweeps, ...rest } = stats;
  return { ...(Object.keys(rest).length ? { stats: rest } : {}), ...(swept != null || sweeps != null ? { tally: { swept: swept ?? 0, sweeps: sweeps ?? 0, lists: rest.cleared ?? 0 } } : {}) };
};
// A document with every reward earned (for scenarios that walk through all the themes or sound packs).
const earned = doc => ({ ...doc, tally: { swept: 2000, sweeps: 0, lists: doc.stats?.cleared ?? 0 } });
const tallies = async page => { const t = (await stored(page)).tally ?? {}; return [t.swept ?? 0, t.sweeps ?? 0]; };
const uiPrefs = page => page.evaluate(() => JSON.parse(localStorage.getItem('quiet-list-ui') ?? '{}'));
const texts = (page, ...ids) => page.evaluate(ids => ids.map(id => document.getElementById(id).textContent), ids);
// What the app said happened, in order: every reward moment, finale and cue since the last time this was asked.
const WATCH_MOMENTS = () => { window.__moments = []; document.addEventListener('quiet:moment', e => window.__moments.push(e.detail)); window.__buzz = []; navigator.vibrate = pattern => { window.__buzz.push(pattern); return true; }; };
const heard = page => page.evaluate(() => ({ moments: window.__moments.splice(0).map(m => m.kind), finales: window.__finales.splice(0), cues: window.__cues.splice(0), buzz: window.__buzz.splice(0) }));
const watched = body => async page => { await page.addInitScript(WATCH_MOMENTS); await page.reload(); await page.waitForSelector('#app[data-view]'); await page.waitForTimeout(450); await body(page); };
const boxOf = (page, selector) => page.evaluate(sel => { const r = document.querySelector(sel).getBoundingClientRect(); return { top: r.top, bottom: r.bottom, left: r.left, right: r.right, width: r.width, height: r.height }; }, selector);
// How much of its ring's width a total takes: the figures are drawn smaller the more there are, so they stay inside the arc.
const ringShare = (page, total, ring) => page.evaluate(([t, r]) => document.querySelector(t).getBoundingClientRect().width / document.querySelector(r).getBoundingClientRect().width, [total, ring]);

// 1. A sweep that leaves tasks open: quick and small. The "+N" lands in a pill above the toast, which counts up from the old
//    total; no finale, no card. The pill opens Rewards, goes by itself, and Undo takes the count back.
const partialSweep = watched(async page => {
  assert.deepEqual(await tallies(page), [130, 0]);
  await page.evaluate(() => { window.__first = null; document.addEventListener('quiet:moment', () => { window.__first = document.getElementById('tally-total').textContent; }, { once: true }); });
  await page.tap('#clear-done'); await page.waitForTimeout(1400);
  let said = await heard(page);
  assert.deepEqual([said.moments, said.finales], [['tally'], []], 'the pill, and no full-screen finale');
  assert.ok(said.cues.includes('sweep') && !said.cues.some(c => /cleansweep|unlock/.test(c)), 'the everyday sweep sound: ' + said.cues);
  assert.deepEqual(said.buzz, [22], 'one medium tap');
  assert.equal(await page.evaluate(() => window.__first), '130 cleared', 'the pill arrives showing the total before');
  assert.deepEqual(await texts(page, 'tally-total', 'tally-next', 'tally-plus'), ['134 cleared', '36 to Party poppers', '+4'], 'and counts up to the new one');
  assert.equal(await page.getAttribute('#tally', 'aria-label'), '134 tasks cleared. 36 to Party poppers. Open Rewards.');
  assert.equal(await page.textContent('#live'), '134 tasks cleared. 36 to Party poppers.', 'and said: the toast tells what was swept, this what it came to');
  assert.deepEqual([await page.isVisible('#tally'), await page.isVisible('#moment'), await page.isVisible('#finale'), await page.isVisible('#banner')], [true, false, false, false]);
  const pill = await boxOf(page, '#tally'), toast = await boxOf(page, '#toast'), vw = page.viewportSize().width;
  assert.ok(pill.bottom <= toast.top - 4 && pill.left >= 8 && pill.right <= vw - 8 && pill.height >= 44, `the pill sits above the toast, clear of it and fully on screen (${JSON.stringify(pill)})`);
  assert.equal(await page.locator('.plus-fly').count(), 0, 'the "+4" has landed and gone');
  assert.deepEqual(await tallies(page), [134, 0], 'four tasks cleared; tasks are still open, so no clean sweep');
  assert.match(await page.textContent('#count'), /^3 open$/);
  // Undo: tasks, count and pill
  await page.tap('#toast-undo'); await page.waitForTimeout(400);
  assert.deepEqual(await tallies(page), [130, 0]);
  assert.deepEqual([await page.isVisible('#tally'), (await stored(page)).lists[0].tasks.filter(t => t.done).length], [false, 4]);
  // again: the pill is a way in to Rewards
  await page.tap('#clear-done'); await page.waitForTimeout(900);
  await page.tap('#tally'); await page.waitForTimeout(500);
  assert.equal(await isOpen(page, 'rewards-dialog'), true);
  assert.deepEqual(await texts(page, 'rw-total', 'rw-next', 'rw-left'), ['134', 'Next: Party poppers', '36 to go']);
  await page.evaluate(() => document.getElementById('rewards-dialog').close()); await page.waitForTimeout(300);
  assert.equal(await page.isVisible('#tally'), false);
  // and left alone it goes by itself, well before it could be in the way
  await page.tap('#toast-undo'); await page.waitForTimeout(400);
  await page.tap('#clear-done'); await page.waitForTimeout(3900);
  assert.equal(await page.isVisible('#tally'), false, 'gone within four seconds');
  // a new pull at the end of the list takes its place at once
  await page.tap('#toast-undo'); await page.waitForTimeout(400);
  await page.tap('#clear-done'); await page.waitForTimeout(600);
  await page.tap('#toast-undo'); await page.waitForTimeout(300);
  await layoutChecks(page);
});

// 2. A clean sweep: the card (the count, the ring's total, what is next, how many clean sweeps), the chosen finale, its own
//    sound and pattern; the toast and its Undo stay in reach above it; then the list is All quiet. Undo puts everything back.
const cleanSweep = watched(async page => {
  // the last open task first: a small moment and the invitation, and nothing earned. (How much of the all-done mark shows
  // while the finished row is still sliding off over it: it comes up as the row clears it, not under it.)
  await page.evaluate(() => {
    window.__under = 0; const t0 = performance.now();
    const look = () => {
      const row = document.querySelector('.row-ghost .card'), art = document.getElementById('empty-art');
      if (row && !document.getElementById('empty').hidden) {
        const a = row.getBoundingClientRect(), b = art.getBoundingClientRect();
        if (a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top) window.__under = Math.max(window.__under, +getComputedStyle(art).opacity);
      }
      if (performance.now() - t0 < 1200) requestAnimationFrame(look);
    };
    requestAnimationFrame(look);
  });
  await page.tap('#open .row:nth-child(1) .check'); await page.waitForTimeout(900);
  const first = await heard(page);
  assert.deepEqual([first.moments, first.finales, first.buzz, await tallies(page)], [['alldone'], [], [12], [131, 11]], 'one light tap, as for any task; no finale; nothing counted');
  assert.ok(first.cues.includes('clear') && !first.cues.includes('cleansweep'));
  assert.deepEqual([await page.textContent('#empty-title'), await page.textContent('#empty-text'), await page.textContent('#clear-done')], ['All done', 'Pull up to sweep clean', 'Sweep clean']);
  const under = await page.evaluate(() => window.__under);
  assert.ok(under < 0.5, `the mark is hardly there while the finished row still crosses it (opacity ${under})`);
  assert.equal(await page.evaluate(() => getComputedStyle(document.getElementById('clear-done'), '::after').animationIterationCount), '3', 'the button beckons a few times, then rests');
  // (when the sweep happened, and when the room began to dim, in the page's own time)
  await page.evaluate(() => {
    document.addEventListener('quiet:sweep', () => { window.__sweptAt = performance.now(); }, { once: true });
    document.addEventListener('quiet:finale', () => { window.__finaleAt = performance.now(); }, { once: true });
    const watch = new MutationObserver(() => {
      if (document.getElementById('moment').hidden) return;
      window.__dimmedAt = performance.now(); watch.disconnect();
      const card = document.getElementById('sweep-card');
      window.__firstSeen = [getComputedStyle(card).opacity, card.querySelector('.moment-title').textContent, document.getElementById('sweep-plus').textContent, getComputedStyle(document.querySelector('#moment .moment-scrim')).opacity];
    });
    watch.observe(document.getElementById('moment'), { attributes: true, attributeFilter: ['hidden'] });
  });
  await page.tap('#clear-done'); await page.waitForTimeout(1300);
  const dimmed = await page.evaluate(() => window.__dimmedAt - window.__sweptAt);
  assert.ok(dimmed >= 110 && dimmed < 700, `the swept rows are seen leaving before the room dims, and the card is not long in coming (${Math.round(dimmed)}ms)`);
  assert.deepEqual(await page.evaluate(() => window.__firstSeen), ['1', 'Clean sweep', '+6', '1'],
    'the card is solid and whole from its first frame (nothing shows through it, nothing is filled in late); the dimming does not fade in as a whole, which would bring the colour and the dark in together');
  const counted = await page.evaluate(() => window.__finaleAt - window.__dimmedAt);
  assert.ok(counted >= 650, `the finale waits for the count to land, so nothing is thrown over the number while it counts (${Math.round(counted)}ms after the card)`);
  assert.deepEqual(await page.evaluate(() => { const scrim = getComputedStyle(document.querySelector('#moment .moment-scrim')); return [document.getElementById('moment').classList.contains('clean'), /saturate/.test(scrim.backdropFilter || scrim.webkitBackdropFilter), document.querySelector('.moment-bloom').classList.contains('on')]; }),
    [true, true, true], 'the room is turned down and its colour drained, and a light has come up behind the card');
  assert.deepEqual(await page.evaluate(() => { const rest = document.getElementById('empty'); return [rest.classList.contains('unsettled'), +getComputedStyle(document.getElementById('empty-title')).opacity]; }), [true, 0],
    'behind the card the list\'s rest still shows the noise: its words wait for the settling');
  const said = await heard(page);
  assert.deepEqual([said.moments, said.finales], [['cleansweep'], ['confetti']], 'the card and the chosen finale, at full size');
  assert.ok(said.cues.includes('cleansweep') && !said.cues.includes('sweep'), 'its own sound: ' + said.cues);
  assert.deepEqual(said.buzz, [[14, 70, 14, 70, 34]], 'and its own pattern');
  assert.deepEqual([await page.isVisible('#sweep-card'), await page.isVisible('#finale'), await page.isVisible('#tally'), await page.isVisible('#unlock-card')], [true, true, false, false]);
  assert.equal(await page.textContent('#sweep-card .moment-title'), 'Clean sweep');
  assert.deepEqual(await texts(page, 'sweep-plus', 'sweep-total', 'sweep-next', 'sweep-count'), ['+6', '137', '33 to Party poppers', '12 clean sweeps']);
  assert.equal(await page.evaluate(() => getComputedStyle(document.getElementById('sweep-arc')).getPropertyValue('--p').trim()), '34', 'the ring stands at the share of the way to the next reward (17 of 50)');
  assert.deepEqual(await tallies(page), [137, 12]);
  const card = await boxOf(page, '#sweep-card'), toast = await boxOf(page, '#toast'), size = page.viewportSize();
  assert.ok(card.top >= 0 && card.bottom <= toast.top - 8 && card.left >= 8 && card.right <= size.width - 8, `the card is whole, and clear of the toast (${JSON.stringify(card)})`);
  assert.equal(await page.evaluate(() => { const r = document.getElementById('toast-undo').getBoundingClientRect(); return document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)?.id; }), 'toast-undo', 'Undo is above the dimming, in reach');
  // a touch sends it away; the list is all quiet, here and on the Lists screen
  await page.tap('#sweep-card'); await page.waitForTimeout(500);
  assert.equal(await page.isVisible('#moment'), false);
  assert.deepEqual([await page.textContent('#empty-title'), await page.textContent('#count'), await page.locator('#empty .quiet-art path').count(), await page.getAttribute('#empty', 'data-kind')], ['All quiet', 'All quiet', 3, 'quiet']);
  assert.deepEqual(await page.evaluate(() => ['unsettled', 'settle'].map(name => document.getElementById('empty').classList.contains(name))), [false, true], 'as the card leaves, the waves are seen settling to one still line');
  assert.equal(await page.isVisible('#done-wrap'), false);
  // Undo: the tasks, both counts, and the list's state
  await page.tap('#toast-undo'); await page.waitForTimeout(500);
  assert.deepEqual(await tallies(page), [131, 11]);
  assert.deepEqual([(await stored(page)).lists[0].tasks.length, await page.textContent('#empty-title')], [6, 'All done']);
  // Undo while the card is up: the card and the finale go quietly with it
  await page.tap('#clear-done'); await page.waitForTimeout(800);
  assert.equal(await page.isVisible('#sweep-card'), true);
  await page.tap('#toast-undo'); await page.waitForTimeout(350);
  assert.deepEqual([await page.isVisible('#moment'), await page.isVisible('#finale'), await page.isVisible('#tally')], [false, false, false], 'Undo dismisses the celebration');
  assert.deepEqual(await tallies(page), [131, 11]);
  // left alone, the card goes by itself; Escape sends it away too
  await heard(page);
  await page.tap('#clear-done'); await page.waitForTimeout(5300);
  assert.equal(await page.isVisible('#moment'), false, 'it never stays in the way');
  assert.deepEqual((await heard(page)).cues.map(c => c.replace(/:skipped$/, '')), ['cleansweep'], 'and goes quietly: the sweep had its one cue');
  assert.deepEqual(await tallies(page), [137, 12]);
  await page.tap('#back'); await page.waitForTimeout(500);
  assert.deepEqual([await page.textContent('#lists .tile-row:nth-child(1) .tile-count'), await page.textContent('#tally-chip')], ['All quiet', '137 cleared']);
  await layoutChecks(page);
});

// 3. A sweep that reaches a reward is followed by its unlock card. "Use it now" applies it at once; Later leaves it for the
//    Rewards sheet; Undo takes the sweep back and, with it, what was put to use.
const unlockOne = watched(async page => {
  assert.equal(await page.getAttribute('html', 'data-theme'), 'jewel');
  await page.tap('#open .row:nth-child(1) .check'); await page.waitForTimeout(800);
  await heard(page);
  const toUnlock = async () => {       // a clean sweep from 226 to 232: past Deep Sea at 230. A touch on its card moves on to the unlock card.
    await page.tap('#clear-done'); await page.waitForTimeout(1200);      // (the news turns over as the count lands)
    assert.equal(await page.textContent('#sweep-next'), 'Deep Sea unlocked');
    assert.equal(await page.evaluate(() => getComputedStyle(document.getElementById('sweep-arc')).getPropertyValue('--p').trim()), '100', 'the ring closes on the reward');
    await page.tap('#sweep-card'); await page.waitForTimeout(600);
  };
  await toUnlock();
  const said = await heard(page);
  assert.deepEqual(said.moments, ['cleansweep', 'unlock']);
  assert.ok(said.cues.includes('unlock'), 'the unlock sound: ' + said.cues);
  assert.deepEqual([await page.isVisible('#unlock-card'), await page.isVisible('#sweep-card')], [true, false], 'one card follows the other');
  assert.deepEqual(await texts(page, 'unlock-kicker', 'unlock-title', 'unlock-text', 'unlock-at', 'unlock-use'), ['Unlocked', 'Deep Sea', 'A new look for the whole app.', "You've cleared 232 tasks.", 'Use it now']);
  assert.deepEqual(await page.evaluate(() => { const card = document.getElementById('unlock-card'); return [card.getAttribute('aria-modal'), card.getAttribute('aria-labelledby'), document.getElementById('home').inert, document.getElementById('list').inert]; }),
    ['true', 'unlock-kicker unlock-title', true, true], 'a modal dialog: what is behind it is out of reach');
  assert.equal(await page.locator('#unlock-list .rw-swatch[data-kind="theme"] .chip-deepsea').count(), 1, 'with a swatch of the theme itself');
  assert.equal(await page.evaluate(() => document.activeElement.id), 'unlock-use', 'the keyboard is on the card');
  await page.keyboard.press('Tab'); assert.equal(await page.evaluate(() => document.activeElement.id), 'unlock-later');
  await page.keyboard.press('Tab'); assert.equal(await page.evaluate(() => document.activeElement.id), 'unlock-use', 'and stays on it');
  await layoutChecks(page);
  await page.tap('#unlock-use'); await page.waitForTimeout(450);
  assert.deepEqual([await page.getAttribute('html', 'data-theme'), (await uiPrefs(page)).theme, await page.isVisible('#moment')], ['deepsea', 'deepsea', false], 'applied at once');
  // Undo: the sweep is taken back, 226 no longer reaches Deep Sea, and the look goes back to what it was
  await page.tap('#toast-undo'); await page.waitForTimeout(500);
  assert.deepEqual([await tallies(page), await page.getAttribute('html', 'data-theme'), (await uiPrefs(page)).theme], [[226, 3], 'jewel', 'jewel']);
  // Later (here with Escape): nothing changes, and it waits under Rewards
  await toUnlock();
  await heard(page);
  await page.keyboard.press('Escape'); await page.waitForTimeout(450);
  assert.deepEqual([await page.isVisible('#moment'), await page.getAttribute('html', 'data-theme')], [false, 'jewel']);
  assert.deepEqual((await heard(page)).cues.map(c => c.replace(/:skipped$/, '')), ['dismiss'], 'sent away by the person: one soft cue, as a sheet has');
  await page.tap('#back'); await page.waitForTimeout(500);
  await page.tap('#open-rewards'); await page.waitForTimeout(500);
  assert.equal(await page.getAttribute('#rw-path .rung[data-id="deepsea"]', 'data-state'), 'open');
  await page.tap('#rw-path .rung[data-id="deepsea"] .rung-main'); await page.waitForTimeout(300);
  assert.deepEqual([await page.getAttribute('html', 'data-theme'), await page.getAttribute('#rw-path .rung[data-id="deepsea"]', 'data-state'), (await uiPrefs(page)).theme], ['deepsea', 'use', 'deepsea']);
  await page.evaluate(() => document.getElementById('rewards-dialog').close()); await page.waitForTimeout(300);
  // with the sweep's Undo long gone, the look stays: what is in use is never taken away
  await page.reload(); await page.waitForSelector('#lists .tile-row');
  assert.equal(await page.getAttribute('html', 'data-theme'), 'deepsea');
});

// 4. A first big sweep crosses several rewards: they arrive together on one card, after the pill (tasks were left open).
const unlockMany = watched(async page => {
  await page.tap('#clear-done'); await page.waitForTimeout(1250);      // (the news turns over as the count lands)
  assert.deepEqual(await texts(page, 'tally-total', 'tally-next', 'tally-plus'), ['36 cleared', '3 rewards unlocked', '+36'], 'the pill says it as the card will');
  await page.waitForTimeout(750);
  const said = await heard(page);
  assert.deepEqual([said.moments, said.finales.at(-1)], [['tally', 'unlock'], 'fireworks'], 'the count-up, then one card; the new finale shows itself');
  assert.deepEqual([await page.isVisible('#unlock-card'), await page.isVisible('#tally')], [true, false]);
  assert.deepEqual(await texts(page, 'unlock-kicker', 'unlock-title', 'unlock-text', 'unlock-at', 'unlock-use'), ['', '3 rewards unlocked', 'Use them now, or choose later under Rewards.', "You've cleared 36 tasks.", 'Use them now']);
  assert.equal(await page.isVisible('#unlock-kicker'), false, 'the title says it already');
  assert.match(await page.evaluate(() => { const scrim = getComputedStyle(document.querySelector('#moment .moment-scrim')); return scrim.backdropFilter || scrim.webkitBackdropFilter; }), /saturate\(0\.2\)/,
    'with no clean sweep before it, the room behind the card is drained too: a warm list dimmed does not go brown');
  assert.deepEqual(await page.$$eval('#unlock-list li', rows => rows.map(r => r.textContent)), ['FireworksFinale · 5 cleared', 'GlassSounds · 15 cleared', 'Neon ArcadeTheme · 30 cleared']);
  await layoutChecks(page);
  // a tap outside the card is "Later": nothing is put to use
  await page.touchscreen.tap(12, 80); await page.waitForTimeout(450);
  assert.deepEqual([await page.isVisible('#moment'), await page.getAttribute('html', 'data-theme')], [false, 'jewel']);
  await page.tap('#toast-undo'); await page.waitForTimeout(450);
  assert.deepEqual(await tallies(page), [0, 0]);
  // again, and use them: the newest theme, sound pack and finale all at once
  await page.tap('#clear-done'); await page.waitForTimeout(2100);
  await heard(page);
  await page.tap('#unlock-use'); await page.waitForTimeout(450);
  let ui = await uiPrefs(page);
  assert.deepEqual([await page.getAttribute('html', 'data-theme'), ui.theme, ui.sounds, ui.finale], ['neon', 'neon', 'glass', 'fireworks']);
  assert.deepEqual((await heard(page)).cues, ['demo'], 'the new sounds introduce themselves');
  // Undo puts all three back with the sweep
  await page.tap('#toast-undo'); await page.waitForTimeout(500);
  ui = await uiPrefs(page);
  assert.deepEqual([await tallies(page), await page.getAttribute('html', 'data-theme'), ui.theme, ui.sounds, ui.finale], [[0, 0], 'jewel', 'jewel', 'classic', 'confetti']);
});

// 5. From the Lists screen: the same count-up for a list with tasks left, and the same clean-sweep card for one with none,
//    played over the Lists screen; the count beside the streak answers.
const listsScreenSweep = watched(async page => {
  await page.tap('#back'); await page.waitForTimeout(600);
  await settled(page);
  assert.equal(await page.textContent('#tally-chip'), '130 cleared');
  assert.match(await page.getAttribute('#tally-chip', 'aria-label'), /^130 cleared\. Rewards: 40 to Party poppers$/);
  const chip = await boxOf(page, '#tally-chip');
  assert.ok(chip.height >= 30 && await page.evaluate(() => { const r = document.getElementById('tally-chip').getBoundingClientRect(); return document.elementFromPoint(r.left + r.width / 2, r.top - 4) === document.getElementById('tally-chip'); }), 'its touch target is taller than it looks');
  // the two-stop swipe on a list with tasks left open
  const t = await center(page, '#lists .tile-row:nth-child(2) .tile-open');
  let f = await hand(page);
  await f.down(t); await f.to({ x: t.x - 125, y: t.y }, 8); await page.waitForTimeout(350);
  assert.ok((await heard(page)).cues.includes('arm'), 'the sweep stop arms with the arming cue');
  await page.evaluate(() => {
    document.getElementById('lists').classList.add('glint');          // (as if the screen had just been come back to: its light pass still crossing)
    const before = document.getElementById('tally-chip');
    document.addEventListener('quiet:moment', () => {
      const chip = document.getElementById('tally-chip');
      window.__atPill = [chip.textContent, document.getElementById('tally-total').textContent, chip === before, getComputedStyle(chip).animationName,
        document.getAnimations().some(a => a.animationName === 'tile-in' && a.playState === 'running')];
    }, { once: true });
  });
  await f.up(1300);
  let said = await heard(page);
  assert.deepEqual([said.moments, said.finales, await page.getAttribute('#app', 'data-view')], [['tally'], [], 'home']);
  assert.deepEqual(await page.evaluate(() => window.__atPill), ['132 cleared', '130 cleared', true, 'none', false],
    'one number counts up (the pill\'s; the chip is simply at the new total), the chip is the same one, updated in place, and no tile comes in again');
  assert.deepEqual(await texts(page, 'tally-total', 'tally-plus'), ['132 cleared', '+2']);
  assert.equal(await page.textContent('#tally-chip'), '132 cleared', 'the count on the Lists screen moves with it');
  assert.deepEqual(await tallies(page), [132, 0]);
  await page.tap('#toast-undo'); await page.waitForTimeout(500);
  assert.equal(await page.textContent('#tally-chip'), '130 cleared');
  // a finished list, swept from here: the clean-sweep card over the Lists screen
  const g = await center(page, '#lists .tile-row:nth-child(3) .tile-open');
  f = await hand(page);
  await f.down(g); await f.to({ x: g.x - 125, y: g.y }, 8); await page.waitForTimeout(350);
  await page.evaluate(() => {
    const watch = new MutationObserver(() => { if (document.getElementById('moment').hidden) return; watch.disconnect(); window.__firstSeen = [getComputedStyle(document.getElementById('sweep-card')).opacity, document.getElementById('sweep-plus').textContent]; });
    watch.observe(document.getElementById('moment'), { attributes: true, attributeFilter: ['hidden'] });
  });
  await f.up(1200);
  assert.deepEqual(await page.evaluate(() => window.__firstSeen), ['1', '+3'], 'over the Lists screen too, the card is solid and says "+3" from its first frame');
  said = await heard(page);
  assert.deepEqual([said.moments, said.finales, await page.getAttribute('#app', 'data-view')], [['cleansweep'], ['confetti'], 'home']);
  assert.ok(said.cues.includes('cleansweep'));
  assert.deepEqual(await texts(page, 'sweep-plus', 'sweep-total', 'sweep-count'), ['+3', '133', 'Your first clean sweep']);
  assert.deepEqual(await page.evaluate(() => [getComputedStyle(document.getElementById('sweep-plus')).getPropertyValue('--h').trim(), document.documentElement.style.getPropertyValue('--h').trim()]), ['152', '80'],
    'its "+3" wears the swept list\'s colour (green), not the open list\'s (marigold)');
  await page.tap('#sweep-card'); await page.waitForTimeout(500);
  assert.deepEqual([await page.isVisible('#moment'), await page.textContent('#lists .tile-row:nth-child(3) .tile-count'), await page.textContent('#tally-chip')], [false, 'All quiet', '133 cleared']);
  assert.equal(await page.locator('#lists .tile-row:nth-child(3)[data-can-sweep]').count(), 0);
  await page.tap('#toast-undo'); await page.waitForTimeout(500);
  assert.deepEqual([await tallies(page), await page.textContent('#lists .tile-row:nth-child(3) .tile-count')], [[130, 0], 'All done']);
  await layoutChecks(page);
});

// 6. The Rewards sheet: one number, what is next, the whole path with each rung's state, and no trophies anywhere.
const rewardsSheet = watched(async page => {
  await goHome(page);
  assert.equal(await page.getAttribute('#open-rewards', 'aria-label'), 'Rewards');
  await page.click('#open-rewards'); await page.waitForTimeout(500);
  assert.equal(await page.textContent('#rewards-title'), 'Rewards');
  assert.deepEqual(await texts(page, 'rw-total', 'rw-next', 'rw-left', 'rw-sweeps', 'rw-streak'), ['137', 'Next: Party poppers', '33 to go', '12 clean sweeps', '3-day streak']);
  assert.equal(await page.textContent('.rw-rule'), 'Finish tasks, then sweep them away. Every task you sweep counts.');
  assert.equal(await page.evaluate(() => /troph/i.test(document.body.innerHTML)), false, 'no trophies anywhere');
  const rows = await page.$$eval('#rw-path .rung', list => list.map(r => `${r.querySelector('b').textContent} | ${r.querySelector('small').textContent} | ${r.dataset.state}`));
  assert.deepEqual(rows, [
    'Confetti | Finale · In use | use', 'Fireworks | Finale · 5 cleared · Tap to use | open', 'Glass | Sounds · 15 cleared · Tap to use | open', 'Neon Arcade | Theme · 30 cleared · Tap to use | open',
    'Petal storm | Finale · 50 cleared · Tap to use | open', 'Wood | Sounds · 80 cleared · Tap to use | open', 'Aurora | Theme · 120 cleared · Tap to use | open', 'Party poppers | Locked. Finale · 170 cleared · 33 to go | next',
    'Deep Sea | Locked. Theme · 230 cleared | locked', 'Arcade | Locked. Sounds · 300 cleared | locked', 'Shooting stars | Locked. Finale · 400 cleared | locked',
    'Blossom | Locked. Theme · 520 cleared | locked', 'Hush | Locked. Sounds · 650 cleared | locked', 'Moonstone | Locked. Theme · 800 cleared | locked',
    'Supernova | Locked. Finale · 1,000 cleared | locked', 'Black Gold | Locked. Theme · 1,500 cleared | locked']);
  assert.equal(await page.evaluate(() => [...document.querySelectorAll('#rw-path .rung small .sep')].some(sep => {
    const r = sep.getBoundingClientRect(), edge = sep.closest('.phrases').getBoundingClientRect().left;
    return r.right > edge + 1 && r.left < edge + 2;           // a dot drawn at the start of a line (one that starts a line is pulled out of sight)
  })), false, 'no line of a rung starts with a dot');
  assert.equal(await page.evaluate(() => [...document.querySelectorAll('#rw-path .rung small .sep')].some(sep => sep.getBoundingClientRect().top !== sep.nextElementSibling.getBoundingClientRect().top)), false, 'no line of a rung ends with a dot');
  assert.equal(await page.locator('#rw-path .rung:is([data-state="locked"], [data-state="next"]) small svg use[href="#i-lock"]').count(), 9, 'locked rungs wear a padlock as well as the word');
  assert.equal(await page.evaluate(() => getComputedStyle(document.querySelector('#rw-path .rung[data-id="poppers"] .rung-bar')).getPropertyValue('--p').trim()), '34', 'the next one shows how far along it is');
  assert.deepEqual(await page.$$eval('#rw-path .preview-btn', list => [list.length, list[0].getAttribute('aria-label'), list.at(-1).getAttribute('aria-label')]), [16, 'Preview Confetti', 'Preview Black Gold, still locked']);
  const small = await page.$$eval('#rw-path .rung-main, #rw-path .preview-btn', list => list.map(n => n.getBoundingClientRect()).filter(r => r.width < 44 || r.height < 44).length);
  assert.equal(small, 0, 'every row and every Preview is a full-size target');
  await layoutChecks(page);
  // an unlocked rung: a tap puts it to use, in place
  await page.click('#rw-path .rung[data-id="fireworks"] .rung-main'); await page.waitForTimeout(250);
  assert.deepEqual(await page.$$eval('#rw-path .rung[data-kind="finale"]', list => list.map(r => `${r.dataset.id}:${r.dataset.state}:${r.querySelector('.rung-main').getAttribute('aria-pressed')}`).slice(0, 3)), ['confetti:open:false', 'fireworks:use:true', 'petals:open:false']);
  assert.equal((await uiPrefs(page)).finale, 'fireworks');
  assert.equal(await page.textContent('#trying-text'), 'Fireworks is in use');
  // a locked one: nothing is chosen, and it says what unlocks it
  const before = await page.evaluate(() => localStorage.getItem('quiet-list-ui'));
  await page.click('#rw-path .rung[data-id="deepsea"] .rung-main'); await page.waitForTimeout(250);
  assert.equal(await page.textContent('#trying-text'), 'Deep Sea unlocks at 230 tasks cleared. 93 to go.');
  assert.deepEqual([await page.evaluate(() => localStorage.getItem('quiet-list-ui')), await page.getAttribute('html', 'data-theme'), (await heard(page)).cues.at(-1)], [before, 'jewel', 'nope']);
  await page.evaluate(() => document.getElementById('rewards-dialog').close()); await page.waitForTimeout(300);
  // the chosen finale is the one a clean sweep plays, and it is kept
  await page.reload(); await page.waitForSelector('#lists .tile-row'); await page.waitForTimeout(400);
  await page.focus('#lists .tile-row:nth-child(3) .tile-open'); await page.keyboard.press('s'); await page.waitForTimeout(1200);
  assert.deepEqual((await heard(page)).finales, ['fireworks']);
  await page.keyboard.press('Escape'); await page.waitForTimeout(400);
  assert.equal(await page.isVisible('#moment'), false);
});

// 7. Previews. A finale plays inside the sheet, a sound pack plays its phrase, a theme is put on for about six seconds and
//    then taken off again. Nothing is chosen, earned or stored; and the sheet does not move by a pixel, with or without the
//    browser's scroll anchoring (an iPhone has none). It used to jump to the top: the note was shown above the list, in
//    the part that scrolls, and scrolled to.
const rewardPreviews = (calm = false) => watched(async page => {
  await page.evaluate(() => { window.__packs = []; document.addEventListener('quiet:cue', e => { if (e.detail.name === 'demo') window.__packs.push(e.detail.pack); }); });
  await goHome(page);
  await page.click('#open-rewards'); await page.waitForTimeout(500);
  const kept = await page.evaluate(() => [localStorage.getItem('quiet-list-v1'), localStorage.getItem('quiet-list-ui')]);
  // (where everything is: the sheet may gain room at its foot while a note is up, so the last reward can be scrolled clear
  // of it, but nothing on show moves)
  const place = () => page.evaluate(() => { const body = document.getElementById('rewards-body'), tops = [...document.querySelectorAll('#rw-path .rung')].map(r => Math.round(r.getBoundingClientRect().top * 10) / 10);
    return { scrollTop: body.scrollTop, tops }; });
  const preview = async id => {            // a real press on a button that is already on show (so nothing but the app could move the sheet)
    const sel = `#rw-path .rung[data-id="${id}"] .preview-btn`;
    assert.ok(await page.evaluate(sel => { const r = document.querySelector(sel).getBoundingClientRect(), b = document.getElementById('rewards-body').getBoundingClientRect(); return r.top >= b.top && r.bottom <= b.bottom; }, sel), `${id}: its Preview button is in view`);
    await page.click(sel); await page.waitForTimeout(300);
  };
  for (const anchoring of ['auto', 'none']) {
    await page.evaluate(a => { const body = document.getElementById('rewards-body'); body.style.overflowAnchor = a; body.scrollTop = body.scrollHeight; }, anchoring);
    await page.waitForTimeout(200);
    const was = await place();
    assert.ok(was.scrollTop > 300, `the sheet is scrolled well down (${was.scrollTop})`);
    // a locked finale
    await heard(page);
    await preview('supernova');
    assert.deepEqual(await place(), was, `finale preview, anchoring ${anchoring}: the sheet has not moved`);
    assert.deepEqual((await heard(page)).finales, [calm ? 'supernova:still' : 'supernova']);
    assert.deepEqual([await page.isVisible('#rewards-canvas'), await page.isVisible('#finale'), await page.isVisible('#moment'), await page.isVisible('#banner')], [!calm, false, false, false], calm ? 'Reduce Motion: said, not played' : 'played inside the sheet, never on the main screen');
    assert.match(await page.textContent('#trying-text'), calm ? /^Previewing Supernova\. Reduce Motion is on, so it is not played\.$/ : /^Previewing Supernova$/);
    // a locked sound pack
    await preview('hush');
    assert.deepEqual(await place(), was, `sound preview, anchoring ${anchoring}`);
    assert.deepEqual(await page.evaluate(() => window.__packs.splice(0)), ['hush'], 'the pack plays its own phrase');
    assert.equal(await page.textContent('#trying-text'), 'Playing Hush');
    // a locked theme: on for a while, with a way to stop
    await preview('gilt');
    assert.deepEqual(await place(), was, `theme preview, anchoring ${anchoring}`);
    assert.deepEqual([await page.getAttribute('html', 'data-theme'), await page.textContent('#trying-text'), await page.isVisible('#trying-stop')], ['gilt', 'Previewing Black Gold', true]);
    assert.equal((await uiPrefs(page)).theme, undefined, 'the theme is on show, not chosen');
    const note = await boxOf(page, '#trying'), body = await boxOf(page, '#rewards-dialog');
    assert.ok(note.top > body.top && note.bottom < body.bottom && note.left >= body.left + 8 && note.right <= body.right - 8, 'its note is on the sheet, fully on show');
    assert.equal(await page.evaluate(() => document.getElementById('rewards-body').contains(document.getElementById('trying'))), false, 'and outside the part that scrolls');
    if (anchoring === 'auto') {
      await page.waitForTimeout(6100);         // left alone, it goes back by itself
      assert.deepEqual([await page.getAttribute('html', 'data-theme'), await page.textContent('#trying-text')], ['jewel', 'Back to Jewel']);
    } else {
      await page.click('#trying-stop'); await page.waitForTimeout(200);      // or at once, when asked
      assert.equal(await page.getAttribute('html', 'data-theme'), 'jewel');
    }
    assert.deepEqual(await place(), was, `after the theme went back, anchoring ${anchoring}`);
  }
  // part of the way down, too; and one preview straight after another
  await page.evaluate(() => { document.getElementById('rewards-body').scrollTop = 260; }); await page.waitForTimeout(200);
  const mid = await place();
  await preview('aurora'); await preview('petals'); await preview('wood');
  assert.deepEqual(await place(), mid);
  assert.equal(await page.getAttribute('html', 'data-theme'), 'jewel', 'starting another preview ends the theme preview');
  // closing the sheet ends a theme preview at once
  await preview('aurora');
  assert.equal(await page.getAttribute('html', 'data-theme'), 'aurora');
  await page.evaluate(() => document.getElementById('rewards-dialog').close()); await page.waitForTimeout(350);
  assert.equal(await page.getAttribute('html', 'data-theme'), 'jewel');
  // nothing was earned, chosen or stored by any of it
  assert.deepEqual(await page.evaluate(() => [localStorage.getItem('quiet-list-v1'), localStorage.getItem('quiet-list-ui')]), kept);
  assert.deepEqual((await heard(page)).moments, []);
  await page.click('#open-rewards'); await page.waitForTimeout(450);
  assert.equal(await page.getAttribute('#rw-path .rung[data-id="confetti"]', 'data-state'), 'use');
  assert.equal(await page.locator('#rw-path .rung[data-state="use"]').count(), 1, 'only what was there from the start is in use (the free themes and sounds are chosen in Settings)');
  await layoutChecks(page);
  // while another theme is on preview, a tap on the one in use ends the preview: the note is true, and there is nothing left to stop
  await page.click('#rw-path .rung[data-id="aurora"] .rung-main'); await page.waitForTimeout(250);
  await preview('neon');
  assert.equal(await page.getAttribute('html', 'data-theme'), 'neon');
  await page.click('#rw-path .rung[data-id="aurora"] .rung-main'); await page.waitForTimeout(250);
  assert.deepEqual([await page.getAttribute('html', 'data-theme'), await page.textContent('#trying-text'), await page.isVisible('#trying-stop'), (await uiPrefs(page)).theme], ['aurora', 'Aurora is in use', false, 'aurora']);
});

// 8. Settings: a theme or sound pack not yet earned wears a padlock and its total; choosing one explains and changes nothing.
const lockedPickers = watched(async page => {
  await goHome(page);
  await page.click('#open-settings'); await page.waitForTimeout(450);
  assert.deepEqual(await page.$$eval('#theme-choice label[data-locked]', list => list.map(l => `${l.querySelector('input').value} ${l.querySelector('.lock-at').textContent}`)),
    ['deepsea 230 tasks cleared unlocks it', 'blossom 520 tasks cleared unlocks it', 'moonstone 800 tasks cleared unlocks it', 'gilt 1,500 tasks cleared unlocks it']);
  assert.deepEqual(await page.$$eval('#sounds-choice label[data-locked]', list => list.map(l => `${l.querySelector('input').value} ${l.querySelector('.lock-at').textContent}`)),
    ['arcade 300 tasks cleared unlocks it', 'hush 650 tasks cleared unlocks it']);
  assert.equal(await page.locator('#theme-choice label[data-locked] .lock-at svg, #sounds-choice label[data-locked] .lock-at svg').count(), 6, 'a padlock on each');
  const packs = await page.locator('#sounds-choice').ariaSnapshot();
  for (const name of ['Arcade, locked. 300 tasks cleared unlocks it', 'Glass']) assert.ok(packs.includes(`radio "${name}"`), `named as a locked look is (or plainly, once earned): ${name} in ${packs}`);
  assert.deepEqual([await page.getAttribute('#theme-deepsea', 'aria-label'), await page.getAttribute('#theme-jewel', 'aria-label')], ['Deep Sea, locked. 230 tasks cleared unlocks it', null]);
  assert.equal(await page.locator('#theme-choice input:disabled, #sounds-choice input:disabled').count(), 0, 'none is dead: each can be asked about');
  await heard(page);
  // a locked theme
  await fineTune(page); await heard(page);
  await page.click('#theme-deepsea', { force: true }); await page.waitForTimeout(150);
  assert.deepEqual([await page.getAttribute('html', 'data-theme'), await page.isChecked('#theme-jewel'), await page.isChecked('#theme-deepsea'), (await uiPrefs(page)).theme], ['jewel', true, false, undefined], 'the choice stays where it was');
  assert.equal(await page.textContent('#settings-status'), 'Deep Sea unlocks at 230 tasks cleared. 93 to go. See the whole path');
  assert.deepEqual((await heard(page)).cues, ['nope']);
  await page.click('#settings-status .link-btn'); await page.waitForTimeout(450);
  assert.equal(await isOpen(page, 'rewards-dialog'), true, 'the whole path is a tap away');
  await page.evaluate(() => document.getElementById('rewards-dialog').close()); await page.waitForTimeout(300);
  await heard(page);
  // a locked sound pack
  await page.click('#sounds-hush', { force: true }); await page.waitForTimeout(150);
  assert.deepEqual([await page.isChecked('#sounds-classic'), (await uiPrefs(page)).sounds], [true, undefined]);
  assert.equal(await page.textContent('#settings-status'), 'Hush unlocks at 650 tasks cleared. 513 to go. See the whole path');
  // what is earned (or free) is chosen as before
  await page.check('#theme-aurora', { force: true }); await page.waitForTimeout(150);
  assert.deepEqual([await page.getAttribute('html', 'data-theme'), (await uiPrefs(page)).theme], ['aurora', 'aurora']);
  await page.click('#sounds-wood', { force: true }); await page.waitForTimeout(150);
  assert.equal((await uiPrefs(page)).sounds, 'wood');
  await page.check('#theme-light', { force: true }); await page.waitForTimeout(150);
  assert.equal(await page.getAttribute('html', 'data-theme'), 'light');
  await layoutChecks(page);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
});

// 9. Before this version themes and sound packs were free to choose, and finales were earned by clearing whole lists. What a
//    device was using when it first runs this version stays unlocked there for good; nothing else is given away.
const grandfathered = async page => {
  // as a device arrives from the version before: Black Gold, Hush and Supernova in use, and 50 lists cleared the old way (250 tasks cleared now)
  await page.evaluate(() => localStorage.setItem('quiet-list-ui', JSON.stringify({ theme: 'gilt', sounds: 'hush', finale: 'supernova' })));
  await page.reload(); await page.waitForSelector('#open .row'); await page.waitForTimeout(400);
  assert.deepEqual(await page.evaluate(() => [document.documentElement.dataset.theme, JSON.parse(localStorage.getItem('quiet-list-ui')).kept]), ['gilt', { theme: 'gilt', sounds: 'hush', finale: 'supernova' }]);
  await goHome(page);
  assert.equal(await page.textContent('#tally-chip'), '250 cleared');
  await page.click('#open-rewards'); await page.waitForTimeout(450);
  const states = () => page.$$eval('#rw-path .rung', list => Object.fromEntries(list.map(r => [r.dataset.id, r.dataset.state])));
  let now = await states();
  assert.deepEqual([now.gilt, now.hush, now.supernova], ['use', 'use', 'use'], 'what was in use is still in use, far above the count');
  assert.deepEqual([now.deepsea, now.arcade, now.stars, now.blossom, now.moonstone], ['open', 'next', 'locked', 'locked', 'locked'], 'everything else follows the count: 250 reaches Deep Sea, and no further');
  // changing away and back is allowed, here, for good
  await page.click('#rw-path .rung[data-id="confetti"] .rung-main'); await page.waitForTimeout(200);
  await page.click('#rw-path .rung[data-id="supernova"] .rung-main'); await page.waitForTimeout(200);
  assert.equal((await states()).supernova, 'use');
  await page.evaluate(() => document.getElementById('rewards-dialog').close()); await page.waitForTimeout(300);
  await page.click('#open-settings'); await page.waitForTimeout(450);
  assert.deepEqual(await page.$$eval('#theme-choice label[data-locked] input, #sounds-choice label[data-locked] input', list => list.map(i => i.value).sort()), ['arcade', 'blossom', 'moonstone'], 'kept ones wear no lock');
  await fineTune(page);
  await page.check('#theme-jewel', { force: true }); await page.waitForTimeout(150);
  await page.check('#theme-gilt', { force: true }); await page.waitForTimeout(150);
  assert.equal(await page.getAttribute('html', 'data-theme'), 'gilt');
  await page.click('#sounds-classic', { force: true }); await page.click('#sounds-hush', { force: true }); await page.waitForTimeout(150);
  assert.equal((await uiPrefs(page)).sounds, 'hush');
  await page.evaluate(() => document.getElementById('settings-dialog').close());
  // a finale that had been chosen but never earned the old way was not in use, and is not kept; Balloons is gone, and falls back to Confetti.
  // The live version's Gem shower and Aurora wave (earned at 10 and 25 lists) stay as the finales that took their places.
  for (const [finale, cleared, kept] of [['supernova', 3, 'confetti'], ['balloons', 50, 'confetti'], ['fireworks', 3, 'fireworks'], ['gems', 12, 'petals'], ['aurora', 30, 'stars'], ['aurora', 24, 'confetti']]) {
    await page.evaluate(([finale, cleared]) => {
      localStorage.setItem('quiet-list-ui', JSON.stringify({ finale }));
      const doc = JSON.parse(localStorage.getItem('quiet-list-v1')); doc.stats = { cleared }; localStorage.setItem('quiet-list-v1', JSON.stringify(doc));
    }, [finale, cleared]);
    await page.reload(); await page.waitForSelector('#app[data-view]'); await page.waitForTimeout(400);
    assert.equal((await uiPrefs(page)).kept.finale, kept, `${finale} at ${cleared} lists cleared`);
    await page.evaluate(() => document.getElementById('open-rewards').click()); await page.waitForTimeout(400);
    now = await states();
    assert.equal(Object.keys(now).find(id => ['confetti', 'fireworks', 'petals', 'poppers', 'stars', 'supernova'].includes(id) && now[id] === 'use'), kept, 'and that is the finale in use');
    await page.evaluate(() => document.getElementById('rewards-dialog').close());
  }
};

// 10. Past the last rung the count goes on: the ring fills toward the next 500, and each 500 collects one gold star, with a
//     line of news in the pill and no card.
const starHorizon = watched(async page => {
  await page.tap('#clear-done'); await page.waitForTimeout(1300);
  assert.deepEqual(await texts(page, 'tally-total', 'tally-next'), ['2,002 cleared', 'Another 500. A star for that.']);
  assert.equal(await page.getAttribute('#tally', 'aria-label'), '2,002 tasks cleared. Another 500. A star for that. Open Rewards.', 'one full stop, not two');
  assert.equal(await page.locator('#tally[data-star] #tally-next svg use[href="#i-star"]').count(), 1, 'the star is shown, not only named');
  await page.waitForTimeout(1400);
  const said = await heard(page);
  assert.deepEqual([said.moments, await page.isVisible('#moment')], [['tally'], false], 'no card: a star is a line of news');
  await page.tap('#back'); await page.waitForTimeout(500);
  assert.deepEqual([await page.textContent('#tally-chip'), await page.textContent('#tally-chip .tally-stars'), await page.getAttribute('#tally-chip', 'aria-label')], ['2,002 cleared1', '1', '2,002 cleared. Rewards: 498 to the next star, 1 gold star']);
  await page.tap('#tally-chip'); await page.waitForTimeout(450);
  assert.deepEqual(await texts(page, 'rw-total', 'rw-next', 'rw-left', 'rw-stars'), ['2,002', 'Next: a gold star', '498 to go', '1 gold star']);
  const hero = await ringShare(page, '#rw-total', '.rw-ring');
  assert.ok(hero <= 0.66, `four figures stay inside the ring (${hero.toFixed(2)} of its width)`);
  assert.equal(await page.locator('#rw-path .rung:is([data-state="locked"], [data-state="next"])').count(), 0, 'every reward on the path is unlocked');
  await page.evaluate(() => document.getElementById('rewards-dialog').close()); await page.waitForTimeout(300);
  // a clean sweep that collects a star says so on its card
  await page.tap('#toast-undo'); await page.waitForTimeout(400);
  await page.tap('#lists .tile-row:nth-child(1) .tile-open'); await page.waitForTimeout(500);
  for (let i = 0; i < 2; i++) { await page.tap('#open .row:nth-child(1) .check'); await page.waitForTimeout(700); }
  await page.tap('#clear-done'); await page.waitForTimeout(1400);   // (the news turns over once the count has landed)
  assert.deepEqual(await texts(page, 'sweep-plus', 'sweep-total', 'sweep-next'), ['+8', '2,004', 'Another 500. A star for that.']);
  const onCard = await ringShare(page, '#sweep-total', '#sweep-card .moment-ring');
  assert.ok(onCard <= 0.66, `and inside the card's ring (${onCard.toFixed(2)})`);
  assert.equal(await page.locator('#sweep-card[data-star] #sweep-next svg').count(), 1);
  await page.waitForTimeout(5000);
  assert.deepEqual([await page.isVisible('#moment'), (await heard(page)).moments.includes('unlock')], [false, false]);
});

// 11. Everything the reward system draws keeps its contrast in all ten themes, as solid and as frosted glass at 100%, with a
//     warm list open: the pill, both cards, the Rewards sheet (hero, path, its note) and the locks in Settings.
const rewardContrast = async page => {
  const worst = [];
  const note = (where, list, least = 1) => { assert.ok(list.length >= least, `${where}: ${list.length} measured, at least ${least} expected`); for (const t of list) worst.push({ where: `${where} ${t.name}`, ratio: t.worst }); };
  for (const theme of THEMES) {
    for (const surface of ['solid', 'glass']) {
      const tag = `${theme}/${surface}`;
      await page.evaluate(([theme, surface]) => localStorage.setItem('quiet-list-ui', JSON.stringify({ theme, surface, glass: 100, kept: { theme, finale: 'confetti', sounds: 'classic' } })), [theme, surface]);
      // (Deep Sea already in use has no card to show for reaching it: in that theme the sweep reaches Arcade instead)
      await page.evaluate(swept => { const doc = JSON.parse(localStorage.getItem('quiet-list-v1')); doc.tally = { ...doc.tally, swept }; localStorage.setItem('quiet-list-v1', JSON.stringify(doc)); }, theme === 'deepsea' ? 296 : 226);
      await page.reload(); await page.waitForSelector('#open .row'); await page.waitForTimeout(350);
      assert.equal(await page.getAttribute('html', 'data-theme'), theme);
      // the pill of a sweep with tasks left; it reaches a reward, so the unlock card follows
      await page.tap('#clear-done'); await page.waitForTimeout(500);
      note(tag + ' pill', await renderedContrast(page, '#tally-total, #tally-next, #tally-plus'), 3);
      await page.waitForTimeout(1100);
      note(tag + ' unlock card', await renderedContrast(page, '#unlock-kicker, #unlock-title, #unlock-text, #unlock-at, #unlock-later, #unlock-use'), 6);
      await page.tap('#unlock-later'); await page.waitForTimeout(250);
      await page.tap('#toast-undo'); await page.waitForTimeout(300);
      // the clean-sweep card (another list's, swept from the keyboard twin; the list on show stays as it is)
      await page.evaluate(() => document.querySelector('#lists .tile-row:nth-child(3) .tile-open').dispatchEvent(new KeyboardEvent('keydown', { key: 's', bubbles: true })));
      await page.waitForTimeout(450);
      note(tag + ' clean-sweep card', await renderedContrast(page, '#sweep-card .moment-title, #sweep-plus, #sweep-card .moment-plus span, #sweep-total, #sweep-card .moment-total small, #sweep-next, #sweep-count'), 7);
      await page.tap('#toast-undo'); await page.waitForTimeout(300);
      // the Rewards sheet: the hero, the path's rows in every state, and what it says about a locked one
      await page.evaluate(() => document.getElementById('open-rewards').click()); await page.waitForTimeout(450);
      note(tag + ' rewards', await renderedContrast(page, '#rw-total, .rw-ring small, #rw-next, #rw-left, #rw-sweeps, #rw-streak, .rw-rule, .rung-main b, .rung-main small, .rung .preview-btn'), 15);
      await page.evaluate(() => { document.getElementById('rewards-body').scrollTop = 420; }); await page.waitForTimeout(150);
      note(tag + ' rewards, further down', await renderedContrast(page, '.rung-main b, .rung-main small, .rung .preview-btn'), 9);
      await page.evaluate(() => document.querySelector('#rw-path .rung[data-id="moonstone"] .rung-main').click()); await page.waitForTimeout(350);
      note(tag + ' rewards note', await renderedContrast(page, '#trying-text'), 1);
      await page.evaluate(() => document.getElementById('rewards-dialog').close()); await page.waitForTimeout(250);
      // Settings: the locks, and the names of what they lock
      await page.evaluate(() => document.getElementById('open-settings').click()); await page.waitForTimeout(400);
      await fineTune(page);
      const locks = new Map();
      for (const picker of ['#theme-choice', '#sounds-choice']) {      // (Fine-tune's themes come before Sounds now, so the two are measured in turn)
        await page.evaluate(picker => {
          document.querySelector(picker).scrollIntoView({ block: 'start' });
          for (const radio of document.querySelectorAll('#sounds-choice input, #theme-choice input, #look-choice input')) radio.style.pointerEvents = 'none';      // (each is an unseen layer over its card; the probe must see the card)
        }, picker);
        await page.waitForTimeout(150);
        for (const t of await renderedContrast(page, '.lock-at, label[data-locked] .pack-card, label[data-locked] .theme-card > span:last-of-type')) locks.set(t.name, t);
      }
      note(tag + ' locks', [...locks.values()], 4);
      await page.evaluate(() => document.getElementById('settings-dialog').close()); await page.waitForTimeout(250);
    }
  }
  worst.sort((a, b) => a.ratio - b.ratio);
  console.log(`   reward surfaces, lowest contrast: ${worst[0].where} ${worst[0].ratio.toFixed(2)} (${worst.length} measured)`);
  assert.deepEqual(worst.filter(w => w.ratio < 4.5).map(w => `${w.where} ${w.ratio.toFixed(2)}`), [], 'text and marks are at least 4.5:1 against the pixels really behind them');
};
// The all-done state and the list's rest keep theirs too (the words on the room, and the Sweep button in the list's colour).
const restingContrast = async page => {
  const worst = [];
  await page.tap('#open .row:nth-child(1) .check'); await page.waitForTimeout(300);
  for (const theme of THEMES) {
    for (const surface of ['solid', 'glass']) {
      await page.evaluate(([theme, surface]) => localStorage.setItem('quiet-list-ui', JSON.stringify({ theme, surface, glass: 100, kept: { theme, finale: 'confetti', sounds: 'classic' } })), [theme, surface]);
      await page.reload(); await page.waitForSelector('#empty:not([hidden])'); await page.waitForTimeout(350);
      const done = await renderedContrast(page, '#empty-title, #empty-text, #clear-done, #done-toggle, #count');
      assert.equal(done.length, 5, `${theme}/${surface}: the all-done state was measured`);
      await page.tap('#clear-done'); await page.waitForTimeout(550);
      await page.tap('#sweep-card'); await page.waitForTimeout(500);
      const quiet = await renderedContrast(page, '#empty-title, #empty-text, #count');
      assert.equal(quiet.length, 3, `${theme}/${surface}: the list's rest was measured`);
      await page.tap('#toast-undo'); await page.waitForTimeout(300);
      for (const t of [...done, ...quiet]) worst.push({ where: `${theme}/${surface} ${t.name}`, ratio: t.worst });
    }
  }
  worst.sort((a, b) => a.ratio - b.ratio);
  console.log(`   a list at rest, lowest contrast: ${worst[0].where} ${worst[0].ratio.toFixed(2)} (${worst.length} measured)`);
  assert.deepEqual(worst.filter(w => w.ratio < 4.5).map(w => `${w.where} ${w.ratio.toFixed(2)}`), []);
};

// 12. Reduce Motion: nothing travels. The pill and the cards are simply there, with their numbers in place, the finale is
//     not drawn, and the list's rest is the still line without the settling.
const rewardsCalm = watched(async page => {
  // (a fade the script runs, of opacity alone, is one of the short fades Reduce Motion keeps: a finished row fading where it is)
  const moving = () => page.evaluate(() => document.getAnimations().filter(a => a.playState === 'running' && (a.transitionProperty ? /transform|translate|scale|rotate|clip|dash/.test(a.transitionProperty)
    : a.animationName ? a.animationName !== 'fade-in' : a.effect.getKeyframes().some(k => Object.keys(k).some(p => !['offset', 'computedOffset', 'easing', 'composite', 'opacity'].includes(p))))).length);
  await page.evaluate(() => document.addEventListener('quiet:moment', () => { window.__firstTotal = document.getElementById('tally-total').textContent; }, { once: true }));
  await page.tap('#clear-done'); await page.waitForTimeout(120);
  assert.deepEqual([await page.evaluate(() => window.__firstTotal), ...(await texts(page, 'tally-total', 'tally-plus'))], ['130 cleared', '134 cleared', '+4'], 'the pill is there with the new total at once: nothing counts up');
  assert.deepEqual([await moving(), await page.locator('.plus-fly, .swept-away').count()], [0, 0], 'nothing travels');
  assert.equal(await page.isVisible('#tally'), true);
  await page.tap('#toast-undo'); await page.waitForTimeout(250);
  // finishing the list: the invitation, without the pop
  for (let i = 0; i < 3; i++) { await page.tap('#open .row:nth-child(1) .check'); await page.waitForTimeout(450); }   // (any quicker on one spot is a double tap)
  assert.deepEqual([await page.textContent('#empty-title'), await page.evaluate(() => document.getElementById('clear-done').hasAttribute('data-ready')), await moving(), await page.locator('.spark').count()], ['All done', true, 0, 0]);
  // the clean sweep: a still card
  await heard(page);
  await page.tap('#clear-done'); await page.waitForTimeout(200);
  const said = await heard(page);
  assert.deepEqual([said.moments, said.finales], [['cleansweep'], ['confetti:still']], 'the finale is named, not drawn');
  assert.deepEqual([await page.isVisible('#sweep-card'), await page.isVisible('#finale'), await moving()], [true, false, 0]);
  assert.deepEqual(await texts(page, 'sweep-plus', 'sweep-total', 'sweep-next'), ['+7', '137', '33 to Party poppers']);
  assert.ok(said.cues.includes('cleansweep'), 'it still has its sound');
  await page.waitForTimeout(400);
  await page.tap('#sweep-card'); await page.waitForTimeout(250);
  assert.deepEqual([await page.isVisible('#moment'), await page.textContent('#empty-title'), await page.evaluate(() => document.getElementById('empty').classList.contains('settle')), await moving()], [false, 'All quiet', false, 0]);
});

// 13. Sweeping one list after another is a normal way to tidy up. A reward the first sweep reached still gets its card when
//     the next sweep comes before that card was due, or when a tap on the pill (opening Rewards) cut it short; and only
//     once, and not for a reward already put to use meanwhile.
const sweepsInARow = watched(async page => {
  const start = await page.evaluate(() => localStorage.getItem('quiet-list-v1'));
  const again = async () => { await page.evaluate(doc => localStorage.setItem('quiet-list-v1', doc), start); await page.reload(); await page.waitForSelector('#app[data-view]'); await page.waitForTimeout(450); await goHome(page); await settled(page); await heard(page); };
  const sweepTile = async n => { await page.focus(`#lists .tile-row:nth-child(${n}) .tile-open`); await page.keyboard.press('s'); };
  await again();
  assert.equal(await page.textContent('#tally-chip'), '226 cleared');
  await sweepTile(1); await page.waitForTimeout(500);          // 226 to 231: past Deep Sea at 230, with a task left open
  await sweepTile(2); await page.waitForTimeout(2200);         // 231 to 233, before the first one's card was due
  let said = await heard(page);
  assert.deepEqual(said.moments, ['tally', 'tally', 'unlock'], 'both count up, and the card still comes');
  assert.deepEqual([await page.isVisible('#unlock-card'), await page.textContent('#unlock-title'), await tallies(page)], [true, 'Deep Sea', [233, 0]]);
  await page.tap('#unlock-later'); await page.waitForTimeout(400);
  // shown once: the next sweep has nothing more to say about it
  await page.tap('#toast-undo'); await page.waitForTimeout(400);
  await sweepTile(2); await page.waitForTimeout(2200);
  said = await heard(page);
  assert.deepEqual([said.moments, await page.isVisible('#moment')], [['tally'], false]);
  // the pill tapped at once opens Rewards, where Deep Sea reads as ready to use; its card follows the next sweep
  await again();
  await sweepTile(1); await page.waitForTimeout(450);
  await page.tap('#tally'); await page.waitForTimeout(450);
  assert.deepEqual([await isOpen(page, 'rewards-dialog'), await page.getAttribute('#rw-path .rung[data-id="deepsea"]', 'data-state')], [true, 'open']);
  await page.waitForTimeout(1200);
  assert.equal(await page.isVisible('#moment'), false, 'nothing pops up over the sheet');
  await page.evaluate(() => document.getElementById('rewards-dialog').close()); await page.waitForTimeout(300);
  await sweepTile(2); await page.waitForTimeout(2200);
  said = await heard(page);
  assert.deepEqual([said.moments, await page.textContent('#unlock-title')], [['tally', 'tally', 'unlock'], 'Deep Sea']);
  await page.tap('#unlock-later'); await page.waitForTimeout(400);
  // put to use from Rewards in the meantime: there is no card to show for it
  await again();
  await sweepTile(1); await page.waitForTimeout(450);
  await page.tap('#tally'); await page.waitForTimeout(450);
  await page.tap('#rw-path .rung[data-id="deepsea"] .rung-main'); await page.waitForTimeout(300);
  await page.evaluate(() => document.getElementById('rewards-dialog').close()); await page.waitForTimeout(300);
  await sweepTile(2); await page.waitForTimeout(2200);
  said = await heard(page);
  assert.deepEqual([said.moments, await page.getAttribute('html', 'data-theme')], [['tally', 'tally'], 'deepsea']);
  // a stored preference that is not an object (a damaged value) does not stop the app from starting
  for (const damaged of ['"x"', '5', 'true']) {
    await page.evaluate(v => localStorage.setItem('quiet-list-ui', v), damaged);
    await page.reload(); await page.waitForSelector('#app[data-view]'); await page.waitForTimeout(400);
    assert.ok(await page.locator('#lists .tile-row, #open .row').count() > 0, `starts with quiet-list-ui = ${damaged}`);
  }
});

// 14. A 320px phone at the largest text size: the pill stays clear of a two-line toast; three rewards on one card keep
//     their buttons in sight, with the focus on one; a total stays inside its ring; the path wraps only between phrases;
//     the preview note leaves the last reward in reach; and the lock tags in Settings sit clear of the names.
const smallLargeText = watched(async page => {
  await page.evaluate(() => localStorage.setItem('quiet-list-ui', JSON.stringify({ size: 'xl' })));
  await page.reload(); await page.waitForSelector('#app[data-view]'); await page.waitForTimeout(450);
  assert.equal(await page.getAttribute('html', 'data-size'), 'xl');
  await page.tap('#clear-done'); await page.waitForTimeout(1000);
  const pill = await boxOf(page, '#tally'), toast = await boxOf(page, '#toast');
  assert.ok(toast.height > 60 && pill.bottom <= toast.top, `the pill sits above a two-line toast (${Math.round(pill.bottom)} / ${Math.round(toast.top)})`);
  await page.waitForTimeout(1400);
  assert.equal(await page.textContent('#unlock-title'), '3 rewards unlocked');
  assert.deepEqual(await page.evaluate(() => {
    const card = document.getElementById('unlock-card').getBoundingClientRect(), inside = r => r.top >= card.top - 1 && r.bottom <= card.bottom + 1;
    return [document.activeElement.id, inside(document.activeElement.getBoundingClientRect()), inside(document.getElementById('unlock-later').getBoundingClientRect()), card.bottom <= innerHeight];
  }), ['unlock-use', true, true, true], 'both buttons in sight on the card, the focused one too');
  await page.tap('#unlock-later'); await page.waitForTimeout(500);
  // the Rewards sheet, further up the path
  await page.evaluate(() => { const doc = JSON.parse(localStorage.getItem('quiet-list-v1')); doc.tally = { ...doc.tally, swept: 137 }; localStorage.setItem('quiet-list-v1', JSON.stringify(doc)); });
  await page.reload(); await page.waitForSelector('#app[data-view]'); await page.waitForTimeout(450);
  await page.tap('#open-rewards').catch(async () => { await page.tap('#back'); await page.waitForTimeout(500); await page.tap('#tally-chip'); });
  await page.waitForTimeout(600);
  assert.equal(await page.textContent('#rw-total'), '137');
  const hero = await ringShare(page, '#rw-total', '.rw-ring');
  assert.ok(hero <= 0.66, `the total stays inside its ring (${hero.toFixed(2)} of its width)`);
  assert.deepEqual(await page.evaluate(() => {
    const phrases = [...document.querySelectorAll('#rw-path .rung small .phrase')];
    return [phrases.length > 30, phrases.filter(p => p.getClientRects().length !== 1).map(p => p.textContent), phrases.filter(p => /^·/.test(p.textContent)).length];
  }), [true, [], 0], 'each phrase keeps to one line, and no line starts with a dot');
  assert.deepEqual(await page.$$eval('#rw-path .preview-btn', list => [...new Set(list.map(b => { const r = b.getBoundingClientRect(); return r.width >= 44 && r.height >= 44 && !b.querySelector('span')?.getClientRects().length; }))]), [true],
    'on a narrow path, Preview is its icon, still a full-size target (and still named)');
  // previewing the last reward: it can still be scrolled clear of the note
  await page.evaluate(() => { const body = document.getElementById('rewards-body'); body.scrollTop = body.scrollHeight; }); await page.waitForTimeout(300);
  await page.tap('#rw-path .rung:last-child .preview-btn'); await page.waitForTimeout(500);
  await page.evaluate(() => { const body = document.getElementById('rewards-body'); body.scrollTop = body.scrollHeight; }); await page.waitForTimeout(300);
  const last = await boxOf(page, '#rw-path .rung:last-child'), note = await boxOf(page, '#trying');
  assert.ok(await page.isVisible('#trying') && last.bottom <= note.top, `the last reward clears the note (${Math.round(last.bottom)} / ${Math.round(note.top)})`);
  await page.evaluate(() => document.getElementById('rewards-dialog').close()); await page.waitForTimeout(300);
  // Settings: each lock tag clear of its name
  await page.tap('#open-settings'); await page.waitForTimeout(400);
  await fineTune(page);
  const clash = await page.$$eval('#theme-choice label[data-locked], #sounds-choice label[data-locked]', labels => labels.flatMap(label => {
    const tag = label.querySelector('.lock-at').getBoundingClientRect(), card = label.querySelector('.theme-card, .pack-card');
    const names = [...card.childNodes].filter(n => n.nodeType === 3 && n.textContent.trim()).concat([...card.querySelectorAll(':scope > span:not(.lock-at)')]);
    return names.filter(n => { const range = document.createRange(); range.selectNodeContents(n); return [...range.getClientRects()].some(r => r.left < tag.right && r.right > tag.left && r.top < tag.bottom && r.bottom > tag.top); })
      .map(() => label.querySelector('input').value);
  }));
  assert.deepEqual(clash, [], 'no lock tag over a name');
  await layoutChecks(page);
});

// 16. The same sweep came to less elsewhere (an account's copy counted it once for two phones; here, another tab saves the
//     copy from before it): what "Use it now" put to use from it goes back, since the total no longer reaches it.
const countedForLess = watched(async page => {
  const before = await page.evaluate(() => localStorage.getItem('quiet-list-v1'));
  await page.tap('#open .row:nth-child(1) .check'); await page.waitForTimeout(900);
  await page.tap('#clear-done'); await page.waitForTimeout(900);
  await page.tap('#sweep-card'); await page.waitForTimeout(600);
  await page.tap('#unlock-use'); await page.waitForTimeout(500);
  assert.deepEqual([await page.getAttribute('html', 'data-theme'), await tallies(page)], ['deepsea', [232, 4]]);
  const other = await page.context().newPage();
  await other.goto(page.url()); await other.waitForSelector('#app[data-view]');
  await other.evaluate(doc => localStorage.setItem('quiet-list-v1', doc), before);
  await other.close(); await page.waitForTimeout(400);
  assert.deepEqual([await page.getAttribute('html', 'data-theme'), (await uiPrefs(page)).theme, await page.textContent('#count')], ['jewel', 'jewel', '1 open · 5 done'],
    'the look goes back with the count, and the list is as the other tab left it');
});

// 15. While a card is up it holds the room: what is behind it is out of reach (Tab stays on the card and the toast), Back
//     closes it (the clean-sweep card moves on to the unlock card, the unlock card is Later) instead of leaving the screen
//     under it, focus comes back, and on a wide screen nothing of the list peeks out beside it.
const cardHoldsTheRoom = watched(async page => {
  await page.click('#open .row:nth-child(1) .check'); await page.waitForTimeout(900);
  const where = await page.evaluate(() => [document.getElementById('app').dataset.view, location.hash]);
  const reach = () => page.evaluate(() => [document.getElementById('home').inert, document.getElementById('list').inert]);
  const panes = await reach();
  await page.click('#clear-done'); await page.waitForTimeout(900);
  assert.deepEqual([await page.isVisible('#sweep-card'), await reach()], [true, [true, true]]);
  if (page.viewportSize().width >= 900) {
    await page.waitForTimeout(300);
    assert.equal(await page.evaluate(() => getComputedStyle(document.querySelector('.empty.unsettled .quiet-art')).opacity), '0', 'the list\'s waves do not peek out beside the card');
  }
  for (let i = 0; i < 4; i++) {
    await page.keyboard.press('Tab');
    const at = await page.evaluate(() => { const a = document.activeElement; return a === document.body || !!a.closest('#moment, #toast'); });
    assert.ok(at, 'Tab stays on what is above the dimming: ' + await page.evaluate(() => document.activeElement.id || document.activeElement.className));
  }
  // Back on the clean-sweep card: on to the unlock card; Back again: Later
  await page.evaluate(() => history.back()); await page.waitForTimeout(700);
  assert.deepEqual([await page.isVisible('#unlock-card'), await page.textContent('#unlock-title')], [true, 'Deep Sea']);
  await page.evaluate(() => history.back()); await page.waitForTimeout(500);
  assert.deepEqual([await page.isVisible('#moment'), await page.getAttribute('html', 'data-theme'), await page.evaluate(() => [document.getElementById('app').dataset.view, location.hash])],
    [false, 'jewel', where], 'the card is gone, nothing was put to use, and the screen under it is the same');
  assert.deepEqual(await reach(), panes, 'and is in reach again');
  assert.ok(await page.evaluate(() => document.activeElement !== document.body && !document.activeElement.closest('[inert], [hidden]')), 'focus comes back to the screen');
  // closed by a touch, it leaves no extra step behind: Back after it is the app's own Back
  await page.click('#toast-undo'); await page.waitForTimeout(400);
  await page.click('#clear-done'); await page.waitForTimeout(900);
  await page.click('#sweep-card'); await page.waitForTimeout(600);
  await page.click('#unlock-later'); await page.waitForTimeout(600);
  assert.deepEqual([await page.isVisible('#moment'), await page.evaluate(() => history.state?.moment ?? null)], [false, null]);
});

/* ---------- round 8: motion and sound. States, order, interruption and what is left behind; never pixel timing ---------- */
const leftovers = page => page.evaluate(() => document.querySelectorAll('.row-ghost, .row-copy, .leaving-copy, .sheen, .spark, .morph-plate, .morph-room, .morph-face, .is-source, .sheet-scrim, dialog.leaving, .look-veil, .pick-old, .grow-lip').length);
// A tap that does not wait for anything to settle first (Playwright's own tap waits for the element to hold still).
const tapNow = async (page, selector) => {
  const p = await center(page, selector), cdp = await page.context().newCDPSession(page);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [p] }); await page.waitForTimeout(20);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await cdp.detach();
};
const cueNames = async page => (await cues(page)).map(c => c.replace(/:skipped$/, ''));

// Sheets: the entrance belongs to opening, so a drag that is let go settles once and nothing replays; a sheet can be
// turned round either way part-way; one cue to open, one to dismiss.
const motionSheets = async page => {
  await page.tap('#open .row:nth-child(1) .check'); await page.waitForTimeout(500);       // (a first touch, so cues are heard)
  await cues(page);
  await page.tap('#list-more'); await page.waitForTimeout(600);
  assert.deepEqual(await cueNames(page), ['sheet'], 'a sheet rises with its own small cue, once');
  const grab = await center(page, '#list-dialog .sheet-grab');
  const top = () => page.evaluate(() => Math.round(document.getElementById('list-dialog').getBoundingClientRect().top));
  const rest = await top();
  let f = await hand(page);
  await f.down(grab); await f.to({ x: grab.x, y: grab.y + 70 }, 30); await page.waitForTimeout(160); await f.up(450);
  assert.equal(await page.evaluate(() => document.getElementById('list-dialog').open), true, 'a slow, short drag does not dismiss');
  assert.equal(await page.evaluate(() => document.getElementById('list-dialog').getAnimations().length), 0, 'and it has settled: nothing is running on it');
  const tops = []; for (let i = 0; i < 6; i++) { tops.push(await top()); await page.waitForTimeout(80); }
  assert.deepEqual(tops, tops.map(() => rest), `back where it rests and it stays there: no entrance plays again (${tops})`);
  f = await hand(page);
  await f.down(grab); await f.to({ x: grab.x, y: grab.y - 100 }, 10);
  const lifted = rest - await top();
  assert.ok(lifted > 4 && lifted < 40, `pulled up, it gives a little and no more (${lifted}px for 100px)`);
  await f.up(500);
  assert.equal(await top(), rest, 'and springs back');
  await cues(page);
  await page.tap('#list-cancel-x'); await page.waitForTimeout(60);
  assert.equal(await page.evaluate(() => document.getElementById('list-dialog').open), false, 'closed at once (only its picture is still leaving)');
  await page.waitForTimeout(500);
  assert.deepEqual(await cueNames(page), ['dismiss']);
  // turned round: closed and opened again part-way through leaving, and the other way
  await page.tap('#list-more'); await page.waitForTimeout(500);
  await page.tap('#list-cancel-x'); await page.waitForTimeout(40); await page.tap('#list-more'); await page.waitForTimeout(600);
  assert.equal(await page.evaluate(() => document.getElementById('list-dialog').open), true);
  assert.equal(await top(), rest, 'reopened while leaving: it comes back from where it was and rests in place');
  await page.tap('#list-cancel-x'); await page.waitForTimeout(700);
  assert.equal(await leftovers(page), 0, 'nothing is left behind: no leaving sheet, no scrim');
  // a sheet that closes because its button did something is heard as the result, not as a dismissal
  await cues(page);
  await page.tap('#pick'); await page.waitForTimeout(500);
  assert.deepEqual(await cueNames(page), ['pick'], 'pick for me: one cue');
  await page.tap('#pick-done'); await page.waitForTimeout(600);
  assert.deepEqual(await cueNames(page), ['done'], 'Done it: one cue');
};

// Open and Back: the tile becomes the header and back again, by transform and opacity only, with nothing left
// behind; the other tiles never blink out; either way can be turned round.
const motionNavigation = async page => {
  await page.tap('#back'); await page.waitForTimeout(700);
  await page.tap('#lists .tile-row:nth-child(3) .tile-open'); await page.waitForTimeout(500);       // (a first touch)
  await page.tap('#back'); await page.waitForTimeout(700);
  await cues(page);
  const name = await page.textContent('#lists .tile-row:nth-child(3) .tile-name');
  await page.tap('#lists .tile-row:nth-child(3) .tile-open');
  const during = await page.evaluate(() => ({
    plate: document.querySelectorAll('#list > .morph-plate').length,
    clip: document.getElementById('list').getAnimations({ subtree: true }).some(a => a.effect?.getKeyframes().some(k => 'clipPath' in k)),
    face: document.querySelectorAll('#list > .morph-face .tile-mark').length,
    dot: getComputedStyle(document.getElementById('title'), '::before').opacity,
  }));
  assert.deepEqual(during, { plate: 1, clip: false, face: 1, dot: '0' }, 'the tile grows into the header as a plate, its ring rides with it, the title travels without the header\'s dot, and nothing is clipped');
  await page.waitForTimeout(700);
  assert.equal(await page.textContent('#title'), name);
  assert.equal(await leftovers(page), 0, 'landed: no plate, no room layer, no hidden tile');
  assert.equal(await page.evaluate(() => document.getElementById('list').classList.contains('morphing')), false);
  assert.deepEqual(await cueNames(page), ['open']);
  // Back: from the first frame the Lists screen shows, every other tile is fully there, in every frame
  await page.evaluate(() => {
    window.__tiles = []; window.__landing = [];
    const t0 = performance.now();
    const look = () => {
      const home = document.getElementById('home');
      if (getComputedStyle(home).visibility === 'visible') for (const row of document.querySelectorAll('#lists .tile-row:not(.is-source)')) window.__tiles.push(+getComputedStyle(row).opacity);
      // the ring on the landing tile: on the copy riding the plate, then on the tile itself
      const face = document.querySelector('#list > .morph-face'), row = document.querySelector('#lists .tile-row[aria-current="true"]');
      window.__landing.push(face ? ['face', +getComputedStyle(face).opacity] : ['tile', +getComputedStyle(row.querySelector('.tile-mark')).opacity]);
      if (performance.now() - t0 < 700) requestAnimationFrame(look);
    };
    requestAnimationFrame(look);
  });
  await page.tap('#back'); await page.waitForTimeout(800);
  const seen = await page.evaluate(() => window.__tiles);
  assert.ok(seen.length > 8 && seen.every(o => o === 1), `the other tiles never fade or blink (${Math.min(...seen)})`);
  const landing = await page.evaluate(() => window.__landing), handOver = landing.findIndex(([on], i) => i > 0 && on === 'tile' && landing[i - 1][0] === 'face');
  assert.ok(handOver > 0, `the ring rides the plate and hands over to the tile (${JSON.stringify(landing)})`);
  assert.ok(landing[handOver - 1][1] > 0.95 && landing.slice(handOver).every(([, o]) => o === 1), `the tile never lands blank: its ring is all there as the plate stops (${JSON.stringify(landing)})`);
  assert.equal(await leftovers(page), 0);
  assert.deepEqual(await cueNames(page), ['back']);
  // a tile tapped soon after landing: the other tiles do not replay anything
  await page.waitForTimeout(300);
  await page.tap('#lists .tile-row:nth-child(2) .tile-open');
  assert.equal(await page.evaluate(() => [...document.querySelectorAll('#lists .tile-row')].flatMap(row => row.getAnimations()).filter(a => a.effect?.getKeyframes().some(k => 'opacity' in k)).length), 0, 'no tile fades in again');
  await page.waitForTimeout(700);
  // turned round: Back pressed while the tile is still becoming the header
  await page.tap('#back'); await page.waitForTimeout(700);
  await page.tap('#lists .tile-row:nth-child(3) .tile-open'); await page.waitForTimeout(90); await page.tap('#back'); await page.waitForTimeout(900);
  assert.equal(await page.getAttribute('#app', 'data-view'), 'home');
  assert.equal(await leftovers(page), 0, 'turned round part-way: it ends at the tile, with nothing left behind');
  assert.equal(await page.isVisible('#lists .tile-row:nth-child(3) .tile-name'), true);
};

// Tasks: rows are kept across redraws; Done rows ride with their section; one cue per action; the toast is replaced
// in place; a press shows on touch-down and lets go on travel; nothing is left behind.
const motionTasks = async page => {
  const tag = () => page.evaluate(() => { for (const row of document.querySelectorAll('#open .row, #done .row')) row.dataset.mark ??= Math.random().toString(36).slice(2); });
  const marks = () => page.evaluate(() => Object.fromEntries([...document.querySelectorAll('#open .row, #done .row')].map(row => [row.dataset.id, row.dataset.mark ?? null])));
  await page.tap('#done-toggle'); await page.waitForTimeout(500);
  await cues(page);
  await tag();
  const before = await marks();
  const doneId = await page.getAttribute('#open .row:nth-child(2)', 'data-id');
  // A Done row moves only as its section and its neighbours move it: one way, a little at a time (it used to be
  // moved twice, by its own glide and its section's, and lurched away from the "N done" line and back)
  await page.evaluate(() => {
    window.__gap = [];
    const t0 = performance.now();
    const look = () => {
      const head = document.querySelector('.done-head').getBoundingClientRect().top;
      for (const row of document.querySelectorAll('#done .row[data-mark]')) window.__gap.push([row.dataset.id, Math.round(row.getBoundingClientRect().top - head)]);
      if (performance.now() - t0 < 700) requestAnimationFrame(look);
    };
    requestAnimationFrame(look);
  });
  await page.tap('#open .row:nth-child(2) .check'); await page.waitForTimeout(800);
  const gaps = {};
  for (const [id, gap] of await page.evaluate(() => window.__gap)) (gaps[id] ??= []).push(gap);
  for (const seen of Object.values(gaps)) {
    const steps = seen.slice(1).map((gap, i) => gap - seen[i]), total = seen.at(-1) - seen[0];
    assert.ok(steps.every(step => step * Math.sign(total || 1) >= -1), `a Done row moves one way only (${seen})`);
    assert.ok(Math.abs(total) < 2 || steps.every(step => Math.abs(step) <= Math.abs(total) * 0.6 + 1), `and never jumps (${seen})`);
  }
  const after = await marks();
  for (const [id, mark] of Object.entries(after)) if (id !== doneId && before[id]) assert.equal(mark, before[id], 'a row that did not change is the same row afterwards');
  assert.deepEqual(await cueNames(page), ['done']);
  assert.equal(await page.evaluate(id => !!document.querySelector(`#done .row[data-id="${id}"]`), doneId), true);
  // reopened: one cue, and it is back among the open tasks
  await page.tap(`#done .row[data-id="${doneId}"] .check`); await page.waitForTimeout(700);
  assert.deepEqual(await cueNames(page), ['undone']);
  // two deletes in a row: the toast is on show the whole time, its words change in place
  const swipeAway = async () => { const p = await center(page, '#open .row:nth-child(1) .text'); const f = await hand(page); await f.down(p); await f.to({ x: p.x - 230, y: p.y }, 8); await f.up(80); };
  await swipeAway(); await page.waitForTimeout(450);
  await page.evaluate(() => { window.__toast = []; window.__nudge = 1; const t0 = performance.now(); const look = () => { const t = document.getElementById('toast'); window.__toast.push(t.hidden ? 0 : +getComputedStyle(t).opacity); window.__nudge = Math.max(window.__nudge, new DOMMatrixReadOnly(getComputedStyle(t).transform).a); if (performance.now() - t0 < 700) requestAnimationFrame(look); }; requestAnimationFrame(look); });
  await swipeAway(); await page.waitForTimeout(750);
  assert.ok(Math.min(...await page.evaluate(() => window.__toast)) > 0.9, 'a second toast never blinks the first one out');
  assert.ok(await page.evaluate(() => window.__nudge) > 1.005, 'but it nudges, so the second delete is seen to own it (and its Undo)');
  assert.deepEqual((await cueNames(page)).filter(c => c !== 'arm'), ['delete', 'delete'], 'each delete is one cue (the arming tick is the swipe\'s own)');
  await page.tap('#toast-undo'); await page.waitForTimeout(80);
  assert.equal(await page.getAttribute('#toast', 'data-off'), 'quick', 'Undo: the toast is leaving at once');
  await page.waitForTimeout(400);
  assert.equal(await page.isHidden('#toast'), true, 'and then it is gone');
  assert.deepEqual(await cueNames(page), ['undo']);
  // pressed: marked as the finger lands, let go once it travels (a scroll or a swipe)
  const p = await center(page, '#open .row:nth-child(1) .check');
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [p] });
  assert.equal(await page.evaluate(() => !!document.querySelector('#open .row:nth-child(1) .check[data-pressed]')), true, 'pressed on touch-down');
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: p.x, y: p.y + 14 }] });
  assert.equal(await page.evaluate(() => document.querySelectorAll('[data-pressed]').length), 0, 'let go after 8px of travel');
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await cdp.detach();
  await page.waitForTimeout(400);
  // the edit tools open and close as one move, and leave nothing behind
  await page.tap('#open .row:nth-child(2) .text'); await page.waitForTimeout(450);
  assert.equal(await page.locator('#open .row:nth-child(2) .edit-tools').count(), 1);
  await page.tap('#open .row:nth-child(2) .tool-save'); await page.waitForTimeout(500);
  assert.equal(await page.locator('.edit-tools').count(), 0);
  // steps: ticking one leaves every other step as it was, with nothing running on it
  const r = await center(page, '#open .row:nth-child(1) .text');
  let f = await hand(page); await f.down(r); await f.to({ x: r.x - 60, y: r.y }, 6); await f.up(600);
  for (const words of ['Sample step one', 'Sample step two']) { await page.keyboard.type(words); await page.keyboard.press('Enter'); await page.waitForTimeout(200); }
  await page.evaluate(() => document.activeElement.blur()); await page.waitForTimeout(300);
  await cues(page);
  await page.tap('#open .row:nth-child(1) .step:nth-child(1) .check'); await page.waitForTimeout(60);
  assert.equal(await page.evaluate(() => document.querySelector('#open .row:nth-child(1) .step:nth-child(2)').getAnimations({ subtree: true }).length), 0, 'the other step is still');
  await page.waitForTimeout(500);
  assert.deepEqual(await cueNames(page), ['step']);
  await page.waitForTimeout(500);
  assert.equal(await leftovers(page), 0, 'nothing is left behind');
};

// Launch: boot.js puts the saved look on the page before anything is drawn, and the app arrives once on the
// screen it was left on, with no gate left over.
const motionLaunch = async page => {
  await page.tap('#back'); await page.waitForTimeout(600);
  await page.tap('#open-settings'); await page.waitForTimeout(400);
  await fineTune(page);
  await page.check('#theme-light', { force: true }); await page.waitForTimeout(500);
  await page.tap('#settings-close'); await page.waitForTimeout(400);
  // (read once the page is parsed, before the app's own script has run)
  await page.addInitScript(() => { document.addEventListener('readystatechange', () => { if (document.readyState !== 'interactive') return; window.__first = document.documentElement.dataset.theme; window.__gated = document.documentElement.hasAttribute('data-boot'); }); });
  await page.reload(); await page.waitForSelector('#lists .tile-row'); await page.waitForTimeout(800);
  assert.deepEqual(await page.evaluate(() => [window.__first, window.__gated]), ['light', true], 'the saved theme is on the page from the start, and the half-built shell is held back');
  assert.equal(await page.getAttribute('#app', 'data-view'), 'home', 'it starts on the screen it was left on');
  assert.equal(await page.evaluate(() => document.documentElement.hasAttribute('data-boot') || !!document.getElementById('boot')), false, 'the gate is lifted and its mark is gone');
  assert.equal(await page.isVisible('#lists .tile-row:nth-child(1)'), true);
};

// One cue for each moment that used to play two (and the haptics that go with them).
const motionCues = async page => {
  await page.evaluate(() => { window.__buzz = []; navigator.vibrate = pattern => { window.__buzz.push(pattern); return true; }; });
  await page.tap('#open .row:nth-child(1) .check'); await page.waitForTimeout(500);
  await cues(page);
  await page.tap('#back'); await page.waitForTimeout(600); await cues(page);
  if (await page.isVisible('#due-open')) { await page.tap('#due-open'); await page.waitForTimeout(500); assert.deepEqual(await cueNames(page), ['sheet'], 'Today: one cue'); await page.tap('#agenda-dialog [data-close]'); await page.waitForTimeout(500); await cues(page); }
  await page.tap('#lists .tile-row:nth-child(1) .tile-open'); await page.waitForTimeout(600); await cues(page);
  // move to another list
  await page.tap('#open .row:nth-child(1) .text'); await page.waitForTimeout(300);
  await page.tap('#open .row:nth-child(1) .tool-move'); await page.waitForTimeout(500); await cues(page);
  await page.evaluate(() => { window.__buzz.length = 0; });
  await page.tap('#move-dialog .target-btn'); await page.waitForTimeout(600);
  assert.deepEqual(await cueNames(page), ['move'], 'moving a task: one cue');
  assert.deepEqual(await page.evaluate(() => window.__buzz), [], 'a tap on a button: the screen answers it, the phone does not');
  // star: its own voice
  await page.tap('#open .row:nth-child(2) .text'); await page.waitForTimeout(300);
  await page.tap('#open .row:nth-child(2) .tool-star'); await page.waitForTimeout(500);
  assert.deepEqual(await cueNames(page), ['star']);
};

// Back can be turned round by the tile it is folding into: that tile is only unpainted while it lands, so it still
// takes a tap and keeps the focus Back gives it. Turned toward another tile, the first move lands and nothing of it
// is left: no tile stays unpainted.
const motionTurnRound = async page => {
  await page.tap('#back'); await page.waitForTimeout(700);
  await page.tap('#lists .tile-row:nth-child(2) .tile-open'); await page.waitForTimeout(700);
  const second = await page.textContent('#title'), third = await page.textContent('#lists .tile-row:nth-child(3) .tile-name');
  const duringFold = () => page.evaluate(() => {
    window.__fold = null;
    addEventListener('click', event => { if (event.target.closest('.tile-open')) window.__fold ??= document.getElementById('list').classList.contains('folding'); }, { capture: true });
  });
  // (the list lets touches through from the frame after Back: no finger comes back sooner)
  const folding = () => page.waitForFunction(() => document.getElementById('list').classList.contains('let-through'), null, { polling: 'raf' });
  // the same tile, tapped while the header is still folding into it
  await duringFold();
  await tapNow(page, '#back'); await folding();
  const hit = await page.evaluate(() => { const r = document.querySelector('#lists .tile-row.is-source .tile-name').getBoundingClientRect(); return document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)?.closest('.tile-open') ? 'tile' : 'missed'; });
  assert.equal(hit, 'tile', 'the tile being landed on still takes a touch');
  await tapNow(page, '#lists .tile-row:nth-child(2) .tile-open'); await page.waitForTimeout(900);
  assert.equal(await page.evaluate(() => window.__fold), true, '(the tap came while the fold was running)');
  assert.equal(await page.getAttribute('#app', 'data-view'), 'list', 'a change of mind mid-fold opens the list again');
  assert.equal(await page.textContent('#title'), second);
  assert.equal(await leftovers(page), 0);
  // another tile, tapped while the header is folding into this one
  await duringFold();
  await tapNow(page, '#back'); await folding();
  await tapNow(page, '#lists .tile-row:nth-child(3) .tile-open'); await page.waitForTimeout(900);
  assert.equal(await page.evaluate(() => window.__fold), true, '(the tap came while the fold was running)');
  assert.equal(await page.textContent('#title'), third, 'the other list opens');
  assert.equal(await leftovers(page), 0, 'no tile is left unpainted, no plate, no copy');
  await page.tap('#back'); await page.waitForTimeout(800);
  assert.deepEqual(await page.$$eval('#lists .tile-row', rows => rows.map(row => getComputedStyle(row).opacity)), (await page.$$eval('#lists .tile-row', rows => rows.map(() => '1'))), 'every tile is there and can be tapped');
  // Back from the keyboard: the focus lands on the tile and stays there through the fold
  await page.tap('#lists .tile-row:nth-child(2) .tile-open'); await page.waitForTimeout(800);
  await page.focus('#back'); await page.keyboard.press('Enter');
  const focused = [];
  for (let i = 0; i < 6; i++) { focused.push(await page.evaluate(() => document.activeElement.closest('.tile-row')?.querySelector('.tile-name').textContent ?? document.activeElement.tagName)); await page.waitForTimeout(60); }
  assert.deepEqual(focused, focused.map(() => second), `Back keeps the keyboard's place on the list's tile (${focused})`);
};

// A task swipe let go short of its stop glides home over several frames and never past it (a press rule once
// replaced the card's spring and it jumped home in one frame).
const motionSwipeHome = async page => {
  const c = await center(page, '#open .row:nth-child(2) .text');
  await page.evaluate(() => {
    const card = document.querySelector('#open .row:nth-child(2) > .card');
    window.__xs = []; const t0 = performance.now();
    const look = () => { window.__xs.push(Math.round(new DOMMatrixReadOnly(getComputedStyle(card).transform).m41)); if (performance.now() - t0 < 1200) requestAnimationFrame(look); };
    requestAnimationFrame(look);
  });
  const f = await hand(page); await f.down({ x: c.x - 60, y: c.y }); await f.to({ x: c.x + 10, y: c.y }, 8); await f.up(900);
  const xs = await page.evaluate(() => window.__xs), peak = Math.max(...xs), home = xs.slice(xs.indexOf(peak));
  assert.ok(peak > 50, `the card followed the finger (${peak}px)`);
  assert.equal(await page.locator('#open .row:nth-child(2)[data-done]').count(), 0, 'short of the stop: nothing is done');
  const between = home.filter(x => x > 0 && x < peak).length;
  assert.ok(between >= 4 && home.at(-1) === 0, `it glides home over several frames, not one (${home.join(' ')})`);
  assert.ok(home.every(x => x >= 0), `and never past home, which would show the other side's colour (${home.join(' ')})`);
};
// With a mouse, a card follows the pointer exactly while it is dragged (a hover rule once gave its transform a
// delayed transition, so it froze and then jumped), then glides home.
const motionMouseSwipe = async page => {
  const box = await page.locator('#open .row:nth-child(1) .text').boundingBox(), y = box.y + box.height / 2, x0 = box.x + 20;
  const shown = () => page.evaluate(() => Math.round(new DOMMatrixReadOnly(getComputedStyle(document.querySelector('#open .row:nth-child(1) > .card')).transform).m41));
  await page.mouse.move(x0, y); await page.mouse.down();
  const behind = [];
  for (let i = 1; i <= 10; i++) { await page.mouse.move(x0 + i * 6, y); await page.waitForTimeout(16); if (i >= 2) behind.push(i * 6 - await shown()); }
  assert.deepEqual(behind, behind.map(() => 0), `the card is under the pointer at every step (${behind})`);
  await page.waitForTimeout(150); await page.mouse.up(); await page.waitForTimeout(700);
  assert.equal(await shown(), 0, 'let go short of the stop: home again');
  assert.equal(await page.locator('#open .row[data-done]').count(), 0);
};
// A tap ticks the box the finger came down on. Tapping the next task while it closes up (it moves fast at first)
// once ticked the task after it, which had slid under the resting finger by the time it lifted.
const motionTickTarget = async page => {
  for (const after of [60, 100, 140]) {
    await page.reload(); await page.waitForSelector('#open .row'); await page.waitForTimeout(450);
    const [first, second, third] = await page.$$eval('#open .row .t', n => n.slice(0, 3).map(x => x.textContent));
    await page.evaluate(() => { window.__lift = null; addEventListener('pointerup', e => { window.__lift = { x: e.clientX, y: e.clientY, at: e.timeStamp }; }, { capture: true, once: true }); });
    await tapNow(page, '#open .row:nth-child(1) .check'); await page.waitForTimeout(after);
    // the next task, wherever it is drawn right now: the page's moves are held still from here until the finger is
    // down, so a busy machine cannot slide the rows on between measuring and touching
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Animation.enable'); await cdp.send('Animation.setPlaybackRate', { playbackRate: 0 });
    const p = await page.evaluate(name => { const b = [...document.querySelectorAll('#open .row')].find(r => r.querySelector('.t').textContent === name).querySelector('.check').getBoundingClientRect(); return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; }, second);
    // which task is really under the finger the moment it comes down (on a busy machine the rows can slide on between
    // measuring and touching, so the truth is read at the touch itself, not from the measure)
    await page.evaluate(() => { window.__under = null; addEventListener('pointerdown', e => { const hit = document.elementFromPoint(e.clientX, e.clientY); window.__under = { name: hit?.closest('.row')?.querySelector('.t')?.textContent ?? null, check: !!hit?.closest('.check'), what: hit ? `${hit.tagName}.${hit.className}` : null, d: Math.hypot(e.clientX - window.__lift.x, e.clientY - window.__lift.y), dt: e.timeStamp - window.__lift.at }; }, { capture: true, once: true }); });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [p] });
    await cdp.send('Animation.setPlaybackRate', { playbackRate: 1 }); await page.waitForTimeout(45);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await cdp.detach();
    await page.waitForTimeout(900);
    const hit = await page.evaluate(() => window.__under), under = hit.name;
    const done = await page.$$eval('#done .row .t', n => n.map(x => x.textContent));
    // the same kind of control, close to the tap just lifted and within a thumb's double tap of it, is that tap's
    // echo and ticks nothing (the double-tap rule); a busy machine can stretch the wait into that window
    if (hit.d < 30 && hit.dt < 250) {
      assert.ok(done.includes(first) && !done.includes(second) && !done.includes(third), `${after}ms: an echo of the tap ticks nothing more (${JSON.stringify(hit)}; ${done})`);
    } else {
      assert.ok(under === second || under === third, `${after}ms: the finger came down on the next task or the one sliding up (${JSON.stringify(hit)})`);
      const other = under === second ? third : second;
      assert.ok(done.includes(first) && done.includes(under), `${after}ms: the task under the finger is ticked (${JSON.stringify(hit)}; ${done})`);
      assert.ok(!done.includes(other), `${after}ms: and not its neighbour (${done})`);
    }
    assert.equal(await page.locator('#open .edit-text').count(), 0, `${after}ms: no task opened for editing by the lift`);
    await page.evaluate(() => localStorage.removeItem('quiet-list-v1'));      // the next round starts from the same tasks
  }
};
// The box can slide right out from under a resting finger (on a slow phone the rows are still closing up when it lifts):
// the lift then lands in the gap beside the rows, or on another task's words, and must still tick the box it came down
// on, and open nothing. The slide is made by hand here, so the case is the same on any machine.
const motionTickSlidAway = async page => {
  for (const [name, shift] of [['the gap', '260px 0'], ['the next task\'s words', '0 -64px']]) {
    await page.reload(); await page.waitForSelector('#open .row'); await page.waitForTimeout(450);
    const second = await page.$eval('#open .row:nth-child(2) .t', n => n.textContent);
    const p = await page.evaluate(() => { const b = document.querySelector('#open .row:nth-child(2) .check').getBoundingClientRect(); return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; });
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [p] }); await page.waitForTimeout(40);
    const lands = await page.evaluate(([x, y, shift]) => { const row = document.querySelector('#open .row:nth-child(2)'); row.style.translate = shift; const hit = document.elementFromPoint(x, y); return hit?.closest('.row') === row ? 'its own row' : `${hit?.tagName}.${hit?.className}`; }, [p.x, p.y, shift]);
    await page.waitForTimeout(40);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await cdp.detach();
    assert.ok(!/check/.test(lands) && lands !== 'its own row', `${name}: the lift lands off the box (${lands})`);
    await page.waitForTimeout(900);
    assert.ok((await page.$$eval('#done .row .t', n => n.map(x => x.textContent))).includes(second), `${name}: the box the finger came down on is ticked`);
    assert.equal(await page.locator('#open .edit-text').count(), 0, `${name}: and nothing opens for editing`);
    await page.evaluate(() => localStorage.removeItem('quiet-list-v1'));
  }
};

// Every everyday move at 4x, from Long Animation Frames (frames over 50ms): the frame that answers the touch (the
// wait before anything moves, which holds the tap's own handler) and the worst other long frame while something is
// still moving (a hitch). Both are reported for every move; the hitch is held to a bound. A long frame after the
// motion has finished (work left for when nothing moves) is not a hitch and is reported apart.
const motionFrameBudget = async page => {
  const cdp = await page.context().newCDPSession(page);
  await page.evaluate(() => { window.__loaf = []; new PerformanceObserver(list => { for (const e of list.getEntries()) window.__loaf.push({ start: e.startTime, end: e.startTime + e.duration, input: e.scripts.some(s => s.invokerType === 'event-listener' && /click|change|pointer|touch/.test(s.invoker)) }); }).observe({ type: 'long-animation-frame' }); });
  await tapNow(page, '#pager'); await page.waitForTimeout(400);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  await page.waitForTimeout(400);
  const moves = [['tick', '#open .row:nth-child(1) .check'], ['sheet open', '#list-more'], ['sheet close', '#list-cancel-x'], ['back', '#back'], ['open list', '#lists .tile-row:nth-child(2) .tile-open'], ['back again', '#back']];
  const report = {};
  try {
    for (const [name, selector] of moves) {
      await page.evaluate(() => {
        // when a move was last seen running: everyday moves are 600ms or less (the room's drift, the button's shimmer
        // and the tiles' light pass are slower ambient light, drawn on the compositor whatever the page is doing)
        const moving = () => document.getAnimations().some(a => a.playState === 'running' && a.effect?.getComputedTiming().duration <= 600);
        window.__loaf.length = 0; window.__movedUntil = 0; window.__clickAt = null;
        addEventListener('click', () => { window.__clickAt ??= performance.now(); }, { capture: true, once: true });
        const until = performance.now() + 1500;
        const look = () => { if (moving()) window.__movedUntil = performance.now(); if (performance.now() < until) requestAnimationFrame(look); };
        requestAnimationFrame(look);
      });
      await page.waitForTimeout(100);
      await tapNow(page, selector);
      await page.waitForTimeout(1500);
      const { loaf, movedUntil, clickAt } = await page.evaluate(() => ({ loaf: window.__loaf.slice(), movedUntil: window.__movedUntil, clickAt: window.__clickAt }));
      assert.ok(clickAt, `${name}: the tap landed`);
      const ms = list => Math.round(Math.max(0, ...list.map(f => f.end - f.start)));
      const answer = loaf.filter(f => f.input), rest = loaf.filter(f => !f.input && f.end > clickAt);
      report[name] = { answer: ms(answer), hitch: ms(rest.filter(f => f.start < movedUntil)), afterwards: ms(rest.filter(f => f.start >= movedUntil)) };
      if (process.env.FRAMES) console.log(name, Math.round(movedUntil - clickAt), JSON.stringify(loaf.map(f => [Math.round(f.start - clickAt), Math.round(f.end - f.start), f.input])));
    }
  } finally { await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 }); }
  console.log('   long frames per move, CPU slowed 4x (ms; 0 = none over 50):', JSON.stringify(report));
  for (const [name, r] of Object.entries(report)) assert.ok(r.hitch <= 75, `${name}: no frame over 75ms while it moves (${JSON.stringify(r)})`);
};
// On a narrow phone at every text size, each segmented control's thumb covers exactly the chosen option, and no
// option's words spill out of its cell (the thumb once assumed equal cells while the words sized them).
const motionSegmentThumb = async page => {
  const measure = () => page.evaluate(() => {
    const wrong = [];
    for (const s of [...document.querySelectorAll('.segmented')].filter(s => s.offsetParent)) {
      const was = s.querySelector('input:checked');
      for (const input of s.querySelectorAll('input')) {
        input.checked = true;
        getComputedStyle(s, '::before').transform;
        for (const a of document.getAnimations()) if (a.effect?.target === s && a.effect.pseudoElement === '::before') a.finish();
        const box = s.getBoundingClientRect(), cell = input.parentElement.getBoundingClientRect(), thumb = getComputedStyle(s, '::before');
        const m = new DOMMatrixReadOnly(thumb.transform);
        const off = Math.max(Math.abs(parseFloat(thumb.left) + m.m41 - (cell.left - box.left)), Math.abs(parseFloat(thumb.top) + m.m42 - (cell.top - box.top)),
          Math.abs(parseFloat(thumb.width) - cell.width), Math.abs(parseFloat(thumb.height) - cell.height));
        const words = input.nextElementSibling;
        if (off > 1) wrong.push(`${s.id}/${input.value}: thumb ${off.toFixed(1)}px off`);
        if (words.scrollWidth > words.clientWidth + 1) wrong.push(`${s.id}/${input.value}: words spill`);
      }
      if (was) was.checked = true;
    }
    return wrong;
  });
  for (const size of ['s', 'm', 'l', 'xl']) {
    await page.evaluate(size => localStorage.setItem('quiet-list-ui', JSON.stringify({ size })), size);
    await page.reload(); await page.waitForSelector('#open .row'); await page.waitForTimeout(450);
    await page.tap('#list-more'); await page.waitForTimeout(450);
    await page.tap('#paste-open'); await page.waitForTimeout(500);
    assert.deepEqual(await measure(), [], `Smart paste at text size ${size}`);
    await page.keyboard.press('Escape'); await page.waitForTimeout(500);
    await page.tap('#back'); await page.waitForTimeout(450);
    const brand = () => page.evaluate(() => Math.round(document.querySelector('.brand').getBoundingClientRect().width));
    const withDot = await brand();
    await page.evaluate(() => { document.getElementById('sync-dot').hidden = true; });
    assert.equal(await brand(), withDot, `the sync dot takes no room in the top bar (size ${size})`);
    await page.evaluate(() => { document.getElementById('sync-dot').hidden = false; });
    await page.tap('#open-settings'); await page.waitForTimeout(500);
    assert.deepEqual(await measure(), [], `Settings at text size ${size}`);
    await page.keyboard.press('Escape'); await page.waitForTimeout(500);
    await page.tap('.tile-row:first-child .tile-open'); await page.waitForTimeout(600);
  }
};
// The quick-add sheet as a date chip arrives, leaves, and is taken by Enter part-way through arriving: nothing is
// laid out again frame by frame (no size or place animates), the top edge glides to its new place without a jump,
// the footer and its buttons stay put, the body never draws over the footer, and nothing is left once it settles.
const motionSheetGrows = async page => {
  await page.tap('#back'); await page.waitForTimeout(600);
  const t = await center(page, '#lists .tile-row:nth-child(2) .tile-open');
  await finger(page, [t, { x: t.x + 170, y: t.y }]);
  assert.equal(await page.isVisible('#quick-dialog'), true);
  await page.keyboard.type('Call the plumber'); await page.waitForTimeout(300);
  const top = () => page.evaluate(() => Math.round(document.getElementById('quick-dialog').getBoundingClientRect().top));
  const watch = () => page.evaluate(() => new Promise(done => {
    const sheet = document.getElementById('quick-dialog'), foot = sheet.querySelector('.sheet-foot'), body = sheet.querySelector('.sheet-body');
    const frames = [], props = new Set(), t0 = performance.now();
    const step = now => {
      for (const a of sheet.getAnimations({ subtree: true })) for (const k of a.effect.getKeyframes()) for (const p of Object.keys(k)) props.add(p);
      const cut = (/inset\(([^)]*)\)/.exec(getComputedStyle(body).clipPath)?.[1] ?? '').split(/\s+/).filter(Boolean).map(parseFloat);
      frames.push({ at: now, top: sheet.getBoundingClientRect().top, foot: foot.getBoundingClientRect().top, bottom: body.getBoundingClientRect().bottom - (cut[cut.length >= 3 ? 2 : 0] || 0) });
      if (performance.now() - t0 < 900) requestAnimationFrame(step);
      else done({ frames, props: [...props], left: [sheet, foot, body].flatMap(n => n.getAnimations()).length, held: sheet.style.minHeight });
    };
    requestAnimationFrame(step);
  }));
  const check = (what, seen, from, to) => {
    assert.deepEqual(seen.props.filter(p => /height|width|top|bottom|left|right|margin|padding|inset/i.test(p)), [], `${what}: no size or place in the layout animates (${seen.props})`);
    const feet = seen.frames.map(f => Math.round(f.foot));
    assert.ok(Math.max(...feet) - Math.min(...feet) <= 1, `${what}: the footer and its buttons stay where they are (${[...new Set(feet)]})`);
    assert.ok(seen.frames.every(f => f.bottom <= f.foot + 1), `${what}: the body never draws over the footer`);
    const tops = seen.frames.map(f => Math.round(f.top));
    assert.ok(Math.abs(tops[0] - from) <= 1 && Math.abs(tops.at(-1) - to) <= 1, `${what}: the top edge goes from ${from} to ${to} (${tops[0]} to ${tops.at(-1)})`);
    assert.ok(new Set(tops).size > 4, `${what}: it glides, over several frames (${[...new Set(tops)]})`);
    // no faster than the drawer curve can carry it (a jump is a whole chip's height in one frame)
    seen.frames.slice(1).forEach((f, i) => { const step = Math.abs(f.top - seen.frames[i].top), gap = f.at - seen.frames[i].at;
      assert.ok(step <= 0.5 * gap + 4, `${what}: no jump on the way (${step.toFixed(1)}px in ${gap.toFixed(0)}ms)`); });
    assert.equal(seen.left, 0, `${what}: nothing is still running on the sheet once it has settled`);
    assert.equal(seen.held, '', `${what}: and it is not held at any height`);
  };
  const rest = await top();
  let seen = watch(); await page.keyboard.type(' tomorrow');
  seen = await seen;
  assert.equal(await page.isVisible('#quick-when'), true, 'the date chip shows');
  const grown = await top();
  assert.ok(rest - grown > 20, `the sheet is taller with the chip (${rest} to ${grown})`);
  check('chip arrives', seen, rest, grown);
  seen = watch(); for (let i = 0; i < 9; i++) await page.keyboard.press('Backspace');
  check('chip leaves', await seen, grown, rest);
  // turned round: Enter takes the date while the sheet is still growing for it
  seen = watch(); await page.keyboard.type(' tomorrow'); await page.waitForTimeout(80); await page.keyboard.press('Enter');
  seen = await seen;
  check('chip taken by Enter part-way', seen, rest, rest);
  assert.equal(await page.isVisible('#quick-when'), false);
  assert.match(await page.textContent('#quick-status'), /Added/);
};
// A card opening for editing grows to its new height with a whole lower edge on every frame: round corners, border
// and ring travel down with it (a short stand-in, its lip), never a box cut off flat; the lip always meets the cut
// exactly, and nothing of it is left once the card is open.
const motionEditEdge = async page => {
  await page.evaluate(() => {
    window.__edge = [];
    const step = () => {
      const card = document.querySelector('#open .card.editing'), lip = document.querySelector('.grow-lip');
      if (card) {
        const box = card.getBoundingClientRect(), cut = parseFloat(getComputedStyle(card).getPropertyValue('--grow-cut')) || 0;
        const edge = lip?.getBoundingClientRect();
        window.__edge.push({ clip: getComputedStyle(card).clipPath, shown: box.bottom - cut, lipTop: edge?.top, lipBottom: edge?.bottom, round: getComputedStyle(lip ?? card).borderBottomLeftRadius });
      }
      if (!card || window.__edge.length < 40) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  });
  await page.tap('#open .row:nth-child(2) .text'); await page.waitForTimeout(800);
  const frames = await page.evaluate(() => window.__edge);
  const moving = frames.filter(f => f.clip !== 'none');
  assert.ok(moving.length >= 4, `the card is seen growing over several frames (${moving.length})`);
  for (const f of moving) {
    assert.ok(f.lipBottom != null, `while it grows, its lower edge is drawn on every frame (${f.clip})`);
    assert.ok(Math.abs(f.lipBottom - f.shown) < 0.6, `and meets the cut exactly (${f.lipBottom.toFixed(1)} vs ${f.shown.toFixed(1)})`);
    assert.ok(parseFloat(f.round) > 4, `with the card's round corners (${f.round})`);
  }
  assert.ok(moving.some((f, i) => i && f.lipBottom > moving[i - 1].lipBottom + 2), 'the edge travels down');
  assert.equal(frames.at(-1).clip, 'none', 'once open, the card is whole and uncut');
  assert.equal(await leftovers(page), 0, 'and its lip is gone');
};
// Match phone, before the stylesheet has arrived (boot.js only): the page is already in the phone's look. A phone
// that has turned light since last time is light at once, and from then on each look opens in its own room colour.
const motionAutoBoot = async page => {
  const context = page.context(), root = () => page.evaluate(() => ({ scheme: document.documentElement.style.colorScheme, bg: document.documentElement.style.backgroundColor, booting: document.documentElement.hasAttribute('data-boot') }));
  const early = async scheme => {
    const url = page.url();
    await page.evaluate(async () => { for (const worker of await navigator.serviceWorker?.getRegistrations() ?? []) await worker.unregister(); });     // (so the stylesheet comes from the network, late)
    await page.goto(new URL('model.js', url).href);     // (a plain page of the same site: the app is closed)
    await page.emulateMedia({ colorScheme: scheme });     // (the phone turns while the app is closed)
    await context.route(/style\.css/, async route => { await new Promise(r => setTimeout(r, 1500)); await route.continue().catch(() => {}); });
    await page.goto(url, { waitUntil: 'commit' }); await page.waitForTimeout(400);
    const seen = await root();
    await context.unroute(/style\.css/);
    await page.waitForSelector('#app:not([hidden])'); await page.waitForTimeout(1600);
    return seen;
  };
  const rooms = () => page.evaluate(() => JSON.parse(localStorage.getItem('quiet-list-look')).rooms ?? {});
  assert.equal(await page.getAttribute('html', 'data-theme'), 'jewel');
  let seen = await early('light');
  assert.equal(seen.booting, true, '(seen before the app has drawn anything)');
  assert.equal(seen.scheme, 'light', 'a phone that has turned light: the page is light before the stylesheet arrives');
  assert.equal(seen.bg, '', 'and not in the dark room colour it was last seen in');
  const both = await rooms();
  assert.ok(both.jewel && both.light && both.jewel !== both.light, `a room colour is kept for each look (${JSON.stringify(both)})`);
  seen = await early('light');
  assert.equal(seen.bg, await page.evaluate(hex => { const d = document.createElement('div'); d.style.color = hex; return d.style.color; }, both.light), 'the light look opens in its own room colour');
  seen = await early('dark');
  assert.equal(seen.scheme, 'dark');
  assert.equal(seen.bg, await page.evaluate(hex => { const d = document.createElement('div'); d.style.color = hex; return d.style.color; }, both.jewel), 'and the dark look in its own');
  assert.deepEqual(await root(), { scheme: '', bg: '', booting: false }, 'once the app has drawn, the stylesheet holds both');
};

// ---- [f1] The first run: "Start here" ----
const START_HERE = ['Swipe me right to finish', 'Tap + or pull down to add your own', 'Hold and drag to reorder', 'Swipe me left for more', 'All done? Pull up from the bottom to sweep'];
// Every hint that starts, in order, as the app marks it on its row (`data-hint`), with the time it started.
const HINT_LOG = () => {
  window.__hints = [];
  new MutationObserver(records => { for (const r of records) if (r.target.dataset?.hint) window.__hints.push([r.target.dataset.hint, Math.round(performance.now())]); })
    .observe(document, { subtree: true, attributes: true, attributeFilter: ['data-hint'] });
};
const hintsSeen = page => page.evaluate(() => window.__hints.splice(0).map(([kind]) => kind));
const welcomePrefs = page => page.evaluate(() => JSON.parse(localStorage.getItem('quiet-list-ui') ?? '{}').welcome ?? null);
const startHereLands = async page => {
  await page.addInitScript(HINT_LOG); await page.reload(); await page.waitForSelector('#open .row'); await page.waitForTimeout(300);
  assert.equal(await title(page), 'Start here', 'a new device opens in Start here, already open');
  assert.deepEqual(await openTexts(page), START_HERE);
  assert.equal(await page.evaluate(() => document.querySelectorAll('dialog[open]').length), 0, 'no sign-in, notification or rating prompt; no tour');
  assert.equal(await page.evaluate(() => localStorage.getItem('quiet-list-v1')), null, 'untouched, it is not stored (as the sample lists were not)');
  const planted = await welcomePrefs(page);
  assert.deepEqual(Object.keys(planted.ids), ['list', 'right', 'add', 'drag', 'left', 'sweep']);
  await layoutChecks(page);
  // the first hint plays once the list has settled: a finger on the first task, and the card going right over the done strip
  await waitFor(async () => (await page.evaluate(() => window.__hints.length)) > 0, 'the first hint', 5000);
  const during = await page.evaluate(() => { const li = document.querySelector('#open .row[data-hint]'); return li && [li.dataset.hint, li.querySelector('.card').getAnimations().length > 0, !!li.querySelector('.hint-dot'), getComputedStyle(li.querySelector('.reveal.left')).opacity > 0]; });
  assert.deepEqual(during.slice(0, 3), ['right', true, true]);
  await page.waitForTimeout(1900);
  assert.equal(await page.locator('#open .row[data-hint], .hint-dot').count(), 0, 'and it is gone, leaving nothing behind');
  assert.deepEqual(await hintsSeen(page), ['right']);
  await page.waitForTimeout(2500);
  assert.deepEqual(await hintsSeen(page), [], 'one at a time: the next waits until the person has done something');
  // the same list comes back on the next launch, with the same tasks; a hint already seen is not shown again (a new visit
  // shows the next one)
  const ids = await page.$$eval('#open .row', rows => rows.map(r => r.dataset.id));
  await page.reload(); await page.waitForSelector('#open .row'); await page.waitForTimeout(3600);
  assert.deepEqual(await page.$$eval('#open .row', rows => rows.map(r => r.dataset.id)), ids);
  assert.deepEqual(await hintsSeen(page), ['add'], 'the first hint does not play again');
  // finishing one (by any means: its circle) brings the next; never while a finger is down
  await page.tap('#open .row:nth-child(1) .check');
  const cdp = await page.context().newCDPSession(page);
  const spot = await center(page, '#count');
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: spot.x, y: spot.y }] });
  await page.waitForTimeout(2600);
  assert.deepEqual(await hintsSeen(page), [], 'nothing plays while a finger is down');
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await cdp.detach();
  await waitFor(async () => (await page.evaluate(() => window.__hints.length)) > 0, 'the next hint after the finger lifts', 5000);
  assert.deepEqual(await hintsSeen(page), ['drag']);
  assert.deepEqual((await welcomePrefs(page)).hinted, ['right', 'add', 'drag']);
  // a finger landing stops a hint at once
  await page.waitForTimeout(2200);
  await page.tap('#open .row:nth-child(1) .check');
  await waitFor(async () => (await page.locator('#open .row[data-hint]').count()) > 0, 'the next hint', 5000);
  await page.tap('#title');
  assert.equal(await page.locator('#open .row[data-hint], .hint-dot').count(), 0, 'a touch takes over at once');
  await page.waitForTimeout(200);                     // (what had moved eases home in 140ms rather than jumping under the finger)
  assert.equal(await page.evaluate(() => document.getElementById('content').getAnimations().length + [...document.querySelectorAll('#open .card')].reduce((n, c) => n + c.getAnimations().length, 0)), 0);
  // nothing about accounts on the Lists screen until Settings (or Sharing) has been opened
  await page.evaluate(() => document.getElementById('back').click()); await page.waitForTimeout(600);
  assert.equal(await page.isVisible('#sync-action'), false, 'no "Sign in to sync" on a first run');
  assert.doesNotMatch(await page.innerText('#home'), /sign in|account/i);
  await page.tap('#open-settings'); await page.waitForTimeout(500); await closeSettings(page); await page.waitForTimeout(300);
  assert.equal(await page.isVisible('#sync-action'), true, 'once Settings has been seen, it is offered as before');
};
const startHereSweep = async page => {
  await page.addInitScript(WATCH_MOMENTS); await page.reload(); await page.waitForSelector('#open .row'); await page.waitForTimeout(450);
  assert.equal(await title(page), 'Start here');
  // the first by its gesture, the rest by their circles
  const first = await center(page, '#open .row:nth-child(1) .text');
  await finger(page, [first, { x: first.x + 200, y: first.y }]);
  for (let i = 0; i < 4; i++) { await page.tap('#open .row:nth-child(1) .check'); await page.waitForTimeout(500); }
  assert.deepEqual(await openTexts(page), []);
  assert.deepEqual(await tallies(page), [0, 0], 'finishing earns nothing by itself');
  await heard(page);
  await page.tap('#clear-done'); await page.waitForTimeout(1500);
  let said = await heard(page);
  assert.deepEqual([said.moments[0], said.finales], ['cleansweep', ['confetti']], 'the five swept together are a clean sweep, with its finale');
  assert.equal(await page.isVisible('#sweep-card'), true);
  assert.deepEqual(await tallies(page), [5, 1]);
  assert.equal(await page.textContent('#sweep-next'), 'Fireworks unlocked');
  await page.tap('#sweep-card'); await page.waitForTimeout(600);           // (a touch moves on to the unlock card, as it would by itself)
  assert.deepEqual([await page.isVisible('#unlock-card'), await page.textContent('#unlock-title')], [true, 'Fireworks'], 'and the first reward: Fireworks, at 5');
  said = await heard(page);
  assert.deepEqual(said.moments, ['unlock']);
  await page.tap('#unlock-later'); await page.waitForTimeout(3000);
  assert.equal(await page.isVisible('#moment'), false);
  // All quiet, with two calm next steps
  assert.deepEqual(await texts(page, 'empty-title', 'empty-text'), ['All quiet', 'That is the whole trick: finish, then sweep.']);
  assert.deepEqual(await page.$$eval('#empty-next button', b => b.filter(n => n.offsetParent).map(n => n.textContent)), ['Make your first list', 'See an example', 'Bring your lists']);
  await layoutChecks(page);
  // Bring your lists: the importer's sheet, and Cancel comes straight back here
  await page.tap('#bring-next'); await page.waitForTimeout(600);
  assert.equal(await isOpen(page, 'bring-dialog'), true, 'the import sheet opens');
  await page.keyboard.press('Escape'); await page.waitForTimeout(600);
  assert.equal(await page.evaluate(() => document.querySelectorAll('dialog[open]').length), 0);
  // See an example: the sample lists with tasks in them, beside Start here, on the Lists screen; Undo takes them away
  await page.tap('#see-example'); await page.waitForTimeout(900);
  assert.equal(await page.getAttribute('#app', 'data-view'), 'home');
  assert.deepEqual(await tileNames(page), ['Start here', 'Brain dump', 'Weekend', 'Someday']);
  assert.match(await page.textContent('#toast-text'), /3 example lists added/);
  assert.deepEqual(await tallies(page), [5, 1], 'examples bring nothing cleared');
  await page.tap('#toast-undo'); await page.waitForTimeout(500);
  assert.deepEqual(await tileNames(page), ['Start here']);
  await page.locator('#lists .tile-row .tile-open').first().tap(); await page.waitForTimeout(800);
  assert.deepEqual(await page.$$eval('#empty-next button', b => b.filter(n => n.offsetParent).map(n => n.textContent)), ['Make your first list', 'See an example', 'Bring your lists'], 'offered again after Undo');
  // Make your first list: the new-list sheet
  await page.tap('#first-list'); await page.waitForTimeout(600);
  assert.equal(await isOpen(page, 'list-dialog'), true);
  await page.fill('#list-name', 'Groceries'); await page.click('#list-save'); await page.waitForTimeout(800);
  assert.equal(await title(page), 'Groceries');
  await openNamedTile(page, 'Start here');
  assert.equal(await page.textContent('#first-list'), 'Make a new list', 'once there is a list of one\'s own');
};
const openNamedTile = async (page, name) => {
  if (await page.getAttribute('#app', 'data-view') === 'list') { await page.evaluate(() => document.getElementById('back').click()); await page.waitForTimeout(600); }
  await page.locator('#lists .tile-row', { hasText: name }).locator('.tile-open').tap(); await page.waitForTimeout(800);
};
const startHereCalm = async page => {
  await page.addInitScript(HINT_LOG); await page.reload(); await page.waitForSelector('#open .row'); await page.waitForTimeout(3600);
  assert.equal(await title(page), 'Start here');
  assert.deepEqual(await page.$$eval('#open .row .hint-arrow', a => a.map(n => n.dataset.kind)), ['right', 'add', 'drag', 'left', 'sweep'], 'a still arrow on each, the way its gesture goes');
  assert.deepEqual(await hintsSeen(page), [], 'and nothing moves');
  await page.tap('#open .row:nth-child(1) .check'); await page.waitForTimeout(3000);
  assert.deepEqual(await hintsSeen(page), []);
  assert.equal(await page.locator('#open .row .hint-arrow').count(), 4, 'a finished task takes its arrow with it');
  assert.equal(await page.locator('#done .hint-arrow').count(), 0);
};
const savedDataNoWelcome = async page => {
  assert.notEqual(await title(page), 'Start here', 'a device that has used the app opens as before');
  assert.equal(await welcomePrefs(page), null);
  assert.equal((await page.$$eval('#lists .tile-name', n => n.map(x => x.textContent))).includes('Start here'), false);
};
const replayWelcome = async page => {
  await page.addInitScript(HINT_LOG); await page.reload(); await page.waitForSelector('#open .row'); await page.waitForTimeout(300);
  await page.evaluate(() => document.getElementById('back').click()); await page.waitForTimeout(600);
  const lists = await tileNames(page);
  await page.tap('#open-settings'); await page.waitForTimeout(500);
  await page.locator('#replay-welcome').scrollIntoViewIfNeeded(); await page.tap('#replay-welcome'); await page.waitForTimeout(900);
  assert.equal(await isOpen(page, 'settings-dialog'), false);
  assert.equal(await title(page), 'Start here');
  assert.deepEqual(await openTexts(page), START_HERE);
  assert.match(await page.textContent('#toast-text'), /Start here” is back, at the top/);
  await waitFor(async () => (await page.evaluate(() => window.__hints.length)) > 0, 'its hints play again', 5000);
  assert.deepEqual(await hintsSeen(page), ['right']);
  await page.evaluate(() => document.getElementById('back').click()); await page.waitForTimeout(600);
  assert.deepEqual(await tileNames(page), ['Start here', ...lists], 'at the top, beside everything that was there');
  await page.tap('#toast-undo'); await page.waitForTimeout(500);
  assert.deepEqual(await tileNames(page), lists, 'Undo takes it away again');
};
// An owner on another device shares a list (made here through the server's own routes); returns the invitation's code.
const f1Invite = async () => {
  const call = async (method, route, body, cookie) => {
    const response = await fetch(base + route, { method, headers: { 'content-type': 'application/json', 'x-quiet': '1', ...(cookie ? { cookie } : {}) }, body: body ? JSON.stringify(body) : undefined });
    return { status: response.status, cookie: response.headers.get('set-cookie')?.split(';')[0], data: await response.json().catch(() => null) };
  };
  const owner = await call('POST', '/api/signup', { username: 'f1-sample-host', password: 'a long sample passphrase for f1', setupCode: SETUP });
  assert.equal(owner.status, 201);
  const listId = (await call('GET', '/api/state', null, owner.cookie)).data.doc.lists[0].id;
  assert.equal((await call('POST', '/api/ops', { ops: [{ opId: 'f1-rename-0001', op: { type: 'update_list', listId, name: 'Sample picnic' } }] }, owner.cookie)).status, 200);
  return (await call('POST', '/api/shares', { listId }, owner.cookie)).data.code;
};
// Opened cold on a new phone, the link shows the invitation (over Start here, where nothing plays); joining lands in the list.
const shareLinkArrival = async page => {
  await page.waitForSelector('#join-dialog[open]');
  await waitFor(async () => /invited you to the list “Sample picnic”/.test(await page.textContent('#join-text')), 'the invitation says what it is');
  for (let i = 0; i < 6; i++) { assert.equal(await page.locator('#open .row[data-hint], .hint-dot').count(), 0, 'nothing plays behind the invitation'); await page.waitForTimeout(450); }
  assert.equal((await welcomePrefs(page))?.hinted, undefined);
  await page.fill('#join-name', 'f1-sample-guest'); await page.fill('#join-password', 'another long sample passphrase f1');
  await page.click('#join-submit');
  await waitFor(async () => await title(page) === 'Sample picnic', 'the guest lands in the shared list');
  assert.match(await page.textContent('#count'), /Shared by f1-sample-host/);
  assert.equal(await page.evaluate(() => [...document.querySelectorAll('#lists .tile-name')].some(n => n.textContent === 'Start here')), false, 'their first run is the shared list, not Start here');
};
// Doing what the second task asks (adding one's own) and leaving it open: sweeping the five still ends Start here,
// with the clean-sweep card, its finale and Fireworks; the next steps then sit under the task that was added.
const startHereOwnTask = async page => {
  await page.addInitScript(WATCH_MOMENTS); await page.reload(); await page.waitForSelector('#open .row'); await page.waitForTimeout(450);
  await page.tap('#fab'); await page.waitForTimeout(300);
  await page.keyboard.type('Sample errand'); await page.keyboard.press('Enter'); await page.waitForTimeout(300);
  await page.keyboard.press('Escape'); await page.waitForTimeout(400);
  for (const text of START_HERE) { await page.locator('#open .row', { hasText: text }).locator('.check').tap(); await page.waitForTimeout(450); }
  assert.deepEqual(await openTexts(page), ['Sample errand']);
  assert.equal(await page.isVisible('#empty-next'), false, 'nothing offered before the sweep');
  await heard(page);
  await page.tap('#clear-done'); await page.waitForTimeout(1500);
  let said = await heard(page);
  assert.deepEqual([said.moments[0], said.finales], ['cleansweep', ['confetti']], 'the end of Start here is celebrated as a clean sweep is');
  assert.deepEqual(await page.$eval('#sweep-card', card => [card.querySelector('.moment-title').textContent, card.querySelector('#sweep-count').textContent]),
    ['You’ve got it', 'What you added is still on the list']);
  assert.deepEqual(await tallies(page), [5, 0], 'the tally counts only a real clean sweep');
  await page.tap('#sweep-card'); await page.waitForTimeout(600);
  assert.deepEqual([await page.isVisible('#unlock-card'), await page.textContent('#unlock-title')], [true, 'Fireworks']);
  await page.tap('#unlock-later'); await page.waitForTimeout(2500);
  assert.deepEqual(await openTexts(page), ['Sample errand'], 'the task that was added stays, open');
  assert.deepEqual(await page.$$eval('#empty-next button', b => b.filter(n => n.offsetParent).map(n => n.textContent)), ['Make your first list', 'See an example', 'Bring your lists'], 'the next steps, under it');
  const [row, next] = [await boxOf(page, '#open .row'), await boxOf(page, '#empty-next')];
  assert.ok(next.top > row.bottom, 'below the open task');
  await layoutChecks(page);
  // a plain clean sweep afterwards is called one again
  await page.tap('#open .row .check'); await page.waitForTimeout(450); await heard(page);
  await page.tap('#clear-done'); await page.waitForTimeout(1500);
  assert.equal(await page.$eval('#sweep-card .moment-title', n => n.textContent), 'Clean sweep');
  assert.deepEqual(await tallies(page), [6, 1]);
};
// Replay never makes a second Start here: the one there comes back to the top with its teaching tasks open again
// (any swept away are put back), its hints from the start. "See an example" never adds lists already there.
const replayKeepsOne = async page => {
  await page.addInitScript(HINT_LOG); await page.reload(); await page.waitForSelector('#open .row'); await page.waitForTimeout(300);
  const replay = async () => {
    await page.evaluate(() => document.getElementById('back').click()); await page.waitForTimeout(600);
    await page.tap('#open-settings'); await page.waitForTimeout(500);
    await page.locator('#replay-welcome').scrollIntoViewIfNeeded(); await page.tap('#replay-welcome'); await page.waitForTimeout(900);
  };
  await replay();
  assert.equal(await title(page), 'Start here');
  const once = await tileNames(page);
  assert.equal(once.filter(name => name === 'Start here').length, 1);
  // the first done and swept, then Replay again: still one, with the first back at the top and nothing done
  await page.tap('#open .row:nth-child(1) .check'); await page.waitForTimeout(450);
  await page.tap('#clear-done'); await page.waitForTimeout(1200);
  await replay();
  assert.equal(await title(page), 'Start here');
  assert.deepEqual(await openTexts(page), START_HERE, 'all five open again, in order');
  assert.deepEqual(await tileNames(page), once, 'no second Start here');
  assert.equal((await stored(page)).lists.filter(l => l.name === 'Start here').length, 1);
  assert.deepEqual((await welcomePrefs(page)).hinted ?? [], []);
  await waitFor(async () => (await page.evaluate(() => window.__hints.length)) > 0, 'its hints play again', 5000);
  // finished and swept clean: the sample lists are already here, so only a list of one's own is offered
  for (let i = 0; i < 5; i++) { await page.tap('#open .row:nth-child(1) .check'); await page.waitForTimeout(400); }
  await page.tap('#clear-done'); await page.waitForTimeout(1500);
  await page.tap('#sweep-card').catch(() => {}); await page.waitForTimeout(600);
  await page.tap('#unlock-later').catch(() => {}); await page.waitForTimeout(2500);
  assert.deepEqual(await page.$$eval('#empty-next button', b => b.filter(n => n.offsetParent).map(n => n.textContent)), ['Make a new list', 'Bring your lists']);
};
// "Swipe me left for more" swiped too far: it holds at its steps and opens them; it is never deleted.
const leftTeacherKept = async page => {
  await page.waitForSelector('#open .row'); await page.waitForTimeout(500);
  const from = await center(page, '#open .row:nth-child(4) .text');
  await finger(page, [from, { x: from.x - 120, y: from.y }, { x: from.x - 300, y: from.y }]);
  await page.waitForTimeout(600);
  assert.deepEqual(await openTexts(page), START_HERE, 'nothing deleted');
  assert.equal(await page.isVisible('#toast-text'), false);
  assert.equal(await page.locator('#open .row:nth-child(4) .step-new').count(), 1, 'its steps open instead');
  // any other task still deletes as before
  const other = await center(page, '#open .row:nth-child(3) .text');
  await finger(page, [other, { x: other.x - 120, y: other.y }, { x: other.x - 300, y: other.y }]);
  await page.waitForTimeout(600);
  assert.equal((await openTexts(page)).includes(START_HERE[2]), false);
};
// With a mouse the words teach a mouse's ways, no finger plays over them, and each says what does the same without the gesture.
const startHereMouse = async page => {
  await page.addInitScript(HINT_LOG); await page.reload(); await page.waitForSelector('#open .row'); await page.waitForTimeout(3600);
  assert.deepEqual(await openTexts(page), ['Drag me right to finish', 'Type above or press N to add your own', 'Drag my handle to reorder', 'Drag me left for more', 'All done? Press Sweep clean']);
  assert.deepEqual(await hintsSeen(page), [], 'no finger hints with a mouse');
  assert.deepEqual(await page.$$eval('#open .row .text', n => n.map(x => x.getAttribute('aria-description'))),
    ['Or tick its circle.', 'Or type in Add a thought, at the top.', 'Or press Alt with the up or down arrow.', 'Or press S for its steps.', 'Or press the Sweep button.']);
};
// ---- end of [f1] ----
/* ---------- [f2] a forgiving streak: quiet days, the week as seven dots, the best kept ---------- */
// A day `back` days before today, as the device's local date key.
const f2Day = back => { const d = new Date(); d.setDate(d.getDate() - back); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const f2Days = backs => Object.fromEntries(backs.map(b => [f2Day(b), 1]));
const f2Week = page => page.$$eval('#rw-week .rw-dots i', dots => dots.map(d => d.dataset.state).join(' '));
// The fill of a filled and of a quiet dot against the surface behind them (graphics need 3:1). The surface is the
// nearest backgrounds up the tree laid over each other, so a solid sheet is exact.
const f2DotContrast = page => page.evaluate(() => {
  const lin = v => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
  const lum = ([r, g, b]) => 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
  const ratio = (a, b) => { const [hi, lo] = [lum(a), lum(b)].sort((p, q) => q - p); return (hi + 0.05) / (lo + 0.05); };
  const probe = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
  const rgb = c => { probe.clearRect(0, 0, 1, 1); probe.fillStyle = c; probe.fillRect(0, 0, 1, 1); return [...probe.getImageData(0, 0, 1, 1).data]; };
  const over = (fg, bg, alpha = fg[3] / 255) => [0, 1, 2].map(i => fg[i] * alpha + bg[i] * (1 - alpha));
  const layers = [];
  for (let n = document.querySelector('#rw-week'); n; n = n.parentElement) {
    const c = rgb(getComputedStyle(n).backgroundColor);
    if (c[3]) layers.push(c);
    if (c[3] === 255) break;
  }
  const base = layers.reverse().reduce((bg, c) => over(c, bg), [255, 255, 255]);
  const done = document.querySelector('#rw-week .rw-dots i[data-state="done"]'), quiet = document.querySelector('#rw-week .rw-dots i[data-state="quiet"]');
  const ring = quiet && rgb(getComputedStyle(quiet).boxShadow.match(/^(.*?\))\s/)[1]);
  return {
    done: ratio(over(rgb(getComputedStyle(done).backgroundColor), base), base),
    quiet: ring ? ratio(over(ring, base, (ring[3] / 255) * +getComputedStyle(quiet).opacity), base) : null,
  };
});

// Eleven days with a finished task, one quiet day among them, nothing yet today; then a task finished.
const f2QuietDay = watched(async page => {
  await goHome(page);
  const chip = page.locator('#pulse .streak');
  assert.deepEqual([await chip.textContent(), await chip.evaluate(n => n.tagName), await chip.getAttribute('aria-label')], ['11-day streak', 'BUTTON', 'Rewards: 11-day streak'], 'the quiet day three days ago did not break it');
  assert.ok(await chip.evaluate(n => { const r = n.getBoundingClientRect(); return document.elementFromPoint(r.left + r.width / 2, r.top - 4) === n; }), 'its touch target is taller than it looks, as the count\'s is');
  await chip.tap(); await page.waitForTimeout(150);
  assert.ok(await page.evaluate(() => document.getElementById('rewards-dialog').open), 'the streak chip opens Rewards');
  await page.waitForTimeout(700);
  assert.deepEqual(await page.$$eval('#rw-week .rw-dots i', dots => [...new Set(dots.map(d => getComputedStyle(d).animationName))]), ['dot-in'], 'the week fills in, one day after another');
  assert.deepEqual(await texts(page, 'rw-streak', 'rw-week-count'), ['11-day streak', '5 of 7 days']);
  assert.equal(await f2Week(page), 'done done done quiet done done today', 'today last, still open; the quiet day a hollow ring');
  assert.equal(await page.isVisible('#rw-best'), false, 'no best while this one is the best');
  assert.deepEqual([await page.isVisible('#rw-quiet'), await page.textContent('#rw-quiet')], [true, 'One quiet day a week is fine.'], 'what the hollow ring means, while one is on show');
  assert.equal(await page.getAttribute('#rw-week', 'aria-label'), '5 of the last 7 days, and a quiet day, which keeps the streak going');
  const hero = await page.textContent('.rw-hero');
  assert.equal(/freeze|risk|lost|broke|miss/i.test(hero), false, `nothing to manage, nothing at risk: ${hero}`);
  // the dots are drawn in the reward colour, the same as the ring's line (never red)
  assert.ok(await page.evaluate(() => { const dot = getComputedStyle(document.querySelector('.rw-dots i[data-state="done"]')).backgroundColor; return dot === getComputedStyle(document.getElementById('rw-arc')).stroke; }));
  await page.waitForFunction(() => [...document.querySelectorAll('#rw-week .rw-dots i')].every(d => !d.getAnimations().length), null, { timeout: 3000 });     // (the week has filled in)
  const dots = await page.$$eval('#rw-week .rw-dots i', list => list.map(d => d.getBoundingClientRect()).map(r => [r.width, r.height]));
  assert.ok(dots.every(([w, h]) => w >= 7 && w === h), `seven round dots: ${JSON.stringify(dots)}`);
  const ink = await f2DotContrast(page);
  assert.ok(ink.done >= 3 && ink.quiet >= 3, `the dots stand out from the sheet: ${JSON.stringify(ink)}`);
  const words = await renderedContrast(page, '#rw-streak, #rw-week-count, #rw-quiet');
  assert.ok(words.length === 3 && words.every(w => w.worst >= 4.5), `the streak's words in contrast: ${JSON.stringify(words.map(w => [w.name, w.worst.toFixed(2)]))}`);
  await layoutChecks(page);
  await page.click('#rewards-dialog [data-close]'); await page.waitForTimeout(500);
  // a task finished today: today's dot fills, and the streak and its count go up by one
  await page.tap('#lists .tile-row:nth-child(1) .tile-open'); await page.waitForTimeout(600);
  await page.locator('#open > .row:not(.row-ghost):not(.completing) .check input').first().tap(); await page.waitForTimeout(1200);
  await goHome(page);
  assert.equal(await chip.textContent(), '12-day streak');
  await page.tap('#tally-chip'); await page.waitForTimeout(800);
  assert.deepEqual([await f2Week(page), await page.textContent('#rw-week-count')], ['done done done quiet done done done', '6 of 7 days']);
  // kept: the newest days where every version looks, all of them in the record beside them
  const doc = await stored(page);
  assert.deepEqual([doc.stats.days[f2Day(0)], doc.streak.days[f2Day(0)], Object.keys(doc.streak.days).length], [1, 1, 12]);
});

// A real break: 23 days a month ago, kept in the record (stats.days holds only the newest 21), then two days now.
const f2AfterBreak = async page => {
  const openIt = async () => {
    await goHome(page);
    await page.click('#open-rewards'); await page.waitForTimeout(800);
  };
  await openIt();
  assert.deepEqual(await texts(page, 'rw-streak', 'rw-week-count', 'rw-best'), ['2-day streak', '2 of 7 days', 'Best: 23 days']);
  assert.deepEqual([await page.isVisible('#rw-best'), await page.isVisible('#rw-quiet')], [true, false], 'after a real break the best is still there');
  assert.equal(await f2Week(page), 'none none none none none done done', 'the two days missed in a row are faint, not quiet');
  // every word and dot inside a 320px phone, at the largest text size too, in a dark, a light and an earned theme
  const worst = [];
  for (const [theme, size] of [['jewel', 'm'], ['light', 'xl'], ['blossom', 'xl'], ['aurora', 'm']]) {
    for (const surface of ['solid', 'glass']) {
      await page.evaluate(([theme, size, surface]) => localStorage.setItem('quiet-list-ui', JSON.stringify({ theme, size, surface, glass: 100, kept: { theme } })), [theme, size, surface]);
      await page.reload(); await page.waitForSelector('#app[data-view]'); await page.waitForTimeout(400);
      await openIt();
      const boxes = await page.$$eval('#rw-streak, #rw-week .rw-dots, #rw-week-count, #rw-best', list => list.map(n => n.getBoundingClientRect()).map(r => [r.left, r.right, r.top, r.bottom]));
      assert.ok(boxes.every(([l, r]) => l >= 0 && r <= 320), `${theme}/${size}: inside the screen ${JSON.stringify(boxes)}`);
      const [, dotsRight, dotsTop, dotsBottom] = boxes[1], [countLeft, , countTop] = boxes[2];
      assert.ok(countLeft > dotsRight || countTop >= dotsBottom, `${theme}/${size}: the count beside the dots or under them, never over them`);
      for (const t of await renderedContrast(page, '#rw-streak, #rw-week-count, #rw-best')) worst.push({ where: `${theme}/${size}/${surface} ${t.name}`, ratio: t.worst });
      if (surface === 'solid') {
        const ink = await f2DotContrast(page);
        assert.ok(ink.done >= 3, `${theme}: a filled dot stands out ${ink.done.toFixed(2)}:1`);
      }
    }
  }
  worst.sort((a, b) => a.ratio - b.ratio);
  console.log(`   streak words, lowest contrast: ${worst[0].where} ${worst[0].ratio.toFixed(2)} (${worst.length} measured)`);
  assert.ok(worst.length >= 20, `${worst.length} measured`);
  assert.deepEqual(worst.filter(w => w.ratio < 4.5).map(w => `${w.where} ${w.ratio.toFixed(2)}`), []);
  // the days a quiet day sits in a new streak (10 days, the one 3 days ago quiet) with a better one before it
  const put = backs => page.evaluate(([days, keys]) => {
    const doc = JSON.parse(localStorage.getItem('quiet-list-v1'));
    doc.stats.days = Object.fromEntries(keys.slice(-21).map(k => [k, 1])); doc.streak = { days };
    localStorage.setItem('quiet-list-v1', JSON.stringify(doc));
  }, [f2Days(backs), Object.keys(f2Days(backs)).sort()]);
  await put([1, 2, 4, 5, 6, 7, 8, 9, 10, 11, ...Array.from({ length: 23 }, (_, i) => 30 + i)]);
  await page.evaluate(() => localStorage.setItem('quiet-list-ui', JSON.stringify({ theme: 'blossom', size: 'xl', surface: 'glass', glass: 100, kept: { theme: 'blossom' } })));
  await page.reload(); await page.waitForSelector('#app[data-view]'); await page.waitForTimeout(400);
  await openIt();
  assert.deepEqual(await texts(page, 'rw-streak', 'rw-best', 'rw-quiet'), ['10-day streak', 'Best: 23 days', 'One quiet day a week is fine.']);
  assert.deepEqual([await page.isVisible('#rw-best'), await page.isVisible('#rw-quiet')], [true, true], 'the best, and what the hollow ring means, both');
  // at the largest text on a 320px phone the words go under the ring, and no phrase breaks
  const hero = await page.evaluate(() => {
    const box = n => document.querySelector(n).getBoundingClientRect(), lines = n => Math.round(box(n).height / parseFloat(getComputedStyle(document.querySelector(n)).lineHeight));
    return { under: box('.rw-words').top >= box('.rw-ring').bottom, lines: ['#rw-streak', '#rw-best', '#rw-quiet', '#rw-sweeps'].map(lines) };
  });
  assert.deepEqual(hero, { under: true, lines: [1, 1, 1, 1] });
  await layoutChecks(page);
  // a real break after a quiet day: no streak, so no quiet day beside it, and nothing said about keeping one going
  await put([2, 3, 4, 6, 7, 8, 9, 10]);
  await page.reload(); await page.waitForSelector('#app[data-view]'); await page.waitForTimeout(400);
  await openIt();
  assert.deepEqual([await texts(page, 'rw-streak', 'rw-week-count'), await f2Week(page)], [['No streak yet', '4 of 7 days'], 'done none done done done none today']);
  assert.deepEqual([await page.isVisible('#rw-quiet'), await page.getAttribute('#rw-week', 'aria-label')], [false, '4 of the last 7 days']);
};

// Reduce Motion: the same week, drawn still.
const f2Calm = async page => {
  await goHome(page);
  await page.click('#open-rewards'); await page.waitForTimeout(100);
  assert.ok(await page.$$eval('#rw-week .rw-dots i', dots => dots.every(d => d.getAnimations().length === 0 && getComputedStyle(d).animationName === 'none' && getComputedStyle(d).opacity === '1')), 'every dot in place from the first frame');
  assert.equal(await f2Week(page), 'none none none none done done done');
  assert.deepEqual(await texts(page, 'rw-streak', 'rw-week-count'), ['3-day streak', '3 of 7 days']);
  // a document from before the record: only stats.days, and nothing written just by looking
  assert.equal((await stored(page)).streak, undefined);
  // with a pointer, the streak chip answers a hover as the count beside it does
  await page.click('#rewards-dialog [data-close]'); await page.waitForTimeout(300);
  for (const chip of ['#pulse .pulse-chip.streak', '#tally-chip']) {
    await page.mouse.move(0, 0); await page.waitForTimeout(250);
    const before = await page.$eval(chip, n => getComputedStyle(n).backgroundImage + getComputedStyle(n).backgroundColor);
    await page.hover(chip); await page.waitForTimeout(250);
    assert.notEqual(await page.$eval(chip, n => getComputedStyle(n).backgroundImage + getComputedStyle(n).backgroundColor), before, `${chip} answers a hover`);
  }
};

// [bm] feel fixes. A double tap is one tap: the second tap of the pair lands on whatever the first brought under
// the finger (the next task's circle, the list being opened, a fresh draft, a sheet's backdrop) and is swallowed;
// the same control tapped twice still counts twice, and a steady rhythm of taps a little slower than a double tap
// (ticking tasks off one by one on one spot) all count.
const bmDoubleTap = async (page, selector, { gap = 150, point } = {}) => {
  const { x, y } = point ?? await center(page, selector), p = { x, y }, cdp = await page.context().newCDPSession(page);
  for (const pause of [gap, 0]) {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [p] }); await page.waitForTimeout(40);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await page.waitForTimeout(pause);
  }
  await cdp.detach(); await page.waitForTimeout(900);
};
const bmFresh = async page => {
  await page.evaluate(() => localStorage.clear()); await page.goto(page.url().split('#')[0]);
  await page.waitForSelector('#open .row'); await page.waitForTimeout(450); await cues(page);
};
const bmDoubleTapFlow = async page => {
  for (const gap of [90, 200, 280]) {
    // (on a circle the window is a double tap's, shorter: the next circle may be the next beat of a rhythm)
    if (gap < 250) {
      await bmFresh(page);
      const [first, second] = await page.$$eval('#open .row .t', n => n.slice(0, 2).map(x => x.textContent));
      await bmDoubleTap(page, '#open .row:nth-child(1) .check', { gap });
      const done = await page.$$eval('#done .row .t', n => n.map(x => x.textContent));
      assert.ok(done.includes(first) && !done.includes(second), `${gap}ms: a double tap on a circle ticks that task only (${done})`);
      assert.deepEqual(await cueNames(page), ['done'], `${gap}ms: one tick, one sound`);
    }

    await bmFresh(page);
    const blank = await page.evaluate(() => { const r = document.querySelector('#tail').getBoundingClientRect(); return { x: 200, y: Math.min(r.top + 60, innerHeight - 60) }; });
    await bmDoubleTap(page, null, { gap, point: blank });
    assert.ok(await page.evaluate(() => !!document.querySelector('#open .draft') && document.activeElement.matches('.draft-text')), `${gap}ms: the draft opened by the first tap stays open and ready`);

    // the editor opened by the first tap: its text and tools are left alone (the lowest task on screen, where the
    // list scrolls the card's tools up under the finger)
    await bmFresh(page);
    await page.setViewportSize({ width: 390, height: 664 });
    const low = await page.evaluate(() => { const rows = [...document.querySelectorAll('#open > .row')].filter(r => r.querySelector('.text').getBoundingClientRect().bottom < innerHeight - 8);
      const b = rows.at(-1).querySelector('.text').getBoundingClientRect(); return { id: rows.at(-1).dataset.id, x: b.x + b.width / 2, y: b.y + b.height / 2 }; });
    await bmDoubleTap(page, null, { gap, point: low });
    assert.deepEqual(await page.evaluate(id => ({ editing: document.querySelector('.row .card.editing')?.closest('.row').dataset.id, starred: document.querySelector(`.row[data-id="${id}"]`)?.hasAttribute("data-star") }), low.id),
      { editing: low.id, starred: false }, `${gap}ms: the task opens for editing and nothing in it is pressed`);
    assert.ok(!(await cueNames(page)).includes('star'), `${gap}ms: no star`);
    await page.setViewportSize({ width: 390, height: 844 });

    await bmFresh(page);
    await page.tap('#back'); await page.waitForTimeout(800); await cues(page);
    await bmDoubleTap(page, '#lists .tile-row:nth-child(2) .tile-name', { gap });
    assert.deepEqual(await page.evaluate(() => ({ editing: !!document.querySelector('.card.editing'), renaming: !!document.querySelector('#list-bar input, #lists input'), focus: document.activeElement.id })),
      { editing: false, renaming: false, focus: 'title' }, `${gap}ms: the list opens; its task and its name are left alone`);
    assert.deepEqual(await cueNames(page), ['open']);

    await page.tap('#back'); await page.waitForTimeout(800); await cues(page);
    for (const button of ['#open-settings', '#open-rewards']) {
      await bmDoubleTap(page, button, { gap });
      assert.ok(await page.evaluate(() => !!document.querySelector('dialog.sheet[open]')), `${gap}ms: ${button}'s sheet stays up`);
      assert.deepEqual(await cueNames(page), ['sheet'], `${gap}ms: ${button}: one cue, no dismissal`);
      await page.keyboard.press('Escape'); await page.waitForTimeout(700); await cues(page);
    }
  }
  // the same control twice still counts twice, and a slower second tap is a tap of its own
  await bmFresh(page);
  const expanded = () => page.$eval('#done-toggle', b => b.getAttribute('aria-expanded'));
  const before = await expanded();
  await bmDoubleTap(page, '#done-toggle', { gap: 150 });
  assert.equal(await expanded(), before, 'the Done toggle, tapped twice, opened and closed');
  const [first, second] = await page.$$eval('#open .row .t', n => n.slice(0, 2).map(x => x.textContent));
  await bmDoubleTap(page, '#open .row:nth-child(1) .check', { gap: 600 });
  const done = await page.$$eval('#done .row .t', n => n.map(x => x.textContent));
  assert.ok(done.includes(first) && done.includes(second), `a second tap 600ms on ticks the task that has settled under the finger (${done})`);
  // a rhythm: five taps on the first circle, one every 350ms, tick five tasks (and the guard never swallows a run of
  // them), with motion and with Reduce Motion, where the next task is in place almost at once
  for (const motion of ['no-preference', 'reduce']) {
    await page.emulateMedia({ reducedMotion: motion });
    await bmFresh(page);
    const open = await page.$$eval('#open .row .t', n => n.slice(0, 5).map(x => x.textContent));
    const { x, y } = await center(page, '#open .row:nth-child(1) .check'), cdp = await page.context().newCDPSession(page);
    for (let i = 0; i < 5; i++) {
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] }); await page.waitForTimeout(40);
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await page.waitForTimeout(310);
    }
    await cdp.detach(); await page.waitForTimeout(900);
    const ticked = await page.$$eval('#done .row .t', n => n.map(x => x.textContent));
    assert.deepEqual(open.filter(t => ticked.includes(t)), open, `${motion}: five taps 350ms apart tick five tasks (${ticked})`);
    assert.equal((await cueNames(page)).filter(n => n === 'done' || n === 'clear').length, 5, `${motion}: each tap is heard`);
  }
  await page.emulateMedia({ reducedMotion: 'no-preference' });
};

// [bm] A left swipe on a task ticks at each stop it crosses, heard as well as felt: once for steps, again for
// delete, once more coming back to steps; letting go at the steps stop opens them. The Lists-screen search's
// magnifier lights on focus and stays upright (the add field's plus still turns).
const bmSwipeTicks = async page => {
  const row = await center(page, '#open .row:nth-child(2) .text');
  await cues(page);
  const f = await hand(page);
  await f.down(row); await f.to({ x: row.x - 60, y: row.y }, 8);
  assert.equal(await page.getAttribute('#open .row:nth-child(2)', 'data-zone'), 'steps');
  assert.deepEqual(await cues(page), ['arm'], 'the steps stop ticks once');
  await f.to({ x: row.x - 66, y: row.y }, 4);
  assert.deepEqual(await cues(page), [], 'and only once while the finger rests there');
  await f.to({ x: row.x - 160, y: row.y }, 10);
  assert.equal(await page.getAttribute('#open .row:nth-child(2)', 'data-armed'), '');
  assert.deepEqual(await cues(page), ['arm'], 'the delete stop ticks again');
  await f.to({ x: row.x - 60, y: row.y }, 10);
  assert.equal(await page.getAttribute('#open .row:nth-child(2)', 'data-zone'), 'steps');
  assert.deepEqual(await cues(page), ['arm'], 'back at the steps stop: one tick');
  await f.up();
  assert.ok(await page.evaluate(() => document.activeElement.classList.contains('step-new')), 'letting go there opens the steps');
  await page.evaluate(() => document.activeElement.blur()); await page.waitForTimeout(300);

  await page.tap('#back'); await page.waitForTimeout(800);
  await page.tap('#search input'); await page.waitForTimeout(500);
  assert.equal(await page.$eval('#search .capture-plus', n => getComputedStyle(n).transform), 'none', 'the magnifier stays upright');
  assert.notEqual(await page.$eval('#search .capture-plus', n => getComputedStyle(n).color), await page.$eval('#search input', n => getComputedStyle(n, '::placeholder').color), 'and lights up');
  await page.evaluate(() => document.activeElement.blur());
  await page.tap('#lists .tile-row:nth-child(1) .tile-name'); await page.waitForTimeout(900);
  await page.tap('#thought'); await page.waitForTimeout(500);
  assert.notEqual(await page.$eval('#capture .capture-plus', n => getComputedStyle(n).transform), 'none', 'the add field\'s plus still turns');
};

// [bm] The clean-sweep card, frame by frame. It is not drawn on a room that has not begun to dim; the line under its count
//      keeps the old words while the number climbs and turns to the news once it lands; and the unlock card that follows
//      crossfades with it in one place, the two adding up to a whole card in every frame. With Reduce Motion: the card
//      and its news at once, a short crossfade with no travel, and a sweep on the Lists screen warms its tile for a moment.
const bmWatchCards = page => page.evaluate(() => {
  window.__bm = []; const t0 = performance.now();
  const look = () => {
    const m = document.getElementById('moment');
    const seen = id => { const n = document.getElementById(id), s = getComputedStyle(n); return m.hidden || n.hidden || s.visibility !== 'visible' ? 0 : +s.opacity; };
    const color = m.hidden ? '' : getComputedStyle(m.querySelector('.moment-scrim')).backgroundColor;
    window.__bm.push({ sweep: seen('sweep-card'), unlock: seen('unlock-card'), up: !m.hidden && !document.getElementById('unlock-card').hidden,
      scrim: m.hidden ? 0 : /\/|rgba/.test(color) ? +color.match(/([\d.]+)\)$/)[1] : 1, moved: getComputedStyle(document.getElementById('unlock-card')).transform,
      total: document.getElementById('sweep-total').textContent, next: document.getElementById('sweep-next').textContent });
    if (performance.now() - t0 < 5000) requestAnimationFrame(look);
  };
  requestAnimationFrame(look);
});
const bmHandOver = (frames, least) => {
  const from = frames.findIndex(f => f.up);
  assert.ok(from > 0, 'the unlock card follows the clean-sweep card');
  const gaps = frames.slice(from).filter(f => f.sweep + f.unlock < least);
  assert.deepEqual(gaps, [], 'between them, a whole card in every frame');
  assert.deepEqual([frames.at(-1).sweep, frames.at(-1).unlock], [0, 1], 'and then the unlock card alone');
  return frames.slice(from);
};
const bmCardFlow = watched(async page => {
  await page.tap('#open .row:nth-child(1) .check'); await page.waitForTimeout(900);
  await bmWatchCards(page);
  await page.tap('#clear-done'); await page.waitForTimeout(4500);       // 226 to 232: past Deep Sea at 230
  const frames = await page.evaluate(() => window.__bm);
  const first = frames.find(f => f.sweep > 0);
  assert.ok(first.scrim >= 0.1, `the room has begun to dim before the card is drawn (${first.scrim})`);
  const climbing = frames.filter(f => f.sweep > 0 && f.total !== '232');
  assert.ok(climbing.length >= 3, `the count climbs (${climbing.length} frames)`);
  assert.deepEqual([...new Set(climbing.map(f => f.next))], ['4 to Deep Sea'], 'while it climbs, the old words');
  assert.deepEqual([...new Set(frames.filter(f => /unlocked/.test(f.next)).map(f => f.total))], ['232'], 'the news only once the count has landed');
  const handing = bmHandOver(frames, 0.85);
  const both = handing.filter(f => f.sweep > 0.1 && f.unlock > 0.1).length;
  assert.ok(both >= 4, `both on screen at once for a moment, long enough to be seen: one becomes the other, not a cut (${both} frames)`);
  assert.ok(handing.some(f => f.moved !== 'none'), 'the unlock card rises into place');
});
const bmCardCalm = watched(async page => {
  await page.tap('#open .row:nth-child(1) .check'); await page.waitForTimeout(500);
  await bmWatchCards(page);
  await page.tap('#clear-done'); await page.waitForTimeout(4400);      // (with a reward waiting the card stays 3.4 s, so Share is in reach)
  const frames = await page.evaluate(() => window.__bm);
  const first = frames.find(f => f.sweep > 0);
  assert.deepEqual([first.total, first.next], ['232', 'Deep Sea unlocked'], 'the card comes with its number and its news in place');
  const handing = bmHandOver(frames, 0.75);
  assert.deepEqual([...new Set(handing.map(f => f.moved))], ['none'], 'nothing travels: a crossfade');
  await page.tap('#unlock-later'); await page.waitForTimeout(400);
  await page.tap('#back'); await page.waitForTimeout(800);
  await page.focus('#lists .tile-row:nth-child(2) .tile-open');
  await page.evaluate(() => { window.__glow = []; const t0 = performance.now(); const look = () => { const t = document.querySelector('#lists .tile-row:nth-child(2) .tile'); if (t?.classList.contains('swept')) window.__glow.push(+getComputedStyle(t, '::before').opacity); if (performance.now() - t0 < 1500) requestAnimationFrame(look); }; requestAnimationFrame(look); });
  await page.keyboard.press('s'); await page.waitForTimeout(1600);
  const glow = await page.evaluate(() => window.__glow);
  assert.ok(glow.length >= 4 && Math.max(...glow) > 0.8, `a sweep on the Lists screen lights its tile (${glow.length} frames, up to ${Math.max(...glow, 0)})`);
  assert.ok(glow.filter(o => o > 0.08 && o < 0.92).length >= 2, `and the light comes and goes softly, never a stripe switched on and off (${glow.map(o => o.toFixed(2))})`);
});
// [bm] The reward pill, frame by frame: it keeps one width from the moment it arrives (room for the longer of its two
//      lines), so nothing in it jumps sideways when the news turns over; and its count only ever climbs.
const bmPillFlow = watched(async page => {
  await page.evaluate(() => {
    window.__pill = []; const t0 = performance.now();
    const look = () => {
      const pill = document.getElementById('tally');
      if (!pill.hidden && !pill.hasAttribute('data-off')) window.__pill.push({ width: pill.offsetWidth, total: document.getElementById('tally-total').textContent, next: document.getElementById('tally-next').textContent });
      if (performance.now() - t0 < 2600) requestAnimationFrame(look);
    };
    requestAnimationFrame(look);
  });
  await page.tap('#clear-done'); await page.waitForTimeout(2700);       // 226 to 231: past Deep Sea at 230, three tasks still open
  const frames = await page.evaluate(() => window.__pill);
  assert.ok(frames.length >= 10, `the pill was seen (${frames.length} frames)`);
  assert.deepEqual([...new Set(frames.map(f => f.width))].length, 1, `one width throughout (${[...new Set(frames.map(f => f.width))]})`);
  assert.ok(frames.some(f => f.next === '4 to Deep Sea') && frames.at(-1).next === 'Deep Sea unlocked', 'and the news did turn over in it');
  const counts = frames.map(f => Number(f.total.replace(/[^\d-]/g, '')));
  assert.ok(counts.every((n, i) => n >= 226 && (i === 0 || n >= counts[i - 1])) && !frames.some(f => f.total.includes('-')), `the count only climbs (${[...new Set(counts)]})`);
});

/* ---------- [ba] data safety: tabs, slow connections, letting go of an account ---------- */
const baStored = page => page.evaluate(() => localStorage.getItem('quiet-list-v1') || '');
// Two tabs of one browser, signed out: an Undo or an edit in one tab never deletes what the other tab added.
const baTwoTabs = async page => {
  const other = await page.context().newPage();
  await other.goto(base + '/'); await other.waitForSelector('#open .row'); await other.waitForTimeout(450);
  const [, gone] = await openTexts(page);
  // Undo in this tab, after the other tab added a task
  await page.click('#open .row:nth-child(2) .text'); await page.waitForTimeout(350);
  await page.click('#open .card.editing .tool-delete'); await page.waitForTimeout(400);
  assert.equal(await page.isVisible('#toast-undo'), true, '(Undo is on offer)');
  await other.waitForTimeout(300);
  await addThought(other, 'Added in the other tab');
  await page.waitForTimeout(300);
  await page.click('#toast-undo'); await page.waitForTimeout(500);
  let saved = await baStored(page);
  assert.ok(saved.includes(gone), 'Undo brings the deleted task back');
  assert.ok(saved.includes('Added in the other tab'), 'and keeps what the other tab added');
  assert.ok((await openTexts(page)).includes('Added in the other tab'), 'which this tab shows too');
  await other.waitForTimeout(400);
  assert.ok((await openTexts(other)).includes(gone), 'the other tab sees the task come back');
  // an edit in this tab, begun before the other tab added a task and finished after
  await page.click('#open .row:nth-child(3) .text'); await page.waitForTimeout(350);
  await addThought(other, 'Second from the other tab');
  await page.waitForTimeout(300);
  await page.fill('#open .card.editing .edit-text', 'Edited in this tab');
  await page.keyboard.press('Enter'); await page.waitForTimeout(400);
  saved = await baStored(page);
  assert.ok(saved.includes('Edited in this tab'), 'the edit is saved');
  assert.ok(saved.includes('Second from the other tab') && saved.includes('Added in the other tab'), 'and nothing the other tab added is lost');
  await page.waitForTimeout(400);
  assert.ok((await openTexts(page)).includes('Second from the other tab'), 'this tab shows it once the edit is done');
  // an edit left without a change, then the pin switch and Focus, which store the lists without changing them
  for (const [i, then] of ['pin', 'focus'].entries()) {
    const text = `${then} from the other tab`;
    await page.click(`#open .row:nth-child(${i + 2}) .text`); await page.waitForTimeout(350);
    await addThought(other, text);
    await page.waitForTimeout(300);
    await page.keyboard.press('Escape'); await page.waitForTimeout(400);
    assert.ok((await openTexts(page)).includes(text), `after an edit with no change this tab shows what the other added (${then})`);
    if (then === 'pin') {
      await page.click('#list-more'); await page.waitForTimeout(500);
      await page.click('#pin-toggle'); await page.waitForTimeout(300);
      await page.keyboard.press('Escape'); await page.waitForTimeout(400);
    } else {
      await page.click('#focus-open'); await page.waitForTimeout(500);
      for (let n = 0; n < 3; n++) { await page.evaluate(() => document.querySelector('#focus-pick-list input[type=checkbox]:not(:checked)')?.click()); await page.waitForTimeout(120); }
      await page.click('#focus-start'); await page.waitForTimeout(500);
    }
    assert.ok((await baStored(page)).includes(text), `${then === 'pin' ? 'the pin switch' : 'starting Focus'} keeps what the other tab added`);
    await other.waitForTimeout(300);
    assert.ok((await openTexts(other)).includes(text), 'and the other tab still shows it');
  }
  // the other tab empties Recently deleted while this tab offers Undo: nothing of it is brought back, and it says so
  await page.keyboard.press('Escape'); await page.waitForTimeout(500);                       // (the Focus stage)
  await page.click('#open .row:nth-child(2) .text'); await page.waitForTimeout(350);
  await page.click('#open .card.editing .tool-delete'); await page.waitForTimeout(400);
  await other.evaluate(() => document.getElementById('open-settings').click()); await other.waitForTimeout(400);
  await other.evaluate(() => document.getElementById('open-trash').click()); await other.waitForTimeout(500);
  await other.evaluate(() => document.getElementById('trash-empty').click()); await other.waitForTimeout(300);
  await other.evaluate(() => document.getElementById('trash-confirm-yes').click()); await other.waitForTimeout(400);
  assert.ok(!(await page.evaluate(() => localStorage.getItem('quiet-list-v1-log') || '')).includes('Added in the other tab'), 'no task text is left in the change note');
  const back = (await openTexts(page)).length;
  await page.click('#toast-undo'); await page.waitForTimeout(400);
  assert.equal((await openTexts(page)).length, back + 1, 'Undo brings the task back');
  assert.equal(JSON.parse(await baStored(page)).trash?.length ?? 0, 0, 'and Recently deleted stays empty');
  // what the other tab added after the offer and then emptied away cannot be replayed: Undo says so, and changes nothing
  await page.click('#open .row:nth-child(2) .text'); await page.waitForTimeout(350);
  await page.click('#open .card.editing .tool-delete'); await page.waitForTimeout(400);
  await other.reload(); await other.waitForSelector('#open .row'); await other.waitForTimeout(400);
  await addThought(other, 'Added, then emptied away');
  await other.evaluate(() => document.getElementById('open-settings').click()); await other.waitForTimeout(400);
  await other.evaluate(() => document.getElementById('open-trash').click()); await other.waitForTimeout(500);
  await other.evaluate(() => { document.getElementById('trash-empty').click(); document.getElementById('trash-confirm-yes').click(); }); await other.waitForTimeout(400);
  const stored = await baStored(page);
  await page.click('#toast-undo'); await page.waitForTimeout(400);
  assert.equal(await page.textContent('#toast-text'), 'Not undone: the lists were changed in another tab.');
  assert.equal(await baStored(page), stored, 'nothing is put back over the other tab');
  await other.close();
};
// Signed in on a slow connection: Undo puts back everything it offered, and signing out waits for changes on their way.
const baSlowConnection = async page => {
  await page.evaluate(() => document.getElementById('open-settings').click());
  await page.waitForSelector('#login-form:not([hidden])');
  await page.click('#signup-toggle');
  await page.fill('#login-name', 'ba-slow-sample'); await page.fill('#login-password', 'slow river lantern 27'); await page.fill('#login-setup', SETUP);
  await page.click('#login-submit');
  await page.waitForSelector('#account-in:not([hidden])');
  await saveRecoveryCode(page);
  if (await page.isVisible('#migrate-no')) await page.click('#migrate-no');
  await closeSettings(page); await page.waitForTimeout(300);
  await page.evaluate(() => { location.hash = 'list-' + JSON.parse(localStorage.getItem('quiet-list-account')).base.lists[0].id; }); await page.waitForTimeout(500);
  const account = () => page.evaluate(() => JSON.parse(localStorage.getItem('quiet-list-account')));
  const onServer = async text => (await e2e.db.get("SELECT d.json FROM docs d JOIN users u ON u.id = d.user_id WHERE u.username = 'ba-slow-sample'"))?.json.includes(text);
  await addThought(page, 'Keep this one');                                    // (a new account's list starts empty)
  await waitFor(async () => !(await account()).queue.length, '(sent)');
  await page.context().route('**/api/ops', async route => { await new Promise(r => setTimeout(r, 1500)); await route.continue().catch(() => {}); });
  // a first change is on its way when a task is deleted with Undo on offer; the first answer arrives meanwhile
  await addThought(page, 'Sent on a slow line');
  await page.waitForTimeout(200);
  const gone = 'Keep this one';
  await page.click('#open .row:last-child .text'); await page.waitForTimeout(350);
  await page.click('#open .card.editing .tool-delete'); await page.waitForTimeout(300);
  await waitFor(async () => (await account()).queue.length === 1, 'the first change is confirmed while Undo is on offer');
  await page.click('#toast-undo'); await page.waitForTimeout(400);
  assert.ok((await openTexts(page)).includes(gone), 'Undo brings the task back');
  assert.equal((await account()).queue.length, 0, 'and nothing of the delete is left to send');
  await page.waitForTimeout(8000);                                            // the time the offer would have lasted, and more
  assert.ok(await onServer('Sent on a slow line'), '(the first change reached the account)');
  const doc = JSON.parse((await e2e.db.get("SELECT d.json FROM docs d JOIN users u ON u.id = d.user_id WHERE u.username = 'ba-slow-sample'")).json);
  assert.ok(doc.lists.some(l => l.tasks.some(t => t.text === gone)) && !(doc.trash ?? []).length, 'the account never deleted the task');
  // signing out right after a change: it waits for that change to arrive, then signs out
  await addThought(page, 'The last word before signing out');
  await page.evaluate(() => document.getElementById('open-settings').click()); await page.waitForTimeout(300);
  await page.click('#logout');
  await waitFor(async () => /Signed out\./.test(await page.textContent('#settings-status')), 'signed out once the change has arrived');
  assert.ok(await onServer('The last word before signing out'), 'the change is in the account, not lost with the device copy');
  await page.context().unroute('**/api/ops');
  // signed out from elsewhere: a screen reader is told, not only the line at the foot of the Lists screen
  await page.fill('#login-name', 'ba-slow-sample'); await page.fill('#login-password', 'slow river lantern 27'); await page.click('#login-submit');
  await page.waitForSelector('#account-in:not([hidden])');
  if (await page.isVisible('#migrate-no')) await page.click('#migrate-no');
  await closeSettings(page); await page.waitForTimeout(300);
  await e2e.db.run("DELETE FROM sessions WHERE user_id = (SELECT id FROM users WHERE username = 'ba-slow-sample')");
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  await waitFor(async () => /Signed out/.test(await page.textContent('#sync-line')), 'the device notices it is signed out');
  await page.waitForTimeout(100);
  assert.match(await page.textContent('#live'), /^Signed out of ba-slow-sample on this device\. Changes made here are kept on this device/, 'and says so to a screen reader');
};

// Two tabs signed in to one account, offline: a change made in one survives the other's save, and reaches the account.
const baTwoTabsSignedIn = async page => {
  await page.evaluate(() => document.getElementById('open-settings').click());
  await page.waitForSelector('#login-form:not([hidden])');
  await page.click('#signup-toggle');
  await page.fill('#login-name', 'ba-tabs-sample'); await page.fill('#login-password', 'quiet maple harbour 41'); await page.fill('#login-setup', SETUP);
  await page.click('#login-submit');
  await page.waitForSelector('#account-in:not([hidden])');
  await saveRecoveryCode(page);
  if (await page.isVisible('#migrate-no')) await page.click('#migrate-no');
  await closeSettings(page); await page.waitForTimeout(300);
  const listId = await page.evaluate(() => JSON.parse(localStorage.getItem('quiet-list-account')).base.lists[0].id);
  await page.evaluate(id => { location.hash = 'list-' + id; }, listId); await page.waitForTimeout(500);
  const other = await page.context().newPage();
  await other.goto(`${base}/#list-${listId}`); await other.waitForSelector('#thought'); await other.waitForTimeout(600);
  await page.context().setOffline(true);
  for (const tab of [page, other]) await tab.evaluate(() => window.dispatchEvent(new Event('offline')));
  await addThought(page, 'Offline in this tab');
  await addThought(other, 'Offline in the other tab');
  await page.waitForTimeout(300);
  const queued = (await page.evaluate(() => JSON.parse(localStorage.getItem('quiet-list-account')).queue.map(entry => entry.op.text))).sort();
  assert.deepEqual(queued, ['Offline in the other tab', 'Offline in this tab'], 'the stored queue keeps both tabs\' changes');
  assert.ok((await openTexts(page)).includes('Offline in the other tab'), 'and each tab shows the other\'s');
  await other.close();                                                      // the tab that saved last is closed while offline
  await page.context().setOffline(false);
  await page.evaluate(() => window.dispatchEvent(new Event('online')));
  const onServer = async () => (await e2e.db.get("SELECT d.json FROM docs d JOIN users u ON u.id = d.user_id WHERE u.username = 'ba-tabs-sample'"))?.json ?? '';
  await waitFor(async () => (await onServer()).includes('Offline in this tab') && (await onServer()).includes('Offline in the other tab'), 'both changes reach the account');
};

// The help pages, opened offline on a phone that never opened them online, still show their logo; the manifest
// offers Android a one-colour icon that is really there.
const baPagesOffline = async page => {
  const manifest = await page.evaluate(() => fetch('manifest.webmanifest').then(r => r.json()));
  const mono = manifest.icons.find(icon => icon.purpose === 'monochrome');
  assert.ok(mono, 'the manifest lists a monochrome icon');
  assert.equal(await page.evaluate(src => fetch(src).then(r => r.ok && r.headers.get('content-type')), mono.src), 'image/png', 'and it is there');
  // it is the same mark as the full-colour icons, in the same place: its shape covers the bright mark of the maskable icon
  const maskable = manifest.icons.find(icon => icon.purpose === 'maskable');
  const overlap = await page.evaluate(async ([one, colour]) => {
    const pixels = async src => {
      const image = new Image(); image.src = src; await image.decode();
      const canvas = new OffscreenCanvas(256, 256), g = canvas.getContext('2d');
      g.drawImage(image, 0, 0, 256, 256);
      return g.getImageData(0, 0, 256, 256).data;
    };
    const [a, b] = await Promise.all([pixels(one), pixels(colour)]);
    let both = 0, either = 0;
    for (let i = 0; i < a.length; i += 4) {
      const inOne = a[i + 3] > 128, inColour = b[i] > 200 && b[i + 1] > 140;
      both += inOne && inColour; either += inOne || inColour;
    }
    return both / either;
  }, [mono.src, maskable.src]);
  assert.ok(overlap > 0.85, `the monochrome icon is the same mark as the others (overlap ${overlap.toFixed(2)})`);
  await page.evaluate(() => navigator.serviceWorker.ready); await page.waitForTimeout(800);
  await page.context().setOffline(true);
  for (const file of ['privacy.html', 'support.html', 'delete-account.html']) {
    await page.goto(`${base}/${file}`); await page.waitForSelector('h1'); await page.waitForTimeout(200);
    assert.equal(await page.evaluate(() => { const img = document.querySelector('.back img'); return img.complete && img.naturalWidth > 0; }), true, `${file} shows its logo offline`);
  }
  await page.context().setOffline(false);
};
// Controls and counts say "task", in the right number.
const baTaskWords = async page => {
  assert.equal(await page.getAttribute('#fab', 'aria-label'), 'Add a task');
  assert.equal(await page.getAttribute('#trash-list', 'aria-label'), 'Recently deleted tasks and lists');
  assert.match(await page.getAttribute('[data-fk="k:ba-t1"]', 'aria-label'), /^0 of 1 step done, Post the parcel$/, 'one step is a step');
  await page.click('#open .row:nth-child(2) .text'); await page.waitForTimeout(350);
  assert.equal(await page.getAttribute('#open .card.editing .edit-text', 'aria-label'), 'Edit task');
  await page.keyboard.press('Escape'); await page.waitForTimeout(300);
  const words = await page.evaluate(() => document.getElementById('app').innerText + ' ' + [...document.querySelectorAll('[aria-label], [placeholder], [title]')]
    .map(n => [n.getAttribute('aria-label'), n.getAttribute('title')].join(' ')).join(' '));
  assert.ok(!/\b(items?|to-?dos?)\b/i.test(words), 'no control or count speaks of items or to-dos');
  // the Focus stage counts a task's one step as a step, as its chip does
  await page.click('#focus-open'); await page.waitForTimeout(500);
  for (let n = 0; n < 2; n++) { await page.evaluate(() => document.querySelector('#focus-pick-list input[type=checkbox]:not(:checked)')?.click()); await page.waitForTimeout(120); }
  await page.click('#focus-start'); await page.waitForTimeout(600);
  assert.match(await page.textContent('#focus-cards'), /Errands\s*· 0\/1 step(?!s)/, 'one step on the Focus stage');
};
const baWordsDoc = { version: 2, lists: [{ id: 'ba-l1', name: 'Errands', color: 'sage', rev: 1, tasks: [
  { id: 'ba-t1', text: 'Post the parcel', done: false, rev: 1, steps: [{ id: 'ba-s1', text: 'Find the tape', done: false }] },
  { id: 'ba-t2', text: 'Water the plants', done: false, rev: 1 }] }] };
// In the iPhone shell the page lives at capacitor://localhost: an invitation link must name the real server.
const baShellLinks = async page => {
  await page.evaluate(() => { window.QuietNative = { platform: 'ios', server: 'https://lists.example.org' }; });     // (what the shell's bridge sets)
  await page.evaluate(() => document.getElementById('open-settings').click());
  await page.waitForSelector('#login-form:not([hidden])');
  await page.click('#signup-toggle');
  await page.fill('#login-name', 'ba-shell-sample'); await page.fill('#login-password', 'harbour kettle violet 58'); await page.fill('#login-setup', SETUP);
  await page.click('#login-submit');
  await page.waitForSelector('#account-in:not([hidden])');
  await saveRecoveryCode(page);
  if (await page.isVisible('#migrate-no')) await page.click('#migrate-no');
  await closeSettings(page); await page.waitForTimeout(300);
  await page.tap('#list-more'); await page.waitForTimeout(500);
  await page.tap('#share-invite');
  await page.waitForSelector('#share-link:not([hidden])');
  assert.match(await page.textContent('#share-url'), /^https:\/\/lists\.example\.org\/#join-[A-Za-z0-9_-]{20,}$/, 'the link names the real server, not the page\'s own address');
};
// List options on a phone: the keyboard does not rise over the sheet, and the pin switch is offered only where a
// home-screen shortcut can use it (not on iPhone).
const baListOptions = async page => {
  const iphone = await page.evaluate(() => /iPhone/.test(navigator.userAgent));
  await page.tap('#list-more'); await page.waitForTimeout(600);
  assert.notEqual(await page.evaluate(() => document.activeElement.id), 'list-name', 'no field is focused, so no keyboard opens over the options');
  assert.equal(await page.isVisible('#pin-toggle'), !iphone, iphone ? 'iPhone has no home-screen shortcuts: no pin switch' : 'Android keeps the pin switch');
  await page.tap('#list-name'); await page.waitForTimeout(200);
  assert.equal(await page.evaluate(() => document.activeElement.id), 'list-name', 'the name is one tap away');
  await page.tap('#list-cancel-x'); await page.waitForTimeout(500);
  await page.tap('#back'); await page.waitForTimeout(500);
  await page.tap('#new-list'); await page.waitForTimeout(600);
  assert.equal(await page.evaluate(() => document.activeElement.id), 'list-name', 'a new list still starts with its name');
};
// ---- [bp] speed: long lists, sheets, Back ----
// A long list (300 tasks: every few with steps, a due date or a star; the last 40 done) beside a few short ones.
// Every word is invented.
const LONG_LIST = 'b0000000-0000-4000-8000-000000000301';
function longListData() {
  const words = ['Sort', 'Call', 'Find', 'Fix', 'Plan', 'Buy', 'Read', 'Clean', 'Book', 'Check'];
  const things = ['the shelf', 'the bike', 'a recipe long enough to wrap onto a second line on a phone', 'the lamp', 'old photos', 'the drawer'];
  const uid = (kind, n) => `${kind}0000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
  const day = k => new Date(Date.now() + k * 86400000).toISOString().slice(0, 10);
  let n = 0;
  const task = (i, j) => {
    const t = { id: uid('a', ++n), text: `${words[(i + j) % 10]} ${things[(i * 3 + j) % 6]} ${j + 1}`, done: false, rev: 1 };
    if (j % 7 === 3) t.steps = [{ id: `s${n}a`, text: 'First step', done: true }, { id: `s${n}b`, text: 'Second step', done: false }];
    if (j % 5 === 1) t.due = { date: day((j % 9) - 2) };
    if (j % 11 === 0) t.star = true;
    return t;
  };
  const long = Array.from({ length: 300 }, (_, j) => ({ ...task(0, j), done: j >= 260 }));
  const lists = [{ id: LONG_LIST, name: 'Long list', color: 'sage', rev: 1, tasks: long }];
  for (let i = 1; i < 4; i++) lists.push({ id: uid('b', 301 + i), name: `Short list ${i}`, color: ['peach', 'sky', 'rose'][i - 1], rev: 1, tasks: Array.from({ length: 8 }, (_, j) => task(i, j)) });
  return { version: 2, lists, stats: { swept: 40, cleared: 40 }, trash: [] };
}
const bpLongList = async page => {
  await page.tap('#done-toggle'); await page.waitForTimeout(300);
  await page.evaluate(() => { document.getElementById('scroller').scrollTop = 0; }); await page.waitForTimeout(500);
  // a task's swipe icons are drawn only while it is being swiped
  const icons = () => page.evaluate(() => [...document.querySelectorAll('#open > .row')].map(row => getComputedStyle(row.querySelector('.reveal.left')).contentVisibility));
  assert.deepEqual([...new Set(await icons())], ['hidden'], 'no row draws its swipe icons at rest');
  const row = await center(page, '#open .row:nth-child(2) .text');
  const cdp = await page.context().newCDPSession(page);
  const touch = (type, x) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y: row.y }] });
  await touch('touchStart', row.x);
  for (let dx = 6; dx <= 90; dx += 6) { await touch('touchMove', row.x + dx); await page.waitForTimeout(12); }
  const swiping = await page.evaluate(() => { const reveal = document.querySelector('#open > .row:nth-child(2) > .reveal.left'), icon = reveal.querySelector('svg').getBoundingClientRect(); return [getComputedStyle(reveal).contentVisibility, getComputedStyle(reveal).opacity, Math.round(icon.width) > 10]; });
  assert.deepEqual(swiping, ['visible', '1', true], 'mid-swipe, its icon is drawn and shown');
  await touch('touchMove', row.x + 4); await page.waitForTimeout(40); await touch('touchEnd'); await page.waitForTimeout(700);
  assert.deepEqual([...new Set(await icons())], ['hidden'], 'and put away again once it has sprung back');
  // screen readers and the keyboard still reach every row of a long list
  const { nodes } = await cdp.send('Accessibility.getFullAXTree');
  const named = new Set(nodes.filter(node => node.role?.value === 'checkbox').map(node => node.name?.value));
  const wanted = await page.$$eval('#open > .row:nth-child(1), #open > .row:nth-child(250), #done > .row:last-child', rows => rows.map(r => r.querySelector('.check input').getAttribute('aria-label')));
  assert.deepEqual(wanted.filter(name => !named.has(name)), [], `rows far down are read out (${wanted})`);
  assert.ok(named.size >= 300, `every row's box is there to be read (${named.size})`);
  await cdp.detach();
  // a tick: the rows on show close up, and only rows near the screen are given a glide
  await page.evaluate(() => { window.__glides = 0; const animate = Element.prototype.animate; Element.prototype.animate = function (...args) { if (this.matches('#open > .row, #done > .row')) window.__glides++; return animate.apply(this, args); }; });
  const second = await page.textContent('#open .row:nth-child(2) .t');
  await page.tap('#open .row:nth-child(1) .check'); await page.waitForTimeout(900);
  const glides = await page.evaluate(() => window.__glides);
  assert.ok(glides > 3 && glides < 40, `the rows near the screen glide, not all 300 (${glides})`);
  assert.equal(await page.textContent('#open .row:nth-child(1) .t'), second, 'and the next task is first');
  // the screen out of view sleeps, both ways, and Back keeps the focus on the tile
  const asleep = () => page.evaluate(() => ['home', 'list'].map(id => getComputedStyle(document.getElementById(id)).contentVisibility).join());
  assert.equal(await asleep(), 'hidden,visible', 'on a list, the Lists screen sleeps');
  // part-way down; leaving and waking, the rows far from there are passed over at their own height
  await page.evaluate(() => { document.getElementById('scroller').scrollTop = 6000; }); await page.waitForTimeout(400);
  const place = () => page.evaluate(() => { const row = [...document.querySelectorAll('#open > .row')].find(r => r.getBoundingClientRect().top > 150); return [document.getElementById('scroller').scrollTop, row.dataset.id, Math.round(row.getBoundingClientRect().top)]; });
  const there = await place();
  const far = () => page.evaluate(() => document.querySelectorAll('#list .row.far').length);
  await page.tap('#back'); await page.waitForTimeout(1200);
  assert.equal(await asleep(), 'visible,hidden', 'on the Lists screen, the list sleeps');
  assert.equal(await page.evaluate(() => document.activeElement.closest('.tile-row')?.dataset.id), LONG_LIST, 'focus is on the tile');
  assert.ok(await far() > 200, `while it is away, the rows far from where it was left are passed over (${await far()})`);
  await page.tap(`#lists .tile-row[data-id="${LONG_LIST}"] .tile-open`); await page.waitForTimeout(1200);
  assert.equal(await asleep(), 'hidden,visible');
  assert.equal(await page.textContent('#title'), 'Long list');
  assert.equal(await page.textContent('#open .row:nth-child(1) .t'), second, 'the list is as it was');
  assert.deepEqual(await place(), there, 'at the same place, every row at the same height');
  assert.equal(await far(), 0, 'once it has landed, every row is drawn again');
  const again = await page.context().newCDPSession(page);
  const read = (await again.send('Accessibility.getFullAXTree')).nodes.filter(node => !node.ignored && node.role?.value === 'checkbox').length;
  assert.ok(read >= 299, `and read out (${read})`);
  await again.detach();
  await page.evaluate(() => { document.getElementById('scroller').scrollTop = 0; }); await page.waitForTimeout(300);
  // a sheet over it, and back: the list on show throughout
  await page.tap('#list-more'); await page.waitForTimeout(700);
  assert.equal(await page.evaluate(() => document.getElementById('list-dialog').open), true);
  assert.equal(await asleep(), 'hidden,visible');
  await page.tap('#list-cancel-x'); await page.waitForTimeout(700);
  assert.equal(await page.evaluate(() => !!document.querySelector('dialog[open]')), false);
};
// Rewards rising from the bottom edge: its path is filled once the sheet's first frame is on the screen, never seen
// empty; faded in (Reduce Motion) it is all there at once.
const bpRewardsPath = async page => {
  await page.tap('#back'); await page.waitForTimeout(900);
  for (const calm of [false, true]) {
    await page.emulateMedia({ reducedMotion: calm ? 'reduce' : 'no-preference' });
    await page.evaluate(() => {
      window.__frames = []; const sheet = document.getElementById('rewards-dialog'), path = document.getElementById('rw-path'), t0 = performance.now();
      const look = () => { if (sheet.open) window.__frames.push([sheet.getBoundingClientRect().top, path.getBoundingClientRect().top, path.children.length]); if (performance.now() - t0 < 900) requestAnimationFrame(look); };
      requestAnimationFrame(look);
    });
    await tapNow(page, '#tally-chip');
    const atOnce = await page.evaluate(() => document.getElementById('rw-path').children.length);
    await page.waitForTimeout(1000);
    const frames = await page.evaluate(() => window.__frames);
    assert.ok(frames.length > 3);
    assert.deepEqual(frames.filter(([, top, rungs]) => !rungs && top < page.viewportSize().height), [], 'the path is never seen empty');
    assert.ok(frames.at(-1)[2] > 10, 'and it is all there once the sheet is up');
    if (calm) assert.ok(atOnce > 10, 'faded in, it is there from the start');
    await page.tap('#rewards-dialog [data-close]'); await page.waitForTimeout(700);
  }
};

/* ---------- [z-speed] tap-to-frame: sheets on the compositor, Back on a long list ---------- */
// One move, traced: which animations could not run on the compositor (and why: 16 is "added, not replacing"), and the
// elements styled in each restyle and the named functions run after the frame that answered the tap, up to the
// user-timing mark `until` (or the end). Counts, not times: the machine running the tests is shared.
async function zTrace(page, act, { wait = 900, until = null } = {}) {
  const cdp = await page.context().newCDPSession(page), events = [];
  cdp.on('Tracing.dataCollected', d => events.push(...d.value));
  const done = new Promise(resolve => cdp.once('Tracing.tracingComplete', resolve));
  await cdp.send('Tracing.start', { categories: 'devtools.timeline,disabled-by-default-devtools.timeline,blink.animations,devtools.timeline.async,blink.user_timing', transferMode: 'ReportEvents' });
  await page.waitForTimeout(100);
  await act();
  await page.waitForTimeout(wait);
  await cdp.send('Tracing.end'); await done; await cdp.detach();
  const key = e => e.id2?.local ?? e.id2?.global ?? e.id, named = {};
  for (const e of events) if (e.name === 'Animation' && e.ph === 'b') named[key(e)] = e.args.data.nodeName;
  const notComposited = events.filter(e => e.name === 'Animation' && e.args?.data?.compositeFailed).map(e => `${named[key(e)] ?? '?'} (${e.args.data.compositeFailed})`);
  const main = events.find(e => e.name === 'thread_name' && e.args?.name === 'CrRendererMain');
  const on = events.filter(e => e.pid === main.pid && e.tid === main.tid && e.ph === 'X').sort((a, b) => a.ts - b.ts);
  const click = on.find(e => e.name === 'EventDispatch' && e.args?.data?.type === 'click');
  const answered = click && on.find(e => (e.name === 'Commit' || e.name === 'Layerize') && e.ts > click.ts + click.dur);
  const end = until ? events.find(e => e.name === until)?.ts ?? Infinity : Infinity;
  const between = on.filter(e => answered && e.ts > answered.ts && e.ts < end);
  const styled = between.filter(e => e.name === 'UpdateLayoutTree').map(e => e.args?.elementCount ?? 0);
  const calls = between.filter(e => e.name === 'FunctionCall' && e.args?.data?.functionName).map(e => ({ name: e.args.data.functionName, ms: (e.tdur ?? e.dur) / 1000 }));
  return { notComposited, styled, calls, answered: !!answered, ended: end < Infinity };
}
// A sheet's own moves (rising, a drag let go springing home, leaving) replace its transform, so the compositor plays
// them whatever the page is doing: added, they were played on the main thread and stood still through the frame that
// opens a sheet (which restyles the whole page). Each still lands where it should.
const zSheetsComposited = async page => {
  const sheet = '#list-dialog';
  const { notComposited } = await zTrace(page, async () => {
    await tapNow(page, '#list-more'); await page.waitForTimeout(700);
    const head = await center(page, `${sheet} .sheet-head h2`);
    const f = await hand(page); await f.down(head); await f.to({ x: head.x, y: head.y + 40 }, 8); await f.up(700);
    assert.equal(await page.evaluate(s => document.querySelector(s).open, sheet), true, 'a short drag let go: the sheet springs home');
    assert.equal(await page.evaluate(s => Math.round(document.querySelector(s).getBoundingClientRect().bottom), sheet), await page.evaluate(() => innerHeight), 'whole, on the bottom edge');
    await tapNow(page, '#list-cancel-x');
  }, { wait: 800 });
  assert.deepEqual(notComposited.filter(name => /DIALOG/.test(name)), [], 'rising, springing home and leaving all run on the compositor');
  assert.equal(await page.evaluate(s => document.querySelector(s).open, sheet), false);
  assert.equal(await leftovers(page), 0, 'nothing is left behind');
  // the Rewards sheet too, whose path is filled while it rises
  await page.tap('#back'); await page.waitForTimeout(900);
  const rewards = await zTrace(page, () => tapNow(page, '#open-rewards'), { wait: 800 });
  assert.deepEqual(rewards.notComposited.filter(name => /DIALOG/.test(name)), [], 'Rewards rises on the compositor while its path is filled');
  assert.equal(await page.evaluate(() => Math.round(document.getElementById('rewards-dialog').getBoundingClientRect().bottom)), await page.evaluate(() => innerHeight));
};
// Back on a 300-task list, part-way down. Pressing it wakes the Lists screen and passes over the rows a screen or more
// away while the finger is still down (a press that comes to nothing lets it sleep again and draws them again), so the
// frame that answers the tap paints only the near rows; once the rows have faded they are set aside, so letting touches through
// restyles no row mid-fold, and the redraw of the screen left waits until the fold has landed. The place is kept.
const zBackLongList = async page => {
  await page.evaluate(() => { document.getElementById('scroller').scrollTop = 6000; }); await page.waitForTimeout(500);
  const scrolled = await page.evaluate(() => document.getElementById('scroller').scrollTop);
  const homeShown = () => page.evaluate(() => getComputedStyle(document.getElementById('home')).contentVisibility);
  assert.equal(await homeShown(), 'hidden', 'the Lists screen sleeps while the list is open');
  const back = await center(page, '#back');
  const farRows = () => page.evaluate(() => document.querySelectorAll('#open > .row.far, #done > .row.far').length);
  assert.equal(await farRows(), 0);
  const press = await hand(page); await press.down(back); await page.waitForTimeout(150);
  assert.equal(await homeShown(), 'visible', 'a finger on Back wakes the Lists screen before it lifts');
  const passedOver = await farRows();
  assert.ok(passedOver > 200, `and the rows a screen or more away are passed over before it lifts (${passedOver})`);
  assert.equal(await page.getAttribute('#app', 'data-view'), 'list', '(and nothing else happens yet)');
  await press.cancel(); await page.waitForTimeout(1400);
  assert.equal(await homeShown(), 'hidden', 'a press that comes to nothing lets it sleep again');
  assert.ok(await farRows() < passedOver, 'and starts drawing the rows again (a few at a time, while nothing else is going on)');
  assert.equal(await page.evaluate(() => document.getElementById('scroller').scrollTop), scrolled, 'where it was');
  await page.evaluate(() => {
    const pane = document.getElementById('list');
    window.__setAside = null;
    let folding = false;
    new MutationObserver(() => {
      if (pane.classList.contains('let-through') && window.__setAside === null) window.__setAside = getComputedStyle(document.getElementById('content')).contentVisibility;
      if (pane.classList.contains('morphing')) folding = true;
      else if (folding) { folding = false; performance.mark('z-landed'); }
    }).observe(pane, { attributes: true, attributeFilter: ['class'] });
  });
  const fold = await zTrace(page, () => tapNow(page, '#back'), { wait: 1000, until: 'z-landed' });
  assert.ok(fold.answered && fold.ended, 'the fold was traced from the tap to its landing');
  assert.equal(await page.evaluate(() => window.__setAside), 'hidden', 'once faded, the rows are set aside as touches go through');
  assert.ok(Math.max(0, ...fold.styled) < 300, `nothing mid-fold restyles the rows (most elements styled at once: ${Math.max(0, ...fold.styled)}; ${fold.styled.join(' ')})`);
  const redraws = fold.calls.filter(call => call.name === 'catchUp' && call.ms > 2).map(call => call.ms.toFixed(1));
  assert.deepEqual(redraws, [], 'the list left is not redrawn until the fold has landed (ms)');
  assert.equal(await page.getAttribute('#app', 'data-view'), 'home');
  await page.tap(`#lists .tile-row[data-id="${LONG_LIST}"] .tile-open`); await page.waitForTimeout(1200);
  assert.equal(await page.evaluate(() => document.getElementById('scroller').scrollTop), scrolled, 'opened again, it is at the same place');
};
// Rewards opened again, with the CPU four times slower: the path is the one already built (no rung, nor what one says,
// rebuilt), and as the sheet rises no rung in view is drawn blank: the path is drawn before it comes into view, and a
// rung skipped below the first screen is drawn before it is reached. Every reward stays in the accessibility tree,
// and the last one can be reached by focus.
const zRewardsKept = async page => {
  await page.tap('#back'); await page.waitForTimeout(900);
  await page.tap('#open-rewards'); await page.waitForTimeout(900);
  await page.tap('#rewards-dialog [data-close]'); await page.waitForTimeout(800);
  const count = await page.evaluate(() => { for (const li of document.querySelectorAll('#rw-path > li')) { li.zKept = true; li.querySelector('small').firstChild.zKept = true; } return document.querySelectorAll('#rw-path > li').length; });
  assert.ok(count > 10, `the path was built on the first open (${count} rungs)`);
  await page.evaluate(() => {
    const sheet = document.getElementById('rewards-dialog'), body = document.getElementById('rewards-body'), path = document.getElementById('rw-path'), t0 = performance.now();
    const skipped = new Map();
    document.addEventListener('contentvisibilityautostatechange', event => skipped.set(event.target, event.skipped), true);
    window.zBlank = []; window.zFrames = 0;
    const look = () => {
      if (sheet.open) {
        window.zFrames++;
        const view = body.getBoundingClientRect(), bottom = Math.min(view.bottom, innerHeight);
        if (path.classList.contains('unshown')) { if (path.getBoundingClientRect().top < bottom) window.zBlank.push('the path, not drawn yet, in view'); }
        else for (const li of path.children) {
          const box = li.getBoundingClientRect();
          const autoSkip = getComputedStyle(li).contentVisibility === 'auto' && skipped.get(li) !== false;
          if (autoSkip && box.bottom > view.top && box.top < bottom) window.zBlank.push(`${li.dataset.id} at ${Math.round(box.top)} (view ${Math.round(view.top)}-${Math.round(bottom)})`);
        }
      }
      if (performance.now() - t0 < 2500) requestAnimationFrame(look);
    };
    requestAnimationFrame(look);
  });
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  try { await tapNow(page, '#open-rewards'); await page.waitForTimeout(1600); }
  finally { await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 }); await cdp.detach(); }
  assert.ok(await page.evaluate(() => window.zFrames) > 5);
  assert.deepEqual(await page.evaluate(() => window.zBlank), [], 'nothing in view is drawn blank as the sheet rises');
  assert.deepEqual(await page.evaluate(() => [...document.querySelectorAll('#rw-path > li')].filter(li => !li.zKept || !li.querySelector('small').firstChild.zKept).map(li => li.dataset.id)), [],
    'opened again, no rung (nor what one says) is rebuilt');
  // the rungs below the first screen are still there for a screen reader, and focus reaches the last
  const cdpAx = await page.context().newCDPSession(page);
  const { nodes } = await cdpAx.send('Accessibility.getFullAXTree');
  await cdpAx.detach();
  const previews = nodes.filter(node => /^Preview /.test(node.name?.value ?? '') && !node.ignored).length;
  assert.equal(previews, count, 'every reward\'s Preview is in the accessibility tree');
  await page.focus('#rw-path > li:last-child .preview-btn'); await page.waitForTimeout(400);
  assert.equal(await page.evaluate(() => document.activeElement === document.querySelector('#rw-path > li:last-child .preview-btn')), true);
  const last = await page.evaluate(() => { const b = document.querySelector('#rw-path > li:last-child .rung-main b'), r = b.getBoundingClientRect(), v = document.getElementById('rewards-body').getBoundingClientRect(); return { drawn: b.checkVisibility({ contentVisibilityAuto: true }), inView: r.top >= v.top && r.bottom <= v.bottom, text: b.textContent }; });
  assert.ok(last.drawn && last.inView && last.text, `the last reward, focused, is drawn in view (${JSON.stringify(last)})`);
  await page.tap('#rewards-dialog [data-close]'); await page.waitForTimeout(700);
  assert.equal(await leftovers(page), 0);
};
// Settings, with the CPU four times slower: the groups below its first screen are not drawn in the frame that answers
// the tap, are never in view undrawn as the sheet rises, and are all drawn (and read out) once it is up.
const zSettingsLater = async page => {
  await page.tap('#back'); await page.waitForTimeout(900);
  await page.evaluate(() => {
    const sheet = document.getElementById('settings-dialog'), body = document.getElementById('settings-body'), t0 = performance.now();
    window.zSeen = { later: 0, undrawnInView: [] };
    document.getElementById('open-settings').addEventListener('click', () => queueMicrotask(() => { window.zSeen.atTap = body.classList.contains('later'); }), { once: true });
    const look = () => {
      if (sheet.open && body.classList.contains('later')) {
        window.zSeen.later++;
        const first = body.querySelector(':scope > section ~ section'), bottom = Math.min(body.getBoundingClientRect().bottom, innerHeight);
        if (first.getBoundingClientRect().top < bottom) window.zSeen.undrawnInView.push(Math.round(first.getBoundingClientRect().top));
      }
      if (performance.now() - t0 < 2500) requestAnimationFrame(look);
    };
    requestAnimationFrame(look);
  });
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  try { await tapNow(page, '#open-settings'); await page.waitForTimeout(1600); }
  finally { await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 }); await cdp.detach(); }
  const seen = await page.evaluate(() => window.zSeen);
  assert.equal(seen.atTap, true, 'the groups below the first screen wait out the frame that answers the tap');
  assert.deepEqual(seen.undrawnInView, [], 'and are never in view undrawn');
  assert.equal(await page.evaluate(() => [...document.querySelectorAll('#settings-body > section:not([hidden]) > h3')].every(h => h.checkVisibility({ contentVisibilityAuto: true }))
    && !document.getElementById('settings-body').classList.contains('later')), true, 'once the sheet is up, every group is drawn');
  const cdpAx = await page.context().newCDPSession(page);
  const { nodes } = await cdpAx.send('Accessibility.getFullAXTree');
  await cdpAx.detach();
  for (const name of ['Sound and feel', 'Lists', 'About']) assert.ok(nodes.some(node => node.name?.value === name && !node.ignored), `${name} is read out`);
  await page.tap('#settings-close-x'); await page.waitForTimeout(700);
  assert.equal(await leftovers(page), 0);
};

/* ---------- [bv] round 8 visual fixes ---------- */
// Lists of one warm, one cool and one pale colour, every theme earned, the first list with no icon.
const bvLooks = () => earned({ version: 2, lists: [
  { id: 'bv-warm', name: 'Groceries', color: 'butter', rev: 1, tasks: [{ id: 'bv-1', text: 'Pick up the parcel', done: false, rev: 1, due: { date: new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10) } }, { id: 'bv-6', text: 'Book the dentist', done: false, rev: 1 }, { id: 'bv-2', text: 'Water the ferns', done: true, rev: 1 }] },
  { id: 'bv-cool', name: 'Weekend', color: 'cobalt', icon: '🌿', rev: 1, tasks: [{ id: 'bv-3', text: 'Hike', done: false, rev: 1, due: { date: new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10) } }] },
  { id: 'bv-done', name: 'Errands', color: 'coral', rev: 1, tasks: [{ id: 'bv-4', text: 'Post the letter', done: true, rev: 1 }, { id: 'bv-5', text: 'Return the books', done: true, rev: 1 }] },
] });
const bvTheme = (page, theme) => { page.bvTheme = theme; return page.evaluate(theme => { localStorage.setItem('quiet-list-ui', JSON.stringify({ ...JSON.parse(localStorage.getItem('quiet-list-ui') || '{}'), theme })); }, theme); };
// A fresh boot on a screen, in the theme last asked for: a hash-only move keeps the old look, and opening a list saves
// the app's own preferences over the new theme, so the theme is written again just before the reload.
const bvGo = async (page, hash) => { await page.goto(base + '/' + hash); if (page.bvTheme) await bvTheme(page, page.bvTheme); await page.reload(); };
const bvHex = (page, value) => page.evaluate(value => {
  const probe = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
  probe.fillStyle = value; probe.fillRect(0, 0, 1, 1);
  return '#' + [...probe.getImageData(0, 0, 1, 1).data].slice(0, 3).map(v => v.toString(16).padStart(2, '0')).join('');
}, value);
const bvMeta = page => page.evaluate(() => document.querySelector('meta[name=theme-color]').content);
// The colour on screen at one point (a one-pixel shot: whatever its row filter, the bytes after it are the colour).
const bvPixel = async (page, x, y) => {
  const png = await page.screenshot({ clip: { x, y, width: 1, height: 1 }, scale: 'css' }), parts = [];
  for (let at = 8; at < png.length; at += 12 + png.readUInt32BE(at)) if (png.toString('ascii', at + 4, at + 8) === 'IDAT') parts.push(png.subarray(at + 8, at + 8 + png.readUInt32BE(at)));
  return '#' + [...require('node:zlib').inflateSync(Buffer.concat(parts)).subarray(1, 4)].map(v => v.toString(16).padStart(2, '0')).join('');
};
// Light or dark status-bar words, the way the App Store app's bridge picks them: whichever reads better on the colour.
const bvLum = hex => { const l = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255).map(v => v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4); return 0.2126 * l[0] + 0.7152 * l[1] + 0.0722 * l[2]; };
const bvWords = hex => 1.05 / (bvLum(hex) + 0.05) >= (bvLum(hex) + 0.05) / 0.05 ? 'light' : 'dark';
const bvOklch = text => { const m = /oklch\(([\d.]+)%? ([\d.]+) ([\d.]+)/.exec(text); return m ? { l: +m[1], c: +m[2], h: +m[3] } : null; };

// The status bar / toolbar colour is what is right under it: the room on the Lists screen, the header in a list.
const bvStatusBar = async page => {
  for (const theme of ['jewel', 'light', 'gilt', 'blossom']) {
    await bvTheme(page, theme);
    await bvGo(page, '#overview'); await page.waitForSelector('#lists .tile-row'); await page.waitForTimeout(500);
    const room = await bvHex(page, await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--bg').trim()));
    assert.equal(await bvMeta(page), room, `${theme}: on the Lists screen the toolbar is the room's ground`);
    for (const x of [4, 195]) {            // and the room's light comes in below it, so the two meet without a seam
      const seen = await bvPixel(page, x, 1);
      assert.ok([1, 3, 5].every(i => Math.abs(parseInt(seen.slice(i, i + 2), 16) - parseInt(room.slice(i, i + 2), 16)) < 20), `${theme}: the Lists screen's top edge at ${x} meets the toolbar (${seen} under ${room})`);
    }
    await page.tap('#lists .tile-row[data-id="bv-warm"] .tile-open'); await page.waitForTimeout(800);
    const header = await bvHex(page, await page.evaluate(() => getComputedStyle(document.getElementById('list')).getPropertyValue('--bar-top').trim()));
    assert.equal(await bvMeta(page), header, `${theme}: in a list the toolbar is the header's colour`);
    if (theme === 'gilt') assert.ok(parseInt(header.slice(1, 3), 16) < 60, 'Black Gold: its header is black lacquer, so is the toolbar');
    else assert.ok(parseInt(header.slice(1, 3), 16) > 200 && parseInt(header.slice(3, 5), 16) > 200, `${theme}: a butter header gives a butter toolbar (${header})`);
    await page.tap('#back'); await page.waitForTimeout(700);
    assert.equal(await bvMeta(page), room, `${theme}: and back on the Lists screen, the room again`);
  }
  // reopening on a list puts the header's colour on the status bar before the app has drawn
  await page.tap('#lists .tile-row[data-id="bv-warm"] .tile-open'); await page.waitForTimeout(800);
  const header = await bvMeta(page);
  await page.reload(); await page.waitForSelector('#open .row');
  assert.equal(await bvMeta(page), header);
  // whatever comes over the header takes the bar with it: a sheet's dimming, the Focus stage. The words stay readable.
  for (const [theme, list, task] of [['jewel', 'bv-warm', 'bv-1'], ['blossom', 'bv-cool', 'bv-3']]) {
    await bvTheme(page, theme);
    await bvGo(page, '#list-' + list); await page.waitForSelector('#open .row .due-chip'); await page.waitForTimeout(600);
    const under = async what => {
      const meta = await bvMeta(page), seen = await bvPixel(page, 195, 2);
      assert.equal(bvWords(meta), bvWords(seen), `${theme}, ${what}: the status bar's words suit what is under them (bar ${meta}, screen ${seen})`);
      assert.ok([1, 3, 5].every(i => Math.abs(parseInt(meta.slice(i, i + 2), 16) - parseInt(seen.slice(i, i + 2), 16)) < 48), `${theme}, ${what}: the toolbar is close to the screen under it (bar ${meta}, screen ${seen})`);
      return meta;
    };
    const bare = await under('an open list');
    await page.tap(`#open .row[data-id="${task}"] .due-chip`); await page.waitForTimeout(900);
    assert.notEqual(await under('the date sheet up'), bare, `${theme}: a sheet dims the bar along with the header`);
    await page.keyboard.press('Escape'); await page.waitForTimeout(900);
    assert.equal(await under('the sheet gone'), bare);
    await page.click('#focus-open'); await page.waitForTimeout(900);
    await under('the Focus picker up');
    await page.evaluate(() => { for (const more of document.querySelectorAll('#focus-pick-list details')) more.open = true; });
    for (let i = 0; i < 3; i++) { await page.locator('#focus-pick-list input[type=checkbox]:not(:checked):not(:disabled)').first().evaluate(box => box.click()); await page.waitForTimeout(120); }
    await page.click('#focus-start'); await page.waitForTimeout(1000);
    await under('the Focus stage up');
    await page.click('#focus-end'); await page.waitForTimeout(1000);
    assert.equal(await under('back from Focus'), bare);
  }
  // The iPhone home-screen app's words are always white: under a pale top they get a band of that hue, deep and clear.
  assert.ok(await page.evaluate(() => [...document.styleSheets].some(sheet => [...sheet.cssRules].some(rule => /data-pale-top/.test(rule.cssText) && /display-mode: standalone/.test(rule.cssText)))), 'the band is drawn in the home-screen app only');
  for (const [theme, hash, pale] of [['blossom', '#overview', true], ['light', '#overview', true], ['jewel', '#overview', false], ['jewel', '#list-bv-warm', true], ['blossom', '#list-bv-cool', false]]) {
    await bvTheme(page, theme);
    await bvGo(page, hash); await page.waitForSelector('#app[data-view]'); await page.waitForTimeout(700);
    const [marked, band] = await page.evaluate(() => [document.documentElement.hasAttribute('data-pale-top'), getComputedStyle(document.documentElement).getPropertyValue('--bar-band').trim()]);
    assert.equal(marked, pale, `${theme} ${hash}: a band only where white words would not read (${await bvMeta(page)})`);
    if (!pale) continue;
    const hex = await bvHex(page, band), white = 1.05 / (bvLum(hex) + 0.05), tone = bvOklch(band);
    assert.ok(white >= 4.5, `${theme} ${hash}: white words on the band read at ${white.toFixed(2)}:1 (${band})`);
    assert.ok(tone.c >= 0.07 && !(tone.h > 80 && tone.h < 130), `${theme} ${hash}: the band is a clear colour, not grey or olive (${band})`);
  }
};

// Washes of a warm list on the dark rooms are light, not pigment; a cool list keeps its colour; the pale rooms keep their own.
const bvWashes = async page => {
  const chip = id => page.evaluate(id => getComputedStyle(document.querySelector(`#open .row[data-id="${id}"] .due-chip`)).backgroundColor, id);
  for (const theme of ['jewel', 'noir', 'aurora']) {
    await bvTheme(page, theme);
    await bvGo(page, '#list-bv-warm'); await page.waitForSelector('#open .row .due-chip'); await page.waitForTimeout(400);
    const warm = bvOklch(await chip('bv-1'));
    assert.ok(warm && warm.c < 0.03 && warm.l > 0.8, `${theme}: a butter list's Today chip is a light wash, not khaki (${await chip('bv-1')})`);
    await bvGo(page, '#list-bv-cool'); await page.waitForSelector('#open .row .due-chip'); await page.waitForTimeout(400);
    const cool = bvOklch(await chip('bv-3'));
    if (theme === 'noir') assert.ok(cool && Math.abs(cool.h - warm.h) < 1 && cool.c < 0.03, `Noir's marks are its own gold whatever the list: a light champagne wash (${await chip('bv-3')})`);
    else assert.ok(cool && cool.c > 0.08, `${theme}: a sapphire list's Today chip keeps its colour (${await chip('bv-3')})`);
  }
  // Light and Sunset keep their own room and accent whatever the list; Blossom, Light and Sunset are three rooms
  const rooms = {};
  for (const theme of ['light', 'sunset', 'blossom']) {
    await bvTheme(page, theme);
    for (const list of ['bv-warm', 'bv-cool']) {
      await bvGo(page, '#list-' + list); await page.waitForSelector('#open .row'); await page.waitForTimeout(300);
      const look = await page.evaluate(() => { const c = getComputedStyle(document.documentElement); return { bg: c.getPropertyValue('--bg').trim(), accent: c.getPropertyValue('--accent').trim() }; });
      rooms[theme] ??= look;
      assert.deepEqual(look, rooms[theme], `${theme}: the room and accent are the same with a butter list and a sapphire one`);
    }
    const accent = bvOklch(rooms[theme].accent);
    assert.ok(!(accent.h > 60 && accent.h < 130), `${theme}: the accent is never olive or khaki (${rooms[theme].accent})`);
  }
  const hues = Object.values(rooms).map(r => bvOklch(r.accent).h);
  assert.equal(new Set(hues).size, 3, 'Light, Sunset and Blossom each have their own accent');
  // and on Light's Lists screen a butter list's light is white, not khaki, where it is seen: the corner it glows from
  await bvTheme(page, 'light');
  await bvGo(page, '#list-bv-warm'); await page.waitForSelector('#open .row'); await page.waitForTimeout(300);
  await bvGo(page, '#overview'); await page.waitForSelector('#lists .tile-row'); await page.waitForTimeout(800);
  for (const [x, y] of [[6, 6], [6, 120], [200, 4]]) {
    const seen = await bvPixel(page, x, y), [r, g, b] = [1, 3, 5].map(i => parseInt(seen.slice(i, i + 2), 16));
    assert.ok(b >= Math.min(r, g) - 10, `Light, a butter list current: the room at ${x},${y} has no khaki cast (${seen})`);
  }
};

// A theme change lands in one piece: no colour transition replays it, and the veil over it starts thin.
const bvThemeSwap = async page => {
  await bvGo(page, '#overview'); await page.waitForSelector('#lists .tile-row'); await page.waitForTimeout(400);
  await page.tap('#open-settings'); await page.waitForTimeout(700);
  await fineTune(page);                               // (the themes are one tap deeper, under Look)
  for (const to of ['light', 'gilt', 'jewel']) {
    const card = page.locator(`#theme-choice input[value="${to}"]`);
    await card.scrollIntoViewIfNeeded(); await page.waitForTimeout(250);
    await card.tap({ force: true });
    const after = await page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(() => done({
      colours: document.getAnimations().filter(a => a instanceof CSSTransition && !/transform|opacity/.test(a.transitionProperty) && !a.effect?.target?.closest?.('#look-choice')).map(a => a.transitionProperty),   // (the chosen look's ring moving between cards is its own cue)
      veil: document.querySelector('.look-veil')?.getAnimations()[0]?.effect.getKeyframes()[0].opacity,
      theme: document.documentElement.dataset.theme, relooking: document.documentElement.classList.contains('relooking'),
    })))));
    assert.deepEqual(after.colours, [], `to ${to}: no colour transitions replay the change under the veil`);
    assert.ok(after.veil != null && Number(after.veil) <= 0.6, `to ${to}: the veil starts thin enough to see the screen through (${after.veil})`);
    assert.equal(after.theme, to); assert.equal(after.relooking, false);
    await page.waitForTimeout(500);
    assert.equal(await page.locator('.look-veil').count(), 0, 'the veil is gone once it has faded');
  }
  // with Reduce Motion it is a clean cut: no veil, and Reduce Motion's short colour fades do not replay it either
  await page.emulateMedia({ reducedMotion: 'reduce' });
  for (const to of ['light', 'gilt', 'jewel']) {
    const card = page.locator(`#theme-choice input[value="${to}"]`);
    await card.scrollIntoViewIfNeeded(); await page.waitForTimeout(250);
    await card.tap({ force: true });
    const after = await page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(() => done({
      colours: document.getAnimations().filter(a => a instanceof CSSTransition && !/transform|opacity/.test(a.transitionProperty) && !a.effect?.target?.closest?.('#look-choice')).length,
      veils: document.querySelectorAll('.look-veil').length, theme: document.documentElement.dataset.theme,
    })))));
    assert.deepEqual(after, { colours: 0, veils: 0, theme: to }, `Reduce Motion, to ${to}: one clean cut`);
  }
  await page.emulateMedia({ reducedMotion: 'no-preference' });
};

// Small marks: no invisible title dot, a disclosure that looks like one, one flame colour, a mark that holds on pearl,
// and a clean sweep on Blossom and Sunset dimming to a clear evening colour.
const bvMarks = async page => {
  const title = () => page.evaluate(() => { const t = document.getElementById('title'); return { dot: getComputedStyle(t, '::before').content, pad: getComputedStyle(t).paddingLeft, count: getComputedStyle(document.getElementById('count')).paddingLeft }; });
  await bvGo(page, '#list-bv-warm'); await page.waitForSelector('#open .row'); await page.waitForTimeout(400);
  assert.deepEqual(await title(), { dot: 'none', pad: '0px', count: '0px' }, 'no icon: no dot in a header of the same colour, and nothing indented for it');
  await bvGo(page, '#list-bv-cool'); await page.waitForSelector('#open .row'); await page.waitForTimeout(400);
  assert.notEqual((await title()).dot, 'none', 'an icon still stands before its title');
  await bvTheme(page, 'gilt');
  await bvGo(page, '#list-bv-warm'); await page.waitForSelector('#open .row'); await page.waitForTimeout(400);
  assert.notEqual((await title()).dot, 'none', 'Black Gold keeps the dot: one of its three small lights');
  await bvTheme(page, 'jewel');
  // the disclosure in Settings has a chevron that turns as it opens (at the right, in line with Fine-tune's)
  await bvGo(page, '#overview'); await page.waitForSelector('#lists .tile-row'); await page.waitForTimeout(400);
  await page.tap('#open-settings'); await page.waitForTimeout(700);
  const summary = page.locator('#settings-dialog summary');
  await summary.scrollIntoViewIfNeeded();
  const chevron = () => page.evaluate(() => { const s = getComputedStyle(document.querySelector('#settings-dialog summary'), '::after'); return { shown: s.content !== 'none' && parseFloat(s.width) > 4, turn: s.transform }; });
  const closed = await chevron();
  await summary.tap(); await page.waitForTimeout(400);
  const open = await chevron();
  assert.ok(closed.shown && open.shown && closed.turn !== open.turn, 'Gestures and shortcuts has a chevron, and it turns as the section opens');
  assert.ok((await summary.boundingBox()).height >= 44);
  await page.keyboard.press('Escape'); await page.waitForTimeout(500);
  // the flame is the streak's colour in Rewards as on the Lists screen
  await page.tap('#open-rewards'); await page.waitForTimeout(700);
  const flame = await page.evaluate(() => [getComputedStyle(document.querySelector('.rw-stats svg:has(use[href="#i-flame"])')).color, getComputedStyle(document.documentElement).getPropertyValue('--flame').trim()]);
  assert.equal(flame[0], await page.evaluate(v => { const p = document.createElement('i'); p.style.color = v; document.body.append(p); const c = getComputedStyle(p).color; p.remove(); return c; }, flame[1]), 'the flame in Rewards is the streak chip\'s orange');
  await page.keyboard.press('Escape'); await page.waitForTimeout(500);
  // on the pale rooms the mark's metal starts deeper than cream
  for (const theme of ['light', 'blossom']) {
    await bvTheme(page, theme); await page.reload(); await page.waitForSelector('#lists .tile-row'); await page.waitForTimeout(300);
    const rgb = await page.evaluate(() => getComputedStyle(document.querySelector('#g-metal stop')).stopColor);
    assert.notEqual(rgb, 'rgb(255, 246, 224)', `${theme}: the mark's cream highlight is not used on a pale room`);
  }
  // a clean sweep on Blossom and Sunset dims to plum and dusk indigo, never mauve or rose
  for (const theme of ['blossom', 'sunset']) {
    await bvTheme(page, theme);
    await bvGo(page, '#list-bv-done'); await page.waitForSelector('#clear-done'); await page.waitForTimeout(400);
    await page.tap('#clear-done'); await page.waitForSelector('#moment .moment-scrim'); await page.waitForTimeout(500);
    for (const [x, y] of [[4, 520], [386, 420]]) {        // what is seen beside the card, through the drained room, not the scrim's own colour
      const seen = await bvPixel(page, x, y);
      const dim = bvOklch(await page.evaluate(hex => { const probe = document.createElement('i'); probe.style.color = `oklch(from ${hex} l c h)`; document.body.append(probe); const seen = getComputedStyle(probe).color; probe.remove(); return seen; }, seen));
      assert.ok(dim && dim.h > 270 && dim.h < 335 && dim.c >= 0.06, `${theme}: the room dims to a clear evening colour, seen at ${x},${y} (${seen}: ${JSON.stringify(dim)})`);
    }
    await page.keyboard.press('Control+z'); await page.waitForTimeout(600);
  }
};

(async () => {
  const { startServer } = await import('../server/node.js');
  ({ sample } = await import('../dist/model.js'));
  const pair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign']);
  const vapid = { publicKey: Buffer.from(await crypto.subtle.exportKey('raw', pair.publicKey)).toString('base64url'), privateKey: (await crypto.subtle.exportKey('jwk', pair.privateKey)).d, subject: 'https://lists.example' };
  const pushed = [];
  const running = await startServer({ port: 0, setupCode: SETUP, passwordIterations: 1000, vapid, remindEvery: 0,
    pushFetch: async (url, init) => { pushed.push({ url, headers: init.headers }); return new Response(null, { status: 201 }); } });
  e2e = { db: running.db, app: running.app, pushed };
  base = running.url.replace('127.0.0.1', 'localhost');     // localhost is a secure context, so the offline worker runs
  await new Promise(resolve => previewServer.listen(0, '127.0.0.1', resolve));
  previewBase = `http://127.0.0.1:${previewServer.address().port}/`;
  await run('iPhone 13 size, touch flows', devices['iPhone 13'], touchFlows);
  await run('Pixel 7 size, touch flows', devices['Pixel 7'], touchFlows);
  await run('Desktop, keyboard and mouse flows', { viewport: { width: 1280, height: 800 } }, keyboardFlows);
  await run('Reduced motion', { viewport: { width: 1280, height: 800 }, reducedMotion: 'reduce' }, reducedMotion);
  await run('Small phone (320px), dark', { ...devices['iPhone SE'], viewport: { width: 320, height: 568 } }, smallAndDark);
  await run('Phone, light theme contrast', { ...devices['Pixel 7'], theme: 'light' }, smallAndDark);
  await run('Paging between lists by swiping anywhere off a task', devices['iPhone 13'], pagingAndSound);
  await run('Gesture conflicts: tasks, edges, scrolling, pull-to-add, hold-to-drag', devices['iPhone 13'], gestureConflicts);
  await run('List swipes: left asks then deletes, right quick-adds', devices['Pixel 7'], listSwipes);
  await run('Only list cannot be deleted; keyboard equivalents', { viewport: { width: 1280, height: 800 } }, onlyListCannotGo);
  await run('Sound: silent until touched, switch off and on, persists', devices['iPhone 13'], soundRules);
  await run('Two-finger spread inserts a task; zoom, scroll and swipes unaffected', devices['iPhone 13'], spreadToInsertTask);
  await run('Lists screen: pull for top, tap empty space for end, spread for between', devices['Pixel 7'], listsScreenCreation);
  await run('Rising run and combo counter; finishing a list earns nothing, sweeping it does', devices['iPhone 13'], runsAndRewards);
  await run('Pick one, move, search and Recently deleted', devices['Pixel 7'], searchMovePickBin);
  await run('Safe areas: every sheet clears the island and home indicator', { ...devices['iPhone 13'], viewport: { width: 393, height: 852 } }, safeAreas);
  await run('Sheet dismissal: drag down, X, tap outside, keyboard open', { ...devices['iPhone 13'], viewport: { width: 393, height: 852 } }, sheetDismissal);
  await run('Colour preview is live and matches the saved card', devices['iPhone 13'], colourPreview);
  await run('Nothing waits on animation; card material; marker', devices['iPhone 13'], noWaiting);
  await run('Frame times while paging and completing, CPU slowed 4x', devices['Pixel 7'], frameTimes);
  await run('Ten themes keep contrast; text size; persistence', { ...devices['iPhone 13'], viewport: { width: 375, height: 667 }, fixture: earned(sample()) }, themesAndTextSize);
  await run('Sound packs: five voices, a phrase for each, kept across reloads', { ...devices['iPhone 13'], fixture: earned(sample()) }, soundPacks);
  await run('Settings sheet on iPhone SE (375x667)', { ...devices['iPhone 13'], viewport: { width: 375, height: 667 } }, settingsSheet(false));
  await run('Settings sheet on a very small phone (320x568)', { ...devices['iPhone 13'], viewport: { width: 320, height: 568 } }, settingsSheet(false));
  await run('Sheets with the keyboard open (390x360 visible)', devices['iPhone 13'], shrinkLikeKeyboard);
  await run('Single-file preview bundle', devices['iPhone 13'], previewBundle, '/preview');
  const desktop = { viewport: { width: 1280, height: 800 } }, calmDesktop = { ...desktop, reducedMotion: 'reduce' };
  await run('Steps: part-way left swipe opens them; full swipe still deletes (phone)', devices['iPhone 13'], stepsFlow);
  await run('Steps: keyboard and toolbar (desktop)', desktop, stepsKeyboard);
  await run('Smart paste: review, edit the split, add, undo (phone)', devices['Pixel 7'], smartPaste);
  await run('Smart paste (desktop)', desktop, smartPaste);
  await run('Focus session: choose three, full screen, its own celebration (phone)', devices['iPhone 13'], focusFlow());
  await run('Focus session (desktop)', desktop, focusFlow());
  await run('Focus session with Reduce Motion', { ...devices['Pixel 7'], reducedMotion: 'reduce' }, focusFlow(true));
  await run('Top-edge swipe: hint, release, cancel; scrolling and other gestures untouched', { ...devices['iPhone 13'], viewport: { width: 393, height: 852 }, fixture: existingData() }, topEdgeSwipe);
  await run('Top-edge swipe is absent on desktop', calmDesktop, topEdgeCalm);
  await run('While typing, the way back to all lists stays one tap away', devices['iPhone 13'], wayBackWhileTyping);
  await run('While typing, the way back (Reduce Motion)', { ...devices['Pixel 7'], reducedMotion: 'reduce' }, wayBackWhileTyping);
  await run('Surfaces: solid and frosted glass keep contrast at every level (phone)', { ...devices['iPhone 13'], fixture: earned(existingData()) }, surfaces);
  await run('Surfaces: solid and frosted glass keep contrast at every level (desktop)', { ...desktop, fixture: earned(existingData()) }, surfaces);
  await run('Home-screen shortcuts: add a task (Brain dump), open pinned list', devices['Pixel 7'], shortcuts);
  await run('Top bar: actions top right, nothing over the rows (phone)', devices['iPhone 13'], topBar);
  await run('Top bar (desktop)', desktop, topBar);
  await run('Task card styles: seven looks, every theme and surface keeps contrast', { ...devices['iPhone 13'], viewport: { width: 390, height: 700 }, fixture: earned(sample()) }, cardStyles);
  await run('Thirty colours, list icons, coloured tiles with progress rings', devices['Pixel 7'], coloursAndIcons);
  await run('Every list colour: thirty distinct solid tiles, readable in all ten themes', { ...devices['iPhone 13'], fixture: earned(existingData()) }, everyColour);
  await run('Typed dates, repeating tasks, stars, badge, Today tile, harmonise (phone)', devices['iPhone 13'], roundSix);
  await run('Typed dates, repeating tasks, stars, badge, Today tile, harmonise (desktop)', desktop, roundSix);
  await run('Rename by holding, tap below to add, sweep done tasks, finale previews (phone)', devices['iPhone 13'], roundSeven);
  await run('Due dates: quick picks, time, overdue, agenda, remove, done', devices['iPhone 13'], dueDates);
  await run('Due dates (desktop)', desktop, dueDates);
  await run('Streak: done today, streak chip, milestone banner, combo wave', devices['iPhone 13'], streakAndCombo);
  await run('Edge strips page lists over tasks; the middle keeps task swipes', devices['iPhone 13'], edgePaging);
  await run('Pull further to go back to all lists; back up to add', devices['iPhone 13'], pullHome);
  await run('Reminders: signed-out note, turn on, test, due reminder sent, sign-out forgets the device', devices['Pixel 7'], remindersFlow);
  await run('Account care: recovery code once, change password, sign out everywhere, recover, delete; lists stay on the device', { ...devices['iPhone 13'], viewport: { width: 390, height: 844 }, permissions: ['clipboard-read', 'clipboard-write'],
    expected: /Failed to load resource: the server responded with a status of 401/ }, storeAccount);        // wrong passwords, on purpose
  await run('Account safety nets: the code cannot be swiped away, a lost answer to a deletion, a device signed out from elsewhere', { ...devices['iPhone 13'], viewport: { width: 390, height: 844 },
    expected: /Failed to load resource: (the server responded with a status of (401|503)|net::ERR_CONNECTION_RESET|net::ERR_FAILED)/ }, storeSafety);      // dropped connections and a busy server, on purpose
  await run('Account pages: privacy, support and delete account at 390 and 320 px, back to the app, offline', { ...devices['iPhone 13'], viewport: { width: 390, height: 844 }, expected: /ERR_INTERNET_DISCONNECTED|ERR_FAILED/ }, storePages);
  await run('Existing data: 21 lists, 205 tasks, old shape (phone)', { ...devices['iPhone 13'], fixture: existingData() }, existingDataFlow);
  await run('Existing data: 21 lists, 205 tasks, old shape (desktop)', { ...desktop, fixture: existingData() }, existingDataFlow);
  await run('Paging: the incoming header is the real header, and the hand-over moves nothing', { ...devices['iPhone 13'], fixture: gestureData() }, pagingHeader);
  await run('Paging keeps up: flicks in a row all count; after a nudge the next touch is free', { ...devices['iPhone 13'], fixture: gestureData() }, pagingKeepsUp);
  await run('Pull up past the end of a list: sweep its done tasks (iPhone 13 size)', { ...devices['iPhone 13'], fixture: gestureData() }, pullUpSweep(false));
  await run('Pull up to sweep (Pixel 7 size)', { ...devices['Pixel 7'], fixture: gestureData() }, pullUpSweep(false));
  await run('Pull up to sweep with Reduce Motion', { ...devices['iPhone 13'], reducedMotion: 'reduce', fixture: gestureData() }, pullUpSweep(true));
  await run('Pull or scroll: flicks and fast scrolls past the end never sweep or arm; a pull that settles does', { ...devices['iPhone 13'], fixture: gestureData() }, pullOrScroll);
  await run('Pull or scroll (Pixel 7 size)', { ...devices['Pixel 7'], fixture: gestureData() }, pullOrScroll);
  await run('Sweep with Done open: rows leave in a wave, the list closes as one piece, pill then toast', { ...devices['iPhone 13'], fixture: gestureData() }, sweepLeaves);
  await run('Paging, while a list is arriving: taps go through, task swipes and nudges turn no page, unsent words travel', { ...devices['iPhone 13'], fixture: gestureData() }, pagingSettle);
  await run('List swipe stops: sweep, then delete; add to the right', { ...devices['Pixel 7'], fixture: gestureData() }, listSwipeStops);
  await run('Sweep surfaces keep contrast: pill, button and swipe stops, six themes, solid and glass', { ...devices['iPhone 13'], fixture: gestureData() }, sweepContrast);
  await run('Lists screen keys: S sweeps, and typing a name is only typing (desktop)', { ...desktop, fixture: gestureData() }, listKeys);
  // rewards
  const today = new Date(), dayKey = back => { const d = new Date(today.getFullYear(), today.getMonth(), today.getDate() - back); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
  const atWork = { cleared: 0, swept: 137, sweeps: 12, days: { [dayKey(2)]: 2, [dayKey(1)]: 4, [dayKey(0)]: 1 } };      // 137 cleared, 12 clean sweeps, a three-day streak
  await run('Rewards: a sweep with tasks left open counts up in a pill above the toast; no finale; Undo', { ...devices['iPhone 13'], fixture: rewardData({ stats: { swept: 130 } }) }, partialSweep);
  await run('Rewards: a clean sweep. The card, the finale, both counts; then All quiet; Undo puts it all back', { ...devices['iPhone 13'], fixture: rewardData({ open: 1, done: 5, stats: { swept: 131, sweeps: 11 } }) }, cleanSweep);
  await run('Rewards: reaching a reward. The unlock card, Use it now, Later, and Undo taking it back', { ...devices['iPhone 13'], fixture: rewardData({ open: 1, done: 5, stats: { swept: 226, sweeps: 3 } }) }, unlockOne);
  await run('Rewards: a first big sweep unlocks several at once, on one card', { ...devices['Pixel 7'], fixture: rewardData({ open: 2, done: 36 }) }, unlockMany);
  await run('Rewards: swept from the Lists screen, the same count-up and clean-sweep card', { ...devices['Pixel 7'], fixture: rewardData({ stats: { swept: 130 } }) }, listsScreenSweep);
  await run('Rewards sheet: the total, what is next, the path and its states; no trophies (phone)', { ...devices['iPhone 13'], fixture: rewardData({ stats: atWork }) }, rewardsSheet);
  await run('Rewards sheet (desktop)', { ...desktop, fixture: rewardData({ stats: atWork }) }, rewardsSheet);
  await run('Reward previews: nothing chosen or earned, a theme goes back by itself, and the sheet never moves (phone)', { ...devices['Pixel 7'], fixture: rewardData({ stats: atWork }) }, rewardPreviews());
  await run('Reward previews with Reduce Motion (desktop)', { ...calmDesktop, fixture: rewardData({ stats: atWork }) }, rewardPreviews(true));
  await run('Rewards: locked themes and sound packs in Settings say what unlocks them', { ...devices['iPhone 13'], fixture: rewardData({ stats: atWork }) }, lockedPickers);
  await run('Rewards: choices made before rewards had totals are kept on this device', { ...devices['iPhone 13'], fixture: rewardData({ stats: { cleared: 50 } }) }, grandfathered);
  await run('Rewards: past the last rung, a gold star for every further 500', { ...devices['iPhone 13'], fixture: rewardData({ open: 2, done: 6, stats: { swept: 1996 } }) }, starHorizon);
  await run('Rewards with Reduce Motion: a still pill and still cards, numbers in place, no finale drawn', { ...devices['iPhone 13'], reducedMotion: 'reduce', fixture: rewardData({ stats: { swept: 130 } }) }, rewardsCalm);
  await run('Reward surfaces keep contrast: pill, cards, Rewards sheet and locks; ten themes, solid and glass, a warm list', { ...devices['iPhone 13'], reducedMotion: 'reduce', fixture: rewardData({ stats: { swept: 226, sweeps: 3 } }) }, rewardContrast);
  await run('A list at rest keeps contrast: all done and all quiet; ten themes, solid and glass', { ...devices['iPhone 13'], reducedMotion: 'reduce', fixture: rewardData({ open: 1, done: 3, stats: { swept: 20 } }) }, restingContrast);
  await run('Rewards: sweeps in a row from the Lists screen; a reward reached by the first still gets its card, once', { ...devices['iPhone 13'], fixture: rewardData({ open: 1, done: 5, stats: { swept: 226 } }) }, sweepsInARow);
  await run('Rewards: a card holds the room; Tab stays on it, Back closes it, focus comes back (phone)', { ...devices['iPhone 13'], fixture: rewardData({ open: 1, done: 5, stats: { swept: 226, sweeps: 3 } }) }, cardHoldsTheRoom);
  await run('Rewards on a 320px phone at the largest text size: pill, cards, rings, path, note and locks fit', { ...devices['iPhone SE'], viewport: { width: 320, height: 568 }, fixture: rewardData({ open: 2, done: 36 }) }, smallLargeText);
  await run('Rewards: a sweep that comes to less elsewhere takes back what was put to use from it', { ...devices['iPhone 13'], fixture: rewardData({ open: 1, done: 5, stats: { swept: 226, sweeps: 3 } }) }, countedForLess);
  await run('Rewards: a card holds the room (desktop)', { ...desktop, fixture: rewardData({ open: 1, done: 5, stats: { swept: 226, sweeps: 3 } }) }, cardHoldsTheRoom);
  // [f2] a forgiving streak
  await run('[f2] Streak: a quiet day keeps it; the week in Rewards, opened from the streak chip; today fills its dot', { ...devices['iPhone 13'], fixture: rewardData({ stats: { swept: 137, sweeps: 12, days: f2Days([1, 2, 4, 5, 6, 7, 8, 9, 10, 11, 12]) } }) }, f2QuietDay);
  await run('[f2] Streak after a real break: the best kept from the record, on a 320px phone; words and dots in contrast; the best and the quiet line together; no quiet day without a streak', { ...devices['iPhone SE'], viewport: { width: 320, height: 568 },
    fixture: (() => { const days = f2Days([0, 1, ...Array.from({ length: 23 }, (_, i) => 30 + i)]), keys = Object.keys(days).sort(); return { ...rewardData({ stats: { swept: 137, sweeps: 12, days: Object.fromEntries(keys.slice(-21).map(k => [k, 1])) } }), streak: { days } }; })() }, f2AfterBreak);
  await run('[f2] Streak with Reduce Motion: the week drawn still; the streak chip answers a hover (desktop)', { ...calmDesktop, fixture: rewardData({ stats: { swept: 137, sweeps: 12, days: f2Days([0, 1, 2]) } }) }, f2Calm);
  // round 8: motion and sound
  await run('Motion: sheets settle once, turn round either way, one cue each', devices['iPhone 13'], motionSheets);
  await run('Motion: tile into header and back, nothing clipped, nothing left, tiles never blink', devices['iPhone 13'], motionNavigation);
  await run('Motion: rows kept across redraws, Done rides with its section, toast replaced in place, presses', devices['iPhone 13'], motionTasks);
  await run('Motion: launch in the saved look, on the saved screen', devices['iPhone 13'], motionLaunch);
  await run('Motion: one cue for each moment', devices['iPhone 13'], motionCues);
  await run('Motion: Back turned round by a tap on either tile; focus kept on the tile', devices['iPhone 13'], motionTurnRound);
  await run('Motion: a short task swipe glides home (phone)', devices['iPhone 13'], motionSwipeHome);
  await run('Motion: a task card follows the mouse 1:1 (desktop)', desktop, motionMouseSwipe);
  await run('Motion: the segmented thumb sits on the chosen option, 320 wide, every text size', { ...devices['iPhone 13'], viewport: { width: 320, height: 568 } }, motionSegmentThumb);
  await run('Motion: a tap ticks the task the finger came down on, while the rows close up', devices['iPhone 13'], motionTickTarget);
  await run('Motion: a touch that came down on a box ticks it when the box slides away before the lift', devices['iPhone 13'], motionTickSlidAway);
  await run('Frame times per everyday move, CPU slowed 4x (Motion)', devices['Pixel 7'], motionFrameBudget);
  await run('Motion: a sheet that changes height moves by transform and clip, its buttons held still (phone)', devices['Pixel 7'], motionSheetGrows);
  await run('Motion: a card opening for editing has a whole lower edge on every frame', devices['iPhone 13'], motionEditEdge);
  await run('Motion: Match phone opens in the phone\'s look before the stylesheet arrives', { ...devices['iPhone 13'], colorScheme: 'dark', theme: 'auto' }, motionAutoBoot);
  // [f34] haptics (one module, named knocks, a switch of their own) and the clean-sweep share card
  const f34Felt = () => { window.__buzz = []; navigator.vibrate = pattern => { window.__buzz.push(pattern); return true; }; };
  const f34Buzz = page => page.evaluate(() => window.__buzz.splice(0));
  const f34Drawn = () => { window.__drawn = []; const fill = CanvasRenderingContext2D.prototype.fillText; CanvasRenderingContext2D.prototype.fillText = function (text, ...rest) { window.__drawn.push(String(text)); return fill.call(this, text, ...rest); }; };
  const f34Sweep = async page => {      // the open list's last task done, then a clean sweep, up to its card having landed
    await page.tap('#open .row:not(.done) .check'); await page.waitForTimeout(900);
    await page.tap('#clear-done');
    await page.waitForSelector('#sweep-card.landed', { timeout: 4000 });
  };
  const f34Words = page => page.evaluate(() => ['All quiet.', '5', 'tasks cleared', new Date().toLocaleDateString(undefined, { weekday: 'long' }), 'Quiet List']);
  await run('[f34] Haptics: a knock for each gesture, none for taps; the switch beside Quiet mode, kept, and not Quiet mode', devices['Pixel 7'], async page => {
    await page.addInitScript(f34Felt); await page.reload(); await page.waitForSelector('#open .row'); await page.waitForTimeout(450);
    await page.tap('#open .row:nth-child(1) .check'); await page.waitForTimeout(500);
    assert.deepEqual(await f34Buzz(page), [12], 'a task done: success');
    // a swipe to the left: the delete arms with the firmer knock, and letting go deletes without another
    const t = await center(page, '#open .row:nth-child(2) .text');
    const f = await hand(page);
    await f.down(t); await f.to({ x: t.x - 260, y: t.y }, 14); await page.waitForTimeout(200);
    const armed = await f34Buzz(page);
    assert.equal(armed.at(-1), 10, `the delete tier arms: ${JSON.stringify(armed)}`);
    assert.ok(armed.every(p => p === 6 || p === 10), 'only stops on the way');
    await f.up();
    assert.deepEqual(await f34Buzz(page), [], 'the deletion was felt as it armed');
    // a tap on a button is answered by the screen, not the phone
    await page.tap('#toast-undo'); await page.waitForTimeout(400);
    assert.deepEqual(await f34Buzz(page), [], 'Undo: no knock');
    await page.tap('#back'); await page.waitForTimeout(600);
    await page.tap('#open-settings'); await page.waitForTimeout(600);
    assert.equal(await page.isVisible('#haptics-row'), true, 'a phone that can vibrate is offered the switch');
    const rows = await page.$$eval('#settings-body .setting', nodes => nodes.map(n => n.id || n.querySelector('[role="switch"]')?.id || ''));
    assert.equal(rows.indexOf('haptics-row'), rows.indexOf('sound-toggle') + 1, 'right after Quiet mode');
    assert.equal(await page.getAttribute('#haptics-toggle', 'aria-checked'), 'true', 'on to begin with');
    // each switch is named by its name alone, and its line underneath is its description
    const said = await page.locator('#settings-body').ariaSnapshot();
    assert.ok(said.includes('switch "Quiet mode"') && said.includes('switch "Haptics" [checked]'), said);
    assert.deepEqual(await page.$$eval('#sound-toggle, #haptics-toggle', nodes => nodes.map(n => document.getElementById(n.getAttribute('aria-describedby')).textContent)),
      ['Turns off sound effects.', 'A light tap of the phone as a swipe, a sweep or a task lands. Quiet mode leaves it on.']);
    await page.tap('#haptics-toggle'); await page.waitForTimeout(300);
    assert.deepEqual([await page.getAttribute('#haptics-toggle', 'aria-checked'), await f34Buzz(page)], ['false', []]);
    assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('quiet-list-ui')).haptics), false, 'kept on this device');
    await page.tap('#sound-toggle'); await page.waitForTimeout(300);
    assert.deepEqual(await f34Buzz(page), [], 'Quiet mode is a plain switch: no knock');
    await page.tap('#settings-close-x'); await page.waitForTimeout(500);
    await page.tap('#lists .tile-row:nth-child(1) .tile-open'); await page.waitForTimeout(700);
    await page.tap('#open .row:nth-child(1) .check'); await page.waitForTimeout(500);
    assert.deepEqual(await f34Buzz(page), [], 'switched off: nothing');
    await page.reload(); await page.waitForSelector('#app[data-view]'); await page.waitForTimeout(450);
    if (await page.isVisible('#back')) { await page.tap('#back'); await page.waitForTimeout(600); }
    await page.tap('#open-settings'); await page.waitForTimeout(600);
    assert.deepEqual([await page.getAttribute('#haptics-toggle', 'aria-checked'), await page.getAttribute('#sound-toggle', 'aria-checked')], ['false', 'true'], 'both kept across a reload');
    await page.tap('#haptics-toggle'); await page.waitForTimeout(300);
    assert.deepEqual(await f34Buzz(page), [12], 'switched on: a taste of it, in Quiet mode too');
    await page.tap('#settings-close-x'); await page.waitForTimeout(500);
    await page.tap('#lists .tile-row:nth-child(1) .tile-open'); await page.waitForTimeout(700);
    await page.tap('#open .row:nth-child(1) .check'); await page.waitForTimeout(500);
    assert.deepEqual(await f34Buzz(page), [12], 'Quiet mode silences sound, not touch');
  });
  await run('[f34] Haptics: no switch on a desktop; inside the iPhone shell it is offered, and the shell is asked by name', desktop, async page => {
    await page.click('#open-settings'); await page.waitForTimeout(500);
    assert.equal(await page.isVisible('#haptics-row'), false, 'nothing to shake: no switch');
    await page.addInitScript(() => { window.__native = []; window.QuietNative = { platform: 'ios', haptic: name => window.__native.push(name) }; });
    await page.addInitScript(f34Felt); await page.reload(); await page.waitForSelector('#open .row'); await page.waitForTimeout(450);
    await page.click('#open-settings'); await page.waitForTimeout(500);
    assert.equal(await page.isVisible('#haptics-row'), true, 'the shell can give them');
    await page.click('#settings-close-x'); await page.waitForTimeout(400);
    await page.click('#open .row:nth-child(1) .check'); await page.waitForTimeout(500);
    assert.deepEqual([await page.evaluate(() => window.__native), await f34Buzz(page)], [['success'], []], 'by name, and the browser is not asked as well');
  });
  await run('[f34] Share card: a corner button on the clean-sweep card saves a 1080 x 1350 picture with no task or list words', { ...devices['iPhone 13'], fixture: rewardData({ open: 1, done: 4 }) }, async page => {
    await page.addInitScript(f34Drawn); await page.reload(); await page.waitForSelector('#app[data-view]'); await page.waitForTimeout(450);
    await f34Sweep(page);
    await page.waitForTimeout(500);
    const button = await boxOf(page, '#sweep-share'), card = await boxOf(page, '#sweep-card');
    assert.ok(button.width >= 44 && button.height >= 44, 'a full-size target');
    assert.ok(button.top >= card.top && button.right <= card.right && button.top < card.top + 70 && card.right - button.right < 30, 'in the card\'s top corner');
    assert.equal(await page.getAttribute('#sweep-share', 'aria-label'), 'Save a picture of this clean sweep', 'where files cannot be shared, it saves');
    assert.deepEqual(await page.evaluate(() => window.__drawn), [], 'nothing is drawn until it is asked for');
    const download = page.waitForEvent('download');
    await page.tap('#sweep-share');
    const file = await download;
    assert.equal(file.suggestedFilename(), 'all-quiet.png');
    const png = fs.readFileSync(await file.path());
    assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [1080, 1350], '1080 x 1350');
    const drawn = await page.evaluate(() => window.__drawn);
    assert.deepEqual(drawn, await f34Words(page), 'only these words: the count, the day and the name');
    assert.ok(!drawn.some(text => /Sample/.test(text)), 'no task text and no list name');
    await page.waitForTimeout(600);
    assert.deepEqual([await page.isVisible('#sweep-card'), await page.isVisible('#unlock-card')], [false, true], 'saved: the card moves on, here to the reward these first five reached');
  });
  await run('[f34] Share card: where files can be shared, the sheet gets the picture and the card waits for it (Reduce Motion)', { ...devices['iPhone 13'], reducedMotion: 'reduce', fixture: rewardData({ open: 1, done: 4, stats: { swept: 131, sweeps: 11 } }) }, async page => {
    await page.addInitScript(() => {
      window.__shared = [];
      navigator.canShare = data => !!data?.files?.length;
      navigator.share = data => new Promise(resolve => { window.__shared.push(data.files.map(f => [f.name, f.type, f.size > 20000])); window.__done = resolve; });
    });
    await page.reload(); await page.waitForSelector('#app[data-view]'); await page.waitForTimeout(450);
    await f34Sweep(page);
    assert.equal(await page.getAttribute('#sweep-share', 'aria-label'), 'Share a picture of this clean sweep');
    assert.equal(await page.getAttribute('#sweep-share use', 'href'), '#i-share');
    await page.waitForTimeout(500);
    await page.tap('#sweep-share');
    await page.waitForFunction(() => window.__shared.length === 1);
    assert.deepEqual(await page.evaluate(() => window.__shared), [[['all-quiet.png', 'image/png', true]]]);
    await page.waitForTimeout(5600);
    assert.equal(await page.isVisible('#sweep-card'), true, 'while the share sheet is open the card stays, past its usual time');
    await page.evaluate(() => window.__done());
    await page.waitForTimeout(600);
    assert.equal(await page.evaluate(() => document.getElementById('moment').hidden), true, 'shared: the card goes');
    // the next clean sweep offers it again, once, on its own card
    await page.tap('#fab'); await page.keyboard.type('Sample again'); await page.keyboard.press('Enter'); await page.waitForTimeout(400);
    await page.locator('#title').tap(); await page.waitForTimeout(300);
    await f34Sweep(page);
    assert.equal(await page.isVisible('#sweep-share'), true);
    await page.waitForTimeout(500);
    await page.tap('#sweep-card .moment-title'); await page.waitForTimeout(500);
    assert.equal(await page.evaluate(() => window.__shared.length), 1, 'a touch elsewhere on the card only sends it away');
  });
  await run('[f34] Share card in all ten themes, with the palest and deepest colours: words readable, the drawing drawn', devices['iPhone 13'], async page => {
    const report = await page.evaluate(async () => {
      const card = await import('./share-card.js');
      const lum = c => c.map(v => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }).reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i], 0);
      const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
      const low = { ink: 99, muted: 99, pill: 99 }, blank = [];
      const probe = document.createElement('i'); probe.className = 'hue'; probe.hidden = true; document.body.append(probe);
      for (const theme of ['jewel', 'noir', 'neon', 'aurora', 'deepsea', 'blossom', 'moonstone', 'gilt', 'sunset', 'light']) {
        document.documentElement.dataset.theme = theme;
        for (const [l, c, h, h2] of [[0.42, 0.15, 15, 29], [0.95, 0.08, 100, 86], [0.9, 0.18, 102, 88], [0.52, 0.218, 350, 364], [0.84, 0.01, 265, 265], [0.38, 0.012, 265, 265], [0.9, 0.09, 170, 184], [0.5, 0.19, 262, 276]]) {
          Object.entries({ '--cl': l, '--cc': c, '--h': h, '--h2': h2 }).forEach(([k, v]) => probe.style.setProperty(k, v));
          const k = card.cardColours(probe, theme);
          low.ink = Math.min(low.ink, ratio(k.ink, k.bg)); low.muted = Math.min(low.muted, ratio(k.muted, k.bg));
          low.pill = Math.min(low.pill, ratio(k.onTile, k.tile), ratio(k.onTile, k.tile2));
        }
        const k = card.cardColours(probe, theme), canvas = document.createElement('canvas');
        canvas.width = card.CARD_SIZE.width; canvas.height = card.CARD_SIZE.height;
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        card.drawCard(ctx, card.cardWords(12, new Date(2026, 0, 5)), k);
        const at = (x, y) => [...ctx.getImageData(x, y, 1, 1).data].slice(0, 3).join();
        if (at(540, 588) === at(540, 660) || at(5, 5) === '0,0,0' && theme !== 'gilt') blank.push(theme);         // the still line, against the room under it
      }
      probe.remove();
      return { low: Object.fromEntries(Object.entries(low).map(([k, v]) => [k, Math.round(v * 100) / 100])), blank };
    });
    assert.deepEqual(report.blank, [], 'every theme draws its room and its still line');
    assert.ok(report.low.ink >= 7, `the title (${report.low.ink}:1)`);
    assert.ok(report.low.muted >= 4.5, `the day and the name (${report.low.muted}:1)`);
    assert.ok(report.low.pill >= 4.5, `the number on its pill (${report.low.pill}:1)`);
  });
  await run('[f34] Haptics: a pager dot or a key changes list without a knock; a swipe that lands on a list is felt', { ...devices['Pixel 7'], fixture: rewardData({ open: 3, done: 1 }) }, async page => {
    await page.addInitScript(f34Felt); await page.reload(); await page.waitForSelector('#open .row'); await page.waitForTimeout(450);
    const first = await page.textContent('#title');
    await page.tap('#pager button:nth-child(2)'); await page.waitForTimeout(800);
    assert.notEqual(await page.textContent('#title'), first, 'the dot changed the list');
    assert.deepEqual(await f34Buzz(page), [], 'a dot is a tap: no knock');
    const row = await center(page, '#open .row:nth-child(1) .text');
    await finger(page, [{ x: 40, y: row.y }, { x: page.viewportSize().width - 60, y: row.y + 6 }]);
    assert.equal(await page.textContent('#title'), first, 'swiped back');
    assert.deepEqual(await f34Buzz(page), [6], 'a swipe that lands: one tick');
  });
  await run('[f34] Share card: focus on its button holds the card until focus leaves; a picture that cannot be made says so on the card', { ...desktop, fixture: rewardData({ open: 1, done: 4, stats: { swept: 131, sweeps: 11 } }) }, async page => {
    const sweepByKeys = async () => {
      await page.focus('#open .row:not(.done) .check'); await page.keyboard.press('Space'); await page.waitForTimeout(900);
      await page.focus('#clear-done'); await page.keyboard.press('Enter');
      await page.waitForSelector('#sweep-card.landed', { timeout: 4000 }); await page.waitForTimeout(700);
    };
    const up = () => page.evaluate(() => !document.getElementById('moment').hidden);
    await sweepByKeys();
    await page.keyboard.press('Tab');
    assert.equal(await page.evaluate(() => document.activeElement.id), 'sweep-share', 'Tab reaches it');
    await page.waitForTimeout(5200);
    assert.equal(await up(), true, 'it stays while it has focus, past its usual time');
    await page.keyboard.press('Tab');
    assert.notEqual(await page.evaluate(() => document.activeElement.id), 'sweep-share');
    await page.waitForTimeout(2000);
    assert.equal(await up(), true, 'focus gone: it takes its whole stay again');
    await page.waitForTimeout(3000);
    assert.equal(await up(), false, 'and then goes');
    // a picture that cannot be made: said on the card, where it is seen, and the card goes on its way
    await page.focus('#thought'); await page.keyboard.type('Sample again'); await page.keyboard.press('Enter'); await page.waitForTimeout(500);
    await sweepByKeys();
    await page.evaluate(() => { HTMLCanvasElement.prototype.toBlob = done => done(null); });
    await page.click('#sweep-share'); await page.waitForTimeout(1500);
    assert.deepEqual([await page.textContent('#sweep-count'), await page.isVisible('#sweep-count'), await page.textContent('#live')], ['The picture could not be made.', true, 'The picture could not be made.']);
    await page.waitForTimeout(4400);
    assert.equal(await up(), false, 'it still leaves by itself');
  });
  // ---- [f5] Bring your lists: other apps' lists read on the device, looked over, brought in with one Undo ----
  const bringStored = page => page.evaluate(() => JSON.parse(localStorage.getItem('quiet-list-v1')));
  const bringOpen = async (page, tap) => {
    await goHome(page);
    await tap('#open-settings'); await page.waitForTimeout(450);
    await page.$eval('#bring-open', n => n.scrollIntoView({ block: 'center' }));
    await tap('#bring-open'); await page.waitForTimeout(500);
    assert.equal(await isOpen(page, 'bring-dialog'), true);
  };
  const bringPaste = async page => {
    const tap = sel => page.tap(sel);
    await bringOpen(page, tap);
    assert.equal(await isOpen(page, 'settings-dialog'), true, 'Settings waits underneath');
    assert.equal(await page.isDisabled('#bring-go'), true, 'nothing to look at yet');
    const before = await bringStored(page);
    const weekend = before.lists.find(l => l.name === 'Weekend');
    await page.fill('#bring-text', 'weekend:\n- [ ] Clean the bike chain\n- [x] Book the campsite\n\nPacking\n☐ Head torch\n  ☐ Spare batteries\n☑ Tent pegs\n✓ Rain jacket');
    await tap('#bring-go'); await page.waitForTimeout(40);
    const moves = await page.$eval('#bring-preview', n => n.getAnimations().map(a => JSON.stringify(a.effect.getKeyframes())).join());
    assert.match(moves, /translateX/, 'the preview comes in from the side it lies on');
    await page.waitForTimeout(400);
    assert.equal(await page.isVisible('#bring-preview'), true);
    assert.equal(await page.isVisible('#bring-source'), false);
    assert.equal(await page.textContent('#bring-count'), '2 lists, 5 tasks');
    assert.match(await page.textContent('#bring-kind'), /Read as text/);
    assert.deepEqual(await page.$$eval('.bring-meta', n => n.map(m => m.textContent)), ['2 tasks · 1 done', '3 tasks · 2 done · 1 with steps']);
    assert.equal(await page.isVisible('#bring-merge-row'), true, 'a list of that name exists');
    assert.equal(await page.getAttribute('#bring-merge', 'aria-checked'), 'false', 'merging is the person’s choice');
    assert.equal(await page.textContent('#bring-go'), 'Bring in 2 lists');
    await tap('#bring-merge'); await page.waitForTimeout(150);
    assert.equal((await page.$$eval('.bring-meta', n => n.map(m => m.textContent)))[0], 'Adds 2 tasks to your “Weekend”');
    assert.equal(await page.textContent('#bring-go'), 'Bring in 1 list');
    // a name can be changed; Enter keeps the name and brings nothing in by surprise
    await page.fill('.bring-card:nth-child(2) .bring-name', 'Camping kit');
    await page.press('.bring-card:nth-child(2) .bring-name', 'Enter');
    assert.equal(await isOpen(page, 'bring-dialog'), true);
    const overflow = await page.evaluate(() => document.getElementById('bring-body').scrollWidth - document.getElementById('bring-body').clientWidth);
    assert.ok(overflow <= 0, 'nothing runs off the side of the sheet');
    // Back keeps what was pasted
    await tap('#bring-back'); await page.waitForTimeout(350);
    assert.match(await page.inputValue('#bring-text'), /Clean the bike chain/);
    await tap('#bring-go'); await page.waitForTimeout(400);
    await tap('#bring-merge'); await page.fill('.bring-card:nth-child(2) .bring-name', 'Camping kit');
    await page.evaluate(() => document.activeElement.blur());
    await tap('#bring-go'); await page.waitForTimeout(800);
    assert.equal(await isOpen(page, 'bring-dialog'), false);
    assert.equal(await isOpen(page, 'settings-dialog'), false, 'Settings steps aside so the lists are seen arriving');
    assert.equal(await page.getAttribute('#app', 'data-view'), 'home');
    assert.match(await page.textContent('#toast-text'), /^Brought in 5 tasks$/);
    const after = await bringStored(page);
    const merged = after.lists.find(l => l.id === weekend.id), kit = after.lists.find(l => l.name === 'Camping kit');
    assert.deepEqual(merged.tasks.slice(0, weekend.tasks.length).map(t => t.id), weekend.tasks.map(t => t.id), 'added after the tasks already there');
    assert.deepEqual(merged.tasks.slice(weekend.tasks.length).map(t => [t.text, t.done]), [['Clean the bike chain', false], ['Book the campsite', true]]);
    assert.deepEqual(kit.tasks.map(t => [t.text, t.done, t.steps?.map(x => x.text) ?? []]), [['Head torch', false, ['Spare batteries']], ['Tent pegs', true, []], ['Rain jacket', true, []]]);
    assert.ok(kit.tasks.filter(t => t.done).every(t => t.swept === true), 'done tasks arrive done and are never counted as cleared');
    assert.deepEqual(after.tally ?? null, before.tally ?? null, 'nothing earned by bringing lists in');
    assert.equal(await page.locator(`#lists .tile-row[data-id="${kit.id}"]`).count(), 1);
    await tap('#toast-undo'); await page.waitForTimeout(500);
    assert.deepEqual((await bringStored(page)).lists, before.lists, 'one Undo takes the whole import back');
  };
  const bringFiles = async page => {
    const tap = sel => page.click(sel);
    await bringOpen(page, tap);
    const csv = ['TYPE,CONTENT,DESCRIPTION,PRIORITY,INDENT,AUTHOR,RESPONSIBLE,DATE,DATE_LANG,TIMEZONE',
      'section,Kitchen,,,,,,,,', 'task,Descale the kettle,Use the citric one,4,1,Sam (1),,2027-01-08,en,Europe/London', 'task,Buy descaler,,4,2,Sam (1),,,en,Europe/London',
      'task,Wipe the hob,,1,1,Sam (1),,every saturday,en,Europe/London'].join('\n');
    // a file that is not text, and one with nothing in it, are turned away with a reason
    await page.setInputFiles('#bring-file', { name: 'photo.csv', mimeType: 'text/csv', buffer: Buffer.from([0x89, 0x50, 0x4e, 0x47, 0, 0, 0, 0x0d]) });
    await page.waitForTimeout(250);
    assert.match(await page.textContent('#bring-error'), /“photo.csv” is not a text file/);
    await page.setInputFiles('#bring-file', { name: 'empty.txt', mimeType: 'text/plain', buffer: Buffer.from('\n\n  \n') });
    await page.waitForTimeout(250);
    assert.match(await page.textContent('#bring-error'), /No tasks found in “empty.txt”/);
    assert.equal(await page.isVisible('#bring-source'), true);
    // Todoist's export, saved as UTF-16 by a spreadsheet program on the way
    await page.setInputFiles('#bring-file', { name: 'Home_chores.csv', mimeType: 'text/csv', buffer: Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(csv, 'utf16le')]) });
    await page.waitForTimeout(500);
    assert.equal(await page.textContent('#bring-error'), '');
    assert.equal(await page.isVisible('#bring-preview'), true);
    assert.match(await page.textContent('#bring-kind'), /Read from “Home_chores.csv”, as a Todoist export/);
    assert.equal(await page.inputValue('.bring-name'), 'Home chores');
    assert.equal(await page.textContent('.bring-meta'), '2 tasks · 1 with dates · 1 with steps');
    assert.equal(await page.isVisible('#bring-merge-row'), false, 'no list of that name: no switch');
    assert.equal(await page.textContent('#bring-left'), 'Left behind: 1 note, 1 section heading and 1 repeating date. Their tasks come across without them.');
    assert.equal(await page.evaluate(() => document.activeElement.id), 'bring-go', 'the keyboard lands on the next step');
    await page.keyboard.press('Enter'); await page.waitForTimeout(700);
    const list = (await bringStored(page)).lists.find(l => l.name === 'Home chores');
    assert.deepEqual(list.tasks.map(t => [t.text, t.due?.date ?? null, (t.steps ?? []).map(x => x.text)]), [['Descale the kettle', '2027-01-08', ['Buy descaler']], ['Wipe the hob', null, []]]);
    assert.equal(await isOpen(page, 'bring-dialog'), false);
    // the static guide is in the offline shell and reads well
    const guide = await page.evaluate(() => fetch('moving-from-microsoft-to-do.html').then(r => r.status));
    assert.equal(guide, 200);
  };
  const bringCalm = async page => {
    const tap = sel => page.tap(sel);
    await bringOpen(page, tap);
    await page.fill('#bring-text', 'Errands:\n- Post the parcel\n- Pick up the dry cleaning');
    await tap('#bring-go'); await page.waitForTimeout(20);
    const moves = await page.$eval('#bring-preview', n => n.getAnimations().map(a => JSON.stringify(a.effect.getKeyframes())).join());
    assert.match(moves, /opacity/, 'the step still shows it changed');
    assert.doesNotMatch(moves, /translate/, 'with Reduce Motion the step only fades');
    await page.waitForTimeout(300);
    await tap('#bring-go'); await page.waitForTimeout(100);
    const sliding = await page.evaluate(() => document.getAnimations().filter(a => /translate|scale/.test(JSON.stringify(a.effect?.getKeyframes?.() ?? []))
      && a.effect.target?.closest?.('#lists')).length);
    assert.equal(sliding, 0, 'the new lists appear without travel');
    const fading = await page.evaluate(() => document.getAnimations().filter(a => a.effect.target?.closest?.('#lists') && /opacity/.test(JSON.stringify(a.effect.getKeyframes()))).length);
    assert.ok(fading >= 1, 'they still fade in, so the new ones can be told apart');
    await page.waitForTimeout(500);
    assert.match(await page.textContent('#toast-text'), /Brought in 1 list, 2 tasks/);
  };
  await run('[f5] Bring your lists: paste, look it over, merge, rename, bring in, one Undo (phone)', { ...devices['Pixel 7'], fixture: sample() }, bringPaste);
  await run('[f5] Bring your lists: a Todoist CSV file, a file that is not text, an empty file (desktop)', desktop, bringFiles);
  await run('[f5] Bring your lists with Reduce Motion', { ...devices['iPhone 13'], reducedMotion: 'reduce' }, bringCalm);
  // A CSV saved by Excel on Windows (the old Windows encoding, UK dates), with one list more than fits; Back with the
  // keyboard; the To Do guide's way back opens the sheet again.
  const bringWindows = async page => {
    const tap = sel => page.click(sel);
    const cp1252 = text => Buffer.from([...text].map(ch => ({ '€': 0x80, '“': 0x93, '”': 0x94 })[ch] ?? ch.charCodeAt(0)));
    const file = { name: 'Tasks.csv', mimeType: 'text/csv', buffer: cp1252('Subject,Folder,Due Date\r\nCafé au lait,Shop,05/01/2027\r\nPay the € 50 deposit,Home,20/01/2027\r\nAsk about the “big” room,Trip,\r\n') };
    await bringOpen(page, tap);
    await page.setInputFiles('#bring-file', file); await page.waitForTimeout(500);
    assert.equal(await page.textContent('#bring-count'), '2 lists, 2 tasks');
    assert.deepEqual(await page.$$eval('.bring-peek', n => n.map(p => p.textContent)), ['Café au lait', 'Pay the € 50 deposit', 'Ask about the “big” room']);
    assert.equal(await page.textContent('#bring-left'), '1 list does not fit: a hundred lists is the most.');
    const faded = await page.$eval('.bring-card.out', card => [getComputedStyle(card).opacity, getComputedStyle(card.querySelector('.bring-meta')).opacity, getComputedStyle(card.querySelector('.bring-dot')).opacity]);
    assert.deepEqual(faded, ['1', '1', '0.55'], 'the words that say why it does not fit stay readable');
    await page.focus('#bring-back'); await page.keyboard.press('Enter'); await page.waitForTimeout(350);
    assert.equal(await page.evaluate(() => document.activeElement.id), 'bring-file-open', 'Back hides itself; focus stays in the sheet');
    // the guide, and its way back to this sheet
    await page.click('.bring-help summary');
    assert.match(await page.getAttribute('#bring-guide', 'href'), /from=bring$/);
    await Promise.all([page.waitForNavigation(), page.click('#bring-guide')]);
    assert.equal(await page.getAttribute('a.go[data-bring]', 'href'), './?shortcut=bring#overview');
    await Promise.all([page.waitForNavigation(), page.click('a.back')]);
    await page.waitForTimeout(800);
    assert.equal(await isOpen(page, 'bring-dialog'), true, 'back from the guide, the sheet is open again');
    assert.doesNotMatch(page.url(), /shortcut/);
    await page.setInputFiles('#bring-file', file); await page.waitForTimeout(500);
    await page.click('#bring-go'); await page.waitForTimeout(700);
    const stored = (await bringStored(page)).lists;
    assert.equal(stored.length, 100);
    assert.deepEqual(stored.slice(-2).map(l => [l.name, l.tasks[0].text, l.tasks[0].due?.date]), [['Shop', 'Café au lait', '2027-01-05'], ['Home', 'Pay the € 50 deposit', '2027-01-20']]);
  };
  const crowded = sample();
  while (crowded.lists.length < 98) crowded.lists.push({ ...structuredClone(crowded.lists[0]), id: `crowd-${crowded.lists.length}`, name: `Crowd ${crowded.lists.length}`, tasks: [] });
  await run('[f5] Bring your lists: a Windows CSV with UK dates, one list too many, Back by keyboard, the guide and back (desktop)', { ...desktop, fixture: crowded }, bringWindows);
  // [f1] the first run: Start here
  await run('[f1] First run: a new device opens in Start here; one hint at a time, never under a finger; no accounts mentioned', { ...devices['iPhone 13'], firstRun: true }, startHereLands);
  await run('[f1] First run: the five swept are the first clean sweep, with the finale and Fireworks; then the next steps', { ...devices['iPhone 13'], firstRun: true }, startHereSweep);
  await run('[f1] First run with Reduce Motion: a still arrow on each teaching task, nothing moves', { ...devices['iPhone 13'], firstRun: true, reducedMotion: 'reduce' }, startHereCalm);
  await run('[f1] First run on a 320px phone with Reduce Motion', { ...devices['iPhone SE'], viewport: { width: 320, height: 568 }, firstRun: true, reducedMotion: 'reduce' }, startHereCalm);
  await run('[f1] A device that has used the app never sees Start here', devices['iPhone 13'], savedDataNoWelcome);
  await run('[f1] A device with saved lists never sees Start here', { ...devices['Pixel 7'], firstRun: true, fixture: gestureData() }, savedDataNoWelcome);
  await run('[f1] Settings, About: Replay the welcome puts Start here at the top, beside what is there', devices['iPhone 13'], replayWelcome);
  await run('[f1] First run: adding your own task still ends Start here with the card, the finale and Fireworks; next steps under it', { ...devices['iPhone 13'], firstRun: true }, startHereOwnTask);
  await run('[f1] Replay the welcome never makes a second Start here; See an example never adds lists already there', devices['iPhone 13'], replayKeepsOne);
  await run('[f1] Swipe me left for more, swiped too far, opens its steps and is never deleted', { ...devices['iPhone 13'], firstRun: true }, leftTeacherKept);
  await run('[f1] First run with a mouse: words for a mouse, no finger hints, and each task names its alternative', { viewport: { width: 1280, height: 800 }, firstRun: true }, startHereMouse);
  if (!process.env.ONLY || new RegExp(process.env.ONLY, 'i').test('[f1] Share-link arrival')) {
    await run('[f1] Share-link arrival: a new phone opens the invitation and lands in the shared list', { ...devices['Pixel 7'], firstRun: true }, shareLinkArrival, '/#join-' + await f1Invite());
  }
  // [bm] feel fixes
  await run('[bm] A left swipe ticks at the steps stop and again at delete; the search magnifier stays upright', { ...devices['iPhone 13'], viewport: { width: 390, height: 844 } }, bmSwipeTicks);
  await run('[bm] A double tap is one tap: circles, drafts, a list opening, sheets; the same control twice and a steady rhythm still count', { ...devices['iPhone 13'], viewport: { width: 390, height: 844 } }, bmDoubleTapFlow);
  await run('[bm] The clean-sweep card lands on a dimmed room, its news turns as the count lands, and it crossfades into the unlock card', { ...devices['iPhone 13'], viewport: { width: 390, height: 844 }, fixture: rewardData({ open: 1, done: 5, stats: { swept: 226, sweeps: 3 } }) }, bmCardFlow);
  await run('[bm] Reduce Motion: the card comes with its news, hands over without travel, and a swept tile warms instead of a stripe', { ...devices['iPhone 13'], viewport: { width: 390, height: 844 }, reducedMotion: 'reduce', fixture: rewardData({ open: 1, done: 5, stats: { swept: 226, sweeps: 3 } }) }, bmCardCalm);
  await run('[bm] The reward pill keeps one width while its news turns over, and its count only climbs', { ...devices['iPhone 13'], viewport: { width: 390, height: 844 }, fixture: rewardData({ open: 3, done: 5, stats: { swept: 226, sweeps: 3 } }) }, bmPillFlow);
  // [ba] data, sync, store, accessibility and copy
  await run('[ba] Two signed-out tabs: an Undo, an edit, the pin switch or Focus in one never deletes what the other added or emptied', desktop, baTwoTabs);
  await run('[ba] Slow connection: Undo puts back everything it offered; signing out waits for changes on their way', { ...desktop, expected: /Failed to load resource: the server responded with a status of 401/ }, baSlowConnection);
  await run('[ba] Two tabs signed in and offline: a change made in one is never lost to the other\'s save', { ...desktop, expected: /ERR_INTERNET_DISCONNECTED|Failed to fetch/ }, baTwoTabsSignedIn);
  await run('[ba] Controls and counts say task, in the right number', { ...devices['iPhone 13'], fixture: baWordsDoc }, baTaskWords);
  await run('[ba] iPhone shell: invitation links are built on the real server\'s address', devices['iPhone 13'], baShellLinks);
  await run('[ba] List options on iPhone: no keyboard over the sheet, no pin switch', devices['iPhone 13'], baListOptions);
  await run('[ba] List options on Android: no keyboard over the sheet, the pin switch kept', devices['Pixel 7'], baListOptions);
  await run('[ba] Help pages show their logo offline; a monochrome icon for Android, the same mark as the others', { ...devices['iPhone 13'], expected: /ERR_INTERNET_DISCONNECTED|ERR_FAILED/ }, baPagesOffline);
  // [bp] speed
  await run('[bp] A 300-task list: swipe icons drawn only mid-swipe, every row read out, near rows glide, the screen out of view sleeps', { ...devices['iPhone 13'], fixture: longListData() }, bpLongList, `/#list-${LONG_LIST}`);
  await run('[bp] Rewards rising: its path is filled as the sheet comes up, never seen empty; Reduce Motion all at once', { ...devices['iPhone 13'], fixture: longListData() }, bpRewardsPath, `/#list-${LONG_LIST}`);
  // [z-speed] tap-to-frame
  await run('[z-speed] Sheets rise, spring home and leave on the compositor; Rewards too while its path is filled', devices['iPhone 13'], zSheetsComposited);
  await run('[z-speed] Back on a 300-task list: woken and far rows passed over on the press, no row restyled mid-fold, the redraw after landing, the place kept', { ...devices['iPhone 13'], fixture: longListData() }, zBackLongList, `/#list-${LONG_LIST}`);
  await run('[z-speed] Rewards opened again: its path kept, nothing in view drawn blank as it rises at 4x, every reward read out and reachable', devices['iPhone 13'], zRewardsKept);
  await run('[z-speed] Settings at 4x: the groups below the first screen wait out the tap\'s frame, never in view undrawn, all drawn and read out once up', devices['iPhone 13'], zSettingsLater);
  // [f6] One Look and a shorter Settings: six ready-made looks (theme, task cards and surface in one tap), the fine
  // controls one tap deeper under Fine-tune, the assistant connection under Advanced, and the groups in their order.
  {
    const body = page => page.evaluate(() => document.getElementById('settings-body').scrollTop);
    const look = page => page.evaluate(() => { const r = document.documentElement.dataset; return [r.theme, r.cards, r.surface]; });
    const status = page => page.evaluate(() => document.getElementById('settings-status').firstChild?.textContent ?? '');
    const lookAndGroups = async page => {
      await goHome(page);
      await page.tap('#open-settings'); await page.waitForTimeout(500);
      assert.deepEqual(await page.$$eval('#settings-body > section:not([hidden]) > h3', hs => hs.map(h => h.textContent.trim())),
        ['Look', 'Sound and feel', 'Lists', 'Reminders', 'Account and sync', 'About'], 'the groups, in order (Advanced appears once signed in)');
      assert.equal(await page.isHidden('#advanced'), true);
      assert.deepEqual(await page.$$eval('#look-choice .look-name', ns => ns.map(n => n.textContent)), ['Jewel box', 'Midnight pool', 'Golden hour', 'Daylight', 'Neon nights', 'Northern lights']);
      assert.equal(await page.isChecked('#look-jewel'), true, 'the look on now is the one chosen');
      assert.equal(await page.textContent('#fine-sum'), 'Jewel · List colour · Solid', 'Fine-tune says what is on');
      assert.deepEqual(await page.$$eval('#look-choice label[data-locked]', ls => ls.map(l => `${l.querySelector('input').value} ${l.querySelector('.lock-at').textContent}`)),
        ['aurora 120'], 'Neon nights is earned at 40; Northern lights shows its padlock and total');
      assert.equal(await page.getAttribute('#look-aurora', 'aria-label'), 'Northern lights, locked. 120 tasks cleared unlocks it. Choosing it shows a preview.', 'and says them');
      assert.equal(await page.getAttribute('#look-neon', 'aria-label'), null);
      assert.equal(await page.locator('#look-choice .lock-at:not([hidden]) svg').count(), 1);
      // the fine controls are one tap deeper
      assert.equal(await page.getAttribute('#fine-tune', 'aria-expanded'), 'false');
      for (const id of ['#theme-choice', '#cards-choice', '#surface-choice', '#glass-level']) assert.equal(await page.isVisible(id), false, id + ' waits under Fine-tune');
      assert.equal(await page.isVisible('#size-choice'), true, 'Text size stays in view');
      // one tap: theme, cards and surface together, heard once
      await cues(page);
      await page.tap('#look-golden'); await page.waitForTimeout(500);
      assert.deepEqual(await look(page), ['sunset', 'sunset', 'solid']);
      assert.deepEqual(await cues(page), ['theme'], 'one cue for a new look');
      assert.deepEqual(await page.evaluate(() => { const ui = JSON.parse(localStorage.getItem('quiet-list-ui')); return [ui.theme, ui.cards, ui.surface]; }), ['sunset', 'sunset', 'solid'], 'and it is kept');
      assert.equal(await page.isChecked('#look-golden'), true);
      assert.equal(await page.textContent('#fine-sum'), 'Sunset Lacquer · Sunset · Solid');
      assert.equal(await status(page), 'Look: Golden hour.');
      await page.tap('#look-pool'); await page.waitForTimeout(500);
      assert.deepEqual(await look(page), ['noir', 'ocean', 'glass']);
      assert.equal(await page.textContent('#fine-sum'), 'Velvet Noir · Ocean glass · Frosted glass 55%');
      // Fine-tune opens what it holds right under it, showing the parts of the look on now
      await page.tap('#fine-tune'); await page.waitForTimeout(500);
      assert.equal(await page.getAttribute('#fine-tune', 'aria-expanded'), 'true');
      assert.equal(await page.isVisible('#theme-choice'), true);
      assert.deepEqual([await page.isChecked('#theme-noir'), await page.isChecked('#cards-ocean'), await page.isChecked('#surface-glass')], [true, true, true]);
      assert.ok(await page.evaluate(() => document.getElementById('fine-panel').offsetHeight) > 400, 'it holds the long pickers');
      await page.check('#cards-candy', { force: true }); await page.waitForTimeout(200);
      assert.equal(await page.locator('#look-choice input:checked').count(), 0, 'fine-tuned away from every look: none is shown as on');
      assert.equal(await page.textContent('#fine-sum'), 'Velvet Noir · Candy · Frosted glass 55%');
      await page.tap('#fine-tune'); await page.waitForTimeout(500);
      assert.deepEqual([await page.getAttribute('#fine-tune', 'aria-expanded'), await page.isVisible('#theme-choice')], ['false', false]);
      assert.equal(await page.evaluate(() => document.getElementById('fine-panel').hidden), true, 'and folds away again');
      // a locked look is put on for a few seconds, not chosen, and the sheet stays exactly where it was
      await page.evaluate(() => { document.getElementById('settings-body').scrollTop = 140; }); await page.waitForTimeout(100);
      const at = await body(page);
      assert.ok(at > 100, 'scrolled part-way');
      await page.tap('#look-aurora'); await page.waitForTimeout(300);
      assert.deepEqual(await look(page), ['aurora', 'mint', 'glass'], 'previewed whole: theme, cards and surface');
      assert.deepEqual(await page.evaluate(() => { const ui = JSON.parse(localStorage.getItem('quiet-list-ui')); return [ui.theme, ui.cards, ui.surface]; }), ['noir', 'candy', 'glass'], 'nothing is chosen or kept');
      assert.deepEqual([await page.isChecked('#look-aurora'), await page.locator('#look-choice input:checked').count()], [false, 0], 'the look chosen (none, fine-tuned) is still the one marked');
      assert.equal(await page.locator('#look-choice label[data-trying]').count(), 1);
      assert.equal(await status(page), 'Previewing Northern lights. Unlocks at 120 tasks cleared. ');
      assert.equal(await body(page), at, 'the sheet has not moved');
      await page.waitForTimeout(400);
      assert.equal(await body(page), at, 'nor a moment later');
      await page.tap('#settings-status button'); await page.waitForTimeout(500);
      assert.deepEqual(await look(page), ['noir', 'candy', 'glass'], 'Stop puts the chosen look back');
      assert.equal(await status(page), 'Back to Velvet Noir.');
      assert.equal(await page.locator('#look-choice label[data-trying]').count(), 0);
      assert.equal(await body(page), at, 'still where it was');
      // left alone, it goes back by itself
      await page.tap('#look-aurora'); await page.waitForTimeout(6500);
      assert.deepEqual(await look(page), ['noir', 'candy', 'glass']);
      assert.equal(await status(page), 'Back to Velvet Noir.');
      assert.equal(await body(page), at);
      // closing Settings mid-preview puts it back too
      await page.tap('#look-aurora'); await page.waitForTimeout(200);
      await page.tap('#settings-close'); await page.waitForTimeout(600);
      assert.deepEqual(await look(page), ['noir', 'candy', 'glass']);
      assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('quiet-list-look')).theme), 'noir', 'and the next launch starts in the chosen look');
      // the rest has a home: Recently deleted under Lists, the help and the pages under About, About last
      await page.tap('#open-settings'); await page.waitForTimeout(500);
      assert.equal(await page.evaluate(() => document.getElementById('open-trash').closest('section').id), 'lists-group');
      assert.equal(await page.evaluate(() => document.querySelector('#about details summary').textContent), 'Gestures and shortcuts');
      assert.equal(await page.evaluate(() => document.querySelector('#settings-body > :last-child').id), 'about');
      assert.equal(await page.evaluate(() => document.getElementById('backup').closest('section').id), 'account', 'Backup sits with Account and sync');
      await page.tap('#look-jewel'); await page.waitForTimeout(500);
      await page.tap('#settings-close'); await page.waitForTimeout(400);
    };
    // With Reduce Motion: Fine-tune is simply there, a preview runs no bar, and the looks answer the keyboard.
    const lookCalm = async page => {
      await goHome(page);
      await page.click('#open-settings'); await page.waitForTimeout(400);
      await page.click('#fine-tune');
      assert.equal(await page.isVisible('#theme-choice'), true, 'open at once');
      assert.deepEqual(await page.evaluate(() => document.getAnimations().filter(a => a.effect?.target?.closest?.('#settings-body') && !/color/.test(a.transitionProperty ?? ''))
        .map(a => `${a.constructor.name} ${a.transitionProperty ?? a.animationName ?? ''} ${a.effect.target.id || a.effect.target.className}`)), [], 'nothing moves (a colour under the pointer may change)');
      await page.click('#fine-tune');
      assert.equal(await page.isVisible('#theme-choice'), false, 'and gone at once');
      await page.click('#look-aurora', { force: true }); await page.waitForTimeout(200);
      assert.deepEqual(await look(page), ['aurora', 'mint', 'glass']);
      assert.equal(await page.evaluate(() => document.querySelector('#look-choice [data-trying] .look-bar').getAnimations().length), 0, 'no bar runs down');
      await page.click('#settings-status button'); await page.waitForTimeout(200);
      assert.deepEqual(await look(page), ['jewel', 'list', 'solid']);
      await page.focus('#look-jewel'); await page.keyboard.press('ArrowRight'); await page.waitForTimeout(200);
      assert.deepEqual(await look(page), ['noir', 'ocean', 'glass'], 'arrow keys move from look to look');
      assert.equal(await page.isChecked('#look-pool'), true);
      await page.keyboard.press('ArrowLeft'); await page.waitForTimeout(200);
      assert.deepEqual(await look(page), ['jewel', 'list', 'solid']);
    };
    // A 320px phone at the largest text size, in jewel, light and an earned theme: every swatch, name and padlock fits,
    // nothing is drawn over a name, and the names, padlocks and Fine-tune keep their contrast.
    const lookSmall = async page => {
      await goHome(page);
      await page.tap('#open-settings'); await page.waitForTimeout(400);
      await page.check('#size-xl', { force: true }); await page.waitForTimeout(300);
      // a name that wraps to two lines gives its row's room to the names, not to its neighbour's picture
      const tiles = await page.$$eval('#look-choice label', ls => ls.map(l => [l.querySelector('.look-scene').offsetHeight, Math.round(l.querySelector('.look-name').getBoundingClientRect().top)]));
      assert.equal(new Set(tiles.map(([scene]) => scene)).size, 1, `every picture one height: ${JSON.stringify(tiles)}`);
      for (let i = 0; i < tiles.length; i += 2) assert.equal(tiles[i][1], tiles[i + 1][1], 'the two names in a row start level');
      const worst = [];
      for (const pick of ['jewel', 'daylight', 'neon']) {
        await page.tap('#look-' + pick); await page.waitForTimeout(700);
        await page.evaluate(() => document.getElementById('settings-body').scrollTo(0, 0)); await page.waitForTimeout(100);
        const fit = await page.evaluate(() => {
          const b = document.getElementById('settings-body');
          return { sideways: b.scrollWidth - b.clientWidth, cards: [...document.querySelectorAll('#look-choice label')].map(label => {
            const card = label.getBoundingClientRect(), name = label.querySelector('.look-name'), n = name.getBoundingClientRect(), lock = label.querySelector('.lock-at:not([hidden])')?.getBoundingClientRect();
            return { id: label.querySelector('input').value, h: card.height, w: card.width, spills: name.scrollWidth > name.clientWidth + 1 || n.left < card.left || n.right > card.right,
              covered: !!lock && lock.left < n.right && lock.right > n.left && lock.top < n.bottom && lock.bottom > n.top };
          }) };
        });
        assert.ok(fit.sideways <= 0, `${pick}: no sideways scroll (${fit.sideways})`);
        for (const c of fit.cards) {
          assert.ok(c.h >= 44 && c.w >= 44, `${pick}: ${c.id} is a full-size target`);
          assert.equal(c.spills, false, `${pick}: the name of ${c.id} fits`);
          assert.equal(c.covered, false, `${pick}: no padlock over the name of ${c.id}`);
        }
        await page.evaluate(() => { for (const radio of document.querySelectorAll('#look-choice input')) radio.style.pointerEvents = 'none'; });      // (the probe must see the cards)
        for (const end of [false, true]) {      // the top of the Look, then its foot (the last looks and Fine-tune)
          if (end) { await page.evaluate(() => document.getElementById('fine-tune').scrollIntoView({ block: 'end' })); await page.waitForTimeout(100); }
          for (const t of await renderedContrast(page, '#look-choice .look-name, #look-choice .lock-at:not([hidden]), #fine-tune > span, #fine-sum, #look-title')) worst.push({ where: `${pick} ${t.name}`, ratio: t.worst });
        }
        await page.evaluate(() => { for (const radio of document.querySelectorAll('#look-choice input')) radio.style.pointerEvents = ''; });
        if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/f6-look-320-${pick}.png` });
      }
      worst.sort((a, b) => a.ratio - b.ratio);
      assert.ok(worst.length >= 12, `measured (${worst.length})`);
      console.log(`   Look at 320px, largest text, lowest contrast: ${worst[0].where} ${worst[0].ratio.toFixed(2)} (${worst.length} measured)`);
      assert.ok(worst[0].ratio >= 4.5, `${worst[0].where}: ${worst[0].ratio.toFixed(2)}`);
      await page.tap('#look-jewel'); await page.waitForTimeout(400);
    };
    // A preview never outstays its welcome: whatever ends it (a change under Fine-tune, even a refused one; the slider;
    // a tap on the look still marked as chosen) puts the chosen look back. Screen readers hear which looks are locked.
    const lookNeverSticks = async page => {
      await goHome(page);
      await page.tap('#open-settings'); await page.waitForTimeout(500);
      const said = await page.locator('#look-choice').ariaSnapshot();
      assert.ok(said.includes('radio "Northern lights, locked. 120 tasks cleared unlocks it. Choosing it shows a preview."'), said);
      assert.ok(said.includes('radio "Neon nights"\n'), 'an earned look is just its name');
      // the look still marked as chosen is the way back
      await page.tap('#look-aurora'); await page.waitForTimeout(300);
      assert.deepEqual(await look(page), ['aurora', 'mint', 'glass']);
      const stop = await page.evaluate(() => { const r = document.querySelector('#settings-status button').getBoundingClientRect(); return [r.width, r.height]; });
      assert.ok(stop[0] >= 44 && stop[1] >= 44, `Stop is a 44px target: ${stop}`);
      await page.tap('#look-jewel'); await page.waitForTimeout(400);
      assert.deepEqual(await look(page), ['jewel', 'list', 'solid'], 'tapping the chosen look ends the preview');
      assert.equal(await status(page), 'Back to Jewel box.');
      assert.equal(await page.locator('#look-choice label[data-trying]').count(), 0);
      // a locked theme under Fine-tune, during a preview: refused, and the chosen look is back at once
      await page.tap('#look-aurora'); await page.waitForTimeout(300);
      await fineTune(page);
      await page.locator('#theme-deepsea').scrollIntoViewIfNeeded();
      await page.tap('label:has(#theme-deepsea)'); await page.waitForTimeout(400);
      assert.deepEqual(await look(page), ['jewel', 'list', 'solid'], 'a refused theme leaves the chosen look on, not the preview');
      assert.match(await status(page), /^Deep Sea unlocks at 230 tasks cleared/);
      assert.equal(await page.isChecked('#theme-jewel'), true);
      // a theme that can be used: the chosen look comes back with it
      await page.evaluate(() => document.getElementById('settings-body').scrollTo(0, 0));
      await page.tap('#look-pool'); await page.waitForTimeout(400);
      await page.tap('#look-aurora'); await page.waitForTimeout(300);
      await page.locator('#theme-light').scrollIntoViewIfNeeded();
      await page.tap('label:has(#theme-light)'); await page.waitForTimeout(500);
      assert.deepEqual(await look(page), ['light', 'ocean', 'glass'], 'the new theme on the chosen cards and surface');
      assert.equal(await page.locator('.look-veil').count(), 0, 'one quick veil, gone');
      // the transparency slider, dragged during a preview: the chosen look is back as the drag starts
      await page.evaluate(() => document.getElementById('settings-body').scrollTo(0, 0));
      await page.tap('#look-aurora'); await page.waitForTimeout(300);
      const slider = page.locator('#glass-level');
      await slider.scrollIntoViewIfNeeded();
      const b = await slider.boundingBox();
      await page.mouse.move(b.x + b.width * 0.5, b.y + b.height / 2); await page.mouse.down();
      await page.mouse.move(b.x + b.width * 0.6, b.y + b.height / 2, { steps: 2 });
      assert.deepEqual(await look(page), ['light', 'ocean', 'glass'], 'mid-drag');
      await page.mouse.move(b.x + b.width * 0.8, b.y + b.height / 2, { steps: 3 }); await page.mouse.up(); await page.waitForTimeout(300);
      assert.deepEqual(await look(page), ['light', 'ocean', 'glass']);
      assert.ok(await page.evaluate(() => JSON.parse(localStorage.getItem('quiet-list-ui')).glass) > 55, 'and the new transparency is kept');
      await page.tap('#settings-close'); await page.waitForTimeout(500);
      assert.deepEqual(await look(page), ['light', 'ocean', 'glass'], 'and so it stays after Settings closes');
      assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('quiet-list-look')).theme), 'light');
    };
    await run('[f6] Settings: one Look in six ready-made looks, Fine-tune one tap deeper, a locked look previewed in place, the groups in order', { ...devices['iPhone 13'], viewport: { width: 390, height: 844 }, fixture: rewardData({ stats: { swept: 40 } }) }, lookAndGroups);
    await run('[f6] Look with Reduce Motion: Fine-tune at once, a still preview, arrow keys (desktop)', { viewport: { width: 1280, height: 800 }, reducedMotion: 'reduce', fixture: rewardData({ stats: { swept: 40 } }) }, lookCalm);
    await run('[f6] Look on a 320px phone at the largest text size: swatches, names and padlocks fit and keep contrast in three looks', { ...devices['iPhone SE'], viewport: { width: 320, height: 568 }, fixture: rewardData({ stats: { swept: 40 } }) }, lookSmall);
    await run('[f6] A look preview never sticks: Fine-tune, the slider or the chosen look ends it, and screen readers hear the locks', { ...devices['iPhone 13'], viewport: { width: 390, height: 844 }, fixture: rewardData({ stats: { swept: 40 } }) }, lookNeverSticks);
  }
  // round 8: visual fixes across themes
  await run('[bv] The status bar and toolbar take the colour under them: the room, or an open list\'s header', { ...devices['iPhone 13'], fixture: bvLooks() }, bvStatusBar);
  await run('[bv] Warm washes stay light on the dark themes; Light, Sunset and Blossom keep their own room and accent', { ...devices['iPhone 13'], fixture: bvLooks() }, bvWashes);
  await run('[bv] A theme change lands in one piece under a thin veil, with no second wave', { ...devices['iPhone 13'], fixture: bvLooks() }, bvThemeSwap);
  await run('[bv] Header dot, disclosure chevron, flame, brand mark and the clean-sweep dim on pale themes', { ...devices['iPhone 13'], reducedMotion: 'reduce', fixture: bvLooks() }, bvMarks);
  // [z-ship] Ship check: what a keyboard, a screen reader and voice control meet in round 8's new places.
  await run('[z-ship] A keyboard clean sweep: Sweep clean is named by its words, the card takes focus, Tab reaches its button, Escape gives focus back', { viewport: { width: 1200, height: 900 }, fixture: rewardData({ open: 1, done: 2, stats: { swept: 137, sweeps: 9 } }) }, async page => {
    await page.click('#open .row .check'); await page.waitForTimeout(1200);
    assert.deepEqual([(await page.textContent('#clear-done')).trim(), await page.getAttribute('#clear-done', 'aria-label')], ['Sweep clean', 'Sweep clean, 3 done tasks'], 'the spoken name starts with the words on show');
    await page.focus('#clear-done'); await page.keyboard.press('Enter');
    await waitFor(() => page.evaluate(() => document.activeElement.id === 'sweep-card'), 'the card takes focus once it is in view');
    await page.keyboard.press('Tab');
    assert.equal(await page.evaluate(() => document.activeElement.id), 'sweep-share', 'Tab goes on to its button');
    await page.keyboard.press('Escape'); await page.waitForTimeout(700);
    assert.deepEqual(await page.evaluate(() => [document.getElementById('moment').hidden, document.activeElement.id]), [true, 'title'], 'and focus is back on the list');
    await goHome(page);
    assert.deepEqual([await page.textContent('#tally-chip .chip-words'), await page.getAttribute('#tally-chip', 'aria-label')], ['140 cleared', '140 cleared. Rewards: 30 to Party poppers'], 'the chip is named starting with its words');
  });
  await run('[z-ship] With Reduce Motion, a keyboard clean sweep puts focus on the card at once, and it still leaves by itself', { viewport: { width: 1200, height: 900 }, reducedMotion: 'reduce', fixture: rewardData({ open: 1, done: 2, stats: { swept: 137, sweeps: 9 } }) }, async page => {
    await page.click('#open .row .check'); await page.waitForTimeout(600);
    await page.focus('#clear-done'); await page.keyboard.press('Enter'); await page.waitForTimeout(100);
    assert.equal(await page.evaluate(() => document.activeElement.id), 'sweep-card');
    await waitFor(() => page.evaluate(() => document.getElementById('moment').hidden), 'the card leaves in its own time', 9000);
    assert.equal(await page.evaluate(() => document.activeElement.id), 'title');
  });
  await run('[z-ship] Fine-tune after a Look preview: the preview note goes, and the theme and surface chosen are said', { ...devices['iPhone 13'], fixture: rewardData({ stats: { swept: 40 } }) }, async page => {
    const status = () => page.textContent('#settings-status');
    await goHome(page);
    await page.tap('#open-settings'); await page.waitForTimeout(700);
    await page.tap('label:has(#look-aurora)'); await page.waitForTimeout(400);
    assert.match(await status(), /^Previewing Northern lights\./);
    await page.locator('#fine-tune').scrollIntoViewIfNeeded(); await page.tap('#fine-tune'); await page.waitForTimeout(500);
    await page.locator('#theme-noir').scrollIntoViewIfNeeded(); await page.tap('label:has(#theme-noir)'); await page.waitForTimeout(600);
    assert.deepEqual([await page.evaluate(() => document.documentElement.dataset.theme), await status()], ['noir', 'Theme: Velvet Noir.']);
    await page.locator('#surface-glass').scrollIntoViewIfNeeded(); await page.tap('label:has(#surface-glass)'); await page.waitForTimeout(300);
    assert.equal(await status(), 'Surface: Frosted glass.');
  });
  await run('[z-ship] Switches are named by their label alone, the line under each read as its description', { ...devices['Pixel 7'], fixture: rewardData() }, async page => {
    const named = id => page.evaluate(id => { const b = document.getElementById(id), text = ref => b.getAttribute(ref).split(' ').map(x => document.getElementById(x).textContent).join(' ');
      return [text('aria-labelledby'), b.hasAttribute('aria-describedby') ? text('aria-describedby') : null]; }, id);
    assert.deepEqual(await named('pin-toggle'), ['Pin for the home-screen shortcut', 'On Android, long-press the app icon and choose “Open pinned list”.']);
    assert.deepEqual(await named('due-remind'), ['Remind me', 'A notification at that time.']);
    await page.goto(base + '/?shortcut=bring'); await page.waitForSelector('#bring-text'); await page.waitForTimeout(500);
    await page.fill('#bring-text', 'Sample today:\n- Sample brought one\n- Sample brought two');
    await page.tap('#bring-go'); await page.waitForTimeout(700);
    assert.equal(await page.isVisible('#bring-merge'), true);
    assert.deepEqual(await named('bring-merge'), ['Add to lists with the same name', '“Sample today” is already one of your lists. Off, a second one arrives.']);
  });
  // [bl] The worst realistic names (the longest list name allowed, unbroken words, one letter, emoji, Hebrew and Arabic) on a 320px phone at the largest text size.
  const blNames = (() => {
    let n = 0;
    const id = (kind, k) => `${kind}0000000-0000-4000-8000-${String(k).padStart(12, '0')}`;
    const task = text => ({ id: id('b', ++n), text, done: false, rev: 1 });
    return { version: 2, lists: [
      { id: id('c', 1), name: 'Sample errands for the weekend before we go away to the coast for the long trip!', color: 'butter', rev: 1,
        tasks: [task('Sample Pneumonoultramicroscopicsilicovolcanoconiosis reading notes for the seminar on Thursday'), task('J'), task('לקנות חלב, לחם וביצים לשבת'), task('📦🎁🧸 sample party things')] },
      { id: id('c', 2), name: 'J', color: 'sage', rev: 1, tasks: [task('Sample one-letter list task')] },
      { id: id('c', 3), name: 'קניות לשבת עם המשפחה הגדולה', color: 'sky', rev: 1, tasks: [task('شراء الحليب والخبز')] },
      { id: id('c', 4), name: 'Supercalifragilisticexpialidociousplanningsamples', color: 'rose', rev: 1, tasks: [task('Sample task')] },
    ] };
  })();
  const blLines = (page, selector) => page.$$eval(selector, nodes => nodes.filter(n => n.getClientRects().length)
    .map(n => Math.round(n.getBoundingClientRect().height / parseFloat(getComputedStyle(n).lineHeight))));
  await run('[bl] Long names, narrow phones and the largest text: header, cards, sheets, toast and tiles keep their shape (320px)', { ...devices['iPhone SE'], viewport: { width: 320, height: 568 }, fixture: blNames }, async page => {
    const doc = await stored(page), first = doc.lists[0];
    await page.evaluate(focus => localStorage.setItem('quiet-list-ui', JSON.stringify({ size: 'xl', focus })), { items: first.tasks.slice(0, 3).map(t => ({ listId: first.id, taskId: t.id })), celebrated: false });
    await page.reload(); await page.waitForSelector('#open .row'); await page.waitForTimeout(450);
    assert.equal(await page.getAttribute('html', 'data-size'), 'xl');
    await layoutChecks(page);
    assert.deepEqual(await blLines(page, '#title'), [2], 'a long list name keeps the header to two lines');
    assert.deepEqual(await page.evaluate(() => [...document.querySelectorAll('#open .row .text')].filter(t => /[\u0590-\u05ff]/.test(t.textContent)).map(t => {
      const range = document.createRange(); range.selectNodeContents(t); const r = range.getBoundingClientRect(), box = t.getBoundingClientRect();
      return box.right - r.right < r.left - box.left;
    })), [true], 'a Hebrew task reads from the right');

    // Focus: three cards, a long one among them, each check beside its words and inside its card
    await page.evaluate(() => document.getElementById('focus-open').click()); await page.waitForTimeout(900);
    assert.deepEqual(await page.evaluate(() => [...document.querySelectorAll('.focus-card')].map(c => {
      const r = c.getBoundingClientRect(), k = c.querySelector('.check').getBoundingClientRect();
      return k.left >= r.left - 1 && k.right <= r.right + 1 && k.top >= r.top - 1 && k.bottom <= r.bottom + 1 && r.right <= innerWidth;
    })), [true, true, true], 'each check sits inside its card');
    await page.evaluate(() => document.querySelectorAll('dialog[open]').forEach(d => d.close())); await page.waitForTimeout(300);

    // List options: Save keeps Cancel company
    await page.evaluate(() => document.getElementById('list-more').click()); await page.waitForTimeout(500);
    const [cancel, save] = [await boxOf(page, '#list-cancel'), await boxOf(page, '#list-save')];
    assert.ok(Math.abs(cancel.top - save.top) < 1 && save.right <= 320, `Cancel and Save share a row (${Math.round(cancel.top)} / ${Math.round(save.top)})`);
    await page.evaluate(() => document.getElementById('list-dialog').close()); await page.waitForTimeout(300);

    // Due date: the fields stack, the repeat choices sit in even rows, the buttons pair up
    await page.click('#open .row:nth-child(1) .text'); await page.waitForTimeout(450);
    await page.click('.edit-tools .tool-due'); await page.waitForTimeout(600);
    const [date, time] = [await boxOf(page, '#due-date'), await boxOf(page, '#due-time')];
    assert.ok(time.top >= date.bottom && date.right <= 320, `the date and time fields stack (${Math.round(date.bottom)} / ${Math.round(time.top)})`);
    assert.deepEqual(await page.evaluate(() => {
      const rows = {};
      for (const b of document.querySelectorAll('#due-repeat button')) { const r = b.getBoundingClientRect(); (rows[Math.round(r.top)] ??= []).push(Math.round(r.width)); if (b.scrollWidth > b.clientWidth || r.height < 44) return 'cramped: ' + b.textContent; }
      return Object.values(rows).map(widths => new Set(widths).size);
    }), [1, 1, 1], 'repeat choices in rows of even chips, none cramped');
    const [dueCancel, dueSave] = [await boxOf(page, '#due-dialog .btn-pair [data-close]'), await boxOf(page, '#due-save')];
    assert.ok(Math.abs(dueCancel.top - dueSave.top) < 1, 'Cancel and Save share a row');
    await page.click('#due-dialog .btn-pair [data-close]'); await page.waitForTimeout(400);

    // Move to a list with a long unbroken name: the toast quotes a short form and stays small
    if (!await page.isVisible('.edit-tools .tool-move')) { await page.click('#open .row:nth-child(1) .text'); await page.waitForTimeout(450); }
    await page.click('.edit-tools .tool-move'); await page.waitForTimeout(600);
    await page.evaluate(() => [...document.querySelectorAll('#move-targets button')].find(b => /Supercali/.test(b.textContent)).click()); await page.waitForTimeout(800);
    const toast = await page.textContent('#toast-text');
    assert.match(toast, /Moved to “\u2068Supercalifragilistic[a-z]+…\u2069”/, 'the name is shortened and kept apart from the sentence');
    const toastBox = await boxOf(page, '#toast');
    const toastLines = await page.evaluate(() => { const range = document.createRange(); range.selectNodeContents(document.getElementById('toast-text')); return new Set([...range.getClientRects()].map(r => Math.round(r.bottom))).size; });
    assert.ok(toastLines <= 3 && toastBox.bottom <= 568 && toastBox.right <= 320, `the toast keeps to three lines at most, on screen (${toastLines} lines, bottom ${Math.round(toastBox.bottom)})`);
    await page.waitForTimeout(300);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'no sideways scroll');

    // All lists: the wordmark never wraps, and each tile name keeps to three lines
    await page.tap('#back'); await page.waitForTimeout(800);
    assert.ok(await page.evaluate(() => document.querySelector('#home .brand > span').getClientRects().length <= 1), 'the wordmark stays on one line');
    const tiles = await blLines(page, '.tile-name');
    assert.ok(tiles.length >= 4 && tiles.every(n => n <= 3), `tile names keep to three lines (${tiles})`);
    assert.deepEqual(await page.evaluate(() => [...document.querySelectorAll('.tile-name')].filter(t => /[\u0590-\u05ff]/.test(t.textContent)).map(t => {
      const range = document.createRange(); range.selectNodeContents(t); const lines = [...range.getClientRects()], box = t.getBoundingClientRect();
      return lines.length > 1 && lines.every(r => box.right - r.right < 2);
    })), [true], 'a Hebrew list name of several lines lines up from the right');
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'no sideways scroll on All lists');

    // Settings' Replace confirm: its two buttons share a row, or each takes a whole one, Replace last
    const confirmPair = await page.evaluate(() => {
      const d = document.getElementById('settings-dialog'); d.showModal(); document.getElementById('settings-confirm').hidden = false;
      const [no, yes] = ['settings-confirm-no', 'settings-confirm-yes'].map(id => document.getElementById(id).getBoundingClientRect());
      document.getElementById('settings-confirm').hidden = true; d.close();
      return no.top === yes.top || (yes.top > no.top && Math.round(no.left) === Math.round(yes.left) && Math.round(no.right) === Math.round(yes.right));
    });
    assert.ok(confirmPair, 'Replace is never left alone under Cancel');

    // The assistant's tidy-up toast quotes the long name short, too
    await page.evaluate(() => {
      const doc = JSON.parse(localStorage.getItem('quiet-list-v1')), first = doc.lists[0];
      doc.proposals = [{ id: 'd0000000-0000-4000-8000-000000000001', kind: 'reorder', listId: first.id, order: first.tasks.map(t => t.id).reverse(), reason: 'Sample reason' }];
      localStorage.setItem('quiet-list-v1', JSON.stringify(doc));
    });
    await page.reload(); await page.waitForSelector('#lists .tile-row'); await page.waitForTimeout(600);
    if (await page.isVisible('#back')) { await page.tap('#back'); await page.waitForTimeout(800); }
    await page.evaluate(() => document.getElementById('tidy-open').click()); await page.waitForTimeout(700);
    await page.evaluate(() => document.querySelector('#tidy-list .tidy-yes').click()); await page.waitForTimeout(500);
    assert.match(await page.textContent('#toast-text'), /^Reordered “\u2068Sample errands for the…\u2069”\.$/, 'the tidy toast shortens and isolates the name');
  });
  // [bl] Focus on the smallest phone: ordinary three-line tasks, while the session runs and once it is complete.
  const blFocus = done => {
    const id = (kind, k) => `${kind}0000000-0000-4000-8000-${String(k).padStart(12, '0')}`;
    const texts = ['Sample call about moving the cleaning appointment to next Tuesday', 'Sample pick-up of the dry cleaning and the parcel from the post office', 'Sample email about the leaking kitchen tap and the broken blind upstairs'];
    return { version: 2, lists: [{ id: id('c', 1), name: 'Sample home', color: 'sage', rev: 1, tasks: [...texts.map((text, k) => ({ id: id('b', k + 1), text, done, rev: 1 })), { id: id('b', 9), text: 'Sample other', done: false, rev: 1 }] }] };
  };
  const blFocusCards = page => page.evaluate(() => {
    const box = document.getElementById('focus-cards').getBoundingClientRect();
    return [...document.querySelectorAll('.focus-card')].map((c, i, all) => {
      const r = c.getBoundingClientRect(), k = c.querySelector('.check').getBoundingClientRect(), words = c.lastElementChild.getBoundingClientRect(), next = all[i + 1]?.getBoundingClientRect();
      return { inside: words.top >= r.top - 1 && words.bottom <= r.bottom + 1 && k.top >= r.top - 1 && k.bottom <= r.bottom + 1, apart: !next || r.bottom <= next.top + 1, inView: Math.round(Math.min(r.bottom, box.bottom) - Math.max(r.top, box.top)) };
    });
  });
  for (const done of [false, true]) await run(`[bl] Focus on a 320px phone: three ordinary long tasks fit their cards${done ? ', once complete too' : ', the foot on one row'}`, { ...devices['iPhone SE'], viewport: { width: 320, height: 568 }, fixture: blFocus(done) }, async page => {
    const doc = await stored(page), list = doc.lists[0];
    await page.evaluate(focus => localStorage.setItem('quiet-list-ui', JSON.stringify({ focus })), { items: list.tasks.slice(0, 3).map(t => ({ listId: list.id, taskId: t.id })), celebrated: done });
    await page.reload(); await page.waitForSelector('#open .row'); await page.waitForTimeout(450);
    await page.evaluate(() => document.getElementById('focus-open').click()); await page.waitForTimeout(1100);
    assert.equal(await page.evaluate(() => document.getElementById('focus-dialog').classList.contains('finished')), done);
    const cards = await blFocusCards(page);
    assert.deepEqual(cards.map(c => [c.inside, c.apart]), [[true, true], [true, true], [true, true]], `each card holds its words and its check, apart from the next (${JSON.stringify(cards)})`);
    if (!done) {
      assert.ok(cards[2].inView >= 40, `the third card is in sight (${cards[2].inView}px)`);
      const foot = await page.$$eval('.stage-foot > button:not([hidden])', nodes => nodes.map(n => Math.round(n.getBoundingClientRect().top)));
      assert.equal(new Set(foot).size, 1, `End session and Back to lists share a row (${foot})`);
    }
    // the cards scroll to the last one, which then sits whole in view
    await page.evaluate(() => { const fc = document.getElementById('focus-cards'); fc.scrollTop = fc.scrollHeight; }); await page.waitForTimeout(200);
    const last = await page.evaluate(() => { const r = document.querySelector('.focus-card:last-child').getBoundingClientRect(), box = document.getElementById('focus-cards').getBoundingClientRect(); return r.top >= box.top - 1 && r.bottom <= box.bottom + 1; });
    assert.ok(last, 'the last card scrolls whole into view');
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'no sideways scroll');
  });
  // [z-asks] The owner's round 8 asks, checked as they would be met on a phone.
  // "Pulling up to sweep should appear consistently": "Add a thought" keeps its focus (and the keyboard) after each task
  // added, which used to hold every pull off until something else was tapped. The pull now puts the keyboard away and
  // sweeps; words still in the field stay there; a task being edited still holds the pull off.
  const zAsksPullAfterAdding = async page => {
    await page.evaluate(() => { window.__push = []; document.addEventListener('quiet:push', e => window.__push.push(e.detail.stage)); });
    const stages = () => page.evaluate(() => window.__push.splice(0));
    const x = 195, low = page.viewportSize().height - 90;
    const pull = async () => {
      await page.evaluate(() => { const s = document.getElementById('scroller'); s.scrollTop = s.scrollHeight; }); await page.waitForTimeout(150);
      const f = await hand(page);
      await f.down({ x, y: low }); await f.to({ x, y: low - 180 }, 10); await page.waitForTimeout(160); await f.up();
    };
    assert.equal(await page.textContent('#title'), 'Sample long');
    await page.tap('#thought'); await page.keyboard.type('Sample added at the end'); await page.keyboard.press('Enter'); await page.waitForTimeout(400);
    assert.equal(await page.evaluate(() => document.activeElement.id), 'thought', 'the field keeps its focus for the next task');
    await page.keyboard.type('Sample words not yet added');
    await pull();
    assert.deepEqual(await stages(), ['pull', 'armed', 'sweep'], 'the pull comes, arms and sweeps with the field still focused');
    assert.deepEqual(await doneCounts(page), [0, 3, 0, 0]);
    assert.notEqual(await page.evaluate(() => document.activeElement.id), 'thought', 'the keyboard went down as the list was pulled');
    assert.equal(await page.inputValue('#thought'), 'Sample words not yet added', 'words not yet added stay in the field');
    await page.tap('#toast-undo'); await page.waitForTimeout(500);
    assert.deepEqual(await doneCounts(page), [6, 3, 0, 0]);
    // a task open for editing still holds it off
    await page.evaluate(() => { document.getElementById('toast').hidden = true; document.getElementById('scroller').scrollTop = 0; }); await page.waitForTimeout(150);
    await page.tap('#open .row:nth-child(1) button.text'); await page.waitForTimeout(300);
    await pull();
    assert.deepEqual(await stages(), [], 'not while a task is being edited');
    assert.deepEqual(await doneCounts(page), [6, 3, 0, 0]);
    // on a short list, a drag that starts on the focused field is the text cursor's, as it is for paging; from a task it pulls
    await page.keyboard.press('Escape'); await page.waitForTimeout(250);
    await page.evaluate(() => document.activeElement?.blur?.());
    await page.keyboard.press(']'); await page.waitForTimeout(700);
    assert.equal(await page.textContent('#title'), 'Sample short');
    await page.tap('#thought'); await page.waitForTimeout(200);
    const field = await center(page, '#thought');
    let f = await hand(page);
    await f.down(field); await f.to({ x: field.x, y: field.y - 160 }, 10); await page.waitForTimeout(160); await f.up();
    assert.deepEqual(await stages(), [], 'a drag from the focused field is not a pull');
    assert.equal(await page.evaluate(() => document.activeElement.id), 'thought');
    const task = await center(page, '#open .row:nth-child(2) .text');
    f = await hand(page);
    await f.down(task); await f.to({ x: task.x, y: task.y - 180 }, 10); await page.waitForTimeout(160); await f.up();
    assert.deepEqual(await stages(), ['pull', 'armed', 'sweep'], 'from a task, the same list pulls and sweeps');
    assert.deepEqual(await doneCounts(page), [6, 0, 0, 0]);
  };
  await run('[z-asks] Pull up to sweep right after adding a task: the keyboard goes down and the sweep comes (iPhone 13 size)', { ...devices['iPhone 13'], fixture: gestureData() }, zAsksPullAfterAdding);
  await run('[z-asks] Pull up to sweep right after adding a task (Pixel 7 size)', { ...devices['Pixel 7'], fixture: gestureData() }, zAsksPullAfterAdding);
  // "Swiping between lists makes the progress bar jump up and block text": every frame of real page turns (slow drags
  // and a flick, long and short names, an icon), at the smallest and the largest text: in each header on screen, the
  // travelling one and the real one, the bar stays below the "N open · N done" line and never moves on its header.
  const zAsksLists = () => {
    const zid = (kind, k) => `${kind}0000000-0000-4000-8000-${String(k).padStart(12, '0')}`;
    const names = ['Sample errands', 'Sample groceries and household errands for the whole long weekend away', 'Sample W', 'Sample packing list for the trip to the mountains'];
    return { version: 2, lists: names.map((name, i) => ({ id: zid('d', i + 1), name, color: ['sage', 'rose', 'sky', 'peach'][i], rev: 1, ...(i === 2 ? { icon: '🌱' } : {}),
      tasks: Array.from({ length: 31 }, (_, j) => ({ id: zid('e', i * 100 + j + 1), text: `Sample task ${j + 1}`, done: j >= 6, rev: 1 })) })) };
  };
  await run('[z-asks] Paging between lists: the progress bar never rides over the count, on any frame, at any text size', { ...devices['iPhone 13'], fixture: zAsksLists() }, async page => {
    const vw = page.viewportSize().width, y = 420;
    for (const size of ['s', 'xl']) {
      await page.evaluate(size => localStorage.setItem('quiet-list-ui', JSON.stringify({ size })), size);
      await page.reload(); await page.waitForSelector('#open .row'); await page.waitForTimeout(600);
      await page.evaluate(() => {
        window.__bars = [];
        const watch = () => {
          if (!window.__bars) return;
          for (const pane of document.querySelectorAll('#list, .pane.ghost')) {
            const bar = pane.querySelector(':scope > .bar'), progress = bar.querySelector('.progress').getBoundingClientRect(), count = bar.querySelector('.count').getBoundingClientRect();
            if (progress.right < 0 || progress.left > innerWidth || !progress.width) continue;
            window.__bars.push({ ghost: pane.classList.contains('ghost'), gap: progress.top - count.bottom, onBar: bar.getBoundingClientRect().bottom - progress.bottom });
          }
          requestAnimationFrame(watch);
        };
        requestAnimationFrame(watch);
      });
      for (let k = 0; k < 3; k++) { await finger(page, [{ x: vw - 30, y }, { x: 70, y: y + 6 }], { steps: 20 }); }
      await finger(page, [{ x: 30, y }, { x: vw - 60, y: y - 4 }], { steps: 5 });
      const bars = await page.evaluate(() => { const seen = window.__bars; window.__bars = null; return seen; });
      assert.ok(bars.filter(b => b.ghost).length > 20, `the travelling header was watched (${size}: ${bars.filter(b => b.ghost).length} frames)`);
      const low = Math.min(...bars.map(b => b.gap)), drift = Math.max(...bars.map(b => b.onBar)) - Math.min(...bars.map(b => b.onBar));
      assert.ok(low >= 2, `the bar stays below the count line on every frame (${size}: closest ${low.toFixed(2)}px)`);
      assert.ok(drift <= 1, `the bar never moves on its header (${size}: ${drift.toFixed(2)}px)`);
    }
    assert.equal(await page.locator('.pane.ghost').count(), 0, 'no travelling copy is left behind');
  });
  // "Compatible with lists that maintain active ... it should appear consistently": a tick keeps the focus on its box
  // (a daily repeating task, a step, a reopened task), "Another step" keeps it after each step added, and a tap under
  // the last task opens an empty "New task here". None of them is typing, so none holds the pull off any more. Words
  // being typed still do, and a tap under the last task right after a tick opens a new task at once.
  const zAsksLiveList = () => {
    const zid = (kind, k) => `${kind}0000000-0000-4000-8000-${String(k).padStart(12, '0')}`;
    let n = 0; const task = (text, done, more = {}) => ({ id: zid('e', ++n), text, done, rev: 1, ...more });
    return { version: 2, lists: [{ id: zid('f', 1), name: 'Sample every day', color: 'sage', rev: 1, tasks: [
      task('Sample water the plants', false, { due: { date: new Date().toLocaleDateString('en-CA'), repeat: 'day' } }),
      task('Sample tidy the desk', false, { steps: [{ id: zid('a', 1), text: 'Sample clear the mugs', done: false }] }),
      ...Array.from({ length: 6 }, (_, i) => task(`Sample done ${i + 1}`, true))] }], tally: { swept: 2000, sweeps: 0, lists: 0 } };
  };
  const zAsksPullAfterTicks = async page => {
    await page.evaluate(() => { window.__push = []; document.addEventListener('quiet:push', e => window.__push.push(e.detail.stage)); });
    const stages = () => page.evaluate(() => window.__push.splice(0));
    const x = 195, low = page.viewportSize().height - 90;
    const toEnd = async () => { await page.evaluate(() => { const s = document.getElementById('scroller'); s.scrollTop = s.scrollHeight; }); await page.waitForTimeout(150); };
    const pull = async () => { await toEnd(); const f = await hand(page); await f.down({ x, y: low }); await f.to({ x, y: low - 180 }, 10); await page.waitForTimeout(160); await f.up(); };
    const focused = () => page.evaluate(() => { const at = document.activeElement; return at.type === 'checkbox' ? 'box' : at.className; });
    const undo = async () => { await page.tap('#toast-undo'); await page.waitForTimeout(500); await page.evaluate(() => { document.getElementById('toast').hidden = true; document.getElementById('scroller').scrollTop = 0; }); await page.waitForTimeout(200); };
    const sweepsAfter = async (what, before) => {
      await pull();
      assert.deepEqual(await stages(), ['pull', 'armed', 'sweep'], `the pull comes, arms and sweeps after ${what}`);
      assert.deepEqual(await doneCounts(page), [0], `swept after ${what}`);
      if (before) assert.notEqual(await focused(), before, `the field let go of the focus as the list was pulled (${what})`);
      await undo();
      assert.deepEqual(await doneCounts(page), [6]);
    };
    // a daily repeating task ticked: it rolls on to tomorrow, and its box keeps the focus
    await page.tap('#open .row:nth-child(1) .check'); await page.waitForTimeout(1200);
    assert.equal(await focused(), 'box', 'the ticked box keeps the focus');
    await sweepsAfter('ticking a daily task');
    // a step ticked
    await page.tap('#open .row:nth-child(2) button.steps-chip'); await page.waitForTimeout(400);
    await page.tap('#open .row:nth-child(2) .step .check'); await page.waitForTimeout(600);
    assert.equal(await focused(), 'box');
    await sweepsAfter('ticking a step');
    // a step added: "Another step" keeps the focus, empty, for the next one
    if (!(await page.isVisible('#open .row:nth-child(2) .step-new'))) { await page.tap('#open .row:nth-child(2) button.steps-chip'); await page.waitForTimeout(400); }
    await page.tap('#open .row:nth-child(2) .step-new'); await page.keyboard.type('Sample dust the lamp'); await page.keyboard.press('Enter'); await page.waitForTimeout(400);
    assert.match(await focused(), /step-new/, '"Another step" keeps the focus');
    await sweepsAfter('adding a step', await focused());
    // half a step typed is typing: it holds the pull off, and the words stay
    if (!(await page.isVisible('#open .row:nth-child(2) .step-new'))) { await page.tap('#open .row:nth-child(2) button.steps-chip'); await page.waitForTimeout(400); }
    await page.tap('#open .row:nth-child(2) .step-new'); await page.keyboard.type('Sample half a step'); await page.waitForTimeout(150);
    await pull();
    assert.deepEqual(await stages(), [], 'not while a step is being typed');
    assert.equal(await page.inputValue('#open .row:nth-child(2) .step-new'), 'Sample half a step');
    await page.keyboard.press('Escape'); await page.waitForTimeout(400);
    await page.evaluate(() => document.activeElement?.blur?.());
    // a tap under the last task opens an empty "New task here": the pull closes it and sweeps
    await toEnd();
    const tail = await page.locator('#tail').boundingBox();
    await page.tap('#tail', { position: { x: tail.width / 2, y: 30 } }); await page.waitForTimeout(400);
    assert.equal(await page.locator('#open > .row.draft').count(), 1, 'a tap under the last task opens a new one');
    await pull();
    assert.deepEqual(await stages(), ['pull', 'armed', 'sweep'], 'an empty new task does not hold the pull off');
    assert.equal(await page.locator('#open > .row.draft').count(), 0, 'the empty new task closed as the list was pulled');
    assert.deepEqual(await doneCounts(page), [0]);
    await undo();
    // one with words in it still does
    await toEnd();
    await page.tap('#tail', { position: { x: tail.width / 2, y: 30 } }); await page.waitForTimeout(400);
    await page.keyboard.type('Sample half a task'); await page.waitForTimeout(150);
    await pull();
    assert.deepEqual(await stages(), [], 'not while a new task is being typed');
    assert.equal(await page.inputValue('.draft-text'), 'Sample half a task');
    await page.keyboard.press('Escape'); await page.waitForTimeout(400);
    // a tap under the last task right after a tick opens a new task at once (a ticked box raises no keyboard to put away first)
    await page.evaluate(() => { document.activeElement?.blur?.(); document.getElementById('scroller').scrollTop = 0; });
    await page.tap('#open .row:nth-child(1) .check'); await page.waitForTimeout(1200);
    assert.equal(await focused(), 'box');
    await toEnd();
    const after = await page.locator('#tail').boundingBox();
    await page.tap('#tail', { position: { x: after.width / 2, y: 30 } }); await page.waitForTimeout(400);
    assert.equal(await page.locator('#open > .row.draft').count(), 1, 'one tap under the last task opens a new one after a tick');
  };
  await run('[z-asks] Pull up to sweep after everyday ticks on a live list: a daily task, a step, a step added, a new task left empty (iPhone 13 size)', { ...devices['iPhone 13'], fixture: zAsksLiveList() }, zAsksPullAfterTicks);
  await run('[z-asks] Pull up to sweep after everyday ticks on a live list (Pixel 7 size)', { ...devices['Pixel 7'], fixture: zAsksLiveList() }, zAsksPullAfterTicks);

  // ---- [z-seams] where the round's features meet ----
  // Replay the welcome after Start here was swept clean: its five come back from Recently deleted as they were, so
  // sweeping them again tidies them away without counting them twice (each task counts once), and no card claims it.
  await run('[z-seams] Replay the welcome brings the swept teaching tasks back, and sweeping them again counts nothing', { ...devices['iPhone 13'], firstRun: true }, async page => {
    const sweepAll = async () => {
      for (let i = 0; i < 5; i++) { await page.tap('#open .row:nth-child(1) .check'); await page.waitForTimeout(450); }
      await page.tap('#clear-done'); await page.waitForTimeout(1500);
    };
    const ids = (await welcomePrefs(page)).ids;
    await sweepAll();
    assert.deepEqual(await tallies(page), [5, 1], 'the first clean sweep counts');
    await page.tap('#sweep-card'); await page.waitForTimeout(600);
    await page.tap('#unlock-later'); await page.waitForTimeout(2500);
    await goHome(page);
    await page.tap('#open-settings'); await page.waitForTimeout(500);
    await page.locator('#replay-welcome').scrollIntoViewIfNeeded(); await page.tap('#replay-welcome'); await page.waitForTimeout(900);
    assert.deepEqual(await openTexts(page), START_HERE, 'all five open again, in order');
    const list = (await stored(page)).lists.find(l => l.id === ids.list);
    assert.deepEqual(list.tasks.map(t => [t.id, t.done, t.swept === true]), ['right', 'add', 'drag', 'left', 'sweep'].map(kind => [ids[kind], false, true]), 'the same tasks, back from Recently deleted, still marked as counted');
    assert.equal((await stored(page)).trash.length, 0, 'and no longer in Recently deleted');
    await sweepAll();
    assert.deepEqual(await tallies(page), [5, 1], 'sweeping them again counts nothing');
    assert.equal(await page.isVisible('#moment'), false, 'and no card says it did');
    assert.equal((await stored(page)).trash.length, 5, 'they are in Recently deleted once each');
    // Undo of a replay puts Start here back as it was: swept clean
    await goHome(page);
    await page.tap('#open-settings'); await page.waitForTimeout(500);
    await page.locator('#replay-welcome').scrollIntoViewIfNeeded(); await page.tap('#replay-welcome'); await page.waitForTimeout(900);
    await page.tap('#toast-undo'); await page.waitForTimeout(600);
    assert.deepEqual([(await stored(page)).lists.find(l => l.id === ids.list).tasks.length, (await stored(page)).trash.length], [0, 5]);
  });
  // The same with Start here deleted after its sweep: Replay brings the list back from Recently deleted with its five,
  // still counted; and once Recently deleted is emptied, the new five it plants are counted already too.
  await run('[z-seams] Replay the welcome after Start here was deleted counts nothing again, from Recently deleted or after it is emptied', { ...devices['iPhone 13'], firstRun: true }, async page => {
    const sweepAll = async () => {
      for (let i = 0; i < 5; i++) { await page.tap('#open .row:nth-child(1) .check'); await page.waitForTimeout(450); }
      await page.tap('#clear-done'); await page.waitForTimeout(1500);
      if (await page.isVisible('#sweep-card')) { await page.tap('#sweep-card'); await page.waitForTimeout(600); }
      if (await page.isVisible('#unlock-later')) { await page.tap('#unlock-later'); await page.waitForTimeout(2500); }
    };
    const settings = async () => { await goHome(page); await page.tap('#open-settings'); await page.waitForTimeout(500); };
    const replay = async () => { await settings(); await page.locator('#replay-welcome').scrollIntoViewIfNeeded(); await page.tap('#replay-welcome'); await page.waitForTimeout(1200); };
    const deleteStartHere = async () => {
      await page.click('#list-more'); await page.waitForTimeout(400);
      await page.click('#list-delete'); await page.waitForTimeout(300);
      await page.click('#list-confirm-yes'); await page.waitForTimeout(900);
    };
    const ids = (await welcomePrefs(page)).ids;
    await sweepAll();
    assert.deepEqual(await tallies(page), [5, 1], 'the first clean sweep counts');
    await goHome(page);
    await page.click('#home-add'); await page.waitForTimeout(500);
    await page.fill('#list-name', 'Sample spare'); await page.click('#list-save'); await page.waitForTimeout(900);
    await goHome(page);
    await page.click(`#lists .tile-row[data-id="${ids.list}"] .tile-open`); await page.waitForTimeout(900);
    await deleteStartHere();
    assert.equal((await stored(page)).lists.some(l => l.id === ids.list), false, 'Start here is deleted');
    await replay();
    assert.equal(await page.textContent('#title'), 'Start here');
    assert.deepEqual(await openTexts(page), START_HERE, 'all five open again, in order');
    const back = (await stored(page)).lists.find(l => l.id === ids.list);
    assert.deepEqual(back.tasks.map(t => [t.id, t.swept === true]), ['right', 'add', 'drag', 'left', 'sweep'].map(kind => [ids[kind], true]), 'the same list and tasks, back from Recently deleted, still counted');
    assert.equal((await stored(page)).lists[0].id, ids.list, 'at the top');
    await sweepAll();
    assert.deepEqual(await tallies(page), [5, 1], 'sweeping them again counts nothing');
    // gone from Recently deleted as well: the five planted anew are counted already
    await deleteStartHere();
    await settings();
    await page.locator('#open-trash').scrollIntoViewIfNeeded(); await page.tap('#open-trash'); await page.waitForTimeout(600);
    await page.tap('#trash-empty'); await page.waitForTimeout(300); await page.tap('#trash-confirm-yes'); await page.waitForTimeout(400);
    assert.equal((await stored(page)).trash?.length ?? 0, 0, 'Recently deleted is empty');
    await page.evaluate(() => document.getElementById('trash-dialog').close()); await page.waitForTimeout(400);
    await page.evaluate(() => document.getElementById('settings-dialog').close()); await page.waitForTimeout(400);
    await replay();
    assert.deepEqual(await openTexts(page), START_HERE);
    assert.ok((await stored(page)).lists[0].tasks.every(t => t.swept === true), 'the new five are marked as counted');
    await sweepAll();
    assert.deepEqual(await tallies(page), [5, 1], 'and sweeping them counts nothing either');
    assert.equal(await page.isVisible('#moment'), false, 'and no card says it did');
  });
  // A list brought in from another app can hold thousands: its counts are written as Rewards writes its numbers.
  const zBig = (second = false) => {
    const now = new Date(), today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    const task = (k, done) => ({ id: `b0000000-0000-4000-8000-${String(k).padStart(12, '0')}`, text: `Sample imported task ${k}`, done, rev: 1 });
    const small = { id: 'c0000000-0000-4000-8000-000000000002', name: 'Sample small list', color: 'sky', rev: 1, tasks: [{ id: 'b0000000-0000-4000-8000-100000000001', text: 'Sample small task', done: false, rev: 1 }] };
    return { version: 2, lists: [{ id: 'c0000000-0000-4000-8000-000000000001', name: 'Sample big list', color: 'sage', rev: 1, tasks: Array.from({ length: 3235 }, (_, k) => task(k, k >= 1234)) }, ...(second ? [small] : [])],
      stats: { cleared: 0, days: { [today]: 1500 } }, tally: { swept: 2345, sweeps: 3, lists: 0 } };
  };
  await run('[z-seams] Counts over a thousand are written with separators everywhere, as Rewards writes them', { ...devices['iPhone 13'], fixture: zBig() }, async page => {
    assert.match(await page.textContent('#count'), /^1,234 open/);
    assert.equal((await page.textContent('#done-toggle')).trim(), '2,001 done');
    await goHome(page);
    assert.deepEqual(await page.$$eval('.pulse-chip .chip-words', n => n.map(x => x.textContent)), ['1,500 done today', '1-day streak', '2,345 cleared']);
    await page.waitForTimeout(400);
    assert.deepEqual(await page.$$eval('#lists .tile-row .tile-count', n => n.map(x => x.textContent)), ['1,234 open']);
  });
  // A phone set to Arabic (or Persian, Bengali, Marathi) writes numbers in its own digits. The app is in English, so its
  // counts keep 0-9: "5 open" never reads as "٥ open" (a zero, to most eyes) beside a Latin "1-day streak", and the
  // numbers still roll. The delete confirmation uses the same separators as the rest.
  await run('[z-seams] On a phone set to another language, counts keep the app\'s own digits and still roll', { ...devices['iPhone 13'], locale: 'ar-EG', fixture: zBig(true) }, async page => {
    assert.equal(await page.evaluate(() => (5).toLocaleString()), '٥', 'the phone really writes its own digits');
    assert.equal((await page.textContent('#count')).trim(), '1,234 open · 2,001 done');
    assert.equal((await page.textContent('#done-toggle')).trim(), '2,001 done');
    assert.ok(await page.$$eval('#count .num, #done-toggle .num', n => n.length) >= 4, 'each number has its box, so it can roll');
    await goHome(page);
    assert.deepEqual(await page.$$eval('.pulse-chip .chip-words', n => n.map(x => x.textContent)), ['1,500 done today', '1-day streak', '2,345 cleared']);
    await page.waitForTimeout(400);
    assert.deepEqual(await page.$$eval('#lists .tile-row .tile-count', n => n.map(x => x.textContent)), ['1,234 open', '1 open']);
    await page.focus('#lists .tile-row'); await page.keyboard.press('Delete'); await page.waitForTimeout(600);
    assert.match(await page.textContent('#confirm-text'), /the 3,235 tasks in it \(1,234 open, 2,001 done\)/);
  });
  // Signed out, Bring your lists has no account to fit, so a browser can hold more than an account may. Copying its
  // lists into a new account sends only the lists that fit and names the rest, which stay in the browser; nothing is
  // refused by the server out of sight, and no list appears and then vanishes.
  const zHeavy = () => {
    const words = 'sample errand with a longer description so that each task weighs about a line of text in the file';
    const list = (n, letter) => ({ id: `c0000000-0000-4000-8000-00000000000${n}`, name: `Sample big ${letter}`, color: 'sage', rev: 1,
      tasks: Array.from({ length: 2000 }, (_, k) => ({ id: `b0000000-0000-4000-800${n}-${String(k).padStart(12, '0')}`, text: `${words} ${k}`, done: false, rev: 1 })) });
    return { version: 2, lists: [list(1, 'A'), list(2, 'B'), list(3, 'C')] };
  };
  await run('[z-seams] Copying a browser\'s lists into an account copies the ones that fit and names the rest', { ...devices['iPhone 13'], fixture: zHeavy() }, async page => {
    const local = await page.evaluate(() => localStorage.getItem('quiet-list-v1'));
    assert.ok(local.length > 900_000, `the browser holds more than an account may (${local.length})`);
    await page.evaluate(() => document.getElementById('open-settings').click()); await page.waitForTimeout(450);
    await page.evaluate(() => document.getElementById('account').scrollIntoView({ block: 'start' }));
    await page.click('#signup-toggle');
    await page.fill('#login-name', 'sample-heavy'); await page.fill('#login-password', 'lantern harbour quartz 41'); await page.fill('#login-setup', SETUP);
    await page.click('#login-submit');
    await page.waitForSelector('#account-dialog[open] #acct-code:not([hidden])'); await page.waitForTimeout(450);
    await page.tap('#acct-submit'); await page.waitForTimeout(350);
    await page.waitForSelector('#migrate:not([hidden])');
    await page.click('#migrate-yes');
    assert.equal((await page.textContent('#settings-status')).replace(/[\u2068\u2069]/g, ''), 'Copied 2 of 3 lists. “Sample big C” did not fit in your account. It is still in this browser and returns when you sign out.');
    await closeSettings(page);
    await waitFor(async () => /Synced to your account/.test(await page.textContent('#sync-line')), 'synced');
    const server = await page.evaluate(async () => (await (await fetch('/api/state', { headers: { 'x-quiet-user': 'sample-heavy' } })).json()).doc.lists.map(l => [l.name, l.tasks.length]));
    assert.deepEqual(server.slice(1), [['Sample big A', 2000], ['Sample big B', 2000]], 'the account holds the two that fit');
    await page.waitForTimeout(1500);
    assert.deepEqual((await titles(page)).slice(1), ['Sample big A', 'Sample big B'], 'and they stay on screen');
    assert.equal(await page.evaluate(() => localStorage.getItem('quiet-list-v1')), local, 'the browser\'s own lists are untouched');
  });
  /* ---------- final pass, looks: every theme on every screen ---------- */
  // Any colour the page can show, as OKLCH (the browser converts it).
  const zlOklch = (page, color) => page.evaluate(color => {
    const probe = document.createElement('i'); probe.style.color = `oklch(from ${color} l c h)`; document.body.append(probe);
    const seen = getComputedStyle(probe).color; probe.remove();
    const m = /oklch\(([\d.]+)%? ([\d.]+) ([\d.none]+)/.exec(seen); return m ? { l: +m[1], c: +m[2], h: m[3] === 'none' ? 0 : +m[3] } : null;
  }, color);
  const zlTheme = (page, prefs) => page.evaluate(prefs => localStorage.setItem('quiet-list-ui', JSON.stringify({ ...JSON.parse(localStorage.getItem('quiet-list-ui') || '{}'), ...prefs })), prefs);
  // A fresh load at `hash`, so the look just stored is the one the app opens in.
  let zlLoads = 0; // a fresh query each time, so a new route (and the prefs just stored) is a real page load, never only a hash change
  const zlGo = async (page, route, ready = '#app') => { const [query, hash] = route.startsWith('?') ? route.split('#') : ['', route.slice(1)]; await page.goto(base + '/' + (query ? query + '&' : '?') + 'zl=' + (++zlLoads) + '#' + hash); await page.waitForSelector(ready); await page.waitForTimeout(400); };
  const zlIcons = { ...rewardData({ open: 3, done: 2, stats: { swept: 2000 } }) };
  zlIcons.lists = zlIcons.lists.map((l, i) => (i === 1 ? { ...l, icon: '🌱' } : l));
  await run('[z-looks] A button not ready yet is a quiet well in every theme, never a drained (khaki) accent; Cancel stays beside it at 320px and the largest text', { ...devices['iPhone SE'], viewport: { width: 320, height: 568 }, fixture: rewardData({ stats: { swept: 2000 } }) }, async page => {
    for (const theme of THEMES) {
      await zlTheme(page, { theme, size: 'xl' });
      await zlGo(page, '?shortcut=bring#overview', '#bring-dialog[open]');
      const look = await page.evaluate(() => {
        const go = document.getElementById('bring-go'), cancel = document.getElementById('bring-cancel'), foot = go.closest('.sheet-foot'), style = getComputedStyle(go);
        const g = go.getBoundingClientRect(), c = cancel.getBoundingClientRect(), f = foot.getBoundingClientRect();
        // a danger button waiting the same way (Delete my account before its password) waits in the same well, not in full red
        const danger = Object.assign(document.createElement('button'), { className: 'solid-btn danger', disabled: true }); foot.append(danger);
        const waits = ['backgroundColor', 'color'].every(k => getComputedStyle(danger)[k] === style[k]) && getComputedStyle(danger).getPropertyValue('--ready') === '0'; danger.remove();
        return { disabled: go.disabled, filter: style.filter, ready: style.getPropertyValue('--ready'), sameRow: Math.abs(g.top - c.top) < 2, waits, right: Math.round(f.right - g.right), at: [g.left + 6, g.top + g.height / 2, f.left + 6, f.top + 6] };
      });
      assert.deepEqual([look.disabled, look.filter, look.ready, look.sameRow, look.waits], [true, 'none', '0', true, true], `${theme}: not the accent drained of colour, a waiting danger button the same well, and Cancel shares its row (${JSON.stringify(look)})`);
      assert.ok(look.right <= 20, `${theme}: the pair keeps to the right (${look.right}px)`);
      const [button, footer] = [await zlOklch(page, await bvPixel(page, look.at[0], look.at[1])), await zlOklch(page, await bvPixel(page, look.at[2], look.at[3]))];
      assert.ok(Math.abs(button.l - footer.l) <= 0.12, `${theme}: a quiet well, close to the footer it sits on, not a mid-tone slab (${JSON.stringify({ button, footer })})`);
    }
    // as it wakes, its colour blooms in over the well (frame by frame), rather than snapping on
    const wake = await page.evaluate(async () => {
      const go = document.getElementById('bring-go'), text = document.getElementById('bring-text'), seen = [];
      text.value = 'Sample trip\n- [ ] Sample pack bags\n\n# Sample house\n- [ ] Sample fix tap'; text.dispatchEvent(new Event('input', { bubbles: true }));
      for (const t0 = performance.now(); performance.now() - t0 < 500;) { await new Promise(r => requestAnimationFrame(r)); seen.push(+getComputedStyle(go).getPropertyValue('--ready')); }
      return seen;
    });
    assert.ok(wake.some(v => v > 0.05 && v < 0.95) && wake.at(-1) === 1, `the button's colour fades in as it wakes (${wake.map(v => v.toFixed(2))})`);
    // looking it over, Back keeps its row beside the main button: the footer is one row and the preview keeps the height
    await page.evaluate(() => document.getElementById('bring-go').click()); await page.waitForSelector('#bring-back:not([hidden])'); await page.waitForTimeout(400);
    const row = await page.$$eval('#bring-dialog .sheet-foot button:not([hidden])', nodes => nodes.map(n => Math.round(n.getBoundingClientRect().top)));
    assert.ok(row.length >= 2 && new Set(row).size === 1, `Back and Bring in share one row at 320px and the largest text (${row})`);
    // Choose three keeps its pair too
    await zlGo(page, '#list-' + (await stored(page)).lists[0].id, '#open .row');
    await page.evaluate(() => document.getElementById('focus-open').click()); await page.waitForSelector('#focus-pick-dialog[open]'); await page.waitForTimeout(400);
    const pair = await page.$$eval('#focus-pick-dialog .sheet-foot button', nodes => nodes.map(n => Math.round(n.getBoundingClientRect().top)));
    assert.equal(new Set(pair).size, 1, `Cancel and Start share a row (${pair})`);
  });
  const zlCountLines = async page => {
    const sizes = page.viewportSize().width > 900 ? ['m'] : ['m', 'xl'];
    for (const [theme, size] of THEMES.slice(0, 1).concat('gilt').flatMap(t => sizes.map(s => [t, s]))) {
      await zlTheme(page, { theme, size });
      for (const [i, what] of [[1, 'with an icon'], [0, 'without one']]) {
        await zlGo(page, '#list-' + zlIcons.lists[i].id, '#open .row');
        const at = await page.evaluate(() => {
          const left = node => { const r = document.createRange(); r.selectNodeContents(node); return r.getClientRects()[0].left; };
          const words = [...document.getElementById('count').childNodes].find(n => n.nodeType === 3 || n.nodeName === 'SPAN');
          return { title: Math.round(left(document.getElementById('title'))), count: Math.round(left(words)) };
        });
        assert.ok(Math.abs(at.title - at.count) <= 2, `${theme}, text ${size}, a list ${what}: its count starts where its name does (${JSON.stringify(at)})`);
      }
    }
  };
  await run('[z-looks] An open list\'s count lines up under its name, with an icon or without, at every text size (phone)', { ...devices['iPhone 13'], viewport: { width: 390, height: 844 }, fixture: zlIcons }, zlCountLines);
  await run('[z-looks] An open list\'s count lines up under its name (wide screen)', { viewport: { width: 1280, height: 800 }, fixture: zlIcons }, zlCountLines);
  await run('[z-looks] Warm pale rooms: reward rings in the accent, an evening toast, rosy chips; a finished card in a card style clears instead of draining', { ...devices['iPhone 13'], viewport: { width: 390, height: 844 }, fixture: rewardData({ open: 3, done: 4, stats: { swept: 2000 } }) }, async page => {
    const listId = (await stored(page)).lists[0].id;
    for (const theme of ['light', 'sunset']) {
      await zlTheme(page, { theme }); await zlGo(page, '#overview', '#lists .tile-row');
      await page.tap('#open-rewards'); await page.waitForSelector('#rewards-dialog[open]'); await page.waitForTimeout(900);
      const [ring, accent] = await page.evaluate(() => { const p = document.createElement('i'); p.style.color = 'var(--accent)'; document.getElementById('rewards-body').append(p); const a = getComputedStyle(p).color; p.remove(); return [getComputedStyle(document.querySelector('.rw-ring .ring-arc')).stroke, a]; });
      assert.equal(ring, accent, `${theme}: the ring is the theme's own accent, never the ink (black, or brown)`);
    }
    for (const theme of ['sunset', 'blossom']) {
      await zlTheme(page, { theme }); await zlGo(page, '#list-' + listId, '#open .row');
      await page.tap('#clear-done'); await page.waitForSelector('#toast:not([data-off])'); await page.waitForTimeout(400);
      const toast = await zlOklch(page, await page.evaluate(() => getComputedStyle(document.getElementById('toast')).backgroundColor));
      assert.ok(toast.l < 0.35 && toast.c >= 0.05 && toast.h > 270 && toast.h < 335, `${theme}: the toast is the room's evening, not a brown pill (${JSON.stringify(toast)})`);
      await page.keyboard.press('Control+z'); await page.waitForTimeout(600);
      // a date chip is washed in the same breath of red as the field above it; inside a card style, in that style's own ink
      const dueWash = () => page.evaluate(() => { const chip = Object.assign(document.createElement('button'), { className: 'due-chip' }); document.querySelector('#open .row .card').append(chip); const bg = getComputedStyle(chip).backgroundColor; chip.remove(); return bg; });
      const due = await zlOklch(page, await dueWash());
      assert.ok(due.c >= 0.1 && (due.h < 40 || due.h > 340), `${theme}: a date chip is rosy, not grey-taupe (${JSON.stringify(due)})`);
      await page.evaluate(() => { document.documentElement.dataset.cards = 'ocean'; });
      assert.ok((await zlOklch(page, await dueWash())).l > 0.9, `${theme}, ocean cards: a date chip is the card's own pale ink`);
      await page.evaluate(() => { document.documentElement.dataset.cards = 'list'; });
      await zlGo(page, '#overview', '#lists .tile-row');
      const pulse = await zlOklch(page, await page.evaluate(() => getComputedStyle(document.querySelector('.pulse-chip')).backgroundColor));
      assert.ok(pulse.c >= 0.1 && (pulse.h < 40 || pulse.h > 340), `${theme}: the Lists screen's chips are rosy, not tan (${JSON.stringify(pulse)})`);
      await page.tap('#open-settings'); await page.waitForSelector('#settings-dialog[open]'); await page.waitForTimeout(500);
      const chip = await zlOklch(page, await page.evaluate(() => getComputedStyle(document.querySelector('.pack-card')).backgroundColor));
      assert.ok(chip.c >= 0.1 && (chip.h < 40 || chip.h > 340), `${theme}: a chip's well is a breath of the room's red, not the warm ink (taupe) (${JSON.stringify(chip)})`);
      if (theme === 'sunset') {      // the room above a sheet (and a finale preview's stage) dims to dusk, not to khaki-brown
        const scrim = await zlOklch(page, await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--scrim')));
        const dim = await zlOklch(page, await bvPixel(page, 6, 30));
        assert.ok(scrim.h > 250 && scrim.h < 335 && scrim.c >= 0.08, `sunset: the scrim is dusk indigo (${JSON.stringify(scrim)})`);
        assert.ok(!(dim.c >= 0.025 && dim.h > 40 && dim.h < 120), `sunset: the room under the scrim is not khaki (${JSON.stringify(dim)})`);
      }
    }
    // card styles: a finished card goes pale on the light styles and deep on the dark ones, never drained of colour
    await zlTheme(page, { theme: 'jewel' }); await zlGo(page, '#list-' + listId, '#open .row');
    if (!(await page.isVisible('#done .row'))) { await page.tap('#done-toggle'); await page.waitForTimeout(500); }
    for (const style of ['candy', 'ocean', 'sunset', 'mint', 'neon', 'paper']) {
      await page.evaluate(style => { document.documentElement.dataset.cards = style; }, style); await page.waitForTimeout(150);
      assert.equal(await page.evaluate(() => getComputedStyle(document.querySelector('#done .row .card')).filter), 'none', `${style}: a finished card keeps its colours`);
      const seen = [];      // a spot on the open and the finished card clear of words and marks (left of the handle or bin)
      for (const sel of ['#open .row .card', '#done .row .card']) {
        const at = await page.evaluate(sel => { const card = document.querySelector(sel); card.scrollIntoView({ block: 'center' }); const r = card.getBoundingClientRect(); return [r.right - 70, r.top + 8]; }, sel);
        await page.waitForTimeout(100);
        seen.push(await zlOklch(page, await bvPixel(page, at[0], at[1])));
      }
      const lighter = !['ocean', 'neon'].includes(style);
      assert.ok(lighter ? seen[1].l > seen[0].l : seen[1].l <= seen[0].l + 0.01, `${style}: a finished card clears toward its ${lighter ? 'pale' : 'deep'} end (${JSON.stringify(seen)})`);
      if (style === 'sunset') assert.ok(seen[1].l > 0.85 && (seen[1].h < 60 || seen[1].h > 330), `sunset: a finished card is a pale peach, not khaki (${JSON.stringify(seen[1])})`);
    }
  });
  // Chips are full targets: the date chip on a task, and the streak and count chips on the Lists screen, even stacked.
  const zlDay = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const zlTargets = rewardData({ stats: { swept: 2000, days: Object.fromEntries(Array.from({ length: 9 }, (_, i) => [zlDay(new Date(Date.now() - (i + 1) * 864e5)), 2])) } });
  zlTargets.lists[0].tasks[0] = { ...zlTargets.lists[0].tasks[0], due: { date: zlDay(new Date()) } };
  const zlReach = (page, selector) => page.evaluate(selector => [...document.querySelectorAll(selector)].map(node => {
    node.scrollIntoView({ block: 'center' });
    const r = node.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2;
    const hits = y => { const e = document.elementFromPoint(cx, y); return !!e && (e === node || node.contains(e)); };
    let up = 0, down = 0; while (up < 40 && hits(cy - up - 1)) up++; while (down < 40 && hits(cy + down + 1)) down++;
    return { top: Math.round(r.top), reach: up + down + 1 };
  }), selector);
  await run('[z-looks] Chips are full 44px targets: a task\'s date, and the streak and count chips on the Lists screen even when they stack (320px, largest text)', { ...devices['iPhone SE'], viewport: { width: 320, height: 568 }, fixture: zlTargets }, async page => {
    await zlTheme(page, { size: 'xl' }); await zlGo(page, '#overview', '#lists .tile-row'); await page.waitForTimeout(500);
    const chips = await zlReach(page, '#pulse .pulse-chip.streak, #tally-chip');
    assert.equal(chips.length, 2, 'a streak chip and the count chip');
    assert.notEqual(chips[0].top, chips[1].top, `at this size they stack, one above the other (${JSON.stringify(chips)})`);
    for (const chip of chips) assert.ok(chip.reach >= 44, `each keeps a 44px target, not cut by the other (${JSON.stringify(chips)})`);
    await zlGo(page, '#list-' + zlTargets.lists[0].id, '#open .row .due-chip');
    const [due] = await zlReach(page, '#open .row .due-chip');
    assert.ok(due.reach >= 44, `a task's date chip is a 44px target, not a 36px one with the task's words above and below (${JSON.stringify(due)})`);
  });

  /* ---------- final pass: motion and sound, moment by moment ---------- */
  // The header's buttons as drawn the moment after `act`, and again once everything has settled, with every animation
  // and transition on the page slowed twentyfold (icons drawn through <use> fade where scripts cannot see them).
  const zmDockSettles = async (page, act) => {
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Animation.enable'); await cdp.send('Animation.setPlaybackRate', { playbackRate: 0.05 });
    await act();
    const box = await page.locator('#list-dock').boundingBox();
    const clip = { x: box.x, y: box.y, width: box.width, height: box.height };
    const first = await page.screenshot({ clip });
    await page.waitForTimeout(3200);
    const settled = await page.screenshot({ clip });
    await cdp.send('Animation.setPlaybackRate', { playbackRate: 1 }); await cdp.detach();
    return first.equals(settled);
  };
  await run('[z-motion] Reduce Motion: a list taking the screen is one clean cut; its buttons never wear the last list\'s ink (swipe, dot, tile)', { ...devices['iPhone 13'], reducedMotion: 'reduce' }, async page => {
    await page.tap('#title'); await page.waitForTimeout(300);
    // (Brain dump's lilac wears dark ink, Someday's teal white ink and Weekend's peach dark again)
    assert.ok(await zmDockSettles(page, async () => { await page.tap('#pager button:nth-child(3)'); await page.waitForTimeout(30); }), 'paged by a dot: the buttons are drawn in the new list\'s ink at once');
    assert.equal(await page.textContent('#title'), 'Someday');
    const head = await center(page, '#title');
    assert.ok(await zmDockSettles(page, () => finger(page, [{ x: 60, y: head.y + 40 }, { x: 330, y: head.y + 40 }], { steps: 8, rest: 30 })), 'paged by a swipe: the same');
    assert.equal(await page.textContent('#title'), 'Weekend', 'and it paged');
    await page.tap('#back'); await page.waitForTimeout(600);
    assert.ok(await zmDockSettles(page, async () => { await page.tap('#lists .tile-row:nth-child(3) .tile-open'); await page.waitForTimeout(30); }), 'opened from its tile: the same');
    assert.equal(await page.textContent('#title'), 'Someday');
  });
  await run('[z-motion] A theme, a Look, a surface or cards chosen under Fine-tune land in one piece: no ring or colour catches up after', { ...devices['iPhone 13'], fixture: bvLooks() }, async page => {
    await page.goto(base + '/#overview'); await page.waitForSelector('#lists .tile-row'); await page.waitForTimeout(400);
    await page.tap('#open-settings'); await page.waitForTimeout(700); await fineTune(page);
    const swap = async to => {
      const card = page.locator(to.startsWith('#') ? to : `#theme-choice input[value="${to}"]`);
      await card.scrollIntoViewIfNeeded(); await page.waitForTimeout(250);
      await card.tap({ force: true });
      const after = await page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(() => done({
        colours: document.getAnimations().filter(a => a instanceof CSSTransition && !/transform|opacity/.test(a.transitionProperty)).map(a => `${a.transitionProperty} on .${a.effect.target.className}`),
        look: [...document.querySelectorAll('#look-choice input:checked')].map(i => i.value).join(), theme: document.documentElement.dataset.theme,
      })))));
      await page.waitForTimeout(600);
      return after;
    };
    // (Jewel box is on: its theme, its cards and its surface; light leaves it, jewel comes back to it)
    for (const calmly of [false, true]) {
      await page.emulateMedia({ reducedMotion: calmly ? 'reduce' : 'no-preference' });
      for (const [to, look] of [['light', ''], ['gilt', ''], ['jewel', 'jewel']]) {
        assert.deepEqual(await swap(to), { colours: [], look, theme: to }, `${calmly ? 'Reduce Motion, ' : ''}to ${to}: no colour catches up after the change`);
      }
      // (Daylight is light, paper cards, solid; glass or list cards leave it, and Jewel box comes back)
      for (const [to, look, theme] of [['#look-daylight', 'daylight', 'light'], ['#surface-glass', '', 'light'], ['#surface-solid', 'daylight', 'light'], ['#cards-list', '', 'light'], ['#look-jewel', 'jewel', 'jewel']]) {
        assert.deepEqual(await swap(to), { colours: [], look, theme }, `${calmly ? 'Reduce Motion, ' : ''}${to}: no ring or colour catches up after the change`);
      }
    }
  });
  await run('[z-motion] A sheet closed from over Settings slides off in sight, its dimming lifting with it, and leaves as quietly as it came', devices['iPhone 13'], async page => {
    await page.goto(base + '/#overview'); await page.waitForSelector('#lists .tile-row'); await page.waitForTimeout(400);
    const leaving = id => page.evaluate(id => {
      const d = document.getElementById(id), scrim = document.querySelector('.sheet-scrim');
      return { lifted: d.matches(':popover-open'), top: Math.round(d.getBoundingClientRect().top), dimming: !!scrim?.matches(':popover-open'), settings: document.getElementById('settings-dialog').matches(':modal') };
    }, id);
    for (const [opener, id] of [['#bring-open', 'bring-dialog'], ['#open-trash', 'trash-dialog']]) {
      await page.tap('#open-settings'); await page.waitForTimeout(700);
      await page.locator(opener).scrollIntoViewIfNeeded(); await page.waitForTimeout(200);
      await cues(page);
      await page.locator(opener).tap(); await page.waitForTimeout(800);
      await page.tap(`#${id} [data-close]`); await page.waitForTimeout(50);
      const mid = await leaving(id);
      assert.ok(mid.lifted && mid.dimming && mid.settings, `${id}: on its way out it is drawn over Settings, its dimming with it (${JSON.stringify(mid)})`);
      assert.ok(mid.top < 600, `${id}: and it is still on its way down (${mid.top})`);
      await page.waitForTimeout(400);
      assert.deepEqual(await page.evaluate(() => [document.querySelectorAll('.sheet-scrim, [popover]:not(.look-veil)').length, document.querySelectorAll('dialog.leaving').length]), [0, 0], `${id}: once gone, nothing is left in the top layer`);
      assert.deepEqual(await cueNames(page), [], `${id}: opened from inside Settings in silence, it leaves in silence`);
      // a nested sheet closed and opened again part-way through leaving turns round where it is, and works
      await page.locator(opener).tap(); await page.waitForTimeout(700);
      await page.tap(`#${id} [data-close]`); await page.waitForTimeout(60);
      await page.evaluate(opener => document.querySelector(opener).click(), opener); await page.waitForTimeout(600);
      assert.deepEqual(await page.evaluate(id => { const d = document.getElementById(id); return [d.matches(':modal'), d.matches(':popover-open'), d.hasAttribute('popover'), d.classList.contains('leaving')]; }, id), [true, false, false, false], `${id}: opened again mid-exit, it is an ordinary open sheet`);
      await page.keyboard.press('Escape'); await page.waitForTimeout(500);
      await page.keyboard.press('Escape'); await page.waitForTimeout(500);
      assert.deepEqual(await cueNames(page), ['dismiss'], 'Settings itself still says goodbye');
      assert.equal(await page.evaluate(() => document.querySelectorAll('dialog[open]').length), 0);
    }
  });
  // From the moment Enter is pressed: how much of the place where the composer stood is covered, frame by frame
  // (the composer's copy closing up over the new row, and the new row itself).
  const zmComposed = page => page.evaluate(() => new Promise(done => {
    const frames = [], t0 = performance.now();
    const look = () => {
      const copy = document.querySelector('.row-copy'), row = [...document.querySelectorAll('#open .row:not(.draft)')].find(r => /Sample composed/.test(r.textContent));
      const seen = row ? Number(getComputedStyle(row).opacity) * Number(getComputedStyle(row.querySelector('.card')).opacity) : 0, over = copy ? Number(getComputedStyle(copy).opacity) : 0;
      frames.push(Math.round(100 * (1 - (1 - seen) * (1 - over))) / 100);
      if (performance.now() - t0 < 400) requestAnimationFrame(look); else done(frames);
    };
    document.querySelector('.draft-text').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
    requestAnimationFrame(look);
  }));
  const zmThree = { version: 2, lists: [{ id: 'c0000000-0000-4000-8000-0000000000e1', name: 'Sample today', color: 'marigold', rev: 1, tasks: [1, 2, 3].map(n => ({ id: `b0000000-0000-4000-8000-0000000000e${n}`, text: `Sample open task ${n}`, done: false, rev: 1 })) }] };
  for (const calmly of [false, true]) await run(`[z-motion] A task typed below the list or between two lands where it was typed: the composer closes up into it, never a blank frame${calmly ? ' (Reduce Motion: one cut)' : ''}`, { ...devices['iPhone 13'], fixture: zmThree, ...(calmly ? { reducedMotion: 'reduce' } : {}) }, async page => {
    await page.tap('#title'); await page.waitForTimeout(300);
    for (const where of ['below', 'between']) {
      if (where === 'below') { const last = await center(page, '#open .row:last-child'); await page.touchscreen.tap(200, last.box.y + last.box.height + 40); }
      else { await page.evaluate(() => document.querySelector('#open .row:nth-child(1) .text').focus()); await page.keyboard.press('+'); }
      await page.waitForSelector('#open .draft'); await page.waitForTimeout(400);
      await page.keyboard.type(`Sample composed ${where}`); await cues(page);
      const frames = await zmComposed(page);
      assert.ok(frames.every(f => f >= 0.7), `${where}: the place is never left bare (${frames})`);
      assert.ok(frames[0] >= 0.9, `${where}: the first frame shows the composer or the task, not an empty slot (${frames})`);
      if (calmly) assert.equal(await page.locator('.row-copy').count(), 0, 'with Reduce Motion the task simply takes the composer\'s place');
      await page.waitForTimeout(300);
      assert.deepEqual(await cueNames(page), ['add']);
      assert.equal(await page.locator('.row-copy').count(), 0, 'the copy is gone once the task has landed');
      const texts = await page.$$eval('#open .row .t', nodes => nodes.map(n => n.textContent));
      assert.equal(texts.filter(t => t === `Sample composed ${where}`).length, 1, `${where}: the task is in the list once`);
      if (where === 'between') assert.equal(texts.indexOf('Sample composed between'), 1, 'between the first two');
      await page.mouse.click(5, 5); await page.waitForTimeout(300);
    }
  });

  await run('[z-motion] A quick run on the top circle, three taps a second, ticks a task for every tap; a thumb\'s double tap still ticks one', { ...devices['iPhone 13'], fixture: { version: 2, lists: [{ id: 'c0000000-0000-4000-8000-0000000000e2', name: 'Sample run', color: 'teal', rev: 1, tasks: [1, 2, 3, 4, 5, 6].map(n => ({ id: `b0000000-0000-4000-8000-0000000000f${n}`, text: `Sample run task ${n}`, done: false, rev: 1 })) }] } }, async page => {
    await page.tap('#title'); await page.waitForTimeout(300); await cues(page);
    const { x, y } = await center(page, '#open .row:nth-child(1) .check'), cdp = await page.context().newCDPSession(page);
    const tap = async rest => { await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] }); await page.waitForTimeout(40); await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await page.waitForTimeout(rest); };
    for (let i = 0; i < 4; i++) await tap(265);           // (lift to land 265ms: a beat of a quick run, not a double tap's echo)
    await page.waitForTimeout(700);
    assert.deepEqual(await cueNames(page), ['done', 'done', 'done', 'done'], 'every beat of the run is heard');
    assert.equal(await page.locator('#done .row').count(), 4, 'and ticks its task');
    await tap(150); await tap(0); await page.waitForTimeout(900);      // a thumb's double tap
    assert.equal(await page.locator('#done .row').count(), 5, 'a double tap ticks one task');
    assert.deepEqual(await cueNames(page), ['done']);
    await cdp.detach();
  });

  // Back on a long list lets touches through to the Lists screen only once its rows have faded (so none of them is
  // restyled mid-fold). A tap that comes sooner is for the Lists screen, already on show: it opens the tile under the
  // finger, and never ticks, nor opens for editing, a task of the list folding away out of sight.
  await run('[z-final-a] Back on a 300-task list, then a tap at once: it opens the tile under it, never a hidden task of the list folding away', { ...devices['iPhone 13'], fixture: longListData() }, async page => {
    const SHORT = 'b0000000-0000-4000-8000-000000000302';
    await page.evaluate(() => { document.getElementById('scroller').scrollTop = 6000; }); await page.waitForTimeout(500);
    await page.tap('#back'); await page.waitForTimeout(900);
    const tile = await center(page, `#lists .tile-row[data-id="${SHORT}"] .tile-open`);
    const longTasks = () => page.evaluate(id => JSON.stringify(JSON.parse(localStorage.getItem('quiet-list-v1')).lists.find(l => l.id === id).tasks), LONG_LIST);
    const before = await longTasks();
    await page.evaluate(() => addEventListener('pointerdown', () => window.zDowns?.push(document.getElementById('list').className), true));
    for (const on of ['circle', 'words']) {
      await page.tap(`#lists .tile-row[data-id="${LONG_LIST}"] .tile-open`); await page.waitForTimeout(1200);
      await page.evaluate(() => { document.getElementById('scroller').scrollTop = 6000; }); await page.waitForTimeout(500);
      // the task drawn under the tile, at its circle or its words
      const aim = await page.evaluate(({ y, on }) => {
        const row = [...document.querySelectorAll('#open > .row')].find(r => { const b = r.getBoundingClientRect(); return b.top < y && b.bottom > y; });
        const part = row.querySelector(on === 'circle' ? '.check' : 'button.text').getBoundingClientRect();
        const x = on === 'circle' ? part.left + part.width / 2 : Math.max(200, part.left + 10);
        return { x, y, task: document.elementFromPoint(x, y)?.closest('.row')?.querySelector('.t')?.textContent };
      }, { y: tile.y, on });
      assert.ok(aim.task, `a task of the long list is under the tile's place (${on})`);
      await page.evaluate(() => { window.zDowns = []; });
      const back = await center(page, '#back'), cdp = await page.context().newCDPSession(page);
      const touch = (type, at) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: at ? [at] : [] });
      await touch('touchStart', back); await page.waitForTimeout(20); await touch('touchEnd');
      await touch('touchStart', { x: aim.x, y: aim.y }); await page.waitForTimeout(5); await touch('touchEnd');
      await cdp.detach(); await page.waitForTimeout(1200);
      const down = await page.evaluate(() => window.zDowns[1]);       // (as the second finger came down)
      assert.match(down, /folding/, `the tap came while the list was still folding away (${down})`);
      assert.doesNotMatch(down, /let-through/, `and before it had let touches through by itself (${down})`);
      assert.equal(await page.textContent('#title'), 'Short list 1', `the tap opens the tile under it (${on})`);
      assert.equal(await longTasks(), before, `"${aim.task}" is not ticked, nor changed in any way (${on})`);
      assert.equal(await page.locator('.card.editing').count(), 0, 'nothing is being edited');
      assert.equal(await page.isVisible('#toast'), false, 'and there is nothing to undo');
      assert.equal(await page.evaluate(() => document.activeElement?.closest('#list') ? 'list' : document.activeElement?.tagName), 'list', 'focus is in the list that opened');
      await page.tap('#back'); await page.waitForTimeout(900);
    }
  }, `/#list-${LONG_LIST}`);

  // An account whose lists are small but whose Recently deleted is large, and a browser list that fits beside those
  // lists: Copy brings it in, as Bring your lists would, and the server lets the oldest of Recently deleted go to make
  // room. (Only the lists themselves can leave no room: the [z-seams] scenario above.)
  const zfaId = n => `c0000000-0000-4000-8000-0000000001${n}`;
  const zfaBig = (n, name) => ({ id: zfaId(n), name, color: 'sage', rev: 1,
    tasks: Array.from({ length: 2000 }, (_, k) => ({ id: `b0000000-0000-4000-80${n}-${String(k).padStart(12, '0')}`, text: `sample errand with a longer description so that each task weighs about a line of text in the file ${k}`, done: false, rev: 1 })) });
  await run('[z-final-a] Copying a browser\'s list into an account whose Recently deleted is large: it is copied, as Bring your lists would bring it in', { ...devices['iPhone 13'], fixture: { version: 2, lists: [zfaBig(20, 'Sample from this browser')] } }, async page => {
    const api = async (path, body, cookie) => fetch(base + path, { method: body ? 'POST' : 'GET', headers: { 'content-type': 'application/json', 'x-quiet': '1', ...(cookie ? { cookie } : {}) }, body: body && JSON.stringify(body) });
    const password = 'lantern harbour quartz 41';
    const cookie = (await api('/api/signup', { username: 'sample-binful', password, setupCode: SETUP })).headers.getSetCookie()[0].split(';')[0];
    for (const n of [11, 12, 13]) {
      for (const op of [{ type: 'import_lists', lists: [zfaBig(n, `Sample old ${n}`)] }, { type: 'delete_list', listId: zfaId(n) }]) {
        const { results } = await (await api('/api/ops', { ops: [{ opId: crypto.randomUUID(), op }] }, cookie)).json();
        assert.equal(results[0].ok, true, `${op.type} ${n}`);
      }
    }
    const held = (await (await api('/api/state', null, cookie)).json()).doc;
    assert.ok(JSON.stringify({ ...held, trash: [] }).length < 1000 && JSON.stringify(held).length > 600_000, 'the account: small lists, a large Recently deleted');
    const local = await page.evaluate(() => localStorage.getItem('quiet-list-v1'));
    assert.ok(local.length > 300_000 && local.length + JSON.stringify(held).length > 900_000, 'the browser\'s list fits beside the account\'s lists, not beside all it has deleted');
    await page.evaluate(() => document.getElementById('open-settings').click()); await page.waitForTimeout(450);
    await page.evaluate(() => document.getElementById('account').scrollIntoView({ block: 'start' }));
    await page.fill('#login-name', 'sample-binful'); await page.fill('#login-password', password);
    await page.click('#login-submit');
    await page.waitForSelector('#migrate:not([hidden])'); await page.waitForTimeout(300);
    await page.click('#migrate-yes');
    assert.equal((await page.textContent('#settings-status')).replace(/[\u2068\u2069]/g, ''), 'Copied. The originals are still in this browser and return when you sign out.');
    await closeSettings(page);
    await waitFor(async () => /Synced to your account/.test(await page.textContent('#sync-line')), 'synced');
    const doc = (await (await api('/api/state', null, cookie)).json()).doc;
    assert.deepEqual(doc.lists.slice(1).map(l => [l.name, l.tasks.length]), [['Sample from this browser', 2000]], 'the account holds the list copied');
    assert.ok(doc.trash.length < held.trash.length && JSON.stringify(doc).length <= 900_000, `the oldest of Recently deleted made room (${held.trash.length} to ${doc.trash.length})`);
    await page.waitForTimeout(1000);
    assert.deepEqual((await titles(page)).slice(1), ['Sample from this browser'], 'and it stays on screen');
    assert.equal(await page.evaluate(() => localStorage.getItem('quiet-list-v1')), local, 'the browser\'s own list is untouched');
  });

  // Words typed in "New task here" are kept when their list is left, as an edit is: Back, or another list's pager dot,
  // adds them where they were typed (once, with no copy left over the screen arriving); an empty one simply closes.
  const zfaLists = { version: 2, lists: [
    { id: 'c0000000-0000-4000-8000-0000000000f1', name: 'Sample today', color: 'marigold', rev: 1, tasks: [1, 2, 3].map(n => ({ id: `b0000000-0000-4000-8000-0000000001f${n}`, text: `Sample open task ${n}`, done: false, rev: 1 })) },
    { id: 'c0000000-0000-4000-8000-0000000000f2', name: 'Sample errands', color: 'teal', rev: 1, tasks: [{ id: 'b0000000-0000-4000-8000-0000000002f1', text: 'Sample errand', done: false, rev: 1 }] }] };
  for (const calmly of [false, true]) await run(`[z-final-a] Words typed in "New task here" are kept when the list is left by Back or a pager dot${calmly ? ' (Reduce Motion)' : ''}`, { ...devices['iPhone 13'], fixture: zfaLists, ...(calmly ? { reducedMotion: 'reduce' } : {}) }, async page => {
    const [today, errands] = zfaLists.lists.map(l => l.id);
    const stored = () => page.evaluate(id => JSON.parse(localStorage.getItem('quiet-list-v1')).lists.find(l => l.id === id).tasks.map(t => t.text), today);
    const below = async () => { const last = await center(page, '#open .row:last-child'); await page.touchscreen.tap(200, last.box.y + last.box.height + 40); await page.waitForSelector('#open .draft'); await page.waitForTimeout(400); };
    // typed under the last task, then Back
    await below(); await page.keyboard.type('Sample kept below'); await cues(page);
    await page.tap('#back'); await page.waitForTimeout(1000);
    assert.equal(await page.getAttribute('#app', 'data-view'), 'home');
    assert.deepEqual(await cueNames(page), ['back'], 'kept quietly, as an edit is: Back is heard, not Add as well');
    assert.deepEqual(await stored(), ['Sample open task 1', 'Sample open task 2', 'Sample open task 3', 'Sample kept below'], 'Back keeps the task typed, once, where it was typed');
    assert.equal(await page.locator('.row-copy').count(), 0, 'and nothing of the composer is left over the Lists screen');
    assert.match(await page.textContent(`#lists .tile-row[data-id="${today}"] .tile-count`), /^4 open/, 'its tile counts it');
    await page.tap(`#lists .tile-row[data-id="${today}"] .tile-open`); await page.waitForTimeout(900);
    assert.deepEqual(await openTexts(page), ['Sample open task 1', 'Sample open task 2', 'Sample open task 3', 'Sample kept below'], 'and it is there when the list opens again');
    // typed between two (keyboard: + on a task), then another list's pager dot
    await page.evaluate(() => document.querySelector('#open .row:nth-child(1) .text').focus()); await page.keyboard.press('+');
    await page.waitForSelector('#open .draft'); await page.waitForTimeout(400);
    await page.keyboard.type('Sample kept between');
    await page.tap(`#pager button[data-id="${errands}"]`); await page.waitForTimeout(1000);
    assert.equal(await page.textContent('#title'), 'Sample errands');
    assert.deepEqual(await stored(), ['Sample open task 1', 'Sample kept between', 'Sample open task 2', 'Sample open task 3', 'Sample kept below'], 'a pager dot keeps it too, between the two');
    assert.equal(await page.locator('.row-copy').count(), 0);
    // an empty one simply closes
    await page.tap(`#pager button[data-id="${today}"]`); await page.waitForTimeout(1000);
    await below();
    await page.tap('#back'); await page.waitForTimeout(1000);
    assert.equal((await stored()).length, 5, 'an empty "New task here" adds nothing');
  });

  // [z-final-b] The owner's asks, met together as a daily user meets them on a phone.
  // "Swipe up to clear should appear consistently": what says "Release to sweep" (the accent pill, its sound and its
  // tick) sweeps when the finger lifts, at every everyday pace, steady all the way and lifted at once included. A
  // flick at the end still neither arms nor sweeps.
  const zfbPulls = async page => {
    await page.evaluate(() => {
      window.__push = []; window.__buzz = [];
      document.addEventListener('quiet:push', e => window.__push.push(e.detail.stage));
      navigator.vibrate = pattern => { window.__buzz.push(pattern); return true; };
    });
    const stages = () => page.evaluate(() => window.__push.splice(0));
    const buzzes = () => page.evaluate(() => window.__buzz.splice(0));
    const heard = async () => (await cues(page)).map(cue => cue.replace(':skipped', '')).filter(cue => /^(arm|sweep)$/.test(cue));
    const x = 195, low = page.viewportSize().height - 120;
    const toEnd = async () => { await page.evaluate(() => { const s = document.getElementById('scroller'); s.scrollTop = s.scrollHeight; }); await page.waitForTimeout(250); };
    await cues(page); await stages(); await buzzes();
    for (const [label, path, slowing] of [
      ['a steady 140px pull over half a second, lifted at once', [[0, 0], [500, 140]], false],
      ['a steady 160px pull over 400ms, lifted at once', [[0, 0], [400, 160]], false],
      ['a moderate 130px pull over 450ms, lifted at once', [[0, 0], [450, 130]], false],
      ['a brisk pull that eases, 200px in 300ms', [[0, 0], [300, 200]], true],
    ]) {
      await toEnd();
      await stroke(page, x, path.map(([at, by]) => [at, low - by]), { slowing });
      assert.deepEqual(await stages(), ['pull', 'armed', 'sweep'], `${label}: it arms and, let go, it sweeps`);
      assert.deepEqual(await heard(), ['arm', 'sweep'], `${label}: the arming tick, then the sweep`);
      assert.equal((await buzzes())[0], 6, `${label}: the phone's one tick as it armed`);
      assert.deepEqual(await doneCounts(page), [0, 3, 0, 0], `${label}: the done tasks are swept`);
      assert.match(await page.textContent('#toast-text'), /^Swept 6 done tasks$/);
      await page.tap('#toast-undo'); await page.waitForTimeout(500);
      assert.deepEqual(await doneCounts(page), [6, 3, 0, 0], `${label}: Undo`);
      await page.evaluate(() => { document.getElementById('toast').hidden = true; });
      await cues(page); await stages(); await buzzes();
    }
    await toEnd();
    await stroke(page, x, [[0, low], [150, low - 220]]);
    const flick = await stages();
    assert.ok(!flick.includes('armed') && !flick.includes('sweep'), `a flick at the end neither arms nor sweeps (${flick})`);
    assert.deepEqual(await heard(), [], 'and makes no sound');
    assert.deepEqual(await doneCounts(page), [6, 3, 0, 0]);
  };
  await run('[z-final-b] Pull up to sweep: every everyday pull that says "Release to sweep" sweeps, steady and lifted at once too; a flick never arms (iPhone 13)', { ...devices['iPhone 13'], fixture: gestureData() }, zfbPulls);
  await run('[z-final-b] Pull up to sweep at everyday paces (Pixel 7)', { ...devices['Pixel 7'], fixture: gestureData() }, zfbPulls);
  await run('[z-final-b] Pull up to sweep at everyday paces (iPhone 13, Reduce Motion)', { ...devices['iPhone 13'], reducedMotion: 'reduce', fixture: gestureData() }, zfbPulls);

  // Focus the app moves for its own reasons (Back to the list's tile; a task added, edited or a list renamed with the
  // phone keyboard's Enter) keeps the place for a screen reader but draws no ring for a finger, even straight after
  // launch, when nothing has been touched yet. A real Tab still rings, and with keys the same moves ring as before.
  const zfbFocus = page => page.evaluate(() => { const a = document.activeElement; return { on: a.matches('.tile-open') ? 'tile' : a.matches('button.text') ? 'task' : a.id || a.className, ring: a.matches(':focus-visible'), outline: getComputedStyle(a).outlineStyle }; });
  // (Where the browser cannot be told to leave a focus unringed, it still counts as focus-visible; the ring is held off by hand.)
  const zfbNoRing = async (page, on, label) => { const now = await zfbFocus(page); assert.deepEqual(page.untold ? { ...now, ring: false } : now, { on, ring: false, outline: 'none' }, label); };
  const zfbTouchFocus = async page => {
    await page.tap('#back'); await page.waitForTimeout(900);
    await zfbNoRing(page, 'tile', 'launched into a list, Back: the tile has the focus, with no ring');
    await page.tap('#lists .tile-row:nth-child(1) .tile-open'); await page.waitForTimeout(900);
    await page.tap('#thought'); await page.keyboard.type('Sample parcel to collect'); await page.keyboard.press('Enter'); await page.waitForTimeout(400);
    await page.tap('#back'); await page.waitForTimeout(900);
    await zfbNoRing(page, 'tile', 'a task added with Enter, then Back');
    await page.tap('#lists .tile-row:nth-child(2) .tile-open'); await page.waitForTimeout(900);
    assert.equal(await page.textContent('#title'), 'Sample short');
    const below = await page.locator('#done-wrap').boundingBox();
    await page.touchscreen.tap(195, Math.min(below.y + below.height + 50, page.viewportSize().height - 40)); await page.waitForSelector('#open .draft'); await page.waitForTimeout(400);
    await page.keyboard.type('Sample typed below'); await page.keyboard.press('Enter'); await page.waitForTimeout(600);
    assert.ok((await openTexts(page)).includes('Sample typed below'));
    await zfbNoRing(page, 'task', 'typed under the last task and added with Enter: the new task has the focus, with no ring');
    await page.tap('#open .row:nth-child(1) button.text'); await page.waitForTimeout(500);
    await page.keyboard.type(' today'); await page.keyboard.press('Enter'); await page.waitForTimeout(600);
    await zfbNoRing(page, 'task', 'a task edited and saved with Enter');
    await finger(page, [await center(page, '#title')], { hold: 700 });
    assert.equal(await page.locator('#title .rename-field').count(), 1);
    await page.keyboard.type('Sample short, renamed'); await page.keyboard.press('Enter'); await page.waitForTimeout(600);
    await zfbNoRing(page, 'title', 'a list renamed with Enter');
    await page.keyboard.press('Tab'); await page.waitForTimeout(200);
    assert.equal((await zfbFocus(page)).ring, true, 'a real Tab still shows where focus is');
  };
  await run('[z-final-b] No focus ring for a finger after Back, Enter in a field or a rename; a real Tab still rings (Pixel 7)', { ...devices['Pixel 7'], fixture: gestureData() }, zfbTouchFocus);
  await run('[z-final-b] No focus ring for a finger after Back, Enter in a field or a rename (iPhone 13)', { ...devices['iPhone 13'], fixture: gestureData() }, zfbTouchFocus);
  await run('[z-final-b] No focus ring for a finger, in a browser without the focusVisible option (the ring held off by hand until focus moves on)', { ...devices['iPhone 13'], fixture: gestureData() }, async page => {
    await page.context().addInitScript(() => { const focus = HTMLElement.prototype.focus; HTMLElement.prototype.focus = function (options) { return focus.call(this, options && { preventScroll: options.preventScroll }); }; });
    await page.reload(); await page.waitForSelector('#open .row'); await page.waitForTimeout(450);
    page.untold = true;
    await zfbTouchFocus(page);
    assert.equal(await page.locator('[data-no-ring]').count(), 0, 'and the mark goes once focus moves on');
  });
  await run('[z-final-b] With keys at phone size, Back and Enter in a field still ring where focus lands', { viewport: { width: 390, height: 844 }, fixture: gestureData() }, async page => {
    await page.focus('#back'); await page.keyboard.press('Enter'); await page.waitForTimeout(900);
    assert.deepEqual(await zfbFocus(page), { on: 'tile', ring: true, outline: 'solid' }, 'Back by keys: the tile rings');
    await page.keyboard.press('Enter'); await page.waitForTimeout(900);
    await page.click('#open .row:nth-child(1) button.text'); await page.waitForTimeout(500);
    await page.keyboard.type(' today'); await page.keyboard.press('Enter'); await page.waitForTimeout(600);
    assert.deepEqual(await zfbFocus(page), { on: 'task', ring: true, outline: 'solid' }, 'saved with a real Enter: the task rings');
  });

  // The toast is one solid pill when the look is Solid, and frosted as glass: a row passing under it never shows its
  // words, circle or grip through. Measured on screen: the toast with the rows under it, and with them hidden.
  await run('[z-final-b] The toast over a row: nothing of the row shows through, Solid or frosted glass, dark and pale themes', { ...devices['iPhone 13'], fixture: gestureData() }, async page => {
    for (const [theme, surface, glass] of [['jewel', 'solid', 55], ['jewel', 'glass', 100], ['blossom', 'solid', 55], ['blossom', 'glass', 100], ['light', 'solid', 55]]) {
      const look = `${theme}, ${surface}${surface === 'glass' ? ` ${glass}%` : ''}`;
      await page.evaluate(look => localStorage.setItem('quiet-list-ui', JSON.stringify({ ...JSON.parse(localStorage.getItem('quiet-list-ui') || '{}'), ...look })), { theme, surface, glass });
      await page.reload(); await page.waitForSelector('#open .row'); await page.waitForTimeout(600);
      await page.tap('#open .row:nth-child(8) button.text'); await page.waitForTimeout(400);
      await page.tap('.tool-star'); await page.waitForTimeout(700);
      const box = await page.locator('#toast').boundingBox();
      assert.ok(await page.evaluate(box => [...document.querySelectorAll('#open .row')].some(row => { const r = row.getBoundingClientRect(); return r.top < box.y + box.height - 14 && r.bottom > box.y + 14; }), box), `${look}: a row is under the toast`);
      const style = await page.evaluate(() => { const t = getComputedStyle(document.getElementById('toast')); return { frost: t.backdropFilter, opacity: +t.opacity }; });
      assert.equal(style.opacity, 1, `${look}: the toast has arrived`);
      assert.equal(style.frost === 'none', surface === 'solid', `${look}: frosted only as glass (${style.frost})`);
      const clip = { x: box.x + 14, y: box.y + 14, width: box.width - 28, height: box.height - 28 };
      const over = (await page.screenshot({ clip, scale: 'css' })).toString('base64');
      await page.evaluate(() => { document.getElementById('content').style.visibility = 'hidden'; }); await page.waitForTimeout(150);
      const bare = (await page.screenshot({ clip, scale: 'css' })).toString('base64');
      const through = await page.evaluate(async ([over, bare]) => {
        const load = async png => { const img = new Image(); img.src = 'data:image/png;base64,' + png; await img.decode();
          const ctx = document.createElement('canvas').getContext('2d', { willReadFrequently: true }); ctx.canvas.width = img.width; ctx.canvas.height = img.height; ctx.drawImage(img, 0, 0); return ctx.getImageData(0, 0, img.width, img.height).data; };
        const [a, b] = [await load(over), await load(bare)];
        let most = 0;
        for (let i = 0; i < a.length; i += 4) most = Math.max(most, Math.abs(a[i] - b[i]), Math.abs(a[i + 1] - b[i + 1]), Math.abs(a[i + 2] - b[i + 2]));
        return most;
      }, [over, bare]);
      assert.ok(through <= (surface === 'solid' ? 1 : 6), `${look}: the row under the toast shows through by ${through} (of 255)`);
      await page.evaluate(() => { document.getElementById('content').style.visibility = ''; });
      await page.tap('#toast-undo'); await page.waitForTimeout(400);
    }
  });

  if (!process.env.ONLY || /account|sync/i.test(process.env.ONLY)) await accountFlows();
  running.server.close(); previewServer.close();
  for (const r of results) console.log(r.join('  '));
  process.exit(results.some(r => r[0] === 'FAIL') ? 1 : 0);
})();
