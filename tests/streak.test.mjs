// The forgiving streak: one missed day in any seven is a quiet day, worked out from the stored days and today alone.
import test from 'node:test';
import assert from 'node:assert/strict';
import { initial, validate, applyOp, sample, streakIn, streakOf, rhythmOf, daysOf, localDay, DAYS_KEPT } from '../dist/model.js';

// Day n after 2030-01-01 (a Tuesday), as the device's local date key.
const day = n => localDay(new Date(2030, 0, 1 + n));
const daysAt = (...ns) => Object.fromEntries(ns.map(n => [day(n), 1]));
const range = (from, to) => Array.from({ length: to - from + 1 }, (_, i) => from + i);
const states = r => r.week.map(d => d.state).join(' ');

test('days in a row count, and today never counts against it before it is over', () => {
  const days = daysAt(0, 1, 2);
  assert.equal(streakIn(days, day(2)).streak, 3, 'today finished');
  assert.equal(streakIn(days, day(3)).streak, 3, 'the next day, nothing finished yet: still 3');
  assert.equal(streakIn({ ...days, [day(3)]: 2 }, day(3)).streak, 4);
  assert.equal(streakIn({}, day(3)).streak, 0);
  assert.equal(streakIn(daysAt(3), day(3)).streak, 1, 'the first day starts one');
});

test('one missed day is a quiet day: absorbed, neither adding nor breaking', () => {
  const days = daysAt(0, 1, 2, 4, 5);
  const r = streakIn(days, day(5));
  assert.equal(r.streak, 5, 'five days with a finished task, the quiet day between them not counted');
  assert.equal(states(r), 'none done done done quiet done done');
  assert.equal(r.active, 5, '"5 of 7 days"');
  // yesterday missed, today not started: yesterday is already a quiet day, and the streak is waiting
  const waiting = streakIn(daysAt(0, 1, 2), day(4));
  assert.deepEqual([waiting.streak, states(waiting)], [3, 'none none done done done quiet today']);
});

test('two missed in a row, or two in the same seven days, are a real break', () => {
  const row = streakIn(daysAt(0, 1, 2), day(5));
  assert.equal(row.streak, 0, 'two days missed in a row');
  assert.equal(states(row), 'none done done done none none today', 'neither of them shown as quiet');
  assert.equal(streakIn(daysAt(0, 1, 2, 5), day(5)).streak, 1, 'and the next finished day starts again');
  // quiet days 3 apart: the second breaks it
  assert.equal(streakIn(daysAt(0, 1, 3, 4, 6, 7), day(7)).streak, 2);
  // quiet days exactly 7 apart (days 2 and 9): never two in any seven days, so both are absorbed
  const apart = streakIn(daysAt(0, 1, 3, 4, 5, 6, 7, 8, 10), day(10));
  assert.equal(apart.streak, 9);
  assert.equal(states(apart), 'done done done done done quiet done');
  // 6 apart (days 2 and 8): a break at the second
  assert.equal(streakIn(daysAt(0, 1, 3, 4, 5, 6, 7, 9), day(9)).streak, 1);
  // a break while today is still open: yesterday and the day before missed
  assert.equal(streakIn(daysAt(0, 1), day(4)).streak, 0);
  // only the streak going now has quiet days: one used before a later break is shown as missed, like the break
  const after = streakIn(daysAt(0, 1, 3, 5, 6), day(6));
  assert.deepEqual([after.streak, states(after)], [2, 'done done none done none done done']);
  const broken = streakIn(daysAt(0, 1, 2, 3, 5, 6, 7), day(9));
  assert.deepEqual([broken.streak, states(broken)], [0, 'done none done done done none today'], 'no streak: no quiet day beside it');
});

test('the best streak: the longest there has been, or the one kept from days let go', () => {
  const days = { ...Object.fromEntries(range(0, 22).map(n => [day(n), 1])), ...daysAt(40, 41) };
  const r = streakIn(days, day(41));
  assert.deepEqual([r.streak, r.best], [2, 23]);
  assert.equal(streakIn(days, day(41), 60).best, 60, 'a best kept from before the days on record');
  assert.equal(streakIn(days, day(41), 'lots').best, 23, 'a malformed floor is ignored');
  assert.equal(streakIn(days, day(22)).best, 23, 'best is never below the streak');
  assert.equal(streakIn({}, day(0)).best, 0);
});

