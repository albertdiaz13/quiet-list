import test from 'node:test';
import assert from 'node:assert/strict';
import {
  initial, sample, validate, createList, updateList, deleteList, moveList,
  addTask, updateTask, deleteTask, moveTask, clearDone, SCHEMA_VERSION,
} from '../dist/model.js';

const texts = list => list.tasks.map(t => t.text);

// ---- the five tests the prototype shipped with, unchanged in what they assert ----
test('empty spaces and stable schema', () => {
  const s = initial();
  assert.equal(s.lists.length, 3);
  assert.equal(validate(s), s);
  assert.ok(s.lists.every(l => l.tasks.length === 0));
});
test('create, read, edit, complete and reopen task', () => {
  const s = initial();
  const l = createList(s, ' Work ');
  const t = addTask(l, ' Test a tiny idea ');
  assert.equal(t.text, 'Test a tiny idea');
  updateTask(l, t.id, { text: 'Try one thing', done: true });
  assert.equal(t.text, 'Try one thing');
  assert.equal(t.done, true);
  updateTask(l, t.id, { done: false });
  assert.equal(t.done, false);
  assert.deepEqual(validate(JSON.parse(JSON.stringify(s))), s);
});
test('blank and oversized inputs rejected without mutation', () => {
  const s = initial(), l = s.lists[0];
  assert.throws(() => createList(s, ' '));
  assert.throws(() => addTask(l, ' '));
  assert.throws(() => addTask(l, 'a'.repeat(2001)));
  assert.equal(l.tasks.length, 0);
  const t = addTask(l, 'Keep me');
  assert.throws(() => updateTask(l, t.id, { text: '' }));
  assert.equal(t.text, 'Keep me');
});
test('backup validates structure and rejects duplicate IDs', () => {
  assert.throws(() => validate({ version: 1, lists: [] }));
  const s = initial();
  addTask(s.lists[0], 'Hello');
  s.lists.push(structuredClone(s.lists[0]));
  assert.throws(() => validate(s));
});
test('text is retained literally, not interpreted as HTML', () => {
  const s = initial();
  const t = addTask(s.lists[0], '<img src=x onerror=alert(1)>');
  assert.equal(t.text, '<img src=x onerror=alert(1)>');
  assert.equal(validate(s), s);
});

