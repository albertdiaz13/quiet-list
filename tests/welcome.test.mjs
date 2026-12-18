// The first run: the "Start here" list, and the examples offered once it is swept clean.
import test from 'node:test';
import assert from 'node:assert/strict';
import { welcome, WELCOME, example, sample, validate, applyOp, sweptOf, cleanSweepsOf } from '../dist/model.js';
import { earnedBetween, REWARD_LADDER } from '../dist/rewards.js';

test('Start here is one list of five open tasks, in the order they teach', () => {
  const doc = welcome();
  assert.equal(doc.lists.length, 1);
  assert.equal(doc.lists[0].name, 'Start here');
  assert.deepEqual(doc.lists[0].tasks.map(t => t.text), [
    'Swipe me right to finish', 'Tap + or pull down to add your own', 'Hold and drag to reorder',
    'Swipe me left for more', 'All done? Pull up from the bottom to sweep']);
  assert.ok(doc.lists[0].tasks.every(t => !t.done));
  assert.deepEqual(WELCOME.map(([kind]) => kind), ['right', 'add', 'drag', 'left', 'sweep']);
  assert.equal(sweptOf(doc), 0, 'a first run starts at nothing cleared');
  assert.doesNotThrow(() => validate(structuredClone(doc)));
});

test('with a mouse, Start here teaches in a mouse\'s words, with the same ids kept', () => {
  const touch = welcome(), ids = { list: touch.lists[0].id, ...Object.fromEntries(WELCOME.map(([kind], i) => [kind, touch.lists[0].tasks[i].id])) };
  const mouse = welcome(ids, { touch: false });
  assert.deepEqual(mouse.lists[0].tasks.map(t => t.text), [
    'Drag me right to finish', 'Type above or press N to add your own', 'Drag my handle to reorder',
    'Drag me left for more', 'All done? Press Sweep clean']);
  assert.deepEqual(mouse.lists[0].tasks.map(t => t.id), touch.lists[0].tasks.map(t => t.id));
});

test('planted again with the same ids, it is the same document (an untouched Start here is not stored)', () => {
  const first = welcome();
  const ids = { list: first.lists[0].id, ...Object.fromEntries(WELCOME.map(([kind], i) => [kind, first.lists[0].tasks[i].id])) };
  assert.deepEqual(welcome(ids), first);
  assert.notEqual(welcome().lists[0].id, first.lists[0].id, 'and a fresh one has fresh ids');
});

test('the five swept together are the first clean sweep and reach the first reward, Fireworks', () => {
  const doc = welcome(), list = doc.lists[0];
  for (const task of list.tasks) applyOp(doc, { type: 'update_item', listId: list.id, itemId: task.id, done: true });
  const before = sweptOf(doc);
  // as the app sends a sweep: counted, then cleared, in one batch
  applyOp(doc, { type: 'award_sweep', listId: list.id });
  applyOp(doc, { type: 'clear_done', listId: list.id });
  assert.equal(sweptOf(doc), 5);
  assert.equal(cleanSweepsOf(doc), 1);
  assert.deepEqual(earnedBetween(before, sweptOf(doc)).map(r => r.id), ['fireworks']);
  assert.equal(REWARD_LADDER[0].at, 5, 'the first rung is exactly five: no fewer tasks would reach it');
});

test('swept in two goes (four, then the last), the clean sweep still lands on Fireworks', () => {
  const doc = welcome(), list = doc.lists[0];
  const finish = task => applyOp(doc, { type: 'update_item', listId: list.id, itemId: task.id, done: true });
  const sweepNow = () => { applyOp(doc, { type: 'award_sweep', listId: list.id }); applyOp(doc, { type: 'clear_done', listId: list.id }); };
  list.tasks.slice(0, 4).forEach(finish);
  sweepNow();
  assert.equal(sweptOf(doc), 4);
  assert.equal(cleanSweepsOf(doc), 0, 'one left open: not clean');
  finish(list.tasks[0]);
  sweepNow();
  assert.deepEqual(earnedBetween(4, sweptOf(doc)).map(r => r.id), ['fireworks']);
  assert.equal(cleanSweepsOf(doc), 1);
});

test('the example is the sample lists that have tasks, and can be added beside Start here', () => {
  const lists = example();
  assert.deepEqual(lists.map(l => l.name), sample().lists.filter(l => l.tasks.length).map(l => l.name));
  assert.ok(lists.length >= 2 && lists.length <= 3);
  const doc = welcome();
  applyOp(doc, { type: 'import_lists', lists });
  assert.deepEqual(doc.lists.map(l => l.name), ['Start here', ...lists.map(l => l.name)]);
  assert.equal(sweptOf(doc), 0, 'examples bring no tasks cleared');
});
