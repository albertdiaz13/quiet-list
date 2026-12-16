import { COLORS, STORAGE_KEY, TRASH_DAYS, STEP_MAX, applyOp, validate, sample, trashOf, clearedOf, stepsOf, proposalsOf, proposalFits, okIcon, dueOf, daysOf, localDay, streakOf, parseWhen, nextDue } from './model.js';
import { createLocalStore, safeStorage } from './store.js';
import { createAccountSync, api } from './sync.js';
import { createAccountTools } from './account.js';
import { createSound } from './sound.js';

const $ = id => document.getElementById(id);
const ICONS = ['✨', '🏠', '🛒', '💼', '🎁', '📚', '🎯', '💡', '🌱', '🏃', '🍳', '✈️', '🎨', '🎵', '💰', '🧹', '🐾', '❤️', '🎉', '🧠', '📌', '🔧', '🌙', '☀️'];
// List colours, in the order the picker shows them (five rows of six). Each has its own lightness and
// chroma, so a yellow is really yellow; the pairs nearest each other still differ clearly (ΔE ≥ 0.074 in Oklab).
// Stored keys never change: the first twelve are the original ones, retuned.
// key: [name, lightness, chroma, hue, second hue for the gradient]
const PALETTE = {
  crimson: ['Garnet', 0.42, 0.15, 15, 29], rose: ['Ruby', 0.52, 0.2, 25, 39], coral: ['Coral', 0.72, 0.16, 30, 44], pink: ['Blush', 0.84, 0.09, 355, 369], magenta: ['Fuchsia', 0.52, 0.218, 350, 364], plum: ['Plum', 0.4, 0.12, 335, 349],
  terracotta: ['Terracotta', 0.49, 0.13, 42, 28], orange: ['Tangerine', 0.76, 0.17, 60, 46], marigold: ['Marigold', 0.83, 0.166, 80, 66], gold: ['Lemon', 0.9, 0.18, 102, 88], butter: ['Butter', 0.95, 0.08, 100, 86], peach: ['Peach', 0.86, 0.08, 60, 46],
  olive: ['Olive', 0.68, 0.12, 112, 98], lime: ['Lime', 0.87, 0.2, 130, 116], green: ['Emerald', 0.47, 0.13, 152, 166], sage: ['Sage', 0.76, 0.06, 150, 164], forest: ['Forest', 0.38, 0.08, 160, 174], mint: ['Mint', 0.9, 0.09, 170, 184],
  teal: ['Lagoon', 0.5, 0.086, 195, 209], aqua: ['Aqua', 0.84, 0.12, 200, 214], sky: ['Sky', 0.77, 0.11, 240, 254], cobalt: ['Sapphire', 0.5, 0.19, 262, 276], navy: ['Navy', 0.36, 0.12, 265, 279], indigo: ['Indigo', 0.44, 0.17, 285, 299],
  lavender: ['Lavender', 0.8, 0.1, 300, 314], purple: ['Amethyst', 0.5, 0.2, 305, 319], mauve: ['Mauve', 0.72, 0.07, 330, 344], brown: ['Cocoa', 0.4, 0.06, 58, 44], graphite: ['Onyx', 0.38, 0.012, 265, 265], silver: ['Pearl', 0.84, 0.01, 265, 265],
};
const WHEEL = Object.keys(PALETTE);
const GEMS = Object.fromEntries(WHEEL.map(key => [key, PALETTE[key][0]]));
const colourOf = color => PALETTE[color] ?? PALETTE.lavender;
const hueOf = list => colourOf(list?.color)[3];
// Paints a node (and everything inside it) in a list's colour.
const tint = (node, color) => {
  const [, l, c, h, h2] = colourOf(color);
  node.style.setProperty('--h', h); node.style.setProperty('--h2', h2);
  node.style.setProperty('--cl', l); node.style.setProperty('--cc', c);
};
const UI_KEY = 'quiet-list-ui';
const SVG = 'http://www.w3.org/2000/svg';

const storage = safeStorage();
const store = createLocalStore(storage);
const calm = matchMedia('(prefers-reduced-motion: reduce)');
const wide = matchMedia('(min-width: 900px)');

const loaded = store.load();
let state = loaded.state;
// Account mode: lists come from the server (with an on-device copy). Local mode: this browser only.
let account = null;            // { username } while signed in
let server = null;             // { signupOpen, signup, mcpUrl } once a server has answered
// A refused session settles a deletion sent from here that was never answered; someone else's session says nothing about it.
const sync = createAccountSync({ storage, onChange: adoptRemote, onStatus: syncStatus, onSignedOut: ({ otherAccount }) => { if (!otherAccount) accountTools.sessionSeen(null); } });
const resumed = sync.resume();
if (resumed) { account = { username: resumed }; state = sync.current(); }
let prefs = {};
try { prefs = JSON.parse(storage.getItem(UI_KEY)) || {}; } catch { prefs = {}; }
// Per-device preferences: sound is on unless switched off; dark is the default look.
const sound = createSound({ enabled: prefs.sound !== false });
const phoneIsLight = matchMedia('(prefers-color-scheme: light)');
const THEMES = [['jewel', 'Jewel'], ['noir', 'Velvet Noir'], ['neon', 'Neon Arcade'], ['aurora', 'Aurora'], ['sunset', 'Sunset Lacquer'], ['light', 'Light'], ['auto', 'Match phone']];
const SIZES = ['s', 'm', 'l', 'xl'];
const CARD_STYLES = [['list', 'List colour'], ['candy', 'Candy'], ['ocean', 'Ocean glass'], ['sunset', 'Sunset'], ['mint', 'Mint'], ['neon', 'Midnight neon'], ['paper', 'Paper']];
const cardChoice = () => (CARD_STYLES.some(([id]) => id === prefs.cards) ? prefs.cards : 'list');
const themeChoice = () => (prefs.theme === 'dark' ? 'jewel' : THEMES.some(([id]) => id === prefs.theme) ? prefs.theme : 'jewel');
// Surfaces: solid, or frosted glass at a chosen transparency (10 to 100).
const glassLevel = () => Math.max(10, Math.min(100, Number.isFinite(prefs.glass) ? prefs.glass : 55));
function applyTheme() {
  const choice = themeChoice(), root = document.documentElement;
  root.dataset.theme = choice === 'auto' ? (phoneIsLight.matches ? 'light' : 'jewel') : choice;
  root.dataset.size = SIZES.includes(prefs.size) ? prefs.size : 'm';
  root.dataset.cards = cardChoice();
  const glass = prefs.surface === 'glass';
  root.dataset.surface = glass ? 'glass' : 'solid';
  root.style.setProperty('--glass', glass ? String(glassLevel() / 100) : '0');
}
applyTheme();
// Sheets size themselves to the part of the screen that is actually visible (the keyboard shrinks it).
function syncViewport() {
  const view = window.visualViewport;
  const height = view ? view.height : innerHeight, top = view ? view.offsetTop : 0;
  const covered = Math.max(0, innerHeight - (top + height));       // what the on-screen keyboard hides
  const root = document.documentElement;
  root.style.setProperty('--vv-h', `${height}px`);
  root.style.setProperty('--vv-top', `${top}px`);
  root.style.setProperty('--vv-bottom', `${covered}px`);
  root.classList.toggle('kb-open', covered > 80);
}
syncViewport();
addEventListener('resize', syncViewport);
window.visualViewport?.addEventListener('resize', syncViewport);
window.visualViewport?.addEventListener('scroll', syncViewport);

let activeId = state.lists.some(l => l.id === prefs.activeId) ? prefs.activeId : state.lists[0].id;
let view = 'list';
let doneOpen = !!prefs.doneOpen;
let editingId = null;
let enteringId = null;
let renaming = null;        // { listId, input, where: 'title' | 'tile' } while a list's name is being typed in place
let gesture = null;          // 'swipe' | 'drag' | 'pull' while a touch gesture owns the screen
let undoSnapshot = null;
let toastTimer = 0;

const app = $('app'), home = $('home'), listPane = $('list'), scroller = $('scroller'), content = $('content');
const openEl = $('open'), doneEl = $('done'), listsEl = $('lists'), thought = $('thought'), toast = $('toast');

/* ---------- small helpers ---------- */
const current = () => state.lists.find(l => l.id === activeId) || state.lists[0];
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = text;
  return node;
}
function icon(name) {
  const svg = document.createElementNS(SVG, 'svg');
  svg.setAttribute('aria-hidden', 'true');
  const use = document.createElementNS(SVG, 'use');
  use.setAttribute('href', '#' + name);
  svg.append(use);
  return svg;
}
function buzz(ms) { try { navigator.vibrate?.(ms); } catch { /* not supported, e.g. iOS */ } }
function announce(message) {
  const live = $('live');
  live.textContent = '';
  requestAnimationFrame(() => { live.textContent = message; });
}
function countText(list) {
  const open = list.tasks.filter(t => !t.done).length, done = list.tasks.length - open;
  return summary(list) + (done && open ? ` · ${done} done` : '');
}
// A brand-new list greets you with one of these; which one is fixed per list, so it does not flicker.
const FRESH_WORDS = [
  ['A fresh page', 'What is rattling around in there? Put the first thought down.'],
  ['Wide open', 'Nothing to do yet, which is the nice part. Add one thing.'],
  ['Ready when you are', 'Start small. One thought is plenty.'],
  ['Room to think', 'Empty on purpose. Fill it at your own pace.'],
  ['Clean slate', 'Type above, or pull down, and let it land here.'],
  ['First things first', 'Whatever is loudest in your head goes here.'],
];
function emptyWords(list) {
  if (list.tasks.length) return ['All clear', 'Everything on this list is done.'];
  let sum = 0;
  for (const ch of list.id) sum = (sum + ch.charCodeAt(0)) % 997;
  return FRESH_WORDS[sum % FRESH_WORDS.length];
}
// A list shared with one other person says so wherever its count is shown.
const isGuest = list => list?.shared?.role === 'member';
function sharedWords(list) {
  const shared = list.shared;
  if (!shared) return '';
  if (shared.role === 'member') return `Shared by ${shared.with}`;
  return shared.pending ? 'Invitation waiting' : `Shared with ${shared.with}`;
}
function fillMeta(node, list, text) {
  node.textContent = text;
  const words = sharedWords(list);
  if (words) node.append(icon('i-people'), el('span', 'shared-words', words));
}
/* ---------- due dates ---------- */
// A due date is a local calendar day, with an optional time. It is late once the day (or the time) has passed.
function dueAt(due) {
  if (due.at) return due.at;
  const [y, m, d] = due.date.split('-').map(Number);
  const [hh, mm] = (due.time ?? '23:59').split(':').map(Number);
  return new Date(y, m - 1, d, hh, mm).getTime();
}
function dueState(due, now = new Date()) {
  const today = localDay(now);
  if (due.date < today) return 'late';
  if (due.date === today) return due.time && dueAt(due) <= now.getTime() ? 'late' : 'today';
  return 'later';
}
const addDays = (day, n) => { const [y, m, d] = day.split('-').map(Number); return localDay(new Date(y, m - 1, d + n)); };
function dueLabel(due, now = new Date()) {
  const today = localDay(now);
  const [y, m, d] = due.date.split('-').map(Number), date = new Date(y, m - 1, d);
  let day = due.date === today ? 'Today' : due.date === addDays(today, 1) ? 'Tomorrow' : due.date === addDays(today, -1) ? 'Yesterday'
    : due.date > today && due.date <= addDays(today, 6) ? date.toLocaleDateString(undefined, { weekday: 'short' })
    : date.toLocaleDateString(undefined, { day: 'numeric', month: 'short', ...(y !== now.getFullYear() ? { year: 'numeric' } : {}) });
  if (due.time) day += ' ' + new Date(dueAt(due)).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
  return day;
}
function dueSummary(now = new Date()) {
  let today = 0, overdue = 0;
  for (const list of state.lists) for (const task of list.tasks) {
    if (task.done || !task.due) continue;
    const when = dueState(task.due, now);
    if (when === 'late') overdue += 1; else if (when === 'today') today += 1;
  }
  return { today, overdue };
}
function summary(list) {
  const open = list.tasks.filter(t => !t.done).length;
  if (open) return `${open} open`;
  return list.tasks.length ? 'All clear' : 'Empty';
}
function savePrefs() {
  try { storage.setItem(UI_KEY, JSON.stringify({ ...prefs, activeId, doneOpen })); } catch { /* preference only */ }
}

/* ---------- saving, undo, toast ---------- */
function snapshot() { return { state: structuredClone(state), activeId, mark: account ? sync.mark() : 0 }; }

// Applies one or more changes, saves them, and optionally offers Undo.
// Returns false if the model refused; with { throws: true } the refusal is thrown instead.
function act(ops, { toast: message, undo: offerUndo = false, throws = false } = {}) {
  ops = [].concat(ops);
  const before = offerUndo ? snapshot() : null;
  const applied = [];
  let failure = null;
  for (const op of ops) {
    try { applyOp(state, op); applied.push(op); } catch (error) { failure = error; break; }
  }
  let saved = true;
  if (applied.length) { if (account) sync.record(applied); else saved = store.save(state); }
  if (failure) { if (throws) throw failure; announce(failure.message); return false; }
  if (!saved) showToast('Could not save in this browser. Download a backup before closing.');
  else if (message) showToast(message, before);
  return true;
}
function showToast(message, before = null) {
  $('toast-text').textContent = message;
  $('toast-undo').hidden = !before;
  undoSnapshot = before;
  sync.hold(!!before);
  toast.hidden = true;
  void toast.offsetWidth;
  toast.hidden = false;
  clearTimeout(toastTimer);
  const tick = () => {
    if (toast.matches(':hover, :focus-within')) toastTimer = setTimeout(tick, 2000);
    else hideToast();
  };
  toastTimer = setTimeout(tick, 7000);
}
function hideToast() {
  clearTimeout(toastTimer);
  const hadFocus = toast.contains(document.activeElement);
  toast.hidden = true;
  undoSnapshot = null;
  sync.hold(false);
  if (tidyDialog.open) renderTidy();
  // Keep keyboard focus in the app without popping a phone keyboard open.
  if (hadFocus) (view === 'list' ? $('title') : $('new-list')).focus({ preventScroll: true });
}
function undo() {
  if (!undoSnapshot) return;
  const wanted = undoSnapshot.activeId;
  let saved = true;
  if (account) { sync.rewind(undoSnapshot.mark); state = sync.current(); }
  else { state = undoSnapshot.state; saved = store.save(state); }
  activeId = state.lists.some(l => l.id === wanted) ? wanted : state.lists[0].id;
  editingId = null;
  hideToast();
  sound.play('undo');
  if (!saved) showToast('Could not save in this browser. Download a backup before closing.');
  render();
  refreshOpenSheets();
  announce('Restored.');
}