// ---- new behaviour ----
test('version 1 backups upgrade in place', () => {
  const v1 = { version: 1, lists: [{ id: 'a', name: 'Old', color: 'lavender', tasks: [{ id: 'b', text: 'Kept', done: true }] }] };
  const s = validate(v1);
  assert.equal(s.version, SCHEMA_VERSION);
  assert.equal(s.lists[0].rev, 1);
  assert.deepEqual(s.lists[0].tasks[0], { id: 'b', text: 'Kept', done: true, rev: 1 });
});
test('validate rejects malformed records and repairs cosmetic fields', () => {
  const base = () => ({ version: 2, lists: [{ id: 'a', name: 'L', color: 'neon', rev: -3, tasks: [] }] });
  const fixed = validate(base());
  assert.equal(fixed.lists[0].color, 'lavender');
  assert.equal(fixed.lists[0].rev, 1);
  for (const bad of [null, 'x', { version: 3, lists: [] }, { version: 2, lists: [null] },
    { version: 2, lists: [{ id: '', name: 'L', tasks: [] }] },
    { version: 2, lists: [{ id: 'a', name: 'L', tasks: [null] }] },
    { version: 2, lists: [{ id: 'a', name: 'L', tasks: [{ id: 'b', text: 'x', done: 'yes' }] }] },
    { version: 2, lists: [{ id: 'a', name: 'L', tasks: [{ id: 'a', text: 'x', done: false }] }] }]) {
    assert.throws(() => validate(bad));
  }
});
test('new thoughts can land on top; revisions count edits', () => {
  const s = initial(), l = s.lists[0];
  addTask(l, 'first');
  const t = addTask(l, 'second', { top: true });
  assert.deepEqual(texts(l), ['second', 'first']);
  assert.equal(t.rev, 1);
  updateTask(l, t.id, { done: true });
  updateTask(l, t.id, { text: 'second!' });
  assert.equal(t.rev, 3);
});
test('reorder relative to a neighbour, or to the end', () => {
  const s = initial(), l = s.lists[0];
  const [a, b, c] = ['a', 'b', 'c'].map(x => addTask(l, x));
  moveTask(l, c.id, a.id); assert.deepEqual(texts(l), ['c', 'a', 'b']);
  moveTask(l, c.id, null); assert.deepEqual(texts(l), ['a', 'b', 'c']);
  moveTask(l, a.id, c.id); assert.deepEqual(texts(l), ['b', 'a', 'c']);
  moveTask(l, a.id, a.id); assert.deepEqual(texts(l), ['b', 'a', 'c']);
  assert.throws(() => moveTask(l, a.id, 'nope'));
  assert.throws(() => moveTask(l, 'nope', a.id));
  assert.deepEqual(texts(l), ['b', 'a', 'c']);
  assert.equal(b.rev, 1);
});
test('delete and clear done', () => {
  const s = initial(), l = s.lists[0];
  const a = addTask(l, 'a'), b = addTask(l, 'b'), c = addTask(l, 'c');
  updateTask(l, a.id, { done: true }); updateTask(l, c.id, { done: true });
  assert.equal(deleteTask(l, c.id), c);
  assert.throws(() => deleteTask(l, c.id));
  assert.equal(clearDone(l), 1);
  assert.deepEqual(texts(l), ['b']);
  assert.equal(b.done, false);
});
test('lists: rename, recolour, reorder, delete, never zero', () => {
  const s = initial();
  const [x, y, z] = s.lists;
  updateList(s, x.id, { name: '  Renamed ', color: 'teal' });
  assert.equal(x.name, 'Renamed'); assert.equal(x.color, 'teal'); assert.equal(x.rev, 2);
  assert.throws(() => updateList(s, x.id, { name: ' ' }));
  assert.throws(() => updateList(s, x.id, { name: 'ok', color: 'neon' }));
  assert.equal(x.name, 'Renamed');
  moveList(s, z.id, x.id);
  assert.deepEqual(s.lists.map(l => l.id), [z.id, x.id, y.id]);
  deleteList(s, y.id); deleteList(s, z.id);
  assert.throws(() => deleteList(s, x.id));
  assert.throws(() => deleteList(s, 'nope'));
  assert.equal(s.lists.length, 1);
  assert.equal(createList(s, 'New', 'neon').color, 'lavender');
});
test('sample data is valid, undated and includes an empty list', () => {
  const s = sample();
  assert.equal(validate(s), s);
  assert.ok(s.lists.some(l => l.tasks.length === 0));
  assert.ok(s.lists.some(l => l.tasks.some(t => t.done)));
  const keys = new Set(s.lists.flatMap(l => [...Object.keys(l), ...l.tasks.flatMap(t => Object.keys(t))]));
  assert.deepEqual([...keys].sort(), ['color', 'done', 'id', 'name', 'rev', 'tasks', 'text']);
});

// ---- insert at a position, move between lists, recently deleted, cleared-list tally ----
import { applyOp, trashOf, clearedOf, TRASH_DAYS } from '../dist/model.js';
const DAY = 86400000;
const ids = n => Array.from({ length: n }, () => crypto.randomUUID());

test('insert a task or a list at a chosen place; a vanished neighbour is not fatal', () => {
  const s = initial(), l = s.lists[0];
  const [a, b, c, d] = ids(4);
  applyOp(s, { type: 'add_item', listId: l.id, id: a, text: 'a' });
  applyOp(s, { type: 'add_item', listId: l.id, id: b, text: 'b' });
  applyOp(s, { type: 'add_item', listId: l.id, id: c, text: 'between', beforeId: b });
  assert.deepEqual(texts(l), ['a', 'between', 'b']);
  applyOp(s, { type: 'add_item', listId: l.id, id: d, text: 'orphan', beforeId: 'gone' });
  assert.deepEqual(texts(l), ['a', 'between', 'b', 'orphan']);
  applyOp(s, { type: 'add_item', listId: l.id, id: c, text: 'again', beforeId: a });   // same id re-sent
  assert.equal(l.tasks.length, 4);
  const [x] = ids(1);
  applyOp(s, { type: 'add_list', id: x, name: 'Squeezed in', color: 'sky', beforeId: s.lists[1].id });
  assert.deepEqual(s.lists.map(q => q.name), ['Everything on my mind', 'Squeezed in', 'Home & me', 'Ideas for later']);
  assert.equal(validate(s), s);
});

test('move a task to another list', () => {
  const s = initial(), [from, to] = s.lists;
  const [a] = ids(1);
  applyOp(s, { type: 'add_item', listId: from.id, id: a, text: 'travels' });
  applyOp(s, { type: 'add_item', listId: to.id, id: crypto.randomUUID(), text: 'resident' });
  applyOp(s, { type: 'transfer_item', listId: from.id, itemId: a, toListId: to.id });
  assert.deepEqual(texts(from), []);
  assert.deepEqual(texts(to), ['travels', 'resident']);
  assert.throws(() => applyOp(s, { type: 'transfer_item', listId: from.id, itemId: a, toListId: to.id }));
  assert.throws(() => applyOp(s, { type: 'transfer_item', listId: to.id, itemId: a, toListId: 'nope' }));
  assert.deepEqual(texts(to), ['travels', 'resident']);
});