test('local calendar days: month and year ends, clock changes, and dates ahead of today', () => {
  const days = { '2030-12-30': 1, '2030-12-31': 1, '2031-01-01': 1 };
  assert.equal(streakIn(days, '2031-01-01').streak, 3);
  assert.equal(streakIn({ '2030-03-30': 1, '2030-03-31': 1, '2030-04-01': 1 }, '2030-04-01').streak, 3, 'across a clock change and a month end');
  assert.equal(streakIn({ '2030-10-26': 1, '2030-10-27': 1, '2030-10-28': 1 }, '2030-10-28').streak, 3);
  assert.equal(streakIn({ '2032-02-28': 1, '2032-02-29': 1, '2032-03-01': 1 }, '2032-03-01').streak, 3, 'a leap day');
  // a day ahead of this device's today (finished on a phone in another time zone) is not yet
  const r = streakIn({ ...days, '2031-01-02': 1 }, '2031-01-01');
  assert.deepEqual([r.streak, r.week.at(-1)], [3, { day: '2031-01-01', state: 'done' }]);
  assert.deepEqual(r.week.map(d => d.day), ['2030-12-26', '2030-12-27', '2030-12-28', '2030-12-29', '2030-12-30', '2030-12-31', '2031-01-01']);
});

test('pure and forgiving of junk: input untouched, malformed days ignored', () => {
  const days = { ...daysAt(0, 1), bad: 3, '2030-13-01': 1, [day(2)]: 0, [day(3)]: -1, [day(4)]: 1.5, [day(5)]: '1' };
  const copy = JSON.stringify(days);
  assert.equal(streakIn(days, day(1)).streak, 2);
  assert.equal(JSON.stringify(days), copy);
  for (const junk of [null, undefined, 'days', [1, 2], 7]) assert.equal(streakIn(junk, day(0)).streak, 0, String(junk));
});

test('a hundred days can be reached: the newest 21 days in stats.days, the long record beside it', () => {
  const s = initial();
  for (const n of range(0, 119)) applyOp(s, { type: 'count_done', day: day(n) });
  assert.equal(streakOf(s, day(119)), 120);
  assert.equal(Object.keys(s.stats.days).length, 21, 'stats.days stays the shape every version knows');
  assert.equal(Object.keys(s.streak.days).length, 120);
  assert.equal(Object.keys(daysOf(s)).length, 120);
  assert.equal(rhythmOf(s, day(119)).best, 120);
  // undo the last one: one fewer today, everywhere
  applyOp(s, { type: 'count_done', day: day(119), undo: true });
  assert.equal(daysOf(s)[day(119)], undefined);
  assert.equal(streakOf(s, day(119)), 119, 'today is open again');
  assert.deepEqual(validate(JSON.parse(JSON.stringify(s))), s, 'a document written by this version loads as it was');
});

test('the record keeps DAYS_KEPT days, and the best streak outlives the days it was made of', () => {
  assert.equal(DAYS_KEPT, 400);
  const s = initial();
  for (const n of range(0, 449)) if (n !== 200 && n !== 201) applyOp(s, { type: 'count_done', day: day(n) });
  assert.equal(Object.keys(s.streak.days).length, DAYS_KEPT);
  assert.equal(s.streak.best, 200, 'the 200-day run, before the break, kept as its first days were let go');
  assert.deepEqual([streakOf(s, day(449)), rhythmOf(s, day(449)).best], [248, 248]);
  const t = initial();
  for (const n of range(0, 30)) applyOp(t, { type: 'count_done', day: day(n) });
  assert.equal('best' in t.streak, false, 'nothing kept while every day is still on record');
});

test('documents from before load byte for byte, and their days carry on', () => {
  const old = sample();
  old.stats = { cleared: 9, days: daysAt(0, 1, 2) };
  const before = JSON.stringify(old);
  const s = validate(JSON.parse(before));
  assert.equal(JSON.stringify(s), before);
  assert.equal(streakOf(s, day(3)), 3);
  applyOp(s, { type: 'count_done', day: day(4) });
  assert.equal(streakOf(s, day(4)), 4, 'day 3 was a quiet day');
  assert.deepEqual(s.stats, { cleared: 9, days: daysAt(0, 1, 2, 4) });
  assert.deepEqual(s.streak, { days: daysAt(0, 1, 2, 4) });
});