/* ---------- rendering ---------- */
function measure() {
  const tops = new Map();
  for (const li of content.querySelectorAll('.row')) tops.set(li.dataset.id, li.getBoundingClientRect().top);
  for (const node of [$('done-wrap'), $('empty')]) if (!node.hidden) tops.set('#' + node.id, node.getBoundingClientRect().top);
  for (const li of listsEl.children) tops.set(li.dataset.id, li.getBoundingClientRect().top);
  return tops;
}
function playFlip(before) {
  for (const li of [...content.querySelectorAll('.row'), ...listsEl.children, $('done-wrap'), $('empty')]) {
    const old = before.get(li.dataset.id ?? '#' + li.id);
    if (old == null || li.classList.contains('entering')) continue;
    const dy = old - li.getBoundingClientRect().top;
    if (Math.abs(dy) > 1) {
      li.animate([{ transform: `translateY(${dy}px)` }, { transform: 'none' }], { duration: 280, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)' });
    }
  }
}

let expandedId = null;           // the open task whose steps are showing
function stepsChip(task, open) {
  const steps = stepsOf(task), done = steps.filter(step => step.done).length;
  const words = steps.length ? `${done}/${steps.length} ${steps.length === 1 ? 'step' : 'steps'}` : 'Steps';
  const chip = el(open == null ? 'span' : 'button', 'steps-chip');
  chip.append(icon('i-steps'), el('span', '', words));
  if (open != null) {
    chip.type = 'button'; chip.dataset.fk = 'k:' + task.id;
    chip.setAttribute('aria-expanded', String(open));
    chip.setAttribute('aria-label', `${steps.length ? `${done} of ${steps.length} steps done` : 'Steps'}, ${task.text}`);
  }
  return chip;
}
function dueChip(task) {
  const due = task.due, when = task.done ? 'later' : dueState(due);
  const chip = el(task.done ? 'span' : 'button', 'due-chip');
  chip.dataset.when = when;
  if (due.remind && !task.done) chip.dataset.remind = '';
  chip.append(icon(due.remind ? 'i-bell' : 'i-calendar'), el('span', '', dueLabel(due)));
  if (due.repeat) { const again = icon('i-repeat'); again.classList.add('again'); chip.append(again); chip.dataset.repeat = due.repeat; }
  if (!task.done) { chip.type = 'button'; chip.dataset.fk = 'dd:' + task.id; chip.setAttribute('aria-label', `Due ${dueLabel(due)}${when === 'late' ? ', overdue' : ''}. Change the date for: ${task.text}`); }
  return chip;
}
function stepsEl(task) {
  const steps = stepsOf(task);
  const box = el('div', 'steps');
  box.setAttribute('role', 'group'); box.setAttribute('aria-label', 'Steps for: ' + task.text);
  for (const step of steps) {
    const row = el('div', 'step'); row.dataset.step = step.id;
    if (step.done) row.dataset.done = '';
    const label = el('label', 'check');
    const tick = el('input'); tick.type = 'checkbox'; tick.checked = step.done; tick.dataset.fk = 'sc:' + step.id;
    tick.setAttribute('aria-label', (step.done ? 'Reopen step: ' : 'Step done: ') + step.text);
    label.append(tick);
    const text = el('input', 'step-text'); text.type = 'text'; text.value = step.text; text.maxLength = 200; text.dataset.fk = 'st:' + step.id;
    text.setAttribute('aria-label', 'Step'); text.setAttribute('enterkeyhint', 'done');
    const remove = el('button', 'step-x'); remove.type = 'button'; remove.dataset.fk = 'sx:' + step.id;
    remove.setAttribute('aria-label', 'Remove step: ' + step.text); remove.append(icon('i-close'));
    row.append(label, text, remove);
    box.append(row);
  }
  if (steps.length < STEP_MAX) {
    const row = el('div', 'step');
    const plus = el('span', 'step-plus'); plus.append(icon('i-plus'));
    const text = el('input', 'step-text step-new'); text.type = 'text'; text.maxLength = 200; text.dataset.fk = 'sn:' + task.id;
    text.placeholder = steps.length ? 'Another step' : 'Add a step'; text.setAttribute('aria-label', 'Add a step'); text.setAttribute('enterkeyhint', 'done');
    row.append(plus, text);
    box.append(row);
  } else box.append(el('p', 'steps-note', `${STEP_MAX} steps is the limit, to keep a task small.`));
  return box;
}
function rowEl(task, index, openTasks) {
  const li = el('li', 'row');
  li.dataset.id = task.id;
  if (task.done) li.dataset.done = '';
  const left = el('span', 'reveal left'); left.append(icon(task.done ? 'i-undo' : 'i-check'));
  const right = el('span', 'reveal right');
  const bin = icon('i-trash'); bin.classList.add('for-delete');
  right.append(bin);
  const card = el('div', 'card');

  const label = el('label', 'check');
  const box = el('input');
  box.type = 'checkbox';
  box.checked = task.done;
  box.dataset.fk = 'c:' + task.id;
  box.setAttribute('aria-label', (task.done ? 'Reopen: ' : 'Done: ') + task.text);
  label.append(box);
  card.append(label);
  if (task.star && !task.done) { li.dataset.star = ''; const star = icon('i-star'); star.classList.add('star-mark'); card.append(star); }

  // Steps sit under the words: a count when closed, the steps themselves when open.
  const extras = [], chips = el('div', 'chips');
  if (task.due) chips.append(dueChip(task));
  if (task.done) { if (stepsOf(task).length) chips.append(stepsChip(task, null)); }
  else {
    const open = expandedId === task.id;
    if (open || stepsOf(task).length) chips.append(stepsChip(task, open));
    if (open) extras.push(stepsEl(task));
  }
  if (chips.children.length) extras.unshift(chips);

  if (task.done) {
    const text = el('div', 'text'); text.append(el('span', 't', task.text));
    const remove = el('button', 'row-x'); remove.type = 'button'; remove.dataset.fk = 'x:' + task.id;
    remove.setAttribute('aria-label', 'Delete: ' + task.text); remove.append(icon('i-trash'));
    card.append(text, remove, ...extras);
  } else if (editingId === task.id) {
    card.classList.add('editing');
    const area = el('textarea', 'edit-text');
    area.value = task.text; area.maxLength = 2000; area.rows = 1; area.dataset.fk = 'e:' + task.id;
    area.setAttribute('aria-label', 'Edit thought'); area.setAttribute('enterkeyhint', 'done');
    const tools = el('div', 'edit-tools');
    const tool = (cls, name, text, key, disabled) => {
      const b = el('button', cls); b.type = 'button'; b.dataset.fk = key + ':' + task.id; b.disabled = !!disabled;
      b.append(icon(name), el('span', '', text)); return b;
    };
    tools.append(
      tool('tool-up icon-only', 'i-up', 'Move up', 'u', index === 0),
      tool('tool-down icon-only', 'i-down', 'Move down', 'd', index === openTasks.length - 1),
      tool('tool-insert icon-only', 'i-insert', 'Insert a task below', 'i'),
      tool('tool-steps icon-only', 'i-steps', 'Steps', 's'),
      tool('tool-star icon-only', 'i-star', task.star ? 'Unstar' : 'Star and pin to the top', 'st'),
      tool('tool-due icon-only', 'i-calendar', 'Due date', 'du'),
      tool('tool-move icon-only', 'i-move', 'Move to another list', 'm', state.lists.filter(l => !isGuest(l)).length < 2 || isGuest(current())),
      tool('tool-delete icon-only', 'i-trash', 'Delete', 'r'),
    );
    for (const b of tools.children) b.title = b.textContent;
    tools.querySelector('.tool-star').setAttribute('aria-pressed', String(!!task.star));
    const save = el('button', 'tool-save', 'Save'); save.type = 'button';
    tools.append(save);
    card.append(area, ...extras, tools);
  } else {
    li.dataset.canStep = '';                      // a short swipe left opens its steps
    const more = icon('i-steps'); more.classList.add('for-steps');
    right.append(more);
    const text = el('button', 'text'); text.type = 'button'; text.dataset.fk = 't:' + task.id;
    text.setAttribute('aria-label', 'Edit: ' + task.text);
    text.append(el('span', 't', task.text));
    const handle = el('button', 'handle'); handle.type = 'button'; handle.dataset.fk = 'h:' + task.id;
    handle.setAttribute('aria-label', `Reorder: ${task.text}. Use the up and down arrow keys.`);
    handle.append(icon('i-grip'));
    card.append(text, handle, ...extras);
  }
  li.append(left, right, card);
  if (enteringId === task.id) li.classList.add('entering');
  return li;
}

// A not-yet-saved task, opened at a chosen place by spread-to-insert or "Insert below".
let draft = null;                // { beforeId } while one is open
function draftEl() {
  const li = el('li', 'row draft entering');
  li.dataset.id = 'draft';
  const card = el('div', 'card editing');
  const dot = el('span', 'check'); dot.append(icon('i-plus'));
  const area = el('textarea', 'edit-text draft-text');
  area.maxLength = 2000; area.rows = 1; area.dataset.fk = 'draft'; area.placeholder = 'New task here';
  area.setAttribute('aria-label', 'New task'); area.setAttribute('enterkeyhint', 'done');
  const tools = el('div', 'edit-tools');
  const cancel = el('button', 'draft-cancel', 'Cancel'); cancel.type = 'button';
  const add = el('button', 'tool-save draft-add', 'Add'); add.type = 'button';
  tools.append(cancel, add);
  card.append(dot, area, tools);
  li.append(card);
  return li;
}
function startDraft(beforeId) {
  if (editingId) finishEdit({ refocus: false });
  draft = { beforeId: beforeId ?? null };
  render({ focus: 'draft' });
  content.querySelector('.draft')?.scrollIntoView({ block: 'nearest' });
}
function insertBelow(taskId) {
  const open = current().tasks.filter(t => !t.done);
  const at = open.findIndex(t => t.id === taskId);
  if (editingId) finishEdit({ refocus: false });
  sound.play('spread');
  startDraft(open[at + 1]?.id ?? null);
}
function cancelDraft() { if (!draft) return; draft = null; render({ flip: true }); }
function commitDraft({ keepFocus = true } = {}) {
  if (!draft) return;
  const text = content.querySelector('.draft-text')?.value ?? '';
  const { beforeId } = draft;
  draft = null;
  if (text.trim()) {
    const id = crypto.randomUUID();
    if (act({ type: 'add_item', listId: current().id, id, text, ...(beforeId ? { beforeId } : {}) })) { enteringId = id; sound.play('add'); buzz(8); }
  }
  render({ focus: keepFocus && text.trim() ? 't:' + enteringId : null });
}

function renderList() {
  const list = current();
  const openTasks = list.tasks.filter(t => !t.done);
  const doneTasks = list.tasks.filter(t => t.done);
  if (editingId && !openTasks.some(t => t.id === editingId)) editingId = null;
  if (expandedId && !openTasks.some(t => t.id === expandedId)) expandedId = null;

  if (renaming?.where !== 'title') $('title').textContent = list.name;
  $('title').dataset.icon = list.icon ?? '';
  $('title').classList.toggle('has-icon', !!list.icon);
  fillMeta($('count'), list, countText(list));
  $('list-bar').style.setProperty('--p', String(list.tasks.length ? Math.round(100 * (list.tasks.length - openTasks.length) / list.tasks.length) : 0));
  $('focus-open').toggleAttribute('data-on', !!focusSession());
  $('focus-open').setAttribute('aria-label', focusSession() ? 'Back to your three tasks' : 'Focus on three tasks');
  document.title = `${list.name} · Quiet List`;
  tint(document.documentElement, list?.color);
  // The Lists screen has its own copy, refreshed only while it is on show, so opening a list
  // does not recolour the screen being left before the new one has covered it.
  if (wide.matches || view === 'home') tint(home, list?.color);
  paintBrowserChrome();

  openEl.replaceChildren(...openTasks.map((t, i) => rowEl(t, i, openTasks)));
  if (draft) {
    const before = draft.beforeId ? openEl.querySelector(`.row[data-id="${CSS.escape(draft.beforeId)}"]`) : null;
    openEl.insertBefore(draftEl(), before);
  }
  openEl.hidden = !openTasks.length && !draft;
  doneEl.replaceChildren(...doneTasks.map(t => rowEl(t)));

  $('empty').hidden = openTasks.length > 0 || !!draft;
  [$('empty-title').textContent, $('empty-text').textContent] = emptyWords(list);
  $('empty').dataset.kind = list.tasks.length ? 'clear' : 'fresh';

  $('done-wrap').hidden = !doneTasks.length;
  $('done-toggle').textContent = `${doneTasks.length} done`;
  $('done-toggle').setAttribute('aria-expanded', String(doneOpen));
  doneEl.hidden = !doneOpen;
  $('clear-done').hidden = !doneOpen;

  const pager = $('pager');
  pager.replaceChildren();
  if (state.lists.length > 1 && state.lists.length <= 8) {
    for (const other of state.lists) {
      const dot = el('button'); dot.type = 'button'; dot.dataset.id = other.id; dot.dataset.fk = 'p:' + other.id;
      dot.setAttribute('aria-label', other.name);
      if (other.id === list.id) dot.setAttribute('aria-current', 'true');
      pager.append(dot);
    }
  }
  for (const area of content.querySelectorAll('.edit-text')) autosize(area);
}

// The mark beside a list's name: a ring that fills as its tasks get done, around its icon (or a small stone).
function paintMark(node, list, glyph) {
  const total = list?.tasks.length ?? 0, done = list ? list.tasks.filter(t => t.done).length : 0;
  const ring = document.createElementNS(SVG, 'svg'); ring.setAttribute('viewBox', '0 0 36 36'); ring.setAttribute('class', 'ring');
  const track = document.createElementNS(SVG, 'circle'), arc = document.createElementNS(SVG, 'circle');
  for (const c of [track, arc]) { c.setAttribute('cx', '18'); c.setAttribute('cy', '18'); c.setAttribute('r', '15.5'); c.setAttribute('pathLength', '100'); }
  track.setAttribute('class', 'ring-track'); arc.setAttribute('class', 'ring-arc');
  const share = total ? Math.round(done / total * 100) : 0;
  arc.style.setProperty('--p', String(share));
  if (share === 100) node.dataset.full = ''; else delete node.dataset.full;
  ring.append(track, arc);
  node.replaceChildren(ring, glyph ? el('span', 'mark-icon', glyph) : el('span', 'mark-dot'));
}
// "4 done today · 3-day streak · 2 due": the Lists screen's pulse.
function renderPulse() {
  const today = localDay(), doneToday = daysOf(state)[today] ?? 0, streak = streakOf(state, today);
  const due = dueSummary();
  const bits = [];
  const chip = (cls, iconName, text, label) => { const b = el('span', 'pulse-chip ' + cls); if (iconName) b.append(icon(iconName)); b.append(el('span', '', text)); if (label) b.setAttribute('aria-label', label); return b; };
  bits.push(chip('done', 'i-check', `${doneToday} done today`));
  if (streak > 0) { const flame = chip('streak', 'i-flame', `${streak}-day streak`); flame.dataset.hot = streak >= 7 ? '2' : streak >= 3 ? '1' : '0'; bits.push(flame); }
  $('pulse').replaceChildren(...bits);
  renderToday(due);
}
// Today: a tile above the lists with what is due today or overdue, across every list.
function renderToday(due = dueSummary()) {
  const tile = $('due-open'), count = due.today + due.overdue;
  tile.hidden = !count;
  if (!count) return;
  const now = new Date();
  const soonest = state.lists.flatMap(list => list.tasks.filter(t => !t.done && t.due && dueState(t.due, now) !== 'later'))
    .sort((a, b) => dueAt(a.due) - dueAt(b.due));
  tile.querySelector('.today-count').textContent = [due.today ? `${due.today} due today` : '', due.overdue ? `${due.overdue} overdue` : ''].filter(Boolean).join(' · ');
  tile.querySelector('.today-names').textContent = soonest.slice(0, 2).map(t => t.text).join(' · ') + (soonest.length > 2 ? ` · +${soonest.length - 2}` : '');
  tile.toggleAttribute('data-late', !!due.overdue);
}
// The app's icon on the home screen shows how many things are due today or overdue (where the system allows it).
let shownBadge = -1;
function updateBadge() {
  if (!('setAppBadge' in navigator)) return;
  const { today, overdue } = dueSummary(), n = today + overdue;
  if (n === shownBadge) return;
  shownBadge = n;
  (n ? navigator.setAppBadge(n) : navigator.clearAppBadge()).catch(() => {});
}
function renderHome() {
  renderSearch();
  renderTidyNotice();
  renderPulse();
  // The room's slow drifting light takes its colours from the first few lists.
  state.lists.slice(0, 3).forEach((list, i) => home.style.setProperty('--a' + (i + 1), hueOf(list)));
  if (renaming?.where === 'tile' && listsEl.contains(renaming.input)) return;      // leave the field being typed in alone
  listsEl.replaceChildren(...state.lists.map(list => {
    const li = el('li', 'tile-row hue');
    li.dataset.id = list.id;
    tint(li, list?.color);
    li.style.setProperty('--i', String(state.lists.indexOf(list)));
    if (list.id === activeId) li.setAttribute('aria-current', 'true');
    const left = el('span', 'reveal left'); left.append(icon('i-plus'));
    const right = el('span', 'reveal right');
    const binIcon = icon('i-trash'); binIcon.classList.add('for-delete');
    const sweepIcon = icon('i-sweep'); sweepIcon.classList.add('for-sweep');
    right.append(sweepIcon, binIcon);
    if (list.tasks.some(t => t.done)) li.setAttribute('data-can-sweep', '');
    const tile = el('div', 'tile');
    const open = el('button', 'tile-open'); open.type = 'button'; open.dataset.fk = 'l:' + list.id;
    const meta = el('span', 'tile-count'); fillMeta(meta, list, summary(list));
    const mark = el('span', 'tile-mark'); paintMark(mark, list, list.icon);
    open.append(mark, el('span', 'tile-name', list.name), meta);
    const handle = el('button', 'handle'); handle.type = 'button'; handle.dataset.fk = 'lh:' + list.id;
    handle.setAttribute('aria-label', `Reorder list: ${list.name}. Use the up and down arrow keys.`);
    handle.append(icon('i-grip'));
    tile.append(open, handle);
    li.append(left, right, tile);
    return li;
  }));
}

function render({ flip = true, focus = null } = {}) {
  const key = focus ?? document.activeElement?.dataset?.fk;
  const before = flip && !calm.matches ? measure() : null;
  renderHome();
  renderList();
  updateBadge();
  if (before) playFlip(before);
  enteringId = null;
  if (key) document.querySelector(`[data-fk="${CSS.escape(key)}"]`)?.focus({ preventScroll: true });
}

// Tints the phone's status bar / browser toolbar to match the open list.
const themeMeta = document.querySelector('meta[name="theme-color"]');
const paint = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
function paintBrowserChrome() {
  if (!themeMeta || !paint) return;
  try {
    paint.fillStyle = getComputedStyle(document.documentElement).getPropertyValue('--bg').trim();
    paint.fillRect(0, 0, 1, 1);
    const [r, g, b] = paint.getImageData(0, 0, 1, 1).data;
    themeMeta.content = '#' + [r, g, b].map(v => v.toString(16).padStart(2, '0')).join('');
  } catch { /* cosmetic only */ }
}
phoneIsLight.addEventListener('change', () => { applyTheme(); paintBrowserChrome(); });

function autosize(area) {
  if (CSS.supports('field-sizing', 'content')) return;
  area.style.height = 'auto';
  area.style.height = area.scrollHeight + 'px';
}

/* ---------- navigation ---------- */
function applyView() {
  app.dataset.view = view;
  home.inert = !wide.matches && view !== 'home';
  listPane.inert = !wide.matches && view !== 'list';
}
// The Lists screen's address. It must not equal any element's id: browsers scroll to the element
// whose id matches the address, which is what used to push the search field out of view.
const HOME_HASH = 'overview';
function setHash(hash, replace) {
  try {
    if (location.hash === '#' + hash) return;
    if (replace) location.replace('#' + hash); else location.hash = hash;
  } catch { /* sandboxed frames may refuse; the view has already changed */ }
}
let lastGlint = -Infinity;
function glint() {
  if (calm.matches || performance.now() - lastGlint < 20000) return;       // an occasional touch, not a habit
  lastGlint = performance.now();
  listsEl.classList.remove('glint');
  void listsEl.offsetWidth;
  listsEl.classList.add('glint');
  setTimeout(() => listsEl.classList.remove('glint'), 2200);
}
// Going back, the list folds into the tile it came from.
function foldIntoTile() {
  if (wide.matches || calm.matches) return;
  const tile = listsEl.querySelector(`.tile-row[data-id="${CSS.escape(activeId)}"]`);
  if (!tile) return;
  const frame = app.getBoundingClientRect(), pane = home.getBoundingClientRect(), box = tile.getBoundingClientRect();
  const scale = pane.width / home.offsetWidth || 1, cx = pane.left + pane.width / 2, cy = pane.top + pane.height / 2;
  const at = (value, centre) => centre + (value - centre) / scale;          // where the tile will be once the screen has settled
  const top = at(box.top, cy) - frame.top, left = at(box.left, cx) - frame.left, right = frame.right - at(box.right, cx), bottom = frame.bottom - at(box.bottom, cy);
  if (top < 0 || bottom < 0) return;                                        // its tile is scrolled out of view: a plain fade is clearer
  const small = `inset(${top}px ${right}px ${bottom}px ${left}px round 20px)`;
  listPane.classList.add('closing-to-tile');
  // The list's content goes at once (CSS); its coloured surface shrinks onto its own tile and then dissolves into it.
  const fold = listPane.animate([
    { clipPath: 'inset(0px 0px 0px 0px round 0px)', opacity: 1, offset: 0, easing: 'cubic-bezier(0.16, 1, 0.3, 1)' },
    { clipPath: small, opacity: 0.9, offset: 0.55, easing: 'ease-out' },
    { clipPath: small, opacity: 0, offset: 1 },
  ], { duration: 250 });
  const done = () => {                        // hand back to the normal hidden state without replaying a fade
    listPane.style.transition = 'none';
    listPane.classList.remove('closing-to-tile');
    void listPane.offsetWidth;
    listPane.style.transition = '';
  };
  fold.finished.then(done, done);
}
function showHome({ focus = true, fold = false } = {}) {
  const wasList = view === 'list';
  const folding = fold && wasList && !wide.matches && !calm.matches;
  view = 'home';
  editingId = null; draft = null; expandedId = null;
  // When the list folds back into its tile, the Lists screen is already at rest underneath it.
  if (folding) home.style.transition = 'none';
  applyView();
  render({ flip: false });
  if (folding) { void home.offsetWidth; home.style.transition = ''; foldIntoTile(); }
  if (wasList) setTimeout(glint, folding ? 270 : 0);                 // the light pass waits until the fold has gone
  setHash(HOME_HASH);
  if (focus && !wide.matches) {
    const tile = document.querySelector(`[data-fk="l:${CSS.escape(activeId)}"]`);
    tile?.focus({ preventScroll: true });
    tile?.scrollIntoView({ block: 'nearest' });
  }
}
// Rows rise in one after another when a list appears.
function stagger() {
  if (calm.matches) return;
  [...openEl.children].slice(0, 12).forEach((li, i) => li.style.setProperty('--i', i));
  openEl.classList.remove('stagger');
  void openEl.offsetWidth;
  openEl.classList.add('stagger');
  setTimeout(() => openEl.classList.remove('stagger'), 900);
}
function openList(listId, { replace = false, focus = false } = {}) {
  if (!state.lists.some(l => l.id === listId)) return;
  const changed = listId !== activeId;
  if (changed) { run = 0; draft = null; expandedId = null; $('combo').hidden = true; }
  activeId = listId;
  view = 'list';
  editingId = null;
  savePrefs();
  applyView();
  render({ flip: false });
  if (changed) scroller.scrollTop = 0;
  setHash('list-' + listId, replace);
  if (focus) $('title').focus({ preventScroll: true });
}
function stepList(direction) {
  const next = state.lists[state.lists.findIndex(l => l.id === activeId) + direction];
  if (!next || navBusy) return false;
  slideToList(next, direction);
  return true;
}
function route() {
  const hash = location.hash.slice(1);
  if (hash.startsWith('join-')) {                    // an invitation link: remember the code, show the app, then ask
    const code = hash.slice(5);
    setHash('list-' + activeId, true);
    if (!STANDALONE) sessionReady.then(() => openJoin(code));
    return;
  }
  if (hash === HOME_HASH || hash === 'lists') { if (view !== 'home') showHome({ focus: false }); return; }
  const listId = hash.startsWith('list-') ? hash.slice(5) : null;
  if (listId && state.lists.some(l => l.id === listId)) {
    if (view !== 'list' || listId !== activeId) openList(listId, { replace: true });
  }
}

/* ---------- item actions ---------- */
let usingKeyboard = false;
addEventListener('keydown', () => { usingKeyboard = true; }, true);
addEventListener('pointerdown', () => { usingKeyboard = false; }, true);

// A finished or deleted row leaves as a copy that floats above the list, while the real list
// has already closed the gap. Nothing is ever waiting on an animation.
function sendOff(li, kind) {
  if (calm.matches || !li?.isConnected) return;
  const from = li.getBoundingClientRect(), frame = app.getBoundingClientRect();
  const liveCard = li.querySelector('.card');
  const swipedAt = liveCard?.style.transform || '';
  const ghost = li.cloneNode(true);
  ghost.classList.add('row-ghost');
  ghost.classList.remove('entering', 'found');
  ghost.removeAttribute('data-id');
  ghost.inert = true;
  ghost.setAttribute('aria-hidden', 'true');
  for (const node of ghost.querySelectorAll('[data-fk]')) node.removeAttribute('data-fk');
  Object.assign(ghost.style, { position: 'absolute', left: `${from.left - frame.left}px`, top: `${from.top - frame.top}px`, width: `${from.width}px`, height: `${from.height}px` });
  const card = ghost.querySelector('.card');
  const done = kind === 'done';
  if (done) { const box = ghost.querySelector('.check input'); if (box) box.checked = true; }
  app.append(ghost);
  const gone = () => ghost.remove();
  if (swipedAt) {                                   // carry on in the direction of the swipe
    card.classList.remove('spring', 'fling');
    card.animate([{ transform: swipedAt }, { transform: `translateX(${done ? 112 : -112}%)` }], { duration: 190, easing: 'cubic-bezier(0.5, 0, 0.9, 0.4)', fill: 'forwards' });
    ghost.animate([{ opacity: 1 }, { opacity: 1, offset: 0.55 }, { opacity: 0 }], { duration: 300, fill: 'forwards' }).finished.then(gone, gone);
  } else {
    // Stays solid the whole way (no see-through overlap with the rows closing up beneath it):
    // a finished task shows its tick and strike for a beat, then slides off to the done side; a deleted one leaves the other way at once.
    ghost.style.background = 'transparent';
    if (done) requestAnimationFrame(() => ghost.classList.add('completing'));
    const hold = done ? 0.34 : 0;
    card.animate([
      { transform: 'translateX(0)', offset: 0 },
      { transform: 'translateX(0)', offset: hold, easing: 'cubic-bezier(0.5, 0, 0.9, 0.4)' },
      { transform: `translateX(${done ? 112 : -112}%)`, offset: 1 },
    ], { duration: done ? 330 : 200, fill: 'forwards' }).finished.then(gone, gone);
  }
}

let run = 0, lastDoneAt = 0;       // tasks finished in quick succession
const RUN_WINDOW = 3200;           // ms between completions that still count as the same run
const pendingCheers = [];         // lists cleared from the focus screen; celebrated when it closes
async function setDone(taskId, done, li, { swiped = false, listId = null, staged = false } = {}) {
  const list = listId ? state.lists.find(l => l.id === listId) : current();
  const task = list?.tasks.find(t => t.id === taskId);
  if (done && task && !task.done && dueOf(task)?.repeat) { rollRepeat(list, task, li, staged); return; }
  if (!task || !act({ type: 'update_item', listId: list.id, itemId: taskId, done })) { render(); return; }
  const streakBefore = streakOf(state);
  act({ type: 'count_done', day: localDay(), ...(done ? {} : { undo: true }) });       // today's tally, for the streak
  announce((done ? 'Done: ' : 'Reopened: ') + task.text);
  const cleared = done && !list.tasks.some(t => !t.done);
  if (done) { const t = performance.now(); run = t - lastDoneAt < RUN_WINDOW ? run + 1 : 1; lastDoneAt = t; } else run = 0;
  let reward = null;
  if (cleared && !isGuest(list)) {                 // the tally belongs to the list's owner
    const before = clearedOf(state);
    act({ type: 'award_clear', listId: list.id });
    reward = { counted: clearedOf(state) > before, total: clearedOf(state) };
  }
  sound.play(cleared && !staged ? 'clear' : done ? 'done' : 'undone', { step: run - 1 });
  if (done) {
    buzz(12);
    if (!staged) showRun();
    if (li) { sparks(li); sendOff(li, 'done'); }
    if (run >= 2 && !staged) setTimeout(comboWave, 120);
    const streak = streakOf(state);
    if (streak > streakBefore && STREAK_MARKS.includes(streak) && !cleared) setTimeout(() => { sound.play('streak'); showBanner(`${streak}-day streak`, STREAK_WORDS[STREAK_MARKS.indexOf(streak)]); }, 500);
  }
  render({ focus: staged ? 'none' : done ? null : 'c:' + taskId });
  if (cleared && staged) pendingCheers.push({ list, reward });
  else if (cleared) celebrate(list, reward);
  if (done && !staged) thoughtOrNext();
}
// A repeating task is never closed: it counts as done today and comes straight back on its next date.
function rollRepeat(list, task, li, staged) {
  const next = nextDue(task.due, localDay());
  if (next.time) { const [y, m, d] = next.date.split('-').map(Number), [hh, mm] = next.time.split(':').map(Number); next.at = new Date(y, m - 1, d, hh, mm).getTime(); }
  const streakBefore = streakOf(state);
  if (!act([{ type: 'set_due', listId: list.id, itemId: task.id, due: next }, { type: 'count_done', day: localDay() }], { toast: `Done. Back ${dueLabel(next)}`, undo: true })) { render(); return; }
  announce(`Done: ${task.text}. It comes back ${dueLabel(next)}.`);
  const t = performance.now(); run = t - lastDoneAt < RUN_WINDOW ? run + 1 : 1; lastDoneAt = t;
  sound.play('done', { step: run - 1 }); buzz(12);
  if (!staged) showRun();
  if (li) sparks(li);
  const streak = streakOf(state);
  if (streak > streakBefore && STREAK_MARKS.includes(streak)) setTimeout(() => { sound.play('streak'); showBanner(`${streak}-day streak`, STREAK_WORDS[STREAK_MARKS.indexOf(streak)]); }, 500);
  render({ flip: false, focus: staged ? 'none' : 'c:' + task.id });
  const chip = openEl.querySelector(`.row[data-id="${CSS.escape(task.id)}"] .due-chip`);
  if (chip && !calm.matches) chip.animate([{ transform: 'rotate(-8deg) scale(0.6)', opacity: 0.2 }, { transform: 'rotate(4deg) scale(1.1)', opacity: 1, offset: 0.6 }, { transform: 'none' }], { duration: 520, easing: 'ease-out' });
}
// A star pins a task: it moves to the top of its list, glows, and is offered first in Focus.
function toggleStar(taskId) {
  const list = current(), task = list.tasks.find(t => t.id === taskId);
  if (!task) return;
  const on = !task.star, first = list.tasks[0];
  const ops = [{ type: 'update_item', listId: list.id, itemId: taskId, star: on }];
  if (on && first && first.id !== taskId) ops.push({ type: 'move_item', listId: list.id, itemId: taskId, beforeId: first.id });
  if (!act(ops, { toast: on ? 'Starred and pinned to the top' : 'Star removed', undo: true })) return;
  sound.play(on ? 'due' : 'tick'); buzz(on ? 14 : 6);
  editingId = null;
  render({ focus: 't:' + taskId });
  const card = openEl.querySelector(`.row[data-id="${CSS.escape(taskId)}"] .card`);
  if (on && card && !calm.matches) { card.classList.remove('starring'); void card.offsetWidth; card.classList.add('starring'); card.addEventListener('animationend', () => card.classList.remove('starring'), { once: true }); }
}
const STREAK_MARKS = [3, 7, 14, 30, 50, 100];
const STREAK_WORDS = ['Three days running. It is becoming a habit.', 'A whole week. Look at you go.', 'Two weeks without a gap.',
  'A month of showing up.', 'Fifty days. Quietly unstoppable.', 'One hundred days. Legendary.'];
// A run of quick ticks sends a wave of light down the rest of the list.
function comboWave() {
  if (calm.matches || view !== 'list') return;
  const rows = [...openEl.querySelectorAll(':scope > .row:not(.completing)')].slice(0, 12);
  rows.forEach((row, i) => {
    const card = row.querySelector('.card'); if (!card) return;
    card.classList.remove('wave'); void card.offsetWidth;
    card.style.setProperty('--w', String(i)); card.classList.add('wave');
    card.addEventListener('animationend', () => card.classList.remove('wave'), { once: true });
  });
}
let runTimer = 0;
function showRun() {
  const badge = $('combo');
  clearTimeout(runTimer);
  if (run < 2) { badge.hidden = true; return; }
  badge.textContent = `×${run}`;
  badge.hidden = false;
  badge.classList.remove('leave', 'bump');
  void badge.offsetWidth;
  badge.classList.add('bump');
  runTimer = setTimeout(() => { badge.classList.add('leave'); runTimer = setTimeout(() => { badge.hidden = true; }, calm.matches ? 0 : 420); }, RUN_WINDOW - 500);
}
function sparks(li) {
  if (calm.matches) return;
  const from = li.querySelector('.check')?.getBoundingClientRect(), frame = app.getBoundingClientRect();
  if (!from) return;
  const count = 6 + Math.min(run, 8) * 2;                 // a longer run throws more sparks
  for (let i = 0; i < count; i++) {
    const spark = el('span', 'spark');
    const angle = (i / count) * Math.PI * 2 + Math.random() * 0.6, reach = 26 + Math.random() * 26;
    spark.style.left = `${from.left - frame.left + from.width / 2 - 3}px`;
    spark.style.top = `${from.top - frame.top + from.height / 2 - 3}px`;
    spark.style.setProperty('--bx', `${Math.cos(angle) * reach}px`);
    spark.style.setProperty('--by', `${Math.sin(angle) * reach}px`);
    spark.style.setProperty('--br', `${Math.random() * 300}deg`);
    app.append(spark);
    setTimeout(() => spark.remove(), 650);
  }
}
function thoughtOrNext() {
  // After a row disappears, keep keyboard users in the list instead of dropping focus on the page.
  // Touch and mouse users are left alone: moving focus there would pop a keyboard or a focus ring.
  if (usingKeyboard && document.activeElement === document.body) (openEl.querySelector('.check input') || thought).focus({ preventScroll: true });
}

async function removeTask(taskId, li) {
  const list = current();
  if (!act({ type: 'delete_item', listId: list.id, itemId: taskId }, { toast: 'Deleted', undo: true })) return;
  sound.play('delete');
  if (editingId === taskId) editingId = null;
  sendOff(li, 'delete');
  render();
  thoughtOrNext();
}

function shiftTask(taskId, direction, focusKey) {
  const list = current();
  const open = list.tasks.filter(t => !t.done);
  const from = open.findIndex(t => t.id === taskId);
  const to = from + direction;
  if (from < 0 || to < 0 || to >= open.length) return;
  const beforeId = direction < 0 ? open[to].id : open[to + 1]?.id ?? null;
  if (!act({ type: 'move_item', listId: list.id, itemId: taskId, beforeId })) return;
  sound.play('tick');
  render({ focus: focusKey });
  announce(`Moved to ${to + 1} of ${open.length}.`);
}
function shiftList(listId, direction) {
  const from = state.lists.findIndex(l => l.id === listId);
  const to = from + direction;
  if (to < 0 || to >= state.lists.length) return;
  const beforeId = direction < 0 ? state.lists[to].id : state.lists[to + 1]?.id ?? null;
  if (!act({ type: 'move_list', listId, beforeId })) return;
  sound.play('tick');
  render({ focus: 'lh:' + listId });
  announce(`Moved to ${to + 1} of ${state.lists.length}.`);
}

function cheer() {
  if (calm.matches) return;
  const empty = $('empty');
  empty.classList.remove('cheer');
  void empty.offsetWidth;
  empty.classList.add('cheer');
  buzz(24);
}

/* ---------- editing in place ---------- */
function startEdit(taskId) {
  editingId = taskId;
  render({ flip: false, focus: 'e:' + taskId });
  const area = content.querySelector('.edit-text');
  if (area) { area.setSelectionRange(area.value.length, area.value.length); autosize(area); }
}
// Stores what is typed. Returns false when the box was emptied (the caller decides what that means).
function commitEditText() {
  const area = content.querySelector('.edit-text');
  const list = current();
  const task = list.tasks.find(t => t.id === editingId);
  if (!area || !task) return true;
  const text = area.value.trim();
  if (!text) return false;
  if (text !== task.text) act({ type: 'update_item', listId: list.id, itemId: task.id, text });
  return true;
}
function finishEdit({ save = true, refocus = true } = {}) {
  const taskId = editingId;
  if (!taskId) return;
  if (save && !commitEditText()) { removeTask(taskId, content.querySelector(`.row[data-id="${CSS.escape(taskId)}"]`)); return; }
  editingId = null;
  // Swap just this row so a tap that caused the blur still lands on its target.
  const li = content.querySelector(`.row[data-id="${CSS.escape(taskId)}"]`);
  const open = current().tasks.filter(t => !t.done);
  const index = open.findIndex(t => t.id === taskId);
  if (li && index >= 0) li.replaceWith(rowEl(open[index], index, open)); else render({ flip: false });
  renderHome();
  if (refocus) document.querySelector(`[data-fk="t:${CSS.escape(taskId)}"]`)?.focus({ preventScroll: true });
}

/* ---------- touch: swipe, hold-to-drag, drag by grip ---------- */
function suppressClick(node) {
  const stop = event => { event.stopPropagation(); event.preventDefault(); };
  node.addEventListener('click', stop, { capture: true, once: true });
  setTimeout(() => node.removeEventListener('click', stop, { capture: true }), 350);
}

function startDrag(li, pointer, { scrollBox, onDrop }) {
  const ol = li.parentElement;
  const items = [...ol.children];
  const from = items.indexOf(li);
  const scroll0 = scrollBox.scrollTop;
  const rects = items.map(node => { const r = node.getBoundingClientRect(); return { top: r.top + scroll0, height: r.height }; });
  const gap = items.length > 1 ? rects[1].top - (rects[0].top + rects[0].height) : 0;
  const span = rects[from].height + gap;
  const y0 = pointer.clientY;
  let y = y0, to = from, frame = 0;
  gesture = 'drag';
  li.classList.add('dragging'); ol.classList.add('sorting'); document.body.classList.add('is-dragging');
  buzz(8); sound.play('lift');

  const update = () => {
    const dy = (y - y0) + (scrollBox.scrollTop - scroll0);
    li.style.transform = `translateY(${dy}px) scale(1.02)`;
    const center = rects[from].top + rects[from].height / 2 + dy;
    let target = from;
    items.forEach((node, i) => {
      if (i === from) return;
      const middle = rects[i].top + rects[i].height / 2;
      let shift = 0;
      if (i < from && center < middle) { shift = span; target = Math.min(target, i); }
      if (i > from && center > middle) { shift = -span; target = Math.max(target, i); }
      node.style.transform = shift ? `translateY(${shift}px)` : '';
    });
    to = target;
  };
  const autoScroll = () => {
    const box = scrollBox.getBoundingClientRect();
    const edge = 64;
    let speed = 0;
    if (y < box.top + edge) speed = -(box.top + edge - y) / 4;
    else if (y > box.bottom - edge) speed = (y - (box.bottom - edge)) / 4;
    if (speed) { scrollBox.scrollTop += Math.max(-14, Math.min(14, speed)); update(); }
    frame = requestAnimationFrame(autoScroll);
  };
  const move = event => {
    if (event.pointerId !== pointer.pointerId) return;
    y = event.clientY;
    update();
    event.preventDefault();
  };
  const end = event => {
    if (event.pointerId !== pointer.pointerId) return;
    cancelAnimationFrame(frame);
    removeEventListener('pointermove', move); removeEventListener('pointerup', end); removeEventListener('pointercancel', end);
    ol.classList.remove('sorting'); document.body.classList.remove('is-dragging');
    gesture = null;
    suppressClick(li);
    sound.play('drop');
    if (event.type === 'pointerup' && to !== from) {
      const rest = items.filter(node => node !== li);
      onDrop(li.dataset.id, rest[to]?.dataset.id ?? null);
    } else {
      li.classList.remove('dragging');
      for (const node of items) node.style.transform = '';
    }
  };
  addEventListener('pointermove', move, { passive: false });
  addEventListener('pointerup', end);
  addEventListener('pointercancel', end);
  frame = requestAnimationFrame(autoScroll);
  update();
}

// Edge strips: a sideways swipe that starts near either side of the screen switches lists, even on a task.
// The outermost 24px stay with the phone's own back gesture; the middle keeps the task swipes.
const inEdgeStrip = (x, width = listPane.offsetWidth) => {
  const strip = Math.max(56, width * 0.15);
  return (x >= 24 && x < strip) || (x <= width - 24 && x > width - strip);
};
const STEPS_AT = 40;              // px to the left where letting go opens a task's steps; further on, it deletes as before
function watchItems(container, { scrollBox, itemSelector, onDrop, swipe, onSteps = null, cardSelector = '.card', fling = true, edges = false, holdSkip = null, sweep = null }) {
  container.addEventListener('pointerdown', event => {
    if (event.button || gesture) return;
    const li = event.target.closest(itemSelector);
    if (!li || li.querySelector('.editing') || event.target.closest('.steps')) return;
    const canStep = !!onSteps && li.hasAttribute('data-can-step');
    const isDone = 'done' in li.dataset;
    const handle = event.target.closest('.handle');
    if (handle && edges && event.pointerType === 'touch' && !wide.matches && inEdgeStrip(event.clientX)) {
      // The grip sits in the right-hand edge strip: up or down carries the task, sideways switches list.
      const y0 = event.clientY, x0 = event.clientX;
      const stop = () => { removeEventListener('pointermove', decide); removeEventListener('pointerup', stop); removeEventListener('pointercancel', stop); };
      const decide = ev => {
        if (ev.pointerId !== event.pointerId) return;
        const dx = ev.clientX - x0, dy = ev.clientY - y0;
        if (Math.hypot(dx, dy) < 8) return;
        stop();
        if (Math.abs(dy) >= Math.abs(dx) && !gesture) { handle.focus({ preventScroll: true }); startDrag(li, { pointerId: event.pointerId, clientY: ev.clientY }, { scrollBox, onDrop }); }
      };
      addEventListener('pointermove', decide, { passive: false }); addEventListener('pointerup', stop); addEventListener('pointercancel', stop);
      return;
    }
    if (handle) {
      event.preventDefault();
      handle.focus({ preventScroll: true });
      startDrag(li, event, { scrollBox, onDrop });
      return;
    }
    const card = li.querySelector(cardSelector);
    const x0 = event.clientX, y0 = event.clientY;
    let mode = null, dx = 0, armed = false, lastY = y0;

    const detach = () => {
      clearTimeout(hold);
      removeEventListener('pointermove', move); removeEventListener('pointerup', up); removeEventListener('pointercancel', cancel);
    };
    // Press and hold with a finger or pen lifts the row for reordering (holding a list's name renames it instead).
    const hold = event.pointerType !== 'mouse' && !isDone && !(holdSkip && event.target.closest(holdSkip)) ? setTimeout(() => {
      if (mode || gesture) return;
      detach();
      startDrag(li, { pointerId: event.pointerId, clientY: lastY }, { scrollBox, onDrop });
    }, 420) : 0;

    const move = ev => {
      if (ev.pointerId !== event.pointerId) return;
      dx = ev.clientX - x0; lastY = ev.clientY;
      const dy = ev.clientY - y0;
      if (!mode) {
        if (Math.hypot(dx, dy) < 8) return;
        clearTimeout(hold);
        if (swipe && card && !gesture && Math.abs(dx) > Math.abs(dy) * 1.3) {
          if (edges && event.pointerType === 'touch' && !wide.matches && inEdgeStrip(x0)) { detach(); return; }   // the list switcher takes it
          mode = 'swipe'; gesture = 'swipe';
          card.classList.remove('spring');
          try { card.setPointerCapture(event.pointerId); } catch { /* pointer already gone */ }
        } else { detach(); return; }
      }
      ev.preventDefault();
      li.dataset.swipe = dx > 0 ? 'complete' : 'delete';
      card.style.transform = `translateX(${dx}px)`;
      const tiered = !!sweep && dx < 0 && li.hasAttribute('data-can-sweep');
      const now = Math.abs(dx) > (tiered ? Math.min(240, li.offsetWidth * 0.62) : Math.min(96, li.offsetWidth * 0.3));
      if (tiered || li.dataset.zone === 'sweep') {
        const inSweep = tiered && dx <= -Math.min(96, li.offsetWidth * 0.3) && !now;
        if (inSweep !== (li.dataset.zone === 'sweep')) { if (inSweep) { li.dataset.zone = 'sweep'; buzz(5); sound.play('tick'); } else delete li.dataset.zone; }
      }
      if (now !== armed) { armed = now; li.toggleAttribute('data-armed', armed); if (armed) { buzz(6); sound.play('tick'); } }
      if (canStep) {
        const inZone = dx <= -STEPS_AT && !armed;
        if (inZone !== (li.dataset.zone === 'steps')) { if (inZone) { li.dataset.zone = 'steps'; buzz(4); } else delete li.dataset.zone; }
      }
    };
    const settle = () => {
      card.classList.add('spring');
      card.style.transform = '';
      li.removeAttribute('data-armed');
      delete li.dataset.zone;
      setTimeout(() => { if (!card.style.transform) delete li.dataset.swipe; }, 320);
    };
    const up = async ev => {
      if (ev.pointerId !== event.pointerId) return;
      detach();
      if (mode !== 'swipe') return;
      gesture = null;
      suppressClick(li);
      if (!armed) {
        const openSteps = canStep && dx <= -STEPS_AT && ev.type === 'pointerup';
        const sweepNow = li.dataset.zone === 'sweep' && ev.type === 'pointerup';
        if (openSteps) { delete li.dataset.swipe; onSteps(li, dx); } else settle();
        if (sweepNow) sweep(li);
        return;
      }
      const action = dx > 0 ? 'complete' : 'delete';
      if (!fling) { settle(); swipe(li, action); return; }     // the item stays; the action opens something
      swipe(li, action);                         // the row's exit continues from where the finger left it; nothing waits
    };
    const cancel = ev => {
      if (ev.pointerId !== event.pointerId) return;
      detach();
      if (mode === 'swipe') { gesture = null; settle(); }
    };
    addEventListener('pointermove', move, { passive: false });
    addEventListener('pointerup', up);
    addEventListener('pointercancel', cancel);
  });
}

watchItems(content, {
  scrollBox: scroller,
  itemSelector: '.row',
  onDrop: (taskId, beforeId) => { act({ type: 'move_item', listId: current().id, itemId: taskId, beforeId }); render(); },
  swipe: (li, action) => {
    const taskId = li.dataset.id;
    if (action === 'delete') removeTask(taskId, li);
    else setDone(taskId, !('done' in li.dataset), li, { swiped: true });
  },
  onSteps: (li, dx) => toggleSteps(li.dataset.id, { open: true, from: dx }),
  edges: true,
});
watchItems(listsEl, {
  scrollBox: $('home-scroll'),
  itemSelector: '.tile-row',
  cardSelector: '.tile',
  fling: false,
  holdSkip: '.tile-name',
  sweep: li => sweepDone(li.dataset.id, { tile: true }),
  onDrop: (listId, beforeId) => { act({ type: 'move_list', listId, beforeId }); render(); },
  // Right: add to this list without opening it. Left: delete the whole list, after asking.
  swipe: (li, action) => { if (action === 'delete') askDeleteList(li.dataset.id); else openQuickAdd(li.dataset.id); },
});

// Once a gesture owns the touch, stop the page from scrolling underneath it.
document.addEventListener('touchmove', event => { if (gesture && event.cancelable) event.preventDefault(); }, { passive: false });
content.addEventListener('contextmenu', event => { if (event.target.closest('.card') && !event.target.closest('textarea')) event.preventDefault(); });

/* ---------- touch: pull down to add ---------- */
const PULL_AT = 58;
const PULL_FAR = 150;            // a second stop, further down: let go there to go back to all lists
function watchPull({ box, moved, hint, label, idle, ready, allowed, onRelease, far = null }) {
  let pull = null;
  box.addEventListener('touchstart', event => {
    pull = event.touches.length === 1 && box.scrollTop <= 0 && !editingId && !draft && !gesture && allowed()
      ? { x: event.touches[0].clientX, y: event.touches[0].clientY, active: false, distance: 0 } : null;
  }, { passive: true });
  box.addEventListener('touchmove', event => {
    if (!pull || (gesture && gesture !== 'pull')) return;
    if (event.touches.length !== 1) { if (pull.active) end({ type: 'touchcancel' }); else pull = null; return; }
    const dx = event.touches[0].clientX - pull.x, dy = event.touches[0].clientY - pull.y;
    if (!pull.active) {
      if (dy > 10 && dy > Math.abs(dx) * 1.5 && box.scrollTop <= 0) { pull.active = true; gesture = 'pull'; moved.classList.remove('settle'); }
      else if (dy < -4 || Math.abs(dx) > 12) { pull = null; return; }
      else return;
    }
    if (event.cancelable) event.preventDefault();
    pull.distance = Math.max(0, (dy - 10) * 0.55);
    moved.style.transform = `translateY(${pull.distance}px)`;
    const armed = pull.distance >= PULL_AT, deep = !!far && far.allowed() && pull.distance >= PULL_FAR;
    hint.style.opacity = String(Math.min(1, pull.distance / PULL_AT));
    if (armed !== hint.classList.contains('armed') || deep !== hint.classList.contains('deep')) {
      hint.classList.toggle('armed', armed);
      hint.classList.toggle('deep', deep);
      label.textContent = deep ? far.ready : armed ? ready : idle;
      hint.querySelector('use')?.setAttribute('href', deep ? '#' + far.icon : '#i-plus');
      if (armed || deep) { buzz(deep ? 12 : 6); sound.play(deep ? 'lift' : 'tick'); }
      if (deep) announce(far.ready + '.');
    }
  }, { passive: false });
  const end = event => {
    if (!pull?.active) { pull = null; return; }
    const armed = event.type === 'touchend' && pull.distance >= PULL_AT;
    const deep = armed && !!far && far.allowed() && pull.distance >= PULL_FAR;
    pull = null; gesture = null;
    moved.classList.add('settle');
    moved.style.transform = '';
    hint.style.opacity = '0';
    hint.classList.remove('armed', 'deep');
    label.textContent = idle;
    hint.querySelector('use')?.setAttribute('href', '#i-plus');
    if (deep) { suppressClick(box); far.onRelease(); }
    else if (armed) { sound.play('pop'); onRelease(); }
  };
  box.addEventListener('touchend', end);
  box.addEventListener('touchcancel', end);
}
watchPull({ box: scroller, moved: content, hint: $('pull'), label: $('pull-text'), idle: 'Pull to add', ready: 'Release to add', allowed: () => true, onRelease: focusCapture,
  far: { ready: 'Release for all lists', icon: 'i-lists', allowed: () => !wide.matches, onRelease: () => { sound.play('back'); showHome({ fold: true }); } } });
watchPull({ box: $('home-scroll'), moved: $('home-content'), hint: $('home-pull'), label: $('home-pull-text'), idle: 'Pull for a new list', ready: 'Release for a new list',
  allowed: () => !searching(), onRelease: () => openListDialog('new', { at: 'top' }) });

/* ---------- touch: spread two fingers apart between two rows to insert there ----------
   Two fingers, moving apart vertically, with the gap between two rows under them. Everything else
   uses one finger, and the moment a second finger lands no one-finger gesture can start.
   Over the rows the browser's own two-finger zoom is switched off in CSS (touch-action: pan-y);
   on iPhone, Safari's gesturestart is declined there as well. */
function watchSpread({ box, container, itemSelector, label, allowed, onInsert }) {
  let spread = null;
  const stop = commit => {
    if (!spread) return;
    const { items, slot, index, active } = spread;
    spread = null;
    for (const li of items) li.style.transform = '';
    slot?.remove();
    setTimeout(() => { container.classList.remove('spreading'); if (gesture === 'spread') gesture = null; }, 140);
    if (active) suppressClick(box);
    if (commit) { buzz(10); onInsert(items[index]?.dataset.id ?? null); }
  };
  box.addEventListener('touchstart', event => {
    if (event.touches.length !== 2) { if (spread) stop(false); return; }
    if (gesture || editingId || draft || navBusy || wide.matches || !allowed() || document.querySelector('dialog[open]')) return;
    const items = [...container.querySelectorAll(`:scope > ${itemSelector}`)];
    if (!items.length) return;
    const [upper, lower] = [...event.touches].sort((a, b) => a.clientY - b.clientY);
    const frame = container.getBoundingClientRect();
    if (upper.clientY < frame.top - 36 || lower.clientY > frame.bottom + 36) return;       // not over the rows
    const rects = items.map(li => li.getBoundingClientRect());
    const middle = (upper.clientY + lower.clientY) / 2;
    const index = rects.filter(r => r.top + r.height / 2 < middle).length;                  // insert before this row
    const edge = index === 0 ? rects[0].top - 5 : index === items.length ? rects.at(-1).bottom + 5 : (rects[index - 1].bottom + rects[index].top) / 2;
    spread = { items, index, edge: edge - frame.top, apart: lower.clientY - upper.clientY, across: Math.abs(lower.clientX - upper.clientX), active: false, armed: false, slot: null };
    gesture = 'spread';
  }, { passive: true });
  box.addEventListener('touchmove', event => {
    if (!spread) return;
    if (event.touches.length !== 2) { stop(false); return; }
    if (event.cancelable) event.preventDefault();
    const [upper, lower] = [...event.touches].sort((a, b) => a.clientY - b.clientY);
    const grown = (lower.clientY - upper.clientY) - spread.apart;
    const sideways = Math.abs(Math.abs(lower.clientX - upper.clientX) - spread.across);
    if (!spread.active) {
      if (grown < -24 || sideways > 44) { stop(false); return; }                           // a pinch-in or a sideways stretch: not ours
      if (grown < 14 || grown < sideways * 1.2) return;
      spread.active = true;
      container.classList.add('spreading');
      spread.slot = el('li', 'spread-slot'); spread.slot.setAttribute('aria-hidden', 'true');
      spread.slot.append(icon('i-plus'), el('span', '', label));
      container.append(spread.slot);
      sound.play('spread');
    }
    const open = Math.max(0, Math.min(104, grown * 0.75));
    spread.items.forEach((li, i) => { li.style.transform = `translateY(${i < spread.index ? -open / 2 : open / 2}px)`; });
    Object.assign(spread.slot.style, { top: `${spread.edge - open / 2 + 4}px`, height: `${Math.max(0, open - 8)}px`, opacity: String(Math.min(1, open / 40)) });
    const armed = open >= 54;
    if (armed !== spread.armed) { spread.armed = armed; spread.slot.classList.toggle('armed', armed); if (armed) { buzz(6); sound.play('tick'); } }
  }, { passive: false });
  box.addEventListener('touchend', () => stop(!!spread?.active && spread.armed));
  box.addEventListener('touchcancel', () => stop(false));
}
watchSpread({ box: scroller, container: openEl, itemSelector: '.row:not(.draft)', label: 'New task here', allowed: () => view === 'list', onInsert: beforeId => startDraft(beforeId) });
watchSpread({ box: $('home-scroll'), container: listsEl, itemSelector: '.tile-row', label: 'New list here', allowed: () => view === 'home' && !searching(),
  onInsert: beforeId => openListDialog('new', { beforeId }) });
// iPhone Safari announces a two-finger zoom with its own event; decline it over the rows only.
document.addEventListener('gesturestart', event => { if (event.target.closest?.('#open, #done, #lists')) event.preventDefault(); });

/* ---------- touch: swipe sideways between lists ----------
   How this stays out of the way of the other gestures:
   - a touch that starts on a task belongs to that task (done / delete / hold-to-drag), never to this;
   - each touch commits to one axis in its first 10px, so a vertical drag can only scroll or pull-to-add;
   - touches that start within 24px of the screen edge are left to the phone's own back gesture. */
let navBusy = false;
const DEPTH = 0.08;
// How far a pane is from the front (0 to 1) drives its dimming and the lag of its title, in CSS.
const setDepth = (pane, far, side) => { pane.style.setProperty('--far', String(far)); pane.style.setProperty('--side', String(side)); };

// A stand-in for the neighbouring list, in its own colour, that travels in beside the open one.
function ghostPane(list) {
  const pane = el('section', 'pane ghost hue nav-drag');
  tint(pane, list?.color);
  pane.setAttribute('aria-hidden', 'true');
  pane.inert = true;
  const open = list.tasks.filter(t => !t.done), doneCount = list.tasks.length - open.length;
  const bar = el('header', 'bar');
  const count = el('p', 'count'); fillMeta(count, list, countText(list));
  const row = el('div', 'bar-row'); const back = el('span', 'dock-btn back-btn'); back.append(icon('i-back'));
  const dock = el('nav', 'dock');
  for (const name of ['i-dice', 'i-focus', 'i-more', 'i-plus']) { const b = el('span', 'dock-btn' + (name === 'i-plus' ? ' primary' : '')); b.append(icon(name)); dock.append(b); }
  row.append(back, dock);
  const name = el('div', 'title' + (list.icon ? ' has-icon' : ''), list.name); name.dataset.icon = list.icon ?? '';
  const progress = el('div', 'progress'); progress.append(el('i'));
  bar.style.setProperty('--p', String(list.tasks.length ? Math.round(100 * doneCount / list.tasks.length) : 0));
  const titles = el('div', 'bar-title'); titles.append(name, count, progress);
  bar.append(row, titles);
  const dots = el('nav', 'pager');
  if (state.lists.length > 1 && state.lists.length <= 8) {
    for (const other of state.lists) { const dot = el('span'); if (other.id === list.id) dot.setAttribute('aria-current', 'true'); dots.append(dot); }
  }
  const scroll = el('div', 'scroll');
  const capture = el('div', 'capture'); const plus = icon('i-plus'); plus.classList.add('capture-plus');
  capture.append(plus, el('span', 'mock', 'Add a thought'));
  const rows = el('ol', 'rows'); rows.append(...open.slice(0, 14).map((task, i) => rowEl(task, i, open)));
  scroll.append(capture, rows);
  if (!open.length) {
    const [title, text] = emptyWords(list);
    const empty = el('div', 'empty'); const art = el('div', 'empty-art'); art.append(icon('i-mark'));
    empty.append(art, el('h2', '', title), el('p', '', text));
    scroll.append(empty);
  }
  if (doneCount) { const head = el('div', 'done-head'); head.append(el('span', 'done-mock', `${doneCount} done`)); scroll.append(head); }
  pane.append(bar, dots, scroll);
  return pane;
}
function landOnList(target, direction, ghost) {
  openList(target.id, { replace: true });
  listPane.classList.remove('nav-settle');
  listPane.classList.add('nav-drag');
  listPane.style.transform = '';
  setDepth(listPane, 0, 1);
  void listPane.offsetWidth;
  requestAnimationFrame(() => { listPane.classList.remove('nav-drag'); ghost?.remove(); navBusy = false; if (gesture === 'nav') gesture = null; });
  stagger();
  announce(target.name);
}
// Finishes a switch: both panes glide the rest of the way, then the real list takes over.
function settleNav(target, direction, ghost) {
  navBusy = true;
  gesture = 'nav';
  sound.play('nav', { index: state.lists.indexOf(target), direction });
  buzz(6);
  if (calm.matches || !ghost) { landOnList(target, direction, ghost); return; }
  const width = listPane.offsetWidth;
  for (const pane of [listPane, ghost]) { pane.classList.remove('nav-drag'); pane.classList.add('nav-settle'); }
  void listPane.offsetWidth;
  listPane.style.transform = `translateX(${-direction * width}px) scale(${1 - DEPTH})`;
  ghost.style.transform = 'translateX(0px) scale(1)';
  setDepth(listPane, 1, direction); setDepth(ghost, 0, direction);
  setTimeout(() => landOnList(target, direction, ghost), 330);
}
function cancelNav(direction, ghost) {
  const width = listPane.offsetWidth;
  for (const pane of [listPane, ghost]) { pane?.classList.remove('nav-drag'); pane?.classList.add('nav-settle'); }
  void listPane.offsetWidth;
  listPane.style.transform = '';
  setDepth(listPane, 0, direction);
  if (ghost) { ghost.style.transform = `translateX(${direction * width}px) scale(${1 - DEPTH})`; setDepth(ghost, 1, direction); }
  setTimeout(() => { ghost?.remove(); listPane.classList.remove('nav-settle'); if (gesture === 'nav') gesture = null; }, calm.matches ? 0 : 350);
}
// Used by the dots, the [ and ] keys, and anything else that is not a drag.
function slideToList(target, direction) {
  if (navBusy || target.id === activeId) return;
  if (wide.matches || calm.matches || view !== 'list') {
    sound.play('nav', { index: state.lists.indexOf(target), direction });
    openList(target.id, { replace: true });
    announce(target.name);
    return;
  }
  const ghost = ghostPane(target);
  ghost.style.transform = `translateX(${direction * listPane.offsetWidth}px) scale(${1 - DEPTH})`;
  setDepth(ghost, 1, direction);
  app.append(ghost);
  listPane.classList.add('nav-drag');
  void ghost.offsetWidth;
  settleNav(target, direction, ghost);
}

listPane.addEventListener('pointerdown', event => {
  if (event.button || event.pointerType === 'mouse' || wide.matches || view !== 'list' || gesture || navBusy) return;
  const x0 = event.clientX, y0 = event.clientY, width = listPane.offsetWidth;
  if (x0 < 24 || x0 > width - 24) return;                                     // the phone's own edge gestures
  const fromEdge = event.pointerType === 'touch' && inEdgeStrip(x0, width);
  if (event.target.closest('.row') && (!fromEdge || event.target.closest('.editing, .steps, .draft'))) return;   // tasks keep their own swipes
  if (event.target === document.activeElement && event.target.matches('input, textarea')) return;   // moving the text cursor
  let mode = null, dx = 0, ghost = null, ghostDirection = 0, lastX = x0, lastTime = event.timeStamp, speed = 0;
  const neighbour = direction => state.lists[state.lists.findIndex(l => l.id === activeId) + direction];
  const detach = () => { removeEventListener('pointermove', move); removeEventListener('pointerup', up); removeEventListener('pointercancel', up); };
  const move = ev => {
    if (ev.pointerId !== event.pointerId) return;
    dx = ev.clientX - x0;
    const dy = ev.clientY - y0;
    if (!mode) {
      if (Math.hypot(dx, dy) < 10) return;
      if (gesture || Math.abs(dx) < Math.abs(dy) * 1.4) { detach(); return; }   // vertical: scrolling or pull-to-add owns it
      mode = 'nav'; gesture = 'nav';
      listPane.classList.add('nav-drag');
    }
    ev.preventDefault();
    if (ev.timeStamp > lastTime) { speed = (ev.clientX - lastX) / (ev.timeStamp - lastTime); lastX = ev.clientX; lastTime = ev.timeStamp; }
    const direction = dx < 0 ? 1 : -1;
    const target = neighbour(direction);
    if (direction !== ghostDirection) {
      ghost?.remove();
      ghost = target ? ghostPane(target) : null;
      if (ghost) app.append(ghost);
      ghostDirection = direction;
    }
    const shown = target ? dx : dx * 0.2;                                     // nothing that way: resist
    const far = Math.min(1, Math.abs(shown) / width);                          // the leaving list sinks back, the arriving one rises
    listPane.style.transform = `translateX(${shown}px) scale(${1 - far * DEPTH})`;
    setDepth(listPane, target ? far : 0, direction);
    if (ghost) { ghost.style.transform = `translateX(${shown + direction * width}px) scale(${1 - DEPTH + far * DEPTH})`; setDepth(ghost, 1 - far, direction); }
  };
  const up = ev => {
    if (ev.pointerId !== event.pointerId) return;
    detach();
    if (mode !== 'nav') return;
    suppressClick(listPane);
    const direction = dx < 0 ? 1 : -1;
    const target = neighbour(direction);
    const flicked = Math.abs(speed) > 0.45 && Math.sign(speed) === Math.sign(dx);
    if (ev.type === 'pointerup' && target && (Math.abs(dx) > width * 0.3 || flicked)) settleNav(target, direction, ghost);
    else cancelNav(direction, ghost);
  };
  addEventListener('pointermove', move, { passive: false });
  addEventListener('pointerup', up);
  addEventListener('pointercancel', up);
});

/* ---------- dates typed into a new task ---------- */
// While typing, a chip under the field shows the date it has read ("Fri 3:00 PM"). Tapping the chip keeps the
// words as typed instead. On add, the date words leave the task and become its due date.
function smartDates(input, chip) {
  let off = false, found = null;
  const paint = () => {
    if (!input.value.trim()) off = false;
    found = off ? null : parseWhen(input.value);
    chip.hidden = !found;
    if (!found) return;
    const label = dueLabel(found);
    chip.querySelector('.when-text').textContent = label;
    chip.setAttribute('aria-label', `Due ${label}, read from “${found.found.join(' ')}”. Tap to keep those words instead.`);
  };
  input.addEventListener('input', paint);
  chip.addEventListener('pointerdown', event => event.preventDefault());       // keep the keyboard up
  chip.addEventListener('click', () => { off = true; paint(); sound.play('tick'); input.focus({ preventScroll: true }); announce('Date ignored. The words stay in the task.'); });
  return {
    take() { const got = found; off = false; found = null; chip.hidden = true; return got; },
    reset() { off = false; found = null; chip.hidden = true; },
  };
}
function dueFromWords(found) {
  const [y, m, d] = found.date.split('-').map(Number);
  const remind = !!found.time && !!prefs.pushOn;
  if (!found.time) return { date: found.date };
  const [hh, mm] = found.time.split(':').map(Number);
  return { date: found.date, time: found.time, at: new Date(y, m - 1, d, hh, mm).getTime(), ...(remind ? { remind: true } : {}) };
}
// Adds one task, with the date read from its words if there was one. Returns the new task's id, or null.
function addTyped(listId, text, when, extra = {}) {
  const id = crypto.randomUUID();
  const { throws = false, ...fields } = extra;
  const ops = [{ type: 'add_item', listId, id, text: when ? when.text : text, ...fields }];
  if (when) ops.push({ type: 'set_due', listId, itemId: id, due: dueFromWords(when) });
  if (!act(ops, { throws })) return null;
  if (when) announce(`Due ${dueLabel(dueFromWords(when))}`);
  return id;
}

/* ---------- capture ---------- */
function focusCapture() {
  scroller.scrollTo({ top: 0, behavior: calm.matches ? 'auto' : 'smooth' });
  thought.focus({ preventScroll: true });
}
function syncCapture() { $('capture').classList.toggle('has-text', !!thought.value.trim()); }
thought.addEventListener('input', syncCapture);
const thoughtWhen = smartDates(thought, $('thought-when'));
$('capture').addEventListener('submit', event => {
  event.preventDefault();
  if (!thought.value.trim()) return;
  const list = current();
  const when = thoughtWhen.take();
  const id = addTyped(list.id, thought.value, when, { top: true });
  if (!id) return;
  const task = list.tasks.find(t => t.id === id);
  enteringId = id;
  thought.value = '';
  syncCapture();
  render();
  scroller.scrollTop = 0;
  thought.focus({ preventScroll: true });
  buzz(8); sound.play('add');
  const field = $('capture'); field.classList.remove('pulse'); void field.offsetWidth; field.classList.add('pulse');
  announce('Added: ' + task.text);
});
// Pasting a note of several lines opens Smart paste: the split is shown, and can be edited, before anything is added.
thought.addEventListener('paste', event => {
  const text = event.clipboardData?.getData('text') ?? '';
  if (splitNote(text, 'lines').length < 2) return;
  event.preventDefault();
  openPaste(text);
});
thought.addEventListener('keydown', event => { if (event.key === 'Escape') thought.blur(); });
$('fab').addEventListener('click', () => { sound.play('pop'); focusCapture(); });

/* ---------- list pane events ---------- */
content.addEventListener('change', event => {
  const box = event.target.closest('.check input');
  if (!box) return;
  if (box.closest('.step')) { tickStep(box); return; }
  const li = box.closest('.row');
  if (editingId === li.dataset.id) editingId = null;
  setDone(li.dataset.id, box.checked, li);
});
content.addEventListener('click', event => {
  const li = event.target.closest('.row');
  if (!li) return;
  const taskId = li.dataset.id;
  if (event.target.closest('button.steps-chip')) toggleSteps(taskId);
  else if (event.target.closest('.step-x')) removeStep(event.target.closest('.step'));
  else if (event.target.closest('.tool-star')) { if (commitEditText()) toggleStar(taskId); }
  else if (event.target.closest('.tool-due')) { if (commitEditText()) { editingId = null; render({ flip: false }); openDue(taskId); } }
  else if (event.target.closest('.due-chip')) openDue(taskId);
  else if (event.target.closest('.tool-steps')) { if (commitEditText()) { editingId = null; toggleSteps(taskId, { open: true, focusNew: true }); } }
  else if (event.target.closest('.draft-add')) commitDraft();
  else if (event.target.closest('.draft-cancel')) cancelDraft();
  else if (event.target.closest('button.text')) startEdit(taskId);
  else if (event.target.closest('.row-x')) removeTask(taskId, li);
  else if (event.target.closest('.tool-save')) finishEdit();
  else if (event.target.closest('.tool-delete')) removeTask(taskId, li);
  else if (event.target.closest('.tool-up')) { if (commitEditText()) shiftTask(taskId, -1, 'u:' + taskId); }
  else if (event.target.closest('.tool-down')) { if (commitEditText()) shiftTask(taskId, 1, 'd:' + taskId); }
  else if (event.target.closest('.tool-insert')) { if (commitEditText()) insertBelow(taskId); }
  else if (event.target.closest('.tool-move')) { if (commitEditText()) openMove(taskId); }
});
content.addEventListener('input', event => { if (event.target.matches('.edit-text')) autosize(event.target); });
content.addEventListener('keydown', event => {
  const li = event.target.closest('.row');
  if (!li) return;
  const taskId = li.dataset.id;
  const arrow = event.key === 'ArrowUp' ? -1 : event.key === 'ArrowDown' ? 1 : 0;
  if (event.target.matches('.step-text')) { stepKey(event, taskId); return; }
  if (event.target.matches('.edit-text:not(.draft-text)')) {
    if (event.key === 'Enter' && !event.shiftKey) { event.preventDefault(); finishEdit(); }
    else if (event.key === 'Escape') { event.preventDefault(); finishEdit({ save: false }); }
    else if (arrow && event.altKey) { event.preventDefault(); if (commitEditText()) shiftTask(taskId, arrow, 'e:' + taskId); }
    return;
  }
  if (event.target.matches('.draft-text')) {
    if (event.key === 'Enter' && !event.shiftKey) { event.preventDefault(); commitDraft(); }
    else if (event.key === 'Escape') { event.preventDefault(); cancelDraft(); }
    return;
  }
  // + on a focused task opens a new one directly below it (keyboard twin of spread-to-insert).
  if ((event.key === '+' || event.key === '=') && event.target.closest('button.text') && !('done' in li.dataset)) { event.preventDefault(); insertBelow(taskId); return; }
  // S on a focused task opens or closes its steps (keyboard twin of the short swipe left).
  if (event.key.toLowerCase() === 's' && !event.altKey && event.target.closest('button.text') && !('done' in li.dataset)) { event.preventDefault(); toggleSteps(taskId, { focusNew: true }); return; }
  if (!arrow || 'done' in li.dataset) return;
  if (event.target.closest('.handle')) { event.preventDefault(); shiftTask(taskId, arrow, 'h:' + taskId); }
  else if (event.altKey && event.target.closest('button.text')) { event.preventDefault(); shiftTask(taskId, arrow, 't:' + taskId); }
});
// Leaving the row saves the edit. A press inside the row (e.g. on a tool button, which
// some browsers do not focus) must not count as leaving.
let pressedInsideEdit = false;
content.addEventListener('pointerdown', event => {
  pressedInsideEdit = !!event.target.closest('.card.editing');
  if (pressedInsideEdit) setTimeout(() => { pressedInsideEdit = false; }, 500);
}, true);
// The typed text is stored at once; the row itself is only swapped after the finger or mouse
// lifts, so the layout does not shift under a tap that is still in progress.
let pointerIsDown = false;
addEventListener('pointerdown', () => { pointerIsDown = true; }, true);
for (const type of ['pointerup', 'pointercancel']) addEventListener(type, () => { pointerIsDown = false; }, true);
// Runs once the finger or mouse has lifted, so a redraw never moves a control out from under a tap in progress.
function afterPointer(run) {
  if (!pointerIsDown) { run(); return; }
  const lifted = () => { removeEventListener('pointerup', lifted); removeEventListener('pointercancel', lifted); setTimeout(run, 60); };
  addEventListener('pointerup', lifted);
  addEventListener('pointercancel', lifted);
}
content.addEventListener('focusout', event => {
  const card = event.target.closest('.card.editing');
  if (card?.closest('.draft')) {
    if (pressedInsideEdit || card.contains(event.relatedTarget) || !document.hasFocus()) return;
    setTimeout(() => { if (draft && !content.querySelector('.draft')?.contains(document.activeElement)) commitDraft({ keepFocus: false }); }, 120);
    return;
  }
  if (!card || !editingId || pressedInsideEdit || card.contains(event.relatedTarget)) return;
  if (!document.hasFocus()) return;           // switching apps or tabs keeps the edit open
  const taskId = editingId;
  const kept = commitEditText();
  const close = () => { if (editingId === taskId) finishEdit({ save: !kept, refocus: false }); };
  if (!pointerIsDown) { close(); return; }
  const lifted = () => {
    removeEventListener('pointerup', lifted); removeEventListener('pointercancel', lifted);
    setTimeout(close, 60);
  };
  addEventListener('pointerup', lifted);
  addEventListener('pointercancel', lifted);
});

$('done-toggle').addEventListener('click', () => { doneOpen = !doneOpen; sound.play('tick'); savePrefs(); render({ flip: false }); });
$('clear-done').addEventListener('click', () => { if (sweepDone(current().id)) thought.focus({ preventScroll: true }); });

// Clearing a list's done tasks away. On your own lists each sweep that removes something counts
// toward Trophies, the same tally as finishing a whole list (a list already counted is not counted twice).
function sweepDone(listId, { tile = null } = {}) {
  const list = state.lists.find(l => l.id === listId);
  const count = list?.tasks.filter(t => t.done).length ?? 0;
  if (!count) return false;
  const before = clearedOf(state);
  const ops = [{ type: 'clear_done', listId }];
  if (!isGuest(list)) ops.unshift({ type: 'award_sweep', listId });
  if (!act(ops, { toast: `Cleared ${plural(count, 'done task')}`, undo: true })) return false;
  const total = clearedOf(state);
  sound.play('sweep'); buzz([8, 50, 12]);
  render({ flip: true });
  if (tile) {
    const fresh = listsEl.querySelector(`.tile-row[data-id="${CSS.escape(listId)}"] .tile`);
    fresh?.classList.add('swept'); setTimeout(() => fresh?.classList.remove('swept'), 1000);
  }
  runFinale('sweep', hueOf(list));
  document.dispatchEvent(new CustomEvent('quiet:sweep', { detail: { listId, count, counted: total > before, total } }));
  if (total > before) announceReward(total, `Swept ${plural(count, 'done task')}`);
  return true;
}

/* ---------- touch: at the bottom of a list, pull up to clear its done tasks ---------- */
const PUSH_AT = 64;
function watchPush() {
  let push = null;
  const hint = $('push'), label = $('push-text');
  const atBottom = () => scroller.scrollTop + scroller.clientHeight >= scroller.scrollHeight - 2;
  const words = armed => { const n = current().tasks.filter(t => t.done).length; return `${armed ? 'Release' : 'Pull up'} to clear ${n} done`; };
  scroller.addEventListener('touchstart', event => {
    push = event.touches.length === 1 && atBottom() && !editingId && !draft && !renaming && !gesture && current().tasks.some(t => t.done)
      ? { x: event.touches[0].clientX, y: event.touches[0].clientY, active: false, distance: 0, armed: false } : null;
  }, { passive: true });
  scroller.addEventListener('touchmove', event => {
    if (!push || (gesture && gesture !== 'push')) return;
    if (event.touches.length !== 1) { if (push.active) end({ type: 'touchcancel' }); else push = null; return; }
    const dx = event.touches[0].clientX - push.x, dy = push.y - event.touches[0].clientY;
    if (!push.active) {
      if (dy > 10 && dy > Math.abs(dx) * 1.5 && atBottom()) { push.active = true; gesture = 'push'; content.classList.remove('settle'); label.textContent = words(false); }
      else if (dy < -4 || Math.abs(dx) > 12) { push = null; return; }
      else return;
    }
    if (event.cancelable) event.preventDefault();
    const raw = Math.max(0, (dy - 10) * 0.55);
    push.distance = raw <= PUSH_AT ? raw : PUSH_AT + (raw - PUSH_AT) * 0.25;      // firm past the stop
    content.style.transform = `translateY(${-push.distance}px)`;
    hint.style.opacity = String(Math.min(1, push.distance / PUSH_AT));
    const armed = push.distance >= PUSH_AT && releaseHint.hidden;               // carried on to the top edge: that is "all lists" instead
    if (armed !== push.armed) {
      push.armed = armed;
      hint.classList.toggle('armed', armed);
      label.textContent = words(armed);
      if (armed) { buzz(8); sound.play('tick'); announce(words(true) + '.'); }
    }
  }, { passive: false });
  const end = event => {
    if (!push?.active) { push = null; return; }
    const go = event.type === 'touchend' && push.armed;
    push = null; gesture = null;
    content.classList.add('settle');
    content.style.transform = '';
    hint.style.opacity = '0';
    hint.classList.remove('armed');
    if (go) { suppressClick(scroller); sweepDone(current().id); }
  };
  scroller.addEventListener('touchend', end);
  scroller.addEventListener('touchcancel', end);
}
watchPush();
$('back').addEventListener('click', () => { if (document.activeElement?.matches?.('input, textarea')) document.activeElement.blur(); sound.play('back'); showHome({ fold: true }); });
$('back').addEventListener('mousedown', event => event.preventDefault());   // keeps the keyboard from bouncing before the pane leaves
$('pager').addEventListener('click', event => {
  const dot = event.target.closest('button');
  if (!dot || dot.dataset.id === activeId) return;
  const from = state.lists.findIndex(l => l.id === activeId), to = state.lists.findIndex(l => l.id === dot.dataset.id);
  slideToList(state.lists[to], Math.sign(to - from));
});

/* ---------- home events ---------- */
listsEl.addEventListener('click', event => {
  const open = event.target.closest('.tile-open');
  if (open) {
    const from = open.closest('.tile-row').getBoundingClientRect(), frame = app.getBoundingClientRect();
    sound.play('open');
    clearSearch();
    openList(open.closest('.tile-row').dataset.id, { focus: !wide.matches });
    if (!wide.matches && !calm.matches) {
      const inset = `inset(${from.top - frame.top}px ${frame.right - from.right}px ${frame.bottom - from.bottom}px ${from.left - frame.left}px round 20px)`;
      listPane.animate([{ clipPath: inset, opacity: 1 }, { clipPath: 'inset(0px 0px 0px 0px round 0px)', opacity: 1 }], { duration: 400, easing: 'cubic-bezier(0.16, 1, 0.3, 1)' });
      listPane.animate([{ transform: 'scale(1)' }, { transform: 'scale(1)' }], { duration: 400 });
      const tint = el('div', 'reveal-tint');
      listPane.append(tint);
      const drop = () => tint.remove();
      tint.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 230, easing: 'cubic-bezier(0.4, 0, 0.6, 1)', fill: 'forwards' }).finished.then(drop, drop);     // hold full size while the reveal plays
    }
    stagger();
  }
});
listsEl.addEventListener('keydown', event => {
  const row = event.target.closest('.tile-row');
  if (!row) return;
  const arrow = event.key === 'ArrowUp' ? -1 : event.key === 'ArrowDown' ? 1 : 0;
  if (event.target.closest('.handle') && arrow) { event.preventDefault(); shiftList(row.dataset.id, arrow); }
  // Keyboard equivalents of the two swipes.
  else if (event.key === 'Delete' || event.key === 'Backspace') { event.preventDefault(); askDeleteList(row.dataset.id); }
  else if (event.key === '+' || event.key === '=') { event.preventDefault(); openQuickAdd(row.dataset.id); }
});