test('deleted tasks and lists wait in Recently deleted, can be restored, and expire', () => {
  const s = initial(), l = s.lists[0], now = 400 * DAY;
  const [a, b, c] = ids(3);
  for (const [i, t] of [[a, 'one'], [b, 'two'], [c, 'three']]) applyOp(s, { type: 'add_item', listId: l.id, id: i, text: t }, now);
  applyOp(s, { type: 'delete_item', listId: l.id, itemId: a }, now);
  assert.deepEqual(trashOf(s).map(e => [e.kind, e.task.text, e.listName]), [['task', 'one', 'Everything on my mind']]);
  applyOp(s, { type: 'update_item', listId: l.id, itemId: b, done: true }, now);
  applyOp(s, { type: 'clear_done', listId: l.id }, now + DAY);
  assert.deepEqual(trashOf(s).map(e => e.task.text), ['two', 'one']);
  // restore a task: back in its list, gone from the bin; restoring twice is harmless
  const entry = trashOf(s)[1];
  applyOp(s, { type: 'restore_trash', trashId: entry.id }, now + DAY);
  applyOp(s, { type: 'restore_trash', trashId: entry.id }, now + DAY);
  assert.deepEqual(texts(l), ['one', 'three']);
  assert.equal(trashOf(s).length, 1);
  // a whole list goes in with its tasks and comes back with them
  applyOp(s, { type: 'delete_list', listId: l.id }, now + 2 * DAY);
  assert.equal(s.lists.length, 2);
  const binned = trashOf(s)[0];
  assert.deepEqual([binned.kind, binned.list.name, binned.list.tasks.length], ['list', 'Everything on my mind', 2]);
  applyOp(s, { type: 'restore_trash', trashId: binned.id }, now + 2 * DAY);
  assert.deepEqual(texts(s.lists.at(-1)), ['one', 'three']);
  // a task whose list no longer exists is restored into the first list
  applyOp(s, { type: 'delete_list', listId: s.lists.at(-1).id }, now + 3 * DAY);
  applyOp(s, { type: 'restore_trash', trashId: trashOf(s).find(e => e.kind === 'task').id }, now + 3 * DAY);
  assert.deepEqual(texts(s.lists[0]), ['two']);
  // entries older than the limit are dropped the next time something is deleted
  const [z] = ids(1);
  applyOp(s, { type: 'add_item', listId: s.lists[0].id, id: z, text: 'late' }, now);
  applyOp(s, { type: 'delete_item', listId: s.lists[0].id, itemId: z }, now + (TRASH_DAYS + 10) * DAY);
  assert.deepEqual(trashOf(s).map(e => e.kind === 'task' ? e.task.text : e.list.name), ['late']);
  applyOp(s, { type: 'empty_trash' });
  assert.deepEqual(trashOf(s), []);
  assert.equal(validate(JSON.parse(JSON.stringify(s))).trash.length, 0);
});

test('a malformed bin or tally in a backup is repaired, not fatal', () => {
  const s = initial();
  s.trash = [null, { id: 'ok-1', kind: 'task', at: 5, listId: 'x', listName: 'L', task: { id: 't', text: 'keep', done: false } },
    { id: 'ok-1', kind: 'task', at: 5, listId: 'x', listName: 'L', task: { id: 't', text: 'duplicate id', done: false } },
    { id: 'bad', kind: 'task', at: 'yesterday', listId: 'x', listName: 'L', task: { id: 't', text: 'x', done: false } },
    { id: 'bad2', kind: 'list', at: 1, list: { id: 'q', name: '', tasks: [] } }, { id: 'bad3', kind: 'mystery', at: 1 }];
  s.stats = { cleared: -4 };
  validate(s);
  assert.deepEqual(s.trash.map(e => e.task.text), ['keep']);
  assert.equal(clearedOf(s), 0);
  s.stats = { cleared: 7.5 }; assert.equal(clearedOf(s), 0);
  s.stats = { cleared: 12 }; assert.equal(validate(s).stats.cleared, 12);
});

