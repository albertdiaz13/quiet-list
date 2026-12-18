// The client side of store readiness, without a browser: how often an open app asks the server for
// changes, and how it tries again when the server cannot take them (fake timers), and which lists stay on a
// device after its account is deleted.
import test, { mock } from 'node:test';
import assert from 'node:assert/strict';
import { pollDelay, createPoller, createAccountSync, retryDelay, POLL_ACTIVE_MS, POLL_IDLE_MS, ACTIVE_FOR_MS, RETRY_FIRST_MS, RETRY_MOST_MS } from '../dist/sync.js';
import { listsToKeep, createAside, APP_VERSION } from '../dist/account.js';
import { validate, sample, LIMITS, applyOp } from '../dist/model.js';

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

test('letting go of an account keeps what the browser added to its own copy of a list it had copied into the account', () => {
  const own = doc([list('acc-1', 'Groceries', [['t-1', 'Milk'], ['t-2', 'Bread']]), list('acc-2', 'Work')],
    { trash: [{ id: 't-binned', kind: 'task', listId: 'acc-1', listName: 'Groceries', task: { id: 't-binned', text: 'Binned in the account', done: false, rev: 1 }, at: 20_000 }] });
  // the browser's own lists: Groceries was copied into the account once (same ids), then grew here while signed out
  const local = doc([list('acc-1', 'Groceries', [['t-1', 'Milk'], ['t-new-1', 'Eggs, added here'], ['t-binned', 'Binned in the account'], ['t-2', 'Bread'], ['t-new-2', 'Lemons, added here']])]);
  const kept = listsToKeep(own, local);
  assert.deepEqual(names(kept), ['Groceries', 'Work'], 'still one Groceries, not two');
  assert.deepEqual(kept.lists[0].tasks.map(t => t.text), ['Milk', 'Eggs, added here', 'Bread', 'Lemons, added here'], 'each added task is kept, after the task it followed');
  assert.ok(!kept.lists[0].tasks.some(t => t.id === 't-binned'), 'what the account binned stays binned');
  assert.doesNotThrow(() => validate(structuredClone(kept)));
  assert.deepEqual(own.lists[0].tasks.map(t => t.id), ['t-1', 't-2'], 'inputs are never modified');
});

test('letting go of an account keeps the browser\'s own tasks cleared, clean sweeps and streak days, and working it out twice adds nothing', () => {
  const today = new Date(), day = back => { const d = new Date(today); d.setDate(d.getDate() - back); return d.toISOString().slice(0, 10); };
  // the account counted little of its own; the browser earned more before signing in (never copied, as the offer says)
  const own = doc([list('acc-1', 'From the account', [['t-1', 'Synced task']])], { tally: { swept: 6, sweeps: 1, lists: 0 }, stats: { cleared: 0, days: { [day(0)]: 2 } } });
  const local = doc([list('loc-1', 'Only on this device')], { tally: { swept: 40, sweeps: 3, lists: 4 }, stats: { cleared: 4, days: { [day(0)]: 1, [day(1)]: 3, [day(2)]: 5 } }, streak: { days: { [day(0)]: 1, [day(1)]: 3, [day(2)]: 5 }, best: 9 } });
  const kept = listsToKeep(own, local);
  assert.deepEqual(kept.tally, { swept: 40, sweeps: 3, lists: 4 }, 'the larger of each count');
  assert.equal(kept.stats.cleared, 4);
  assert.deepEqual(kept.stats.days, { [day(2)]: 5, [day(1)]: 3, [day(0)]: 2 }, 'each day keeps the larger count, so the streak goes on');
  assert.deepEqual(kept.streak.days, kept.stats.days);
  assert.equal(kept.streak.best, 9);
  assert.doesNotThrow(() => validate(structuredClone(kept)));
  // a deletion settled later works it out again from the copy set aside: nothing is counted twice
  assert.deepEqual(listsToKeep(kept, local).tally, kept.tally);
  assert.deepEqual(listsToKeep(kept, local).stats, kept.stats);
  // a browser from before rewards had totals (lists cleared the old way, no tally) keeps those too
  const v8 = doc([list('loc-2', 'Older browser list')], { stats: { cleared: 12, days: { [day(0)]: 1 } } });
  const fromV8 = listsToKeep(own, v8);
  assert.deepEqual([fromV8.tally.lists, fromV8.stats.cleared], [12, 12]);
  // with nothing counted on either side, no counts are made up
  const bare = listsToKeep(doc([list('acc-1', 'From the account')]), doc([list('loc-1', 'Only on this device')]));
  assert.equal('tally' in bare || 'stats' in bare || 'streak' in bare, false);
  assert.deepEqual(own.tally, { swept: 6, sweeps: 1, lists: 0 }, 'inputs are never modified');
});