// Light blooms under the finger while a list tile is pressed.
listsEl.addEventListener('pointerdown', event => {
  const tile = event.target.closest('.tile');
  if (!tile || event.target.closest('.handle')) return;
  const box = tile.getBoundingClientRect();
  tile.style.setProperty('--lx', `${event.clientX - box.left}px`);
  tile.style.setProperty('--ly', `${event.clientY - box.top}px`);
  tile.classList.add('pressed');
  const lift = () => { tile.classList.remove('pressed'); removeEventListener('pointerup', lift); removeEventListener('pointercancel', lift); };
  addEventListener('pointerup', lift);
  addEventListener('pointercancel', lift);
});

/* ---------- sheets ---------- */
function openSheet(dialog) {
  if (dialog.open) return;
  syncViewport();
  dialog.classList.remove('dragging', 'settling');
  dialog.style.transform = '';
  dialog.showModal();
  dialog.dataset.openedAt = String(performance.now());
  sound.play('pop');
}
// Tapping the dimmed area outside a sheet closes it, like pressing Escape.
// A closing sheet leaves as a copy sliding off the bottom; the real one is already closed, so focus,
// keyboard and whatever happens next never wait for it.
function leaveSheet(dialog) {
  sound.play('close');
  if (calm.matches || !dialog.open) return;
  const copy = el('div', dialog.className + ' sheet-ghost');
  copy.style.cssText = dialog.style.cssText;
  copy.inert = true;
  copy.setAttribute('aria-hidden', 'true');
  for (const child of dialog.children) copy.append(child.cloneNode(true));
  // Unnamed, so copied radio buttons cannot join (and silently change) the real groups.
  for (const node of copy.querySelectorAll('[name]')) node.removeAttribute('name');
  const scrim = el('div', 'sheet-scrim');
  document.body.append(scrim, copy);
  const scrolled = dialog.querySelector('.sheet-body')?.scrollTop;
  if (scrolled) copy.querySelector('.sheet-body').scrollTop = scrolled;
  const from = dialog.style.transform || 'translateY(0px)';
  const exit = wide.matches
    ? [{ transform: 'none', opacity: 1 }, { transform: 'translateY(-10px) scale(0.97)', opacity: 0 }]
    : [{ transform: from }, { transform: 'translateY(104%)' }];
  const drop = node => () => node.remove();
  copy.animate(exit, { duration: 200, easing: 'cubic-bezier(0.3, 0, 0.8, 0.6)', fill: 'forwards' }).finished.then(drop(copy), drop(copy));
  scrim.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 210, fill: 'forwards' }).finished.then(drop(scrim), drop(scrim));
}
for (const dialog of document.querySelectorAll('dialog.sheet')) {
  const frame = dialog.querySelector('.sheet-frame');
  const grab = el('div', 'sheet-grab'); grab.setAttribute('aria-hidden', 'true');
  frame.prepend(grab);
  const nativeClose = dialog.close.bind(dialog);
  dialog.close = value => {
    if (!dialog.open) return;
    leaveSheet(dialog);
    nativeClose(value);
    dialog.classList.remove('dragging', 'settling');
    dialog.style.transform = '';
  };
  dialog.addEventListener('cancel', event => {                          // Escape and the phone's back gesture
    if (dialog.hasAttribute('data-stay')) event.preventDefault();       // this sheet has one way out: its own button
    else leaveSheet(dialog);
  });
  // Drag the handle or the title bar down to dismiss (phones). Buttons in the bar still work as buttons.
  for (const zone of [grab, dialog.querySelector('.sheet-head')].filter(Boolean)) {
    zone.addEventListener('pointerdown', event => {
      if (event.button || wide.matches || dialog.hasAttribute('data-stay') || event.target.closest('button, input, a')) return;
      const y0 = event.clientY;
      let dy = 0, lastY = y0, lastTime = event.timeStamp, speed = 0;
      const move = ev => {
        if (ev.pointerId !== event.pointerId) return;
        dy = Math.max(0, ev.clientY - y0);
        if (ev.timeStamp > lastTime) { speed = (ev.clientY - lastY) / (ev.timeStamp - lastTime); lastY = ev.clientY; lastTime = ev.timeStamp; }
        if (dy > 4) { dialog.classList.remove('settling'); dialog.classList.add('dragging'); dialog.style.transform = `translateY(${dy}px)`; ev.preventDefault(); }
      };
      const up = ev => {
        if (ev.pointerId !== event.pointerId) return;
        removeEventListener('pointermove', move); removeEventListener('pointerup', up); removeEventListener('pointercancel', up);
        if (!dialog.classList.contains('dragging')) return;
        if (ev.type === 'pointerup' && (dy > 110 || (speed > 0.55 && dy > 24))) { dialog.close(); return; }
        dialog.classList.remove('dragging');
        dialog.classList.add('settling');
        dialog.style.transform = '';
        setTimeout(() => dialog.classList.remove('settling'), 320);
      };
      addEventListener('pointermove', move, { passive: false });
      addEventListener('pointerup', up);
      addEventListener('pointercancel', up);
    });
  }
}
for (const dialog of document.querySelectorAll('dialog.sheet')) {
  dialog.addEventListener('click', event => {
    // A sheet opened by a gesture can receive that same gesture's trailing tap; ignore it.
    const fresh = performance.now() - Number(dialog.dataset.openedAt || 0) < 250;
    if ((event.target === dialog && !fresh && !dialog.hasAttribute('data-stay')) || event.target.closest('[data-close]')) dialog.close();
  });
}

