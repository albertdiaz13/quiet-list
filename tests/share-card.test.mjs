// The clean-sweep share card: its words, and that it draws nothing it was not given.
import test from 'node:test';
import assert from 'node:assert/strict';
import { cardWords, drawCard, contrastOf, CARD_SIZE } from '../dist/share-card.js';

// A stand-in 2D context that writes down the words drawn and where, and accepts everything else.
function recorder() {
  const words = [], strokes = [];
  const gradient = { addColorStop() {} };
  const ctx = new Proxy({}, {
    get(target, name) {
      if (name in target) return target[name];
      if (name === 'fillText') return (text, x, y) => words.push({ text: String(text), x, y });
      if (name === 'stroke') return () => strokes.push(target.lineWidth);
      if (name === 'measureText') return text => ({ width: String(text).length * 28 });
      if (name === 'createRadialGradient' || name === 'createLinearGradient') return () => gradient;
      return () => {};
    },
    set(target, name, value) { target[name] = value; return true; },
  });
  return { ctx, words, strokes };
}
const COLOURS = { pale: false, bg: [17, 17, 17], ink: [255, 255, 255], muted: [204, 204, 204], line: [153, 204, 255], tile: [51, 102, 204], tile2: [34, 85, 187], onTile: [255, 255, 255], edge: [60, 60, 60] };

test('the words: a count, "task" or "tasks", the weekday and the name', () => {
  const words = cardWords(12, new Date(2026, 11, 17));
  assert.deepEqual([words.title, words.count, words.cleared, words.mark], ['All quiet.', '12', 'tasks cleared', 'Quiet List']);
  assert.equal(words.day, new Date(2026, 11, 17).toLocaleDateString(undefined, { weekday: 'long' }));
  assert.equal(cardWords(1).cleared, 'task cleared');
  assert.equal(cardWords(1240).count, (1240).toLocaleString());
});

test('the card draws exactly its five words, inside a 1080 x 1350 picture, in a dark and a pale room', () => {
  assert.deepEqual(CARD_SIZE, { width: 1080, height: 1350 });
  for (const pale of [false, true]) {
    const { ctx, words } = recorder();
    const given = cardWords(5, new Date(2026, 0, 5));
    drawCard(ctx, given, { ...COLOURS, pale });
    assert.deepEqual(words.map(w => w.text), [given.title, given.count, given.cleared, given.day, given.mark]);
    assert.ok(words.every(w => w.x > 0 && w.x < 1080 && w.y > 0 && w.y < 1350), 'every word on the card');
    assert.ok(words.every((w, i) => i < 2 || w.y >= words[i - 1].y), 'read from top to bottom');
  }
});

test('nothing about a list or a task can reach the card: it is only ever given these words', () => {
  const { ctx, words } = recorder();
  const given = { ...cardWords(3), list: 'Sample list name', task: 'Sample task text' };
  drawCard(ctx, given, COLOURS);
  assert.ok(!words.some(w => /Sample/.test(w.text)));
});

test('a pale room edges a list colour only when it is close to the room; the card always has its hairline', () => {
  const pale = { ...COLOURS, pale: true, bg: [250, 248, 245], ink: [30, 30, 40] };
  assert.equal(Math.round(contrastOf([255, 255, 255], [0, 0, 0])), 21);
  const edges = line => { const { ctx, strokes } = recorder(); drawCard(ctx, cardWords(3), { ...pale, line }); return strokes; };
  assert.deepEqual(edges([255, 185, 31]), [3, 20, 20, 20], 'a marigold line is drawn clean, under the hairline');
  assert.deepEqual(edges([228, 226, 232]), [3, 26, 20, 26, 20, 26, 20], 'a silver line gets its fine edge');
  const { ctx, strokes } = recorder(); drawCard(ctx, cardWords(3), { ...COLOURS, line: [228, 226, 232] });
  assert.deepEqual(strokes, [3, 20, 20, 20], 'a dark room needs none');
});

// tools/build-preview.mjs joins every module into one script, so two modules may not share a top-level name.
test('the single-file preview can join every module without a clash of names', async () => {
  const { readFileSync, writeFileSync, mkdtempSync, rmSync } = await import('node:fs');
  const { spawnSync } = await import('node:child_process');
  const { tmpdir } = await import('node:os');
  const build = readFileSync(new URL('../tools/build-preview.mjs', import.meta.url), 'utf8');
  const names = [...build.match(/const script = \[([^\]]*)\]/)[1].matchAll(/'([^']+)'/g)].map(m => m[1]);
  assert.ok(names.includes('share-card.js') && names.includes('haptics.js'));
  const joined = names.map(name => readFileSync(new URL(`../dist/${name}`, import.meta.url), 'utf8')
    .replace(/^import\s[\s\S]*?from\s+'[^']+';\n/gm, '').replace(/^export\s+/gm, '')).join('\n');
  const dir = mkdtempSync(`${tmpdir()}/preview-join-`), file = `${dir}/joined.mjs`;
  writeFileSync(file, joined);
  const check = spawnSync(process.execPath, ['--check', file], { encoding: 'utf8' });
  rmSync(dir, { recursive: true, force: true });
  assert.equal(check.status, 0, check.stderr);
});
