// The haptics module: named knocks, the switch, the native shell's hook, and never breaking a gesture.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHaptics, HAPTIC_NAMES } from '../dist/haptics.js';

// A stand-in browser: a phone whose vibrate calls are written down, with a touch-first pointer.
function phone({ vibrate = true, coarse = true, native = null } = {}) {
  const felt = [];
  globalThis.window = globalThis;
  Object.defineProperty(globalThis, 'navigator', { value: vibrate ? { vibrate: pattern => { felt.push(pattern); return true; } } : {}, configurable: true });
  globalThis.matchMedia = query => ({ matches: query === '(pointer: coarse)' ? coarse : false });
  if (native) globalThis.QuietNative = native; else delete globalThis.QuietNative;
  return felt;
}

test('the five gesture names from the brief exist, plus the two moments', () => {
  assert.deepEqual(HAPTIC_NAMES, ['tick', 'arm', 'success', 'sweep', 'warn', 'cleansweep', 'unlock']);
});

test('each name is one short vibration pattern; unknown names do nothing', () => {
  const felt = phone(), haptics = createHaptics();
  for (const name of HAPTIC_NAMES) haptics.play(name);
  haptics.play('buzz'); haptics.play(12);
  assert.deepEqual(felt, [6, 10, 12, 22, [8, 40, 8], [14, 70, 14, 70, 34], [12, 60, 24]]);
  const total = pattern => [].concat(pattern).reduce((a, b) => a + b, 0);
  assert.ok(felt.every(pattern => total(pattern) <= 220), 'a knock, never a buzz');
});

test('switched off it is silent, and switched on again it answers', () => {
  const felt = phone(), haptics = createHaptics({ enabled: false });
  haptics.play('success');
  assert.deepEqual(felt, []);
  assert.equal(haptics.enabled, false);
  haptics.setEnabled(true);
  haptics.play('success');
  assert.deepEqual(felt, [12]);
});

test('a native shell is asked by name instead of the browser', () => {
  const asked = [], felt = phone({ vibrate: false, native: { haptic: name => asked.push(name) } }), haptics = createHaptics();
  haptics.play('arm'); haptics.play('warn');
  assert.deepEqual(asked, ['arm', 'warn']);
  assert.deepEqual(felt, []);
  assert.equal(haptics.available, true, 'the switch is offered in the shell, though its web view cannot vibrate');
  haptics.setEnabled(false); haptics.play('tick');
  assert.deepEqual(asked, ['arm', 'warn'], 'the switch holds for the shell too');
});

test('the switch is offered only where something can be felt', () => {
  phone({ vibrate: false });
  assert.equal(createHaptics().available, false, 'an iPhone browser: no vibration');
  phone({ coarse: false });
  assert.equal(createHaptics().available, false, 'a desktop browser that has navigator.vibrate but nothing to shake');
  phone();
  assert.equal(createHaptics().available, true, 'an Android phone');
});

test('a missing or refusing engine never throws into the gesture', () => {
  phone({ vibrate: false });
  assert.doesNotThrow(() => createHaptics().play('tick'));
  Object.defineProperty(globalThis, 'navigator', { value: { vibrate: () => { throw new Error('blocked'); } }, configurable: true });
  assert.doesNotThrow(() => createHaptics().play('sweep'));
  phone({ native: { haptic: () => { throw new Error('no plugin'); } } });
  assert.doesNotThrow(() => createHaptics().play('success'));
});
