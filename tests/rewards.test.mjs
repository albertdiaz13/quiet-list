// The reward ladder: fixed totals of tasks cleared, in a fixed order, with nothing left to chance.
import test from 'node:test';
import assert from 'node:assert/strict';
import { REWARD_LADDER, REWARD_FREE, REWARD_KINDS, STAR_EVERY, isUnlocked, rungOf, nextReward, progressTo, earnedBetween, starsAt } from '../dist/rewards.js';
import { SOUND_PACKS } from '../dist/sound.js';
import { readFileSync } from 'node:fs';

test('fifteen rungs at the agreed totals, strictly rising, each reward on the ladder once', () => {
  assert.deepEqual(REWARD_LADDER.map(r => `${r.at} ${r.kind} ${r.id}`), [
    '5 finale fireworks', '15 sounds glass', '30 theme neon', '50 finale petals', '80 sounds wood', '120 theme aurora', '170 finale poppers',
    '230 theme deepsea', '300 sounds arcade', '400 finale stars', '520 theme blossom', '650 sounds hush', '800 theme moonstone',
    '1000 finale supernova', '1500 theme gilt']);
  assert.ok(REWARD_LADDER.every((r, i) => i === 0 || r.at > REWARD_LADDER[i - 1].at));
  assert.equal(new Set(REWARD_LADDER.map(r => r.kind + r.id)).size, 15);
  assert.ok(REWARD_LADDER.every(r => r.name && REWARD_KINDS[r.kind] && !REWARD_FREE[r.kind].includes(r.id)), 'named, of a known kind, and never also free');
  assert.equal(rungOf('theme', 'deepsea').at, 230);
  assert.equal(rungOf('finale', 'balloons'), null, 'Balloons is gone');
});

test('every theme and sound pack the app has is either free or on the ladder', () => {
  const app = readFileSync(new URL('../dist/app.js', import.meta.url), 'utf8');
  const themes = [...app.match(/const THEMES = (\[\[.*?\]\]);/)[1].matchAll(/\['([a-z]+)',/g)].map(m => m[1]);
  assert.equal(themes.length, 11);
  for (const id of themes) assert.ok(REWARD_FREE.theme.includes(id) || rungOf('theme', id), `theme ${id}`);
  for (const [id] of SOUND_PACKS) assert.ok(REWARD_FREE.sounds.includes(id) || rungOf('sounds', id), `sound pack ${id}`);
  for (const rung of REWARD_LADDER) {
    if (rung.kind === 'theme') assert.ok(themes.includes(rung.id), `the ladder's ${rung.id} is a real theme`);
    if (rung.kind === 'sounds') assert.ok(SOUND_PACKS.some(([id]) => id === rung.id), `the ladder's ${rung.id} is a real sound pack`);
  }
});

test('unlocked: free from the start, at its total, or kept from before on this device', () => {
  for (const id of ['jewel', 'noir', 'sunset', 'light', 'auto']) assert.equal(isUnlocked('theme', id, 0), true, id);
  assert.equal(isUnlocked('finale', 'confetti', 0), true);
  assert.equal(isUnlocked('sounds', 'classic', 0), true);
  assert.equal(isUnlocked('theme', 'deepsea', 229), false);
  assert.equal(isUnlocked('theme', 'deepsea', 230), true);
  assert.equal(isUnlocked('finale', 'fireworks', 4), false);
  assert.equal(isUnlocked('finale', 'fireworks', 5), true);
  assert.equal(isUnlocked('sounds', 'hush', 649), false);
  // what the device was using when thresholds arrived stays unlocked there, whatever the total
  const kept = { theme: 'aurora', finale: 'stars', sounds: 'wood' };
  assert.deepEqual([isUnlocked('theme', 'aurora', 0, kept), isUnlocked('finale', 'stars', 0, kept), isUnlocked('sounds', 'wood', 0, kept)], [true, true, true]);
  assert.equal(isUnlocked('theme', 'neon', 0, kept), false, 'only those, not their neighbours');
  assert.equal(isUnlocked('finale', 'wood', 1e6, kept), false, 'a kind is not interchangeable');
  // unknown names are never unlocked, however high the total
  assert.equal(isUnlocked('finale', 'balloons', 1e6), false);
  assert.equal(isUnlocked('theme', 'nonsense', 1e6), false);
  assert.equal(isUnlocked('mystery', 'jewel', 1e6), false);
});

test('next reward and progress: the stretch from the last rung to the next', () => {
  assert.equal(nextReward(0).id, 'fireworks');
  assert.equal(nextReward(4).id, 'fireworks');
  assert.equal(nextReward(5).id, 'glass', 'reaching a rung makes the following one next');
  assert.deepEqual(progressTo(0), { next: REWARD_LADDER[0], from: 0, left: 5, share: 0 });
  assert.deepEqual(progressTo(137), { next: rungOf('finale', 'poppers'), from: 120, left: 33, share: 17 / 50 });
  assert.equal(progressTo(170).share, 0, 'a fresh stretch begins at a rung');
  assert.equal(progressTo(1499).left, 1);
});

test('past the last rung the count goes on: a gold star for every further 500', () => {
  assert.equal(STAR_EVERY, 500);
  assert.deepEqual([0, 1499, 1500, 1999, 2000, 2499, 2500, 10_000].map(starsAt), [0, 0, 0, 0, 1, 1, 2, 17]);
  assert.deepEqual(nextReward(1500), { at: 2000, kind: 'star', id: 'star', name: 'the next star' });
  assert.equal(nextReward(2000).at, 2500);
  assert.deepEqual(progressTo(1750), { next: nextReward(1750), from: 1500, left: 250, share: 0.5 });
  assert.equal(progressTo(2137).left, 363);
  assert.deepEqual(earnedBetween(1400, 9000).map(r => r.id), ['gilt'], 'stars are counted, not unlocked: no rung past the last');
});

test('the rungs one sweep crossed, in order', () => {
  assert.deepEqual(earnedBetween(0, 4), []);
  assert.deepEqual(earnedBetween(3, 5).map(r => r.id), ['fireworks']);
  assert.deepEqual(earnedBetween(5, 14), [], 'a rung already reached is not earned again');
  assert.deepEqual(earnedBetween(0, 35).map(r => r.id), ['fireworks', 'glass', 'neon'], 'a first big sweep can cross several');
  assert.deepEqual(earnedBetween(45, 45), []);
  assert.deepEqual(earnedBetween(50, 40), [], 'going backwards (an undo) earns nothing');
});
