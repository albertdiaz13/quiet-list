// The clean-sweep share card: its words, and that it draws nothing it was not given.
import test from 'node:test';
import assert from 'node:assert/strict';
import { cardWords, drawCard, CARD_SIZE } from '../dist/share-card.js';

// A stand-in 2D context that writes down the words drawn and where, and accepts everything else.
function recorder() {
  const words = [];
  const gradient = { addColorStop() {} };
  const ctx = new Proxy({}, {
    get(target, name) {
      if (name in target) return target[name];
      if (name === 'fillText') return (text, x, y) => words.push({ text: String(text), x, y });
      if (name === 'measureText') return text => ({ width: String(text).length * 28 });
      if (name === 'createRadialGradient' || name === 'createLinearGradient') return () => gradient;
      return () => {};
    },
    set(target, name, value) { target[name] = value; return true; },
  });
  return { ctx, words };
}
const COLOURS = { pale: false, bg: [17, 17, 17], ink: [255, 255, 255], muted: [204, 204, 204], line: [153, 204, 255], tile: [51, 102, 204], tile2: [34, 85, 187], onTile: [255, 255, 255] };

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
