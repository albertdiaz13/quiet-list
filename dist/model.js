// Quiet List data model. Pure functions over a plain JSON document: no DOM, no storage.
//
// Every exported mutation is shaped like one call a future owner-scoped API / MCP tool
// would make (add_item, update_item, move_item, …). Ids are client-generated UUIDs so
// retries are idempotent, ordering is expressed relative to a neighbour ("before X")
// rather than by index, and every record carries a `rev` counter for optimistic
// concurrency. Dates appear only where the owner asks for them: an optional due date on a task,
// and a per-day count of finished tasks for the streak.

export const STORAGE_KEY = 'quiet-list-v1'; // storage slot name; schema version lives in the document
export const SCHEMA_VERSION = 2;
export const COLORS = ['lavender', 'sage', 'peach', 'sky', 'rose', 'teal', 'coral', 'gold', 'lime', 'mint', 'cobalt', 'plum',
  'crimson', 'pink', 'magenta', 'terracotta', 'orange', 'marigold', 'butter', 'olive', 'green', 'forest', 'aqua', 'navy',
  'indigo', 'purple', 'mauve', 'brown', 'graphite', 'silver'];
export const LIMITS = { lists: 100, tasks: 10000, name: 80, text: 2000 };

const id = () => crypto.randomUUID();
const ID_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;
// Callers may supply their own id (a UUID made on the device) so a retried request cannot duplicate.
function freshId(state, given) {
  if (given == null) return id();
  if (typeof given !== 'string' || !ID_PATTERN.test(given)) throw Error('Invalid id.');
  if (hasId(state, given)) throw Error('That id is already in use.');
  return given;
}
export function hasId(state, anyId) {
  return state.lists.some(l => l.id === anyId || l.tasks.some(t => t.id === anyId));
}
const isRev = n => Number.isInteger(n) && n >= 1;

const newList = (name, color, listId = id()) => ({ id: listId, name, color, rev: 1, tasks: [] });

export function initial() {
  return {
    version: SCHEMA_VERSION,
    lists: [
      newList('Everything on my mind', 'lavender'),
      newList('Home & me', 'sage'),
      newList('Ideas for later', 'peach'),
    ],
  };
}

// What a brand-new account starts with: one empty list.
export function starter() {
  return { version: SCHEMA_VERSION, lists: [newList('Brain dump', 'lavender')] };
}

// Invented demo content. Nothing here describes a real person.
export function sample() {
  const state = { version: SCHEMA_VERSION, lists: [] };
  const fill = (name, color, open, done = []) => {
    const list = createList(state, name, color);
    for (const text of open) addTask(list, text);
    for (const text of done) addTask(list, text).done = true;
  };
  fill('Brain dump', 'lavender', [
    'Find the charger for the old camera',
    'Label the spice jars',
    'Ask about a bike tune-up',
    'Return the library books',
    'Look up how sourdough starters work',
  ], ['Water the fern']);
  fill('Weekend', 'peach', [
    'Tomatoes from the market',
    'Fix the squeaky door hinge',
    'Pick a trail for Sunday',
  ]);
  fill('Someday', 'teal', [
    'Learn three chords on the ukulele',
    'Try the noodle place by the station',
    'Build a birdhouse',
  ]);
  fill('Gift ideas', 'rose', []);
  return state;
}
// "See an example", offered once the first run's list is swept clean: the sample lists that show the app lived in
// (an empty one teaches nothing there).
export const example = () => sample().lists.filter(list => list.tasks.length);

// The first run: one real list that teaches by doing, in place of the sample lists. Five tasks, so that sweeping them
// together is the first clean sweep and reaches the first reward (Fireworks, at 5 tasks cleared: rewards.js).
// Each task's kind names the gesture it teaches, in the words for a touch screen and for a mouse (`touch: false`).
// `ids` ({ list, right, add, drag, left, sweep }) plants it again exactly as before: until it is changed it is not
// stored, like the sample lists.
export const WELCOME = [
  ['right', 'Swipe me right to finish', 'Drag me right to finish'],
  ['add', 'Tap + or pull down to add your own', 'Type above or press N to add your own'],
  ['drag', 'Hold and drag to reorder', 'Drag my handle to reorder'],
  ['left', 'Swipe me left for more', 'Drag me left for more'],
  ['sweep', 'All done? Pull up from the bottom to sweep', 'All done? Press Sweep clean'],
];
export function welcome(ids = {}, { touch = true } = {}) {
  const list = newList('Start here', 'cobalt', ids.list ?? id());
  list.tasks = WELCOME.map(([kind, onTouch, onMouse]) => ({ id: ids[kind] ?? id(), text: touch ? onTouch : onMouse, done: false, rev: 1 }));
  return validate({ version: SCHEMA_VERSION, lists: [list] });
}

// Validates a stored or imported document and upgrades version 1 in place.
// Returns the same object so callers can keep their reference.
export function validate(data) {
  if (!data || (data.version !== 1 && data.version !== SCHEMA_VERSION) || !Array.isArray(data.lists)
    || !data.lists.length || data.lists.length > LIMITS.lists) {
    throw Error('This is not a supported Quiet List backup.');
  }
  const ids = new Set();
  for (const list of data.lists) {
    if (!list || typeof list.id !== 'string' || !list.id || ids.has(list.id) || typeof list.name !== 'string'
      || !list.name.trim() || list.name.length > LIMITS.name || !Array.isArray(list.tasks)
      || list.tasks.length > LIMITS.tasks) {
      throw Error('A list in this file cannot be read, so nothing was changed.');
    }
    ids.add(list.id);
    if (!COLORS.includes(list.color)) list.color = COLORS[0];
    if (!isRev(list.rev)) list.rev = 1;
    if ('icon' in list && !okIcon(list.icon)) delete list.icon;
    for (const task of list.tasks) {
      if (!task || typeof task.id !== 'string' || !task.id || ids.has(task.id) || typeof task.text !== 'string'
        || !task.text.trim() || task.text.length > LIMITS.text || typeof task.done !== 'boolean') {
        throw Error('A task in this file cannot be read, so nothing was changed.');
      }
      ids.add(task.id);
      if (!isRev(task.rev)) task.rev = 1;
      if ('steps' in task) { task.steps = cleanSteps(task.steps); if (!task.steps.length) delete task.steps; }
      if ('due' in task) { const due = cleanDue(task.due); if (due) task.due = due; else delete task.due; }
      if ('star' in task && task.star !== true) delete task.star;
      if ('swept' in task && task.swept !== true) delete task.swept;
    }
  }
  // Optional extras. Anything malformed in them is dropped rather than refusing the whole document.
  // (`fresh` is a marker from earlier versions. Nothing reads or writes it now; a document that carries it keeps it.)
  for (const list of data.lists) if ('fresh' in list && list.fresh !== false) delete list.fresh;
  for (const list of data.lists) { if ('link' in list && (typeof list.link !== 'string' || !list.link)) delete list.link; }
  if ('trash' in data) data.trash = cleanTrash(data.trash);
  if ('proposals' in data) { data.proposals = cleanProposals(data.proposals); if (!data.proposals.length) delete data.proposals; }
  if ('stats' in data) data.stats = cleanStats(data);
  if ('tally' in data) data.tally = cleanTally(data);
  if ('streak' in data) { if (isPlain(data.streak)) data.streak = cleanStreak(data); else delete data.streak; }
  data.version = SCHEMA_VERSION;
  return data;
}