test('clearing a list counts once per fill, and only when it is really clear', () => {
  const s = initial(), l = s.lists[0];
  const [a, b] = ids(2);
  const award = () => applyOp(s, { type: 'award_clear', listId: l.id });
  award(); assert.equal(clearedOf(s), 0, 'an empty list earns nothing');
  applyOp(s, { type: 'add_item', listId: l.id, id: a, text: 'a' });
  award(); assert.equal(clearedOf(s), 0, 'open tasks: nothing');
  applyOp(s, { type: 'update_item', listId: l.id, itemId: a, done: true });
  award(); assert.equal(clearedOf(s), 1);
  award(); assert.equal(clearedOf(s), 1, 'the same clear is not counted twice');
  applyOp(s, { type: 'update_item', listId: l.id, itemId: a, done: false });
  applyOp(s, { type: 'update_item', listId: l.id, itemId: a, done: true });
  award(); assert.equal(clearedOf(s), 1, 'un-ticking and re-ticking does not farm it');
  applyOp(s, { type: 'add_item', listId: l.id, id: b, text: 'b' });
  applyOp(s, { type: 'update_item', listId: l.id, itemId: b, done: true });
  award(); assert.equal(clearedOf(s), 2, 'a new task makes the next clear count');
  assert.equal(validate(JSON.parse(JSON.stringify(s))).stats.cleared, 2);
});

test('sweeping done tasks away counts toward trophies, but a list already counted does not count twice', () => {
  const s = initial(), l = s.lists[0];
  const [a, b, c] = ids(3);
  const sweep = () => { applyOp(s, { type: 'award_sweep', listId: l.id }); applyOp(s, { type: 'clear_done', listId: l.id }); };
  sweep(); assert.equal(clearedOf(s), 0, 'nothing done: nothing earned');
  applyOp(s, { type: 'add_item', listId: l.id, id: a, text: 'a' });
  applyOp(s, { type: 'add_item', listId: l.id, id: b, text: 'b' });
  applyOp(s, { type: 'update_item', listId: l.id, itemId: a, done: true });
  sweep(); assert.equal(clearedOf(s), 1, 'one done task swept off a list that is still going');
  assert.deepEqual(texts(l), ['b']);
  applyOp(s, { type: 'update_item', listId: l.id, itemId: b, done: true });
  applyOp(s, { type: 'award_clear', listId: l.id }); assert.equal(clearedOf(s), 2, 'finishing the list counts');
  sweep(); assert.equal(clearedOf(s), 2, 'clearing that finished list away does not count again');
  assert.equal(l.tasks.length, 0);
  applyOp(s, { type: 'add_item', listId: l.id, id: c, text: 'c' });
  applyOp(s, { type: 'update_item', listId: l.id, itemId: c, done: true });
  sweep(); assert.equal(clearedOf(s), 3, 'a list that was never counted (no award_clear) counts when swept');
  assert.equal(s.trash.filter(e => e.kind === 'task').length, 3, 'swept tasks wait in Recently deleted');
});

// ---- sub-steps and assistant suggestions ----
import { stepsOf, proposalsOf, proposalFits, STEP_MAX } from '../dist/model.js';

test('a task holds a few checkable steps; they survive validation, the bin and a restore', () => {
  const s = initial(), l = s.lists[0];
  const [t, a, b, c, d] = ids(5);
  applyOp(s, { type: 'add_item', listId: l.id, id: t, text: 'Plan the trip' });
  applyOp(s, { type: 'add_step', listId: l.id, itemId: t, id: a, text: ' Book train ' });
  applyOp(s, { type: 'add_step', listId: l.id, itemId: t, id: a, text: 'Book train again' });          // same id re-sent
  applyOp(s, { type: 'add_step', listId: l.id, itemId: t, id: b, text: 'Pack' });
  applyOp(s, { type: 'add_step', listId: l.id, itemId: t, id: c, text: 'Water plants' });
  assert.equal(STEP_MAX, 3);
  assert.throws(() => applyOp(s, { type: 'add_step', listId: l.id, itemId: t, id: d, text: 'One too many' }));
  assert.throws(() => applyOp(s, { type: 'add_step', listId: l.id, itemId: t, id: 'x y', text: 'bad id' }));
  applyOp(s, { type: 'update_step', listId: l.id, itemId: t, stepId: b, done: true });
  applyOp(s, { type: 'update_step', listId: l.id, itemId: t, stepId: c, text: 'Water the plants' });
  assert.throws(() => applyOp(s, { type: 'update_step', listId: l.id, itemId: t, stepId: c, text: '  ' }));
  assert.throws(() => applyOp(s, { type: 'update_step', listId: l.id, itemId: t, stepId: 'nope', done: true }));
  applyOp(s, { type: 'delete_step', listId: l.id, itemId: t, stepId: a });
  applyOp(s, { type: 'delete_step', listId: l.id, itemId: t, stepId: a });
  assert.deepEqual(stepsOf(l.tasks[0]), [{ id: b, text: 'Pack', done: true }, { id: c, text: 'Water the plants', done: false }]);
  assert.equal(validate(JSON.parse(JSON.stringify(s))).lists[0].tasks[0].steps.length, 2);
  // finishing the task leaves its steps alone; deleting and restoring keeps them
  applyOp(s, { type: 'update_item', listId: l.id, itemId: t, done: true });
  applyOp(s, { type: 'delete_item', listId: l.id, itemId: t });
  applyOp(s, { type: 'restore_trash', trashId: trashOf(s)[0].id });
  assert.deepEqual(stepsOf(l.tasks[0]).map(x => x.text), ['Pack', 'Water the plants']);
  // malformed steps in a backup are dropped, never fatal; a task without steps has no steps key
  l.tasks[0].steps = [null, { id: 'ok', text: 'fine', done: false }, { id: 'ok', text: 'dup', done: false }, { id: 'z', text: '', done: false }, { id: 'q', text: 'x', done: 'yes' }];
  validate(s);
  assert.deepEqual(l.tasks[0].steps, [{ id: 'ok', text: 'fine', done: false }]);
  l.tasks[0].steps = 'nonsense'; validate(s);
  assert.ok(!('steps' in l.tasks[0]));
});