test('nothing of one\'s own to keep gives null; lists that cannot fit together stop the deletion before it starts', () => {
  assert.equal(listsToKeep(doc([]), sample()), null, 'an account holding only lists shared by others');
  const many = n => Array.from({ length: n }, (_, i) => list(`many-${n}-${i}`, `List ${i + 1}`));
  const full = doc(many(LIMITS.lists));
  assert.equal(listsToKeep(full, null).lists.length, LIMITS.lists);
  assert.throws(() => listsToKeep(full, doc([list('one-more', 'One more')])), /^Error: You can have up to 100 lists. Delete one you no longer need first.$/, 'said plainly, with what to do');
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

test('on a slow connection, Undo takes back everything it offered, and settling waits for changes already on their way', async t => {
  globalThis.window = new EventTarget();
  globalThis.document = Object.assign(new EventTarget(), { visibilityState: 'visible' });
  t.after(() => { delete globalThis.window; delete globalThis.document; });
  const memory = new Map();
  const storage = { getItem: key => (memory.has(key) ? memory.get(key) : null), setItem: (key, value) => { memory.set(key, String(value)); }, removeItem: key => { memory.delete(key); } };
  let server = doc([list('ada-1', 'Ada\'s list', [['t-1', 'Keep me']])]), version = 2;
  const gates = [];                          // each send waits here until the test lets it through: a slow connection
  t.mock.method(globalThis, 'fetch', async (path, init) => {
    const reply = body => new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } });
    if (path === '/api/state') return reply({ version, doc: server });
    await new Promise(resolve => gates.push(resolve));
    for (const { op } of JSON.parse(init.body).ops) applyOp(server, op);
    return reply({ version: ++version, doc: server, results: [] });
  });
  const tick = async () => { for (let i = 0; i < 6; i++) await new Promise(resolve => setImmediate(resolve)); };
  const sync = createAccountSync({ storage, onChange: () => {}, onStatus: () => {} });
  assert.equal(await sync.begin('ada'), true);
  // a first change is on its way when the person deletes a task with Undo on offer
  sync.record([{ type: 'add_item', listId: 'ada-1', id: 't-2', text: 'Sent first' }]);
  sync.flush(); await tick();
  assert.equal(gates.length, 1, '(the first change is in flight)');
  const mark = sync.mark();
  sync.record([{ type: 'delete_item', listId: 'ada-1', itemId: 't-1' }]);
  sync.hold(true);
  gates.shift()(); await tick();              // the first change is confirmed while the offer is on screen
  assert.equal(sync.pending(), 1, '(the delete waits behind the offer)');
  sync.rewind(mark);
  assert.equal(sync.pending(), 0, 'Undo forgets the delete it offered, even though the queue moved under it');
  assert.deepEqual(sync.current().lists[0].tasks.map(task => task.text), ['Keep me', 'Sent first']);
  sync.hold(false);
  // settling (signing out) waits for a change that is already on its way, instead of calling it lost
  sync.record([{ type: 'add_item', listId: 'ada-1', id: 't-3', text: 'On its way' }]);
  sync.flush(); await tick();
  let waiting = null;
  sync.settle().then(left => { waiting = left; });
  await tick();
  assert.equal(waiting, null, 'it waits for the answer');
  gates.shift()(); await tick();
  assert.equal(waiting, 0, 'and then nothing is waiting');
  assert.ok(server.lists[0].tasks.some(task => task.text === 'On its way'));
  sync.stop();
});