// ---- sub-steps: a few small checkable steps under one task ----
export const STEP_MAX = 3;
export const STEP_TEXT = 200;
function cleanSteps(steps) {
  if (!Array.isArray(steps)) return [];
  const seen = new Set();
  return steps.filter(step => {
    if (!step || typeof step.id !== 'string' || !ID_PATTERN.test(step.id) || seen.has(step.id)) return false;
    if (typeof step.text !== 'string' || !step.text.trim() || step.text.length > STEP_TEXT || typeof step.done !== 'boolean') return false;
    seen.add(step.id);
    return true;
  }).slice(0, STEP_MAX).map(step => ({ id: step.id, text: step.text, done: step.done }));
}
export const stepsOf = task => (Array.isArray(task.steps) ? task.steps : []);
function cleanStepText(text) {
  text = String(text ?? '').trim();
  if (!text || text.length > STEP_TEXT) throw Error(`Write a step, up to ${STEP_TEXT} characters.`);
  return text;
}

// ---- a list's emoji: one picture beside its name, optional ----
const PICTURE = /\p{Extended_Pictographic}|\p{Regional_Indicator}/u;
export function okIcon(value) {
  if (typeof value !== 'string' || !value || value.length > 16 || /\s/.test(value) || !PICTURE.test(value)) return false;
  if (typeof Intl !== 'undefined' && Intl.Segmenter) return [...new Intl.Segmenter('en', { granularity: 'grapheme' }).segment(value)].length === 1;
  return true;
}

// ---- due dates: a day, an optional time, and whether to be reminded ----
// `date` and `time` are the owner's own wall clock (what is shown). `at` is the same moment as a timestamp,
// worked out on the device that set it, so a server can send the reminder without knowing anyone's time zone.
const DATE = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/, TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
export function cleanDue(due) {
  if (!due || typeof due !== 'object' || typeof due.date !== 'string' || !DATE.test(due.date)) return null;
  const out = { date: due.date };
  if (due.time != null) { if (typeof due.time !== 'string' || !TIME.test(due.time)) return null; out.time = due.time; }
  if (due.at != null) { if (!Number.isInteger(due.at) || due.at < 0 || due.at > 8.64e15) return null; out.at = due.at; }
  if (due.remind === true && out.time && out.at != null) out.remind = true;
  if (due.repeat != null) {
    if (!REPEATS.includes(due.repeat)) return null;
    out.repeat = due.repeat;
    if (due.repeat === 'month' && due.day != null) { if (!Number.isInteger(due.day) || due.day < 1 || due.day > 31) return null; out.day = due.day; }
  }
  return out;
}
export const dueOf = task => (task && task.due && typeof task.due.date === 'string' ? task.due : null);

// ---- repeating tasks: finishing one brings it back on its next date ----
export const REPEATS = ['day', 'weekday', 'week', 'month'];
const pad2 = n => String(n).padStart(2, '0');
const toDay = date => { const [y, m, d] = date.split('-').map(Number); return new Date(Date.UTC(y, m - 1, d)); };
const fromDay = d => `${d.getUTCFullYear()}-${pad2(d.getUTCMonth() + 1)}-${pad2(d.getUTCDate())}`;
const lastOfMonth = (y, m) => new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
/**
 * The next due date of a repeating task: at least one step on, and after `today` (YYYY-MM-DD) when given,
 * so a daily task finished three days late comes back tomorrow, not yesterday. Monthly ones keep their
 * day of the month (the 31st falls on the last day of shorter months). A time and reminder move with it.
 */
export function nextDue(due, today = null) {
  const clean = cleanDue(due);
  if (!clean?.repeat) return null;
  const anchor = clean.day ?? toDay(clean.date).getUTCDate();
  const step = d => {
    if (clean.repeat === 'day') return new Date(d.getTime() + 864e5);
    if (clean.repeat === 'week') return new Date(d.getTime() + 7 * 864e5);
    if (clean.repeat === 'weekday') { let n = new Date(d.getTime() + 864e5); while ([0, 6].includes(n.getUTCDay())) n = new Date(n.getTime() + 864e5); return n; }
    const y = d.getUTCFullYear(), m = d.getUTCMonth() + 1;
    const year = y + Math.floor(m / 12), month = m % 12;
    return new Date(Date.UTC(year, month, Math.min(anchor, lastOfMonth(year, month))));
  };
  const from = toDay(clean.date);
  let next = step(from);
  if (today && DATE.test(today)) for (let i = 0; i < 2000 && fromDay(next) <= today; i++) next = step(next);
  const out = { ...clean, date: fromDay(next) };
  if (clean.repeat === 'month') out.day = anchor;
  if (clean.at != null) out.at = clean.at + Math.round((next - from) / 864e5) * 864e5;
  return out;
}

// ---- dates typed into a task: "dentist fri 3pm", "pay rent tomorrow", "call mum in 2 weeks" ----
const WEEKDAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
const DAY_WORD = { monday: 1, mon: 1, tuesday: 2, tues: 2, tue: 2, wednesday: 3, weds: 3, wed: 3, thursday: 4, thurs: 4, thur: 4, thu: 4, friday: 5, fri: 5, saturday: 6, sunday: 0 };
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const MONTH_RE = '(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)';
const NUM_WORD = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10 };
const LEAD = String.raw`(?:\b(?:on|by|due|this|for)\s+)?`;
/**
 * Finds a date and/or time written in a task. Returns { date, time?, text, found } where `text` is the task
 * without them and `found` the words that were read, or null when there is nothing (or nothing would be left).
 * English, whole words only; the person always sees what was read and can undo it before adding.
 */
