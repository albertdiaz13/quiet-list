// Bringing lists in from other apps: reading pasted text and files, and the one batch of changes that adds them.
// Every fixture is invented.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseCsv, readDay, readImport, planImport, nameFromFile, matchFor, stripMark, columnDayFirst, localDayFirst, ACCOUNT_BYTES_MAX } from '../dist/importers.js';
import { applyOp, validate, sample, sweptOf, LIMITS } from '../dist/model.js';
import { startServer } from '../server/node.js';

const NOW = new Date(2026, 11, 17, 10, 0);          // Thursday 17 December 2026, local time
let n = 0;
const newId = () => `id-${++n}`;
const doc = () => validate({ version: 2, lists: [
  { id: 'l1', name: 'Groceries', color: 'sage', tasks: [{ id: 't1', text: 'Oat milk', done: false }] },
  { id: 'l2', name: 'Shared trip', color: 'sky', tasks: [], shared: { role: 'member', with: 'robin' } },
] });

test('CSV: quotes, doubled quotes, line breaks inside quotes, semicolons, a byte-order mark', () => {
  assert.deepEqual(parseCsv('\uFEFFa,b\r\n"x, y","say ""hi"""\n"two\nlines",3\n\n'), [['a', 'b'], ['x, y', 'say "hi"'], ['two\nlines', '3']]);
  assert.deepEqual(parseCsv('title;done\nBread;yes'), [['title', 'done'], ['Bread', 'yes']]);
  assert.deepEqual(parseCsv('title\tlist\nBread\tShop'), [['title', 'list'], ['Bread', 'Shop']]);
});

test('dates as other apps write them', () => {
  assert.deepEqual(readDay('2026-12-24', NOW), { date: '2026-12-24' });
  assert.deepEqual(readDay('2026-12-24T09:30:00', NOW), { date: '2026-12-24', time: '09:30' });
  assert.deepEqual(readDay('2026-12-24 00:00:00', NOW), { date: '2026-12-24' });
  assert.deepEqual(readDay('12/24/2026', NOW), { date: '2026-12-24' });
  assert.deepEqual(readDay('24/12/2026', NOW), { date: '2026-12-24' });
  assert.deepEqual(readDay('24.12.2026', NOW), { date: '2026-12-24' });
  assert.deepEqual(readDay('Dec 24 2026', NOW), { date: '2026-12-24' });
  assert.deepEqual(readDay('24 December 2026 3pm', NOW), { date: '2026-12-24', time: '15:00' });
  assert.deepEqual(readDay('Jan 5', NOW), { date: '2027-01-05' });              // no year: the next one
  assert.deepEqual(readDay('tomorrow', NOW), { date: '2026-12-18' });
  assert.equal(readDay('every monday', NOW), 'repeat');
  assert.equal(readDay('every day', NOW), 'repeat');
  assert.equal(readDay('2026-02-30', NOW), null);
  assert.equal(readDay('soon-ish', NOW), null);
  assert.equal(readDay('', NOW), null);
});

test('plain lines become one list, named by the caller', () => {
  const found = readImport('Return the library books\nBook a haircut\n\n  Water the fern  ', { name: 'From my notes', now: NOW });
  assert.equal(found.kind, 'text');
  assert.deepEqual(found.lists, [{ name: 'From my notes', tasks: [
    { text: 'Return the library books', done: false }, { text: 'Book a haircut', done: false }, { text: 'Water the fern', done: false }] }]);
});

test('Markdown checklists: headings start lists, ticked boxes are done, indented items are steps', () => {
  const found = readImport([
    '# Weekend', '- [ ] Fix the squeaky hinge', '  - [x] Buy oil', '  - [ ] Find the screwdriver', '- [x] Pick a trail',
    '## Someday', '* Learn three ukulele chords', '1. Build a birdhouse', '- ~~Try the noodle place~~',
  ].join('\n'), { now: NOW });
  assert.equal(found.lists.length, 2);
  assert.deepEqual(found.lists[0], { name: 'Weekend', tasks: [
    { text: 'Fix the squeaky hinge', done: false, steps: [{ text: 'Buy oil', done: true }, { text: 'Find the screwdriver', done: false }] },
    { text: 'Pick a trail', done: true }] });
  assert.deepEqual(found.lists[1].tasks.map(t => [t.text, t.done]), [['Learn three ukulele chords', false], ['Build a birdhouse', false], ['Try the noodle place', true]]);
});

