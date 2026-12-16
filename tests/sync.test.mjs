// The client side of store readiness, without a browser: how often an open app asks the server for
// changes (fake timers), and which lists stay on a device after its account is deleted.
import test, { mock } from 'node:test';
import assert from 'node:assert/strict';
import { pollDelay, createPoller, createAccountSync, POLL_ACTIVE_MS, POLL_IDLE_MS, ACTIVE_FOR_MS } from '../dist/sync.js';
import { listsToKeep, createAside, APP_VERSION } from '../dist/account.js';
import { validate, sample, LIMITS } from '../dist/model.js';

test('poll schedule: 8 seconds while someone is active, 30 after a quiet minute, nothing while hidden or offline', () => {
  assert.equal(POLL_ACTIVE_MS, 8000);
  assert.equal(POLL_IDLE_MS, 30000);
  assert.equal(ACTIVE_FOR_MS, 60000);
  assert.equal(pollDelay({ visible: true, online: true, idleFor: 0 }), 8000);
  assert.equal(pollDelay({ visible: true, online: true, idleFor: 59_999 }), 8000);
  assert.equal(pollDelay({ visible: true, online: true, idleFor: 60_000 }), 30000);
  assert.equal(pollDelay({ visible: true, online: true, idleFor: 3_600_000 }), 30000);
  assert.equal(pollDelay({ visible: false, online: true, idleFor: 0 }), null);
  assert.equal(pollDelay({ visible: true, online: false, idleFor: 0 }), null);
  assert.equal(pollDelay({ visible: true, online: true, idleFor: 0, failing: true }), 30000, 'a server that is not answering is asked gently');
});

// One poller with a clock we control. `looks` collects the second at which each look happened.
function harness(t) {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: 1_000_000 });
  const world = { visible: true, online: true, failing: false };
  const looks = [];
  const started = Date.now();
  const poller = createPoller({ look: () => looks.push((Date.now() - started) / 1000), visible: () => world.visible, online: () => world.online, failing: () => world.failing });
  // The clock moves a second at a time, so a timer that re-arms itself sees the moment it really fired.
  return { world, looks, poller, pass: seconds => { for (let i = 0; i < seconds; i++) t.mock.timers.tick(1000); } };
}

test('poller: quick rhythm while active, then slow; a touch after a quiet minute looks at once', t => {
  const { looks, poller, pass } = harness(t);
  poller.start();
  pass(60);
  assert.deepEqual(looks, [8, 16, 24, 32, 40, 48, 56], 'every 8 seconds for the first minute');
  pass(120);
  assert.deepEqual(looks.slice(7), [64, 94, 124, 154], 'then every 30 seconds');
  // a real hour of an untouched open app: about 120 requests instead of 450
  pass(3600);
  const hour = looks.filter(at => at > 180 && at <= 3780).length;
  assert.ok(hour >= 119 && hour <= 121, `${hour} looks in an idle hour`);
  // the person comes back to it, 3782 seconds in (the next slow look was not due until 3784)
  const before = looks.length;
  assert.equal(looks.at(-1), 3754);
  pass(2);
  poller.touched();
  assert.deepEqual(looks.slice(before), [3782], 'the first touch after a quiet spell looks straight away');
  pass(24);
  assert.deepEqual(looks.slice(before), [3782, 3790, 3798, 3806], 'and the quick rhythm is back');
});

test('poller: touching while active neither adds requests nor starves the schedule', t => {
  const { looks, poller, pass } = harness(t);
  poller.start();
  for (let second = 1; second <= 80; second++) { pass(1); poller.touched(); }      // someone tapping away for 80 seconds
  assert.deepEqual(looks, [8, 16, 24, 32, 40, 48, 56, 64, 72, 80]);
});