test('assistant suggestions wait for approval; approving applies exactly what was shown', () => {
  const s = initial(), l = s.lists[0];
  const [a, b, c, d] = ids(4);
  for (const [i, text] of [[a, 'Buy milk'], [b, 'buy milk!'], [c, 'Call the vet'], [d, 'Milk']]) applyOp(s, { type: 'add_item', listId: l.id, id: i, text });
  const merge = { id: 'p-merge', kind: 'merge', listId: l.id, keepId: a, removeIds: [b, d], text: 'Buy milk', reason: 'Three notes about the same thing' };
  const order = { id: 'p-order', kind: 'reorder', listId: l.id, order: [c, a, b, d], reason: 'Calls first' };
  applyOp(s, { type: 'add_proposal', proposal: merge });
  applyOp(s, { type: 'add_proposal', proposal: order });
  applyOp(s, { type: 'add_proposal', proposal: order });                                             // same id again
  assert.equal(proposalsOf(s).length, 2);
  assert.deepEqual(texts(l), ['Buy milk', 'buy milk!', 'Call the vet', 'Milk'], 'nothing changes until approved');
  // malformed or mismatched suggestions are refused outright
  for (const bad of [{ id: 'x', kind: 'merge', listId: l.id, keepId: a, removeIds: [a] }, { id: 'x', kind: 'merge', listId: l.id, keepId: a, removeIds: ['ghost'] },
    { id: 'x', kind: 'reorder', listId: l.id, order: [a] }, { id: 'x', kind: 'reorder', listId: 'nope', order: [a, b] }, { id: 'x', kind: 'delete_everything', listId: l.id }, null]) {
    assert.throws(() => applyOp(s, { type: 'add_proposal', proposal: bad }));
  }
  // dismiss one: gone, list untouched
  applyOp(s, { type: 'resolve_proposal', proposalId: 'p-order', accept: false });
  assert.deepEqual(texts(l), ['Buy milk', 'buy milk!', 'Call the vet', 'Milk']);
  // approve the merge: duplicates go to the bin (recoverable), the kept one stays
  applyOp(s, { type: 'resolve_proposal', proposalId: 'p-merge', accept: true });
  assert.deepEqual(texts(l), ['Buy milk', 'Call the vet']);
  assert.deepEqual(trashOf(s).map(e => e.task.text).sort(), ['Milk', 'buy milk!']);
  assert.equal(proposalsOf(s).length, 0);
  assert.ok(!('proposals' in s));
  // a reorder only moves tasks that still exist and are open; newer tasks keep their place after them
  const [e] = ids(1);
  applyOp(s, { type: 'add_item', listId: l.id, id: e, text: 'Added later' });
  applyOp(s, { type: 'add_proposal', proposal: { id: 'p2', kind: 'reorder', listId: l.id, order: [c, a], reason: '' } });
  applyOp(s, { type: 'update_item', listId: l.id, itemId: a, done: true });
  assert.equal(proposalFits(s, proposalsOf(s)[0]), false, 'stale once one of its two tasks is done');
  applyOp(s, { type: 'resolve_proposal', proposalId: 'p2', accept: true });
  assert.deepEqual(texts(l), ['Buy milk', 'Call the vet', 'Added later'], 'a stale suggestion changes nothing even if approved');
  assert.equal(validate(JSON.parse(JSON.stringify(s))).lists.length, 3);
});