test('a list copied as text: a title over marked items, "Name:" lines, reminders glyphs', () => {
  const copied = readImport('Groceries\n\n☐ Lemons\n☑ Rice\n✓ Basil\n\nHardware:\n○ Picture hooks\n◦ Sandpaper', { now: NOW });
  assert.deepEqual(copied.lists.map(l => [l.name, l.tasks.map(t => `${t.done ? 'x' : ' '} ${t.text}`)]), [
    ['Groceries', ['  Lemons', 'x Rice', 'x Basil']], ['Hardware', ['  Picture hooks', '  Sandpaper']]]);
  // a fourth indented item under a task is a task of its own: a task holds three steps
  const deep = readImport('- Plan party\n  - a\n  - b\n  - c\n  - d', { name: 'X', now: NOW });
  assert.deepEqual(deep.lists[0].tasks.map(t => [t.text, t.steps?.length ?? 0]), [['Plan party', 3], ['d', 0]]);
});

test('Todoist CSV: tasks, sub-tasks as steps, sections and comments skipped, dates read, repeats counted', () => {
  const csv = [
    'TYPE,CONTENT,DESCRIPTION,PRIORITY,INDENT,AUTHOR,RESPONSIBLE,DATE,DATE_LANG,TIMEZONE',
    'section,Kitchen,,,,,,,,',
    'task,Descale the kettle,,4,1,Sam (1),,Dec 28 2026,en,Europe/London',
    'task,Buy descaler,,4,2,Sam (1),,,en,Europe/London',
    'note,Use the citric one,,,,Sam (1),,,,',
    'task,"Wipe the hob, then the oven door",Both sides,1,1,Sam (1),,every saturday,en,Europe/London',
    '',
    'task,Call the plumber,,4,1,Sam (1),,2026-12-21,en,Europe/London',
  ].join('\n');
  const found = readImport(csv, { name: nameFromFile('home_chores.csv'), now: NOW });
  assert.equal(found.kind, 'todoist');
  assert.deepEqual(found.lists, [{ name: 'Home chores', tasks: [
    { text: 'Descale the kettle', done: false, due: { date: '2026-12-28' }, steps: [{ text: 'Buy descaler', done: false }] },
    { text: 'Wipe the hob, then the oven door', done: false },
    { text: 'Call the plumber', done: false, due: { date: '2026-12-21' } }] }]);
  assert.deepEqual(found.left, { notes: 2, repeats: 1, dates: 0, labels: 0, sections: 1, deadlines: 0 });
});

test('Todoist CSV: labels come off the task and are counted, as are sections, deadlines and dates in another language', () => {
  const csv = [
    'TYPE,CONTENT,DESCRIPTION,PRIORITY,INDENT,AUTHOR,RESPONSIBLE,DATE,DATE_LANG,TIMEZONE,DURATION,DURATION_UNIT,DEADLINE,DEADLINE_LANG',
    'section,Kitchen,,,,,,,,,,,,',
    'task,Descale the kettle @home @weekend,,4,1,Kim (2),,28. Dez 2026,de,Europe/Berlin,,,,',
    'section,Garden,,,,,,,,,,,,',
    'task,Rake the leaves,,4,1,Kim (2),,jeden Samstag,de,Europe/Berlin,,,2027-01-10,de',
    'task,Email kim@example.org about the hedge,,4,1,Kim (2),,,de,Europe/Berlin,,,,',
  ].join('\n');
  const found = readImport(csv, { name: 'Haus', now: NOW });
  assert.deepEqual(found.lists[0].tasks.map(t => t.text), ['Descale the kettle', 'Rake the leaves', 'Email kim@example.org about the hedge']);
  assert.deepEqual(found.left, { notes: 0, repeats: 0, dates: 2, labels: 1, sections: 2, deadlines: 1 });
});