export function parseWhen(input, now = new Date()) {
  const text = String(input ?? '');
  const today = new Date(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()));
  const plus = n => new Date(today.getTime() + n * 864e5);
  const spans = [];
  let date = null, time = null;
  const take = (re, fn) => {
    if (date && time) return;
    const m = re.exec(text);
    if (!m || spans.some(([a, b]) => m.index < b && m.index + m[0].length > a)) return;
    const got = fn(m);
    if (!got) return;
    if (got.date && !date) date = got.date;
    if (got.time && !time) time = got.time;
    spans.push([m.index, m.index + m[0].length]);
  };
  const hhmm = (h, min = 0) => (h >= 0 && h <= 23 && min >= 0 && min <= 59 ? `${pad2(h)}:${pad2(min)}` : null);
  // times
  take(new RegExp(String.raw`(?:\bat\s+)?\b(\d{1,2})(?::([0-5]\d))?\s*(am|pm|a\.m\.|p\.m\.)(?![\w])`, 'i'), m => {
    let h = Number(m[1]); const pm = /^p/i.test(m[3]);
    if (h < 1 || h > 12) return null;
    if (h === 12) h = pm ? 12 : 0; else if (pm) h += 12;
    return { time: hhmm(h, Number(m[2] ?? 0)) };
  });
  take(/(?:\bat\s+)?\b([01]?\d|2[0-3]):([0-5]\d)\b/i, m => ({ time: hhmm(Number(m[1]), Number(m[2])) }));
  take(/\b(?:at\s+)?(noon|midday)\b/i, () => ({ time: '12:00' }));
  take(/\bat\s+(\d{1,2})\b(?![:\/.]\d)/i, m => { let h = Number(m[1]); if (h < 1 || h > 12) return null; if (h <= 7) h += 12; return { time: hhmm(h) }; });
  // dates
  take(new RegExp(LEAD + String.raw`\b(today|tonight)\b`, 'i'), m => ({ date: fromDay(today), ...(/tonight/i.test(m[1]) ? { time: '20:00' } : {}) }));
  take(new RegExp(LEAD + String.raw`\b(tomorrow|tmrw|tmr|tomorow)\b`, 'i'), () => ({ date: fromDay(plus(1)) }));
  take(new RegExp(String.raw`\bin\s+(\d{1,3}|an?|one|two|three|four|five|six|seven|eight|nine|ten)\s+(days?|weeks?|months?)\b`, 'i'), m => {
    const n = NUM_WORD[m[1].toLowerCase()] ?? Number(m[1]);
    if (!n || n > 400) return null;
    if (/^month/i.test(m[2])) { const d = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth() + n, 1)); d.setUTCDate(Math.min(today.getUTCDate(), lastOfMonth(d.getUTCFullYear(), d.getUTCMonth()))); return { date: fromDay(d) }; }
    return { date: fromDay(plus(/^week/i.test(m[2]) ? n * 7 : n)) };
  });
  take(/\bnext\s+week\b/i, () => ({ date: fromDay(plus(((8 - today.getUTCDay()) % 7) || 7)) }));        // the coming Monday
  take(/\b(?:this|on|by|for|at)\s+(?:the\s+)?weekend\b/i, () => ({ date: fromDay(plus((6 - today.getUTCDay() + 7) % 7)) }));
  take(new RegExp(String.raw`(?:\b(on|by|due|this|next)\s+)?\b(monday|mon|tuesday|tues|tue|wednesday|weds|wed|thursday|thurs|thur|thu|friday|fri|saturday|sunday|sat|sun)\b`, 'i'), m => {
    const word = m[2].toLowerCase();
    if ((word === 'sat' || word === 'sun') && !m[1]) return null;      // "sun cream", "sat down"
    const want = DAY_WORD[word] ?? WEEKDAYS.indexOf(word);
    let ahead = (want - today.getUTCDay() + 7) % 7;
    if (ahead === 0 && m[1] && /next/i.test(m[1])) ahead = 7;
    return { date: fromDay(plus(ahead)) };
  });
  const monthDay = (mi, d) => {
    if (d < 1 || d > 31) return null;
    let y = today.getUTCFullYear();
    if (d > lastOfMonth(y, mi)) return null;
    if (Date.UTC(y, mi, d) < today.getTime()) y += 1;
    if (d > lastOfMonth(y, mi)) return null;
    return { date: `${y}-${pad2(mi + 1)}-${pad2(d)}` };
  };
  take(new RegExp(LEAD + String.raw`\b${MONTH_RE}\.?\s+(\d{1,2})(?:st|nd|rd|th)?\b`, 'i'), m => monthDay(MONTHS.indexOf(m[1].slice(0, 3).toLowerCase()), Number(m[2])));
  take(new RegExp(LEAD + String.raw`\b(\d{1,2})(?:st|nd|rd|th)?\s+(?:of\s+)?${MONTH_RE}\b`, 'i'), m => monthDay(MONTHS.indexOf(m[2].slice(0, 3).toLowerCase()), Number(m[1])));
  take(/\b(?:on|by|due)\s+(\d{1,2})\/(\d{1,2})\b(?!\/)/i, m => monthDay(Number(m[1]) - 1, Number(m[2])));       // "on 12/24", never "1/2 cup
  if (!date && !time) return null;
  if (!date) {                                    // a time alone: today if it is still ahead, otherwise tomorrow
    const [h, mm] = time.split(':').map(Number);
    date = fromDay(h * 60 + mm > now.getHours() * 60 + now.getMinutes() ? today : plus(1));
  }
  spans.sort((a, b) => a[0] - b[0]);
  let rest = '', at = 0;
  for (const [a, b] of spans) { rest += text.slice(at, a); at = b; }
  rest = (rest + text.slice(at)).replace(/\s+([,.;:!?])/g, '$1').replace(/\s{2,}/g, ' ').replace(/^[\s,;:-]+|[\s,;:-]+$/g, '').trim();
  if (!rest) return null;
  return { date, ...(time ? { time } : {}), text: rest, found: spans.map(([a, b]) => text.slice(a, b).trim()) };
}