// ---- documents written before steps, sharing and suggestions existed ----
import fixture from './fixture.cjs';
test('a document from the previous version passes through untouched, and new features only add to the task they are used on', () => {
  const old = fixture.existingData();
  assert.equal(old.lists.length, 21);
  assert.equal(old.lists.reduce((n, l) => n + l.tasks.length, 0), 205);
  const doc = validate(structuredClone(old));
  assert.deepEqual(doc, old, 'validating changes nothing: no steps, markers or suggestions are invented');
  assert.equal(JSON.stringify(doc), JSON.stringify(old), 'same keys in the same order, so the stored text is identical');

  // ordinary work on one task leaves every other list and task exactly as it was
  const list = doc.lists[2], task = list.tasks[0];
  applyOp(doc, { type: 'add_step', listId: list.id, itemId: task.id, id: 's1', text: 'First part' });
  applyOp(doc, { type: 'update_step', listId: list.id, itemId: task.id, stepId: 's1', done: true });
  assert.deepEqual(stepsOf(doc.lists[2].tasks[0]), [{ id: 's1', text: 'First part', done: true }]);
  const others = d => ({ ...d, lists: d.lists.map((l, i) => (i === 2 ? { ...l, tasks: l.tasks.slice(1) } : l)) });
  assert.deepEqual(others(doc), others(old), 'only the one task changed');
  assert.equal(doc.lists[2].tasks[0].done, old.lists[2].tasks[0].done, 'ticking a step never completes the task');
  // taking the last step away returns the task to the old shape (apart from its revision counter)
  applyOp(doc, { type: 'delete_step', listId: list.id, itemId: task.id, stepId: 's1' });
  assert.deepEqual(Object.keys(doc.lists[2].tasks[0]), ['id', 'text', 'done', 'rev']);
  assert.equal(doc.stats.cleared, 9);
  assert.deepEqual(doc.trash, old.trash);
  assert.equal(doc.lists[19].fresh, false, 'a list that already counted stays counted');
  assert.equal('proposals' in doc, false);

  // a suggestion that is dismissed leaves no trace
  const open = doc.lists[0].tasks.filter(t => !t.done);
  const before = JSON.stringify(doc);
  applyOp(doc, { type: 'add_proposal', proposal: { id: 'p1', kind: 'reorder', listId: doc.lists[0].id, order: [open[1].id, open[0].id] } });
  assert.equal(proposalsOf(doc).length, 1);
  applyOp(doc, { type: 'resolve_proposal', proposalId: 'p1', accept: false });
  assert.equal(JSON.stringify(doc), before);
});