test('slash dates are read one way per file: day first if any date says so, else month first, else the device decides', () => {
  const uk = '"Subject","Due Date"\n"Renew car tax","05/01/2027"\n"Book dentist","20/01/2027"\n"Pay council tax","01/02/2027"';
  assert.deepEqual(readImport(uk, { now: NOW }).lists[0].tasks.map(t => t.due.date), ['2027-01-05', '2027-01-20', '2027-02-01']);
  const us = 'title,due\nA,05/01/2027\nB,01/20/2027\nC,01/02/2027';
  assert.deepEqual(readImport(us, { now: NOW, dayFirst: true }).lists[0].tasks.map(t => t.due.date), ['2027-05-01', '2027-01-20', '2027-01-02']);
  const unsure = 'title,due\nA,05/01/2027\nB,01-02-2027';
  assert.deepEqual(readImport(unsure, { now: NOW, dayFirst: true }).lists[0].tasks.map(t => t.due.date), ['2027-01-05', '2027-02-01']);
  assert.deepEqual(readImport(unsure, { now: NOW, dayFirst: false }).lists[0].tasks.map(t => t.due.date), ['2027-05-01', '2027-01-02']);
  assert.equal(columnDayFirst(['', 'soon', '3.4.2027'], 'device'), 'device');
  assert.equal(localDayFirst('en-US'), false);
  assert.equal(localDayFirst('en-GB'), true);
  assert.equal(localDayFirst('de-DE'), true);
  // a due date that cannot be read is counted, never guessed
  assert.deepEqual(readImport('title,due\nA,next blue moon\nB,', { now: NOW }).left, { notes: 0, repeats: 0, dates: 1 });
});

test('dash bullets as Word, mail and phones write them; Smart paste strips the same marks', () => {
  const found = readImport('Shopping:\n– Lemons\n— Basil\n• Rice\n– Bread', { now: NOW });
  assert.deepEqual(found.lists.map(l => [l.name, l.tasks.map(t => t.text)]), [['Shopping', ['Lemons', 'Basil', 'Rice', 'Bread']]]);
  assert.deepEqual(readImport('Shopping\n– Lemons\n– Basil', { now: NOW }).lists.map(l => [l.name, l.tasks.length]), [['Shopping', 2]]);
  assert.deepEqual(['- [ ] a', '1. [x] b', '  – c', '☐ d', '* e', '2) f', '-5 degrees outside'].map(stripMark), ['a', 'b', 'c', 'd', 'e', 'f', '-5 degrees outside']);
});

test('a CSV with a header row: list column groups, done and status columns, notes counted', () => {
  const csv = [
    'Title,List,Completed,Due date,Notes',
    'Lemons,Groceries,false,,',
    'Rice,Groceries,TRUE,,',
    'Renew passport,Admin,no,12/30/2026,Photos first',
    'File receipts,Admin,yes,,',
    'Loose task,,,,',
  ].join('\r\n');
  const found = readImport(csv, { name: 'tasks', now: NOW });
  assert.equal(found.kind, 'csv');
  assert.deepEqual(found.lists.map(l => [l.name, l.tasks.map(t => `${t.done ? 'x' : ' '} ${t.text}${t.due ? ' @' + t.due.date : ''}`)]), [
    ['Groceries', ['  Lemons', 'x Rice']], ['Admin', ['  Renew passport @2026-12-30', 'x File receipts']], ['tasks', ['  Loose task']]]);
  assert.equal(found.left.notes, 1);
  // a status column and a completed-date column, as task exports write them
  const outlookish = readImport('"Subject","Due Date","Date Completed","Status"\n"Pay rent","1/1/2027","","Not Started"\n"Old thing","","12/1/2026","Completed"', { name: 'Tasks', now: NOW });
  assert.deepEqual(outlookish.lists[0].tasks, [{ text: 'Pay rent', done: false, due: { date: '2027-01-01' } }, { text: 'Old thing', done: true }]);
  assert.deepEqual(readImport('task,done\nA,not done\nB,done\nC,x', { now: NOW }).lists[0].tasks.map(t => t.done), [false, true, true]);
});

test('odd input never throws, and nothing empty comes through', () => {
  for (const text of ['', '   \n\n', ',,,\n,,', '"unterminated', '# Only a heading', 'TYPE,CONTENT\nsection,Nothing', '\u0000\u0001']) {
    assert.doesNotThrow(() => readImport(text, { now: NOW }));
  }
  assert.deepEqual(readImport('# Only a heading', { now: NOW }).lists, []);
  const long = readImport('x'.repeat(5000), { now: NOW });
  assert.equal(long.lists[0].tasks[0].text.length, LIMITS.text);
});