test('poller: hidden or offline means silence; coming back looks once, however many signals arrive together', t => {
  const { world, looks, poller, pass } = harness(t);
  poller.start();
  pass(10);
  assert.deepEqual(looks, [8]);
  world.visible = false; poller.wake();                // visibilitychange: hidden
  pass(600);
  assert.deepEqual(looks, [8], 'ten hidden minutes: not one request');
  world.visible = true; poller.wake(); poller.wake();  // visibilitychange and focus arrive together
  assert.deepEqual(looks, [8, 610], 'one look on return');
  pass(30);
  assert.deepEqual(looks, [8, 610, 640], 'and the schedule carries on (idle, since nothing was touched)');
  world.online = false; poller.wake();
  pass(300);
  assert.equal(looks.length, 3, 'offline: nothing');
  world.online = true; poller.wake();                  // the "online" event
  assert.equal(looks.length, 4, 'back online: one look');
  pass(2); poller.wake();                              // a push message two seconds later
  assert.equal(looks.length, 5, 'a push message: one more');
  // a server that stops answering is tried every 30 seconds even while the person is active
  poller.touched(); world.failing = true; poller.refresh();
  const from = looks.length;
  for (let i = 0; i < 60; i++) { pass(1); poller.touched(); }
  assert.equal(looks.length - from, 2, 'two looks in a failing minute');
  // and the moment it answers again, the quick rhythm is back without waiting out the slow timer
  world.failing = false; poller.refresh();
  const recovered = looks.length;
  for (let i = 0; i < 24; i++) { pass(1); poller.touched(); }
  assert.equal(looks.length - recovered, 3, 'every 8 seconds again');
  // stopped (signed out): nothing at all, whatever happens
  poller.stop();
  const end = looks.length;
  pass(600); poller.touched(); poller.wake();
  assert.equal(looks.length, end);
});

/* ---------- what stays on the device when an account is deleted ---------- */
const list = (id, name, tasks = []) => ({ id, name, color: 'sage', rev: 1, tasks: tasks.map(([taskId, text]) => ({ id: taskId, text, done: false, rev: 1 })) });
const doc = (lists, extra = {}) => ({ version: 2, lists, ...extra });
const names = d => d.lists.map(l => l.name);

test('after deletion the account\'s own lists become the device\'s lists, and nothing the device already had is lost', () => {
  const own = doc([list('acc-1', 'From the account', [['t-1', 'Synced task']]), list('acc-2', 'Also from the account')], { stats: { cleared: 7 }, trash: [{ id: 't-gone', kind: 'task', listId: 'acc-1', listName: 'From the account', task: { id: 'gone', text: 'Binned in the account', done: false, rev: 1 }, at: 20_000 }] });
  // no lists of its own on the device: the account's lists, exactly
  const alone = listsToKeep(own, null);
  assert.deepEqual(alone, validate(structuredClone(own)));
  assert.notEqual(alone, own, 'a copy, never the live document');
  // lists the browser held from before sign-in stay, beside the account's
  const local = doc([list('loc-1', 'Only on this device', [['t-9', 'Local task']])], { trash: [{ id: 't-older', kind: 'task', listId: 'loc-1', listName: 'Only on this device', task: { id: 'older', text: 'Binned before sign-in', done: false, rev: 1 }, at: 19_990 }] });
  const both = listsToKeep(own, local);
  assert.deepEqual(names(both), ['From the account', 'Also from the account', 'Only on this device']);
  assert.deepEqual(both.lists[2].tasks.map(t => t.text), ['Local task']);
  assert.equal(both.stats.cleared, 7, 'the tally on screen is the one kept');
  assert.deepEqual(both.trash.map(e => e.id), ['t-gone', 't-older'], 'Recently deleted keeps both');
  assert.doesNotThrow(() => validate(structuredClone(both)), 'what is stored will load again');
  // a list that was copied into the account earlier (same id) is not doubled: the account's version is the current one
  const copied = doc([list('acc-1', 'Old copy from before sign-in', [['t-1', 'Synced task, as it was']]), list('loc-1', 'Only on this device')]);
  assert.deepEqual(names(listsToKeep(own, copied)), ['From the account', 'Also from the account', 'Only on this device']);
  // a task id used on both sides never breaks the document: the device's task gets a new id and stays
  const clash = doc([list('loc-2', 'Clashing ids', [['t-1', 'Same id, different task']])]);
  const merged = listsToKeep(own, clash);
  assert.deepEqual(merged.lists[2].tasks.map(t => t.text), ['Same id, different task']);
  assert.notEqual(merged.lists[2].tasks[0].id, 't-1');
  assert.doesNotThrow(() => validate(structuredClone(merged)));
  // a pointer to someone else's shared list is not a list to keep
  const pointer = doc([{ id: 'theirs', name: 'Shared by someone', color: 'sky', rev: 1, tasks: [], link: 'owner-id' }, list('loc-3', 'Mine')]);
  assert.deepEqual(names(listsToKeep(own, pointer)), ['From the account', 'Also from the account', 'Mine']);
  // inputs are never modified
  assert.deepEqual(names(own), ['From the account', 'Also from the account']);
  assert.deepEqual(names(local), ['Only on this device']);
});