test('every write keeps the stats and record fields it does not know', () => {
  const s = initial();
  s.stats = { cleared: 2, days: daysAt(0), mood: 'calm', later: { a: 1 } };
  s.streak = { days: daysAt(0), best: 3, note: 'kept' };
  applyOp(s, { type: 'count_done', day: day(1) });
  assert.deepEqual(s.stats, { cleared: 2, days: daysAt(0, 1), mood: 'calm', later: { a: 1 } });
  assert.deepEqual(s.streak, { days: daysAt(0, 1), best: 3, note: 'kept' });
  validate(s);
  assert.deepEqual([s.stats.mood, s.streak.note], ['calm', 'kept']);
  for (const junk of [null, 'x', [1], 4]) {
    const t = initial(); t.streak = junk;
    assert.equal('streak' in validate(t), false, `a ${JSON.stringify(junk)} record is dropped`);
  }
  const t = initial(); t.streak = { days: 'none', best: -2 };
  assert.deepEqual(validate(t).streak, {}, 'malformed parts repaired, never fatal');
  const u = initial(); u.stats = [1, 2];
  assert.deepEqual(validate(u).stats, { cleared: 0 });
});

// The version before this one, still open in another tab or cached on a phone: it rebuilds `stats` to its newest
// 21 days and the fields it knows whenever it loads or writes it, and leaves `streak` alone.
test('the previous version\'s writes do not shorten the streak, the record or the best', async () => {
  const old = await import('./previous-model.mjs');
  const s = initial();
  for (const n of range(0, 59)) applyOp(s, { type: 'count_done', day: day(n) });
  s.streak.best = 70;
  const there = old.validate(JSON.parse(JSON.stringify(s)));
  old.applyOp(there, { type: 'count_done', day: day(60) });
  old.applyOp(there, { type: 'count_done', day: day(61) });
  old.applyOp(there, { type: 'count_done', day: day(61), undo: true });
  old.applyOp(there, { type: 'count_done', day: day(61) });
  assert.equal(Object.keys(there.stats.days).length, 21, 'it kept its 21 days');
  assert.equal(old.streakOf(there, day(61)), 21, 'and sees a 21-day streak itself');
  const back = validate(JSON.parse(JSON.stringify(there)));
  assert.equal(streakOf(back, day(61)), 62, 'this version still sees all 62 days');
  assert.equal(rhythmOf(back, day(61)).best, 70);
  // an undo it makes is believed: today's one taken back there
  old.applyOp(there, { type: 'count_done', day: day(61), undo: true });
  assert.equal(daysOf(validate(JSON.parse(JSON.stringify(there))))[day(61)], undefined);
  // and this version's next write brings the record up to date
  applyOp(back, { type: 'count_done', day: day(62) });
  assert.equal(Object.keys(back.streak.days).length, 63);
  assert.equal(streakOf(back, day(62)), 63);
});

test('a backup carries the record, and old changes still apply', () => {
  const s = initial();
  for (const n of range(0, 29)) applyOp(s, { type: 'count_done', day: day(n) });
  const r = initial();
  applyOp(r, { type: 'replace_all', doc: JSON.parse(JSON.stringify(s)) });
  assert.equal(streakOf(r, day(29)), 30);
  assert.throws(() => applyOp(r, { type: 'count_done', day: 'today' }), /Invalid change/);
  assert.throws(() => applyOp(r, { type: 'count_done' }), /Invalid change/);
});

// Through the server, which keeps the account's copy with this same model: a document carrying the record and a
// stats field it does not know, then a day counted the way every version sends it.
test('the server keeps the record, the best and unknown stats fields through every change', async () => {
  const { startServer } = await import('../server/node.js');
  const running = await startServer({ port: 0, setupCode: 'streak-setup-not-a-secret', passwordIterations: 1000 });
  try {
    let cookie = '';
    const call = async (method, path, body) => {
      const res = await fetch(running.url + path, { method, headers: { 'content-type': 'application/json', 'x-quiet': '1', ...(cookie ? { cookie } : {}) }, body: body && JSON.stringify(body) });
      const set = res.headers.getSetCookie(); if (set.length) cookie = set[0].split(';')[0];
      return { status: res.status, body: await res.json() };
    };
    assert.equal((await call('POST', '/api/signup', { username: 'streaksample', password: 'correct horse battery', setupCode: 'streak-setup-not-a-secret' })).status, 201);
    const doc = (await call('GET', '/api/state')).body.doc;
    const days = Object.fromEntries(range(0, 29).map(n => [day(n), 1]));
    doc.stats = { cleared: 1, days: Object.fromEntries(Object.keys(days).slice(-21).map(k => [k, 1])), mood: 'calm' };
    doc.streak = { days, best: 40 };
    const ops = [{ opId: crypto.randomUUID(), op: { type: 'replace_all', doc } }, { opId: crypto.randomUUID(), op: { type: 'count_done', day: day(30) } }];
    const res = await call('POST', '/api/ops', { ops });
    assert.deepEqual(res.body.results.map(r => r.ok), [true, true]);
    const kept = (await call('GET', '/api/state')).body.doc;
    assert.deepEqual([Object.keys(kept.stats.days).length, kept.stats.mood, Object.keys(kept.streak.days).length, kept.streak.best], [21, 'calm', 31, 40]);
    assert.deepEqual([streakOf(kept, day(30)), rhythmOf(kept, day(30)).best], [31, 40]);
  } finally { running.server.close(); running.db.close(); }
});