// ---- round 5: twelve colours, list icons, due dates, the daily streak ----
import { COLORS, okIcon, cleanDue, streakOf, localDay, daysOf, DAYS_KEPT } from '../dist/model.js';
test('thirty colours, the original twelve kept; an optional one-emoji icon per list', () => {
  assert.equal(COLORS.length, 30);
  assert.equal(new Set(COLORS).size, 30);
  for (const kept of ['lavender', 'sage', 'peach', 'sky', 'rose', 'teal', 'coral', 'gold', 'lime', 'mint', 'cobalt', 'plum']) assert.ok(COLORS.includes(kept), kept);
  const s = initial();
  applyOp(s, { type: 'add_list', id: 'l-new', name: 'Garden', color: 'mint', icon: '🌱' });
  const l = s.lists.find(x => x.id === 'l-new');
  assert.equal(l.color, 'mint'); assert.equal(l.icon, '🌱');
  applyOp(s, { type: 'update_list', listId: 'l-new', icon: '✈️' }); assert.equal(l.icon, '✈️');
  applyOp(s, { type: 'update_list', listId: 'l-new', icon: '' }); assert.equal('icon' in l, false);
  for (const bad of ['ab', '🌱🌱', ' ', '<b>', 'x'.repeat(20)]) assert.equal(okIcon(bad), false, bad);
  for (const good of ['🌱', '✈️', '❤️', '🏃', '🇪🇸', '👩‍💻']) assert.equal(okIcon(good), true, good);
  assert.throws(() => applyOp(s, { type: 'update_list', listId: 'l-new', icon: 'nope' }));
  applyOp(s, { type: 'add_list', id: 'l-x', name: 'X', color: 'chartreuse' });
  assert.equal(s.lists.find(x => x.id === 'l-x').color, 'lavender', 'an unknown colour falls back, as before');
  assert.deepEqual(validate(JSON.parse(JSON.stringify(s))), s);
});
test('due dates: set, change, clear; only real dates and times; a reminder needs a time', () => {
  const s = initial(), l = s.lists[0];
  applyOp(s, { type: 'add_item', listId: l.id, id: 't1', text: 'Sample' });
  const t = l.tasks[0];
  applyOp(s, { type: 'set_due', listId: l.id, itemId: 't1', due: { date: '2030-02-28' } });
  assert.deepEqual(t.due, { date: '2030-02-28' });
  applyOp(s, { type: 'set_due', listId: l.id, itemId: 't1', due: { date: '2030-03-01', time: '09:30', at: 1_900_000_000_000, remind: true } });
  assert.deepEqual(t.due, { date: '2030-03-01', time: '09:30', at: 1_900_000_000_000, remind: true });
  assert.deepEqual(cleanDue({ date: '2030-03-01', remind: true }), { date: '2030-03-01' }, 'no time, no reminder');
  for (const bad of [{ date: '2030-13-01' }, { date: '30-01-01' }, { date: '2030-01-01', time: '25:00' }, 'tomorrow', null]) assert.equal(cleanDue(bad), null);
  assert.throws(() => applyOp(s, { type: 'set_due', listId: l.id, itemId: 't1', due: { date: 'soon' } }), /not valid/);
  applyOp(s, { type: 'set_due', listId: l.id, itemId: 't1', due: null });
  assert.equal('due' in t, false);
  assert.deepEqual(validate(JSON.parse(JSON.stringify(s))), s);
});
test('streak: days with at least one done in a row, ending today or yesterday; kept short', () => {
  const s = initial();
  const day = n => localDay(new Date(2030, 0, 10 + n));
  for (const n of [0, 1, 2, 2]) applyOp(s, { type: 'count_done', day: day(n) });
  assert.equal(daysOf(s)[day(2)], 2);
  assert.equal(streakOf(s, day(2)), 3);
  assert.equal(streakOf(s, day(3)), 3, 'still alive the next day');
  assert.equal(streakOf(s, day(4)), 0, 'a whole day missed');
  applyOp(s, { type: 'count_done', day: day(2), undo: true }); applyOp(s, { type: 'count_done', day: day(2), undo: true }); applyOp(s, { type: 'count_done', day: day(2), undo: true });
  assert.equal(daysOf(s)[day(2)] ?? 0, 0, 'never below zero');
  for (let n = 0; n < 40; n++) applyOp(s, { type: 'count_done', day: day(n) });
  assert.ok(Object.keys(daysOf(s)).length <= DAYS_KEPT);
  assert.throws(() => applyOp(s, { type: 'count_done', day: 'today' }));
  assert.deepEqual(validate(JSON.parse(JSON.stringify(s))), s);
});
test('documents from before this version load unchanged', () => {
  const old = sample();
  const before = JSON.stringify(old);
  assert.equal(JSON.stringify(validate(JSON.parse(before))), before);
});

