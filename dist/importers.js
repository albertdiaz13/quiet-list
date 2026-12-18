// Bringing lists in from other apps. Pure functions: text in, lists out, then the changes that would add them.
// Nothing here touches the page, storage or the network; a chosen file is read on the device and never sent.
//
// What is understood:
// - Plain text and Markdown checklists: one task per line; "- [x]", "☑", "✓" or ~~struck~~ lines are done; a
//   "# Heading", a line ending in ":", or an unmarked line above marked ones starts a new list; an indented line
//   under a task is one of its steps (Apple Reminders and Microsoft To Do lists copied as text arrive like this).
// - Todoist's "Export as CSV" (one project per file, named after the project): tasks, sub-tasks as steps, dates.
// - Any CSV with a header row: a title column (title, task, name, subject, content…), and optionally list, done
//   (or status, completed date), due and notes columns. A list column makes one list per name.
// Notes, comments, repeats, reminders, Todoist's labels, sections and deadlines, and dates that cannot be read are
// not kept; they are counted, so the preview can say so. Priorities are not kept either.
import { LIMITS, STEP_MAX, STEP_TEXT, parseWhen } from './model.js';

const IMPORT_NAME_MAX = LIMITS.name;
const IMPORT_TEXT_MAX = LIMITS.text;
// One import carries at most this much (as the changes are written down), so the batch that brings it in stays well
// under what one request to the server may carry, however the lists are split.
export const IMPORT_BYTES_MAX = 800_000;
// The most one account's lists may weigh, as the server measures them (MAX_DOC_BYTES in server/app.js). Signed in,
// an import that would go past it is refused by the server, so the plan stops short of it instead.
export const ACCOUNT_BYTES_MAX = 900_000;

const importClip = (text, max) => { const s = String(text ?? '').replace(/\s+/g, ' ').trim(); return s.length > max ? s.slice(0, max - 1).trimEnd() + '…' : s; };

// ---- CSV (RFC 4180: quoted fields, doubled quotes, line breaks inside quotes; comma, semicolon or tab) ----
export function parseCsv(text) {
  const src = String(text ?? '').replace(/^\uFEFF/, '');
  const head = src.slice(0, src.search(/\r?\n|$/));
  const outside = head.replace(/"[^"]*"/g, '');
  const delim = [',', ';', '\t'].map(d => [d, outside.split(d).length]).sort((a, b) => b[1] - a[1])[0][0];
  const rows = [];
  let row = [], cell = '', quoted = false;
  for (let i = 0; i < src.length; i += 1) {
    const ch = src[i];
    if (quoted) {
      if (ch === '"') { if (src[i + 1] === '"') { cell += '"'; i += 1; } else quoted = false; }
      else cell += ch;
    } else if (ch === '"' && cell === '') quoted = true;
    else if (ch === delim) { row.push(cell); cell = ''; }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && src[i + 1] === '\n') i += 1;
      row.push(cell); rows.push(row); row = []; cell = '';
    } else cell += ch;
  }
  if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
  return rows.filter(r => r.some(c => c.trim()));
}