test('a streak longer than the record goes on counting, and its best is kept whole after it ends', () => {
  const s = initial();
  for (const n of range(0, 449)) applyOp(s, { type: 'count_done', day: day(n) });
  assert.equal(Object.keys(s.streak.days).length, DAYS_KEPT);
  assert.deepEqual(s.streak.carry, { day: day(49), run: 50 }, 'how far it had come by the last day let go');
  assert.deepEqual([streakOf(s, day(449)), rhythmOf(s, day(449)).best], [450, 450]);
  assert.equal(streakOf(s, day(450)), 450, 'the next day, still waiting');
  assert.deepEqual([daysOf(s), rhythmOf(s, day(450))], [daysOf(structuredClone(s)), rhythmOf(structuredClone(s), day(450))], 'what a tick keeps is what reading afresh finds');
  for (const n of range(452, 454)) applyOp(s, { type: 'count_done', day: day(n) });
  assert.deepEqual([streakOf(s, day(454)), rhythmOf(s, day(454)).best, s.streak.best], [3, 450, 450], 'two missed in a row ended it; the best is whole');
  assert.deepEqual(validate(JSON.parse(JSON.stringify(s))), s);
  // a quiet day just before the days let go still counts against a second one just after them
  const q = initial();
  for (const n of range(0, 405)) if (n !== 2 && n !== 7) applyOp(q, { type: 'count_done', day: day(n) });
  assert.deepEqual(q.streak.carry, { day: day(4), run: 4, quiet: day(2) });
  assert.equal(streakOf(q, day(405)), 398, 'quiet days 5 apart: a break at day 7');
  // a malformed carry is dropped, and one that does not fit before the days is ignored
  for (const junk of ['x', { day: 'soon', run: 3 }, { day: day(1), run: -1 }, { day: day(5), run: 2, quiet: day(9) }]) {
    const t = initial(); t.streak = { days: daysAt(10), carry: junk };
    assert.equal('carry' in validate(t).streak, false, JSON.stringify(junk));
  }
  assert.equal(streakIn(daysAt(10, 11), day(11), 0, { day: day(9), run: 30 }).streak, 32);
  assert.equal(streakIn(daysAt(10, 11), day(11), 0, { day: day(10), run: 30 }).streak, 2, 'a carry inside the days is ignored');
});

test('the streak is worked out once per change of its days, not on every tick', () => {
  const s = initial();
  for (const n of range(0, 29)) applyOp(s, { type: 'count_done', day: day(n) });
  const r = rhythmOf(s, day(29));
  applyOp(s, { type: 'count_done', day: day(29) });
  assert.equal(rhythmOf(s, day(29)), r, 'a second task today: the same days, so the same streak, not worked out again');
  assert.deepEqual([daysOf(s)[day(29)], s.stats.days[day(29)], s.streak.days[day(29)]], [2, 2, 2]);
  applyOp(s, { type: 'count_done', day: day(29), undo: true });
  applyOp(s, { type: 'count_done', day: day(29), undo: true });
  assert.deepEqual([daysOf(s)[day(29)], streakOf(s, day(29)), streakOf(s, day(30))], [undefined, 29, 29], 'both undone: today open again');
  applyOp(s, { type: 'count_done', day: day(30) });
  assert.deepEqual([streakOf(s, day(30)), rhythmOf(s, day(30)).week.at(-2).state], [30, 'quiet']);
});