/* ---------- deleting a whole list (swipe left on the Lists screen, or Delete on the keyboard) ---------- */
const confirmDialog = $('confirm-dialog');
let pendingDeleteId = null;
function askDeleteList(listId) {
  const list = state.lists.find(l => l.id === listId);
  if (!list) return;
  if (isGuest(list)) { sound.play('nope'); showToast(`“${list.name}” is shared with you. Open it and use List options to leave it.`); return; }
  if (state.lists.length === 1) {
    sound.play('nope');
    showToast('This is your only list, so it stays. Make another one first.');
    return;
  }
  const open = list.tasks.filter(t => !t.done).length, done = list.tasks.length - open;
  pendingDeleteId = listId;
  $('confirm-title').textContent = `Delete “${list.name}”?`;
  $('confirm-text').textContent = list.tasks.length
    ? `This deletes the list and the ${plural(list.tasks.length, 'task')} in it (${open} open, ${done} done). Your other lists are not affected. You can undo for a few seconds afterwards.`
    : 'This list is empty. Your other lists are not affected.';
  openSheet(confirmDialog);
  $('confirm-no').focus();
}
function deleteListNow(listId) {
  const list = state.lists.find(l => l.id === listId);
  if (!list) return false;
  const index = state.lists.indexOf(list);
  if (!act({ type: 'delete_list', listId }, { toast: `Deleted “${list.name}”`, undo: true })) return false;
  sound.play('delete');
  if (activeId === listId) {
    activeId = state.lists[Math.min(index, state.lists.length - 1)].id;
    savePrefs();
    if (view === 'list') { if (wide.matches) openList(activeId, { replace: true }); else showHome(); }
  }
  render();
  return true;
}
$('confirm-no').addEventListener('click', () => confirmDialog.close());
$('confirm-yes').addEventListener('click', () => { confirmDialog.close(); if (pendingDeleteId) deleteListNow(pendingDeleteId); });
confirmDialog.addEventListener('close', () => { pendingDeleteId = null; });

/* ---------- quick add (swipe right on the Lists screen, or + on the keyboard) ---------- */
const quickDialog = $('quick-dialog');
let quickListId = null, quickCount = 0;
function openQuickAdd(listId) {
  const list = state.lists.find(l => l.id === listId);
  if (!list) return;
  quickListId = listId; quickCount = 0;
  tint(quickDialog, list?.color);
  $('quick-title').textContent = `Add to ${list.name}`;
  $('quick-text').value = '';
  quickWhen.reset();
  $('quick-status').textContent = 'Press Enter to add, and keep going.';
  openSheet(quickDialog);
  $('quick-text').focus();
}
const quickWhen = smartDates($('quick-text'), $('quick-when'));
$('quick-form').addEventListener('submit', event => {
  event.preventDefault();
  const input = $('quick-text');
  if (!input.value.trim() || !state.lists.some(l => l.id === quickListId)) { input.focus(); return; }
  try {
    addTyped(quickListId, input.value, quickWhen.take(), { top: true, throws: true });
    quickCount += 1;
    input.value = '';
    $('quick-status').textContent = `Added ${plural(quickCount, 'thought')}. Keep going, or tap Done.`;
    sound.play('add'); buzz(8);
    render({ flip: false, focus: 'none' });
  } catch (error) { $('quick-status').textContent = error.message; sound.play('nope'); }
  input.focus();
});
$('quick-done').addEventListener('click', () => quickDialog.close());
$('quick-close-x').addEventListener('click', () => quickDialog.close());

/* ---------- list dialog (new, rename, recolour, delete) ---------- */
const listDialog = $('list-dialog');
let listDialogMode = 'new';
$('swatches').replaceChildren(...WHEEL.map(color => {
  const label = el('label', 'swatch hue');
  tint(label, color);
  const radio = el('input'); radio.type = 'radio'; radio.name = 'color'; radio.value = color; radio.id = 'color-' + color;
  radio.setAttribute('aria-label', GEMS[color]);
  label.append(radio);
  return label;
}));
$('icons').replaceChildren(...['', ...ICONS].map((glyph, i) => {
  const label = el('label', 'icon-pick');
  const radio = el('input'); radio.type = 'radio'; radio.name = 'icon'; radio.value = glyph; radio.id = 'icon-' + i;
  radio.setAttribute('aria-label', glyph || 'No icon');
  label.append(radio, el('span', '', glyph));
  return label;
}));
const pickedIcon = () => listDialog.querySelector('input[name="icon"]:checked')?.value ?? '';
let newListBefore = null;        // where a new list goes: before this list's id, or null for the end
// The card at the top of the sheet is the real card component, repainted as you type and pick.
function paintListPreview({ fade = false } = {}) {
  const color = listDialog.querySelector('input[name="color"]:checked')?.value ?? COLORS[0];
  const preview = $('list-preview'), tile = preview.querySelector('.tile');
  if (fade && !calm.matches) {                      // the old colour dissolves into the new one
    const old = tile.cloneNode(true);
    old.classList.add('fade');
    for (const name of ['--h', '--h2', '--cl', '--cc']) old.style.setProperty(name, getComputedStyle(preview).getPropertyValue(name));
    old.classList.add('hue');
    preview.append(old);
    const drop = () => old.remove();
    old.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 260, easing: 'ease-out', fill: 'forwards' }).finished.then(drop, drop);
  }
  tint(preview, color);
  tint(listDialog, color);            // the sheet's own buttons and focus rings follow
  const typed = $('list-name').value.trim();
  $('preview-name').textContent = typed || 'New list';
  $('preview-name').classList.toggle('is-empty', !typed);
  $('preview-count').textContent = listDialogMode === 'new' ? 'Empty' : summary(current());
  $('colour-name').textContent = GEMS[color];
  paintMark($('preview-mark'), null, pickedIcon());
}
$('swatches').addEventListener('change', () => { sound.play('tick'); paintListPreview({ fade: true }); });
$('icons').addEventListener('change', () => { sound.play('tick'); paintListPreview(); const mark = $('preview-mark'); if (!calm.matches) mark.animate([{ transform: 'scale(0.4) rotate(-20deg)' }, { transform: 'scale(1.15)' }, { transform: 'none' }], { duration: 380, easing: 'ease-out' }); });
$('list-name').addEventListener('input', () => paintListPreview());
function openListDialog(mode, { at = 'end', beforeId = null } = {}) {
  listDialogMode = mode;
  newListBefore = mode === 'new' ? (at === 'top' ? state.lists[0]?.id ?? null : beforeId) : null;
  const list = current();
  $('list-dialog-title').textContent = mode === 'new' ? 'New list' : 'List options';
  $('list-name').value = mode === 'new' ? '' : list.name;
  const color = mode === 'new' ? COLORS.find(c => !state.lists.some(l => l.color === c)) ?? COLORS[state.lists.length % COLORS.length] : list.color;
  $('color-' + color).checked = true;
  const glyph = mode === 'new' ? '' : list.icon ?? '';
  for (const radio of $('icons').querySelectorAll('input')) { radio.checked = radio.value === glyph; radio.disabled = mode !== 'new' && isGuest(list); }
  $('list-error').textContent = '';
  $('list-confirm').hidden = true;
  const guest = mode !== 'new' && isGuest(list);
  $('list-delete').hidden = mode === 'new' || guest;
  $('list-delete').disabled = state.lists.length === 1;
  $('list-save').textContent = mode === 'new' ? 'Create' : 'Save';
  $('list-save').hidden = guest;
  $('list-cancel').textContent = guest ? 'Close' : 'Cancel';
  $('list-name').disabled = guest;
  for (const radio of $('swatches').querySelectorAll('input')) radio.disabled = guest;
  $('list-extras').hidden = mode === 'new';
  if (mode !== 'new') {
    $('pin-toggle').setAttribute('aria-checked', String(prefs.pinnedId === list.id));
    if (shareLink?.listId !== list.id) shareLink = null;
    $('share-status').textContent = '';
    renderShare();
  }
  paintListPreview();
  openSheet(listDialog);
  if (guest) $('list-cancel-x').focus();
  else { $('list-name').focus(); if (mode !== 'new') $('list-name').select(); }
}
$('new-list').addEventListener('click', () => openListDialog('new'));
// Tapping the empty space under the lists offers a new list at the end.
$('home-scroll').addEventListener('click', event => {
  if (![$('home-scroll'), $('home-content'), listsEl].includes(event.target) || searching() || gesture) return;
  const last = listsEl.lastElementChild?.getBoundingClientRect();
  if (!last || event.clientY > last.bottom) openListDialog('new');
});
$('list-more').addEventListener('click', () => openListDialog('edit'));