test('the picker offers exactly the colours the model accepts', async () => {
  const { readFile } = await import('node:fs/promises');
  const app = await readFile(new URL('../dist/app.js', import.meta.url), 'utf8');
  const block = app.slice(app.indexOf('const PALETTE = {'), app.indexOf('};', app.indexOf('const PALETTE = {')));
  const keys = [...block.matchAll(/(\w+): \['/g)].map(m => m[1]);
  assert.deepEqual([...keys].sort(), [...COLORS].sort());
});

// ---- round 6: dates typed into tasks, repeating tasks, stars ----
import { parseWhen, nextDue, REPEATS } from '../dist/model.js';
test('dates and times typed into a task are read, and only real ones', () => {
  const now = new Date(2026, 11, 9, 10, 0);          // a Wednesday, 10:00
  const cases = [
    ['dentist fri 3pm', { date: '2026-12-11', time: '15:00', text: 'dentist' }],
    ['pay rent tomorrow', { date: '2026-12-10', text: 'pay rent' }],
    ['call mum in 2 weeks', { date: '2026-12-23', text: 'call mum' }],
    ['renew in a month', { date: '2027-01-09', text: 'renew' }],
    ['party on sat', { date: '2026-12-12', text: 'party' }],
    ['meeting at 9', { date: '2026-12-10', time: '09:00', text: 'meeting' }],
    ['lunch at 3', { date: '2026-12-09', time: '15:00', text: 'lunch' }],
    ['report by dec 24', { date: '2026-12-24', text: 'report' }],
    ['gift 24th december', { date: '2026-12-24', text: 'gift' }],
    ['tax return apr 15', { date: '2027-04-15', text: 'tax return' }],
    ['dinner tonight', { date: '2026-12-09', time: '20:00', text: 'dinner' }],
    ['standup 9:30am', { date: '2026-12-10', time: '09:30', text: 'standup' }],
    ['gym 18:15', { date: '2026-12-09', time: '18:15', text: 'gym' }],
    ['Monday meeting notes', { date: '2026-12-14', text: 'meeting notes' }],
    ['review next wed', { date: '2026-12-16', text: 'review' }],
    ['review wed', { date: '2026-12-09', text: 'review' }],
    ['hike this weekend', { date: '2026-12-12', text: 'hike' }],
    ['pay on 12/24', { date: '2026-12-24', text: 'pay' }],
    ['plan for next week', { date: '2026-12-14', text: 'plan for' }],
    ['walk at noon', { date: '2026-12-09', time: '12:00', text: 'walk' }],
  ];
  for (const [input, want] of cases) {
    const got = parseWhen(input, now);
    assert.ok(got, input);
    assert.deepEqual({ date: got.date, ...(got.time ? { time: got.time } : {}), text: got.text }, want, input);
  }
  for (const input of ['groceries', 'buy sun cream', 'sat down with Sam', '1/2 cup flour', 'mondays', 'tomorrow', 'plan the weekend trip',
    'room 101', 'chapter 3', 'may need milk', 'march on', '13pm', 'at 99', 'feb 30 thing']) assert.equal(parseWhen(input, now), null, input);
});
test('repeating tasks come back on their next date', () => {
  assert.deepEqual(REPEATS, ['day', 'weekday', 'week', 'month']);
  assert.equal(cleanDue({ date: '2026-12-09', repeat: 'yearly' }), null);
  assert.equal(nextDue({ date: '2026-12-09' }), null, 'no repeat, no next');
  assert.equal(nextDue({ date: '2026-12-09', repeat: 'day' }).date, '2026-12-10');
  assert.equal(nextDue({ date: '2026-12-11', repeat: 'weekday' }).date, '2026-12-14', 'Friday to Monday');
  assert.equal(nextDue({ date: '2026-12-09', repeat: 'week' }).date, '2026-12-16');
  const jan31 = nextDue({ date: '2027-01-31', repeat: 'month' });
  assert.deepEqual([jan31.date, jan31.day], ['2027-02-28', 31]);
  assert.equal(nextDue(jan31).date, '2027-03-31', 'keeps its day of the month');
  assert.equal(nextDue({ date: '2028-01-31', repeat: 'month' }).date, '2028-02-29', 'leap year');
  assert.equal(nextDue({ date: '2026-12-31', repeat: 'month' }).date, '2027-01-31', 'over the year end');
  // finished late: comes back after today, not in the past; the reminder moves with it
  const late = nextDue({ date: '2026-12-01', time: '09:00', at: Date.UTC(2026, 11, 1, 9), remind: true, repeat: 'day' }, '2026-12-09');
  assert.deepEqual([late.date, late.time, late.remind, late.at], ['2026-12-10', '09:00', true, Date.UTC(2026, 11, 10, 9)]);
  // through an op, like any due date
  const s = initial(); const list = s.lists[0];
  applyOp(s, { type: 'add_item', listId: list.id, id: 'rp', text: 'Water plants' });
  applyOp(s, { type: 'set_due', listId: list.id, itemId: 'rp', due: { date: '2026-12-09', repeat: 'week' } });
  assert.equal(list.tasks.find(t => t.id === 'rp').due.repeat, 'week');
});
test('a star pins a task, and stays optional', () => {
  const s = initial(); const list = s.lists[0];
  applyOp(s, { type: 'add_item', listId: list.id, id: 'st', text: 'Book flights' });
  applyOp(s, { type: 'update_item', listId: list.id, itemId: 'st', star: true });
  assert.equal(list.tasks.find(t => t.id === 'st').star, true);
  assert.throws(() => applyOp(s, { type: 'update_item', listId: list.id, itemId: 'st', star: 'yes' }));
  applyOp(s, { type: 'update_item', listId: list.id, itemId: 'st', star: false });
  assert.equal('star' in list.tasks.find(t => t.id === 'st'), false, 'unstarring removes the field');
  const doc = JSON.parse(JSON.stringify(s)); doc.lists[0].tasks[0].star = 'maybe';
  assert.equal('star' in validate(doc).lists[0].tasks[0], false, 'a malformed star is dropped, not fatal');
});