test('planning: new lists by default, merged into yours only when asked, never into a list shared with you', () => {
  n = 0;
  const found = readImport('# Groceries\n- Lemons\n- [x] Rice\n# shared trip\n- Passport\n# Admin\n- Renew passport', { now: NOW });
  const state = doc();
  const apart = planImport(state, found.lists, { newId });
  assert.deepEqual(apart.added.map(a => [a.name, a.tasks, a.merged]), [['Groceries', 2, false], ['shared trip', 1, false], ['Admin', 1, false]]);
  assert.deepEqual(apart.ops.map(op => op.type), ['import_lists', 'import_lists', 'import_lists']);
  const merged = planImport(state, found.lists, { merge: true, newId });
  assert.deepEqual(merged.added.map(a => [a.name, a.merged]), [['Groceries', true], ['shared trip', false], ['Admin', false]]);
  assert.equal(matchFor(state, ' GROCERIES ').id, 'l1');
  assert.equal(matchFor(state, 'Shared trip'), null);
});

test('applying a plan: one batch, done tasks kept done but never counted as cleared, steps and dates kept', () => {
  n = 0;
  const state = doc();
  const found = readImport('# Groceries\n- Lemons\n- [x] Rice\n# Admin\n- [ ] Renew passport\n  - [x] Photos\n- [x] File receipts', { now: NOW });
  found.lists[1].tasks[0].due = { date: '2026-12-30', time: '09:00' };
  const { ops } = planImport(state, found.lists, { merge: true, newId });
  for (const op of ops) applyOp(state, op);
  assert.deepEqual(state.lists.map(l => [l.name, l.tasks.map(t => t.text)]), [
    ['Groceries', ['Oat milk', 'Lemons', 'Rice']], ['Shared trip', []], ['Admin', ['Renew passport', 'File receipts']]]);
  const admin = state.lists[2];
  assert.deepEqual(admin.tasks[0].due, { date: '2026-12-30', time: '09:00' });
  assert.deepEqual(admin.tasks[0].steps.map(s => [s.text, s.done]), [['Photos', true]]);
  assert.equal(validate(structuredClone(state)).lists.length, 3);
  // sweeping what came in done counts nothing
  const before = sweptOf(state);
  applyOp(state, { type: 'award_sweep', listId: admin.id });
  applyOp(state, { type: 'clear_done', listId: admin.id });
  assert.equal(sweptOf(state), before);
  // the same batch sent twice (a retry) adds nothing more
  const again = structuredClone(state);
  for (const op of ops.filter(op => op.type === 'import_tasks')) applyOp(again, op);
  assert.equal(again.lists[0].tasks.length, 3);
});

test('the import_tasks change refuses malformed tasks and respects a full list', () => {
  const state = doc();
  assert.throws(() => applyOp(state, { type: 'import_tasks', listId: 'l1', tasks: 'nope' }), /Invalid change/);
  assert.throws(() => applyOp(state, { type: 'import_tasks', listId: 'l1', tasks: [{ id: 'a1', text: ' ', done: false }] }), /Invalid change/);
  assert.throws(() => applyOp(state, { type: 'import_tasks', listId: 'l1', tasks: [{ id: 'bad id!', text: 'x', done: false }] }), /Invalid change/);
  assert.throws(() => applyOp(state, { type: 'import_tasks', listId: 'nope', tasks: [] }), /List not found/);
  assert.equal(state.lists[0].tasks.length, 1);
});

test('a plan never goes past the list limit, and says how many lists did not fit', () => {
  const state = sample();
  const lists = Array.from({ length: LIMITS.lists }, (_, i) => ({ name: `Imported ${i}`, tasks: [{ text: 'x', done: false }] }));
  const plan = planImport(state, lists, { newId: () => crypto.randomUUID() });
  assert.equal(plan.added.length, LIMITS.lists - state.lists.length);
  assert.equal(plan.skipped, state.lists.length);
  for (const op of plan.ops) applyOp(state, op);
  assert.equal(state.lists.length, LIMITS.lists);
});

test('past the list limit, the lists left out are not counted as cut tasks; turning merge on recolours nothing else', () => {
  const state = sample();
  while (state.lists.length < LIMITS.lists - 2) applyOp(state, { type: 'add_list', name: `Mine ${state.lists.length}`, color: 'sky' });
  const plan = planImport(state, [{ name: 'A', tasks: [{ text: 'a', done: false }] }, { name: 'B', tasks: [{ text: 'b', done: false }] }, { name: 'C', tasks: [{ text: 'c', done: false }] }], { newId });
  assert.deepEqual([plan.added.length, plan.skipped, plan.cut, plan.why], [2, 1, 0, null]);
  const lists = [{ name: 'Groceries', tasks: [{ text: 'Rice', done: false }] }, { name: 'Weekend', tasks: [{ text: 'Hike', done: false }] }, { name: 'Errands', tasks: [{ text: 'Post', done: false }] }];
  const colours = merge => planImport(doc(), lists, { merge, newId }).added.filter(a => !a.merged).map(a => [a.name, a.color]);
  assert.deepEqual(colours(true), colours(false).slice(1));
});