// ---- the streak: how many tasks were finished on each recent day (the owner's local dates) ----
// Two places hold the days. `stats.days` keeps the newest 21 days with a finished task, as every version has (and
// as earlier versions, still open in a tab or cached on a phone, rebuild it whenever they write it). `streak`,
// beside `stats` where those versions leave it alone, keeps the long record (up to DAYS_KEPT days, so the 30, 50
// and 100-day marks can be reached), the best streak once its days are let go, and `carry`: how far the streak
// going now had come by the last of its days let go, so a streak longer than the record goes on counting.
// Reading takes `stats.days` as the truth from its oldest day on, and the record for the days before it.
export const DAYS_KEPT = 400;
const DAYS_SHORT = 21;
const isPlain = v => !!v && typeof v === 'object' && !Array.isArray(v);
const dayKeys = days => (isPlain(days) ? Object.entries(days).filter(([k, n]) => DATE.test(k) && Number.isInteger(n) && n > 0 && n <= 100000).map(([k]) => k).sort() : []);
function cleanDays(days, kept = DAYS_KEPT, keys = dayKeys(days)) {
  return dayMap(keys.slice(-kept), k => days[k]);
}
// The days named by `keys`, in their order (built by assignment: much quicker than fromEntries for a year of days).
function dayMap(keys, count) {
  const out = {};
  for (const k of keys) out[k] = count(k);
  return out;
}
// Every day known (`days`, and `keys` newest last), up to DAYS_KEPT. A tick, the Lists screen and Rewards all ask,
// so it is worked out once per change of the stored days and kept: a write always makes new day objects (none is
// changed in place), and count_done hands over what it wrote.
let known = { recent: undefined, record: undefined, keys: [], days: {} };
function allDays(doc) {
  const recentIn = doc.stats?.days, recordIn = isPlain(doc.streak) ? doc.streak.days : undefined;
  if (recentIn === known.recent && recordIn === known.record) return known;
  const recent = dayKeys(recentIn), from = recent[0], older = dayKeys(recordIn).filter(k => !from || k < from);
  const keys = [...older, ...recent].slice(-DAYS_KEPT);
  known = { recent: recentIn, record: recordIn, keys, days: dayMap(keys, k => (from && k >= from ? recentIn[k] : recordIn[k])) };
  return known;
}
const okBest = n => (Number.isInteger(n) && n > 0 ? Math.min(n, 100000) : 0);
const okCarry = c => (isPlain(c) && typeof c.day === 'string' && DATE.test(c.day) && okBest(c.run) === c.run
  && (c.quiet === undefined || (typeof c.quiet === 'string' && DATE.test(c.quiet) && c.quiet < c.day)) ? c : null);
// The one place the record is written: its days (all of `days`, up to DAYS_KEPT). As days are let go, the best
// streak is kept so it outlives them (only one that has ended: the one going now is still counted from its days,
// and an Undo can still take a day off it), and so is how far the one going now had come. Fields this version
// does not know are kept.
function cleanStreak(doc, days = isPlain(doc.streak) ? doc.streak.days : null, keys = dayKeys(days), count = k => days[k]) {
  const out = { ...(isPlain(doc.streak) ? doc.streak : {}) }, gone = keys.length - DAYS_KEPT;
  let best = okBest(out.best), carry = okCarry(out.carry);
  if (gone > 0) {
    best = Math.max(best, walk(keys, dayNumber(keys.at(-1)), carry).closed);
    const cut = walk(keys.slice(0, gone), dayNumber(keys[gone - 1]), carry);
    carry = cut.run ? { day: dayAt(cut.last), run: cut.run, ...(cut.lastQuiet > -Infinity ? { quiet: dayAt(cut.lastQuiet) } : {}) } : null;
  }
  if (keys.length) out.days = dayMap(keys.slice(-DAYS_KEPT), count); else delete out.days;
  if (best) out.best = best; else delete out.best;
  if (carry) out.carry = carry; else delete out.carry;
  return out;
}
// ---- the tallies: done tasks swept away, and clean sweeps (a sweep that leaves nothing open) ----
// They live in `tally` ({ swept, sweeps, lists }), beside `stats` rather than in it: earlier versions rebuild
// `stats` from the fields they know every time they write it, so a tab or a cached phone still running one would
// wipe anything new kept there, while they leave a top-level field they do not know alone.
// `stats.cleared` is from before sweeping counted tasks: whole lists cleared, still worth something. `tally.lists`
// holds it as it stood when the first sweep was counted, and from then on is the value read: an earlier version
// still open in another tab goes on adding to `stats.cleared`, and that must not add to tasks cleared.
const TALLY_MAX = 1_000_000;
const tally = n => (Number.isInteger(n) && n >= 0 ? Math.min(n, TALLY_MAX) : 0);
export const clearedOf = state => tally(state.stats?.cleared);
const isTally = t => !!t && typeof t === 'object' && !Array.isArray(t);
const listsOf = state => (isTally(state.tally) && Number.isInteger(state.tally.lists) ? tally(state.tally.lists) : clearedOf(state));
// Tasks cleared, the one number rewards unlock at. A list cleared the old way counts as five tasks.
export const sweptOf = state => (isTally(state.tally) ? tally(state.tally.swept) : 0) + 5 * listsOf(state);
export const cleanSweepsOf = state => (isTally(state.tally) ? tally(state.tally.sweeps) : 0) + listsOf(state);
// The one place the tallies are written: every field kept (repaired if need be), the old lists frozen; `change` holds the new values.
function cleanTally(doc, change = {}) {
  const was = isTally(doc.tally) ? doc.tally : {};
  return { swept: tally(change.swept ?? was.swept), sweeps: tally(change.sweeps ?? was.sweeps), lists: listsOf(doc) };
}
// The one place stats are written (the streak's newest days, and the old count of lists cleared, as they always
// were). Fields this version does not know are kept as they are.
function cleanStats(doc, change = {}) {
  const stats = { ...(isPlain(doc.stats) ? doc.stats : {}), ...change };
  const out = { ...stats, cleared: tally(stats.cleared) };
  const days = cleanDays(stats.days, DAYS_SHORT);
  if (Object.keys(days).length) out.days = days; else delete out.days;
  return out;
}
// Every day known, newest last, up to DAYS_KEPT (shared, so read only).
export const daysOf = state => allDays(state).days;
const dayKey = date => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
export const localDay = (when = new Date()) => dayKey(when);