test('nothing of one\'s own to keep gives null; lists that cannot fit together stop the deletion before it starts', () => {
  assert.equal(listsToKeep(doc([]), sample()), null, 'an account holding only lists shared by others');
  const many = n => Array.from({ length: n }, (_, i) => list(`many-${n}-${i}`, `List ${i + 1}`));
  const full = doc(many(LIMITS.lists));
  assert.equal(listsToKeep(full, null).lists.length, LIMITS.lists);
  assert.throws(() => listsToKeep(full, doc([list('one-more', 'One more')])), /supports/);
  assert.equal(listsToKeep(doc(many(60)), doc(many(40).map(l => ({ ...l, id: 'x-' + l.id })))).lists.length, 100);
});

test('lists set aside before a deletion are kept until the server\'s word settles it: gone with the session, or still signed in long after', () => {
  const memory = new Map();
  const storage = { getItem: key => (memory.has(key) ? memory.get(key) : null), setItem: (key, value) => { memory.set(key, String(value)); }, removeItem: key => { memory.delete(key); } };
  let clock = 1_000_000;
  const aside = createAside(storage, () => clock);
  assert.equal(aside.read(), null);
  assert.equal(aside.verdict(null), 'none', 'no deletion was sent from here: a sign-out is just a sign-out');
  const keep = doc([list('acc-1', 'From the account', [['t-1', 'Synced task']])]);
  assert.equal(aside.set('ada', keep), true);
  assert.deepEqual(aside.read(), { username: 'ada', state: keep, at: 1_000_000 }, 'whose lists, the lists, and when');
  assert.deepEqual(createAside(storage).read().state, keep, 'it is on the device, not in memory: a closed app finds it again');
  // no answer yet. Still signed in a moment later proves nothing (the server may not have got to it), so the copy stays
  assert.equal(aside.verdict('ada'), 'wait');
  clock += 9 * 60 * 1000;
  assert.equal(aside.verdict('ada'), 'wait');
  assert.equal(aside.verdict(undefined), 'wait', 'the server could not be asked');
  assert.equal(aside.verdict('someone-else'), 'wait', 'another account signed in here says nothing about this one');
  // the session is gone: the deletion went through, and the lists are the device\'s to take
  assert.equal(aside.verdict(null), 'adopt');
  // or, more than ten minutes on, the account is still signed in: it was never deleted
  clock += 2 * 60 * 1000;
  assert.equal(aside.verdict('ada'), 'drop');
  assert.equal(aside.verdict(null), 'adopt', 'signed out even then still means gone');
  assert.ok(aside.read(), 'a verdict never clears anything by itself');
  aside.drop();
  assert.equal(aside.read(), null);
  // a second try restarts the clock, and an account with no list of its own still leaves the marker
  aside.set('ada', keep); clock += 60_000; aside.set('ada', null);
  assert.deepEqual(aside.read(), { username: 'ada', state: null, at: clock });
  assert.equal(aside.verdict(null), 'adopt');
  // a browser with no room refuses, and says so, so the deletion can be stopped before it is sent
  const full = createAside({ getItem: () => null, setItem: () => { throw new Error('quota'); }, removeItem: () => {} });
  assert.equal(full.set('ada', keep), false);
  // rubbish under the key is not a copy
  memory.set('quiet-list-kept', '{not json');
  assert.equal(aside.read(), null);
  assert.equal(aside.verdict(null), 'none');
});