test('signed in: a plan stops at what the account has room for, and says that is why', () => {
  const state = sample();
  const lists = [{ name: 'Work', tasks: Array.from({ length: 3000 }, (_, i) => ({ text: `Work task ${i} `.padEnd(120, '.'), done: false })) }];
  const room = 200_000;
  const plan = planImport(state, lists, { room, newId: () => crypto.randomUUID() });
  assert.equal(plan.why, 'account');
  assert.ok(plan.cut > 0 && plan.added[0].tasks > 0);
  const before = JSON.stringify(state).length;
  for (const op of plan.ops) applyOp(state, op);
  const grew = JSON.stringify(state).length - before;
  assert.ok(grew <= room, `grew by ${grew}`);
  assert.ok(grew > room * 0.97, `left room unused: grew by ${grew}`);
  assert.equal(planImport(sample(), lists, { room: 0, newId }).added.length, 0);
  // the limit the plan works to is the server's own
  assert.match(readFileSync(new URL('../server/app.js', import.meta.url), 'utf8'), new RegExp(`MAX_DOC_BYTES = ${ACCOUNT_BYTES_MAX.toLocaleString('en').replace(/,/g, '_')};`));
});

test('a very large import is cut to what one batch can carry, and says how much was left out', () => {
  const lists = Array.from({ length: 6 }, (_, i) => ({ name: `Big ${i}`, tasks: Array.from({ length: 900 }, (_, j) => ({ text: `Task ${j} `.padEnd(300, 'x'), done: false })) }));
  const plan = planImport(sample(), lists, { newId: () => crypto.randomUUID() });
  const size = JSON.stringify(plan.ops).length;
  assert.ok(size < 1_000_000, `batch is ${size} characters`);
  assert.ok(plan.cut > 0);
  assert.equal(plan.added.reduce((n, a) => n + a.tasks, 0) + plan.cut, 6 * 900);
  assert.equal(plan.why, 'size');
  assert.ok(plan.added.every(a => a.tasks > 0));
});

test('signed in: the batch goes through the server as it is, and another device sees the lists', async () => {
  const running = await startServer({ port: 0, setupCode: 'import-test-setup', passwordIterations: 1000 });
  try {
    const call = async (cookie, method, path, body) => {
      const res = await fetch(running.url + path, { method, headers: { 'content-type': 'application/json', 'x-quiet': '1', ...(cookie ? { cookie } : {}) }, body: body && JSON.stringify(body) });
      return { cookie: res.headers.getSetCookie()[0]?.split(';')[0] ?? cookie, body: await res.json() };
    };
    const phone = await call('', 'POST', '/api/signup', { username: 'movingin', password: 'correct horse battery', setupCode: 'import-test-setup' });
    const doc = (await call(phone.cookie, 'GET', '/api/state')).body.doc;
    const own = doc.lists[0];
    const found = readImport(`# ${own.name}\n- Lemons\n- [x] Rice\n# Admin\n- Renew passport\n  - Photos`, { now: NOW });
    const { ops } = planImport(doc, found.lists, { merge: true });
    const sent = await call(phone.cookie, 'POST', '/api/ops', { ops: ops.map(change => ({ opId: crypto.randomUUID(), op: change })) });
    assert.deepEqual(sent.body.results.map(r => r.ok), [true, true]);
    const tablet = await call('', 'POST', '/api/login', { username: 'movingin', password: 'correct horse battery' });
    const seen = (await call(tablet.cookie, 'GET', '/api/state')).body.doc;
    assert.deepEqual(seen.lists.map(l => [l.name, l.tasks.map(t => `${t.done ? 'x' : ' '} ${t.text}${t.steps ? ' +' + t.steps.length : ''}`)]), [
      [own.name, ['  Lemons', 'x Rice']], ['Admin', ['  Renew passport +1']]]);
  } finally { running.server.close(); running.db.close(); }
});