// A forgiving streak, worked out from the days alone and today (the device's local day). One missed day in any
// seven is a quiet day: it neither adds to the streak nor breaks it. A second one within the same seven days is a
// break, and so are two missed in a row. Today never counts against it: it is not over yet. The streak counts the
// days with a finished task; `best` is the longest there has been (or `floor`, the best kept from days let go).
// `carry` is how far the streak had come by the last of its days let go ({ day, run, quiet }, the record's).
// `week` is the last seven days, today last: 'done', 'quiet' (only the streak going now has quiet days), 'none',
// or 'today' while nothing is finished yet.
const DAY_MS = 86_400_000;
const dayNumber = key => Date.UTC(+key.slice(0, 4), +key.slice(5, 7) - 1, +key.slice(8, 10)) / DAY_MS;
const dayAt = n => new Date(n * DAY_MS).toISOString().slice(0, 10);
export const streakIn = (days, today, floor = 0, carry = null) => rhythmIn(dayKeys(days), today, floor, carry);
function rhythmIn(keys, today, floor, carry) {
  const now = dayNumber(today), done = new Set(keys);
  const from = okCarry(carry) && (!keys.length || carry.day < keys[0]) ? carry : null;      // (one that fits before the days)
  const { run, top, quiet } = walk(keys, now, from);
  const week = Array.from({ length: 7 }, (_, i) => {
    const n = now - 6 + i, day = dayAt(n);
    return { day, state: done.has(day) ? 'done' : quiet.has(n) ? 'quiet' : n === now ? 'today' : 'none' };
  });
  return { streak: run, best: Math.max(top, okBest(floor)), week, active: week.filter(d => d.state === 'done').length };
}
// One pass over the days up to today, from a carry if there is one: the streak going now (`run`) and its quiet
// days, the longest (`top`), the longest that has ended (`closed`), and where it stopped (`last`, `lastQuiet`).
function walk(keys, now, carry = null) {
  const quiet = new Set();
  let run = carry?.run ?? 0, top = run, closed = 0, last = carry ? dayNumber(carry.day) : -Infinity;
  let lastQuiet = carry?.quiet ? dayNumber(carry.quiet) : -Infinity;
  const missed = gap => {
    if (gap === 1 && run > 0 && last + 1 - lastQuiet >= 7) { lastQuiet = last + 1; quiet.add(lastQuiet); }
    else if (gap > 0) { closed = Math.max(closed, run); run = 0; lastQuiet = -Infinity; quiet.clear(); }
  };
  for (const key of keys) {
    const day = dayNumber(key);
    if (day > now) break;                                  // ahead of this device's today (another time zone)
    if (day <= last) continue;                             // already in the carry
    missed(day - last - 1);
    run += 1; top = Math.max(top, run); last = day;
  }
  missed(now - last - 1);                                  // the days since, today aside
  return { run, top, closed, quiet, last, lastQuiet };
}
// The streak as the app shows it, worked out once per change of the days or of today.
let rhythm = {};
export function rhythmOf(state, today = localDay()) {
  const { keys } = allDays(state), record = isPlain(state.streak) ? state.streak : {};
  if (rhythm.keys !== keys || rhythm.today !== today || rhythm.best !== record.best || rhythm.carry !== record.carry) {
    rhythm = { keys, today, best: record.best, carry: record.carry, value: rhythmIn(keys, today, record.best, record.carry) };
  }
  return rhythm.value;
}
export const streakOf = (state, today = localDay()) => rhythmOf(state, today).streak;

// ---- suggestions from a connected assistant ----
// An assistant can only propose. Nothing changes until the owner approves a proposal in the app.
export const PROPOSAL_MAX = 20;
const okId = value => typeof value === 'string' && ID_PATTERN.test(value);
function cleanProposal(p) {
  if (!p || !okId(p.id) || !okId(p.listId)) return null;
  const reason = typeof p.reason === 'string' ? p.reason.trim().slice(0, 200) : '';
  if (p.kind === 'merge') {
    if (!okId(p.keepId) || !Array.isArray(p.removeIds) || !p.removeIds.length || p.removeIds.length > 10 || !p.removeIds.every(okId)) return null;
    if (p.removeIds.includes(p.keepId) || new Set(p.removeIds).size !== p.removeIds.length) return null;
    const out = { id: p.id, kind: 'merge', listId: p.listId, keepId: p.keepId, removeIds: [...p.removeIds], reason };
    if (p.text != null) { if (!okText(p.text, LIMITS.text)) return null; out.text = p.text.trim(); }
    return out;
  }
  if (p.kind === 'reorder') {
    if (!Array.isArray(p.order) || p.order.length < 2 || p.order.length > 500 || !p.order.every(okId) || new Set(p.order).size !== p.order.length) return null;
    return { id: p.id, kind: 'reorder', listId: p.listId, order: [...p.order], reason };
  }
  return null;
}
function cleanProposals(list) {
  if (!Array.isArray(list)) return [];
  const seen = new Set();
  return list.map(cleanProposal).filter(p => p && !seen.has(p.id) && seen.add(p.id)).slice(0, PROPOSAL_MAX);
}
export const proposalsOf = state => (Array.isArray(state.proposals) ? state.proposals : []);
// Does a proposal still describe the list as it is now? (Tasks may have changed since it was made.)
export function proposalFits(state, p) {
  const list = state.lists.find(l => l.id === p.listId);
  if (!list) return false;
  const open = new Set(list.tasks.filter(t => !t.done).map(t => t.id));
  if (p.kind === 'merge') return open.has(p.keepId) && p.removeIds.every(id => open.has(id));
  return p.order.filter(id => open.has(id)).length >= 2;
}