test('sync names the account it holds, and a session that turns out to be someone else\'s never replaces its lists or takes its edits', async t => {
  // the smallest browser: a window and a document to listen on, storage, and a server that answers as `serverAs`
  t.mock.method(globalThis, 'setTimeout', () => 0);
  t.mock.method(globalThis, 'clearTimeout', () => {});
  globalThis.window = new EventTarget();
  globalThis.document = Object.assign(new EventTarget(), { visibilityState: 'visible' });
  t.after(() => { delete globalThis.window; delete globalThis.document; });
  const memory = new Map();
  const storage = { getItem: key => (memory.has(key) ? memory.get(key) : null), setItem: (key, value) => { memory.set(key, String(value)); }, removeItem: key => { memory.delete(key); } };
  const adaDoc = doc([list('ada-1', 'Ada\'s list', [['t-1', 'Hers']])]), benDoc = doc([list('ben-1', 'Ben\'s list', [['t-9', 'His']])]);
  const sent = [];
  let serverAs = 'ada';
  t.mock.method(globalThis, 'fetch', async (path, init) => {
    sent.push({ path, method: init.method, user: init.headers['x-quiet-user'] });
    const answer = (status, body) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
    if (init.headers['x-quiet-user'] !== serverAs) return answer(401, { error: 'This browser is signed in to a different account.', otherAccount: true });
    if (path === '/api/state') return answer(200, { version: serverAs === 'ada' ? 2 : 40, doc: serverAs === 'ada' ? adaDoc : benDoc });
    return answer(200, { version: 3, doc: adaDoc, results: [] });
  });
  const refusals = [];
  const sync = createAccountSync({ storage, onChange: () => {}, onStatus: () => {}, onSignedOut: why => refusals.push(why) });
  assert.equal(await sync.begin('ada'), true);
  assert.deepEqual(sent.map(r => [r.path, r.user]), [['/api/state', 'ada']], 'every sync request says whose lists it is about');
  assert.deepEqual(sync.current(), adaDoc);
  // ben signs in by another door in this browser; ada's edit waits to be sent
  serverAs = 'ben';
  sync.record([{ type: 'add_item', listId: 'ada-1', id: 't-2', text: 'Typed for ada' }]);
  await sync.flush();
  assert.deepEqual(sent.at(-1), { path: '/api/ops', method: 'POST', user: 'ada' });
  assert.deepEqual(refusals, [{ otherAccount: true }], 'the app is told it is someone else\'s session, not that the account ended');
  assert.equal(sync.isSignedOut(), true);
  assert.equal(sync.pending(), 1, 'ada\'s edit still waits, for ada');
  const before = sent.length;
  await sync.pull(); await sync.flush();
  assert.equal(sent.length, before, 'nothing more is asked or sent while signed out');
  const cached = JSON.parse(memory.get('quiet-list-account'));
  assert.equal(cached.username, 'ada');
  assert.ok(JSON.stringify(cached).includes('Hers') && !JSON.stringify(cached).includes('His'), 'the copy on the device is still ada\'s lists, never ben\'s under her name');
  // ada signs in again: her edit goes to her own account
  serverAs = 'ada';
  await sync.begin('ada');
  for (let i = 0; i < 20 && sync.pending(); i++) await new Promise(resolve => setImmediate(resolve));      // begin() sends without waiting
  assert.deepEqual(sent.slice(before).map(r => [r.path, r.user]), [['/api/state', 'ada'], ['/api/ops', 'ada']]);
  assert.equal(sync.pending(), 0);
  sync.stop();
});

test('the app has one version constant', () => {
  assert.match(APP_VERSION, /^\d+\.\d+\.\d+$/);
});
