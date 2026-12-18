// The signed-out store shared by several tabs of one browser: the short log of changes that lets an Undo in one tab
// replay what the others did, and what that log must never keep.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createLocalStore, trimLog } from '../dist/store.js';
import { sample } from '../dist/model.js';

const memoryStorage = () => {
  const memory = new Map();
  return { memory, getItem: key => (memory.has(key) ? memory.get(key) : null), setItem: (key, value) => { memory.set(key, String(value)); }, removeItem: key => { memory.delete(key); } };
};
const add = text => ({ type: 'add_item', listId: 'l', id: text, text });

test('the change log: Undo replays the other tab, but nothing deleted for good or whole lists stay in it', () => {
  const storage = memoryStorage();
  const a = createLocalStore(storage, 'q'), b = createLocalStore(storage, 'q');
  const doc = sample();
  a.load(); b.load();
  a.save(doc, [add('Mine')]);
  const mark = a.mark();
  a.save(doc, [{ type: 'delete_item', listId: 'l', itemId: 'Mine' }]);
  b.save(doc, [add('Private: call the clinic')]);
  assert.deepEqual(a.othersSince(mark), [add('Private: call the clinic')], 'an Undo in tab A replays what tab B added');
  // tab B empties Recently deleted: the text goes from the log, and tab A's Undo knows it cannot replay B
  b.save(doc, [{ type: 'empty_trash' }]);
  assert.ok(!storage.memory.get('q-log').includes('Private'), 'nothing deleted for good is left in the log');
  assert.equal(a.othersSince(mark), null, 'an Undo begun before cannot put back a copy from before it');
  // a change that carries whole lists is never written into the log, and does not stop this tab's own Undo
  const own = a.mark();
  a.save(doc, [{ type: 'replace_all', doc }]);
  assert.ok(storage.memory.get('q-log').length < 200, 'the replacing lists are not in the log');
  assert.deepEqual(a.othersSince(own), [], 'Undo of this tab\'s own replace still works');
  // tasks brought in to the end of a list are whole lists' worth too: not kept, and this tab's own Undo of them still works
  const before = a.mark();
  const tasks = Array.from({ length: 2000 }, (_, i) => ({ id: 'i' + i, text: 'Sample task brought in from another app, number ' + i, done: false }));
  a.save(doc, [{ type: 'import_tasks', listId: 'l', tasks }]);
  assert.ok(storage.memory.get('q-log').length < 300, `the tasks brought in are not in the log (${storage.memory.get('q-log').length} characters)`);
  assert.deepEqual(a.othersSince(before), [], 'Undo of this tab\'s own import still works');
  // and tab B's import stops an Undo in tab A that would need it, rather than replaying around it
  const mine = a.mark();
  b.save(doc, [{ type: 'import_tasks', listId: 'l', tasks: tasks.slice(0, 3) }]);
  assert.equal(a.othersSince(mine), null);
});

test('the change log forgets what is older than ten minutes, and keeps at most a hundred changes', () => {
  const now = 1_000_000_000;
  const log = [{ seq: 1, tab: 'b', at: now - 11 * 60_000, op: add('Old secret') }, { seq: 2, tab: 'a', at: now - 60_000, op: add('Recent') }];
  const trimmed = trimLog(log, now);
  assert.ok(!JSON.stringify(trimmed).includes('Old secret'));
  assert.deepEqual(trimmed[0].cut, { b: 1 }, 'a cut entry says whose changes have gone, and up to where');
  assert.equal(trimmed[1].op.text, 'Recent');
  const many = Array.from({ length: 150 }, (_, i) => ({ seq: i + 1, tab: 'a', at: now, op: add('t' + i) }));
  const kept = trimLog(many, now);
  assert.equal(kept.filter(entry => entry.op).length, 100);
  assert.deepEqual(kept[0].cut, { a: 50 });
  assert.deepEqual(trimLog(kept, now), kept.map(entry => (entry.cut ? { ...entry, at: now } : entry)), 'trimming again changes nothing');
});