/* ---------- rename a list in place: hold its title (or its name on the Lists screen) ---------- */
const canRename = list => !!list && !isGuest(list);
function startRename(listId, where) {
  const list = state.lists.find(l => l.id === listId);
  if (!canRename(list) || renaming) return;
  if (editingId) finishEdit({ refocus: false });
  if (draft) cancelDraft();
  const input = el('input', 'rename-field');
  input.type = 'text'; input.maxLength = 80; input.value = list.name; input.spellcheck = false;
  input.setAttribute('autocapitalize', 'sentences'); input.setAttribute('enterkeyhint', 'done'); input.setAttribute('autocomplete', 'off');
  input.setAttribute('aria-label', `Rename list: ${list.name}`);
  renaming = { listId, input, where };
  placeRename();
  buzz(12); sound.play('lift');
  input.focus({ preventScroll: true });
  input.select();
  announce('Renaming. Type a new name, then press Done.');
  input.addEventListener('keydown', event => {
    if (event.key === 'Enter') { event.preventDefault(); endRename(true); }
    else if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); endRename(false); }
  });
  input.addEventListener('blur', () => setTimeout(() => { if (renaming?.input === input) endRename(true); }, 0));
}
// Puts the field where the name was (again after any redraw, keeping the same field so the caret stays).
function placeRename() {
  if (!renaming) return;
  const { listId, input, where } = renaming;
  if (where === 'title') {
    if (current().id !== listId) { endRename(false); return; }
    const title = $('title');
    title.classList.add('renaming');
    if (input.parentNode !== title) title.replaceChildren(input);
    return;
  }
  const tile = listsEl.querySelector(`.tile-row[data-id="${CSS.escape(listId)}"] .tile`);
  if (!tile) { renaming = null; return; }
  const name = tile.querySelector('.tile-name');
  tile.classList.add('renaming');
  input.style.setProperty('--top', name.offsetTop + 'px');
  input.style.setProperty('--left', name.offsetLeft + 'px');
  if (input.parentNode !== tile) tile.append(input);
}
function endRename(save) {
  if (!renaming) return;
  const { listId, input, where } = renaming;
  renaming = null;
  const list = state.lists.find(l => l.id === listId);
  const name = input.value.trim();
  const node = where === 'title' ? $('title') : input.closest('.tile');
  node?.classList.remove('renaming');
  input.remove();
  let changed = false;
  if (save && list && name && name !== list.name) changed = !!act({ type: 'update_list', listId, name }, { toast: `Renamed to “${name}”`, undo: true });
  render({ flip: false });
  if (changed) {
    sound.play('add'); buzz(8);
    const landed = where === 'title' ? $('title') : listsEl.querySelector(`.tile-row[data-id="${CSS.escape(listId)}"] .tile-name`);
    landed?.classList.add('renamed');
    setTimeout(() => landed?.classList.remove('renamed'), 700);
  }
  if (where === 'title') $('title').focus({ preventScroll: true });
  else listsEl.querySelector(`.tile-row[data-id="${CSS.escape(listId)}"] .tile-open`)?.focus({ preventScroll: true });
}
// Press and hold: a finger or pen held still on the name. A mouse uses a double click instead.
function watchHold(node, { selector, run, ms = 460 }) {
  node.addEventListener('pointerdown', event => {
    if (event.button || event.pointerType === 'mouse' || gesture || renaming) return;
    const target = event.target.closest(selector);
    if (!target) return;
    const x0 = event.clientX, y0 = event.clientY;
    target.classList.add('holding');
    const stop = () => { clearTimeout(timer); target.classList.remove('holding'); removeEventListener('pointermove', move); removeEventListener('pointerup', stop); removeEventListener('pointercancel', stop); };
    const move = ev => { if (ev.pointerId === event.pointerId && Math.hypot(ev.clientX - x0, ev.clientY - y0) > 8) stop(); };
    const timer = setTimeout(() => { stop(); if (gesture) return; suppressClick(node); run(target, event); }, ms);
    addEventListener('pointermove', move); addEventListener('pointerup', stop); addEventListener('pointercancel', stop);
  });
  node.addEventListener('dblclick', event => { const target = event.target.closest(selector); if (target && !renaming) { event.preventDefault(); run(target, event); } });
  node.addEventListener('contextmenu', event => { if (event.target.closest(selector)) event.preventDefault(); });
}
watchHold($('list-bar'), { selector: '#title', run: () => startRename(current().id, 'title') });
watchHold(listsEl, { selector: '.tile-name', run: target => startRename(target.closest('.tile-row').dataset.id, 'tile') });
$('title').addEventListener('keydown', event => { if (event.target === $('title') && (event.key === 'F2' || event.key === 'Enter')) { event.preventDefault(); startRename(current().id, 'title'); } });

/* ---------- tap the empty space under the last task to add one at the end ---------- */
let busyAtPress = false;
scroller.addEventListener('pointerdown', () => { busyAtPress = !!(editingId || draft || renaming || document.activeElement?.matches?.('input, textarea')); }, true);
scroller.addEventListener('click', event => {
  if (gesture || busyAtPress) return;
  const blank = [scroller, content, openEl, $('done-wrap'), $('tail'), $('empty')].includes(event.target)
    || (event.target.closest('#tail, #empty') && !event.target.closest('button, a, input'));
  if (!blank) return;
  const below = [...openEl.querySelectorAll(':scope > .row')].at(-1)?.getBoundingClientRect().bottom ?? $('capture').getBoundingClientRect().bottom;
  if (event.clientY <= below) return;
  sound.play('spread');
  startDraft(null);
});
$('list-cancel').addEventListener('click', () => listDialog.close());
$('list-cancel-x').addEventListener('click', () => listDialog.close());
$('list-form').addEventListener('submit', event => {
  event.preventDefault();
  const name = $('list-name').value;
  const color = listDialog.querySelector('input[name="color"]:checked')?.value ?? COLORS[0];
  const icon = pickedIcon();
  try {
    if (listDialogMode === 'new') {
      const id = crypto.randomUUID();
      act({ type: 'add_list', id, name, color, ...(icon ? { icon } : {}), ...(newListBefore ? { beforeId: newListBefore } : {}) }, { throws: true });
      listDialog.close();
      sound.play('add');
      openList(id, { focus: true });
      focusCapture();
    } else {
      act({ type: 'update_list', listId: activeId, name, color, ...((current().icon ?? '') !== icon ? { icon } : {}) }, { throws: true });
      listDialog.close();
      render({ flip: false });
    }
  } catch (error) {
    $('list-error').textContent = error.message;
    $('list-name').focus();
  }
});
$('list-delete').addEventListener('click', () => {
  const list = current();
  $('list-confirm-text').textContent = list.tasks.length
    ? `Delete “${list.name}” and the ${plural(list.tasks.length, 'task')} in it? You can undo for a few seconds afterwards.`
    : `Delete “${list.name}”? It is empty.`;
  $('list-confirm').hidden = false;
  $('list-confirm-no').focus();
  $('list-confirm').scrollIntoView({ block: 'nearest' });
});
$('list-confirm-no').addEventListener('click', () => { $('list-confirm').hidden = true; $('list-delete').focus(); });
$('list-confirm-yes').addEventListener('click', () => { listDialog.close(); deleteListNow(activeId); });

/* ---------- backup dialog ---------- */
const settingsDialog = $('settings-dialog');
let pendingReplace = null;
const settingsStatus = message => { $('settings-status').textContent = message; };
$('open-settings').addEventListener('click', () => {
  $('settings-confirm').hidden = true;
  $('sound-toggle').setAttribute('aria-checked', String(sound.enabled));
  $('theme-' + themeChoice()).checked = true;
  $('cards-' + cardChoice()).checked = true;
  $('size-' + (SIZES.includes(prefs.size) ? prefs.size : 'm')).checked = true;
  syncSurfaceControls();
  $('open-trash').textContent = `Recently deleted (${trashOf(state).length})`;
  renderAccount();
  renderReminders();
  // Ask the server again each time this screen opens, so a setting changed on the server
  // (such as sign-up being switched on) shows without reloading the app.
  if (!STANDALONE) refreshServerInfo().then(changed => { if (changed && settingsDialog.open) renderAccount(); });
  settingsStatus(storage.volatile ? 'This browser is blocking storage here, so lists will be gone when the page closes.' : '');
  openSheet(settingsDialog);
  $('settings-body').scrollTop = 0;
});
$('settings-close').addEventListener('click', () => settingsDialog.close());
$('settings-close-x').addEventListener('click', () => settingsDialog.close());
$('sound-toggle').addEventListener('click', () => {
  const next = !sound.enabled;
  sound.setEnabled(next);
  prefs.sound = next;
  savePrefs();
  $('sound-toggle').setAttribute('aria-checked', String(next));
  settingsStatus(next ? 'Sound effects are on.' : 'Sound effects are off.');
  if (next) sound.play('done');                 // a taste of what was just switched on
});
$('theme-choice').replaceChildren(...THEMES.map(([id, name]) => {
  const label = el('label');
  const radio = el('input'); radio.type = 'radio'; radio.name = 'theme'; radio.value = id; radio.id = 'theme-' + id;
  const card = el('span', 'theme-card'); card.append(el('span', 'theme-chip chip-' + id), el('span', '', name));
  label.append(radio, card);
  return label;
}));
$('cards-choice').replaceChildren(...CARD_STYLES.map(([id, name]) => {
  const label = el('label');
  const radio = el('input'); radio.type = 'radio'; radio.name = 'cards'; radio.value = id; radio.id = 'cards-' + id;
  const chip = el('span', 'card-chip'); chip.dataset.cs = id; chip.append(el('i'), el('b'));
  const card = el('span', 'theme-card'); card.append(chip, el('span', '', name));
  label.append(radio, card);
  return label;
}));
$('cards-choice').addEventListener('change', event => {
  prefs.cards = event.target.value; savePrefs(); applyTheme(); sound.play('tick');
  settingsStatus(`Task cards: ${CARD_STYLES.find(([id]) => id === prefs.cards)[1]}.`);
});
function syncSurfaceControls() {
  const glass = prefs.surface === 'glass';
  $(glass ? 'surface-glass' : 'surface-solid').checked = true;
  $('glass-level').value = String(glassLevel());
  $('glass-level').disabled = !glass;
  $('glass-row').classList.toggle('off', !glass);
  $('glass-value').textContent = `${glassLevel()}%`;
}
$('surface-choice').addEventListener('change', event => { prefs.surface = event.target.value; savePrefs(); applyTheme(); syncSurfaceControls(); });
$('glass-level').addEventListener('input', event => { prefs.glass = Number(event.target.value); applyTheme(); syncSurfaceControls(); });
$('glass-level').addEventListener('change', savePrefs);
$('size-choice').addEventListener('change', event => { prefs.size = event.target.value; savePrefs(); applyTheme(); syncViewport(); });
$('theme-choice').addEventListener('change', event => {
  prefs.theme = event.target.value;
  savePrefs();
  applyTheme();
  paintBrowserChrome();
});
// A backup holds your own lists: not a list someone shares with you, not sharing markers, not pending suggestions.
function backupDoc() {
  const doc = structuredClone(state);
  doc.lists = doc.lists.filter(list => !isGuest(list));
  for (const list of doc.lists) delete list.shared;
  delete doc.proposals;
  return doc;
}
$('export').addEventListener('click', () => {
  const url = URL.createObjectURL(new Blob([JSON.stringify(backupDoc(), null, 2)], { type: 'application/json' }));
  const link = el('a'); link.href = url; link.download = 'quiet-list-backup.json';
  document.body.append(link); link.click(); link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  settingsStatus('Backup file requested. If nothing downloads here, use “Copy backup as text”.');
});
$('copy-backup').addEventListener('click', async () => {
  try { await navigator.clipboard.writeText(JSON.stringify(backupDoc(), null, 2)); settingsStatus('Backup copied. Paste it somewhere safe.'); }
  catch { settingsStatus('This browser would not allow copying. Use the download instead.'); }
});
function askReplace(message, next) {
  pendingReplace = next;
  $('settings-confirm-text').textContent = message;
  $('settings-confirm').hidden = false;
  $('settings-confirm-no').focus();
}
$('import').addEventListener('click', () => $('file').click());
$('file').addEventListener('change', async () => {
  const file = $('file').files[0];
  if (!file) return;
  try {
    if (file.size > 5_000_000) throw Error('Choose a backup smaller than 5 MB.');
    const incoming = validate(JSON.parse(await file.text()));
    askReplace(`Replace everything in this browser with this backup (${plural(incoming.lists.length, 'list')})?`, incoming);
  } catch (error) {
    settingsStatus(error instanceof SyntaxError ? 'That file is not a Quiet List backup.' : error.message);
  } finally { $('file').value = ''; }
});
$('reset').addEventListener('click', () => askReplace('Replace everything in this browser with the sample lists?', sample()));
$('settings-confirm-no').addEventListener('click', () => { pendingReplace = null; $('settings-confirm').hidden = true; });
$('settings-confirm-yes').addEventListener('click', () => {
  if (!pendingReplace) return;
  const incoming = pendingReplace;
  pendingReplace = null;
  if (!act({ type: 'replace_all', doc: incoming }, { toast: 'Lists replaced', undo: true })) return;
  activeId = state.lists[0].id;
  settingsDialog.close();
  savePrefs();
  render({ flip: false });
});

/* ---------- account: sign in, sync status, moving local lists, assistants ---------- */
let signingUp = false;
let remoteWaiting = 0;

// The server copy changed (another device, an assistant, or our own change was confirmed).
function adoptRemote() {
  if (!account) return;
  clearTimeout(remoteWaiting);
  if (editingId || gesture || pointerIsDown || document.activeElement?.matches?.('.step-text')) { remoteWaiting = setTimeout(adoptRemote, 700); return; }
  state = sync.current();
  if (!state.lists.some(l => l.id === activeId)) activeId = state.lists[0].id;
  render();
  refreshOpenSheets();
}
function refreshOpenSheets() {
  if (tidyDialog.open) renderTidy();
  if (stage.open) renderStage();
  if (listDialog.open && listDialogMode === 'edit') renderShare();
}
function renderSyncLine(status = {}) {
  const line = $('sync-line'), action = $('sync-action');
  let text = 'Saved in this browser only.', button = '';
  if (account) {
    const waiting = status.pending ?? sync.pending();
    if (status.signedOut ?? sync.isSignedOut()) { text = 'Signed out. Changes are kept on this device.'; button = 'Sign in again'; }
    else if (status.online === false) text = waiting ? `Offline. ${plural(waiting, 'change')} waiting to sync.` : 'Offline. Showing the last synced lists.';
    else text = waiting ? 'Syncing…' : `Synced to your account (${account.username}).`;
  } else if (server) button = 'Sign in to sync';
  else text = 'Saved in this browser only. No account, no sync.';
  line.textContent = text;
  action.textContent = button;
  action.hidden = !button;
  $('account-sync').textContent = account ? text.replace(/ \(.*\)\.$/, '.') : '';
}
$('sync-action').addEventListener('click', () => $('open-settings').click());
// Every report from sync. The moment this device turns out to be signed out, an open Settings sheet stops offering
// what only a signed-in device can do.
let wasSignedOut = false;
function syncStatus(status) {
  renderSyncLine(status);
  if (status.signedOut === wasSignedOut) return;
  wasSignedOut = status.signedOut;
  if (status.signedOut && settingsDialog.open) { renderAccount(); renderReminders(); settingsStatus('This device has been signed out.'); }
}

function localListsExist() {
  try { return !!storage.getItem(STORAGE_KEY); } catch { return false; }
}
function renderAccount() {
  $('account-none').hidden = !!server || !!account;
  const needsLogin = !!server && (!account || sync.isSignedOut());
  $('login-form').hidden = !needsLogin;
  $('account-in').hidden = !account || sync.isSignedOut();
  $('signup-toggle').hidden = !server?.signupOpen || !!account;
  $('setup-row').hidden = !signingUp;
  accountTools.render({ signingUp });
  $('login-submit').textContent = signingUp ? 'Create account' : 'Sign in';
  $('signup-toggle').textContent = signingUp ? 'Sign in instead' : 'Create an account';
  $('login-password').autocomplete = signingUp ? 'new-password' : 'current-password';
  $('storage-note').textContent = account
    ? 'A backup file holds everything in your account at this moment. Restoring replaces the lists in your account on every device.'
    : 'Your lists live in this browser on this device. Clearing site data removes them, so keep a backup.';
  if (!account) return;
  $('account-name').textContent = account.username;
  $('mcp-url').textContent = server?.mcpUrl ?? '';
  $('migrate-open').hidden = !localListsExist() || !$('migrate').hidden;
  renderSyncLine();
  loadConnections();
}
// Requests about the signed-in account name it, as sync does. When this browser's session has become someone else's
// (signed in from another tab, or on an assistant's consent page), the server refuses instead of acting on their account.
function asHeld() { return account ? { 'x-quiet-user': account.username } : {}; }
async function loadConnections() {
  const box = $('connections');
  try {
    const result = await api('GET', '/api/connections', undefined, asHeld());
    if (!result.ok) return;
    const items = result.data.connections.map(connection => {
      const li = el('li');
      const label = el('span', '', connection.name);
      label.append(el('small', '', `${connection.canWrite ? 'Can read and change your lists' : 'Can read only'} · returns to ${connection.site}`));
      const remove = el('button', 'quiet-btn', 'Disconnect'); remove.type = 'button';
      remove.setAttribute('aria-label', `Disconnect ${connection.name}`);
      remove.addEventListener('click', async () => {
        const result = await api('DELETE', '/api/connections/' + encodeURIComponent(connection.id), undefined, asHeld()).catch(() => null);
        settingsStatus(result?.ok ? `${connection.name} was disconnected.` : result?.data?.error ?? 'Could not reach the server. Check the connection and try again.');
        loadConnections();
      });
      li.append(label, remove);
      return li;
    });
    if (!items.length) items.push(el('li', 'note', 'No assistant is connected.'));
    box.replaceChildren(...items);
  } catch { /* offline: leave the list as it was */ }
}

async function enterAccount(username, { offerMove = true } = {}) {
  account = { username };
  editingId = null;
  const ready = await sync.begin(username);
  if (!ready) {                                  // could not load the account copy; stay on local lists
    account = null; sync.stop();
    renderSyncLine();
    return false;
  }
  state = sync.current();
  if (!state.lists.some(l => l.id === activeId)) activeId = state.lists[0].id;
  render({ flip: false });
  renderSyncLine();
  if (offerMove && localListsExist() && !prefs.moveAsked?.includes(username)) offerLocalMove();
  return true;
}
// `keep` (after an account is deleted) is the lists that stay here as this browser's own.
function leaveAccount(keep = null) {
  sync.stop({ forget: true });                   // removes the account copy from this device; local lists were never touched
  account = null;
  editingId = null;
  state = keep ?? store.load().state;
  activeId = state.lists[0].id;
  hideToast();
  render({ flip: false });
  renderSyncLine();
}
function offerLocalMove() {
  const local = store.load();
  if (local.problem) return;
  const tasks = local.state.lists.reduce((n, l) => n + l.tasks.length, 0);
  $('migrate-text').textContent = `This browser has ${plural(local.state.lists.length, 'list')} with ${plural(tasks, 'item')} saved from before you signed in. Copy them into your account? They are added beside what is already there, and the originals stay in this browser.`;
  $('migrate').hidden = false;
  $('migrate-open').hidden = true;
  if (!settingsDialog.open) { renderAccount(); openSheet(settingsDialog); }
  $('migrate').scrollIntoView({ block: 'nearest' });
  $('migrate-yes').focus();
}
function rememberMoveAsked() {
  prefs.moveAsked = [...new Set([...(prefs.moveAsked ?? []), account.username])];
  savePrefs();
  $('migrate').hidden = true;
  $('migrate-open').hidden = !localListsExist();
}
$('migrate-open').addEventListener('click', offerLocalMove);
$('migrate-no').addEventListener('click', rememberMoveAsked);
$('migrate-yes').addEventListener('click', () => {
  const local = store.load();
  if (local.problem) { settingsStatus('The lists in this browser could not be read, so nothing was copied.'); return; }
  const copied = act({ type: 'import_lists', lists: local.state.lists });
  rememberMoveAsked();
  if (copied) { render(); settingsStatus('Copied. The originals are still in this browser and return when you sign out.'); }
});

// Account care (password, recovery code, sign out everywhere, delete) lives in account.js; this is what it may ask of the app.
const accountTools = createAccountTools({
  standalone: () => STANDALONE,
  server: () => server,
  storage,
  username: () => (account && !sync.isSignedOut() ? account.username : null),
  // The account whose lists this device holds, signed in or not.
  held: () => (account ? { username: account.username, signedOut: sync.isSignedOut() } : null),
  signedOut: () => sync.markSignedOut(),          // the server said this browser's session is someone else's now
  pending: () => sync.pending(),
  openSheet,
  status: settingsStatus,
  ownLists: backupDoc,
  localLists: () => (localListsExist() ? store.load() : null),
  settle: async () => { await sync.flush(); return sync.pending(); },
  keepReminders() { if (prefs.pushOn && pushReady() && Notification.permission === 'granted') ensureReminders(); },
  // Signed in again after a forgotten password.
  async enter(username) {
    if (account && account.username !== username) sync.stop({ forget: true });
    signingUp = false;
    if (!(await enterAccount(username))) return false;
    renderAccount();
    renderReminders();
    this.keepReminders();
    return true;
  },
  // This device lets go of the account (it was deleted, signed out everywhere, or the person chose to). `keep` is
  // the lists that stay as this browser's own; they are stored first, before anything that waits, so they are on
  // the device whatever happens next. Returns false when the browser refused to store them.
  async leave(keep = null) {
    const stored = !keep || store.save(keep);
    prefs.pushOn = false; savePrefs();
    leaveAccount(keep);
    renderAccount();
    renderReminders();
    try {
      const subscription = pushReady() ? await (await navigator.serviceWorker.getRegistration())?.pushManager.getSubscription() : null;
      if (subscription) await subscription.unsubscribe();
    } catch { /* best effort: the server has already forgotten this device */ }
    return stored;
  },
  finish(message) { settingsDialog.close(); showToast(message); },
  openSettings(section) { $('open-settings').click(); $(section).scrollIntoView({ block: 'start' }); },
});
$('signup-toggle').addEventListener('click', () => { signingUp = !signingUp; $('login-error').textContent = ''; renderAccount(); });
$('login-form').addEventListener('submit', async event => {
  event.preventDefault();
  const error = $('login-error');
  error.textContent = '';
  $('login-submit').disabled = true;
  try {
    const stuck = accountTools.blocks($('login-name').value, 'Below,');
    if (stuck) { error.textContent = stuck; return; }
    const body = { username: $('login-name').value, password: $('login-password').value };
    if (signingUp) body.setupCode = $('login-setup').value;
    const result = await api('POST', signingUp ? '/api/signup' : '/api/login', body);
    if (!result.ok) { error.textContent = result.data?.error ?? 'That did not work. Try again.'; return; }
    if (account && account.username !== result.data.user.username) sync.stop({ forget: true });
    $('login-password').value = ''; $('login-setup').value = '';
    signingUp = false;
    if (!(await enterAccount(result.data.user.username))) { error.textContent = 'Signed in, but your lists could not be loaded. Check the connection and try again.'; return; }
    renderAccount();
    renderReminders();
    if (prefs.pushOn && pushReady() && Notification.permission === 'granted') ensureReminders();     // this device already allowed them: keep them going for this account
    settingsStatus('Signed in. Your lists now sync.');
    sound.play('done');
    accountTools.showCode(result.data.recoveryCode);          // a new account gets its recovery code, shown this once
  } catch {
    error.textContent = 'Could not reach the server. Check the connection and try again.';
  } finally { $('login-submit').disabled = false; }
});
$('logout').addEventListener('click', async () => {
  await sync.flush();
  if (sync.pending()) { settingsStatus(`${plural(sync.pending(), 'change')} have not reached your account yet. Reconnect, then sign out, or they would be lost.`); return; }
  // This device stops getting the account's reminders.
  try {
    const subscription = pushReady() ? await navigator.serviceWorker.ready.then(r => r.pushManager.getSubscription()) : null;
    if (subscription) { await api('POST', '/api/push/unsubscribe', { endpoint: subscription.endpoint }, asHeld()); await subscription.unsubscribe(); }
  } catch { /* best effort: the server also drops devices the push service reports gone */ }
  prefs.pushOn = false; savePrefs();
  const keep = await accountTools.heldBack();    // normally nothing; the lists, if a deletion of this account may have gone through unanswered
  try { await api('POST', '/api/logout'); } catch { /* offline: the device copy is still removed below */ }
  if (keep) store.save(keep);
  leaveAccount(keep);
  renderAccount();
  renderReminders();
  settingsStatus(keep ? 'Signed out. An earlier request to delete this account was never answered, so its lists were kept on this device in case it went through.'
    : 'Signed out. This device no longer holds your account lists.');
});
$('copy-mcp').addEventListener('click', async () => {
  try { await navigator.clipboard.writeText($('mcp-url').textContent); settingsStatus('Connector address copied.'); }
  catch { settingsStatus('Copy was blocked. Select the address and copy it by hand.'); }
});

async function refreshServerInfo() {
  try {
    const result = await api('GET', '/api/session');
    if (!result.ok || !result.data || !('user' in result.data)) return false;
    const changed = !server || server.signupOpen !== !!result.data.signupOpen || server.signup !== result.data.signup || server.mcpUrl !== result.data.mcpUrl;
    server = { signupOpen: !!result.data.signupOpen, signup: result.data.signup, mcpUrl: result.data.mcpUrl };
    return changed;
  } catch { return false; }
}

// Ask the server who we are. A copy without a server (a plain file host, the preview) stays local.
async function checkSession() {
  try {
    const result = await api('GET', '/api/session');
    if (!result.ok || !result.data || !('user' in result.data)) return;
    server = { signupOpen: !!result.data.signupOpen, signup: result.data.signup, mcpUrl: result.data.mcpUrl };
    const user = result.data.user;
    if (user && account?.username === user.username) sync.pull();          // already running from the device copy
    else if (user && !account) await enterAccount(user.username);
    // Nobody is signed in, or someone other than the account whose lists this device holds: keep showing the
    // device copy as signed out. What happens to those lists is the person's choice (Settings, Account), never a side effect.
    else if (account) sync.markSignedOut();
    accountTools.sessionSeen(user?.username ?? null);
  } catch {
    if (account) renderSyncLine({ online: false });
  }
  renderSyncLine();
}