// ---- recently deleted ----
// Deleted tasks and lists wait here for TRASH_DAYS before they are dropped for good. The day number
// is housekeeping only; it is never shown, and lists and tasks themselves still carry no dates.
export const TRASH_DAYS = 30;
export const TRASH_MAX = 200;
const DAY = 86400000;
const okText = (value, max) => typeof value === 'string' && !!value.trim() && value.length <= max;
const okTask = task => !!task && typeof task.id === 'string' && !!task.id && okText(task.text, LIMITS.text) && typeof task.done === 'boolean';
function cleanTrash(trash) {
  if (!Array.isArray(trash)) return [];
  const seen = new Set();
  return trash.filter(entry => {
    if (!entry || typeof entry.id !== 'string' || !ID_PATTERN.test(entry.id) || seen.has(entry.id) || !Number.isInteger(entry.at)) return false;
    seen.add(entry.id);
    if (entry.kind === 'task') return typeof entry.listId === 'string' && okText(entry.listName, LIMITS.name) && okTask(entry.task);
    if (entry.kind === 'list') {
      const list = entry.list;
      return !!list && typeof list.id === 'string' && !!list.id && okText(list.name, LIMITS.name) && Array.isArray(list.tasks)
        && list.tasks.length <= LIMITS.tasks && list.tasks.every(okTask);
    }
    return false;
  }).slice(0, TRASH_MAX);
}
export const trashOf = state => (Array.isArray(state.trash) ? state.trash : []);
function toTrash(state, entry, now) {
  const today = Math.floor(now / DAY);
  // The entry id comes from the deleted thing's own id, so the device and the server agree on it.
  const record = { ...entry, at: today };
  state.trash = [record, ...trashOf(state).filter(e => e.id !== record.id && today - e.at <= TRASH_DAYS)].slice(0, TRASH_MAX);
}
// A task coming back from the bin or a backup: fresh id if its old one is taken, steps kept if they are sound.
function revive(state, task) {
  const steps = cleanSteps(task.steps), due = cleanDue(task.due);
  return { id: hasId(state, task.id) ? id() : task.id, text: task.text.trim(), done: task.done, rev: 1, ...(steps.length ? { steps } : {}), ...(due ? { due } : {}), ...(task.swept === true ? { swept: true } : {}) };
}
const plainTask = task => ({ id: task.id, text: task.text, done: task.done, ...(stepsOf(task).length ? { steps: stepsOf(task).map(s => ({ ...s })) } : {}), ...(dueOf(task) ? { due: { ...task.due } } : {}), ...(task.star === true ? { star: true } : {}), ...(task.swept === true ? { swept: true } : {}) });

function cleanName(name) {
  name = String(name ?? '').trim();
  if (!name || name.length > LIMITS.name) throw Error(`Give your list a name, up to ${LIMITS.name} characters.`);
  return name;
}

function cleanText(text) {
  text = String(text ?? '').trim();
  if (!text || text.length > LIMITS.text) throw Error('Write a thought, up to 2,000 characters.');
  return text;
}

function findList(state, listId) {
  const list = state.lists.find(l => l.id === listId);
  if (!list) throw Error('List not found.');
  return list;
}

function findTask(list, taskId) {
  const task = list.tasks.find(t => t.id === taskId);
  if (!task) throw Error('Task not found.');
  return task;
}

// Moves `item` so it sits directly before the record with id `beforeId`, or last when null.
function placeBefore(array, item, beforeId, missing) {
  if (beforeId === item.id) return;
  if (beforeId != null && !array.some(x => x.id === beforeId)) throw Error(missing);
  array.splice(array.indexOf(item), 1);
  const at = beforeId == null ? array.length : array.findIndex(x => x.id === beforeId);
  array.splice(at, 0, item);
}

export function createList(state, name, color = COLORS[0], listId = null, icon = null) {
  name = cleanName(name);
  if (state.lists.length >= LIMITS.lists) throw Error(`You can have up to ${LIMITS.lists} lists. Delete one you no longer need first.`);
  const list = newList(name, COLORS.includes(color) ? color : COLORS[0], freshId(state, listId));
  if (icon != null && okIcon(icon)) list.icon = icon;
  state.lists.push(list);
  return list;
}

export function updateList(state, listId, patch) {
  const list = findList(state, listId);
  const name = 'name' in patch ? cleanName(patch.name) : list.name;
  if ('color' in patch && !COLORS.includes(patch.color)) throw Error('Pick one of the list colours.');
  if ('icon' in patch && patch.icon !== '' && !okIcon(patch.icon)) throw Error('Pick one emoji for the list.');
  list.name = name;
  if ('color' in patch) list.color = patch.color;
  if ('icon' in patch) { if (patch.icon) list.icon = patch.icon; else delete list.icon; }
  list.rev += 1;
  return list;
}

export function deleteList(state, listId) {
  const list = findList(state, listId);
  if (state.lists.length === 1) throw Error('Keep at least one list.');
  state.lists.splice(state.lists.indexOf(list), 1);
  return list;
}

export function moveList(state, listId, beforeId = null) {
  const list = findList(state, listId);
  placeBefore(state.lists, list, beforeId, 'List not found.');
  return list;
}

export function addTask(list, text, { top = false, id: taskId = null, state = null } = {}) {
  text = cleanText(text);
  if (list.tasks.length >= LIMITS.tasks) throw Error('This list is full.');
  const task = { id: state ? freshId(state, taskId) : id(), text, done: false, rev: 1 };
  if (top) list.tasks.unshift(task); else list.tasks.push(task);
  return task;
}

export function updateTask(list, taskId, patch) {
  const task = findTask(list, taskId);
  const text = 'text' in patch ? cleanText(patch.text) : task.text;
  task.text = text;
  if ('done' in patch) task.done = !!patch.done;
  if ('star' in patch) { if (patch.star) task.star = true; else delete task.star; }
  task.rev += 1;
  return task;
}

export function deleteTask(list, taskId) {
  const task = findTask(list, taskId);
  list.tasks.splice(list.tasks.indexOf(task), 1);
  return task;
}

export function moveTask(list, taskId, beforeId = null) {
  const task = findTask(list, taskId);
  placeBefore(list.tasks, task, beforeId, 'Task not found.');
  return task;
}

export function clearDone(list) {
  const before = list.tasks.length;
  list.tasks = list.tasks.filter(t => !t.done);
  return before - list.tasks.length;
}

// ---- changes as data ----
// One plain object per change. The app applies these locally and queues them for the server;
// the server applies the same objects to the signed-in owner's lists. Unknown fields are ignored,
// unknown types are refused.
const has = (op, key) => Object.prototype.hasOwnProperty.call(op, key);
function patchOf(op, rules) {
  const patch = {};
  for (const [key, type] of Object.entries(rules)) {
    if (!has(op, key)) continue;
    if (typeof op[key] !== type) throw Error('Invalid change.');
    patch[key] = op[key];
  }
  if (!Object.keys(patch).length) throw Error('Nothing to change.');
  return patch;
}