// Column names, as other apps write them (compared lower-case, without spaces, underscores or punctuation).
const COLUMNS = {
  text: ['title', 'task', 'taskname', 'tasktitle', 'name', 'subject', 'content', 'todo', 'item', 'text', 'reminder'],
  list: ['list', 'listname', 'listtitle', 'project', 'projectname', 'folder', 'foldername'],
  done: ['done', 'completed', 'complete', 'iscompleted', 'isdone', 'checked', 'status', 'state', 'datecompleted', 'completeddate', 'completedat', 'completedon', 'completiondate', 'completeddatetime'],
  due: ['due', 'duedate', 'dueon', 'dueat', 'date', 'deadline', 'duedatetime'],
  notes: ['notes', 'note', 'description', 'body', 'details', 'comment', 'comments'],
};
const columnKey = name => String(name).toLowerCase().replace(/[^a-z0-9]/g, '');
function findColumns(header) {
  const keys = header.map(columnKey);
  const at = {};
  for (const [field, names] of Object.entries(COLUMNS)) {
    for (const name of names) { const i = keys.indexOf(name); if (i >= 0) { at[field] = i; break; } }
  }
  return at;
}
const WHEN_DONE = ['datecompleted', 'completeddate', 'completedat', 'completedon', 'completiondate', 'completeddatetime'];
const DONE_WORDS = /^(?:true|yes|y|1|x|✓|✔|done|completed?|finished|closed|checked|100\s*%?)$/i;
function doneValue(header, value) {
  const v = String(value ?? '').trim();
  if (!v) return false;
  if (WHEN_DONE.includes(columnKey(header))) return !/^(?:none|null|false|no|0)$/i.test(v);     // a completed date: any date is done
  return DONE_WORDS.test(v);
}