/* ---------- search across every list ---------- */
const searchText = $('search-text');
const searching = () => searchText.value.trim().length >= 2;
function renderSearch() {
  const query = searchText.value.trim().toLowerCase();
  const active = query.length >= 2;
  $('search-clear').hidden = !searchText.value;
  $('results').hidden = $('results-note').hidden = !active;
  listsEl.hidden = $('new-list').hidden = active;
  if (!active) { $('results').replaceChildren(); return; }
  const found = [];
  for (const list of state.lists) for (const task of list.tasks) {
    const at = task.text.toLowerCase().indexOf(query);
    if (at >= 0 && found.length < 60) found.push({ list, task, at });
  }
  $('results-note').textContent = found.length ? `${plural(found.length, 'match')}${found.length === 60 ? ' (showing the first 60)' : ''}`.replace('matchs', 'matches') : 'Nothing matches that.';
  $('results').replaceChildren(...found.map(({ list, task, at }) => {
    const li = el('li', 'hue'); tint(li, list?.color);
    const button = el('button', 'result' + (task.done ? ' is-done' : '')); button.type = 'button';
    button.dataset.list = list.id; button.dataset.task = task.id;
    const line = el('span');
    line.append(task.text.slice(0, at), el('mark', '', task.text.slice(at, at + query.length)), task.text.slice(at + query.length));
    button.append(line, el('small', '', list.name + (task.done ? ' · done' : '')));
    li.append(button);
    return li;
  }));
}
function clearSearch() { if (!searchText.value) return; searchText.value = ''; renderSearch(); }
searchText.addEventListener('input', () => { renderSearch(); $('home-scroll').scrollTop = 0; });
searchText.addEventListener('keydown', event => { if (event.key === 'Escape') { clearSearch(); searchText.blur(); } });
$('search').addEventListener('submit', event => { event.preventDefault(); $('results').querySelector('button')?.focus(); });
$('search-clear').addEventListener('click', () => { clearSearch(); searchText.focus(); });
$('results').addEventListener('click', event => {
  const hit = event.target.closest('.result');
  if (!hit) return;
  const { list: listId, task: taskId } = hit.dataset;
  const task = state.lists.find(l => l.id === listId)?.tasks.find(t => t.id === taskId);
  if (!task) return;
  clearSearch();
  if (task.done && !doneOpen) { doneOpen = true; savePrefs(); }
  sound.play('open');
  openList(listId, { focus: false });
  const row = content.querySelector(`.row[data-id="${CSS.escape(taskId)}"]`);
  if (row) { row.scrollIntoView({ block: 'center' }); row.classList.add('found'); row.querySelector('button.text, .check input')?.focus({ preventScroll: true }); setTimeout(() => row.classList.remove('found'), 1700); }
});

/* ---------- move a task to another list ---------- */
const moveDialog = $('move-dialog');
function openMove(taskId) {
  const from = current();
  const task = from.tasks.find(t => t.id === taskId);
  if (!task) return;
  $('move-text').textContent = `“${task.text.length > 80 ? task.text.slice(0, 80) + '…' : task.text}” goes to the top of the list you pick.`;
  $('move-targets').replaceChildren(...state.lists.filter(l => l.id !== from.id && !isGuest(l)).map(list => {
    const button = el('button', 'target-btn hue'); button.type = 'button';
    tint(button, list?.color);
    button.append(el('span', '', list.name), el('small', '', summary(list)));
    button.addEventListener('click', () => {
      moveDialog.close();
      if (!act({ type: 'transfer_item', listId: from.id, itemId: taskId, toListId: list.id }, { toast: `Moved to “${list.name}”`, undo: true })) return;
      editingId = null;
      sound.play('move');
      render();
    });
    return button;
  }));
  openSheet(moveDialog);
  $('move-targets').querySelector('button')?.focus();
}

/* ---------- harmonise: every list of your own in one matching set of colours ---------- */
const HARMONIES = {
  rainbow: ['rose', 'orange', 'gold', 'lime', 'green', 'teal', 'sky', 'cobalt', 'purple', 'magenta'],
  warm: ['crimson', 'rose', 'terracotta', 'coral', 'orange', 'marigold', 'gold', 'peach', 'pink', 'magenta'],
  cool: ['mint', 'aqua', 'teal', 'sky', 'cobalt', 'navy', 'indigo', 'lavender', 'purple', 'sage'],
  pastel: ['pink', 'peach', 'butter', 'mint', 'aqua', 'sky', 'lavender', 'sage', 'silver', 'mauve'],
};
for (const b of $('harmony').children) {
  const set = HARMONIES[b.dataset.harmony];
  b.querySelector('i').style.background = `linear-gradient(90deg, ${set.slice(0, 6).map((key, i, all) => { const [, l, c, h] = colourOf(key); return `oklch(${l} ${c} ${h}) ${Math.round((i / (all.length - 1)) * 100)}%`; }).join(', ')})`;
}
$('harmony').addEventListener('click', event => {
  const b = event.target.closest('button[data-harmony]');
  if (!b) return;
  const set = HARMONIES[b.dataset.harmony];
  const own = state.lists.filter(list => !isGuest(list) && !list.link);
  const ops = own.map((list, i) => ({ type: 'update_list', listId: list.id, color: set[i % set.length] })).filter((op, i) => own[i].color !== op.color);
  if (!ops.length) { showToast('Your lists already wear these colours.'); return; }
  if (!act(ops, { toast: `${b.textContent.trim()} colours on ${plural(own.length, 'list')}`, undo: true })) return;
  sound.play('streak'); buzz(10);
  render({ flip: false });
  if (!calm.matches) listsEl.querySelectorAll('.tile').forEach((tile, i) => tile.animate([{ filter: 'brightness(1.5) saturate(0.4)', transform: 'scale(0.97)' }, { filter: 'none', transform: 'none' }], { duration: 520, delay: Math.min(i, 10) * 40, easing: 'cubic-bezier(0.16, 1, 0.3, 1)', fill: 'backwards' }));
});

/* ---------- due dates and reminders ---------- */
const dueDialog = $('due-dialog');
let dueFor = null;                // { listId, taskId } while the sheet is open
function quickDay(kind, now = new Date()) {
  const today = localDay(now), weekday = now.getDay();
  if (kind === 'today') return today;
  if (kind === 'tomorrow') return addDays(today, 1);
  if (kind === 'weekend') return addDays(today, weekday === 6 ? 0 : weekday === 0 ? 0 : 6 - weekday);
  return addDays(today, ((8 - weekday) % 7) || 7);                   // next Monday
}
const dayName = day => { const [y, m, d] = day.split('-').map(Number); return new Date(y, m - 1, d).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' }); };
function syncDueRemind() {
  const hasTime = !!$('due-time').value;
  const on = $('due-remind').getAttribute('aria-checked') === 'true';
  $('due-remind').disabled = !hasTime;
  $('due-remind-note').textContent = !hasTime ? 'Pick a time to get a reminder.' : reminderNote(on);
}
function openDue(taskId, listId = current().id) {
  const list = state.lists.find(l => l.id === listId), task = list?.tasks.find(t => t.id === taskId);
  if (!task) return;
  dueFor = { listId, taskId };
  tint(dueDialog, list?.color);
  $('due-task').textContent = `“${task.text.length > 80 ? task.text.slice(0, 80) + '…' : task.text}”`;
  for (const kind of ['today', 'tomorrow', 'weekend', 'week']) $('due-q-' + kind).textContent = dayName(quickDay(kind));
  $('due-date').value = task.due?.date ?? '';
  $('due-time').value = task.due?.time ?? '';
  $('due-remind').setAttribute('aria-checked', String(!!task.due?.remind));
  $('due-clear').hidden = !task.due;
  remindTouched = !!task.due?.time;
  for (const b of $('due-quick').children) b.setAttribute('aria-pressed', String(task.due?.date === quickDay(b.dataset.day)));
  setRepeat(task.due?.repeat ?? '');
  syncDueRemind();
  openSheet(dueDialog);
  $('due-quick').querySelector('button').focus();
}
function saveDue(date) {
  if (!dueFor) return;
  const time = $('due-time').value, remind = !!time && $('due-remind').getAttribute('aria-checked') === 'true';
  let due = null;
  if (date) {
    const [y, m, d] = date.split('-').map(Number), [hh, mm] = (time || '00:00').split(':').map(Number);
    const repeat = $('due-repeat').querySelector('[aria-checked="true"]')?.dataset.repeat ?? '';
    due = { date, ...(time ? { time, at: new Date(y, m - 1, d, hh, mm).getTime() } : {}), ...(remind ? { remind: true } : {}),
      ...(repeat ? { repeat, ...(repeat === 'month' ? { day: d } : {}) } : {}) };
  }
  const { listId, taskId } = dueFor;
  dueDialog.close();
  if (!act({ type: 'set_due', listId, itemId: taskId, due }, { toast: due ? `Due ${dueLabel(due)}${due.repeat ? ', ' + REPEAT_WORDS[due.repeat] : ''}` : 'Date removed', undo: true })) return;
  sound.play(due ? 'due' : 'tick'); buzz(8);
  render({ flip: false, focus: due ? 'dd:' + taskId : 't:' + taskId });
  const chip = openEl.querySelector(`.row[data-id="${CSS.escape(taskId)}"] .due-chip`);
  if (chip && !calm.matches) chip.animate([{ transform: 'scale(0.4)', opacity: 0 }, { transform: 'scale(1.12)', opacity: 1, offset: 0.6 }, { transform: 'none' }], { duration: 420, easing: 'ease-out' });
  if (remind) ensureReminders();
}
$('due-quick').addEventListener('click', event => { const b = event.target.closest('button'); if (b) saveDue(quickDay(b.dataset.day)); });
$('due-save').addEventListener('click', () => { if (!$('due-date').value && $('due-time').value) $('due-date').value = localDay(); saveDue($('due-date').value); });
$('due-clear').addEventListener('click', () => saveDue(null));
const REPEAT_WORDS = { day: 'every day', weekday: 'every weekday', week: 'every week', month: 'every month' };
function setRepeat(kind) { for (const b of $('due-repeat').children) b.setAttribute('aria-checked', String(b.dataset.repeat === kind)); }
$('due-repeat').addEventListener('click', event => { const b = event.target.closest('button'); if (!b) return; setRepeat(b.dataset.repeat); sound.play('tick'); });
$('due-repeat').addEventListener('keydown', event => {
  const keys = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 };
  if (!(event.key in keys)) return;
  event.preventDefault();
  const all = [...$('due-repeat').children], at = all.findIndex(b => b.getAttribute('aria-checked') === 'true');
  const next = all[(at + keys[event.key] + all.length) % all.length]; setRepeat(next.dataset.repeat); next.focus();
});
let remindTouched = false;
$('due-time').addEventListener('input', () => {
  if ($('due-time').value && !remindTouched) $('due-remind').setAttribute('aria-checked', 'true');      // a time usually means "remind me"
  syncDueRemind();
});
$('due-remind').addEventListener('click', () => {
  remindTouched = true;
  const next = $('due-remind').getAttribute('aria-checked') !== 'true';
  $('due-remind').setAttribute('aria-checked', String(next)); sound.play('tick'); syncDueRemind();
});

// Everything due today or overdue, across lists, soonest first. Tapping one opens it in its list.
const agendaDialog = $('agenda-dialog');
function renderAgenda() {
  const now = new Date(), groups = { late: [], today: [], later: [] };
  for (const list of state.lists) for (const task of list.tasks) if (!task.done && task.due) groups[dueState(task.due, now)].push({ list, task });
  const body = $('agenda-body'); body.replaceChildren();
  const soon = addDays(localDay(now), 7);
  groups.later = groups.later.filter(({ task }) => task.due.date <= soon);
  for (const [key, title] of [['late', 'Overdue'], ['today', 'Today'], ['later', 'Next 7 days']]) {
    const items = groups[key].sort((a, b) => dueAt(a.task.due) - dueAt(b.task.due));
    if (!items.length) continue;
    const section = el('section', 'agenda-group'); section.dataset.when = key;
    section.append(el('h3', '', title));
    const stack = el('div', 'stack');
    for (const { list, task } of items) {
      const b = el('button', 'agenda-item hue'); b.type = 'button'; tint(b, list?.color);
      b.dataset.list = list.id; b.dataset.task = task.id;
      b.append(el('span', 'agenda-text', task.text), el('small', '', `${list.icon ? list.icon + ' ' : ''}${list.name} · ${dueLabel(task.due, now)}`));
      stack.append(b);
    }
    section.append(stack);
    body.append(section);
  }
  if (!body.children.length) body.append(el('p', 'note', 'Nothing due this week. Add a date from a task’s edit bar.'));
}
function openAgenda() { renderAgenda(); sound.play('pop'); openSheet(agendaDialog); agendaDialog.querySelector('.agenda-item, [data-close]')?.focus(); }
$('due-open').addEventListener('click', () => openAgenda());
$('agenda-body').addEventListener('click', event => {
  const b = event.target.closest('.agenda-item'); if (!b) return;
  agendaDialog.close();
  openList(b.dataset.list);
  requestAnimationFrame(() => revealTask(b.dataset.task));
});
function revealTask(taskId) {
  const row = openEl.querySelector(`.row[data-id="${CSS.escape(taskId)}"]`);
  if (!row) return;
  row.scrollIntoView({ block: 'center', behavior: calm.matches ? 'auto' : 'smooth' });
  row.classList.remove('found'); void row.offsetWidth; row.classList.add('found');
}

// Reminders arrive as real notifications (Web Push), sent by the server at the chosen time, so they come
// even when the app is closed. That needs an account, a service worker and the phone's permission.
// On iPhone, web notifications only exist for the home-screen app.
const pushReady = () => !STANDALONE && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
const iosBrowser = () => /iP(hone|ad|od)/.test(navigator.userAgent) && !navigator.standalone && !matchMedia('(display-mode: standalone)').matches;
function reminderBlock() {
  if (STANDALONE) return 'Reminders need the real app with an account; this preview only shows the dates.';
  if (iosBrowser()) return 'On iPhone, add Quiet List to your Home Screen (Share → Add to Home Screen) to get reminders.';
  if (!pushReady()) return 'This browser cannot show reminders. The date still shows on the task.';
  if (!account) return 'Sign in to get reminders. The date still shows on the task.';
  if (Notification.permission === 'denied') return 'Notifications are blocked for this site in your phone or browser settings.';
  return '';
}
function reminderNote(on) {
  const blocked = reminderBlock();
  if (blocked) return blocked;
  return on ? (prefs.pushOn ? 'You will get a notification at that time.' : 'You will be asked to allow notifications.') : 'A notification at that time.';
}
const b64url = bytes => btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unb64url = text => Uint8Array.from(atob(text.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((text.length + 3) % 4)), c => c.charCodeAt(0));
async function ensureReminders({ quiet = true } = {}) {
  if (reminderBlock()) { if (!quiet) renderReminders(); return false; }
  try {
    const permission = Notification.permission === 'granted' ? 'granted' : await Notification.requestPermission();
    if (permission !== 'granted') { renderReminders(); if (!quiet) settingsStatus('Notifications were not allowed.'); return false; }
    const key = await api('GET', '/api/push/key');
    if (!key.ok || !key.data?.key) throw new Error('Reminders are not set up on the server yet.');
    const registration = await navigator.serviceWorker.ready;
    let subscription = await registration.pushManager.getSubscription();
    const wanted = unb64url(key.data.key);
    if (subscription && subscription.options?.applicationServerKey && b64url(subscription.options.applicationServerKey) !== key.data.key) { await subscription.unsubscribe(); subscription = null; }
    subscription ??= await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: wanted });
    const saved = await api('POST', '/api/push/subscribe', subscription.toJSON(), asHeld());
    if (!saved.ok) throw new Error(saved.data?.error || 'Could not turn reminders on.');
    prefs.pushOn = true; savePrefs(); renderReminders();
    return true;
  } catch (error) {
    if (!quiet) settingsStatus(error.message || 'Could not turn reminders on.');
    else showToast(error.message || 'Could not turn reminders on.');
    renderReminders();
    return false;
  }
}
function renderReminders() {
  const blocked = reminderBlock(), on = !blocked && prefs.pushOn && Notification.permission === 'granted';
  $('reminders-status').textContent = blocked || (on ? 'On for this device. Tasks with a time and “Remind me” send a notification.' : 'Off for this device.');
  $('reminders-on').hidden = !!blocked || on;
  $('reminders-test').hidden = !on;
}
$('reminders-on').addEventListener('click', () => ensureReminders({ quiet: false }));
$('reminders-test').addEventListener('click', async () => {
  const sent = await api('POST', '/api/push/test', undefined, asHeld()).catch(() => null);
  settingsStatus(sent?.ok ? `Test sent to ${sent.data.sent} device${sent.data.sent === 1 ? '' : 's'}. It should arrive in a few seconds.` : sent?.data?.error || 'Could not send a test.');
});
// A tapped notification opens the task it was about.
function openFromReminder(listId, taskId) {
  if (!state.lists.some(l => l.id === listId)) return;
  for (const dialog of document.querySelectorAll('dialog[open]')) dialog.close();
  openList(listId);
  requestAnimationFrame(() => revealTask(taskId));
}
navigator.serviceWorker?.addEventListener('message', event => { if (event.data?.type === 'open-task') openFromReminder(event.data.listId, event.data.taskId); });

/* ---------- pick one for me ---------- */
const pickDialog = $('pick-dialog');
let pickedId = null;
function rollPick() {
  const open = current().tasks.filter(t => !t.done);
  if (!open.length) return false;
  const pool = open.length > 1 ? open.filter(t => t.id !== pickedId) : open;
  const task = pool[Math.floor(Math.random() * pool.length)];
  pickedId = task.id;
  const line = $('pick-task');
  line.textContent = task.text;
  line.classList.remove('roll'); void line.offsetWidth; line.classList.add('roll');
  $('pick-note').textContent = open.length > 1 ? `One of ${open.length} open here. The rest can wait.` : 'The only one left on this list.';
  $('pick-again').disabled = open.length < 2;
  return true;
}
$('pick').addEventListener('click', () => {
  if (editingId) finishEdit({ refocus: false });
  pickedId = null;
  if (!rollPick()) { sound.play('nope'); showToast('Nothing open on this list to pick from.'); return; }
  tint(pickDialog, current()?.color);
  openSheet(pickDialog);
  sound.play('pick');
  $('pick-done').focus();
});
$('pick-again').addEventListener('click', () => { if (rollPick()) sound.play('pick'); });
$('pick-done').addEventListener('click', () => {
  const taskId = pickedId;
  pickDialog.close();
  if (taskId) setDone(taskId, true, content.querySelector(`.row[data-id="${CSS.escape(taskId)}"]`));
});

/* ---------- recently deleted ---------- */
const trashDialog = $('trash-dialog');
function renderTrash() {
  const trash = trashOf(state);
  $('trash-note').textContent = trash.length
    ? `Deleted tasks and lists wait here for ${TRASH_DAYS} days, then go for good.`
    : `Nothing here. Deleted tasks and lists wait here for ${TRASH_DAYS} days.`;
  $('trash-empty').hidden = !trash.length;
  $('trash-confirm').hidden = true;
  $('trash-list').replaceChildren(...trash.map(entry => {
    const li = el('li');
    const isList = entry.kind === 'list';
    const label = el('span', '', isList ? entry.list.name : entry.task.text);
    label.append(el('small', '', isList ? `A whole list, with ${plural(entry.list.tasks.length, 'task')}` : `From ${entry.listName}${entry.task.done ? ' · was done' : ''}`));
    const restore = el('button', 'quiet-btn', 'Restore'); restore.type = 'button';
    restore.setAttribute('aria-label', `Restore: ${isList ? entry.list.name : entry.task.text}`);
    restore.addEventListener('click', () => {
      if (!act({ type: 'restore_trash', trashId: entry.id })) return;
      sound.play('undo');
      announce('Restored.');
      render();
      renderTrash();
    });
    li.append(label, restore);
    return li;
  }));
}
$('open-trash').addEventListener('click', () => { renderTrash(); openSheet(trashDialog); });
$('trash-empty').addEventListener('click', () => { $('trash-confirm').hidden = false; $('trash-confirm-no').focus(); $('trash-confirm').scrollIntoView({ block: 'nearest' }); });
$('trash-confirm-no').addEventListener('click', () => { $('trash-confirm').hidden = true; });
$('trash-confirm-yes').addEventListener('click', () => { if (act({ type: 'empty_trash' })) { sound.play('delete'); renderTrash(); } });
trashDialog.addEventListener('close', () => { $('open-trash').textContent = `Recently deleted (${trashOf(state).length})`; });

/* ---------- rewards: trophies and finales for clearing whole lists ---------- */
const TROPHIES = [[1, 'First Sweep'], [5, 'High Five'], [10, 'Clear Head'], [25, 'Quiet Mind'], [50, 'Golden Hush'], [100, 'Hundred Hushes']];
const FINALES = [['confetti', 'Confetti', 0], ['fireworks', 'Fireworks', 3], ['balloons', 'Balloons', 5], ['petals', 'Petal storm', 10],
  ['poppers', 'Party poppers', 15], ['stars', 'Shooting stars', 25], ['supernova', 'Supernova', 50]];
const finaleChoice = () => {
  const mine = FINALES.find(([id, , at]) => id === prefs.finale && clearedOf(state) >= at);
  return mine ? mine[0] : 'confetti';
};
let bannerTimer = 0;
function showBanner(title, text, { trophy = false } = {}) {
  $('banner-title').textContent = title;
  $('banner-text').textContent = text;
  const banner = $('banner');
  banner.classList.toggle('trophy', trophy);
  banner.hidden = true; void banner.offsetWidth; banner.hidden = false;
  clearTimeout(bannerTimer);
  bannerTimer = setTimeout(() => { banner.hidden = true; }, 4200);
}
// Called only when the person's own tick cleared the list, never for changes from another device.
function celebrate(list, reward) {
  cheer();
  runFinale(finaleChoice(), hueOf(list));
  if (reward?.counted) announceReward(reward.total, `“${list.name}” cleared`);
}
// A new trophy or finale gets its own moment; otherwise a quiet line about the next one.
function announceReward(total, title) {
  const trophy = TROPHIES.find(([at]) => at === total);
  const unlocked = FINALES.find(([, , at]) => at === total && at > 0);
  const next = TROPHIES.find(([at]) => at > total);
  if (trophy) { sound.play('trophy'); showBanner(`Trophy: ${trophy[1]}`, `${plural(total, 'clear')}${unlocked ? `. New finale unlocked: ${unlocked[1]}` : ''}`, { trophy: true }); }
  else if (unlocked) { sound.play('trophy'); showBanner(`New finale: ${unlocked[1]}`, 'Choose it under Trophies.', { trophy: true }); }
  else showBanner(title, next ? `${plural(total, 'clear')} so far. ${next[0] - total} more for ${next[1]}.` : `${plural(total, 'clear')} so far.`);
}
const trophyDialog = $('trophy-dialog');
function renderTrophies() {
  const total = clearedOf(state);
  $('tally-count').textContent = String(total);
  $('tally-text').textContent = total === 1 ? 'clear' : 'clears';
  const next = TROPHIES.find(([at]) => at > total);
  $('tally-next').textContent = next
    ? `Finish a list, or clear its done tasks, to earn a clear. ${next[0] - total} more for ${next[1]}.`
    : 'Every trophy earned. Still counting.';
  const lockTag = () => { const tag = el('span', 'lock-tag'); tag.append(icon('i-lock'), el('span', '', 'Locked')); return tag; };
  $('trophy-grid').replaceChildren(...TROPHIES.map(([at, name], i) => {
    const earned = total >= at;
    const li = el('li', 'trophy' + (earned ? ' earned' : ' locked'));
    li.style.setProperty('--i', String(i));
    const badge = el('span', 'trophy-badge'); badge.append(icon('i-trophy'));
    li.append(badge, el('b', '', name), el('small', '', earned ? `Earned at ${at}` : `At ${plural(at, 'clear')}`));
    if (!earned) {
      const meter = el('span', 'trophy-meter'); meter.style.setProperty('--p', String(Math.round(100 * total / at)));
      li.append(lockTag(), meter);
    }
    return li;
  }));
  const chosen = finaleChoice();
  $('finale-choice').replaceChildren(...FINALES.map(([id, name, at]) => {
    const open = total >= at;
    const row = el('div', 'choice-row');
    const label = el('label', 'choice');
    const radio = el('input'); radio.type = 'radio'; radio.name = 'finale'; radio.value = id; radio.id = 'finale-' + id;
    radio.checked = id === chosen; radio.disabled = !open;
    const text = el('span', '', name + (open ? '' : ' '));
    if (!open) text.append(lockTag());
    text.append(el('small', '', open ? (at ? `Unlocked at ${at}` : 'Yours from the start') : `Unlocks at ${plural(at, 'clear')}`));
    label.append(radio, text);
    const play = el('button', 'preview-btn'); play.type = 'button'; play.dataset.id = id;
    play.append(icon('i-play'), el('span', '', 'Preview'));
    play.setAttribute('aria-label', `Preview ${name}${open ? '' : ', still locked'}`);
    row.append(label, play);
    return row;
  }));
}
// Plays a finale in the Trophies sheet. Nothing is unlocked, chosen or counted by previewing.
function previewReward(id) {
  const total = clearedOf(state);
  const [finale, name, at] = FINALES.find(([key]) => key === id);
  const open = total >= at;
  $('reward-preview-title').textContent = `Preview: ${name}`;
  $('reward-preview-text').textContent = (open ? (finale === finaleChoice() ? 'Your finale.' : 'Unlocked: choose it above to make it yours.') : `Locked. Unlocks at ${plural(at, 'clear')}, ${at - total} to go.`)
    + (calm.matches ? ' Reduce Motion is on, so the animation is not played.' : '');
  sound.play('clear');
  runFinale(finale, hueOf(current()), $('trophy-canvas'));
  const strip = $('reward-preview');
  strip.hidden = true; void strip.offsetWidth; strip.hidden = false;
  strip.scrollIntoView({ block: 'nearest' });
}
trophyDialog.addEventListener('click', event => {
  const button = event.target.closest('.preview-btn');
  if (button) previewReward(button.dataset.id);
});
$('open-trophies').addEventListener('click', () => { $('reward-preview').hidden = true; renderTrophies(); openSheet(trophyDialog); });
$('finale-choice').addEventListener('change', event => {
  prefs.finale = event.target.value;
  savePrefs();
  $('reward-preview').hidden = true;
  runFinale(prefs.finale, hueOf(current()), $('trophy-canvas'));          // a look at the one just chosen
});
trophyDialog.addEventListener('close', () => { $('trophy-canvas').hidden = true; });