test('two tabs signed in to one account: neither drops the changes the other queued, and Undo takes back only its own', async t => {
  globalThis.window = new EventTarget();
  globalThis.document = Object.assign(new EventTarget(), { visibilityState: 'visible' });
  t.after(() => { delete globalThis.window; delete globalThis.document; });
  const memory = new Map();
  const storage = { getItem: key => (memory.has(key) ? memory.get(key) : null), setItem: (key, value) => { memory.set(key, String(value)); }, removeItem: key => { memory.delete(key); } };
  const server = doc([list('ada-1', 'Ada\'s list', [['t-1', 'Hers']])]), seen = new Set();
  let version = 2, offline = false;
  t.mock.method(globalThis, 'fetch', async (path, init) => {
    if (offline) throw new TypeError('Failed to fetch');
    const reply = body => new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } });
    if (path === '/api/state') return reply({ version, doc: server });
    for (const { opId, op } of JSON.parse(init.body).ops) if (!seen.has(opId)) { seen.add(opId); applyOp(server, op); }
    return reply({ version: ++version, doc: server, results: [] });
  });
  // the storage event a browser sends the other tabs when one of them writes
  const told = () => window.dispatchEvent(Object.assign(new Event('storage'), { key: 'quiet-list-account' }));
  const changes = [];
  const a = createAccountSync({ storage, onChange: () => changes.push('a'), onStatus: () => {} });
  assert.equal(await a.begin('ada'), true);
  const b = createAccountSync({ storage, onChange: () => changes.push('b'), onStatus: () => {} });
  assert.equal(b.resume(), 'ada');
  assert.equal(await b.begin('ada'), true);
  offline = true;
  a.record([{ type: 'add_item', listId: 'ada-1', id: 't-a', text: 'Offline in tab A' }]); told();
  b.record([{ type: 'add_item', listId: 'ada-1', id: 't-b', text: 'Offline in tab B' }]); told();
  const queued = () => JSON.parse(memory.get('quiet-list-account')).queue.map(entry => entry.op.text).sort();
  assert.deepEqual(queued(), ['Offline in tab A', 'Offline in tab B'], 'the stored queue keeps both tabs\' changes');
  assert.ok(changes.includes('a'), 'a tab shows what another queued');
  assert.deepEqual(a.current().lists[0].tasks.map(task => task.text).sort(), ['Hers', 'Offline in tab A', 'Offline in tab B']);
  // Undo in tab A after tab B queued another change: A takes back its own, never B's
  const mark = a.mark();
  a.record([{ type: 'delete_item', listId: 'ada-1', itemId: 't-1' }]); told();
  b.record([{ type: 'add_item', listId: 'ada-1', id: 't-b2', text: 'Second in tab B' }]); told();
  a.rewind(mark); told();
  assert.deepEqual(queued(), ['Offline in tab A', 'Offline in tab B', 'Second in tab B']);
  // tab A is closed; tab B comes back online and sends everything, once
  a.stop();
  offline = false;
  assert.equal(await b.settle(), 0);
  assert.deepEqual(server.lists[0].tasks.map(task => task.text).sort(), ['Hers', 'Offline in tab A', 'Offline in tab B', 'Second in tab B']);
  assert.deepEqual(queued(), [], 'and nothing is left waiting');
  b.stop();
});

test('retry delay: 2 seconds doubling to a minute, or what the server asks for, within ten minutes', () => {
  assert.deepEqual([1, 2, 3, 4, 5, 6, 7, 40].map(n => retryDelay(n)), [2000, 4000, 8000, 16000, 32000, 60000, 60000, 60000]);
  assert.equal(RETRY_FIRST_MS, 2000);
  assert.equal(RETRY_MOST_MS, 60000);
  assert.equal(retryDelay(1, '30'), 30000, 'Retry-After in seconds');
  assert.equal(retryDelay(1, ' 45 '), 45000);
  assert.equal(retryDelay(6, '5'), 60000, 'never sooner than the backoff');
  assert.equal(retryDelay(1, '86400'), 600000, 'never longer than ten minutes, whatever a header says');
  const now = Date.parse('2026-12-16T10:00:00Z');
  assert.equal(retryDelay(1, 'Wed, 16 Dec 2026 10:03:00 GMT', now), 180000, 'Retry-After as a date');
  for (const nonsense of [null, undefined, '', 'soon', '1.5', 'Wed, 16 Dec 2026 09:00:00 GMT']) assert.equal(retryDelay(2, nonsense, now), 4000, `Retry-After ${JSON.stringify(nonsense)} is ignored`);
});