// ---- dates, as other apps write them ----
const IMPORT_MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const twoDigits = n => String(n).padStart(2, '0');
function realDay(y, m, d) {
  if (!(y >= 1970 && y <= 2999 && m >= 1 && m <= 12 && d >= 1)) return null;
  if (d > new Date(Date.UTC(y, m, 0)).getUTCDate()) return null;
  return `${y}-${twoDigits(m)}-${twoDigits(d)}`;
}
function clockOf(text) {
  const m = /\b(\d{1,2})(?::(\d{2}))?(?::\d{2})?\s*(am|pm|a\.m\.|p\.m\.)?(?![\d/.-])/i.exec(text);
  if (!m || (!m[2] && !m[3])) return null;
  let h = Number(m[1]); const min = Number(m[2] ?? 0);
  if (m[3]) { if (h < 1 || h > 12) return null; const pm = /^p/i.test(m[3]); h = h === 12 ? (pm ? 12 : 0) : pm ? h + 12 : h; }
  if (h > 23 || min > 59 || (h === 0 && min === 0 && !m[3])) return null;      // a bare midnight is a date without a time
  return `${twoDigits(h)}:${twoDigits(min)}`;
}
// Whether this device writes 05/01 as the 5th of January (day first) or the 1st of May, from its language.
export function localDayFirst(locale) {
  try {
    const order = new Intl.DateTimeFormat(locale).formatToParts(new Date(2026, 10, 22)).map(part => part.type);
    return order.indexOf('day') < order.indexOf('month');
  } catch { return true; }
}
const NUMERIC_DAY = /^(\d{1,2})([/.-])(\d{1,2})\2(\d{2}|\d{4})\b/;
// One file is written one way: a 20/01 anywhere in a column means every 05/01 in it is the 5th of January too, and a
// 01/20 means month first. Only when nothing in the column says does the device's own way decide.
export function columnDayFirst(values, fallback) {
  for (const value of values) {
    const m = NUMERIC_DAY.exec(String(value ?? '').trim());
    if (!m || m[2] === '.') continue;
    if (+m[1] > 12 && +m[3] <= 12) return true;
    if (+m[3] > 12 && +m[1] <= 12) return false;
  }
  return fallback;
}
// Returns { date, time? }, 'repeat' for a repeating date (kept out: its start is not in the export), or null.
// `dayFirst` reads 05/01/2027 as the 5th of January; 20.12.2026 is always day first, and 20/12 can only be.
export function readDay(value, now = new Date(), { dayFirst = false } = {}) {
  const text = String(value ?? '').trim();
  if (!text) return null;
  if (/\b(?:every|each|daily|weekly|monthly|yearly|annually|weekdays)\b/i.test(text)) return 'repeat';
  let m = /^(\d{4})-(\d{1,2})-(\d{1,2})(?:[T\s](\d{2}):(\d{2}))?/.exec(text);
  if (m) {
    const date = realDay(+m[1], +m[2], +m[3]);
    if (!date) return null;
    return m[4] && !(m[4] === '00' && m[5] === '00') ? { date, time: `${m[4]}:${m[5]}` } : { date };
  }
  m = NUMERIC_DAY.exec(text);
  if (m) {
    let [a, b] = [+m[1], +m[3]];
    const y = m[4].length === 2 ? 2000 + +m[4] : +m[4];
    if (m[2] === '.' || a > 12 || (dayFirst && b <= 12)) [a, b] = [b, a];
    const rest = text.slice(m[0].length);
    const date = realDay(y, a, b);
    return date ? { date, ...(clockOf(rest) ? { time: clockOf(rest) } : {}) } : null;
  }
  const month = /\b(jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\.?/i.exec(text);
  if (month) {
    const mi = IMPORT_MONTHS.indexOf(month[1].slice(0, 3).toLowerCase()) + 1;
    const before = text.slice(0, month.index), after = text.slice(month.index + month[0].length);
    const dm = /(\d{1,2})(?:st|nd|rd|th)?\s*(?:of\s*)?$/i.exec(before.trim()) ?? /^\s*(\d{1,2})(?:st|nd|rd|th)?\b/i.exec(after);
    if (!dm) return null;
    const year = /\b(\d{4})\b/.exec(text);
    let y = year ? +year[1] : now.getFullYear();
    const d = +dm[1];
    if (!year && Date.UTC(y, mi - 1, d) < Date.UTC(now.getFullYear(), now.getMonth(), now.getDate())) y += 1;
    const date = realDay(y, mi, d);
    if (!date) return null;
    const clock = clockOf(after.replace(/^\s*\d{1,2}(?:st|nd|rd|th)?\b/i, '').replace(/\b\d{4}\b/, ''));
    return { date, ...(clock ? { time: clock } : {}) };
  }
  // "today", "tomorrow", "next week", "friday 3pm": the same reading as typing a date into a task
  const read = parseWhen(`task ${text}`, now);
  if (read && read.text === 'task') return { date: read.date, ...(read.time ? { time: read.time } : {}) };
  return null;
}

// ---- plain text and Markdown ----
// The marks a list line may start with: bullets (with the en and em dashes that Word, mail and phones put in), numbers,
// checkboxes and the ticks other apps copy out. Smart paste strips the same marks (stripMark), so a note reads the
// same pasted into a list or brought in here.
const BULLET = '[-*+•▪‣●·–—]';
const DONE_MARK = new RegExp(`^(?:${BULLET}\\s*)?\\[[xX✓✔]\\]\\s*|^[☑☒✓✔✅]\\s*`);
const OPEN_MARK = new RegExp(`^(?:${BULLET}\\s*)?\\[\\s?\\]\\s*|^[☐○◯◦]\\s*|^${BULLET}\\s+|^\\d{1,3}[.)]\\s+`);
function unmark(line) {
  let m = DONE_MARK.exec(line), marked = false, done = false;
  if (m) { marked = true; done = true; line = line.slice(m[0].length); }
  else if ((m = OPEN_MARK.exec(line))) {
    marked = true; line = line.slice(m[0].length);
    const box = /^\[([ xX])?\]\s*/.exec(line);                 // "1. [x] …"
    if (box) { done = /x/i.test(box[1] ?? ''); line = line.slice(box[0].length); }
  }
  return { line, marked, done };
}
// One line without its bullet, number or checkbox.
export const stripMark = text => unmark(String(text ?? '').trim()).line.trim();
function readLine(raw) {
  const indent = (/^[ \t]*/.exec(raw)[0]).replace(/\t/g, '    ').length;
  const heading = /^#{1,6}\s+(.+?)\s*#*$/.exec(raw.trim());
  if (heading) return { kind: 'heading', text: heading[1] };
  let { line, marked, done } = unmark(raw.trim());
  const struck = /^~~(.+)~~$/.exec(line);
  if (struck) { done = true; line = struck[1]; }
  line = line.trim();
  if (!line) return null;
  return { kind: 'item', text: line, done, marked, indent };
}
function readText(text, fallbackName) {
  const lines = String(text ?? '').split(/\r?\n/).map(readLine).filter(Boolean);
  const anyMarked = lines.some(l => l.kind === 'item' && l.marked);
  const lists = [];
  let list = null, parent = null;
  const start = name => { list = { name: importClip(name, IMPORT_NAME_MAX) || fallbackName, tasks: [] }; lists.push(list); parent = null; };
  lines.forEach((line, i) => {
    const next = lines[i + 1];
    if (line.kind === 'heading') { start(line.text); return; }
    // "Groceries:" on its own line, or an unmarked line standing over a marked list, names the list below it
    const titled = !line.marked && line.indent === 0 && (/:\s*$/.test(line.text) && line.text.length <= IMPORT_NAME_MAX + 1
      || (anyMarked && next?.kind === 'item' && next.marked));
    if (titled) { start(line.text.replace(/:\s*$/, '')); return; }
    if (!list) start(fallbackName);
    if (parent && line.marked && line.indent > parent.indent && (parent.task.steps?.length ?? 0) < STEP_MAX && line.text.length <= STEP_TEXT) {
      (parent.task.steps ??= []).push({ text: line.text, done: line.done });
      return;
    }
    const task = { text: line.text, done: line.done };
    list.tasks.push(task);
    parent = { task, indent: line.indent };
  });
  return { kind: 'text', lists, left: {} };
}

// A due date read from a column, counting the ones that repeat or cannot be read (a date in another language, say).
function dueFrom(value, left, now, dayFirst) {
  if (!String(value ?? '').trim()) return null;
  const day = readDay(value, now, { dayFirst });
  if (day === 'repeat') left.repeats += 1;
  else if (!day) left.dates += 1;
  return day && day !== 'repeat' ? day : null;
}
const leftOver = () => ({ notes: 0, repeats: 0, dates: 0 });

// ---- Todoist's CSV: TYPE, CONTENT, DESCRIPTION, PRIORITY, INDENT, …, DATE, …, DEADLINE ----
// Labels arrive at the end of CONTENT ("Rake the leaves @garden"); they are taken off and counted.
const TODOIST_LABELS = /(?:\s+@[\p{L}\p{N}_-]+)+$/u;
function readTodoist(rows, fallbackName, now, dayFirst) {
  const header = rows[0].map(columnKey);
  const col = name => header.indexOf(name);
  const type = col('type'), content = col('content'), indentAt = col('indent'), description = col('description'), date = col('date'), deadline = col('deadline');
  const list = { name: fallbackName, tasks: [] };
  const left = { ...leftOver(), labels: 0, sections: 0, deadlines: 0 };
  const order = columnDayFirst(date >= 0 ? rows.slice(1).map(row => row[date]) : [], dayFirst);
  let parent = null;
  for (const row of rows.slice(1)) {
    const kind = String(row[type] ?? '').trim().toLowerCase();
    let text = String(row[content] ?? '').trim();
    if (kind === 'note') { left.notes += 1; continue; }        // comments on the task above
    if (kind === 'section' && text) { left.sections += 1; continue; }     // its tasks follow it, and come across
    if (kind !== 'task' || !text) continue;
    const labels = TODOIST_LABELS.exec(text);
    if (labels && labels.index > 0) { left.labels += 1; text = text.slice(0, labels.index); }
    if (description >= 0 && String(row[description] ?? '').trim()) left.notes += 1;
    if (deadline >= 0 && String(row[deadline] ?? '').trim()) left.deadlines += 1;
    const indent = Number(row[indentAt]) || 1;
    const day = date >= 0 ? dueFrom(row[date], left, now, order) : null;
    if (indent > 1 && parent && (parent.steps?.length ?? 0) < STEP_MAX && text.length <= STEP_TEXT) {
      (parent.steps ??= []).push({ text, done: false });
      continue;
    }
    const task = { text, done: false, ...(day ? { due: day } : {}) };
    list.tasks.push(task);
    if (indent === 1) parent = task;
  }
  return { kind: 'todoist', lists: [list], left };
}

// ---- any CSV with a header row ----
function readCsvRows(rows, at, fallbackName, now, dayFirst) {
  const header = rows[0];
  const byName = new Map();
  const left = leftOver();
  const order = columnDayFirst(at.due != null ? rows.slice(1).map(row => row[at.due]) : [], dayFirst);
  for (const row of rows.slice(1)) {
    const text = String(row[at.text] ?? '').trim();
    if (!text) continue;
    const name = importClip(at.list != null ? row[at.list] : '', IMPORT_NAME_MAX) || fallbackName;
    const key = name.toLowerCase();
    if (!byName.has(key)) byName.set(key, { name, tasks: [] });
    const day = at.due != null ? dueFrom(row[at.due], left, now, order) : null;
    if (at.notes != null && String(row[at.notes] ?? '').trim()) left.notes += 1;
    byName.get(key).tasks.push({ text, done: at.done != null && doneValue(header[at.done], row[at.done]), ...(day ? { due: day } : {}) });
  }
  return { kind: 'csv', lists: [...byName.values()], left };
}

// A file's name, as a list's name: "groceries.csv" → "Groceries", "Work_projects-export.csv" → "Work projects export".
export function nameFromFile(fileName) {
  const base = String(fileName ?? '').replace(/^.*[\\/]/, '').replace(/\.[a-z0-9]{1,5}$/i, '').replace(/[_]+/g, ' ').replace(/\s+/g, ' ').trim();
  return importClip(base.charAt(0).toUpperCase() + base.slice(1), IMPORT_NAME_MAX);
}

/**
 * Reads pasted text or a file's text. `name` names a list the text itself does not name (a file's name, say);
 * `dayFirst` is how this device writes dates (localDayFirst), for a file whose dates do not say themselves.
 * Returns { kind: 'text' | 'csv' | 'todoist', lists: [{ name, tasks: [{ text, done, due?, steps? }] }],
 * left: { notes?, repeats?, dates?, labels?, sections?, deadlines? } } with empty lists left out. Never throws on odd input.
 */
export function readImport(text, { name = '', now = new Date(), dayFirst = false } = {}) {
  const fallbackName = importClip(name, IMPORT_NAME_MAX) || 'Imported';
  const body = String(text ?? '').replace(/^\uFEFF/, '');
  let found = null;
  const firstLine = body.trim().split(/\r?\n/, 1)[0] ?? '';
  if (/[,;\t]/.test(firstLine)) {
    const rows = parseCsv(body);
    if (rows.length) {
      const keys = rows[0].map(columnKey);
      const at = findColumns(rows[0]);
      if (keys.includes('type') && keys.includes('content')) found = readTodoist(rows, fallbackName, now, dayFirst);
      else if (at.text != null) found = readCsvRows(rows, at, fallbackName, now, dayFirst);
    }
  }
  found ??= readText(body, fallbackName);
  for (const list of found.lists) {
    list.tasks = list.tasks.map(task => ({
      ...task,
      text: importClip(task.text, IMPORT_TEXT_MAX),
      ...(task.steps ? { steps: task.steps.map(s => ({ text: importClip(s.text, STEP_TEXT), done: !!s.done })).filter(s => s.text) } : {}),
    })).filter(task => task.text);
  }
  found.lists = found.lists.filter(list => list.tasks.length);
  return found;
}

// The lists of yours an import may add to: not one shared with you by someone else.
const importTargets = state => state.lists.filter(l => !l.link && l.shared?.role !== 'member');
const sameName = (a, b) => a.trim().toLocaleLowerCase() === b.trim().toLocaleLowerCase();
export const matchFor = (state, name) => importTargets(state).find(l => sameName(l.name, name)) ?? null;

// Colours for new lists: the ones your lists use least, in an order that sits well side by side.
const IMPORT_COLORS = ['sky', 'peach', 'sage', 'rose', 'gold', 'teal', 'lavender', 'coral', 'mint', 'cobalt', 'pink', 'lime'];
function pickColors(state, n) {
  const used = new Map(IMPORT_COLORS.map(c => [c, 0]));
  for (const list of state.lists) if (used.has(list.color)) used.set(list.color, used.get(list.color) + 1);
  const order = [...IMPORT_COLORS].sort((a, b) => used.get(a) - used.get(b) || IMPORT_COLORS.indexOf(a) - IMPORT_COLORS.indexOf(b));
  return Array.from({ length: n }, (_, i) => order[i % order.length]);
}

/**
 * The changes that bring `lists` in, as one batch (one Undo). Each list either becomes a new list or, when `merge`
 * is on and you already have a list of that name, is added to the end of it. Done tasks stay done and carry the
 * `swept` mark, so sweeping them later never counts them as tasks cleared. `room` is how much more the lists may weigh
 * (signed in: what the account has left). Returns { ops, added: [{ at, name, color, tasks, merged }], skipped, cut,
 * why } (`at`: the list's place in `lists`): `skipped` lists did not fit (a hundred lists in all); `cut` tasks of the
 * lists that do come were left out, `why` says what stopped them first: 'account' (no room left), 'size' (more than
 * one import carries) or 'list' (more than a list holds).
 */
export function planImport(state, lists, { merge = false, room = Infinity, newId = () => crypto.randomUUID() } = {}) {
  const ops = [], added = [], fresh = [];
  const roomy = room >= IMPORT_BYTES_MAX;
  let spaces = LIMITS.lists - state.lists.length, skipped = 0, cut = 0, why = null, budget = Math.max(0, Math.min(IMPORT_BYTES_MAX, room));
  const toTask = task => {
    const out = { id: newId(), text: task.text, done: !!task.done };
    if (task.done) out.swept = true;
    if (task.due?.date) out.due = { date: task.due.date, ...(task.due.time ? { time: task.due.time } : {}) };
    if (task.steps?.length) out.steps = task.steps.slice(0, STEP_MAX).map(s => ({ id: newId(), text: s.text, done: !!s.done }));
    return out;
  };
  // (a task weighs a little more once it arrives: the change counter it is given)
  const fit = (tasks, roomLeft) => {
    const out = [];
    for (const task of tasks) {
      const made = toTask(task), size = JSON.stringify(made).length + 9;
      if (out.length >= roomLeft) { why ??= 'list'; break; }
      if (size > budget) { why ??= roomy ? 'size' : 'account'; break; }
      budget -= size;
      out.push(made);
    }
    cut += tasks.length - out.length;
    return out;
  };
  // Each list keeps the colour of its place, so turning the merge switch never recolours the others.
  const colors = pickColors(state, lists.length);
  lists.forEach((list, at) => {
    const name = importClip(list.name, IMPORT_NAME_MAX) || 'Imported';
    const into = merge ? matchFor(state, name) : null;
    if (into) {
      const tasks = fit(list.tasks, LIMITS.tasks - into.tasks.length);
      if (tasks.length) ops.push({ type: 'import_tasks', listId: into.id, tasks });
      added.push({ at, name: into.name, color: into.color, tasks: tasks.length, merged: true });
      return;
    }
    if (spaces <= 0) { skipped += 1; return; }
    const made = { id: newId(), name, color: colors[at], tasks: [] };
    budget -= JSON.stringify(made).length + 9;
    made.tasks = fit(list.tasks, LIMITS.tasks);
    if (!made.tasks.length) return;                           // nothing of it fitted: no empty list either
    spaces -= 1;
    fresh.push(made);
    added.push({ at, name, color: made.color, tasks: made.tasks.length, merged: false });
  });
  // One change per new list keeps each change small, however many lists arrive.
  for (const list of fresh) ops.push({ type: 'import_lists', lists: [list] });
  return { ops, added, skipped, cut, why };
}