// The finale itself: a short burst drawn on a canvas above everything, then gone.
const finaleFrames = new WeakMap();       // one running animation per canvas
function runFinale(kind, hue, canvas = $('finale')) {
  document.dispatchEvent(new CustomEvent('quiet:finale', { detail: { kind, shown: !calm.matches } }));
  if (calm.matches) return;
  cancelAnimationFrame(finaleFrames.get(canvas) ?? 0);
  const scale = Math.min(2, devicePixelRatio || 1), width = canvas.parentElement.clientWidth, height = canvas.parentElement.clientHeight;
  canvas.width = width * scale; canvas.height = height * scale; canvas.hidden = false;
  const ctx = canvas.getContext('2d');
  ctx.setTransform(scale, 0, 0, scale, 0, 0);
  const rand = (a, b) => a + Math.random() * (b - a);
  const pick = list => list[Math.floor(Math.random() * list.length)];
  const tint = (shift, light = 62, sat = 92) => `hsl(${(hue + shift + 360) % 360} ${sat}% ${light}%)`;
  const GOLD = ['hsl(46 96% 66%)', 'hsl(40 100% 74%)', 'hsl(50 100% 86%)'];
  const bits = [];
  let length = 2300;
  const burst = (x, y, count, speed, delay = 0) => { for (let i = 0; i < count; i++) { const angle = rand(0, Math.PI * 2), v = rand(speed * 0.4, speed); bits.push({ x, y, vx: Math.cos(angle) * v, vy: Math.sin(angle) * v, g: 0.06, size: rand(2, 4), color: tint(rand(-40, 60), rand(58, 78)), life: rand(0.7, 1.1), delay, shape: 'dot', trail: true }); } };
  if (kind === 'focus') {                 // three rings open from the middle, one per task, then a ring of light flies outward
    const cx = width / 2, cy = height * 0.4, reach = Math.hypot(width, height) * 0.62;
    for (let i = 0; i < 3; i++) bits.push({ shape: 'ring', x: cx, y: cy, reach: reach * (0.55 + i * 0.22), width: 10 - i * 2.5, life: 1.25, delay: i * 0.16, color: i === 1 ? 'hsl(46 95% 70%)' : tint(i * 22, 70) });
    for (let i = 0; i < 48; i++) { const angle = (i / 48) * Math.PI * 2, v = rand(5.5, 8.5); bits.push({ x: cx, y: cy, vx: Math.cos(angle) * v, vy: Math.sin(angle) * v, g: 0.02, size: rand(2, 3.6), color: i % 3 ? tint(rand(-30, 30), rand(66, 82)) : 'hsl(46 95% 74%)', life: rand(0.9, 1.4), delay: 0.42, shape: 'dot', trail: true }); }
  }
  else if (kind === 'fireworks') { burst(width * 0.3, height * 0.32, 46, 6); burst(width * 0.72, height * 0.24, 46, 6, 0.28); burst(width * 0.5, height * 0.45, 60, 7, 0.56); }
  else if (kind === 'sweep') {            // a band of glitter brushes across, left to right, behind the swept list
    length = 1300;
    const y = height * 0.42;
    for (let i = 0; i < 46; i++) { const t = i / 46; bits.push({ shape: 'sparkle', x: t * width + rand(-12, 12), y: y + rand(-70, 70), vx: rand(0.6, 1.6), vy: rand(-1.4, -0.3), g: 0.01, size: rand(3, 7.5), color: i % 3 ? GOLD[i % 3] : tint(rand(-20, 20), 80), life: rand(0.55, 0.85), delay: t * 0.38, spin: rand(-0.08, 0.08), turn: rand(0, 1) }); }
  }
  else if (kind === 'balloons') {        // glossy balloons float up on wobbling strings; the high ones pop into confetti
    length = 3200;
    const colours = ['hsl(352 90% 60%)', 'hsl(330 90% 70%)', 'hsl(205 92% 62%)', 'hsl(160 75% 52%)', 'hsl(270 85% 68%)', 'hsl(18 95% 62%)', GOLD[0], tint(0, 64, 90)];
    for (let i = 0; i < 15; i++) {
      const size = rand(22, 34), x = rand(size, width - size), pops = i % 3 === 0;
      bits.push({ shape: 'balloon', x, y: height + size * 2 + rand(0, 140), vx: 0, vy: -rand(3.4, 5.2), g: 0, size, color: pick(colours), life: pops ? rand(1.3, 1.7) : 3.1, delay: rand(0, 0.7), sway: rand(0, 6), pops });
    }
  }
  else if (kind === 'petals') {          // a gust of petals tumbling across the screen
    length = 3300;
    const colours = [tint(0, 84, 80), tint(-25, 88, 75), 'hsl(340 82% 88%)', 'hsl(350 90% 80%)', 'hsl(10 95% 86%)', 'hsl(50 100% 92%)'];
    for (let i = 0; i < 70; i++) bits.push({ shape: 'petal', x: rand(-width * 0.6, width * 0.4), y: rand(-height * 0.4, height * 0.5), vx: rand(2.4, 4.6), vy: rand(0.8, 2.2), g: 0.004, size: rand(7, 13), color: pick(colours), life: rand(2.4, 3.1), delay: rand(0, 0.8), spin: rand(0.03, 0.09), turn: rand(0, 6), flip: rand(0, 6), sway: rand(0, 6) });
  }
  else if (kind === 'poppers') {         // two party poppers fire curling streamers and confetti in from the bottom corners
    length = 3000;
    for (const side of [0, 1]) {
      const x = side ? width + 6 : -6, y = height * 0.86, dir = side ? -1 : 1, delay = side * 0.14;
      for (let i = 0; i < 9; i++) { const a = rand(0.95, 1.35), v = rand(13, 19); bits.push({ shape: 'ribbon', x, y, vx: Math.cos(a) * v * dir, vy: -Math.sin(a) * v, g: 0.32, drag: 0.972, width: rand(5, 8), color: i % 3 === 2 ? GOLD[0] : tint(rand(-60, 160), rand(58, 70)), life: rand(1.9, 2.5), delay, curl: rand(0.18, 0.32) * (Math.random() < 0.5 ? -1 : 1), sway: rand(0, 6), points: [] }); }
      for (let i = 0; i < 55; i++) { const a = rand(0.8, 1.45), v = rand(9, 20); bits.push({ shape: 'card', x, y, vx: Math.cos(a) * v * dir, vy: -Math.sin(a) * v, g: 0.3, drag: 0.975, size: rand(5, 9), color: i % 4 ? tint(i * 47, rand(58, 74)) : GOLD[i % 3], life: rand(1.7, 2.6), delay: delay + rand(0, 0.08), spin: rand(-0.35, 0.35), turn: rand(0, 6) }); }
      bits.push({ shape: 'flash', x: side ? width : 0, y, size: 120, color: 'hsl(48 100% 80%)', life: 0.35, delay });
    }
  }
  else if (kind === 'stars') {           // shooting stars streak across the sky and leave twinkles behind
    length = 3000;
    for (let i = 0; i < 8; i++) {
      const y = rand(-40, height * 0.35), v = rand(13, 18), a = rand(0.38, 0.62);
      bits.push({ shape: 'meteor', x: rand(-width * 0.5, width * 0.45), y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, g: 0, size: rand(2.2, 3.4), color: i % 2 ? GOLD[2] : tint(rand(-30, 30), 82), life: rand(0.9, 1.25), delay: i * 0.17 + rand(0, 0.08), points: [] });
    }
    for (let i = 0; i < 40; i++) bits.push({ shape: 'sparkle', x: rand(0, width), y: rand(0, height * 0.7), vx: 0, vy: 0, g: 0, size: rand(2.5, 6.5), color: i % 3 ? GOLD[2] : tint(rand(-30, 30), 84), life: rand(0.8, 1.4), delay: rand(0.5, 1.6), spin: rand(-0.05, 0.05), turn: 0, twinkle: true });
  }
  else if (kind === 'supernova') {       // a flash, two shockwaves, slow rays of light, and glitter spiralling out
    length = 3200;
    const cx = width / 2, cy = height * 0.42, reach = Math.hypot(width, height) * 0.7;
    bits.push({ shape: 'flash', x: cx, y: cy, size: Math.min(width, height) * 0.6, color: 'hsl(48 100% 88%)', life: 0.7, delay: 0.05 });
    bits.push({ shape: 'rays', x: cx, y: cy, size: reach, color: tint(0, 78), life: 2.2, delay: 0.05, count: 14 });
    for (let i = 0; i < 2; i++) bits.push({ shape: 'ring', x: cx, y: cy, reach: reach * (0.7 + i * 0.3), width: 14 - i * 6, life: 1.3, delay: 0.08 + i * 0.22, color: i ? tint(30, 72) : 'hsl(46 100% 76%)' });
    for (let i = 0; i < 120; i++) { const a = rand(0, Math.PI * 2), v = rand(2.5, 9.5); bits.push({ shape: i % 4 ? 'dot' : 'sparkle', x: cx, y: cy, vx: Math.cos(a) * v, vy: Math.sin(a) * v, g: 0.025, swirl: 0.018, size: i % 4 ? rand(1.4, 3.2) : rand(4, 8), color: i % 3 ? tint(rand(-50, 50), rand(66, 84)) : pick(GOLD), life: rand(1.2, 2.3), delay: rand(0.08, 0.3), trail: true, spin: 0.05, turn: 0 }); }
  }
  else { for (let i = 0; i < 96; i++) bits.push({ x: width / 2 + rand(-40, 40), y: height * 0.34, vx: rand(-7, 7), vy: rand(-12, -3), g: 0.28, size: rand(6, 11), color: tint(i * 37, rand(58, 74)), life: rand(1.1, 1.7), delay: rand(0, 0.12), shape: 'card', spin: rand(-0.3, 0.3), turn: rand(0, 6) }); }
  const sparkle = (size, glow) => {       // a four-pointed star
    ctx.beginPath();
    for (let k = 0; k < 8; k++) { const r = k % 2 ? size * 0.28 : size; const a = (k / 8) * Math.PI * 2; ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r); }
    ctx.closePath(); ctx.fill();
    if (glow) { ctx.globalAlpha *= 0.35; ctx.beginPath(); ctx.arc(0, 0, size * 0.9, 0, Math.PI * 2); ctx.fill(); }
  };
  const start = performance.now();
  let last = start;
  const frame = now => {
    const t = (now - start) / 1000, step = Math.min(2.5, (now - last) / 16.7);
    last = now;
    ctx.clearRect(0, 0, width, height);
    for (const b of bits) {
      const age = t - (b.delay || 0);
      if (age < 0 || age > b.life) continue;
      const fade = Math.min(1, (b.life - age) / (b.life * 0.4));
      ctx.globalAlpha = fade;
      ctx.fillStyle = ctx.strokeStyle = b.color;
      if (b.shape === 'ring') {
        const p = age / b.life, eased = 1 - (1 - p) ** 3;
        ctx.globalAlpha = (1 - p) * 0.9; ctx.lineWidth = b.width * (1 - p * 0.6);
        ctx.beginPath(); ctx.arc(b.x, b.y, 12 + b.reach * eased, 0, Math.PI * 2); ctx.stroke();
        continue;
      }
      if (b.shape === 'flash') {
        const p = age / b.life, glow = ctx.createRadialGradient(b.x, b.y, 0, b.x, b.y, b.size * (0.6 + p));
        glow.addColorStop(0, b.color); glow.addColorStop(1, 'hsla(48, 100%, 80%, 0)');
        ctx.globalAlpha = (1 - p) ** 2; ctx.fillStyle = glow; ctx.fillRect(0, 0, width, height);
        continue;
      }
      if (b.shape === 'rays') {
        const p = age / b.life;
        ctx.save(); ctx.translate(b.x, b.y); ctx.rotate(age * 0.35); ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = Math.sin(Math.PI * Math.min(1, p * 1.4)) * 0.15;
        for (let k = 0; k < b.count; k++) { ctx.rotate((Math.PI * 2) / b.count); ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(b.size, -b.size * 0.06); ctx.lineTo(b.size, b.size * 0.06); ctx.closePath(); ctx.fill(); }
        ctx.restore();
        continue;
      }
      if (b.drag) { b.vx *= b.drag ** step; b.vy *= b.drag ** step; }
      if (b.swirl) { const vx = b.vx; b.vx -= b.vy * b.swirl * step; b.vy += vx * b.swirl * step; }
      b.vy += b.g * step; b.x += b.vx * step; b.y += b.vy * step; if (b.turn != null) b.turn += (b.spin || 0) * step;
      if (b.trail) { b.vx *= 0.985; b.vy *= 0.985; }
      if (b.shape === 'ribbon' || b.shape === 'meteor') {
        b.points.push(b.x, b.y);
        if (b.points.length > (b.shape === 'meteor' ? 28 : 36)) b.points.splice(0, 2);
        if (b.shape === 'ribbon') {           // a streamer: its tail follows the head, curling as it slows
          b.vx += Math.sin(age * 9 + b.sway) * b.curl * step;
          ctx.lineWidth = b.width; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
          ctx.beginPath(); for (let k = 0; k < b.points.length; k += 2) ctx.lineTo(b.points[k], b.points[k + 1]); ctx.stroke();
        } else {                             // a shooting star: a fading tail and a bright head
          ctx.save(); ctx.globalCompositeOperation = 'lighter';
          const n = b.points.length / 2;
          for (let k = 1; k < n; k++) { ctx.globalAlpha = fade * (k / n) * 0.8; ctx.lineWidth = b.size * (k / n) * 1.4; ctx.beginPath(); ctx.moveTo(b.points[k * 2 - 2], b.points[k * 2 - 1]); ctx.lineTo(b.points[k * 2], b.points[k * 2 + 1]); ctx.stroke(); }
          ctx.globalAlpha = fade; ctx.translate(b.x, b.y); ctx.fillStyle = '#fff'; sparkle(b.size * 2.6, true);
          ctx.restore();
        }
        continue;
      }
      ctx.save(); ctx.translate(b.x, b.y);
      if (b.shape === 'card') { ctx.rotate(b.turn); ctx.scale(1, Math.cos(b.turn * 1.7)); ctx.fillRect(-b.size / 2, -b.size / 3, b.size, b.size * 0.66); }
      else if (b.shape === 'sparkle') { if (b.twinkle) ctx.globalAlpha = fade * (0.55 + 0.45 * Math.sin(age * 14)); ctx.rotate(b.turn); ctx.globalCompositeOperation = 'lighter'; sparkle(b.size, true); }
      else if (b.shape === 'petal') {
        ctx.translate(Math.sin(age * 2.2 + b.sway) * 10, 0); ctx.rotate(b.turn); ctx.scale(1, Math.cos(age * 3 + b.flip));
        ctx.beginPath(); ctx.moveTo(0, -b.size); ctx.bezierCurveTo(b.size * 0.75, -b.size * 0.55, b.size * 0.6, b.size * 0.6, 0, b.size); ctx.bezierCurveTo(-b.size * 0.6, b.size * 0.6, -b.size * 0.75, -b.size * 0.55, 0, -b.size); ctx.fill();
        ctx.globalAlpha = fade * 0.35; ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.ellipse(-b.size * 0.15, -b.size * 0.3, b.size * 0.16, b.size * 0.4, 0.3, 0, Math.PI * 2); ctx.fill();
      }
      else if (b.shape === 'balloon') {
        const s = b.size, wobble = Math.sin(age * 2.4 + b.sway) * 0.12;
        b.x += Math.sin(age * 1.6 + b.sway) * 0.5 * step;
        const popping = b.pops && b.life - age < 0.12;
        if (popping && !b.popped) { b.popped = true; for (let k = 0; k < 18; k++) { const a = rand(0, Math.PI * 2), v = rand(2, 6); bits.push({ shape: 'card', x: b.x, y: b.y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 1, g: 0.2, size: rand(4, 7), color: k % 3 ? b.color : GOLD[0], life: rand(0.7, 1.1), delay: t, spin: rand(-0.3, 0.3), turn: rand(0, 6) }); } }
        ctx.rotate(wobble);
        ctx.globalAlpha = Math.min(1, fade * 1.4) * 0.6; ctx.strokeStyle = 'hsla(0, 0%, 100%, 0.7)'; ctx.lineWidth = 1.2;
        ctx.beginPath(); ctx.moveTo(0, s * 1.2); ctx.bezierCurveTo(s * 0.35, s * 1.8, -s * 0.35, s * 2.4, Math.sin(age * 3 + b.sway) * s * 0.3, s * 3); ctx.stroke();
        ctx.globalAlpha = Math.min(1, fade * 1.4);
        const body = ctx.createRadialGradient(-s * 0.35, -s * 0.45, s * 0.1, 0, 0, s * 1.25);
        body.addColorStop(0, 'hsla(0, 0%, 100%, 0.95)'); body.addColorStop(0.22, b.color); body.addColorStop(1, b.color);
        ctx.fillStyle = body;
        ctx.beginPath(); ctx.ellipse(0, 0, s * 0.86, s * 1.05, 0, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = b.color; ctx.beginPath(); ctx.moveTo(0, s * 1.0); ctx.lineTo(s * 0.16, s * 1.22); ctx.lineTo(-s * 0.16, s * 1.22); ctx.closePath(); ctx.fill();
      }
      else { ctx.globalCompositeOperation = 'lighter'; ctx.beginPath(); ctx.arc(0, 0, b.size, 0, Math.PI * 2); ctx.fill(); ctx.globalAlpha = fade * 0.3; ctx.beginPath(); ctx.arc(0, 0, b.size * 2.4, 0, Math.PI * 2); ctx.fill(); }
      ctx.restore();
    }
    ctx.globalAlpha = 1;
    if (now - start < length) finaleFrames.set(canvas, requestAnimationFrame(frame));
    else { ctx.clearRect(0, 0, width, height); canvas.hidden = true; }
  };
  finaleFrames.set(canvas, requestAnimationFrame(frame));
}

/* ---------- steps: two or three small things under one task ---------- */
function toggleSteps(taskId, { open, from = 0, focusNew = false } = {}) {
  const list = current();
  const task = list.tasks.find(t => t.id === taskId && !t.done);
  if (!task) return;
  const want = open ?? expandedId !== taskId;
  expandedId = want ? taskId : null;
  sound.play(want ? 'spread' : 'tick');
  const room = stepsOf(task).length < STEP_MAX;
  // Opening an empty set goes straight to typing the first step; otherwise the keyboard stays down.
  render({ focus: want && room && (focusNew || !stepsOf(task).length) ? 'sn:' + taskId : want || stepsOf(task).length ? 'k:' + taskId : 't:' + taskId });
  const row = content.querySelector(`.row[data-id="${CSS.escape(taskId)}"]`);
  if (!row) return;
  // Opened by a swipe: the card carries on from where the finger left it.
  if (from && !calm.matches) row.querySelector('.card')?.animate([{ transform: `translateX(${from}px)` }, { transform: 'translateX(0)' }], { duration: 320, easing: 'cubic-bezier(0.16, 1, 0.3, 1)' });
  if (want) row.scrollIntoView({ block: 'nearest', behavior: calm.matches ? 'auto' : 'smooth' });
  announce(want ? (stepsOf(task).length ? `Steps shown, ${stepsOf(task).filter(s => s.done).length} of ${stepsOf(task).length} done.` : 'Steps open. Type the first step.') : 'Steps hidden.');
}
const stepPlace = node => ({ list: current(), taskId: node.closest('.row')?.dataset.id, stepId: node.closest('.step')?.dataset.step });
// Stores what is typed in a step field. Returns true when something changed.
function commitStepText(input) {
  const { list, taskId, stepId } = stepPlace(input);
  const task = list.tasks.find(t => t.id === taskId);
  if (!task) return false;
  const text = input.value.trim();
  if (input.classList.contains('step-new')) {
    if (!text) return false;
    input.value = '';
    return act({ type: 'add_step', listId: list.id, itemId: taskId, id: crypto.randomUUID(), text });
  }
  const step = stepsOf(task).find(s => s.id === stepId);
  if (!step || text === step.text) return false;
  return act(text ? { type: 'update_step', listId: list.id, itemId: taskId, stepId, text } : { type: 'delete_step', listId: list.id, itemId: taskId, stepId });
}
function tickStep(box) {
  const { list, taskId, stepId } = stepPlace(box);
  const step = stepsOf(list.tasks.find(t => t.id === taskId) ?? {}).find(s => s.id === stepId);
  if (!step || !act({ type: 'update_step', listId: list.id, itemId: taskId, stepId, done: box.checked })) { render({ flip: false }); return; }
  sound.play(box.checked ? 'step' : 'undone'); if (box.checked) buzz(8);
  announce((box.checked ? 'Step done: ' : 'Step reopened: ') + step.text);
  render({ flip: false, focus: 'sc:' + stepId });
}
function removeStep(row) {
  const { list, taskId, stepId } = stepPlace(row);
  if (!act({ type: 'delete_step', listId: list.id, itemId: taskId, stepId })) return;
  sound.play('delete');
  render({ focus: 'sn:' + taskId });
  announce('Step removed.');
}
function stepKey(event, taskId) {
  const input = event.target, isNew = input.classList.contains('step-new');
  if (event.key === 'Enter') {
    event.preventDefault();
    if (isNew && !input.value.trim()) { toggleSteps(taskId, { open: false }); return; }
    if (commitStepText(input) && isNew) { sound.play('add'); buzz(6); }
    const task = current().tasks.find(t => t.id === taskId);
    render({ flip: false, focus: task && stepsOf(task).length < STEP_MAX ? 'sn:' + taskId : 'k:' + taskId });
  } else if (event.key === 'Escape') {
    event.preventDefault();
    input.value = isNew ? '' : (stepsOf(current().tasks.find(t => t.id === taskId) ?? {}).find(s => s.id === input.closest('.step')?.dataset.step)?.text ?? '');
    toggleSteps(taskId, { open: false });
  }
}
// Leaving a step field keeps what was typed.
content.addEventListener('focusout', event => {
  if (!event.target.matches?.('.step-text')) return;
  if (commitStepText(event.target)) afterPointer(() => render({ flip: false }));
});

/* ---------- smart paste: a note becomes tasks, after you have looked at the split ---------- */
const pasteDialog = $('paste-dialog');
function splitNote(text, mode) {
  const tidy = line => line.replace(/^\s*(?:(?:[-*•–—]\s*)?\[[ xX]?\]|[-*•–—]|\d+[.)])\s+/, '').trim();
  let parts;
  if (mode === 'sentences') parts = (text.replace(/\s*\n+\s*/g, ' ').match(/[^.!?]+[.!?]*/g) ?? []).map(part => part.replace(/[.\s]+$/, ''));
  else if (mode === 'commas') parts = text.split(/[,;\n]+/);
  else parts = text.split(/\r?\n/);
  return parts.map(tidy).filter(Boolean).slice(0, 100).map(part => part.slice(0, 2000));
}
function guessSplit(text) {
  const body = text.trim();
  if (/\n/.test(body)) return 'lines';
  if ((body.match(/[.!?](?:\s|$)/g) ?? []).length >= 2) return 'sentences';
  return /[,;]/.test(body) ? 'commas' : 'lines';
}
function pasteRow(text) {
  const li = el('li');
  const input = el('input', 'field'); input.type = 'text'; input.value = text; input.maxLength = 2000;
  input.setAttribute('enterkeyhint', 'next');
  const join = el('button', 'paste-join'); join.type = 'button'; join.title = 'Join with the task above'; join.append(icon('i-up'));
  const remove = el('button', 'paste-x'); remove.type = 'button'; remove.title = 'Remove'; remove.append(icon('i-close'));
  li.append(input, join, remove);
  return li;
}
function syncPaste() {
  const rows = [...$('paste-items').children];
  rows.forEach((li, i) => {
    const [input, join, remove] = li.children;
    input.setAttribute('aria-label', `Task ${i + 1}`);
    join.disabled = i === 0;
    join.setAttribute('aria-label', `Join task ${i + 1} with the task above`);
    remove.setAttribute('aria-label', `Remove task ${i + 1}`);
  });
  const count = rows.filter(li => li.firstChild.value.trim()).length;
  $('paste-count').textContent = count ? `${plural(count, 'task')} for “${current().name}”` : 'Nothing to add yet';
  $('paste-add').textContent = count ? `Add ${plural(count, 'task')}` : 'Add';
  $('paste-add').disabled = !count;
  $('paste-error').textContent = '';
}
function splitPaste() {
  const mode = pasteDialog.querySelector('input[name="paste-mode"]:checked')?.value ?? 'lines';
  $('paste-items').replaceChildren(...splitNote($('paste-source').value, mode).map(pasteRow));
  syncPaste();
}
function openPaste(text = '') {
  if (editingId) finishEdit({ refocus: false });
  tint(pasteDialog, current()?.color);
  $('paste-source').value = text.slice(0, 20000);
  $('paste-' + guessSplit(text)).checked = true;
  splitPaste();
  openSheet(pasteDialog);
  if (text.trim()) $('paste-add').focus(); else $('paste-source').focus();
}
$('paste-source').addEventListener('input', splitPaste);
$('paste-mode').addEventListener('change', () => { sound.play('tick'); splitPaste(); });
$('paste-items').addEventListener('input', syncPaste);
$('paste-items').addEventListener('click', event => {
  const li = event.target.closest('li');
  if (!li) return;
  const next = li.nextElementSibling ?? li.previousElementSibling;
  if (event.target.closest('.paste-x')) { li.remove(); sound.play('tick'); }
  else if (event.target.closest('.paste-join') && li.previousElementSibling) {
    const above = li.previousElementSibling.firstChild;
    above.value = `${above.value.trim()} ${li.firstChild.value.trim()}`.trim().slice(0, 2000);
    li.remove(); sound.play('tick');
  } else return;
  syncPaste();
  (next?.isConnected ? next.firstChild : $('paste-more')).focus();
});
$('paste-items').addEventListener('keydown', event => {
  if (event.key !== 'Enter' || !event.target.matches('input')) return;
  event.preventDefault();                                        // Enter moves down the list; it never adds by surprise
  const next = event.target.closest('li').nextElementSibling;
  (next ? next.firstChild : $('paste-add')).focus();
});
$('paste-more').addEventListener('click', () => {
  if ($('paste-items').children.length >= 100) { $('paste-error').textContent = 'One hundred at a time is the limit.'; return; }
  const li = pasteRow('');
  $('paste-items').append(li);
  syncPaste();
  li.firstChild.focus();
});
$('paste-form').addEventListener('submit', event => {
  event.preventDefault();
  const list = current();
  const lines = [...$('paste-items').children].map(li => li.firstChild.value.trim()).filter(Boolean);
  if (!lines.length) { $('paste-error').textContent = 'Nothing to add yet.'; return; }
  const ops = [...lines].reverse().map(line => ({ type: 'add_item', listId: list.id, id: crypto.randomUUID(), text: line.slice(0, 2000), top: true }));
  try { act(ops, { toast: `Added ${plural(lines.length, 'thought')}`, undo: true, throws: true }); }
  catch (error) { $('paste-error').textContent = error.message; render(); return; }
  pasteDialog.close();
  sound.play('add'); buzz(8);
  render();
  scroller.scrollTop = 0;
});
$('paste-open').addEventListener('click', () => { listDialog.close(); openPaste(''); });

/* ---------- touch: swipe up to the top edge, release to see all lists ----------
   One deliberate gesture: the finger starts in the lower part of the screen and travels all the way
   to the top edge. Only then does "Release to view all lists" show; letting go there goes back.
   Moving back down before letting go cancels. The listeners only watch (they are passive and never
   stop anything), so scrolling, pull-to-add and the task swipes behave exactly as they always have. */
const releaseHint = $('release-hint');
let rise = null;
const topInset = () => Math.max(0, (parseFloat(getComputedStyle($('list-bar')).paddingTop) || 12) - 12);      // the status bar / island
function armRise(armed) {
  if (!rise || rise.armed === armed) return;
  rise.armed = armed; rise.since = performance.now();
  listPane.classList.toggle('release-armed', armed);
  releaseHint.hidden = !armed;
  if (armed) { buzz(8); sound.play('tick'); announce('Release to view all lists.'); }
}
function dropRise() { if (rise) { armRise(false); rise = null; } }
listPane.addEventListener('touchstart', event => {
  dropRise();
  if (event.touches.length !== 1 || wide.matches || view !== 'list' || (gesture && gesture !== 'push') || navBusy || editingId || draft || document.querySelector('dialog[open]')) return;
  const touch = event.touches[0];
  if (touch.clientY < innerHeight * 0.4 || event.target.closest('.dock, input, textarea')) return;
  rise = { x: touch.clientX, y: touch.clientY, armed: false, since: 0, edge: topInset() + 34 };
}, { passive: true });
listPane.addEventListener('touchmove', event => {
  if (!rise) return;
  if (event.touches.length !== 1 || (gesture && gesture !== 'push')) { dropRise(); return; }       // a second finger, or a reorder / swipe / pull took over
  const touch = event.touches[0];
  if (!rise.armed) { if (touch.clientY <= rise.edge && Math.abs(touch.clientX - rise.x) < (rise.y - touch.clientY) * 0.6) armRise(true); }
  else if (touch.clientY > rise.edge + 44) armRise(false);                 // came back down: cancelled (going up again re-arms)
}, { passive: true });
for (const type of ['touchend', 'touchcancel']) {
  listPane.addEventListener(type, event => {
    if (!rise) return;
    const go = event.type === 'touchend' && rise.armed && performance.now() - rise.since >= 80;   // the hint was really on screen
    dropRise();
    if (!go) return;
    suppressClick(listPane);
    sound.play('back');
    showHome({ fold: true });
  });
}