export function applyOp(state, op, now = Date.now()) {
  if (!op || typeof op !== 'object' || typeof op.type !== 'string') throw Error('Invalid change.');
  const list = () => findList(state, op.listId);
  const before = () => (op.beforeId == null ? null : op.beforeId);
  switch (op.type) {
    case 'add_list': {
      if (typeof op.id === 'string' && state.lists.some(l => l.id === op.id)) return state;   // already applied
      const made = createList(state, op.name, op.color, op.id, typeof op.icon === 'string' ? op.icon : null);
      // Optional position. If the neighbour has gone meanwhile, the new list simply stays last.
      if (op.beforeId != null && state.lists.some(l => l.id === op.beforeId)) placeBefore(state.lists, made, op.beforeId, 'List not found.');
      return state;
    }
    case 'update_list': updateList(state, op.listId, patchOf(op, { name: 'string', color: 'string', icon: 'string' })); return state;
    case 'delete_list': {
      const gone = deleteList(state, op.listId);
      toTrash(state, { id: `l-${gone.id}`.slice(0, 64), kind: 'list', list: { id: gone.id, name: gone.name, color: gone.color, ...(gone.icon ? { icon: gone.icon } : {}), tasks: gone.tasks.map(plainTask) } }, now);
      return state;
    }
    case 'move_list': moveList(state, op.listId, before()); return state;
    case 'add_item': {
      const target = list();
      if (typeof op.id === 'string' && target.tasks.some(t => t.id === op.id)) return state;  // already applied
      const made = addTask(target, op.text, { top: op.top === true, id: op.id, state });
      if (op.beforeId != null && target.tasks.some(t => t.id === op.beforeId)) placeBefore(target.tasks, made, op.beforeId, 'Task not found.');
      return state;
    }
    case 'update_item': updateTask(list(), op.itemId, patchOf(op, { text: 'string', done: 'boolean', star: 'boolean' })); return state;
    case 'delete_item': {
      const from = list();
      const gone = deleteTask(from, op.itemId);
      toTrash(state, { id: `t-${gone.id}`.slice(0, 64), kind: 'task', listId: from.id, listName: from.name, task: plainTask(gone) }, now);
      return state;
    }
    case 'transfer_item': {
      const from = list();
      const to = findList(state, op.toListId);
      if (from === to) return state;
      if (to.tasks.length >= LIMITS.tasks) throw Error('That list is full.');
      const moving = deleteTask(from, op.itemId);
      moving.rev += 1;
      to.tasks.unshift(moving);
      return state;
    }
    case 'move_item': moveTask(list(), op.itemId, before()); return state;
    case 'clear_done': {
      const from = list();
      for (const task of from.tasks.filter(t => t.done).reverse()) {
        toTrash(state, { id: `t-${task.id}`.slice(0, 64), kind: 'task', listId: from.id, listName: from.name, task: plainTask(task) }, now);
      }
      clearDone(from);
      return state;
    }
    case 'restore_trash': {
      const entry = trashOf(state).find(e => e.id === op.trashId);
      if (!entry) return state;                                                               // already restored or expired
      if (entry.kind === 'task') {
        const home = state.lists.find(l => l.id === entry.listId) ?? state.lists[0];
        if (home.tasks.length >= LIMITS.tasks) throw Error('That list is full.');
        home.tasks.unshift(revive(state, entry.task));
      } else {
        if (state.lists.length >= LIMITS.lists) throw Error(`You can have up to ${LIMITS.lists} lists. Delete one you no longer need first.`);
        const back = newList(entry.list.name.trim(), COLORS.includes(entry.list.color) ? entry.list.color : COLORS[0], hasId(state, entry.list.id) ? id() : entry.list.id);
        if (okIcon(entry.list.icon)) back.icon = entry.list.icon;
        state.lists.push(back);
        for (const task of entry.list.tasks) back.tasks.push(revive(state, task));
      }
      state.trash = trashOf(state).filter(e => e.id !== entry.id);
      return state;
    }
    case 'empty_trash': state.trash = []; return state;
    // A pointer to a list someone else shared (server use only; see server/app.js).
    case 'link_list': {
      if (state.lists.some(l => l.id === op.id)) return state;
      if (!okId(op.id) || typeof op.owner !== 'string' || !op.owner) throw Error('Invalid change.');
      if (state.lists.length >= LIMITS.lists) throw Error(`You can have up to ${LIMITS.lists} lists. Delete one you no longer need first.`);
      state.lists.push({ id: op.id, name: cleanName(op.name), color: COLORS.includes(op.color) ? op.color : COLORS[0], rev: 1, tasks: [], link: op.owner });
      return state;
    }
    // A due date (and, with a time, a reminder) on one task. null removes it.
    case 'set_due': {
      const task = findTask(list(), op.itemId);
      if (op.due == null) { if (!task.due) return state; delete task.due; }
      else { const due = cleanDue(op.due); if (!due) throw Error('That date is not valid.'); task.due = due; }
      task.rev += 1;
      return state;
    }
    // One more (or, after an undo, one fewer) task finished on a given local day. Kept for DAYS_KEPT days: the
    // newest in `stats.days` (where every version looks), all of them in the record.
    case 'count_done': {
      if (typeof op.day !== 'string' || !DATE.test(op.day)) throw Error('Invalid change.');
      const { keys, days } = allDays(state), n = Math.max(0, (days[op.day] ?? 0) + (op.undo === true ? -1 : 1));
      // (another tick on a day already counted leaves the days themselves, and so the streak, as they were)
      const next = n && days[op.day] ? keys : keys.filter(k => k !== op.day).concat(n ? [op.day] : []).sort();
      const count = k => (k === op.day ? n : days[k]);
      state.stats = cleanStats(state, { days: dayMap(next.slice(-DAYS_SHORT), count) });
      state.streak = cleanStreak(state, null, next, count);
      known = { recent: state.stats.days, record: state.streak.days, keys: next.length > DAYS_KEPT ? next.slice(-DAYS_KEPT) : next, days: state.streak.days ?? {} };
      return state;
    }
    case 'unlink_list': state.lists = state.lists.filter(l => !(l.id === op.listId && l.link)); return state;
    case 'add_step': {
      const task = findTask(list(), op.itemId);
      const steps = stepsOf(task);
      if (typeof op.id === 'string' && steps.some(s => s.id === op.id)) return state;               // already applied
      if (steps.length >= STEP_MAX) throw Error(`A task holds up to ${STEP_MAX} steps.`);
      if (!okId(op.id)) throw Error('Invalid id.');
      task.steps = [...steps, { id: op.id, text: cleanStepText(op.text), done: false }];
      task.rev += 1;
      return state;
    }
    case 'update_step': {
      const task = findTask(list(), op.itemId);
      const step = stepsOf(task).find(s => s.id === op.stepId);
      if (!step) throw Error('Step not found.');
      const patch = patchOf(op, { text: 'string', done: 'boolean' });
      if ('text' in patch) step.text = cleanStepText(patch.text);
      if ('done' in patch) step.done = patch.done;
      task.rev += 1;
      return state;
    }
    case 'delete_step': {
      const task = findTask(list(), op.itemId);
      if (!stepsOf(task).some(s => s.id === op.stepId)) return state;                                // already gone
      task.steps = stepsOf(task).filter(s => s.id !== op.stepId);
      if (!task.steps.length) delete task.steps;
      task.rev += 1;
      return state;
    }
    // A suggestion arrives (from the assistant endpoint only) and waits for the owner.
    case 'add_proposal': {
      const p = cleanProposal(op.proposal);
      if (!p) throw Error('That suggestion is not in a form this app understands.');
      findList(state, p.listId);
      if (!proposalFits(state, p)) throw Error('That suggestion does not match the tasks on the list.');
      if (proposalsOf(state).some(x => x.id === p.id)) return state;
      state.proposals = [...proposalsOf(state), p].slice(-PROPOSAL_MAX);
      return state;
    }
    // The owner's answer. Approving applies it; either way the suggestion is removed.
    case 'resolve_proposal': {
      const p = proposalsOf(state).find(x => x.id === op.proposalId);
      if (!p) return state;
      const rest = proposalsOf(state).filter(x => x.id !== p.id);
      if (op.accept === true && proposalFits(state, p)) {
        const target = findList(state, p.listId);
        if (p.kind === 'merge') {
          const keep = findTask(target, p.keepId);
          if (p.text) { keep.text = cleanText(p.text); keep.rev += 1; }
          for (const goneId of p.removeIds) {
            const gone = deleteTask(target, goneId);
            toTrash(state, { id: `t-${gone.id}`.slice(0, 64), kind: 'task', listId: target.id, listName: target.name, task: plainTask(gone) }, now);
          }
        } else {
          const open = target.tasks.filter(t => !t.done), done = target.tasks.filter(t => t.done);
          const byId = new Map(open.map(t => [t.id, t]));
          const first = p.order.filter(id => byId.has(id)).map(id => byId.get(id));
          const named = new Set(first.map(t => t.id));
          target.tasks = [...first, ...open.filter(t => !named.has(t.id)), ...done];
        }
      }
      if (rest.length) state.proposals = rest; else delete state.proposals;
      return state;
    }
    // From before sweeping counted tasks: a whole list cleared. Versions of the app still cached on phones
    // send it; it is accepted and changes nothing.
    case 'award_clear': list(); return state;
    // Counts the done tasks about to be swept from a list (the app sends this just before clear_done, in the
    // same batch): each one is a task cleared, and a sweep that leaves nothing open is a clean sweep. Nothing
    // done, nothing counted; and never on a list that is only shared with this person. Each task counts once:
    // it is marked `swept`, and the mark goes with it to Recently deleted and back, so a task restored from there
    // and swept again is tidied away without being counted a second time.
    case 'award_sweep': {
      const target = list();
      const counting = target.tasks.filter(t => t.done && t.swept !== true);
      if (!counting.length || target.link || target.shared?.role === 'member') return state;
      const clean = target.tasks.every(t => t.done);
      for (const task of counting) task.swept = true;
      state.tally = cleanTally(state, { swept: tally(state.tally?.swept) + counting.length, ...(clean ? { sweeps: tally(state.tally?.sweeps) + 1 } : {}) });
      return state;
    }
    case 'import_lists': {
      // Adds whole lists (used to copy a browser's local lists into an account). Never overwrites.
      const incoming = validate({ version: SCHEMA_VERSION, lists: structuredClone(op.lists) }).lists;
      for (const item of incoming) {
        if (state.lists.length >= LIMITS.lists) throw Error(`You can have up to ${LIMITS.lists} lists. Delete one you no longer need first.`);
        if (state.lists.some(l => l.id === item.id)) continue;                                  // already applied
        const copy = newList(item.name.trim(), item.color, hasId(state, item.id) ? id() : item.id);
        if (item.icon) copy.icon = item.icon;
        state.lists.push(copy);
        for (const task of item.tasks) {
          copy.tasks.push(revive(state, task));
        }
      }
      return state;
    }
    case 'import_tasks': {
      // Adds tasks to the end of one of your lists (lists brought in from another app, merged into the list of the
      // same name). Never overwrites; a task whose id is already on the list was added by an earlier try.
      const target = list();
      if (!Array.isArray(op.tasks) || op.tasks.length > LIMITS.tasks) throw Error('Invalid change.');
      for (const task of op.tasks) {
        if (!task || !okId(task.id) || typeof task.text !== 'string' || !task.text.trim() || task.text.length > LIMITS.text
          || typeof task.done !== 'boolean') throw Error('Invalid change.');
      }
      for (const task of op.tasks) {
        if (target.tasks.some(t => t.id === task.id)) continue;                                // already applied
        if (target.tasks.length >= LIMITS.tasks) throw Error('That list is full.');
        target.tasks.push(revive(state, task));
      }
      return state;
    }
    case 'replace_all': {
      const doc = validate(structuredClone(op.doc));
      state.version = SCHEMA_VERSION;
      state.lists = doc.lists;
      if ('trash' in doc) state.trash = doc.trash;
      if ('stats' in doc) state.stats = doc.stats;
      if ('tally' in doc) state.tally = doc.tally;
      if ('streak' in doc) state.streak = doc.streak;
      delete state.proposals;
      return state;
    }
    default: throw Error('Unknown change.');
  }
}