test('changes the server cannot take now are tried again less and less often, never from a hidden tab, and at once when someone asks', async t => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: 1_000_000 });
  globalThis.window = new EventTarget();
  globalThis.document = Object.assign(new EventTarget(), { visibilityState: 'visible' });
  t.after(() => { delete globalThis.window; delete globalThis.document; });
  const memory = new Map();
  const storage = { getItem: key => (memory.has(key) ? memory.get(key) : null), setItem: (key, value) => { memory.set(key, String(value)); }, removeItem: key => { memory.delete(key); } };
  const adaDoc = doc([list('ada-1', 'Ada\'s list')]);
  const start = Date.now(), sends = [];
  let answer = { status: 500 };
  t.mock.method(globalThis, 'fetch', async path => {
    const reply = (status, body, headers = {}) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', ...headers } });
    if (path === '/api/state') return reply(200, { version: 2, doc: adaDoc });
    sends.push((Date.now() - start) / 1000);
    if (answer === 'offline') throw new TypeError('Failed to fetch');
    return answer.status === 200 ? reply(200, { version: 3, doc: adaDoc, results: [] }) : reply(answer.status, { error: 'Busy. Try again.' }, answer.retryAfter ? { 'retry-after': answer.retryAfter } : {});
  });
  const settle = async () => { for (let i = 0; i < 6; i++) await new Promise(resolve => setImmediate(resolve)); };
  const pass = async seconds => { for (let i = 0; i < seconds * 4; i++) { t.mock.timers.tick(250); await settle(); } };
  const at = () => (Date.now() - start) / 1000;
  const since = moment => sends.filter(second => second >= moment);
  const sync = createAccountSync({ storage, onChange: () => {}, onStatus: () => {} });
  assert.equal(await sync.begin('ada'), true);
  const change = text => sync.record([{ type: 'add_item', listId: 'ada-1', id: crypto.randomUUID(), text }]);

  for (const status of [500, 503, 409, 429, 408]) {
    sends.length = 0;
    answer = { status };
    const from = at();
    change(`Waiting through a ${status}`);
    await pass(3);
    assert.deepEqual(since(from).map(s => s - from), [0.25, 2.25], `${status}: sent at once, then once more 2 seconds later; not a request every 50 ms`);
    await pass(185);
    assert.deepEqual(since(from).map(s => s - from), [0.25, 2.25, 6.25, 14.25, 30.25, 62.25, 122.25, 182.25], `${status}: each wait twice the last, up to a minute`);
    // hidden: nothing at all, however long
    document.visibilityState = 'hidden'; document.dispatchEvent(new Event('visibilitychange'));
    const hidden = at();
    await pass(600);
    assert.deepEqual(since(hidden), [], `${status}: a hidden tab asks nothing`);
    // back on screen: one try at once, and the app flickering in and out adds nothing while the server's pause lasts
    document.visibilityState = 'visible'; document.dispatchEvent(new Event('visibilitychange'));
    await settle();
    const back = at();
    assert.deepEqual(since(hidden), [back], `${status}: shown again, it tries once straight away`);
    for (let i = 0; i < 50; i++) { document.dispatchEvent(new Event('visibilitychange')); window.dispatchEvent(new Event('focus')); window.dispatchEvent(new Event('online')); }
    await pass(30);
    assert.deepEqual(since(hidden), [back], `${status}: fifty wake-ups in the pause send nothing more`);
    // the server is well again: the next try gets through, and the queue is empty
    answer = { status: 200 };
    await pass(31);
    assert.deepEqual(since(hidden), [back, back + 60], `${status}: the next try comes a minute later and gets through`);
    assert.equal(sync.pending(), 0);
  }

  // the server says how long to wait
  sends.length = 0;
  answer = { status: 503, retryAfter: '120' };
  let from = at();
  change('Waiting as asked');
  await pass(200);
  answer = { status: 200 };
  await pass(150);
  assert.deepEqual(since(from).map(s => s - from), [0.25, 120.25, 240.25], 'Retry-After is honoured');
  assert.equal(sync.pending(), 0);

  // after a good answer the waits start small again; someone signing out sends at once, pause or not
  sends.length = 0;
  answer = { status: 429 };
  from = at();
  change('Waiting, then sent on purpose');
  await pass(7);
  assert.deepEqual(since(from).map(s => s - from), [0.25, 2.25, 6.25]);
  answer = { status: 200 };
  await sync.flush();
  assert.equal(sends.length, 4, 'a request made on purpose does not wait out the pause');
  assert.equal(sync.pending(), 0);

  // no answer at all (offline): backs off too, and coming back online sends at once
  sends.length = 0;
  answer = 'offline';
  from = at();
  change('Typed offline');
  await pass(7);
  assert.deepEqual(since(from).map(s => s - from), [0.25, 2.25, 6.25]);
  answer = { status: 200 };
  window.dispatchEvent(new Event('online'));
  await settle();
  assert.equal(sends.length, 4, 'back online: sent straight away, without waiting for the next try');
  assert.equal(sync.pending(), 0);
  sync.stop();
});

test('the app has one version constant', () => {
  assert.match(APP_VERSION, /^\d+\.\d+\.\d+$/);
});