/* ---------- focus: choose three tasks, see only those ---------- */
const focusPick = $('focus-pick-dialog'), stage = $('focus-dialog');
const FOCUS_SIZE = 3;
let picking = [];                 // while choosing: [{ listId, taskId }]
function taskAt(ref) {
  const list = state.lists.find(l => l.id === ref.listId);
  const task = list?.tasks.find(t => t.id === ref.taskId);
  return task ? { list, task } : null;
}
// The running session, minus any task that no longer exists (deleted here or on another device).
function focusSession() {
  const items = Array.isArray(prefs.focus?.items) ? prefs.focus.items.filter(taskAt) : [];
  return items.length ? { ...prefs.focus, items } : null;
}
function renderFocusPick() {
  const here = current();
  const groups = [here, ...state.lists.filter(l => l !== here)].map(list => ({ list, tasks: list.tasks.filter(t => !t.done) })).filter(group => group.tasks.length);
  const total = groups.reduce((n, group) => n + group.tasks.length, 0);
  const need = Math.min(FOCUS_SIZE, total);
  picking = picking.filter(ref => { const found = taskAt(ref); return found && !found.task.done; });
  const full = picking.length >= need;
  const groupEl = ({ list, tasks }) => {
    const section = el('section', 'pick-group hue'); tint(section, list?.color);
    const stack = el('div', 'stack');
    for (const task of tasks) {
      const label = el('label', 'choice');
      const box = el('input'); box.type = 'checkbox'; box.dataset.list = list.id; box.dataset.task = task.id;
      box.checked = picking.some(ref => ref.taskId === task.id);
      box.disabled = full && !box.checked;
      label.append(box, el('span', '', task.text));
      stack.append(label);
    }
    section.append(el('h3', '', list.name), stack);
    return section;
  };
  const box = $('focus-pick-list');
  const openBefore = box.querySelector('details')?.open ?? false;
  const nodes = [];
  if (groups[0]?.list === here) nodes.push(groupEl(groups[0]));
  const others = groups.filter(group => group.list !== here);
  if (others.length) {
    const more = el('details'); more.open = openBefore || groups[0]?.list !== here || picking.some(ref => ref.listId !== here.id);
    more.append(el('summary', '', `From other lists (${others.reduce((n, group) => n + group.tasks.length, 0)})`), ...others.map(groupEl));
    nodes.push(more);
  }
  box.replaceChildren(...nodes);
  $('focus-pick-title').textContent = need === 3 ? 'Choose three' : need === 2 ? 'Choose two' : 'Choose one';
  $('focus-pick-note').textContent = full ? 'That is the set. Start when you are ready.'
    : `${picking.length} of ${need} chosen. Everything else stays out of sight until these are done.`;
  $('focus-start').disabled = !full;
}
$('focus-pick-list').addEventListener('change', event => {
  const box = event.target.closest('input[type="checkbox"]');
  if (!box) return;
  const scroll = focusPick.querySelector('.sheet-body').scrollTop;
  if (box.checked) picking.push({ listId: box.dataset.list, taskId: box.dataset.task });
  else picking = picking.filter(ref => ref.taskId !== box.dataset.task);
  sound.play('tick');
  renderFocusPick();
  focusPick.querySelector('.sheet-body').scrollTop = scroll;
  focusPick.querySelector(`input[data-task="${CSS.escape(box.dataset.task)}"]`)?.focus({ preventScroll: true });
});
function openFocusPick() {
  if (!state.lists.some(list => list.tasks.some(t => !t.done))) { sound.play('nope'); showToast('Nothing open to focus on. Add a task first.'); return; }
  // starred tasks are offered first: already chosen, the current list's before the others
  const here = current();
  picking = [here, ...state.lists.filter(l => l !== here)].flatMap(list => list.tasks.filter(t => !t.done && t.star).map(t => ({ listId: list.id, taskId: t.id }))).slice(0, FOCUS_SIZE);
  tint(focusPick, current()?.color);
  renderFocusPick();
  openSheet(focusPick);
  focusPick.querySelector('.sheet-body').scrollTop = 0;
}
$('focus-open').addEventListener('click', () => {
  if (editingId) finishEdit({ refocus: false });
  if (focusSession()) openStage(); else openFocusPick();
});
$('focus-start').addEventListener('click', () => {
  if (!picking.length) return;
  prefs.focus = { items: picking.map(ref => ({ ...ref })), celebrated: false };
  savePrefs();
  if (!account) store.save(state);         // sample lists that were never changed get stored now, so the session can find its tasks again
  focusPick.close();
  openStage({ fresh: true });
});
const FOCUS_TITLES = { open: ['Just this one', 'Just these two', 'Just these three'], done: ['Done.', 'Both done.', 'Three for three.'] };
function renderStage() {
  const session = focusSession();
  if (!session) { prefs.focus = null; savePrefs(); if (stage.open) stage.close(); return; }
  const entries = session.items.map(taskAt);
  const doneCount = entries.filter(entry => entry.task.done).length, total = entries.length;
  const finished = doneCount === total && !!session.celebrated;
  stage.classList.toggle('finished', finished);
  tint(stage, (entries.find(entry => !entry.task.done)?.list ?? entries[0].list)?.color);
  $('focus-kicker').textContent = finished ? 'Focus complete' : 'Focus';
  $('focus-title').textContent = FOCUS_TITLES[finished ? 'done' : 'open'][total - 1];
  const pips = entries.map((entry, i) => { const pip = el('i'); if (i < doneCount) pip.className = 'on'; return pip; });
  $('focus-progress').replaceChildren(...pips, el('span', '', `${doneCount} of ${total} done`));
  $('focus-cards').replaceChildren(...entries.map(({ list, task }, i) => {
    const li = el('li', 'focus-card hue'); tint(li, list?.color); li.style.setProperty('--i', String(i));
    li.dataset.list = list.id; li.dataset.task = task.id;
    if (task.done) li.dataset.done = '';
    const label = el('label', 'check');
    const box = el('input'); box.type = 'checkbox'; box.checked = task.done; box.disabled = finished; box.dataset.fk = 'f:' + task.id;
    box.setAttribute('aria-label', (task.done ? 'Reopen: ' : 'Done: ') + task.text);
    label.append(box);
    const words = el('div'); const steps = stepsOf(task);
    words.append(el('b', '', task.text), el('small', '', (list.icon ? list.icon + ' ' : '') + list.name + (steps.length ? ` · ${steps.filter(s => s.done).length}/${steps.length} steps` : '')));
    li.append(label, words);
    return li;
  }));
  $('focus-done-text').hidden = !finished;
  $('focus-done-text').textContent = total === 1 ? 'The one thing you picked is finished.' : `All ${total === 2 ? 'two' : 'three'} of the things you picked are finished.`;
  $('focus-end').hidden = $('focus-hide').hidden = finished;
  $('focus-again').hidden = !finished;
}
function openStage({ fresh = false } = {}) {
  renderStage();
  if (!focusSession() || stage.open) return;
  syncViewport();
  stage.showModal();
  sound.play(fresh ? 'pick' : 'open');
  $('focus-title').focus({ preventScroll: true });
  render({ flip: false, focus: 'none' });                    // the dock shows that a session is running
}
function endFocus() {
  prefs.focus = null; savePrefs();
  if (stage.open) stage.close();
}
function celebrateFocus(total) {
  sound.play('focus'); buzz(30);
  runFinale('focus', hueOf(current()), $('focus-canvas'));
  announce(`${FOCUS_TITLES.done[total - 1]} Every task you picked is finished.`);
  $('focus-again').focus({ preventScroll: true });
}
$('focus-cards').addEventListener('click', event => {       // the whole card is the target, not just the circle
  const card = event.target.closest('.focus-card');
  if (!card || event.target.closest('.check')) return;
  const box = card.querySelector('input');
  if (!box.disabled) box.click();
});
$('focus-cards').addEventListener('change', event => {
  const box = event.target.closest('input');
  const card = box?.closest('.focus-card');
  if (!card) return;
  setDone(card.dataset.task, box.checked, null, { listId: card.dataset.list, staged: true });
  const session = focusSession();
  if (!session) { endFocus(); return; }
  const allDone = session.items.every(ref => taskAt(ref).task.done);
  if (allDone && !session.celebrated) { prefs.focus = { ...prefs.focus, celebrated: true }; savePrefs(); }
  renderStage();
  if (allDone && !session.celebrated) celebrateFocus(session.items.length);
  else stage.querySelector(`[data-fk="f:${CSS.escape(card.dataset.task)}"]`)?.focus({ preventScroll: true });
});
$('focus-end').addEventListener('click', () => { sound.play('close'); endFocus(); });
$('focus-hide').addEventListener('click', () => { sound.play('close'); stage.close(); });
$('focus-again').addEventListener('click', () => { sound.play('close'); endFocus(); });
stage.addEventListener('close', () => {
  if (focusSession()?.celebrated) { prefs.focus = null; savePrefs(); }
  $('focus-canvas').hidden = true;
  render({ flip: false, focus: 'none' });
  const cheer = pendingCheers.pop();                         // a list cleared from in here gets its own moment now
  pendingCheers.length = 0;
  if (cheer) celebrate(cheer.list, cheer.reward);
});

/* ---------- assistant suggestions: shown one by one, applied only when approved ---------- */
const tidyDialog = $('tidy-dialog');
let tidyUndo = null;              // { text, snapshot } for the change just approved, while Undo is still on offer
function renderTidyNotice() {
  const count = proposalsOf(state).length;
  $('tidy-open').hidden = !count || searching();
  $('tidy-count').textContent = `${plural(count, 'suggestion')} from your assistant`;
}
const clip = (text, max = 90) => (text.length > max ? text.slice(0, max) + '…' : text);
function tidyCard(proposal) {
  const list = state.lists.find(l => l.id === proposal.listId);
  const fits = !!list && proposalFits(state, proposal);
  const li = el('li', 'tidy-card hue'); li.dataset.id = proposal.id;
  if (list) tint(li, list?.color);
  const merge = proposal.kind === 'merge';
  li.append(el('h3', '', merge ? 'Merge duplicates' : 'New order'), el('p', 'where', list ? list.name : 'A list that is no longer here'));
  if (proposal.reason) li.append(el('p', 'why', proposal.reason));
  if (fits) {
    const change = el('dl', 'tidy-change');
    const textOf = id => list.tasks.find(t => t.id === id)?.text ?? '';
    if (merge) {
      const kept = textOf(proposal.keepId);
      change.append(el('dt', '', 'Keep'));
      if (proposal.text && proposal.text !== kept) change.append(el('dd', 'gone', clip(kept)), el('dt', '', 'Reworded as'), el('dd', '', clip(proposal.text)));
      else change.append(el('dd', '', clip(kept)));
      change.append(el('dt', '', 'Move to Recently deleted'), ...proposal.removeIds.map(id => el('dd', 'gone', clip(textOf(id)))));
    } else {
      const open = list.tasks.filter(t => !t.done);
      const named = proposal.order.map(id => open.find(t => t.id === id)).filter(Boolean);
      const after = [...named, ...open.filter(t => !named.includes(t))];
      const column = (tasks, compare) => {
        const ol = el('ol');
        tasks.slice(0, 12).forEach((task, i) => { const item = el('li', compare && compare[i] !== task ? 'moved' : '', clip(task.text, 60)); ol.append(item); });
        if (tasks.length > 12) ol.append(el('li', '', `and ${tasks.length - 12} more`));
        const dd = el('dd'); dd.append(ol); return dd;
      };
      change.append(el('dt', '', 'Now'), column(open), el('dt', '', 'Suggested'), column(after, open));
    }
    li.append(change);
  } else li.append(el('p', 'note stale', 'The list has changed since this was suggested, so it can no longer be applied.'));
  const actions = el('div', 'dialog-actions');
  const no = el('button', 'quiet-btn tidy-no', 'Dismiss'); no.type = 'button';
  no.setAttribute('aria-label', `Dismiss: ${merge ? 'merge duplicates' : 'new order'} in ${list?.name ?? 'a missing list'}`);
  actions.append(el('span', 'spacer'), no);
  if (fits) {
    const yes = el('button', 'solid-btn tidy-yes', 'Approve'); yes.type = 'button';
    yes.setAttribute('aria-label', `Approve: ${merge ? 'merge duplicates' : 'new order'} in ${list.name}`);
    actions.append(yes);
  }
  li.append(actions);
  return li;
}
function renderTidy() {
  const proposals = proposalsOf(state);
  if (tidyUndo && undoSnapshot !== tidyUndo.snapshot) tidyUndo = null;
  const note = $('tidy-note');
  note.textContent = proposals.length
    ? 'Your assistant suggested these. Each one shows exactly what would change. Nothing happens until you approve it.'
    : 'No suggestions waiting. Ask your connected assistant to tidy a list and its ideas appear here.';
  if (tidyUndo) {
    const undoIt = el('button', 'link-btn', 'Undo'); undoIt.type = 'button'; undoIt.id = 'tidy-undo';
    undoIt.addEventListener('click', () => { undo(); });
    note.replaceChildren(`${tidyUndo.text} `, undoIt);
  }
  $('tidy-list').replaceChildren(...proposals.map(tidyCard));
  $('tidy-dismiss-all').hidden = proposals.length < 2;
  renderTidyNotice();
}
$('tidy-open').addEventListener('click', () => { tidyUndo = null; renderTidy(); openSheet(tidyDialog); });
$('tidy-list').addEventListener('click', event => {
  const card = event.target.closest('.tidy-card');
  const proposal = proposalsOf(state).find(p => p.id === card?.dataset.id);
  if (!proposal) return;
  const accept = !!event.target.closest('.tidy-yes');
  if (!accept && !event.target.closest('.tidy-no')) return;
  const listName = state.lists.find(l => l.id === proposal.listId)?.name ?? 'the list';
  const text = proposal.kind === 'merge' ? `Merged in “${listName}”. The duplicates are in Recently deleted.` : `Reordered “${listName}”.`;
  if (!act({ type: 'resolve_proposal', proposalId: proposal.id, accept }, accept ? { toast: text, undo: true } : {})) return;
  sound.play(accept ? 'move' : 'tick');
  tidyUndo = accept ? { text, snapshot: undoSnapshot } : null;
  render();
  renderTidy();
  announce(accept ? text : 'Dismissed.');
  ($('tidy-list').querySelector('button') ?? tidyDialog.querySelector('.sheet-foot .solid-btn')).focus();
});
$('tidy-dismiss-all').addEventListener('click', () => {
  const ops = proposalsOf(state).map(p => ({ type: 'resolve_proposal', proposalId: p.id, accept: false }));
  if (!ops.length || !act(ops)) return;
  tidyUndo = null;
  sound.play('tick');
  render(); renderTidy();
  announce('All suggestions dismissed.');
});

/* ---------- sharing one list with one person ---------- */
let shareLink = null;             // { listId, url } just after an invitation was made; the code is never shown again
const signedIn = () => !!account && !sync.isSignedOut();
function renderShare() {
  const list = current(), shared = list.shared;
  const invite = $('share-invite'), end = $('share-end');
  let note = '', inviteText = '', endText = '';
  if (!signedIn()) note = server ? 'Sign in (Settings, then Account) to share this list with one other person. Your other lists always stay private.'
    : 'Sharing needs an account, and this copy runs without a server.';
  else if (isGuest(list)) { note = `${shared.with} shares this list with you. You can both add, edit, complete, reorder and delete its tasks. Only ${shared.with} can rename or delete the list. None of your other lists are visible to them.`; endText = 'Leave this list'; }
  else if (shared?.with) { note = `Shared with ${shared.with}. You can both add, edit, complete, reorder and delete its tasks. They cannot see any of your other lists.`; endText = 'Stop sharing'; }
  else if (shared?.pending) { note = 'An invitation is waiting to be used. If the link was lost, make a new one; the old one then stops working.'; inviteText = 'New invitation link'; endText = 'Cancel invitation'; }
  else { note = 'Invite one person to this list. They will see and change this list only; every other list stays private.'; inviteText = 'Invite someone'; }
  $('share-note').textContent = note;
  invite.textContent = inviteText; invite.hidden = !inviteText;
  end.textContent = endText; end.hidden = !endText; delete end.dataset.sure;
  const showLink = shareLink?.listId === list.id && !!shared?.pending;
  $('share-link').hidden = !showLink;
  if (showLink) $('share-url').textContent = shareLink.url;
}
$('share-invite').addEventListener('click', async () => {
  const list = current(), status = $('share-status');
  status.textContent = 'Making an invitation…';
  try {
    await sync.flush();                                        // a list made a moment ago must reach the account first
    const result = await api('POST', '/api/shares', { listId: list.id }, asHeld());
    if (!result.ok) { status.textContent = result.data?.error ?? 'That did not work. Try again.'; return; }
    shareLink = { listId: list.id, url: `${location.origin}${location.pathname}#join-${result.data.code}` };
    status.textContent = `Send this link to one person. It works once and lasts ${result.data.days} days. It is shown only now.`;
    await sync.pull();
    renderShare();
    $('share-copy').focus();
  } catch { status.textContent = 'Could not reach the server. Check the connection and try again.'; }
});
$('share-copy').addEventListener('click', async () => {
  try { await navigator.clipboard.writeText($('share-url').textContent); $('share-status').textContent = 'Invitation link copied.'; }
  catch { $('share-status').textContent = 'Copy was blocked. Select the link and copy it by hand.'; }
});
$('share-end').addEventListener('click', async () => {
  const end = $('share-end'), list = current(), guest = isGuest(list);
  if (!end.dataset.sure) {                                     // ask once, in place
    end.dataset.sure = '1';
    end.textContent = guest ? 'Leave? Tap again to confirm' : 'Sure? Tap again to confirm';
    setTimeout(() => { if (end.dataset.sure) renderShare(); }, 5000);
    return;
  }
  try {
    await sync.flush();
    const result = await api('DELETE', '/api/shares/' + encodeURIComponent(list.id), undefined, asHeld());
    if (!result.ok) { $('share-status').textContent = result.data?.error ?? 'That did not work. Try again.'; return; }
    shareLink = null;
    await sync.pull();
    if (guest) { listDialog.close(); showHome(); showToast(`You left “${list.name}”.`); return; }
    $('share-status').textContent = 'Sharing has ended. The list and its tasks stay with you.';
    renderShare();
  } catch { $('share-status').textContent = 'Could not reach the server. Check the connection and try again.'; }
});
$('pin-toggle').addEventListener('click', () => {
  const on = prefs.pinnedId !== activeId;
  prefs.pinnedId = on ? activeId : null;
  savePrefs();
  if (!account) store.save(state);         // as above: the pinned list must still be there, under the same id, next time
  $('pin-toggle').setAttribute('aria-checked', String(on));
  sound.play('tick');
});

/* ---------- joining a list someone shared (an invitation link ends in #join-…) ---------- */
const joinDialog = $('join-dialog');
let joinCode = null, joinInfo = null, joinNew = true;
function renderJoin() {
  const known = signedIn();
  $('join-text').textContent = joinInfo
    ? `${joinInfo.from} invited you to the list “${joinInfo.listName}”. You will both be able to add, edit and complete its tasks. Nothing else of yours, or of theirs, is shared.`
    : 'Checking the invitation…';
  $('join-account').hidden = !joinInfo || known;
  $('join-submit').hidden = !joinInfo;
  $('join-submit').textContent = known ? `Join as ${account.username}` : joinNew ? 'Create account and join' : 'Sign in and join';
  $('join-toggle').textContent = joinNew ? 'I already have an account' : 'I need an account';
  $('join-hint').textContent = joinNew ? 'Choose a username and a password of at least 12 characters. The account is for this app only.' : '';
  $('join-password').autocomplete = joinNew ? 'new-password' : 'current-password';
}
async function openJoin(code) {
  joinCode = code; joinInfo = null; joinNew = true;
  $('join-error').textContent = '';
  renderJoin();
  openSheet(joinDialog);
  try {
    const result = await api('GET', '/api/invites/' + encodeURIComponent(code));
    if (!result.ok) { $('join-text').textContent = result.data?.error ?? 'That invitation is not valid any more. Ask for a new one.'; return; }
    joinInfo = result.data;
    renderJoin();
    if (signedIn()) $('join-submit').focus(); else $('join-name').focus();
  } catch { $('join-text').textContent = 'Could not reach the server. Check the connection and open the link again.'; }
}
$('join-toggle').addEventListener('click', () => { joinNew = !joinNew; $('join-error').textContent = ''; renderJoin(); });
$('join-form').addEventListener('submit', async event => {
  event.preventDefault();
  const error = $('join-error'), submit = $('join-submit');
  error.textContent = ''; submit.disabled = true;
  try {
    let listId = null, recoveryCode = null;
    if (!signedIn()) {
      const stuck = accountTools.blocks($('join-name').value);
      if (stuck) { error.textContent = stuck; return; }
      const body = { username: $('join-name').value, password: $('join-password').value, ...(joinNew ? { inviteCode: joinCode } : {}) };
      const result = await api('POST', joinNew ? '/api/signup' : '/api/login', body);
      if (!result.ok) { error.textContent = result.data?.error ?? 'That did not work. Try again.'; return; }
      $('join-password').value = '';
      if (account && account.username !== result.data.user.username) sync.stop({ forget: true });
      listId = result.data.joined ?? null;
      recoveryCode = result.data.recoveryCode;
      if (!(await enterAccount(result.data.user.username, { offerMove: false }))) { error.textContent = 'Signed in, but your lists could not be loaded. Check the connection and try again.'; return; }
    }
    if (!listId) {
      const result = await api('POST', '/api/shares/accept', { code: joinCode }, asHeld());
      if (!result.ok) { error.textContent = result.data?.error ?? 'That did not work. Try again.'; renderJoin(); return; }
      listId = result.data.listId;
      await sync.pull();
      state = sync.current();
    }
    joinDialog.close();
    sound.play('done');
    render({ flip: false });
    if (state.lists.some(l => l.id === listId)) { openList(listId, { replace: true }); showToast(`Joined “${current().name}”.`); }
    accountTools.showCode(recoveryCode);                       // an account made through the invitation gets its recovery code too
  } catch { error.textContent = 'Could not reach the server. Check the connection and try again.'; }
  finally { submit.disabled = false; }
});

/* ---------- home-screen shortcuts (long-press the installed app's icon, where the phone supports it) ---------- */
function runShortcut(kind) {
  if (kind === 'add') {
    const list = state.lists.find(l => /^brain\s*dump$/i.test(l.name.trim()) && !isGuest(l)) ?? state.lists[0];
    openList(list.id, { replace: true });
    openQuickAdd(list.id);
  } else if (kind === 'pinned') {
    const list = state.lists.find(l => l.id === prefs.pinnedId);
    if (list) openList(list.id, { replace: true });
    else { showHome({ focus: false }); showToast('No pinned list yet. Open a list, then List options, to pin one.'); }
  }
}

/* ---------- home dock ---------- */
$('home-add').addEventListener('click', () => openListDialog('new'));
$('home-search').addEventListener('click', () => { $('home-scroll').scrollTo({ top: 0, behavior: calm.matches ? 'auto' : 'smooth' }); searchText.focus({ preventScroll: true }); });

/* ---------- toast + keyboard ---------- */
$('toast-undo').addEventListener('click', undo);
document.addEventListener('keydown', event => {
  if (document.querySelector('dialog[open]')) return;
  const typing = event.target.matches?.('input:not([type="checkbox"]), textarea');
  if ((event.ctrlKey || event.metaKey) && !event.shiftKey && event.key.toLowerCase() === 'z') {
    if (undoSnapshot && !(typing && event.target.value)) { event.preventDefault(); undo(); }
    return;
  }
  if (typing || event.ctrlKey || event.metaKey || event.altKey) return;
  if (event.key === 'n' || event.key === '/') {
    event.preventDefault();
    if (view !== 'list') openList(activeId);
    focusCapture();
  } else if (event.key === '[') stepList(-1);
  else if (event.key === ']') stepList(1);
});

/* ---------- start ---------- */
store.watch(incoming => {
  if (account || editingId) return;            // local mode only; do not pull the rug from under an open edit
  state = incoming;
  if (!state.lists.some(l => l.id === activeId)) activeId = state.lists[0].id;
  render({ flip: false });
});
addEventListener('hashchange', route);
wide.addEventListener('change', applyView);

applyView();
render({ flip: false });
renderSyncLine();
const STANDALONE = false;      // the single-file preview build flips this: no server, no offline shell
if (account) sync.begin(account.username);   // start from the device copy at once, even with no connection
const sessionReady = STANDALONE ? Promise.resolve() : checkSession();
if (!STANDALONE && 'serviceWorker' in navigator && (location.protocol === 'https:' || ['localhost', '127.0.0.1'].includes(location.hostname))) {
  navigator.serviceWorker.register('sw.js').catch(() => { /* offline shell is optional */ });
}
if (location.hash) route(); else setHash('list-' + activeId, true);
// Opened from a home-screen shortcut: do what it says, then drop the marker from the address.
const fromReminder = new URLSearchParams(location.search);
if (fromReminder.get('task')) {
  try { history.replaceState(null, '', location.pathname + location.hash); } catch { /* harmless */ }
  sessionReady.then(() => openFromReminder(fromReminder.get('list'), fromReminder.get('task')));
}
accountTools.start(sessionReady);
const shortcut = new URLSearchParams(location.search).get('shortcut');
if (shortcut) {
  try { history.replaceState(null, '', location.pathname + location.hash); } catch { /* some hosts refuse; harmless */ }
  runShortcut(shortcut);
}
// The preview has no assistant behind it, so it carries one sample pair of suggestions to try the review sheet with.
if (STANDALONE && !prefs.demoTidy && !account) {
  prefs.demoTidy = true; savePrefs();
  const list = state.lists.find(l => l.tasks.filter(t => !t.done).length >= 3);
  if (list && !proposalsOf(state).length) {
    const open = list.tasks.filter(t => !t.done);
    const twin = { type: 'add_item', listId: list.id, id: crypto.randomUUID(), text: open[1].text.toLowerCase() + ' again' };
    try {
      act([twin,
        { type: 'add_proposal', proposal: { id: crypto.randomUUID(), kind: 'merge', listId: list.id, keepId: open[1].id, removeIds: [twin.id], reason: 'These two look like the same task.' } },
        { type: 'add_proposal', proposal: { id: crypto.randomUUID(), kind: 'reorder', listId: list.id, order: [open[open.length - 1].id, ...open.slice(0, -1).map(t => t.id)], reason: 'Sample suggestion: the quickest one first.' } }], { throws: true });
      render({ flip: false });
    } catch { /* the sample is optional */ }
  }
}
if (loaded.problem) showToast('Saved lists could not be read. Showing samples; the old data was set aside, not erased.');
