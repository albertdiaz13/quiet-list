import { COLORS, STORAGE_KEY, TRASH_DAYS, STEP_MAX, applyOp, validate, sample, trashOf, clearedOf, sweptOf, cleanSweepsOf, stepsOf, proposalsOf, proposalFits, okIcon, dueOf, daysOf, localDay, streakOf, rhythmOf, parseWhen, nextDue } from './model.js';
import { createLocalStore, safeStorage } from './store.js';
import { createAccountSync, api } from './sync.js';
import { createAccountTools } from './account.js';
import { createSound, SOUND_PACKS } from './sound.js';
import { createHaptics } from './haptics.js';
import { cardWords, cardColours, cardImage, canShareFiles, shareOrSave } from './share-card.js';
import { readImport, planImport, matchFor, nameFromFile, stripMark, localDayFirst, ACCOUNT_BYTES_MAX } from './importers.js';
import { REWARD_LADDER, REWARD_KINDS, isUnlocked, rungOf, progressTo, earnedBetween, starsAt } from './rewards.js';
import { MOTION, afterMotion, riseIn, shownTransform, shownY, speedometer, rubberBand, rollText, writeCount, growClip } from './motion.js';
import { welcome, WELCOME, example } from './model.js';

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
// A colour that is already there is not written again: a redraw must not restyle everything under the node.
const tint = (node, color) => {
  const [, l, c, h, h2] = colourOf(color), style = node.style;
  if (style.getPropertyValue('--h') === String(h) && style.getPropertyValue('--cl') === String(l) && style.getPropertyValue('--cc') === String(c)) return;
  style.setProperty('--h', h); style.setProperty('--h2', h2);
  style.setProperty('--cl', l); style.setProperty('--cc', c);
};
const UI_KEY = 'quiet-list-ui';
const LOOK_KEY = 'quiet-list-look';        // the look last on screen, for boot.js
const SVG = 'http://www.w3.org/2000/svg';

const storage = safeStorage();
const store = createLocalStore(storage);
const calm = matchMedia('(prefers-reduced-motion: reduce)');
const wide = matchMedia('(min-width: 900px)');
const STANDALONE = false;      // the single-file preview build flips this: no server, no offline shell

// A first run: this device has kept nothing of the app's yet (no lists, settings, look or account). Read before
// anything is written, since starting writes the look.
const firstRun = ![STORAGE_KEY, UI_KEY, LOOK_KEY, 'quiet-list-account'].some(key => storage.getItem(key) != null);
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
if (typeof prefs !== 'object' || Array.isArray(prefs)) prefs = {};       // a damaged value (a bare word or number) must not stop the app starting: it writes to prefs as it starts
// The first run opens in "Start here" (model.js), one real list that teaches by doing, not in the sample lists (the
// single-file preview keeps those; Settings → About → Replay the welcome works everywhere). Until it is changed it is
// not stored, as the sample lists were not, so the next launch plants it again from the ids kept in `prefs.welcome`.
if (!resumed && !STANDALONE && (firstRun || (welcomeIds() && !localListsExist()))) {
  state = plantWelcome(firstRun ? null : welcomeIds());
  try { storage.setItem(UI_KEY, JSON.stringify(prefs)); } catch { /* preference only */ }
}
// Per-device preferences: sound is on unless Quiet mode switched it off (stored as `sound: false`), in the chosen pack; dark is the default look.
const sound = createSound({ enabled: prefs.sound !== false, pack: prefs.sounds });
// Haptics are on unless switched off here (stored as `haptics: false`); Quiet mode leaves them alone.
const haptics = createHaptics({ enabled: prefs.haptics !== false });
const phoneIsLight = matchMedia('(prefers-color-scheme: light)');
const THEMES = [['jewel', 'Jewel'], ['noir', 'Velvet Noir'], ['neon', 'Neon Arcade'], ['aurora', 'Aurora'], ['deepsea', 'Deep Sea'], ['blossom', 'Blossom'], ['moonstone', 'Moonstone'], ['gilt', 'Black Gold'], ['sunset', 'Sunset Lacquer'], ['light', 'Light'], ['auto', 'Match phone']];
const SIZES = ['s', 'm', 'l', 'xl'];
const CARD_STYLES = [['list', 'List colour'], ['candy', 'Candy'], ['ocean', 'Ocean glass'], ['sunset', 'Sunset'], ['mint', 'Mint'], ['neon', 'Midnight neon'], ['paper', 'Paper']];
const cardChoice = () => (CARD_STYLES.some(([id]) => id === prefs.cards) ? prefs.cards : 'list');
const themeChoice = () => (prefs.theme === 'dark' ? 'jewel' : THEMES.some(([id]) => id === prefs.theme) ? prefs.theme : 'jewel');
// Surfaces: solid, or frosted glass at a chosen transparency (10 to 100).
const glassLevel = () => Math.max(10, Math.min(100, Number.isFinite(prefs.glass) ? prefs.glass : 55));
let trying = null;             // a theme on show for a few seconds from the Rewards sheet: { theme, timer }, or a whole look from Settings (with cards, surface, look); nothing is chosen by it
function applyTheme() {
  const choice = trying?.theme ?? themeChoice(), root = document.documentElement;
  root.dataset.theme = choice === 'auto' ? (phoneIsLight.matches ? 'light' : 'jewel') : choice;
  root.dataset.size = SIZES.includes(prefs.size) ? prefs.size : 'm';
  root.dataset.cards = trying?.cards ?? cardChoice();
  const glass = (trying?.surface ?? prefs.surface) === 'glass';
  root.dataset.surface = glass ? 'glass' : 'solid';
  root.style.setProperty('--glass', glass ? String(glassLevel() / 100) : '0');
  rememberLook();
}
// What the page looks like right now, kept for the next launch: boot.js puts it back before anything is drawn.
// (Not while a theme is on preview from Rewards: a reload then starts in the theme that is chosen.)
function rememberLook(room, top = room) {
  if (trying) return;
  const root = document.documentElement, style = root.style;
  let look = {};
  try { look = JSON.parse(storage.getItem(LOOK_KEY)) || {}; } catch { look = {}; }
  Object.assign(look, { theme: root.dataset.theme, auto: themeChoice() === 'auto', size: root.dataset.size, cards: root.dataset.cards, surface: root.dataset.surface, glass: style.getPropertyValue('--glass') });
  if (style.getPropertyValue('--h')) look.tint = ['--cl', '--cc', '--h', '--h2'].map(name => style.getPropertyValue(name));
  if (room) {
    look.room = room;
    look.rooms = { ...(look.rooms && typeof look.rooms === 'object' ? look.rooms : {}), [root.dataset.theme]: room };     // (one for each look: Match phone moves between two)
    look.top = top;                    // the status bar's colour as it was left (the app reopens on the same screen)
  }
  try { storage.setItem(LOOK_KEY, JSON.stringify(look)); } catch { /* cosmetic only */ }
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
// Runs once what has just been changed is on the screen: for work that would otherwise hold back the frame that answers a touch.
const afterPaint = run => requestAnimationFrame(() => requestAnimationFrame(run));
let unsettled = false;                     // a move has landed and left the room's colour and reach for later (settle)
// Counts are written one way everywhere ("1,234"), and always in the app's own language: left to the phone, an Arabic
// or Bengali phone would write ٥ (which reads as 0) beside a Latin "3-day streak", and writeCount rolls only 0-9.
const fmt = n => n.toLocaleString('en-US');
const plural = (n, word) => `${fmt(n)} ${word}${n === 1 ? '' : 's'}`;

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
// "No": something was asked for that cannot be done. One low double note, and (where a phone can) a double knock.
function refuse() { sound.play('nope'); haptics.play('warn'); }
function announce(message) {
  const live = $('live');
  live.textContent = '';
  requestAnimationFrame(() => { live.textContent = message; });
}
function countText(list) {
  const open = list.tasks.filter(t => !t.done).length, done = list.tasks.length - open;
  return summary(list) + (done && open ? ` · ${fmt(done)} done` : '');
}
// A brand-new list greets you with one of these; which one is fixed per list, so it does not flicker.
const FRESH_WORDS = [
  ['A fresh page', 'What is rattling around in there? Put the first thought down.'],
  ['Wide open', 'Nothing to do yet, which is the nice part. Add one task.'],
  ['Ready when you are', 'Start small. One thought is plenty.'],
  ['Room to think', 'Empty on purpose. Fill it at your own pace.'],
  ['Clean slate', 'Type above, or pull down, and let it land here.'],
  ['First things first', 'Whatever is loudest in your head goes here.'],
];
// A list with nothing open is in one of three states. Everything done: sweeping is the next thing to do, and it says
// so. Swept clean (its done tasks are in Recently deleted): all quiet. Never used: a greeting.
const touchFirst = matchMedia('(pointer: coarse)');
const sweptClean = list => !list.tasks.length && trashOf(state).some(entry => entry.kind === 'task' && entry.listId === list.id && entry.task.done);
const emptyKind = list => (list.tasks.length ? 'done' : sweptClean(list) ? 'quiet' : 'fresh');
function emptyWords(list) {
  if (list.tasks.length) return ['All done', touchFirst.matches ? 'Pull up to sweep clean' : 'Press Sweep clean'];
  if (sweptClean(list)) return ['All quiet', isStartHere(list) ? 'That is the whole trick: finish, then sweep.' : 'Swept clean. Nothing is waiting here.'];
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
function fillMeta(node, list, text, { roll = false, delay = 0 } = {}) {
  let line = node.querySelector(':scope > .count-words');
  if (!line) { line = el('span', 'count-words'); node.replaceChildren(line); }
  writeCount(line, text, { roll, delay });
  const words = sharedWords(list);
  if (node.dataset.shared === words) return;
  node.dataset.shared = words;
  while (line.nextSibling) line.nextSibling.remove();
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
// Dates are worded by formatters made once and kept: each toLocaleDateString call makes a new one (about 60µs, and
// a few milliseconds for the first of a session, which once fell on the tap that opens the date sheet).
const dateFormats = new Map();
function wordDate(date, options) {
  const key = JSON.stringify(options);
  let format = dateFormats.get(key);
  if (!format) dateFormats.set(key, format = new Intl.DateTimeFormat(undefined, options));
  return format.format(date);
}
function dueLabel(due, now = new Date()) {
  const today = localDay(now);
  const [y, m, d] = due.date.split('-').map(Number), date = new Date(y, m - 1, d);
  let day = due.date === today ? 'Today' : due.date === addDays(today, 1) ? 'Tomorrow' : due.date === addDays(today, -1) ? 'Yesterday'
    : due.date > today && due.date <= addDays(today, 6) ? wordDate(date, { weekday: 'short' })
    : wordDate(date, { day: 'numeric', month: 'short', ...(y !== now.getFullYear() ? { year: 'numeric' } : {}) });
  if (due.time) day += ' ' + wordDate(new Date(dueAt(due)), { hour: 'numeric', minute: '2-digit' });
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
  if (open) return `${fmt(open)} open`;
  return list.tasks.length ? 'All done' : sweptClean(list) ? 'All quiet' : 'Empty';
}
function savePrefs() {
  try { storage.setItem(UI_KEY, JSON.stringify({ ...prefs, activeId, doneOpen })); } catch { /* preference only */ }
}

/* ---------- saving, undo, toast ---------- */
// Signed out, another tab of this browser may have saved since this one last drew (its storage event is late, or
// was set aside during an edit). A change goes onto that newer copy, so it never overwrites what the other tab did.
function takeNewer() {
  const newer = store.newer();
  if (!newer) return;
  state = newer;
  if (!state.lists.some(l => l.id === activeId)) activeId = state.lists[0].id;
  // the change itself may redraw only what it touched (an edit swaps one row): the rest follows once it has
  setTimeout(() => { if (!editingId && !account) { recheckRewards(); render({ flip: false }); } });
}
// Stores the lists as they stand without a change (sample lists never touched are stored, so what refers to them by
// id finds them again), on top of whatever another tab saved meanwhile, never over it.
function keepLocal() { if (!account) { takeNewer(); store.save(state); } }
function snapshot() { return { state: structuredClone(state), activeId, mark: account ? sync.mark() : store.mark() }; }

// Applies one or more changes, saves them, and optionally offers Undo.
// Returns false if the model refused; with { throws: true } the refusal is thrown instead.
function act(ops, { toast: message, undo: offerUndo = false, throws = false, toastDelay = 0 } = {}) {
  ops = [].concat(ops);
  if (!account) takeNewer();
  const before = offerUndo ? snapshot() : null;
  const applied = [];
  let failure = null;
  for (const op of ops) {
    try { applyOp(state, op); applied.push(op); } catch (error) { failure = error; break; }
  }
  let saved = true;
  if (applied.length) { if (account) sync.record(applied); else saved = store.save(state, applied); }
  if (failure) { if (throws) throw failure; announce(failure.message); return false; }
  if (!saved) showToast('Could not save in this browser. Download a backup before closing.');
  else if (message) showToast(message, before, { delay: toastDelay });
  return true;
}
// Something small that comes and goes (the toast, the release hint). It arrives by a transition and
// leaves by one, so either can be turned round part-way and nothing ever blinks out. `data-off` is its away
// state (stylesheet); `hidden` follows once it has left.
function showSoft(node) {
  clearTimeout(node.leaving);
  node.hidden = false;
  node.removeAttribute('data-off');
}
function hideSoft(node, { quick = false } = {}) {
  if (node.hidden || node.hasAttribute('data-off')) return;
  node.setAttribute('data-off', quick ? 'quick' : '');
  clearTimeout(node.leaving);
  node.leaving = setTimeout(() => { node.hidden = true; node.removeAttribute('data-off'); }, calm.matches ? 130 : quick ? MOTION.press + 10 : MOTION.quick + 20);
}
// `delay`: ms to wait before it shows (a sheet is still leaving over the place it lands).
function showToast(message, before = null, { delay = 0 } = {}) {
  settle();                                    // the toast wears the room's colour
  const words = $('toast-text'), up = !toast.hidden && !toast.hasAttribute('data-off');
  if (up && !calm.matches) {
    // already there: the pill stays and gives a small nudge, so a second delete is seen to own it (and its Undo)
    // now; its words cross-fade only if they change
    if (words.textContent !== message) words.animate([{ opacity: 0 }, { opacity: 1 }], { duration: MOTION.press });
    toast.nudge?.cancel();
    toast.nudge = toast.animate([{ transform: 'translate(-50%, 0) scale(1.03)' }, { transform: 'translate(-50%, 0) scale(1)' }], { duration: MOTION.quick, easing: MOTION.out });
  }
  words.textContent = message;
  $('toast-undo').hidden = !before;
  undoSnapshot = before;
  sync.hold(!!before);
  showSoft(toast);
  if (!up && delay && !calm.matches) for (const arriving of toast.getAnimations()) arriving.effect.updateTiming({ delay, fill: 'backwards' });
  clearTimeout(toastTimer);
  const tick = () => {
    if (toast.matches(':hover, :focus-within')) toastTimer = setTimeout(tick, 2000);
    else hideToast();
  };
  toastTimer = setTimeout(tick, 7000);
}
function hideToast({ quick = false } = {}) {
  clearTimeout(toastTimer);
  const hadFocus = toast.contains(document.activeElement);
  hideSoft(toast, { quick });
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
  else {
    // this tab's document as it was, with what other tabs of the browser changed since then played over it
    const others = store.othersSince(undoSnapshot.mark);
    if (!others) {
      // another tab replaced the lists or emptied Recently deleted since: putting this copy back would undo that too
      hideToast({ quick: true });
      takeNewer();
      showToast('Not undone: the lists were changed in another tab.');
      return;
    }
    store.forget(undoSnapshot.mark);
    state = undoSnapshot.state;
    for (const op of others) { try { applyOp(state, op); } catch { /* it no longer applies here */ } }
    saved = store.save(state);
  }
  activeId = state.lists.some(l => l.id === wanted) ? wanted : state.lists[0].id;
  editingId = null;
  hideToast({ quick: true });
  sound.play('undo');
  if (!saved) showToast('Could not save in this browser. Download a backup before closing.');
  takeBackRewards();
  render({ from: -32 });                       // what comes back comes back from the side it left by
  refreshOpenSheets();
  announce('Restored.');
}

/* ---------- rendering ---------- */
// On a phone one screen is on show at a time, and only that one is drawn in the frame that answers a touch.
const homeOnShow = () => wide.matches || view === 'home';
const listOnShow = () => wide.matches || view === 'list';
// What glides when the screen is redrawn: on a list its rows, the Done line and the empty note; on the Lists
// screen the tiles and what sits around them. A screen that is not on show is never measured.
function gliders() {
  const nodes = [];
  if (listOnShow()) nodes.push(...content.querySelectorAll('.row'), $('done-wrap'), $('empty'));
  if (homeOnShow()) nodes.push($('due-open'), ...listsEl.children, $('new-list'), $('sync-line').parentElement);
  return nodes.filter(node => !node.hidden);
}
const gliderKey = node => node.dataset.id ?? '#' + (node.id || node.className);
function measure() {
  const seen = new Map();
  for (const node of gliders()) seen.set(gliderKey(node), { top: node.getBoundingClientRect().top, zone: node.parentElement, rank: seen.size });
  return seen;
}
// Everything that moved because of one change glides to its new place together. Read first, then write: every
// position is taken in one pass before any animation starts, so layout is worked out once however long the list.
//   delay: the others wait this long (a tick is being shown) before closing up
//   skip:  a row that is leaving as a copy: its real node does not also cross the list
//   lift:  the row the person moved: it travels on top of the ones it passes
//   from:  a row that was not there before comes in from this many px to the side (an Undo); otherwise it fades in
//   quick: a move made from the keyboard, where keys repeat
//   drop:  `lift` was carried and let go: it springs into its slot (the hand gave it momentum) and sets its lift down
const gliding = new Map();       // node -> its glide, while one is running
// Which side of the screen a position is a whole screen beyond, if any (-1 above, 1 below, 0 near enough to be seen).
const offView = top => (top < -innerHeight ? -1 : top > 2 * innerHeight ? 1 : 0);
function playFlip(before, { delay = 0, skip = null, lift = null, from = 0, quick = false, drop = false } = {}) {
  const nodes = gliders().filter(node => node.dataset.id !== skip || !node.classList.contains('row'));
  for (const glide of gliding.values()) glide.cancel();        // one still running starts again from where it is drawn (it was measured there)
  gliding.clear();
  const now = nodes.map(node => node.getBoundingClientRect());
  const wrapAt = nodes.indexOf($('done-wrap')), wrapWas = before.get('#done-wrap');
  const wrapBy = wrapAt >= 0 && wrapWas ? wrapWas.top - now[wrapAt].top : 0;
  // which rows changed their place among the others (a star, a reopen), as against being pushed along by one that did
  const stayed = nodes.filter(node => node.classList.contains('row') && before.has(gliderKey(node)));
  const order = stayed.map(gliderKey).sort((a, b) => before.get(a).rank - before.get(b).rank);
  const jumped = new Set(stayed.filter((node, i) => Math.abs(order.indexOf(gliderKey(node)) - i) >= 2));
  const arriving = [];
  nodes.forEach((node, i) => {
    const was = before.get(gliderKey(node)), row = node.classList.contains('row');
    if (node.classList.contains('entering')) return;
    if (!was) { if (row || node.classList.contains('tile-row') || node.id === 'due-open') arriving.push(node); return; }
    // rows inside Done ride on their section, which glides as a whole: only the difference is theirs to make up
    const dy = was.top - now[i].top - (node.parentElement === doneEl && Math.abs(wrapBy) > 1 ? wrapBy : 0);
    if (drop && node.dataset.id === lift) {
      node.classList.add('travelling');
      const land = node.animate([{ transform: `translateY(${dy}px)`, scale: 1.03 }, { transform: 'none', scale: 1 }], { duration: MOTION.snapFor, easing: MOTION.snap });
      gliding.set(node, land);
      afterMotion(land, () => { if (gliding.get(node) === land) { gliding.delete(node); node.classList.remove('travelling'); } });
      return;
    }
    if (Math.abs(dy) <= 1) return;
    if (offView(was.top) && offView(was.top) === offView(now[i].top)) return;         // never seen moving (on a long list, most rows)
    const far = row &&(was.zone !== node.parentElement || jumped.has(node) || node.dataset.id === lift);
    if (far && Math.abs(dy) > innerHeight) { arriving.push(node); return; }          // too far to follow: it appears where it now belongs
    const glide = node.animate([{ transform: `translateY(${dy}px)` }, { transform: 'none' }],
      { duration: quick ? 120 : far ? MOTION.move + Math.min(120, Math.abs(dy) / 4) : MOTION.move, delay, easing: MOTION.ease, fill: 'backwards' });
    gliding.set(node, glide);
    if (far) node.classList.add('travelling');
    afterMotion(glide, () => { if (gliding.get(node) === glide) { gliding.delete(node); node.classList.remove('travelling'); } });
  });
  appear(arriving, { delay, from });
}
// Rows that were not there a moment ago (an Undo, a restore, a change made on another device) arrive where they
// belong, one after another; an Undo brings its row back from the side it left by. Never with a sound.
function appear(rows, { delay = 0, from = 0 } = {}) {
  if (!rows.length || document.querySelector('.swept-away')) return;          // (not through a sweep that is still leaving)
  rows.forEach((row, i) => {
    if (calm.matches) { row.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 120 }); return; }
    // (a beat after the rows making room for it have started to move, so it never shows through them)
    row.animate([{ opacity: 0, transform: from ? `translateX(${from}px)` : 'scale(0.97)' }, { opacity: 1, transform: 'none' }],
      { duration: MOTION.move, delay: delay + 80 + Math.min(i, 7) * 40, easing: MOTION.out, fill: 'backwards' });
  });
}
// Grow and collapse (the edit tools, steps): the card whose height changed moves its lower edge in step with the
// rows gliding below it, so no row ever covers it and no bare gap opens between them.
const rowOf = taskId => content.querySelector(`.row[data-id="${CSS.escape(taskId)}"]`);
// A card that grew: it is shown opening from its old lower edge to its new one, and what it gained fades in a beat later.
function grewRow(taskId, was, gained = []) {
  const li = rowOf(taskId), card = li?.querySelector(':scope > .card');
  if (!card || was == null || calm.matches) return;
  growClip(card, li.offsetHeight - was);
  for (const part of gained) card.querySelector(part)?.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 120, delay: 40, easing: 'linear', fill: 'backwards' });
}
// A card about to become shorter: a copy of it as it is now is kept over the new one while its lower edge closes up
// with the rows, and hands over to the real card in the last part of the move. Call before the redraw; the function
// it returns is called with the row that took its place.
function shrinkingRow(li) {
  if (!li?.isConnected || calm.matches) return () => {};
  const from = li.getBoundingClientRect(), frame = app.getBoundingClientRect();
  const copy = li.cloneNode(true);
  copy.classList.add('row-copy');
  copy.classList.remove('entering', 'travelling');
  copy.removeAttribute('data-id');
  copy.inert = true; copy.setAttribute('aria-hidden', 'true');
  for (const node of copy.querySelectorAll('[data-fk], [id], [data-pressed]')) { node.removeAttribute('data-fk'); node.removeAttribute('id'); node.removeAttribute('data-pressed'); }
  Object.assign(copy.style, { position: 'absolute', left: `${from.left - frame.left}px`, top: `${from.top - frame.top}px`, width: `${from.width}px`, height: `${from.height}px` });
  return now => {
    if (!now?.isConnected) return;
    app.append(copy);
    const less = Math.max(0, from.height - now.offsetHeight), hand = { duration: MOTION.move, easing: MOTION.ease };
    afterMotion(copy.animate([{ clipPath: 'inset(0 0 0 0 round 16px)', opacity: 1 }, { opacity: 1, offset: 0.55 }, { clipPath: `inset(0 0 ${less}px 0 round 16px)`, opacity: 0 }], { ...hand, fill: 'forwards' }), () => copy.remove());
    now.querySelector(':scope > .card')?.animate([{ opacity: 0 }, { opacity: 0, offset: 0.55 }, { opacity: 1 }], hand);
  };
}
// Something that has gone from the screen leaves as a copy that fades and shrinks a little where it was
// (a deleted list's tile, the Today tile once nothing is due).
function leaveAsCopy(node) {
  if (!node?.isConnected || node.hidden || calm.matches) return;
  const from = node.getBoundingClientRect(), frame = app.getBoundingClientRect();
  if (!from.height) return;
  const copy = node.cloneNode(true);
  copy.inert = true; copy.setAttribute('aria-hidden', 'true'); copy.removeAttribute('id'); copy.removeAttribute('data-id');
  copy.classList.add('leaving-copy');
  Object.assign(copy.style, { position: 'absolute', left: `${from.left - frame.left}px`, top: `${from.top - frame.top}px`, width: `${from.width}px`, height: `${from.height}px`, margin: '0' });
  app.append(copy);
  afterMotion(copy.animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'scale(0.96)' }], { duration: MOTION.quick, easing: MOTION.out, fill: 'forwards' }), () => copy.remove());
}
// "No" to what was typed (a refused sign-in or list name): the field shakes, a few small swings that settle.
function shake(node) {
  if (calm.matches || !node) return;
  node.animate([{ transform: 'none' }, { transform: 'translateX(-6px)' }, { transform: 'translateX(5px)' }, { transform: 'translateX(-3px)' }, { transform: 'none' }], { duration: 240, easing: 'ease-out' });
}
// A field that has just taken something in gives a soft ring of the accent colour (re-startable: no class to re-add).
function ring(node) {
  if (calm.matches || !node) return;
  node.animate([{ boxShadow: '0 0 0 0 oklch(var(--accent-lc) var(--accent-h, var(--h)) / 0.55)' }, { boxShadow: '0 0 0 14px oklch(var(--accent-lc) var(--accent-h, var(--h)) / 0)' }], { duration: 450, easing: MOTION.out });
}
// Puts `nodes` into `parent` in this order, moving only what is out of place and dropping whatever else was there.
function arrange(parent, nodes) {
  const wanted = new Set(nodes);
  for (const child of [...parent.children]) if (!wanted.has(child)) child.remove();
  let at = parent.firstElementChild;
  for (const node of nodes) { if (at === node) at = at.nextElementSibling; else parent.insertBefore(node, at); }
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
    chip.setAttribute('aria-label', `${steps.length ? `${done} of ${plural(steps.length, 'step')} done` : 'Steps'}, ${task.text}`);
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
    area.setAttribute('aria-label', 'Edit task'); area.setAttribute('enterkeyhint', 'done');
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
// The composer becomes the task it holds: it closes up into the new row as the rows below glide back (the row is
// never shown arriving from nothing where the composer just stood). `leaving`: its list is being left (Back, another
// list), and the words typed are kept as the task, as an edit is kept: quietly, with no closing up drawn over the
// screen arriving, and no redraw (the list is redrawn as it goes).
function commitDraft({ keepFocus = true, leaving = false } = {}) {
  if (!draft) return;
  const field = content.querySelector('.draft-text'), text = field?.value ?? '';
  const { beforeId } = draft;
  draft = null;
  let id = null, hand = () => {};
  if (text.trim()) {
    const fresh = crypto.randomUUID(), closing = leaving ? null : shrinkingRow(field.closest('.row'));
    if (act({ type: 'add_item', listId: current().id, id: fresh, text, ...(beforeId ? { beforeId } : {}) }) && !leaving) { id = enteringId = fresh; hand = closing; sound.play('add'); }
  }
  if (leaving) return;
  render();
  if (keepFocus && id) placeFocus(content.querySelector(`[data-fk="t:${CSS.escape(id)}"]`));
  const row = id && rowOf(id);
  if (row) { row.classList.remove('entering'); hand(row); }    // (marked entering only so the redraw leaves its arrival to this)
}

// How much of a list is done, 0 to 100: the bar on its header.
const progressOf = list => (list.tasks.length ? Math.round(100 * list.tasks.filter(t => t.done).length / list.tasks.length) : 0);
// A row is kept from one redraw to the next: a task that reads the same is the same node afterwards. So nothing
// about it starts again (an entrance, a bell, a fade half-way), and a redraw costs what changed, not the list.
const rowCache = new Map();      // task id -> { sig, li }
function keptRow(task, index, openTasks) {
  const editing = editingId === task.id;
  const sig = JSON.stringify([task, task.due ? dueLabel(task.due) + dueState(task.due) : 0, expandedId === task.id,
    editing ? [index, openTasks.length, state.lists.filter(l => !isGuest(l)).length < 2 || isGuest(current())] : 0]);
  const kept = rowCache.get(task.id), li = kept?.li;
  if (kept?.sig === sig && !li.hasAttribute('data-swipe') && !li.classList.contains('dragging')) {
    li.classList.remove('entering');
    li.style.transform = '';                                   // (it may have been parted to make room for a drag)
    const box = li.querySelector(':scope > .card > .check input');
    if (box) box.checked = task.done;                          // a tick the model refused is taken back
    return li;
  }
  const fresh = rowEl(task, index, openTasks);
  rowCache.set(task.id, { sig, li: fresh });
  return fresh;
}
let paintedListId = null;        // the list the header is showing
function renderList({ landing = false } = {}) {
  const list = current();
  const openTasks = list.tasks.filter(t => !t.done);
  const doneTasks = list.tasks.filter(t => t.done);
  if (editingId && !openTasks.some(t => t.id === editingId)) editingId = null;
  if (expandedId && !openTasks.some(t => t.id === expandedId)) expandedId = null;

  const title = $('title'), bar = $('list-bar');
  const swapped = paintedListId !== list.id;        // another list: it appears as it is, nothing animates across from the last one
  paintedListId = list.id;
  listPane.classList.toggle('swap', swapped);
  if (swapped) rowCache.clear();
  if (renaming?.where !== 'title') title.textContent = list.name;
  title.classList.toggle('pop', !swapped && !!list.icon && title.dataset.icon !== list.icon);   // the icon pops only when it was just chosen
  title.dataset.icon = list.icon ?? '';
  title.classList.toggle('has-icon', !!list.icon);
  fillMeta($('count'), list, countText(list), { roll: !swapped && listOnShow(), delay: rollDelay });
  bar.style.setProperty('--p', String(progressOf(list)));
  $('focus-open').toggleAttribute('data-on', !!focusSession());
  $('focus-open').setAttribute('aria-label', focusSession() ? 'Back to your three tasks' : 'Focus on three tasks');

  const rows = openTasks.map((t, i) => keptRow(t, i, openTasks));
  if (draft) {
    draft.li ??= draftEl();
    const at = draft.beforeId ? rows.findIndex(li => li.dataset.id === draft.beforeId) : -1;
    rows.splice(at < 0 ? rows.length : at, 0, draft.li);
  }
  arrange(openEl, rows);
  openEl.hidden = !openTasks.length && !draft;
  arrange(doneEl, doneTasks.map(t => keptRow(t)));
  const live = new Set(list.tasks.map(t => t.id));
  for (const id of rowCache.keys()) if (!live.has(id)) rowCache.delete(id);

  $('empty').hidden = openTasks.length > 0 || !!draft;
  [$('empty-title').textContent, $('empty-text').textContent] = emptyWords(list);
  const rest = emptyKind(list);
  if ($('empty').dataset.kind !== rest) { $('empty').dataset.kind = rest; $('empty').classList.remove('settle', 'unsettled'); $('empty-art').replaceChildren(emptyArt(rest)); }
  welcomeRest(list);

  $('done-wrap').hidden = !doneTasks.length;
  const toggle = $('done-toggle');
  if (writeCount(toggle, `${fmt(doneTasks.length)} done`, { roll: !swapped && listOnShow(), delay: rollDelay }) && rollDelay && !swapped && !calm.matches && doneTasks.length) {
    toggle.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.08)' }, { transform: 'scale(1)' }], { duration: MOTION.move, delay: rollDelay, easing: MOTION.out });   // "N done" answers once the task has gone into it
  }
  toggle.setAttribute('aria-expanded', String(doneOpen));
  doneEl.hidden = !doneOpen;
  // (named starting with the words it shows, so saying "Sweep clean" works for voice control too)
  $('clear-done').setAttribute('aria-label', `${openTasks.length ? 'Sweep' : 'Sweep clean,'} ${plural(doneTasks.length, 'done task')}`);
  paintSweep($('clear-done'), !openTasks.length);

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
  // The new colours and the bar are in place before transitions are allowed again. A tile turning into this header
  // reads the layout anyway, which puts them in place; the pane lets go of .swap (a restyle of all of it) once it has landed.
  if (swapped && !landing) { void listPane.offsetWidth; listPane.classList.remove('swap'); }
}
let rollDelay = 0;               // ms a changed count waits before it rolls: the task that caused it is still on its way

// The Sweep button. With nothing left open it is the one thing to do next: it says "Sweep clean" and wears the list's colour.
function paintSweep(button, ready) {
  button.toggleAttribute('data-ready', ready);
  button.querySelector('span').textContent = ready ? 'Sweep clean' : 'Sweep';
}
// What stands above a resting list's words: the app's mark, or, once it is swept clean, three rows of waves that
// have settled into one still line (the settling itself is shown after a clean sweep: style.css, .settle).
function emptyArt(kind) {
  if (kind !== 'quiet') return icon('i-mark');
  const svg = document.createElementNS(SVG, 'svg');
  svg.setAttribute('viewBox', '0 0 120 64'); svg.setAttribute('class', 'quiet-art'); svg.setAttribute('aria-hidden', 'true');
  for (const y of [14, 32, 50]) {
    const row = document.createElementNS(SVG, 'g'), line = document.createElementNS(SVG, 'path');
    line.setAttribute('d', `M8 ${y}q13-11 26 0t26 0 26 0 26 0`);
    row.append(line); svg.append(row);
  }
  return svg;
}
// The mark beside a list's name: a ring that fills as its tasks get done, around its icon (or a small stone).
// Painting it again only moves the ring, so the fill is seen to grow from where it was.
function paintMark(node, list, glyph) {
  const total = list?.tasks.length ?? 0, done = list ? list.tasks.filter(t => t.done).length : 0;
  const share = total ? Math.round(done / total * 100) : 0;
  let arc = node.querySelector('.ring-arc');
  if (!arc || node.dataset.glyph !== (glyph ?? '')) {
    const ring = document.createElementNS(SVG, 'svg'); ring.setAttribute('viewBox', '0 0 36 36'); ring.setAttribute('class', 'ring');
    const track = document.createElementNS(SVG, 'circle'); arc = document.createElementNS(SVG, 'circle');
    for (const c of [track, arc]) { c.setAttribute('cx', '18'); c.setAttribute('cy', '18'); c.setAttribute('r', '15.5'); c.setAttribute('pathLength', '100'); }
    track.setAttribute('class', 'ring-track'); arc.setAttribute('class', 'ring-arc');
    ring.append(track, arc);
    node.dataset.glyph = glyph ?? '';
    node.replaceChildren(ring, glyph ? el('span', 'mark-icon', glyph) : el('span', 'mark-dot'));
  }
  if (arc.style.getPropertyValue('--p') !== String(share)) arc.style.setProperty('--p', String(share));
  if (share === 100) node.dataset.full = ''; else delete node.dataset.full;
}
// "4 done today · 3-day streak · 137 cleared": the Lists screen's pulse. The chips stay; only their numbers change
// (and roll). A chip comes in only when it is new to a row already on show, never on a redraw, so a sweep's answer
// on its count is never hidden by it blinking in again.
function renderPulse() {
  const today = localDay(), doneToday = daysOf(state)[today] ?? 0, streak = streakOf(state, today);
  const pulse = $('pulse'), first = !pulse.children.length;
  const chip = (cls, iconName, tag = 'span') => {
    let node = pulse.querySelector('.pulse-chip.' + cls);
    if (!node) { node = el(tag, 'pulse-chip ' + cls); node.append(icon(iconName), el('span', 'chip-words')); if (!first) node.classList.add('fresh'); }
    return node;
  };
  const done = chip('done', 'i-check');
  writeCount(done.lastElementChild, `${fmt(doneToday)} done today`, { roll: homeOnShow() });
  const chips = [done];
  if (streak > 0) {
    const flame = chip('streak', 'i-flame', 'button');                // it opens Rewards, where the week is
    flame.type = 'button'; flame.setAttribute('aria-label', `Rewards: ${streak}-day streak`);
    writeCount(flame.lastElementChild, `${streak}-day streak`, { roll: homeOnShow() });
    flame.dataset.hot = streak >= 7 ? '2' : streak >= 3 ? '1' : '0';
    chips.push(flame);
  }
  chips.push(tallyChip(!first));
  arrange(pulse, chips);
  renderToday(dueSummary());
}
// Today: a tile above the lists with what is due today or overdue, across every list.
function renderToday(due = dueSummary()) {
  const tile = $('due-open'), count = due.today + due.overdue;
  if (!count && !tile.hidden && homeOnShow()) leaveAsCopy(tile);
  tile.hidden = !count;
  if (!count) return;
  const now = new Date();
  const soonest = state.lists.flatMap(list => list.tasks.filter(t => !t.done && t.due && dueState(t.due, now) !== 'later'))
    .sort((a, b) => dueAt(a.due) - dueAt(b.due));
  tile.querySelector('.today-count').textContent = [due.today ? `${due.today} due today` : '', due.overdue ? `${due.overdue} overdue` : ''].filter(Boolean).join(' · ');
  tile.querySelector('.today-names').textContent = soonest.slice(0, 2).map(t => t.text).join(' · ') + (soonest.length > 2 ? ` · +${soonest.length - 2}` : '');
  tile.toggleAttribute('data-late', !!due.overdue);
}
// The app's icon on the home screen shows how many tasks are due today or overdue (where the system allows it).
let shownBadge = -1;
function updateBadge() {
  if (!('setAppBadge' in navigator)) return;
  const { today, overdue } = dueSummary(), n = today + overdue;
  if (n === shownBadge) return;
  shownBadge = n;
  (n ? navigator.setAppBadge(n) : navigator.clearAppBadge()).catch(() => {});
}
// A list's tile. Built once; what changes often (its count, its ring, which one is open) is painted onto the
// same node afterwards, so a redraw restarts nothing and the ring fills from where it stood.
function tileEl(list) {
  const li = el('li', 'tile-row hue');
  li.dataset.id = list.id;
  tint(li, list?.color);
  const act = (kind, iconName) => { const a = el('span', 'act for-' + kind); a.append(icon(iconName), el('b')); return a; };
  const left = el('span', 'reveal left'); left.append(act('add', 'i-plus'));
  const right = el('span', 'reveal right');
  right.append(act('sweep', 'i-sweep'), act('delete', 'i-trash'));
  left.querySelector('b').textContent = 'Add a task'; right.querySelector('.for-delete b').textContent = 'Delete list';
  for (const side of [left, right]) side.setAttribute('aria-hidden', 'true');
  const tile = el('div', 'tile');
  const open = el('button', 'tile-open'); open.type = 'button'; open.dataset.fk = 'l:' + list.id;
  open.append(el('span', 'tile-mark'), el('span', 'tile-name', list.name), el('span', 'tile-count'));
  const handle = el('button', 'handle'); handle.type = 'button'; handle.dataset.fk = 'lh:' + list.id;
  handle.setAttribute('aria-label', `Reorder list: ${list.name}. Use the up and down arrow keys.`);
  handle.append(icon('i-grip'));
  tile.append(open, handle);
  li.append(left, right, tile);
  return li;
}
function paintTile(li, list, index) {
  if (li.style.getPropertyValue('--i') !== String(index)) li.style.setProperty('--i', String(index));
  if (list.id === activeId) li.setAttribute('aria-current', 'true'); else li.removeAttribute('aria-current');
  const doneCount = list.tasks.filter(t => t.done).length;
  li.toggleAttribute('data-can-sweep', doneCount > 0);
  const sweep = li.querySelector('.for-sweep b'), words = `Sweep ${fmt(doneCount)} done`;
  if (sweep.textContent !== words) sweep.textContent = words;
  fillMeta(li.querySelector('.tile-count'), list, summary(list));
  paintMark(li.querySelector('.tile-mark'), list, list.icon);
}
const tileCache = new Map();     // list id -> { sig, li }
// `shown`: the tile on the page for this list. It is the one kept, even when it is not the one drawn last: a sweep
// from the Lists screen puts back the tile the finger was holding, so its card can close from where it was let go.
function keptTile(list, index, shown) {
  const sig = JSON.stringify([list.name, list.color, list.icon ?? '']);
  const kept = tileCache.get(list.id);
  let li = shown ?? kept?.li;
  // one still under a finger (or just let go, with its strip showing) is left to finish; the new one is drawn beside it as before
  if (kept?.sig !== sig || !li?.querySelector('.tile-count') || li.hasAttribute('data-swipe') || li.classList.contains('dragging')) li = tileEl(list);
  else li.style.transform = '';                                // (it may have been parted to make room for a drag)
  tileCache.set(list.id, { sig, li });
  paintTile(li, list, index);
  return li;
}
function renderHome() {
  renderSearch();
  renderTidyNotice();
  renderPulse();
  // The room's slow drifting light takes its colours from the first few lists.
  state.lists.slice(0, 3).forEach((list, i) => { if (home.style.getPropertyValue('--a' + (i + 1)) !== String(hueOf(list))) home.style.setProperty('--a' + (i + 1), hueOf(list)); });
  if (renaming?.where === 'tile' && listsEl.contains(renaming.input)) return;      // leave the field being typed in alone
  const shown = new Map([...listsEl.children].map(li => [li.dataset.id, li]));
  arrange(listsEl, state.lists.map((list, i) => keptTile(list, i, shown.get(list.id))));
  for (const id of tileCache.keys()) if (!state.lists.some(l => l.id === id)) tileCache.delete(id);
}

// What both screens share: the page's name and the open list's colour on the room.
let chromeShows = '';
// `landing`: a tile is turning into this list's header. The list pane wears the list's colour itself; the room
// (toast, sheets, status bar) follows when the move has landed, so the whole document is not restyled mid-tap.
function paintChrome(landing = false) {
  const list = current(), name = `${list.name} · Quiet List`;
  if (document.title !== name) document.title = name;
  tint(listPane, list?.color);
  if (!landing) tint(document.documentElement, list?.color);
  // The Lists screen has its own copy, refreshed only while it is on show, so opening a list
  // does not recolour the screen being left before the new one has covered it.
  if (homeOnShow()) tint(home, list?.color);
  recolourBar();
}
// The status bar follows what is over the top of the screen, so it is asked again whenever that changes: a list,
// a theme, a screen, and a sheet, the Focus stage or a moment's card coming up or going.
function recolourBar() {
  const look = `${current()?.color}|${document.documentElement.dataset.theme}|${headerOnTop()}|${barCover()}`;
  if (look !== chromeShows) { chromeShows = look; afterPaint(paintBrowserChrome); }      // it reads computed styles: never inside the frame that answers a touch
}
// The screen that is not on show is redrawn when nothing else is going on, so it is never what a tap waits for.
let staleHome = false, staleList = false, catchingUp = 0;
const whenIdle = window.requestIdleCallback ? run => requestIdleCallback(run, { timeout: 500 }) : run => setTimeout(run, 200);
function catchUp() {
  if (morph || unsettled) { catchingUp = -1; return; }      // (a list turning into its tile, or back: once it has settled, never mid-move: settle asks again)
  catchingUp = 0;
  if (staleHome) { staleHome = false; renderHome(); }
  if (staleList) { staleList = false; renderList(); }
}
function render({ flip = true, focus = null, landing = false, ...glide } = {}) {
  const key = focus ?? document.activeElement?.dataset?.fk;
  const before = glide.before ?? (flip && !calm.matches ? measure() : null);
  const had = flip && calm.matches && listOnShow() ? new Set(rowCache.keys()) : null;
  paintChrome(landing);
  if (homeOnShow()) { staleHome = false; renderHome(); } else staleHome = true;
  if (listOnShow()) { staleList = false; renderList({ landing }); } else staleList = true;
  updateBadge();
  if (before) playFlip(before, glide);
  else if (had) appear([...content.querySelectorAll('.row:not(.entering)')].filter(row => row.dataset.id && !had.has(row.dataset.id)));
  enteringId = null;
  rollDelay = 0;
  if (key) document.querySelector(`[data-fk="${CSS.escape(key)}"]`)?.focus({ preventScroll: true });
  if ((staleHome || staleList) && !catchingUp) catchingUp = whenIdle(catchUp);
}

// Tints the phone's status bar / browser toolbar with the colour right under it: the room's ground on the Lists
// screen, the list's own header when a list is open on a phone (a butter header gets a butter toolbar, and the
// iPhone shell dark words on it). The room's ground is what boot.js paints the page with before the stylesheet.
const themeMeta = document.querySelector('meta[name="theme-color"]');
const paint = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
const headerOnTop = () => !wide.matches && view === 'list';
// What lies over the header or the room up there: the Focus stage (its own room), then the dimming behind each open
// sheet, then a moment's dimming (a clean sweep's twice). A butter toolbar over the dark stage, or dark status-bar
// words over a dimmed header, would be unreadable. (Looked up by id: this runs before those parts are set up.)
function barCover() {
  const moment = document.getElementById('moment');
  const up = moment && !moment.hidden && !moment.classList.contains('leaving');
  return `${document.getElementById('focus-dialog')?.open ? 'stage' : ''}${document.querySelectorAll('dialog.sheet[open]').length}${up ? (moment.classList.contains('clean') ? 'clean' : 'card') : ''}`;
}
// The colour seen where `layers` (bottom first, the upper ones see-through) lie one over the other.
function hexOf(...layers) {
  paint.clearRect(0, 0, 1, 1);
  for (const color of layers) {
    paint.fillStyle = '#000';
    paint.fillStyle = color;
    paint.fillRect(0, 0, 1, 1);
  }
  return '#' + [...paint.getImageData(0, 0, 1, 1).data].slice(0, 3).map(v => v.toString(16).padStart(2, '0')).join('');
}
const prop = (node, name) => getComputedStyle(node).getPropertyValue(name).trim();
function paintBrowserChrome() {
  if (!themeMeta || !paint) return;
  try {
    const ground = prop(document.documentElement, '--bg'), header = headerOnTop() ? prop(listPane, '--bar-top') : ground;
    const room = hexOf(ground), top = hexOf(header);
    const focus = document.getElementById('focus-dialog'), moment = document.getElementById('moment');
    const layers = [focus?.open ? prop(focus, '--bg') : header, ...[...document.querySelectorAll('dialog.sheet[open]')].map(sheet => prop(sheet, '--scrim'))];
    if (/card|clean/.test(barCover())) {
      const dim = prop(moment, '--moment-scrim') || prop(moment, '--scrim');
      layers.push(dim, ...moment.classList.contains('clean') ? [dim] : []);
    }
    const under = hexOf(...layers);
    if (themeMeta.content !== under) themeMeta.content = under;
    paleTop(under);
    rememberLook(room, top);                      // (what the next launch opens on: the screen itself, nothing over it)
  } catch { /* cosmetic only */ }
}
// The iPhone home-screen app draws its status-bar words white whatever is under them (the style it was added with
// is kept by the phone). Where that is pale, white words fall under 3:1, so style.css lays a band behind them
// (data-pale-top, --bar-band): the same hue, deep and clear (Blossom's plum, Light's violet, Sunset's lacquer), never
// grey, and a yellow turned toward honey rather than olive. White words on it read at about 5:1.
function paleTop(under) {
  const [r, g, b] = [1, 3, 5].map(i => parseInt(under.slice(i, i + 2), 16) / 255).map(v => v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
  const pale = 1.05 / (0.2126 * r + 0.7152 * g + 0.0722 * b + 0.05) < 3, root = document.documentElement;
  root.toggleAttribute('data-pale-top', pale);
  if (!pale) return;
  const [l, m, s] = [[0.4122214708, 0.5363325363, 0.0514459929], [0.2119034982, 0.6806995451, 0.1073969566], [0.0883024619, 0.2817188376, 0.6299787005]].map(([x, y, z]) => Math.cbrt(x * r + y * g + z * b));
  const a = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, bb = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  const hue = (Math.atan2(bb, a) * 180 / Math.PI + 360) % 360;
  const band = `oklch(0.5 ${Math.min(0.12, Math.max(0.07, Math.hypot(a, bb))).toFixed(3)} ${(hue > 80 && hue < 130 ? 70 : hue).toFixed(1)})`;
  if (root.style.getPropertyValue('--bar-band') !== band) root.style.setProperty('--bar-band', band);      // (it is inherited everywhere: set only on a change)
}
phoneIsLight.addEventListener('change', () => { applyTheme(); paintChrome(); });

function autosize(area) {
  if (CSS.supports('field-sizing', 'content')) return;
  area.style.height = 'auto';
  area.style.height = area.scrollHeight + 'px';
}

/* ---------- navigation ---------- */
// Which screen is on show. The one arriving can be used at once. Taking the other out of reach restyles everything
// on it, so while one screen is turning into the other (`later`) that half waits until the move has landed:
// it is covered, or lets touches through, in the meantime.
function applyView({ later = false } = {}) {
  app.dataset.view = view;
  reach(later);
  sleepOffScreen();
}
// On a phone the screen out of view sleeps (style.css: .pane.asleep): every restyle of the page (a sheet opening
// above all, which restyles everything behind it) then passes it by. It sleeps once it has finished leaving and
// is no part of a move, and wakes as it is put on show, before anything about it is read.
const offScreen = pane => !wide.matches && pane !== (view === 'home' ? home : listPane) && !pane.matches('.under, .morphing');
// (What is still moving on it is asked once the next frame is on the screen: asked at once, in the tap that changes
// screens, it made the browser restyle the page there and then, before that tap's own changes were made.)
function sleepOffScreen() {
  for (const pane of [home, listPane]) {
    if (!offScreen(pane)) { pane.classList.remove('asleep'); continue; }
    if (!pane.classList.contains('asleep')) afterPaint(() => {
      if (offScreen(pane)) Promise.allSettled(pane.getAnimations().map(move => move.finished)).then(() => pane.classList.toggle('asleep', offScreen(pane)));
    });
  }
}
// A long list's rows a screen or more out of view are passed over by styling and layout (style.css: .row.far), at
// the height each was drawn at, from the moment its rows have faded on the way back until it has opened again and the
// page is still: leaving or waking, a long list then costs about as much as a short one. They are drawn again in
// small steps once the list has landed (drawFar), so a screen reader finds every task as soon as nothing is moving.
function passOverFar() {
  const view = scroller.getBoundingClientRect(), far = [];
  for (const row of scroller.querySelectorAll('#open > .row, #done > .row')) {      // (every row read before any is changed)
    const box = row.getBoundingClientRect();
    if (box.bottom < view.top - innerHeight || box.top > view.bottom + innerHeight) far.push([row, box.height]);
  }
  return () => { for (const [row, height] of far) { row.style.containIntrinsicBlockSize = `${height}px`; row.classList.add('far'); } };
}
// Rows a folding list sets aside keep their place: the list is held at the height it was drawn at (its scroll
// position with it). The rows far from where it was left are marked to be passed over when it opens again, once
// any are set aside (everything is read first; nothing set aside is styled now).
function letThrough({ setAside = false } = {}) {
  const passOver = passOverFar();
  if (setAside) { content.style.containIntrinsicBlockSize = `${content.offsetHeight}px`; listPane.classList.add('set-aside'); }
  listPane.classList.add('let-through');
  passOver();
}
function drawFar() {
  if (view !== 'list' && !wide.matches) return;
  const rows = [...scroller.querySelectorAll('.row.far')].slice(0, 40);
  for (const row of rows) { row.classList.remove('far'); row.style.containIntrinsicBlockSize = ''; }
  if (rows.length === 40) (window.requestIdleCallback ?? setTimeout)(drawFar);
}
// Which screen can be reached. While a reward card is up, neither can (what is behind it is out of reach; the
// toast's Undo is not behind it). `arrivingOnly`: mid-move, only the screen arriving is changed now.
function reach(arrivingOnly = false) {
  const held = momentUp();
  const noHome = held || (!wide.matches && view !== 'home'), noList = held || (!wide.matches && view !== 'list');
  if (home.inert !== noHome && !(arrivingOnly && noHome && !held)) home.inert = noHome;
  if (listPane.inert !== noList && !(arrivingOnly && noList && !held)) listPane.inert = noList;
}
// The Lists screen's address. It must not equal any element's id: browsers scroll to the element
// whose id matches the address, which is what used to push the search field out of view.
const HOME_HASH = 'overview';
// Set through the history (the same entries, and Back still fires hashchange): set as a location, the browser looked
// for an element to scroll to on the tap itself, a few milliseconds on a long list.
function setHash(hash, replace) {
  try {
    if (location.hash === '#' + hash) return;
    try { history[replace ? 'replaceState' : 'pushState'](null, '', '#' + hash); return; } catch { /* (a file opened from disk may refuse) */ }
    if (replace) location.replace('#' + hash); else location.hash = hash;
  } catch { /* sandboxed frames may refuse; the view has already changed */ }
}
// One soft pass of light over the tiles when the Lists screen comes back into view: an occasional touch, not a habit.
let lastGlint = -Infinity;
function glint() {
  if (calm.matches || performance.now() - lastGlint < 20000 || listsEl.classList.contains('glint')) return;
  lastGlint = performance.now();
  listsEl.classList.add('glint');
  setTimeout(() => listsEl.classList.remove('glint'), 2200);
}
// The Lists screen arriving as a whole (at launch, after a list is deleted from inside it, from the address
// bar): its chips, the Today tile and the tiles rise in once. Coming back from a list is not this: there the
// screen is already at rest under the header as it folds away.
function arriveHome() {
  riseIn([...$('pulse').children, $('due-open'), ...listsEl.children, $('new-list')].filter(node => !node.hidden), { step: 40 });
  relight($('home-add'));
}
// The list's own content arriving: the field, then the rows, one after another.
function arriveList(delay = 0) {
  relight($('fab'));
  return riseIn([$('capture'), $('thought-when'), ...openEl.children, $('empty'), $('done-wrap')].filter(node => !node.hidden), { delay });
}
// The one primary button catches the light twice as its screen arrives, then rests (CSS: shimmer).
const litAt = new Map([[$('fab'), performance.now()], [$('home-add'), performance.now()]]);
function relight(button) {
  if (calm.matches || performance.now() - litAt.get(button) < 14000) return;      // still passing
  litAt.set(button, performance.now());
  button.classList.toggle('relit');                 // (either way round names the same light anew, so it starts again)
}

/* A list's tile and its header are one thing. Opening a list, the tile grows into the header: its colour never
   leaves the screen and its name travels and grows into the title. Going back, the header folds into the tile.
   Only transform and opacity move (plus the corners of one small plate), so it holds its frames on a slow phone.
   The plate is the header's paint, laid out once at the header's size and moved by transform; the room fades
   in behind it. Either way round can be interrupted: the next move starts from wherever these are drawn. */
let morph = null;                // { plate, room, tile, bar, moves, end } while one is running
const textBox = node => { const range = document.createRange(); range.selectNodeContents(node); return range.getBoundingClientRect(); };
const NAME_SCALE = 1.1875 / 1.875;                  // a tile's name beside a header's title (their font sizes)
function tilePlace(bar, tile) {
  const sx = tile.width / bar.width, sy = tile.height / bar.height;
  return { transform: `translate(${tile.left - bar.left}px, ${tile.top - bar.top}px) scale(${sx}, ${sy})`, radius: `${20 / sx}px / ${20 / sy}px` };
}
const titlePlace = ({ name, title, words }) =>
  `translate(${name.left - title.left - (words.left - title.left) * NAME_SCALE}px, ${name.top - title.top - (words.top - title.top) * NAME_SCALE}px) scale(${NAME_SCALE})`;
// Everything the move needs to know about the header, read in one go while nothing is waiting to be laid out.
const headerRects = () => ({ bar: $('list-bar').getBoundingClientRect(), title: $('title').getBoundingClientRect(), words: textBox($('title')) });
// What the plate does not carry: the tile's ring, count and grip. A copy of the tile with only those painted rides
// with the plate's corner (opening, they fade as the tile leaves; going back, they come up as it lands), so the
// real tile takes over from the same pixels and never sits there blank.
function morphFace(tileRow) {
  const face = el('div', 'morph-face hue');
  face.append(tileRow.querySelector('.tile').cloneNode(true));
  for (const node of face.querySelectorAll('[data-fk], [data-pressed]')) { node.removeAttribute('data-fk'); node.removeAttribute('data-pressed'); }
  face.inert = true;
  face.setAttribute('aria-hidden', 'true');
  return face;
}
// Where the plate's corner is drawn by `transform`, as a move of the face from the tile's own place.
const faceAt = (transform, { bar, tile }) => {
  const m = new DOMMatrixReadOnly(transform);
  return `translate(${bar.left + m.m41 - tile.left}px, ${bar.top + m.m42 - tile.top}px)`;
};
// What a move leaves for later: the room takes the list's colour, and the screen that left goes out of reach. Each
// restyles a whole screen, so it waits until nothing is moving; anything that would show it sooner (a sheet, the
// toast) settles it first, and the next move takes it over.
function settleSoon(arriving = []) {
  if (unsettled) return;
  unsettled = true;
  const soon = () => { if (window.requestIdleCallback) requestIdleCallback(settle, { timeout: 150 }); else setTimeout(settle, 100); };
  if (arriving.length) Promise.allSettled(arriving.map(move => move.finished)).then(soon); else soon();      // (rows still rising in: after them)
}
function settle() {
  if (!unsettled) return;
  unsettled = false;
  reach();
  tint(document.documentElement, current()?.color);
  listPane.classList.remove('swap');
  if (home.classList.contains('under') && !morph) {   // covered by the list: it goes without playing its own exit
    home.classList.add('gone'); home.classList.remove('under');
    afterPaint(() => home.classList.remove('gone'));
  }
  sleepOffScreen();
  drawFar();
  if (catchingUp === -1) catchingUp = whenIdle(catchUp);
}
// Starts (or turns round) the move. `to`: 'list' (tile into header) or 'home' (header into tile).
// `place`: a last change to the page (focus, scrolling the tile into view) made once both screens are held
// still, so that the one layout the move reads also covers it.
// The tile being left or landed on is only unpainted (is-source), never hidden: it can still be tapped to turn
// the move round, and it keeps the focus that Back puts on it.
function runMorph(to, tileRow, place = null) {
  if (morph && morph.tileRow !== tileRow) morph.end();      // toward another tile: not a turn-round; the last move simply lands
  unsettled = false;                                        // (this move settles when it lands)
  const was = morph, opening = to === 'list', title = $('title'), bar = $('list-bar');
  // the rest of the header, and the list below it, which come and go around the move
  const around = [bar.querySelector('.bar-row'), $('count'), bar.querySelector('.progress'), $('pager'), scroller];
  // where things are drawn at this moment, if a move is being turned round
  const now = was && { plate: shownTransform(was.plate), radius: getComputedStyle(was.plate).borderRadius, room: getComputedStyle(was.room).opacity, title: shownTransform(title), face: getComputedStyle(was.face).opacity,
    around: around.map(node => getComputedStyle(node).opacity) };
  const plate = was?.plate ?? el('div', 'morph-plate hue'), room = was?.room ?? el('div', 'morph-room'), face = was?.face ?? morphFace(tileRow);
  const skin = plate.firstChild ?? plate.appendChild(el('i'));
  const skinNow = was && getComputedStyle(skin).opacity;
  was?.stop();
  listPane.classList.add('morphing');
  listPane.classList.toggle('folding', !opening);
  listPane.classList.remove('let-through', 'set-aside');     // (turned round: it lets touches through again only once this move has its rows out of the way)
  home.classList.add('under');
  place?.();
  // Both screens are now held still where they rest (neither is part-way through its own entrance), so both
  // ends of the move can be read in one go: the only layout the move costs.
  const rects = { ...headerRects(), tile: tileRow.querySelector('.tile').getBoundingClientRect(), name: textBox(tileRow.querySelector('.tile-name')) };
  tileRow.classList.add('is-source');
  if (!was) {
    tint(plate, current().color); tint(face, current().color);
    Object.assign(plate.style, { width: `${rects.bar.width}px`, height: `${rects.bar.height}px` });
    Object.assign(face.style, { left: `${rects.tile.left - rects.bar.left}px`, top: `${rects.tile.top - rects.bar.top}px`, width: `${rects.tile.width}px`, height: `${rects.tile.height}px` });
    listPane.prepend(room, plate);
    listPane.append(face);
  }
  const atTile = tilePlace(rects.bar, rects.tile), atName = titlePlace(rects);
  const duration = opening ? MOTION.enter : MOTION.move, timing = { duration, easing: MOTION.drawer, fill: 'both' };
  const here = { transform: 'none', radius: '0px 0px 26px 26px', title: 'none' }, there = { transform: atTile.transform, radius: atTile.radius, title: atName };
  const from = opening ? there : here, goal = opening ? here : there;
  const plateFrom = now?.plate ?? from.transform;
  const moves = [
    plate.animate([{ transform: plateFrom }, { transform: goal.transform }], timing),
    plate.animate([{ borderRadius: now?.radius ?? from.radius }, { borderRadius: goal.radius }], timing),
    title.animate([{ transform: now?.title ?? from.title }, { transform: goal.title }], timing),
    // (going back, the room thins only once the rows on it have all but gone: never two texts at once)
    opening ? room.animate([{ opacity: now?.room ?? 0 }, { opacity: 1 }], { duration: MOTION.quick, easing: MOTION.out, fill: 'both' })
      : room.animate([{ opacity: now?.room ?? 1 }, { opacity: now?.room ?? 1, offset: 0.25 }, { opacity: 0 }], { duration: MOTION.quick + 40, fill: 'both' }),
    skin.animate([{ opacity: skinNow ?? (opening ? 1 : 0) }, { opacity: opening ? 0 : 1 }], { duration: opening ? 230 : duration, easing: opening ? 'linear' : MOTION.drawer, fill: 'both' }),
    face.animate([{ transform: faceAt(plateFrom, rects) }, { transform: faceAt(goal.transform, rects) }], timing),
    // opening: gone in the first few frames, while it is still over the tile; landing: up over the last half,
    // while the plate's last few pixels settle, so it is all there the moment the plate stops
    face.animate(opening ? [{ opacity: now?.face ?? 1 }, { opacity: 0 }] : [{ opacity: now?.face ?? 0 }, { opacity: now?.face ?? 0, offset: 0.4 }, { opacity: 1, offset: 0.85 }, { opacity: 1 }],
      { duration: opening ? MOTION.press : duration, easing: opening ? MOTION.out : 'linear', fill: 'both' }),
  ];
  // Around it, each from however visible it is now: opening, the header's own words wait until the title is nearly
  // home and the rows rise in (turned round, the list simply comes back); going back, they all go at once.
  let rowsGone = null;
  around.forEach((node, i) => {
    const shown = now?.around[i];
    if (!opening) moves.push(node.animate([{ opacity: shown ?? 1 }, { opacity: 0 }], { duration: 80, easing: MOTION.out, fill: 'both' }));
    else if (node !== scroller || was) moves.push(node.animate([{ opacity: shown ?? 0 }, { opacity: 1 }], { duration: MOTION.quick, delay: node === scroller ? 0 : 140, fill: 'backwards' }));
    if (!opening && node === scroller) rowsGone = moves.at(-1);
  });
  // Going back, the list lets touches through to the Lists screen: a short one from the frame after the tap, a long
  // one once its rows have faded, setting them aside first (style.css: .set-aside), so that none of them is restyled.
  // (Letting touches through restyles every row not set aside: on a long list, a frame of a third of a second mid-fold
  // at 4x.) Until then a touch on the list never reaches its rows: it lets touches through itself (see Back's listeners).
  const folding = () => morph?.plate === plate && listPane.classList.contains('folding');
  if (rowsGone && current().tasks.length > 20) rowsGone.finished.then(() => { if (folding()) letThrough({ setAside: true }); }, () => {});
  else if (rowsGone) afterPaint(() => { if (folding()) letThrough(); });
  const arriving = opening && !was ? arriveList(80) : [];
  let over = false;
  const stop = () => { over = true; for (const move of moves) move.cancel(); };
  const end = () => {                                 // the real header, or the real tile, takes over: the same pixels
    if (over) return;
    stop();
    morph = null;
    plate.remove(); room.remove(); face.remove();
    if (!opening) home.classList.remove('under');     // (opening, the Lists screen stays as it is, covered, until the move settles)
    for (const node of listsEl.querySelectorAll('.is-source')) node.classList.remove('is-source');
    listPane.classList.add('gone');                   // (so the pane does not play its own exit now that the move has made it)
    listPane.classList.remove('morphing', 'folding', 'let-through', 'set-aside');
    content.style.containIntrinsicBlockSize = '';
    if (!opening) listPane.classList.toggle('asleep', offScreen(listPane));     // (in the same restyle: its rows are not restyled on the way)
    afterPaint(() => listPane.classList.remove('gone'));
    settleSoon(arriving);
    if (!opening) glint();
  };
  morph = { plate, room, face, tileRow, stop, end };
  afterMotion(moves[0], end);
}
function showHome({ focus = true, fold = false } = {}) {
  const wasList = view === 'list';
  const folding = fold && wasList && !wide.matches && !calm.matches;
  commitDraft({ leaving: true });           // (its words are kept: the field's own leaving would come too late, see focusout)
  view = 'home';
  editingId = null; draft = null; expandedId = null;
  applyView({ later: folding });
  render({ flip: false });
  const tileRow = listsEl.querySelector(`.tile-row[data-id="${CSS.escape(activeId)}"]`);
  const place = () => {
    if (!focus || wide.matches) return;
    placeFocus(tileRow?.querySelector('.tile-open'));
    tileRow?.scrollIntoView({ block: 'nearest' });
  };
  if (folding && tileRow) runMorph('home', tileRow, place);
  else { place(); morph?.end(); if (wasList && !wide.matches) arriveHome(); }
  setHash(HOME_HASH);
}
// `from`: the tile that was tapped (phones): the list opens out of it.
function openList(listId, { replace = false, focus = false, from = null } = {}) {
  if (!state.lists.some(l => l.id === listId)) return;
  const changed = listId !== activeId, wasHome = view === 'home';
  const growing = !!from && wasHome && !wide.matches && !calm.matches;
  const scrolled = scroller.scrollTop;
  if (changed) { run = 0; commitDraft({ leaving: true }); expandedId = null; $('combo').hidden = true; }
  activeId = listId;
  view = 'list';
  editingId = null;
  savePrefs();
  applyView({ later: growing });
  render({ flip: false, landing: growing });
  if (changed && scrolled) scroller.scrollTop = 0;
  if (growing) runMorph('list', from);
  else { morph?.end(); if (wasHome && !wide.matches) arriveList(); }
  setHash('list-' + listId, replace);
  if (focus) afterPaint(() => { if (view === 'list' && !document.querySelector('dialog[open]')) $('title').focus({ preventScroll: true }); });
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
// Keys typed into a text box on a touch screen are typing, not moving about with keys: a phone's own keyboard sends
// letters, Backspace and Enter (Tab, Escape or an arrow there is a real keyboard, and counts).
const typedOnScreen = event => touchFirst.matches && typing(event.target) && (event.key.length === 1 || event.isComposing || /^(Enter|Backspace|Unidentified|Process)$/.test(event.key));
addEventListener('keydown', event => { if (typedOnScreen(event)) return; usingKeyboard = true; delete document.activeElement?.dataset?.noRing; }, true);
addEventListener('pointerdown', () => { usingKeyboard = false; }, true);
// Focus the app moves for its own reasons (Back to the list's tile, a task just added or edited, a list just renamed)
// keeps the place, a screen reader's too, but rings it only for someone moving about with keys. Left to itself the
// browser rings it after any key at all, a phone keyboard's Enter included, and when nothing has been touched yet.
// A browser that cannot be told so (no focusVisible option) has its ring held off by a mark instead, until focus
// moves on or keys are used.
let canTellRing = false;
document.createElement('button').focus({ get focusVisible() { canTellRing = true; return false; } });
function placeFocus(node) {
  node?.focus({ preventScroll: true, focusVisible: usingKeyboard });
  if (!node || usingKeyboard || canTellRing) return;
  node.dataset.noRing = '';
  node.addEventListener('blur', () => delete node.dataset.noRing, { once: true });
}
// A double tap is one tap. Thumbs double-tap by habit, and the first tap of the pair opens, reveals or moves
// something, so the second comes down on whatever has just arrived under the finger: the next task's circle, a
// task in the list being opened, the editor's text, a fresh draft, a sheet's backdrop. A touch that lands soon after
// a tap, close to it, on anything but the control that tap pressed is the echo of that tap: if it lifts as a tap it
// is swallowed whole (no press, no focus, no click). It can still scroll or swipe, and the same control tapped twice
// (a star, a stepper) still counts twice. A mouse double click keeps its own meaning.
// The window runs from the last tap that counted, never from an echo, so only every other tap of a fast rhythm is
// ever lost, never a run of them. When the touch lands on the same kind of control (the next task's circle, slid up
// under the finger) it may well be the next beat of a rhythm, ticking tasks off one by one on one spot: there the
// window is only as long as a thumb's double tap (lift to land; a habit's second tap comes down well inside it), so
// a quick run of about three taps a second all counts.
const DOUBLE_TAP = { ms: 400, again: 250, px: 30 };
let lastTap = null;              // { key, x, y, at } the last touch that lifted as a tap and counted
let touchDown = null;            // { id, key, x, y, echo } the touch on the glass now
let swallowTap = false;          // the touch now lifting is an echo
const tapKey = node => {
  const control = node?.closest?.('button, a, label, input, textarea, select, [role="button"], [role="switch"]');
  return control ? `${control.closest('[data-id]')?.dataset.id ?? ''}|${control.tagName} ${control.id || control.className}` : null;     // row | kind; null (no control) never matches
};
addEventListener('pointerdown', event => {
  touchDown = null;
  if (event.pointerType === 'mouse') return;
  const key = tapKey(event.target), kind = k => k?.slice(k.indexOf('|'));
  const again = key !== null && kind(key) === kind(lastTap?.key);
  const echo = !!lastTap && event.timeStamp - lastTap.at < (again ? DOUBLE_TAP.again : DOUBLE_TAP.ms)
    && Math.hypot(event.clientX - lastTap.x, event.clientY - lastTap.y) < DOUBLE_TAP.px && (key === null || key !== lastTap.key);
  touchDown = { id: event.pointerId, key, x: event.clientX, y: event.clientY, echo };
}, true);
addEventListener('pointerup', event => {
  const down = touchDown;
  touchDown = null;
  if (down?.id !== event.pointerId || Math.hypot(event.clientX - down.x, event.clientY - down.y) > 10) return;
  swallowTap = down.echo;
  if (!down.echo) lastTap = { key: down.key, x: down.x, y: down.y, at: event.timeStamp };
}, true);
addEventListener('pointercancel', () => { touchDown = null; }, true);
// Cancelling the lift is what stops the browser's own tap: its focus, its click and a double click.
document.addEventListener('touchend', event => { if (swallowTap && event.cancelable) event.preventDefault(); swallowTap = false; }, { capture: true, passive: false });
// Every control answers a finger as it lands, not when it lifts: the thing pressed is marked (data-pressed) and
// the stylesheet gives it its pressed look. A touch that turns into a scroll or a swipe (8px of travel) lets go.
let pressed = null;              // { node, x, y, id } while something is held
const letGo = () => { pressed?.node.removeAttribute('data-pressed'); pressed = null; };
addEventListener('pointerdown', event => {
  letGo();
  const node = event.button || touchDown?.echo ? null : event.target.closest?.('button, label, [role="switch"], [role="button"]');
  if (!node || node.disabled || node.closest('[inert]')) return;
  node.setAttribute('data-pressed', '');
  pressed = { node, x: event.clientX, y: event.clientY, id: event.pointerId };
}, true);
addEventListener('pointermove', event => { if (pressed && event.pointerId === pressed.id && Math.hypot(event.clientX - pressed.x, event.clientY - pressed.y) > 8) letGo(); }, { capture: true, passive: true });
for (const type of ['pointerup', 'pointercancel']) addEventListener(type, letGo, true);

// A finished, deleted or moved row leaves as a copy above the list, while the real list closes the gap beneath
// it. Nothing ever waits on it. The copy is clipped from below in step with the rows closing up, so its lower
// edge rides on the upper edge of the row moving in: its colour, tick or bin are never drawn over another task.
//   kind: 'done' | 'delete' | 'move'     toward: which side it leaves by (1 right, -1 left)
//   speed: how fast the finger was going when it let go of a swipe, px/ms
// Returns how long the rows around it should wait before closing up: a tapped tick is shown first.
const TICK_BEAT = 120;           // ms a tapped tick is seen, on its own, before anything else moves
function sendOff(li, kind, { toward = kind === 'done' ? 1 : -1, speed = 0 } = {}) {
  if (!li?.isConnected) return 0;
  const done = kind === 'done';
  const liveCard = li.querySelector('.card');
  const swipedAt = liveCard?.style.transform || '';
  if (calm.matches && (!done || swipedAt)) return 0;                // Reduce Motion: only a tapped tick is kept, shown still, then faded
  const from = li.getBoundingClientRect(), frame = app.getBoundingClientRect();
  const ghost = li.cloneNode(true);
  ghost.classList.add('row-ghost');
  ghost.classList.remove('entering', 'found', 'travelling');
  ghost.removeAttribute('data-id');
  ghost.inert = true;
  ghost.setAttribute('aria-hidden', 'true');
  for (const node of ghost.querySelectorAll('[data-fk]')) node.removeAttribute('data-fk');
  for (const node of ghost.querySelectorAll('[data-pressed]')) node.removeAttribute('data-pressed');
  Object.assign(ghost.style, { position: 'absolute', left: `${from.left - frame.left}px`, top: `${from.top - frame.top}px`, width: `${from.width}px`, height: `${from.height}px` });
  const card = ghost.querySelector('.card');
  if (done) { const box = ghost.querySelector('.check input'); if (box) box.checked = true; }
  if (!swipedAt) { ghost.style.background = 'transparent'; if (done) ghost.classList.add('completing'); }      // a tap: nothing behind the card to show
  app.append(ghost);
  const gone = () => ghost.remove();
  if (calm.matches) { afterMotion(ghost.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 120, delay: 160, fill: 'forwards' }), gone); return 0; }
  const wait = swipedAt || !done ? 0 : TICK_BEAT;
  const off = `translateX(${toward * 112}%)`;
  if (swipedAt) {
    // thrown: it carries on at the speed it was let go at (let go of at rest, it simply leaves)
    const at = new DOMMatrixReadOnly(swipedAt).m41, left = Math.max(0, from.width * 1.12 - Math.abs(at)), fast = Math.abs(speed) > 0.5;
    card.classList.remove('spring', 'fling');
    card.animate([{ transform: swipedAt }, { transform: off }], { duration: Math.max(110, Math.min(220, left / Math.max(Math.abs(speed), 0.5))), easing: fast ? 'linear' : MOTION.ease, fill: 'forwards' });
  } else {
    card.animate([{ transform: 'translateX(0)' }, { transform: off }], { duration: MOTION.move, delay: wait, easing: MOTION.ease, fill: 'forwards' });      // off to its side at once, as the gap closes behind it
  }
  const closing = { duration: MOTION.move, delay: wait, easing: MOTION.ease, fill: 'forwards' };
  // (its last few pixels fade as they close: the curve's long tail would otherwise leave a hairline of colour on the next row)
  afterMotion(ghost.animate([{ clipPath: 'inset(0 0 0 0 round 16px)', opacity: 1 }, { opacity: 1, offset: 0.45 }, { clipPath: 'inset(0 0 100% 0 round 16px)', opacity: 0 }], closing), gone);
  return wait;
}

let run = 0, lastDoneAt = 0;       // tasks finished in quick succession
const RUN_WINDOW = 3200;           // ms between completions that still count as the same run
const pendingCheers = [];         // lists finished from the focus screen; they get their small moment when it closes
// `quiet`: the moment has its own, bigger voice (the last card of a Focus session), so this tick is not heard or felt.
async function setDone(taskId, done, li, { speed = 0, listId = null, staged = false, quiet = false } = {}) {
  const list = listId ? state.lists.find(l => l.id === listId) : current();
  const task = list?.tasks.find(t => t.id === taskId);
  if (done && task && !task.done && dueOf(task)?.repeat) { rollRepeat(list, task, li, staged); return; }
  if (!task || !act({ type: 'update_item', listId: list.id, itemId: taskId, done })) { render(); return; }
  const streakBefore = streakOf(state);
  act({ type: 'count_done', day: localDay(), ...(done ? {} : { undo: true }) });       // today's tally, for the streak
  const allDone = done && !list.tasks.some(t => !t.done);       // the last open task: nothing is earned yet; sweeping is what counts
  announce((done ? 'Done: ' : 'Reopened: ') + task.text + (allDone ? '. All done: ready to sweep clean.' : ''));
  if (done) { const t = performance.now(); run = t - lastDoneAt < RUN_WINDOW ? run + 1 : 1; lastDoneAt = t; } else run = 0;
  if (!quiet) sound.play(allDone && !staged ? 'clear' : done ? 'done' : 'undone', { step: run - 1 });
  let wait = 0;
  if (done) {
    if (!quiet) haptics.play('success');
    if (!staged) showRun();
    if (li) { sparks(li); wait = sendOff(li, 'done', { speed }); }
    if (run >= 2 && !staged) setTimeout(comboWave, wait + 120);
    const streak = streakOf(state);
    // (a streak reached by the tap that finished a list is shown, but the all-done cue has already answered the tap)
    if (streak > streakBefore && STREAK_MARKS.includes(streak)) setTimeout(() => { if (!allDone || staged) sound.play('streak'); showBanner(`${streak}-day streak`, STREAK_WORDS[STREAK_MARKS.indexOf(streak)]); }, 500);
  }
  // "N done" and the header's count answer once the task has gone into them; a reopened task travels up on top.
  // A tapped tick is on its own for a beat (the copy covers the row meanwhile), so the redraw waits for the frame
  // that shows the tick: that frame then carries only the tick, and the redraw keeps time with the copy.
  const rest = (late = 0) => {
    rollDelay = done && li && !calm.matches ? Math.max(0, wait + 140 - late) : 0;
    render({ focus: staged ? 'none' : done ? null : 'c:' + taskId, delay: Math.max(0, wait - late), skip: done && li ? taskId : null, lift: done ? null : taskId });
    if (done && li && doneOpen && !staged) riseIn([doneEl.querySelector(`.row[data-id="${CSS.escape(taskId)}"]`)], { delay: Math.max(0, wait + 160 - late), by: 6, duration: MOTION.move });       // with Done open it arrives there, in place
    if (allDone && staged) pendingCheers.push(list.id);
    else if (allDone) allDoneMoment(list);
    if (done && !staged) thoughtOrNext();
  };
  if (wait) { const asked = performance.now(); afterPaint(() => rest(performance.now() - asked)); } else rest();
}
// A repeating task is never closed: it counts as done today and comes straight back on its next date.
function rollRepeat(list, task, li, staged) {
  const next = nextDue(task.due, localDay());
  if (next.time) { const [y, m, d] = next.date.split('-').map(Number), [hh, mm] = next.time.split(':').map(Number); next.at = new Date(y, m - 1, d, hh, mm).getTime(); }
  const streakBefore = streakOf(state);
  if (!act([{ type: 'set_due', listId: list.id, itemId: task.id, due: next }, { type: 'count_done', day: localDay() }], { toast: `Done. Back ${dueLabel(next)}`, undo: true })) { render(); return; }
  announce(`Done: ${task.text}. It comes back ${dueLabel(next)}.`);
  const t = performance.now(); run = t - lastDoneAt < RUN_WINDOW ? run + 1 : 1; lastDoneAt = t;
  sound.play('done', { step: run - 1 }); haptics.play('success');
  if (!staged) showRun();
  if (li) sparks(li);
  const streak = streakOf(state);
  if (streak > streakBefore && STREAK_MARKS.includes(streak)) setTimeout(() => { sound.play('streak'); showBanner(`${streak}-day streak`, STREAK_WORDS[STREAK_MARKS.indexOf(streak)]); }, 500);
  const said = li?.querySelector('.due-chip > span')?.textContent;
  render({ flip: false, focus: staged ? 'none' : 'c:' + task.id });
  // Done for now, back for next time: the circle ticks, holds a moment and clears; the task never leaves. In the chip
  // the old date rolls up and out as the next comes in, and the repeat arrow turns once. The chip itself stays put.
  const row = openEl.querySelector(`.row[data-id="${CSS.escape(task.id)}"]`);
  if (!row || calm.matches) return;
  row.classList.add('rolling-over');
  afterMotion(row.querySelector('.check input').animate([{ opacity: 1 }, { opacity: 1 }], { duration: 440 }), () => row.classList.remove('rolling-over'));
  const words = row.querySelector('.due-chip > span');
  if (words && said && said !== words.textContent) { words.classList.add('num'); rollText(words, said, words.textContent, { delay: 160 }); }
  row.querySelector('.due-chip .again')?.animate([{ transform: 'rotate(0turn)' }, { transform: 'rotate(1turn)' }], { duration: 400, delay: 120, easing: MOTION.ease });
}
// A star pins a task: it moves to the top of its list, glows, and is offered first in Focus.
function toggleStar(taskId) {
  const list = current(), task = list.tasks.find(t => t.id === taskId);
  if (!task) return;
  const on = !task.star, first = list.tasks[0];
  const ops = [{ type: 'update_item', listId: list.id, itemId: taskId, star: on }];
  if (on && first && first.id !== taskId) ops.push({ type: 'move_item', listId: list.id, itemId: taskId, beforeId: first.id });
  if (!act(ops, { toast: on ? 'Starred and pinned to the top' : 'Star removed', undo: true })) return;
  sound.play(on ? 'star' : 'tick');
  editingId = null;
  render({ focus: 't:' + taskId });
  const card = openEl.querySelector(`.row[data-id="${CSS.escape(taskId)}"] .card`);
  if (on && card && !calm.matches) { if (card.classList.contains('starring')) { card.classList.remove('starring'); void card.offsetWidth; } card.classList.add('starring'); card.addEventListener('animationend', () => card.classList.remove('starring'), { once: true }); }
}
const STREAK_MARKS = [3, 7, 14, 30, 50, 100];
const STREAK_WORDS = ['Three days running. It is becoming a habit.', 'A whole week. Look at you go.', 'Two weeks. Steady as you go.',
  'A month of showing up.', 'Fifty days. Quietly unstoppable.', 'One hundred days. Legendary.'];
// A run of quick ticks sends a wave of light down the rest of the list: a soft band that fades in and out on
// each card in turn. Opacity only, so no card is repainted, and it leaves no class or style behind.
function comboWave() {
  if (calm.matches || view !== 'list') return;
  [...openEl.querySelectorAll(':scope > .row:not(.draft) > .card')].slice(0, 8).forEach((card, i) => {
    if (card.querySelector(':scope > .sheen')) return;                      // the last wave is still passing
    const sheen = el('i', 'sheen');
    sheen.setAttribute('aria-hidden', 'true');
    card.append(sheen);
    card.classList.add('wave');
    afterMotion(sheen.animate([{ opacity: 0 }, { opacity: 1, offset: 0.35 }, { opacity: 0 }], { duration: 2 * MOTION.move, delay: i * 55, easing: 'ease-out', fill: 'both' }), () => { sheen.remove(); card.classList.remove('wave'); });
  });
}
let runTimer = 0;
function showRun() {
  const badge = $('combo');
  clearTimeout(runTimer);
  if (run < 2) { badge.hidden = true; return; }
  badge.textContent = `×${run}`;
  badge.hidden = false;
  badge.classList.remove('leave');
  if (!calm.matches) badge.animate([{ transform: 'rotate(-8deg) scale(0.6)' }, { transform: 'rotate(6deg)' }], { duration: MOTION.popFor, easing: MOTION.pop });       // lands with a bounce each time it climbs
  runTimer = setTimeout(() => { badge.classList.add('leave'); runTimer = setTimeout(() => { badge.hidden = true; }, calm.matches ? 130 : MOTION.quick + 20); }, RUN_WINDOW - 500);
}
// A tick drawn on a box that was just checked: the box dips and pops, and the mark draws in from its left end.
// (Used where the box is new from a redraw, so no transition of its own could show it.)
function tickIn(box, { delay = 0 } = {}) {
  if (!box || calm.matches) return;
  box.animate([{ transform: 'scale(0.86)' }, { transform: 'scale(1.18)', offset: 0.45 }, { transform: 'none' }], { duration: MOTION.move, delay, easing: MOTION.out });
  try { box.animate([{ clipPath: 'inset(0 100% 0 0)' }, { clipPath: 'inset(0 0 0 0)' }], { duration: MOTION.quick, delay, easing: MOTION.out, fill: 'backwards', pseudoElement: '::after' }); } catch { /* the mark simply shows */ }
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

// `speed`: the finger's, if a swipe threw it. `armed`: the swipe's own tick has already been felt.
async function removeTask(taskId, li, { speed = 0, armed = false } = {}) {
  const list = current();
  if (!act({ type: 'delete_item', listId: list.id, itemId: taskId }, { toast: 'Deleted', undo: true })) return;
  sound.play('delete');
  if (!armed) haptics.play('warn');                 // (a swipe that armed it has been felt already)
  if (editingId === taskId) editingId = null;
  sendOff(li, 'delete', { speed });
  rollDelay = calm.matches ? 0 : 140;
  render({ skip: taskId });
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
  announce(`Moved to ${fmt(to + 1)} of ${fmt(open.length)}.`);
}
function shiftList(listId, direction) {
  const from = state.lists.findIndex(l => l.id === listId);
  const to = from + direction;
  if (to < 0 || to >= state.lists.length) return;
  const beforeId = direction < 0 ? state.lists[to].id : state.lists[to + 1]?.id ?? null;
  if (!act({ type: 'move_list', listId, beforeId })) return;
  sound.play('tick');
  render({ focus: 'lh:' + listId });
  announce(`Moved to ${fmt(to + 1)} of ${fmt(state.lists.length)}.`);
}


/* ---------- editing in place ---------- */
function startEdit(taskId) {
  const was = rowOf(taskId)?.offsetHeight;
  editingId = taskId;
  render({ focus: 'e:' + taskId });                   // the rows below glide down as the card opens over them
  grewRow(taskId, was, ['.edit-tools']);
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
  if (!account) takeNewer();               // what another tab saved during the edit was set aside until now
  // Swap just this row so a tap that caused the blur still lands on its target.
  const li = content.querySelector(`.row[data-id="${CSS.escape(taskId)}"]`);
  const open = current().tasks.filter(t => !t.done);
  const index = open.findIndex(t => t.id === taskId);
  if (li && index >= 0) {
    // the card closes up with the rows gliding back beneath it
    const before = calm.matches || !listOnShow() ? null : measure(), hand = shrinkingRow(li), now = keptRow(open[index], index, open);
    li.replaceWith(now);
    if (before) playFlip(before);
    hand(now);
  } else render({ flip: false });
  if (homeOnShow()) renderHome(); else staleHome = true;
  if (refocus) placeFocus(document.querySelector(`[data-fk="t:${CSS.escape(taskId)}"]`));
}

/* ---------- touch: swipe, hold-to-drag, drag by grip ---------- */
function suppressClick(node) {
  const stop = event => {
    if (!event.isTrusted) return;                 // a click the app makes itself (a tap handed on to a list that has just landed) is not the stray one
    event.stopPropagation(); event.preventDefault();
    node.removeEventListener('click', stop, { capture: true });
  };
  node.addEventListener('click', stop, { capture: true });
  setTimeout(() => node.removeEventListener('click', stop, { capture: true }), 350);
}

// Carrying a task or a list. It lifts off the list on a small spring (its scale; the carry is its own translate,
// so the two never fight), the others part to show where it will land with a knock at each new slot, and on
// letting go it springs into its slot on top of the rest. The lift's shadow is a layer that fades (no repaint).
function startDrag(li, pointer, { scrollBox, onDrop }) {
  const ol = li.parentElement;
  const items = [...ol.children];
  const from = items.indexOf(li);
  const scroll0 = scrollBox.scrollTop;
  const rects = items.map(node => { const r = node.getBoundingClientRect(); return { top: r.top + scroll0, height: r.height }; });
  const gap = items.length > 1 ? rects[1].top - (rects[0].top + rects[0].height) : 0;
  const span = rects[from].height + gap;
  const box = scrollBox.getBoundingClientRect();           // (the list itself does not move on screen while one is carried)
  const y0 = pointer.clientY;
  let y = y0, to = from, frame = 0;
  gesture = 'drag';
  li.classList.add('dragging'); ol.classList.add('sorting'); document.body.classList.add('is-dragging');
  haptics.play('tick'); sound.play('lift');
  const lift = calm.matches ? null : li.animate([{ scale: 1 }, { scale: 1.03 }], { duration: MOTION.quick, easing: MOTION.pop, fill: 'forwards' });

  const update = () => {
    const dy = (y - y0) + (scrollBox.scrollTop - scroll0);
    li.style.translate = `0 ${dy}px`;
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
    if (target !== to) haptics.play('tick');                 // a new slot: felt, not heard
    to = target;
  };
  // Near the top or bottom edge the list scrolls under the held card, faster the deeper in. It runs only while there.
  const autoScroll = () => {
    frame = 0;
    const edge = 64, depth = y < box.top + edge ? -(box.top + edge - y) : y > box.bottom - edge ? y - (box.bottom - edge) : 0;
    if (!depth) return;
    scrollBox.scrollTop += Math.sign(depth) * Math.min(1, (Math.abs(depth) / edge) ** 2) * 14;
    update();
    frame = requestAnimationFrame(autoScroll);
  };
  const move = event => {
    if (event.pointerId !== pointer.pointerId) return;
    y = event.clientY;
    update();
    if (!frame) frame = requestAnimationFrame(autoScroll);
    event.preventDefault();
  };
  const end = event => {
    if (event.pointerId !== pointer.pointerId) return;
    cancelAnimationFrame(frame);
    removeEventListener('pointermove', move); removeEventListener('pointerup', end); removeEventListener('pointercancel', end);
    document.body.classList.remove('is-dragging');
    gesture = null;
    suppressClick(li);
    sound.play('drop'); haptics.play('tick');
    if (event.type === 'pointerup' && to !== from) {
      ol.classList.remove('sorting');
      const rest = items.filter(node => node !== li);
      onDrop(li.dataset.id, rest[to]?.dataset.id ?? null);      // redrawn: the card springs from where it was let go into its slot (playFlip, drop)
      return;
    }
    // put back where it was: the others close up as they parted, and the card springs home, still on top
    for (const node of items) if (node !== li) node.style.transform = '';
    const at = li.style.translate || '0 0';
    li.style.translate = '';
    lift?.cancel();
    const home = calm.matches ? null : li.animate([{ translate: at, scale: 1.03 }, { translate: '0 0', scale: 1 }], { duration: MOTION.snapFor, easing: MOTION.snap });
    const rest = () => { li.classList.remove('dragging'); ol.classList.remove('sorting'); };
    if (home) afterMotion(home, rest); else rest();
  };
  addEventListener('pointermove', move, { passive: false });
  addEventListener('pointerup', end);
  addEventListener('pointercancel', end);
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
    const x0 = event.clientX, y0 = event.clientY, pace = speedometer();
    let mode = null, dx = 0, armed = false, lastY = y0;
    // A swipe has stops: `near` is the first (steps aside, it is the only one for a task), `far` the one beyond a
    // list's sweep stop. Where the item stays put (lists), the stops are magnetic: the card follows the finger
    // 1:1 until a stop catches it, holds there giving only a little, and takes a small move back to let go.
    const magnetic = !fling;
    let near = 96, far = 240, span = 0, stop = 0, snapTimer = 0;
    const place = reach => (stop === 0 ? reach : stop === 1 ? near + 26 + (reach - near) * 0.28 : Math.max(far + 26, span * 0.72) + (reach - far) * 0.2);

    const detach = () => {
      clearTimeout(hold);
      removeEventListener('pointermove', move); removeEventListener('pointerup', up); removeEventListener('pointercancel', cancel);
      removeEventListener('pointerdown', second, true);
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
      pace.add(ev.clientX, ev.timeStamp);
      const dy = ev.clientY - y0;
      if (!mode) {
        if (Math.hypot(dx, dy) < 8) return;
        clearTimeout(hold);
        if (swipe && card && !gesture && Math.abs(dx) > Math.abs(dy) * 1.3) {
          if (edges && event.pointerType === 'touch' && !wide.matches && inEdgeStrip(x0)) { detach(); return; }   // the list switcher takes it
          mode = 'swipe'; gesture = 'swipe';
          card.classList.remove('spring');
          span = li.offsetWidth; near = Math.min(96, span * 0.3); far = Math.min(240, span * 0.62);
          try { card.setPointerCapture(event.pointerId); } catch { /* pointer already gone */ }
        } else { detach(); return; }
      }
      ev.preventDefault();
      li.dataset.swipe = dx > 0 ? 'complete' : 'delete';
      const reach = Math.abs(dx), slack = magnetic ? 10 : 12;          // once past a stop it takes this much coming back to leave it: a resting finger gives one tick, not a rattle
      const tiered = !!sweep && dx < 0 && li.hasAttribute('data-can-sweep');
      const level = tiered && reach > far - (stop === 2 ? slack : 0) ? 2 : reach > near - (stop >= 1 ? slack : 0) ? 1 : 0;
      if (level !== stop) {
        stop = level;
        if (magnetic) {                    // the card is drawn to the stop (or back under the finger) rather than jumping there
          card.classList.add('snap');
          clearTimeout(snapTimer);
          snapTimer = setTimeout(() => { if (!stop) card.classList.remove('snap'); }, 280);
        }
      }
      // Start here's "Swipe me left for more" goes no further than its steps: an overshoot must not delete the task that teaches it
      const keep = dx < 0 && hintKind(li.dataset.id) === 'left';
      card.style.transform = `translateX(${Math.sign(dx) * (keep && reach > near ? near + (reach - near) * 0.28 : magnetic ? place(reach) : reach)}px)`;
      const inSweep = tiered && level === 1, now = !keep && (tiered ? level === 2 : level === 1);
      if (inSweep !== (li.dataset.zone === 'sweep')) { if (inSweep) { li.dataset.zone = 'sweep'; haptics.play('tick'); sound.play('arm'); } else delete li.dataset.zone; }
      if (now !== armed) { armed = now; li.toggleAttribute('data-armed', armed); if (armed) { haptics.play(dx < 0 ? 'arm' : 'tick'); sound.play('arm'); } }
      if (canStep) {
        const inZone = dx <= -STEPS_AT && !armed;
        // the steps stop arms like every other stop: one tick per crossing, heard as well as felt (an iPhone cannot
        // knock), so a left swipe ticks once for steps and again for delete, as a list's swipe does for sweep and delete
        if (inZone !== (li.dataset.zone === 'steps')) { if (inZone) { li.dataset.zone = 'steps'; haptics.play('tick'); sound.play('arm'); } else delete li.dataset.zone; }
      }
    };
    const settle = () => {
      clearTimeout(snapTimer);
      card.classList.remove('snap');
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
      const speed = pace.at(ev.timeStamp);
      // A quick flick to the right completes without reaching the stop (never to the left: that side deletes).
      if (!armed && fling && ev.type === 'pointerup' && dx > 40 && speed > 0.5) { swipe(li, 'complete', { speed }); return; }
      if (!armed) {
        const openSteps = canStep && dx <= -STEPS_AT && ev.type === 'pointerup';
        const sweepNow = li.dataset.zone === 'sweep' && ev.type === 'pointerup';
        clearTimeout(snapTimer);
        if (sweepNow && sweep(li)) return;          // swept: the screen was redrawn, and the list's new card closes from where this one was let go
        if (openSteps) { delete li.dataset.swipe; onSteps(li, dx); } else settle();
        return;
      }
      const action = dx > 0 ? 'complete' : 'delete';
      if (!fling) { settle(); swipe(li, action); return; }     // the item stays; the action opens something
      swipe(li, action, { speed, armed: true });   // the row's exit continues from where the finger left it, at the speed it was let go; nothing waits
    };
    const cancel = ev => {
      if (ev.pointerId !== event.pointerId) return;
      detach();
      if (mode === 'swipe') { gesture = null; settle(); }
    };
    // A second finger landing calls a swipe off, wherever it is held: lifting then does nothing.
    const second = ev => { if (ev.pointerId !== event.pointerId && mode === 'swipe') cancel(event); };
    addEventListener('pointermove', move, { passive: false });
    addEventListener('pointerup', up);
    addEventListener('pointercancel', cancel);
    addEventListener('pointerdown', second, true);
  });
}

watchItems(content, {
  scrollBox: scroller,
  itemSelector: '.row',
  onDrop: (taskId, beforeId) => { act({ type: 'move_item', listId: current().id, itemId: taskId, beforeId }); render({ lift: taskId, drop: true }); },
  swipe: (li, action, thrown) => {
    const taskId = li.dataset.id;
    if (action === 'delete') removeTask(taskId, li, thrown);
    else setDone(taskId, !('done' in li.dataset), li, thrown);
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
  sweep: li => sweepDone(li.dataset.id, { tile: li }),
  onDrop: (listId, beforeId) => { act({ type: 'move_list', listId, beforeId }); render({ lift: listId, drop: true }); },
  // Right: add to this list without opening it. Left: delete the whole list, after asking.
  swipe: (li, action) => { if (action === 'delete') askDeleteList(li.dataset.id); else openQuickAdd(li.dataset.id); },
});

// Sweeping from the Lists screen redraws it, but the row that was swiped is kept just as it was let go: its card
// takes the new count and ring, and closes over the gold it was showing. So the redraw is never seen: no strip
// blinking out, no "Sweep 0 done". (From the keyboard there is no swipe to close: the card only catches the light.)
function closeSwept(listId, swiped) {
  const fresh = listsEl.querySelector(`.tile-row[data-id="${CSS.escape(listId)}"]`);
  let card = fresh?.querySelector('.tile');
  if (!card) return;
  if (swiped instanceof Element && !calm.matches) {
    const held = swiped.querySelector('.tile');
    if (held !== card) { held.replaceChildren(...card.childNodes); fresh.replaceWith(swiped); }
    card = held;
    void card.offsetWidth;                                           // back on the page exactly as it was, before anything is asked to move
    card.classList.remove('snap');
    card.classList.add('spring');
    card.style.transform = '';
    setTimeout(() => { card.classList.remove('spring'); delete swiped.dataset.swipe; delete swiped.dataset.zone; swiped.removeAttribute('data-can-sweep'); }, 460);
  }
  card.classList.add('swept');
  setTimeout(() => card.classList.remove('swept'), 1000);
}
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
      if (dy > 10 && dy > Math.abs(dx) * 1.5 && box.scrollTop <= 0) {
        pull.active = true; gesture = 'pull'; moved.classList.remove('settle');
        for (const glide of moved.getAnimations?.() ?? []) glide.cancel();        // still gliding home from a pull the other way: the finger has it now
      }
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
      if (armed || deep) { haptics.play('tick'); sound.play(deep ? 'lift' : 'arm'); }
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
    if (commit) { onInsert(items[index]?.dataset.id ?? null); }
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
    if (armed !== spread.armed) { spread.armed = armed; spread.slot.classList.toggle('armed', armed); if (armed) { haptics.play('tick'); sound.play('arm'); } }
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
let navRun = 0;                  // counts slides and nudges, so a late clean-up from one cannot undo the next
let navLeft = null;              // the stand-in still gliding away after a nudge that was let go
let navQueued = 0;               // a flick made while a slide was settling: its direction, played once the list has landed
let navLanding = null;           // while a slide is settling: lands the list at once (a tap on it does not wait for the glide to finish)
const DEPTH = 0.08;
// How far a pane is from the front (0 to 1) drives its dimming and the lag of its title, in CSS.
const setDepth = (pane, far, side) => { pane.style.setProperty('--far', String(far)); pane.style.setProperty('--side', String(side)); };

// A stand-in for the neighbouring list, in its own colour, that travels in beside the open one.
const GHOST_ROWS = 14;           // more than a screenful; the rest of a long list is below the fold until the real one takes over
function ghostPane(list) {
  const pane = el('section', 'pane ghost hue nav-drag');
  tint(pane, list?.color);
  pane.setAttribute('aria-hidden', 'true');
  pane.inert = true;
  const open = list.tasks.filter(t => !t.done), done = list.tasks.filter(t => t.done);
  // The header is built exactly like the real one (index.html, #list-bar), so the two can be swapped unseen.
  const bar = el('header', 'bar');
  const count = el('p', 'count'); fillMeta(count, list, countText(list));
  const row = el('div', 'bar-row'); const back = el('span', 'dock-btn back-btn'); back.append(icon('i-back'));
  const dock = el('nav', 'dock');
  for (const name of ['i-dice', 'i-focus', 'i-more', 'i-plus']) {
    const b = el('span', 'dock-btn' + (name === 'i-plus' ? ' primary' : '')); b.append(icon(name));
    if (name === 'i-focus' && focusSession()) b.dataset.on = '';
    dock.append(b);
  }
  row.append(back, dock);
  const name = el('div', 'title' + (list.icon ? ' has-icon' : ''), list.name); name.dataset.icon = list.icon ?? '';
  const progress = el('div', 'progress'); progress.append(el('i'));
  bar.style.setProperty('--p', String(progressOf(list)));
  const titles = el('div', 'bar-title'); titles.append(name, count);
  bar.append(row, titles, progress);
  const dots = el('nav', 'pager');
  if (state.lists.length > 1 && state.lists.length <= 8) {
    for (const other of state.lists) { const dot = el('span'); if (other.id === list.id) dot.setAttribute('aria-current', 'true'); dots.append(dot); }
  }
  const scroll = el('div', 'scroll');
  // A real field (the pane is inert, so it cannot be used): a browser sets the words in a field a hair differently from plain text.
  // Words typed but not yet added stay in the field from list to list, so they are here too, with their Add button and date chip.
  const capture = el('div', 'capture' + (thought.value.trim() ? ' has-text' : '')); const plus = icon('i-plus'); plus.classList.add('capture-plus');
  const field = el('input'); field.type = 'text'; field.placeholder = thought.placeholder; field.value = thought.value; field.tabIndex = -1;
  const add = el('button', 'add-btn', 'Add'); add.type = 'button'; add.tabIndex = -1;
  capture.append(plus, field, add);
  const rows = el('ol', 'rows'); rows.append(...open.slice(0, GHOST_ROWS).map((task, i) => rowEl(task, i, open)));
  rows.hidden = !open.length;
  const body = el('div', 'ghost-content');          // stands where #content stands, so everything inside is set on the same pixels
  body.append(capture);
  if (!$('thought-when').hidden) { const when = $('thought-when').cloneNode(true); when.removeAttribute('id'); when.tabIndex = -1; body.append(when); }
  body.append(rows);
  if (!open.length) {
    const [title, text] = emptyWords(list);
    const empty = el('div', 'empty'); const art = el('div', 'empty-art'); art.append(emptyArt(emptyKind(list)));
    empty.dataset.kind = emptyKind(list);
    empty.append(art, el('h2', '', title), el('p', '', text));
    ghostNext(empty, list);
    body.append(empty);
  } else ghostNext(body, list);
  if (done.length) {
    const wrap = el('section'), head = el('div', 'done-head');
    const toggle = el('button', 'done-toggle', `${fmt(done.length)} done`); toggle.setAttribute('aria-expanded', String(doneOpen));
    const sweep = el('button', 'sweep-btn'); sweep.append(icon('i-sweep'), el('span'));
    paintSweep(sweep, !open.length);
    for (const b of [toggle, sweep]) { b.type = 'button'; b.tabIndex = -1; }
    head.append(toggle, sweep);
    wrap.append(head);
    if (doneOpen) { const doneRows = el('ol', 'rows done-rows'); doneRows.append(...done.slice(0, Math.max(0, GHOST_ROWS - open.length)).map(task => rowEl(task))); wrap.append(doneRows); }
    body.append(wrap);
  }
  scroll.append(body);
  pane.append(bar, dots, scroll);
  return pane;
}
// The header's two endless lights (the glint crossing +, the beat of a running focus session) keep the real
// header's time, so they are mid-stride in the same place when the real list takes over.
function matchClocks(ghost) {
  const light = node => node?.getAnimations?.({ subtree: true }).find(a => a.effect?.pseudoElement);
  for (const [real, copy] of [[$('fab'), ghost.querySelector('.dock-btn.primary')], [$('focus-open'), ghost.querySelector('.dock-btn[data-on]')]]) {
    const from = light(real), to = light(copy);
    if (from && to && from.startTime != null) to.startTime = from.startTime;
  }
}
// The real list takes the stand-in's place. They show the same thing in the same place, so nothing may move,
// fade or replay here: no row animation, no bar filling up, no icon popping.
function landOnList(target, direction, ghost, { atOnce = false } = {}) {
  navLanding = null;
  openList(target.id, { replace: true });
  listPane.classList.remove('nav-settle');
  listPane.classList.add('nav-drag');
  listPane.style.transform = '';
  setDepth(listPane, 0, 1);
  void listPane.offsetWidth;
  const takeOver = () => {
    listPane.classList.remove('nav-drag'); ghost?.remove(); navBusy = false; if (gesture === 'nav') gesture = null;
    const next = navQueued;
    navQueued = 0;
    if (next) stepList(next);
  };
  if (atOnce) takeOver(); else requestAnimationFrame(takeOver);
  announce(target.name);
}
// Finishes a switch: both panes glide the rest of the way, then the real list takes over.
function settleNav(target, direction, ghost, width = null) {
  navBusy = true;
  navRun++;
  if (navLeft && navLeft !== ghost) { navLeft.remove(); navLeft = null; }
  gesture = 'nav';
  sound.play('nav', { index: state.lists.indexOf(target), direction });
  if (calm.matches || !ghost) { landOnList(target, direction, ghost); return; }
  width ??= listPane.offsetWidth;
  for (const pane of [listPane, ghost]) { pane.classList.remove('nav-drag'); pane.classList.add('nav-settle'); }
  void listPane.offsetWidth;
  listPane.style.transform = `translateX(${-direction * width}px) scale(${1 - DEPTH})`;
  ghost.style.transform = 'translateX(0px) scale(1)';
  setDepth(listPane, 1, direction); setDepth(ghost, 0, direction);
  const timer = setTimeout(() => landOnList(target, direction, ghost), 330);
  navLanding = () => { clearTimeout(timer); landOnList(target, direction, ghost, { atOnce: true }); };
}
// A nudge that was let go too soon: both panes glide back. The glide is only for show, so the next touch is free
// at once: it can swipe a task, scroll, or catch the pane where it is and drag it again.
function cancelNav(direction, ghost) {
  const run = ++navRun, width = listPane.offsetWidth;
  for (const pane of [listPane, ghost]) { pane?.classList.remove('nav-drag'); pane?.classList.add('nav-settle'); }
  void listPane.offsetWidth;
  listPane.style.transform = '';
  setDepth(listPane, 0, direction);
  if (ghost) { ghost.style.transform = `translateX(${direction * width}px) scale(${1 - DEPTH})`; setDepth(ghost, 1, direction); }
  navLeft = ghost;
  if (gesture === 'nav') gesture = null;
  setTimeout(() => {
    ghost?.remove();
    if (navLeft === ghost) navLeft = null;
    if (run === navRun) listPane.classList.remove('nav-settle');
  }, calm.matches ? 0 : 350);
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
  // Both panes are put where the glide starts and laid out there once; the stand-in's light is set to the real one's
  // clock after that, when asking for it restyles nothing. (Asked first, and laid out again after, it cost the tap
  // three passes over the page.)
  const width = listPane.offsetWidth, ghost = ghostPane(target);
  ghost.style.transform = `translateX(${direction * width}px) scale(${1 - DEPTH})`;
  setDepth(ghost, 1, direction);
  app.append(ghost);
  listPane.classList.add('nav-drag');
  void ghost.offsetWidth;
  matchClocks(ghost);
  settleNav(target, direction, ghost, width);
}

// (Watched on the app frame: while the open list is displaced by a drag or a glide back, a touch beside it
// lands on the frame itself, and must still be able to catch the list.)
app.addEventListener('pointerdown', event => {
  if (event.button || event.pointerType === 'mouse' || wide.matches || view !== 'list' || gesture || navBusy) return;
  if (event.target !== app && !listPane.contains(event.target)) return;
  let x0 = event.clientX;
  const y0 = event.clientY, width = listPane.offsetWidth;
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
      navRun++;
      navLeft?.remove(); navLeft = null;
      if (listPane.classList.contains('nav-settle')) {                        // caught while gliding back from the last nudge: carry on from where it is
        const carried = new DOMMatrixReadOnly(getComputedStyle(listPane).transform).m41;
        x0 -= carried; dx += carried;
        listPane.classList.remove('nav-settle');
      }
      listPane.classList.add('nav-drag');
    }
    ev.preventDefault();
    if (ev.timeStamp > lastTime) { speed = (ev.clientX - lastX) / (ev.timeStamp - lastTime); lastX = ev.clientX; lastTime = ev.timeStamp; }
    const direction = dx < 0 ? 1 : -1;
    const target = neighbour(direction);
    if (direction !== ghostDirection) {
      ghost?.remove();
      ghost = target ? ghostPane(target) : null;
      if (ghost) { app.append(ghost); matchClocks(ghost); }
      ghostDirection = direction;
    }
    const shown = target ? dx : dx * 0.2;                                     // nothing that way: resist
    const far = Math.min(1, Math.abs(shown) / width);                          // the leaving list sinks back, the arriving one rises
    listPane.style.transform = `translateX(${shown}px) scale(${1 - far * DEPTH})`;
    setDepth(listPane, far, direction);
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
    if (ev.type === 'pointerup' && target && (Math.abs(dx) > width * 0.3 || flicked)) { haptics.play('tick'); settleNav(target, direction, ghost); }      // (a drag is felt landing; a dot or a key is not)
    else cancelNav(direction, ghost);
  };
  addEventListener('pointermove', move, { passive: false });
  addEventListener('pointerup', up);
  addEventListener('pointercancel', up);
});

// While a slide is settling, the list arriving is still a stand-in that takes no touches. So that third of a
// second is watched here, and nothing asked of the arriving list is lost:
// - a sideways flick is kept, and played the moment the list has landed (flicking through several lists never
//   drops one). It has to be a real one, as for a drag: 30% of the width, or let go at speed. And as for a drag,
//   a touch that starts on a task is that task's, not a page turn (the strips at the edges aside);
// - a tap lands the list at once and goes to whatever it was aimed at.
let flick = null;
const onGhostTask = (x, y) => [...document.querySelectorAll('.pane.ghost .row')].some(row => { const at = row.getBoundingClientRect(); return x >= at.left && x <= at.right && y >= at.top && y <= at.bottom; });
document.addEventListener('touchstart', event => {
  const touch = event.touches[0], x = touch.clientX;
  flick = navBusy && view === 'list' && !wide.matches && event.touches.length === 1 && x >= 24 && x <= innerWidth - 24
    ? { x, y: touch.clientY, dx: 0, dy: 0, far: 0, began: event.timeStamp, lastX: x, lastTime: event.timeStamp, speed: 0, onTask: !inEdgeStrip(x) && onGhostTask(x, touch.clientY) } : null;
}, { passive: true });
document.addEventListener('touchmove', event => {
  if (!flick) return;
  if (event.touches.length !== 1) { flick = null; return; }
  const x = event.touches[0].clientX;
  flick.dx = x - flick.x; flick.dy = event.touches[0].clientY - flick.y;
  flick.far = Math.max(flick.far, Math.hypot(flick.dx, flick.dy));
  if (event.timeStamp > flick.lastTime) { flick.speed = (x - flick.lastX) / (event.timeStamp - flick.lastTime); flick.lastX = x; flick.lastTime = event.timeStamp; }
}, { passive: true });
document.addEventListener('touchend', event => {
  const made = flick;
  flick = null;
  if (!made || view !== 'list' || document.querySelector('dialog[open]')) return;
  if (made.far < 10) { if (event.timeStamp - made.began < 500) handOnTap(made, event); return; }
  const flicked = Math.abs(made.speed) > 0.45 && Math.sign(made.speed) === Math.sign(made.dx);
  if (made.onTask || Math.abs(made.dx) < Math.abs(made.dy) * 1.4 || !(Math.abs(made.dx) > listPane.offsetWidth * 0.3 || flicked)) return;
  const direction = made.dx < 0 ? 1 : -1;
  if (navBusy) navQueued = direction; else stepList(direction);
});
document.addEventListener('touchcancel', () => { flick = null; }, { passive: true });
// A tap made on a list that was still arriving. The stand-in it fell on shows the same things in the same
// places, a little short of home; so the list lands now, and the tap goes to what it was aimed at: a task
// where it was seen, a button of the header where it always is (those sit in the same place on every list).
function handOnTap(made, event) {
  const ghost = document.querySelector('.pane.ghost');
  const short = ghost ? new DOMMatrixReadOnly(getComputedStyle(ghost).transform).m41 : 0;
  if (Math.abs(short) > 44) return;                       // still too far out for anything on it to have been aimed at
  navLanding?.();
  let aim = document.elementFromPoint(made.x - (made.y < scroller.getBoundingClientRect().top ? 0 : short), made.y);
  while (aim && !(aim instanceof HTMLElement)) aim = aim.parentElement;
  aim = aim?.closest('button, a, input, textarea, label') ?? aim;
  if (!aim || !listPane.contains(aim)) return;
  if (event.cancelable) event.preventDefault();           // (the browser's own click would go to whatever lay beneath the stand-in when the finger came down)
  if (aim.matches('input:not([type="checkbox"]), textarea')) aim.focus({ preventScroll: true }); else aim.click();
}

/* ---------- dates typed into a new task ---------- */
// While typing, a chip under the field shows the date it has read ("Fri 3:00 PM"). Tapping the chip keeps the
// words as typed instead. On add, the date words leave the task and become its due date.
function smartDates(input, chip) {
  let off = false, found = null, leaving = null;
  // The chip arriving or leaving moves what is below it: on a list the rows glide; in a sheet the sheet grows.
  const room = change => {
    const sheet = chip.closest('dialog');
    if (sheet) { growSheet(sheet, change); return; }
    const before = calm.matches || !listOnShow() ? null : measure();
    change();
    if (before) playFlip(before);
  };
  const place = on => {
    if (leaving) { leaving.cancel(); leaving = null; }                 // turned round as it left: it is still there
    if (chip.hidden === !on) return;
    if (on || calm.matches) { room(() => { chip.hidden = !on; }); return; }
    // leaving: it shrinks and fades where it is, then the space it took closes
    const exit = leaving = chip.animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'scale(0.9)' }], { duration: 120, easing: MOTION.out, fill: 'forwards' });
    exit.finished.then(() => { if (leaving !== exit) return; leaving = null; room(() => { chip.hidden = true; }); exit.cancel(); }, () => {});
  };
  const paint = () => {
    if (!input.value.trim()) off = false;
    found = off ? null : parseWhen(input.value);
    place(!!found);
    if (!found) return;
    const label = dueLabel(found);
    chip.querySelector('.when-text').textContent = label;
    chip.setAttribute('aria-label', `Due ${label}, read from “${found.found.join(' ')}”. Tap to keep those words instead.`);
  };
  input.addEventListener('input', paint);
  chip.addEventListener('pointerdown', event => event.preventDefault());       // keep the keyboard up
  chip.addEventListener('click', () => { off = true; paint(); sound.play('tick'); input.focus({ preventScroll: true }); announce('Date ignored. The words stay in the task.'); });
  // gone at once (the words it read have just been taken); in an open sheet the room it took closes as one move
  const clear = () => {
    leaving?.cancel(); leaving = null;
    const sheet = chip.closest('dialog');
    if (sheet && !chip.hidden) growSheet(sheet, () => { chip.hidden = true; }); else chip.hidden = true;
  };
  return {
    take() { const got = found; off = false; found = null; clear(); return got; },
    reset() { off = false; found = null; clear(); },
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
  if (scroller.scrollTop) scroller.scrollTop = 0;
  const before = calm.matches ? null : measure();          // (before the date chip goes, so the rows glide for both)
  const when = thoughtWhen.take();
  const id = addTyped(list.id, thought.value, when, { top: true });
  if (!id) return;
  const task = list.tasks.find(t => t.id === id);
  enteringId = id;
  thought.value = '';
  syncCapture();
  render({ before });
  thought.focus({ preventScroll: true });
  sound.play('add');
  ring($('capture'));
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
// A tap ticks the box the finger came down on. The rows close up fast as a task leaves, so a resting finger can have
// the next task slide under it before it lifts, and the click would land on that task's box instead: it is put back.
// The box can also slide out from under a resting finger altogether, so the click lands in the gap between rows or on
// the next task's words: a touch that came down on a box still ticks that box, and nothing else answers it.
let pressedBox = null;
content.addEventListener('pointerdown', event => { pressedBox = event.target.closest('.check')?.querySelector('input') ?? null; }, true);
content.addEventListener('click', event => {
  if (!event.pointerType) return;                     // a key, or the box's own click passed on by its label
  const box = event.target.closest('.check')?.querySelector('input');
  if (box === pressedBox) return;
  if (!box) {
    if (!pressedBox || event.pointerType === 'mouse') return;     // a mouse let go elsewhere has let go of the box
    event.stopPropagation();
  }
  event.preventDefault();
  if (pressedBox?.isConnected && !pressedBox.disabled) pressedBox.click();
}, true);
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

$('done-toggle').addEventListener('click', () => { doneOpen = !doneOpen; sound.play('tick'); savePrefs(); if (doneOpen) revealDone(); else foldDone(); });
// The Done section opens from its top edge down, its first rows rising a little one after another; it closes back up
// before it is hidden. Turned round part-way, either starts from where the edge is drawn.
function revealDone() {
  const from = doneEl.folding ? getComputedStyle(doneEl).clipPath : 'inset(0px 0px 100% 0px)';
  doneEl.folding?.cancel(); doneEl.folding = null;
  render({ flip: false });
  if (calm.matches || doneEl.hidden) return;
  doneEl.animate([{ clipPath: from }, { clipPath: 'inset(0px 0px 0% 0px)' }], { duration: MOTION.move, easing: MOTION.ease });
  riseIn([...doneEl.children].slice(0, 8), { by: 6, duration: MOTION.move });
}
function foldDone() {
  $('done-toggle').setAttribute('aria-expanded', 'false');
  if (calm.matches || doneEl.hidden || doneEl.folding) { if (!doneEl.folding) render({ flip: false }); return; }
  const fold = doneEl.folding = doneEl.animate([{ clipPath: 'inset(0px 0px 0% 0px)' }, { clipPath: 'inset(0px 0px 100% 0px)' }], { duration: MOTION.quick, easing: MOTION.out, fill: 'forwards' });
  fold.finished.then(() => { if (doneEl.folding !== fold) return; doneEl.folding = null; render({ flip: false }); fold.cancel(); }, () => {});
}
$('clear-done').addEventListener('click', () => { if (sweepDone(current().id)) $('title').focus({ preventScroll: true }); });

// Sweeping a list's done tasks away. On your own lists every task swept counts toward Rewards, and a sweep that
// leaves nothing open is a clean sweep: the big moment (see "rewards" below for what is shown).
// `tile`: swept from the Lists screen (the row that was swiped, or true from the keyboard); `pill`: by pulling up.
function sweepDone(listId, { tile = null, pill = false } = {}) {
  const list = state.lists.find(l => l.id === listId);
  const { count, clean, finish } = sweepOf(list);
  if (!count) return false;
  const before = sweptOf(state), teaching = list.tasks.some(t => t.done && t.swept !== true && hintKind(t.id));
  const ops = [{ type: 'clear_done', listId }];
  if (!isGuest(list)) ops.unshift({ type: 'award_sweep', listId });
  const onShow = list === current() && (view === 'list' || wide.matches);          // its tasks are on screen
  const was = onShow ? content.getBoundingClientRect().top : 0, leave = onShow ? doneLeaving() : null;
  const from = sweepOrigin(tile, onShow, pill);
  // The toast lands where the pill was asking: it waits for the pill to step out rather than fading in through it.
  if (!act(ops, { toast: `Swept ${plural(count, 'done task')}`, undo: true, toastDelay: pill ? MOTION.press : 0 })) return false;
  const total = sweptOf(state);
  if (teaching && total > before) { prefs.welcome.counted = true; savePrefs(); }        // Start here's five have counted once (plantAgain)
  if (!pill) sweepCue(count, clean);                                  // (a pull has already answered, at the moment it was let go)
  render({ flip: false });
  // swept clean: until its card has been and gone, the list's rest shows the noise (three rows of waves) that will settle
  if (clean && !calm.matches && list === current()) $('empty').classList.add('unsettled');
  if (onShow) leave?.(settleContent(was, CLOSE));
  if (tile) closeSwept(listId, tile);
  const won = { count: total - before, clean, finish, before, total, counted: total > before, unlocked: earnedBetween(before, total), star: starsAt(total) > starsAt(before), sweeps: cleanSweepsOf(state) };
  unshown.push(...won.unlocked);
  document.dispatchEvent(new CustomEvent('quiet:sweep', { detail: { listId, count, clean, counted: won.counted, total } }));
  // The celebration starts a frame behind the list's own answer, so it cannot hold that up.
  afterPaint(() => celebrateSweep(list, won, from));
  return true;
}
// What a sweep of this list would take: how many done tasks, and whether it would be a clean sweep (nothing left
// open, and something to count: a guest's sweep tidies and earns nothing, and a task counts only the first time
// it is swept, not again after coming back from Recently deleted).
// Start here ends when its last teaching task is swept, whatever the person has added beside them (its second task
// asks for that): that sweep is celebrated as a clean sweep is (`finish`), though the tally counts only a real one.
function sweepOf(list) {
  const done = list?.tasks.filter(t => t.done) ?? [];
  const counts = !isGuest(list) && done.some(t => t.swept !== true);
  const finish = counts && done.length < list.tasks.length && welcomeEnds(list);
  return { count: done.length, clean: counts && (done.length === list.tasks.length || finish), finish };
}
// The sound and the tap of a sweep: a longer brush for more tasks, and for a clean sweep its own chord and pattern.
const sweepCue = (count, clean) => { sound.play(clean ? 'cleansweep' : 'sweep', { count }); haptics.play(clean ? 'cleansweep' : 'sweep'); };
// Where the "+N" of a sweep sets out from: the swiped list's card, the pill a pull let go of, or else the "N done"
// line it used to be, if that is in sight below the list's header (it never sets out over the header, which the
// list scrolls under). Measured before the redraw.
function sweepOrigin(tile, onShow, pill) {
  const node = tile instanceof Element ? tile : pill ? pushEl.querySelector('.push-icon') : onShow && view === 'list' ? $('done-toggle') : null;
  const at = node?.getBoundingClientRect(), below = node === $('done-toggle') ? $('list-bar').getBoundingClientRect().bottom : 0;
  return at && at.width && at.bottom > below + 8 && at.top < innerHeight ? { x: at.left + Math.min(at.width / 2, 60), y: Math.max(at.top + at.height / 2, below + 16) } : null;
}
// The list glides, as one piece, from where it was on screen (`was`, its top edge) to where it rests now: home
// after a pull is let go, and down to its new end when a sweep has shortened it. One transform, run off the
// main thread, so the redraw of a sweep cannot stutter it. Returns how far it has to come.
function settleContent(was, timing = GLIDE) {
  pushHome?.cancel();
  content.style.transform = '';
  const by = content.getBoundingClientRect().top - was;
  if (calm.matches || Math.abs(by) < 0.5) return 0;
  const glide = content.animate([{ transform: `translateY(${-by}px)` }, { transform: 'none' }], timing);
  const clear = () => { if (pushHome === glide) pushHome = null; };
  pushHome = glide;
  glide.finished.then(clear, clear);
  return by;
}
// The done rows on show leave in a quick wave instead of vanishing (which left the screen bare until the rest
// of the list had come down). They are laid over the list where they were, so the list itself is at its new
// length at once, and ride along with its glide. Call this before the redraw, and what it returns after it,
// with how far the list has to come.
function doneLeaving() {
  if (calm.matches) return null;
  const box = scroller.getBoundingClientRect(), frame = listPane.getBoundingClientRect();
  const seen = node => { const at = node.getBoundingClientRect(); return at.bottom > box.top && at.top < box.bottom ? at : null; };
  const head = $('done-wrap').querySelector('.done-head'), headAt = seen(head);
  const rows = doneOpen ? [...doneEl.children].filter(seen) : [];
  if (!headAt && !rows.length) return null;
  const veil = el('div', 'swept-away'), ride = el('div', 'swept-ride');
  const place = (node, at, within) => Object.assign(node.style, { left: `${at.left - within.left}px`, top: `${at.top - within.top}px`, width: `${at.width}px`, height: `${at.height}px` });
  veil.inert = true; veil.setAttribute('aria-hidden', 'true');
  place(veil, box, frame);
  veil.append(ride);
  let label = null, wave = null;
  if (headAt) {
    label = head.cloneNode(true);
    for (const node of label.querySelectorAll('[id]')) node.removeAttribute('id');
    place(label, headAt, box);
    ride.append(label);
  }
  if (rows.length) {
    wave = el('ol', 'rows done-rows');
    const first = rows[0].getBoundingClientRect(), all = doneEl.getBoundingClientRect();
    place(wave, { left: all.left, top: first.top, width: all.width, height: rows.at(-1).getBoundingClientRect().bottom - first.top }, box);
    ride.append(wave);
  }
  return by => {
    wave?.append(...rows);                           // the rows themselves: the redraw has made the list new ones
    listPane.append(veil);
    ride.animate([{ transform: 'none' }, { transform: `translateY(${by}px)` }], { ...CLOSE, fill: 'forwards' });
    label?.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 140, easing: 'ease-out', fill: 'forwards' });
    const step = Math.min(26, 130 / rows.length);
    rows.reverse().forEach((row, i) => row.animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'translateX(96px)' }], { duration: 210, delay: i * step, easing: 'cubic-bezier(0.4, 0, 0.9, 0.7)', fill: 'both' }));   // from the bottom up: the nearest to the finger goes first
    setTimeout(() => veil.remove(), CLOSE.duration + 40);
  };
}

/* ---------- touch: at the end of a list, keep pulling up to sweep its done tasks ----------
   The list follows the finger past its end (1:1 at first, then more and more firmly), a pill rises from the
   bottom edge, and at a firm stop it arms: let go there and the done tasks are swept; let go sooner, or come
   back, and everything glides home. It engages whenever the finger keeps going up once the list is at its end:
   - from a touch that starts there: the browser's scroll is declined, so nothing else moves the list;
   - from a scroll that arrives there mid-gesture: that touch can no longer be declined, so the browser still
     has a hand on the list. Where it would scroll the list back up under a returning finger (Android), its
     scroll is switched off for as long as the pull lasts; where it has carried the list past the end itself
     (iPhone's rubber band), that is measured each frame and taken off what is drawn here.
   A pull is slower than a scroll, and that is how the two are told apart: a scroll that arrives at the end at
   speed starts no pull until the finger slows, and a flick going by never arms it. Once it has armed, with the
   accent pill, the sound and the tick all saying "Release to sweep", letting go sweeps, however briskly the finger
   lifts. What arms it is how far the finger has gone past the end, never what was drawn, so it is the same every time. */
const PUSH_SLOP = 6;              // px past the end before the list follows: small, so the scroll is declined before the phone claims the touch
const PUSH_BACK = 16;             // px the finger must come back before an armed pull lets go again
const PUSH_PACE = 0.45;           // px per ms: faster than this the finger is scrolling or flicking, not pulling
const GLIDE = { duration: 440, easing: 'cubic-bezier(0.32, 0.72, 0, 1)' };         // the list coming home after a pull: quick off the mark, soft landing
const CLOSE = { duration: 500, easing: 'cubic-bezier(0.5, 0, 0.12, 1)' };          // the list closing up after a sweep: it gives the rows a moment to leave first
const pushEl = $('push'), pushFill = pushEl.querySelector('.push-fill'), pushGlyph = pushEl.querySelector('.push-glyph');
// Android stretches a list that is dragged past its end, on top of whatever is drawn here. Both ends of this list
// have pulls of their own (down to add, up to sweep), so the system's effect is off for it. (iPhone's rubber band
// stays: it shows in the scroll position, and is allowed for below.)
if (/Android/.test(navigator.userAgent)) scroller.style.overscrollBehaviorY = 'none';
let push = null;                  // the touch being watched: { x, y, edge, scrolled, track, active, base, travel, far, shown, end, limit, armAt, armed, frame, wait }
let pushHome = null;              // the list gliding to rest after a pull or a sweep, so a new pull can catch it on the way
const sweepable = () => current().tasks.filter(t => t.done).length;
// Words being typed hold the pull off. A field only waiting for the next entry does not: "Add a thought" (it keeps its
// focus, and the keyboard, after each task added), or an empty "Another step" or "New task here". A pull puts it away
// instead, as a native list does when dragged (words typed in "Add a thought" stay there). Nor does a ticked box: the
// app keeps the focus on it after a tick, with no keyboard up and nothing on screen to say a pull would not come.
const typing = at => !!at?.matches?.('textarea, input:not([type="checkbox"]):not([type="radio"])');
const draftWords = () => !!content.querySelector('.draft-text')?.value.trim();
const waiting = at => at === thought || (at.matches('.step-new, .draft-text') && !at.value.trim());
const inField = () => { const at = document.activeElement; return typing(at) && !waiting(at); };
const canPullUp = () => view === 'list' && !gesture && !navBusy && !editingId && !(draft && draftWords()) && !renaming && !inField() && sweepable() > 0;
const scrollEnd = () => scroller.scrollHeight - scroller.clientHeight;
const atEnd = () => scroller.scrollTop >= scrollEnd() - 1.5;
// Follows the finger 1:1 at first, then more and more firmly; never passes `limit`. `unrubber` is its inverse.
const rubber = (travel, limit) => limit * travel / (limit + travel);
const unrubber = (shown, limit) => limit * shown / (limit - shown);
// When something happened, on the page's own clock (a browser that stamps its events on another clock gets the time it was heard instead).
const stamp = event => (Math.abs(performance.now() - event.timeStamp) < 2000 ? event.timeStamp : performance.now());
// How fast the finger is travelling, px per ms over its last 80ms as of `now`: 0 once it has stopped, though no move says so.
function pushPace(track, now) {
  const from = track.findLast(([at]) => at <= now - 80) ?? track[0];
  return Math.abs(track.at(-1)[1] - from[1]) / Math.max(80, now - from[0]);
}
// With no move to say so, the finger has stopped once it has been quiet for three of its usual gaps between moves (40ms at least).
const pushQuiet = track => performance.now() - track.at(-1)[0] >= Math.max(40, 3 * (track.at(-1)[0] - track[0][0]) / (track.length - 1));
// A touch to keep an eye on. `edge` is where the finger was when the list ran out (null while it still has more to show).
const pushWatch = (touch, track, edge) => ({ x: touch.clientX, y: touch.clientY, edge, scrolled: edge == null, track, active: false, armed: false, travel: 0, far: 0, shown: 0, frame: 0, wait: 0 });

// The pill's words, for the real pull and for the gesture demo alike.
function pushWords(count) {
  $('push-pull').textContent = `Pull up to sweep ${fmt(count)} done`;
  $('push-go').textContent = `Release to sweep ${fmt(count)} done`;
}
// Stages: pull (following, not far enough yet), armed, yield (the top-edge gesture has taken over), then one of
// sweep, back (let go early, or came back down) or cancel. Each is announced as a quiet:push event.
function pushStage(stage) {
  const count = sweepable();
  pushEl.dataset.stage = stage;
  pushEl.classList.toggle('leaving', stage !== 'pull' && stage !== 'armed');      // under the finger it moves at once; stepping aside or leaving, it eases
  pushWords(count);
  document.dispatchEvent(new CustomEvent('quiet:push', { detail: { stage, count } }));
}
// Armed or not: the finger far enough past the end, and no longer travelling like a scroll (a flick going by
// does not arm it; the finger slowing to a pull does). `now` is when the move that led here was made; without
// one this is only looking again. "Release to view all lists" at the top edge outranks it, while it is on offer.
function pushArm(now = null) {
  if (!push?.active) return;
  clearTimeout(push.wait);
  const far = push.travel >= push.armAt - (push.armed ? PUSH_BACK : 0);
  const settled = now == null ? pushQuiet(push.track) : pushPace(push.track, now) <= PUSH_PACE;
  push.armed = far && (push.armed || settled);
  if (far && !push.armed) push.wait = setTimeout(pushArm, 20);       // the finger may simply stop, and no move would say so: look again shortly
  const stage = !releaseHint.hidden ? 'yield' : push.armed ? 'armed' : 'pull';
  if (stage === pushEl.dataset.stage) return;
  pushStage(stage);
  if (stage === 'armed') { haptics.play('tick'); sound.play('arm'); announce(`Release to sweep ${plural(sweepable(), 'done task')}.`); }
  push.frame ||= requestAnimationFrame(paintPush);
}
function paintPush() {
  if (!push?.active) return;
  push.frame = 0;
  const still = calm.matches;                                        // Reduce Motion: the pill fades in where it is; the list stays put
  const p = Math.min(1, push.travel / push.armAt);
  const over = Math.max(0, scroller.scrollTop - push.end);           // the browser's own overscroll has already moved the list this far
  push.shown = still ? 0 : Math.max(0, rubber(push.travel, push.limit) - over);
  content.style.transform = push.shown > 0.2 ? `translateY(${-push.shown.toFixed(1)}px)` : '';
  pushEl.style.opacity = pushEl.dataset.stage === 'yield' ? '0' : Math.min(1, p * 2.4).toFixed(2);
  if (still) { pushFill.style.opacity = p.toFixed(2); return; }
  pushEl.style.transform = `translateY(${((1 - p) ** 2 * 30).toFixed(1)}px)`;
  pushFill.style.transform = `scale(${p.toFixed(3)})`;
  pushGlyph.style.transform = `rotate(${((1 - p) * 14).toFixed(1)}deg) scale(${(0.82 + p * 0.18).toFixed(3)})`;
}
function startPush() {
  if (draft) cancelDraft();                // an empty "New task here" closes, as an empty new row does in a native list (first, so the pull measures the list without it)
  const height = scroller.clientHeight, limit = height * 0.42;
  let carried = 0;
  if (pushHome) {                                                    // caught mid-glide: carry on from where the list is
    carried = Math.min(limit - 1, Math.max(0, -new DOMMatrixReadOnly(getComputedStyle(content).transform).m42));
    pushHome.cancel(); pushHome = null;
  }
  // `base` is where the finger counts as level with the end of the list, so travel is measured the same however the touch arrived
  // (`end`: where this list's scroll really stops, which on some screens is a fraction short of the arithmetic)
  Object.assign(push, { active: true, end: Math.min(scrollEnd(), scroller.scrollTop), limit, armAt: Math.max(72, Math.min(120, height * 0.16)), base: push.edge - PUSH_SLOP + unrubber(carried, limit) });
  gesture = 'push';
  if (typing(document.activeElement)) document.activeElement.blur();  // the keyboard goes down as the list is pulled (words typed stay in the field)
  content.classList.remove('settle');
  pushEl.classList.toggle('above-toast', !toast.hidden);
  pushFill.style.opacity = ''; pushFill.style.transform = '';
  listPane.classList.add('pushing');
  // A list that has scrolled under this touch is still in the browser's hands: its scroll is switched off until
  // the pull ends. (Not where it has taken the list past the end itself: that relaxes on its own.)
  listPane.classList.toggle('held', push.scrolled && scroller.scrollTop <= scrollEnd() + 0.5);
  pushStage('pull');
}
// how: 'release' (the finger lifted), 'back' (it came back and on down: a scroll again), 'cancel' (the touch was taken away, or a second finger landed)
function endPush(how) {
  const done = push;
  push = null;
  if (!done?.active) return;
  cancelAnimationFrame(done.frame); clearTimeout(done.wait);
  gesture = null;
  listPane.classList.remove('pushing', 'held');
  // Armed means letting go sweeps, the moment it is armed: the pill, the sound and the tick have all said so. (A steady
  // pull lifts while still on the move, a moment after it armed; a scroll or a flick never arms.)
  const go = how === 'release' && pushEl.dataset.stage === 'armed';
  if (done.far > 12) suppressClick(scroller);
  pushStage(go ? 'sweep' : how === 'release' ? 'back' : how);
  pushEl.style.opacity = '0';
  if (!calm.matches) pushEl.style.transform = go ? 'translateY(-10px) scale(1.06)' : 'translateY(30px)';
  const home = () => settleContent(content.getBoundingClientRect().top);
  if (!go) { home(); return; }
  // The pill has answered. The sweep itself redraws the list, so it waits until that answer is on the screen
  // (two frames) and then runs underneath it: even a slow phone responds to the release at once. Nothing
  // else may begin in between, and the list stays where the finger left it until then.
  const listId = current().id, { count, clean } = sweepOf(current());
  gesture = 'push';
  sweepCue(count, clean);
  afterPaint(() => {
    if (gesture === 'push') gesture = null;
    if (!sweepDone(listId, { pill: true })) home();
  });
}
scroller.addEventListener('touchstart', event => {
  if (push?.active) { if (event.touches.length > 1) endPush('cancel'); return; }
  const touch = event.touches[0];
  const caret = event.target === document.activeElement && typing(event.target);     // moving the text cursor in a field, as for paging
  push = event.touches.length === 1 && !caret && canPullUp() ? pushWatch(touch, [[stamp(event), touch.clientY]], atEnd() ? touch.clientY : null) : null;
}, { passive: true });
scroller.addEventListener('touchmove', event => {
  if (!push) return;
  if (event.touches.length !== 1 || (gesture && gesture !== 'push')) { if (push.active) endPush('cancel'); else push = null; return; }
  const touch = event.touches[0], y = touch.clientY, now = stamp(event), track = push.track;
  track.push([now, y]);
  while (track.length > 2 && track[1][0] <= now - 80) track.shift();
  if (!push.active) {
    const dx = Math.abs(touch.clientX - push.x);
    if (dx > 12 && dx > Math.abs(push.y - y)) { push = null; return; }                 // sideways: paging, or a row's own swipe
    if (!atEnd()) { push.edge = null; push.scrolled = true; return; }                  // the list still has more to show: plain scrolling
    // Where the finger was when the list ran out. A scroll that gets here at speed is still a scroll, and its
    // momentum is no part of a pull: the mark rides along with the finger until it has slowed to a pulling pace.
    if (push.edge == null || y > push.edge || (push.scrolled && pushPace(track, now) > PUSH_PACE)) push.edge = y;
    if (push.edge - y < PUSH_SLOP || !canPullUp()) return;
    startPush();
  }
  if (event.cancelable) event.preventDefault();
  const travel = push.base - y;
  if (travel < -2 * PUSH_SLOP) {                                     // back below where it began: a scroll again, and the same touch can pull again later
    endPush('back');
    push = pushWatch(touch, track, null);
    return;
  }
  push.travel = Math.max(0, travel);
  push.far = Math.max(push.far, push.travel);
  pushArm(now);
  push.frame ||= requestAnimationFrame(paintPush);
}, { passive: false });
scroller.addEventListener('touchend', event => { if (!event.touches.length) endPush('release'); });
scroller.addEventListener('touchcancel', () => endPush('cancel'));
// The browser's own scroll can still move the list a moment after the finger's last move: draw again when it does.
scroller.addEventListener('scroll', () => { if (push?.active) push.frame ||= requestAnimationFrame(paintPush); }, { passive: true });
$('back').addEventListener('click', () => { if (document.activeElement?.matches?.('input, textarea')) document.activeElement.blur(); sound.play('back'); showHome({ fold: true }); });
$('back').addEventListener('mousedown', event => event.preventDefault());   // keeps the keyboard from bouncing before the pane leaves
// A finger coming down on Back wakes the Lists screen out of sight (it is styled and laid out while the finger is still
// down), so the frame that answers the tap does not wait for it. On a long list, the rows a screen or more out of view
// are passed over from then on (as they are once the rows have faded), so that frame paints only the rows near the
// view. A press that comes to nothing lets the screen sleep again and draws the rows again.
$('back').addEventListener('pointerdown', () => {
  if (wide.matches || view !== 'list') return;
  if (!calm.matches && current().tasks.length > 20) passOverFar()();
  if (home.classList.contains('asleep')) home.classList.remove('asleep');
  setTimeout(() => { if (view === 'list' && !morph) { sleepOffScreen(); drawFar(); } }, 1000);
});
// Going back, the list folding away is still drawn over the Lists screen until it lets touches through (a long one
// only once its rows have faded, runMorph). A touch that comes sooner is for the Lists screen, which is already on
// show: it never reaches the list's rows, and the list lets touches through at once, so the tap itself lands there.
for (const type of ['pointerdown', 'touchstart', 'click']) listPane.addEventListener(type, event => {
  if (!listPane.classList.contains('folding')) return;
  event.stopPropagation();
  if (type === 'click') event.preventDefault();
  else listPane.classList.add('let-through');
}, { capture: true, passive: type !== 'click' });
$('pager').addEventListener('click', event => {
  const dot = event.target.closest('button');
  if (!dot || dot.dataset.id === activeId) return;
  const from = state.lists.findIndex(l => l.id === activeId), to = state.lists.findIndex(l => l.id === dot.dataset.id);
  slideToList(state.lists[to], Math.sign(to - from));
});

/* ---------- home events ---------- */
listsEl.addEventListener('click', event => {
  const open = event.target.closest('.tile-open');
  // A double click on a list's name renames it. The first click opened the list and redrew this screen, so the
  // browser never sends a dblclick for the pair; the second click says it is the second.
  if (open && event.detail === 2 && event.target.closest('.tile-name')) { startRename(open.closest('.tile-row').dataset.id, 'tile'); return; }
  if (open) {
    const row = open.closest('.tile-row');
    sound.play('open');
    clearSearch();
    openList(row.dataset.id, { focus: !wide.matches, from: listsEl.contains(row) ? row : listsEl.querySelector(`.tile-row[data-id="${CSS.escape(row.dataset.id)}"]`) });
  }
});
listsEl.addEventListener('keydown', event => {
  const row = event.target.closest('.tile-row');
  if (!row || event.target.matches('input, textarea')) return;      // typing a list's new name: Backspace and + are just keys
  const arrow = event.key === 'ArrowUp' ? -1 : event.key === 'ArrowDown' ? 1 : 0;
  if (event.target.closest('.handle') && arrow) { event.preventDefault(); shiftList(row.dataset.id, arrow); }
  // Keyboard equivalents of the two swipes.
  else if (event.key === 'Delete' || event.key === 'Backspace') { event.preventDefault(); askDeleteList(row.dataset.id); }
  else if (event.key === '+' || event.key === '=') { event.preventDefault(); openQuickAdd(row.dataset.id); }
  // S sweeps the list's done tasks (keyboard twin of the swipe's first stop).
  else if (event.key.toLowerCase() === 's' && !event.ctrlKey && !event.metaKey && !event.altKey && event.target.closest('.tile-open')) {
    event.preventDefault();
    if (!sweepDone(row.dataset.id, { tile: true })) announce('Nothing done to sweep on this list.');
  }
});

// Light blooms under the finger while a list tile is pressed.
listsEl.addEventListener('pointerdown', event => {
  const tile = event.target.closest('.tile');
  if (!tile || touchDown?.echo || event.target.closest('.handle')) return;
  const box = tile.getBoundingClientRect();
  tile.style.setProperty('--lx', `${event.clientX - box.left}px`);
  tile.style.setProperty('--ly', `${event.clientY - box.top}px`);
  tile.classList.add('pressed');
  const lift = () => { tile.classList.remove('pressed'); removeEventListener('pointerup', lift); removeEventListener('pointercancel', lift); };
  addEventListener('pointerup', lift);
  addEventListener('pointercancel', lift);
});

/* ---------- sheets ---------- */
// One cue per action. A sheet's own sounds (rising, leaving) are the smallest in the app, so they give way:
// asked for softly, a cue waits one beat of the event loop and stays silent if the action sounded for itself.
function cueSoft(name) {
  const asked = performance.now();
  queueMicrotask(() => { if (sound.lastAt < asked - 120) sound.play(name); });
}
// How a sheet's own move (rising, leaving, springing home) is laid over its transform. On its own it replaces it, so
// the compositor plays it whatever the page is doing: an added move is played on the main thread, and stood still
// through the frame that opens a sheet (which restyles the whole page) and through any long frame after it. Only
// over a change of height still sliding it (growSheet) is it added, so the two move as one.
const stacking = dialog => dialog.sizing ? 'add' : 'replace';
// A sheet rises from the bottom edge (on a wide screen it settles in from just above). The entrance belongs to
// the act of opening, not to the sheet being open, so nothing can make it play twice.
function sheetArrive(dialog, from = null) {
  dialog.sheetMove?.cancel();
  const frames = calm.matches ? [{ opacity: 0 }, { opacity: 1 }]
    : wide.matches ? [{ opacity: 0, transform: 'translateY(-14px) scale(0.97)' }, { opacity: 1, transform: 'none' }]
    : [{ transform: from ?? 'translateY(100%)' }, { transform: 'none' }];
  const timing = calm.matches ? { duration: 120 } : wide.matches ? { duration: MOTION.move, easing: MOTION.out } : { duration: MOTION.enter, easing: MOTION.drawer, composite: stacking(dialog) };
  const move = dialog.sheetMove = dialog.animate(frames, timing);
  afterMotion(move, () => { if (dialog.sheetMove === move) dialog.sheetMove = null; });
}
// The room's slow drift rests behind a sheet (style.css: body.sheet-up). A class set here rather than a
// body:has() rule in the stylesheet: with that rule every small change anywhere on the page (a spark, a word
// read out) made the engine restyle every text and box on the page.
function restRoom() { document.body.classList.toggle('sheet-up', !!document.querySelector('dialog.sheet[open]')); recolourBar(); }
function openSheet(dialog, { cue = 'sheet' } = {}) {
  if (dialog.open) return;
  syncViewport();
  // still leaving from a moment ago: it turns round from where it is
  const from = dialog.classList.contains('leaving') && !wide.matches && !calm.matches ? `translateY(${sheetY(dialog)}px)` : null;
  dialog.leave?.();
  dialog.classList.remove('dragging');
  dialog.style.transform = '';
  dialog.style.removeProperty('--dim');
  const nested = !!document.querySelector('dialog.sheet[open]');
  settle();                                    // a sheet wears the room's colour (and opening one restyles everything anyway)
  dialog.showModal();
  restRoom();
  dialog.dataset.openedAt = String(performance.now());
  sheetArrive(dialog, from);
  dialog.nested = nested;
  if (cue && !nested) cueSoft(cue);            // a sheet opened from inside a sheet is silent: the first one already spoke (and it leaves silently)
}
// A closing sheet is closed at once (focus, the keyboard and whatever comes next never wait for it) and is then
// shown leaving: the same sheet, no copy, sliding off the way it came. `speed` (px/ms) is the finger's, if one threw it.
function leaveSheet(dialog, { speed = 0 } = {}) {
  if (!dialog.quietClose && !dialog.nested) cueSoft('dismiss');
  dialog.quietClose = false;
  if (!dialog.open) return null;
  const down = sheetY(dialog), height = dialog.offsetHeight, dim = Number(dialog.style.getPropertyValue('--dim') || 1);
  // a sheet closing over another one still open (Bring your lists over Settings) drops out of the top layer under
  // it, and would slide off unseen while the one under it lost its dimming at once: it and its dimming are lifted
  // back up there for the length of the exit
  const under = [...document.querySelectorAll('dialog:modal')].filter(d => d !== dialog);
  const lift = !!HTMLElement.prototype.showPopover && under.length > 0 && under.every(d => !(Number(d.dataset.openedAt) > Number(dialog.dataset.openedAt)));
  dialog.sheetMove?.cancel();
  return () => {                                // run once the sheet has really closed
    dialog.classList.remove('dragging');
    dialog.style.transform = '';
    dialog.style.removeProperty('--dim');
    dialog.classList.add('leaving');
    dialog.inert = true;
    const scrim = el('div', 'sheet-scrim');
    dialog.before(scrim);
    if (lift) {
      scrim.popover = dialog.popover = 'manual';
      try { scrim.showPopover(); dialog.showPopover(); } catch { scrim.removeAttribute('popover'); dialog.removeAttribute('popover'); }
    }
    const exit = calm.matches ? [{ opacity: 1 }, { opacity: 0 }]
      : wide.matches ? [{ transform: 'none', opacity: 1 }, { transform: 'translateY(-10px) scale(0.97)', opacity: 0 }]
      : [{ transform: `translateY(${down}px)` }, { transform: `translateY(${Math.ceil(height * 1.04)}px)` }];     // (in px: a change of height may still end on the way out)
    // about two thirds of the arrival; a thrown sheet keeps the speed it was thrown at
    const duration = calm.matches ? 120 : wide.matches ? MOTION.quick : speed > 0.3 ? Math.max(140, Math.min(260, (height - down) / Math.max(speed, 1.4))) : 240;
    const move = dialog.animate(exit, { duration, easing: MOTION.drawer, fill: 'forwards', composite: calm.matches || wide.matches ? 'replace' : stacking(dialog) });
    const fade = scrim.animate([{ opacity: dim }, { opacity: 0 }], { duration: calm.matches ? 120 : Math.max(duration, 200), easing: MOTION.out, fill: 'forwards' });
    let over = false;
    dialog.leave = () => {
      if (over) return;
      over = true; dialog.leave = null;
      dialog.classList.remove('leaving'); dialog.inert = false; dialog.removeAttribute('popover');
      move.cancel(); scrim.remove();
    };
    afterMotion(move, () => dialog.leave?.());
    fade.finished.catch(() => {});
  };
}
// A sheet whose content changes height (a date chip arriving or leaving) takes its new height in one move: its
// top edge glides there and its buttons stay where the thumb is. A small sheet only (a tall one keeps its height
// and scrolls).
// On a phone nothing is laid out again while it moves, so typing (the keyboard is up) cannot hold it back: the
// sheet takes the larger of its two heights at once (shrinking, it is held at the height it is drawn at until the
// move is over) and is drawn at the other by sliding: its foot then hangs below the bottom edge, under the
// keyboard, while its footer is held where it was drawn and its body is trimmed where the footer begins.
// On a wide screen the sheet hangs from its top, and its round, shadowed bottom edge is on show: that edge follows
// the height, one small layout a frame of a box of a dozen nodes.
// (Mid-move, `sizing.lift()` is how far the slide has the sheet from its place: a drag or a close starts from there.)
function growSheet(dialog, change) {
  const running = dialog?.sizing;
  if (!dialog?.open || calm.matches || dialog.classList.contains('tall') || dialog.classList.contains('dragging')) { running?.end(); change(); return; }
  const foot = dialog.querySelector(':scope > * > .sheet-foot'), body = dialog.querySelector(':scope > * > .sheet-body');
  if (wide.matches || !foot || !body) {
    const was = running ? dialog.getBoundingClientRect().height : dialog.offsetHeight;     // (turned round part-way: from the height on show)
    running?.end();
    change();
    const now = dialog.offsetHeight;
    if (Math.abs(now - was) < 2) return;
    const size = dialog.animate([{ height: `${was}px` }, { height: `${now}px` }], { duration: MOTION.move, easing: MOTION.drawer });
    const sizing = dialog.sizing = { lift: () => 0, end: () => size.cancel() };
    afterMotion(size, () => { if (dialog.sizing === sizing) dialog.sizing = null; });
    return;
  }
  const top = node => node.getBoundingClientRect().top;
  const seen = { top: top(dialog), foot: top(foot) };         // where it is drawn now (turned round part-way: wherever the move has it)
  running?.end();
  change();
  const box = () => ({ top: top(dialog), foot: top(foot), gap: body.getBoundingClientRect().bottom - top(foot) });
  const goal = box();
  const short = (seen.foot - seen.top) - (goal.foot - goal.top);     // how much shorter than it is drawn it has become
  if (Math.abs(short) < 2) return;
  if (short > 0) dialog.style.minHeight = `${dialog.offsetHeight + short}px`;
  const room = short > 0 ? box() : goal;                            // the box it is laid out in for the move
  // drawn as `at`: the sheet slid by `lift`, its footer held `back` from its place, its body trimmed to meet it
  const pose = at => { const lift = at.top - room.top; return { lift, back: at.foot - room.foot - lift }; };
  const from = pose(seen), to = pose(goal);
  const timing = { duration: MOTION.move, easing: MOTION.drawer, fill: 'forwards' };
  const slide = dialog.animate([from, to].map(p => ({ transform: `translateY(${p.lift}px)` })), { ...timing, composite: 'add' });   // on top of an arrival or a finger
  const moves = [slide,
    foot.animate([from, to].map(p => ({ transform: `translateY(${p.back}px)` })), timing),
    body.animate([from, to].map(p => ({ clipPath: `inset(0px 0px ${Math.max(0, room.gap - p.back)}px)` })), timing)];
  const sizing = dialog.sizing = {
    lift: () => from.lift + (to.lift - from.lift) * (slide.effect.getComputedTiming().progress ?? 1),
    end() {
      if (dialog.sizing !== sizing) return;
      dialog.sizing = null;
      dialog.style.minHeight = '';
      for (const move of moves) move.cancel();
    },
  };
  afterMotion(slide, sizing.end);
}
// Where a sheet is drawn, less a change of height that is still sliding it (that slide goes on, added on top).
function sheetY(dialog) { return shownY(dialog) - (dialog.sizing?.lift() ?? 0); }
// A sheet under a finger: it follows from wherever it is (caught mid-entrance, it carries on from there), gives
// less and less upward, lifts its dimming as it comes down, and when let go either leaves at the finger's speed
// or springs home. Where the speed would carry it decides, not only where it was let go.
function sheetDrag(dialog) {
  const pace = speedometer();
  const base = sheetY(dialog), height = dialog.offsetHeight;
  let dy = base;
  dialog.sheetMove?.cancel();
  dialog.classList.add('dragging');
  return {
    to(by, time) {
      pace.add(by, time);
      const raw = base + by;
      dy = raw < 0 ? -rubberBand(-raw, height, 0.2) : raw;
      dialog.style.transform = `translateY(${dy}px)`;
      dialog.style.setProperty('--dim', String(Math.max(0, Math.min(1, 1 - dy / height))));
    },
    end(released, time) {
      const speed = pace.at(time);
      if (released && dy > 0 && speed > -0.2 && dy + speed * 180 > Math.min(height * 0.4, 120)) { dialog.close(undefined, { speed }); return; }
      dialog.classList.remove('dragging');
      dialog.style.transform = '';
      dialog.style.removeProperty('--dim');
      if (calm.matches || Math.abs(dy) < 0.5) return;
      const home = dialog.sheetMove = dialog.animate([{ transform: `translateY(${dy}px)` }, { transform: 'none' }], { duration: MOTION.snapFor, easing: MOTION.snap, composite: stacking(dialog) });
      afterMotion(home, () => { if (dialog.sheetMove === home) dialog.sheetMove = null; });
    },
  };
}
for (const dialog of document.querySelectorAll('dialog.sheet')) {
  const frame = dialog.querySelector('.sheet-frame');
  const grab = el('div', 'sheet-grab'); grab.setAttribute('aria-hidden', 'true');
  frame.prepend(grab);
  const nativeClose = dialog.close.bind(dialog);
  dialog.close = (value, thrown) => {
    if (!dialog.open) return;
    const leave = leaveSheet(dialog, thrown);
    nativeClose(value);
    leave?.();
  };
  dialog.addEventListener('cancel', event => {                          // Escape and the phone's back gesture leave the same way
    event.preventDefault();
    if (!dialog.hasAttribute('data-stay')) dialog.close();              // (a sheet marked data-stay has one way out: its own button)
  });
  dialog.addEventListener('close', restRoom);
  // Drag the handle or the title bar down to dismiss (phones). Buttons in the bar still work as buttons.
  for (const zone of [grab, dialog.querySelector('.sheet-head')].filter(Boolean)) {
    zone.addEventListener('pointerdown', event => {
      if (event.button || wide.matches || !dialog.open || dialog.hasAttribute('data-stay') || event.target.closest('button, input, a')) return;
      const y0 = event.clientY;
      let drag = null;
      const move = ev => {
        if (ev.pointerId !== event.pointerId) return;
        const by = ev.clientY - y0;
        if (!drag && Math.abs(by) > 4) drag = sheetDrag(dialog);
        if (drag) { drag.to(by, ev.timeStamp); ev.preventDefault(); }
      };
      const up = ev => {
        if (ev.pointerId !== event.pointerId) return;
        removeEventListener('pointermove', move); removeEventListener('pointerup', up); removeEventListener('pointercancel', up);
        drag?.end(ev.type === 'pointerup', ev.timeStamp);
      };
      addEventListener('pointermove', move, { passive: false });
      addEventListener('pointerup', up);
      addEventListener('pointercancel', up);
    });
  }
  // The same from the sheet's body, once it is scrolled to the top: a pull down there has nowhere to scroll, so it
  // takes the sheet with it. (Touch events, and only for that one touch: a pointer is taken away once the page scrolls.)
  const body = dialog.querySelector('.sheet-body');
  body?.addEventListener('touchstart', event => {
    if (wide.matches || !dialog.open || dialog.hasAttribute('data-stay') || event.touches.length !== 1 || body.scrollTop > 0) return;
    if (event.target.closest('input, textarea, select, .icon-picks')) return;        // sliders, fields and sideways scrollers keep their own touch
    const y0 = event.touches[0].clientY, x0 = event.touches[0].clientX;
    let drag = null;
    const stop = () => { body.removeEventListener('touchmove', move); body.removeEventListener('touchend', end); body.removeEventListener('touchcancel', end); };
    const move = ev => {
      const by = ev.touches[0].clientY - y0;
      if (!drag) {
        if (ev.touches.length !== 1 || by < -4 || Math.abs(ev.touches[0].clientX - x0) > 12 || body.scrollTop > 0) { stop(); return; }      // a scroll, or not ours
        if (by < 8) return;
        drag = sheetDrag(dialog);
      }
      if (ev.cancelable) ev.preventDefault();
      drag.to(by - 8, ev.timeStamp);
    };
    const end = ev => { stop(); drag?.end(ev.type === 'touchend', ev.timeStamp); if (drag) suppressClick(dialog); };
    body.addEventListener('touchmove', move, { passive: false });
    body.addEventListener('touchend', end);
    body.addEventListener('touchcancel', end);
  }, { passive: true });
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
  if (isGuest(list)) { refuse(); showToast(`${quoted(list.name)} is shared with you. Open it and use List options to leave it.`); return; }
  if (state.lists.length === 1) {
    refuse();
    showToast('This is your only list, so it stays. Make another one first.');
    return;
  }
  const open = list.tasks.filter(t => !t.done).length, done = list.tasks.length - open;
  pendingDeleteId = listId;
  $('confirm-title').textContent = `Delete “${list.name}”?`;
  $('confirm-text').textContent = list.tasks.length
    ? `This deletes the list and the ${plural(list.tasks.length, 'task')} in it (${fmt(open)} open, ${fmt(done)} done). Your other lists are not affected. You can undo for a few seconds afterwards.`
    : 'This list is empty. Your other lists are not affected.';
  openSheet(confirmDialog);
  $('confirm-no').focus();
}
function deleteListNow(listId) {
  const list = state.lists.find(l => l.id === listId);
  if (!list) return false;
  const index = state.lists.indexOf(list);
  const tile = homeOnShow() ? listsEl.querySelector(`.tile-row[data-id="${CSS.escape(listId)}"]`) : null;
  if (!act({ type: 'delete_list', listId }, { toast: `Deleted ${quoted(list.name)}`, undo: true })) return false;
  sound.play('delete'); haptics.play('warn');
  leaveAsCopy(tile);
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
  writeCount($('quick-status'), 'Press Enter to add, and keep going.');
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
    writeCount($('quick-status'), `Added ${plural(quickCount, 'task')}. Keep going, or tap Done.`, { roll: true });
    ring(input);
    sound.play('add');
    render({ flip: false, focus: 'none' });
  } catch (error) { $('quick-status').textContent = error.message; refuse(); }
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
    $('pin-toggle').closest('.setting').hidden = !shortcutsWork();
    if (shareLink?.listId !== list.id) shareLink = null;
    $('share-status').textContent = '';
    renderShare();
  }
  paintListPreview();
  openSheet(listDialog);
  // A new list needs its name typed. List options on a phone open without the keyboard rising over them; the
  // name is one tap away (or a hold on the title) when it is the name that needs changing.
  if (guest || (mode !== 'new' && touchFirst.matches)) $('list-cancel-x').focus({ preventScroll: true });
  else { $('list-name').focus(); if (mode !== 'new') $('list-name').select(); }
}
// The pinned list is reached by a long press on the installed app's icon. Android and desktop installs have that
// menu; iPhone and iPad have none (in the browser, on the Home Screen or in the shell), and the single-file preview
// installs nothing. Where it cannot work, the switch is not offered.
function shortcutsWork() {
  const apple = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  return !STANDALONE && !apple && !window.QuietNative;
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
  haptics.play('tick'); sound.play('lift');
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
  if (save && list && name && name !== list.name) changed = !!act({ type: 'update_list', listId, name }, { toast: `Renamed to ${quoted(name)}`, undo: true });
  render({ flip: false });
  if (changed) {
    sound.play('step');
    const landed = where === 'title' ? $('title') : listsEl.querySelector(`.tile-row[data-id="${CSS.escape(listId)}"] .tile-name`);
    landed?.classList.add('renamed');
    setTimeout(() => landed?.classList.remove('renamed'), 700);
  }
  placeFocus(where === 'title' ? $('title') : listsEl.querySelector(`.tile-row[data-id="${CSS.escape(listId)}"] .tile-open`));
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
scroller.addEventListener('pointerdown', () => { busyAtPress = !!(editingId || draft || renaming || typing(document.activeElement)); }, true);   // (a box just ticked keeps the focus, but no keyboard)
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
      const was = JSON.stringify([current().name, current().color, current().icon ?? '']);
      act({ type: 'update_list', listId: activeId, name, color, ...((current().icon ?? '') !== icon ? { icon } : {}) }, { throws: true });
      listDialog.close();
      if (JSON.stringify([current().name, current().color, current().icon ?? '']) !== was) sound.play('step');
      render({ flip: false });
    }
  } catch (error) {
    $('list-error').textContent = error.message;
    refuse(); shake($('list-name'));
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
  $('sound-toggle').setAttribute('aria-checked', String(!sound.enabled));       // the switch is Quiet mode: on means no sounds
  $('haptics-row').hidden = !haptics.available;                                 // only where the phone can give them
  $('haptics-toggle').setAttribute('aria-checked', String(haptics.enabled));
  $('sounds-' + sound.pack).checked = true;
  $('theme-' + themeChoice()).checked = true;
  $('cards-' + cardChoice()).checked = true;
  $('size-' + (SIZES.includes(prefs.size) ? prefs.size : 'm')).checked = true;
  syncSurfaceControls();
  // the padlocks are rebuilt, so only when what they show can have changed (most openings: nothing has)
  const locks = `${sweptOf(state)} ${themeChoice()} ${sound.pack} ${JSON.stringify(prefs.kept ?? null)}`;
  if (settingsDialog.locks !== locks) { settingsDialog.locks = locks; paintLocks(); }
  paintLook();
  $('open-trash').textContent = `Recently deleted (${trashOf(state).length})`;
  renderAccount();
  renderReminders();
  // Ask the server again each time this screen opens, so a setting changed on the server
  // (such as sign-up being switched on) shows without reloading the app.
  if (!STANDALONE) refreshServerInfo().then(changed => { if (changed && settingsDialog.open) renderAccount(); });
  settingsStatus(storage.volatile ? 'This browser is blocking storage here, so lists will be gone when the page closes.' : '');
  // Rising from the bottom edge, the groups below the first screen cannot be seen until the sheet is up and scrolled:
  // they are drawn once its first frame is on the screen (style.css: #settings-body.later), so the frame that answers
  // the tap styles and lays out only the first. (Faded in, on a wide screen, or turned round: all at once.)
  const later = !wide.matches && !calm.matches && !settingsDialog.open && !settingsDialog.classList.contains('leaving');
  $('settings-body').classList.toggle('later', later);
  openSheet(settingsDialog);
  $('settings-body').scrollTop = 0;
  if (later) afterPaint(() => $('settings-body').classList.remove('later'));
});
$('settings-close').addEventListener('click', () => settingsDialog.close());
$('settings-close-x').addEventListener('click', () => settingsDialog.close());
// Quiet mode. The stored preference is still `sound` (true or absent: sounds play), so earlier choices carry over.
$('sound-toggle').addEventListener('click', () => {
  const quiet = sound.enabled;                  // sounds were on, so this press turns Quiet mode on
  sound.setEnabled(!quiet);
  prefs.sound = !quiet;
  savePrefs();
  $('sound-toggle').setAttribute('aria-checked', String(quiet));
  settingsStatus(quiet ? 'Quiet mode is on. Sound effects are off.' : 'Quiet mode is off. Sound effects are back.');
  if (!quiet) sound.play('done');               // a taste of what just came back
});
// Haptics: a switch of their own, so Quiet mode can silence sound and keep touch (or the other way round).
$('haptics-toggle').addEventListener('click', () => {
  const on = !haptics.enabled;
  haptics.setEnabled(on);
  prefs.haptics = on;
  savePrefs();
  $('haptics-toggle').setAttribute('aria-checked', String(on));
  sound.play('toggle', { on });
  haptics.play('success');                      // a taste of what just came back (switched off, it is already silent)
});
// Sound packs: the one place the list is built. A pack not yet earned is shown as locked (paintLocks, under rewards).
$('sounds-choice').replaceChildren(...SOUND_PACKS.map(([id, name]) => {
  const label = el('label');
  const radio = el('input'); radio.type = 'radio'; radio.name = 'sounds'; radio.value = id; radio.id = 'sounds-' + id;
  const mark = el('i', 'pack-mark'); mark.dataset.pack = id; mark.setAttribute('aria-hidden', 'true');
  const card = el('span', 'pack-card'); card.append(mark, name);
  label.append(radio, card);
  return label;
}));
$('sounds-choice').addEventListener('change', event => {
  if (refuseLocked('sounds', event.target)) return;
  prefs.sounds = sound.setPack(event.target.value);
  savePrefs();
  sound.demo(prefs.sounds);                     // each pack introduces itself
  settingsStatus(`Sounds: ${SOUND_PACKS.find(([id]) => id === prefs.sounds)[1]}.`);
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
  prefs.cards = event.target.value; savePrefs(); restyleAtOnce(() => { applyTheme(); paintLook(); }); sound.play('tick');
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
$('surface-choice').addEventListener('change', event => {
  prefs.surface = event.target.value; savePrefs(); restyleAtOnce(() => { applyTheme(); syncSurfaceControls(); paintLook(); }); sound.play('tick');
  settingsStatus(`Surface: ${prefs.surface === 'glass' ? 'Frosted glass' : 'Solid'}.`);
});
$('glass-level').addEventListener('input', event => { prefs.glass = Number(event.target.value); applyTheme(); syncSurfaceControls(); });
$('glass-level').addEventListener('change', savePrefs);
$('size-choice').addEventListener('change', event => { prefs.size = event.target.value; savePrefs(); applyTheme(); syncViewport(); sound.play('tick'); });
$('theme-choice').addEventListener('change', event => {
  if (refuseLocked('theme', event.target)) return;
  prefs.theme = event.target.value;
  savePrefs();
  // (the Look it leaves or comes back to takes or loses its ring with the rest, not in a fade after the veil)
  swapLook(() => { applyTheme(); paintChrome(); paintLook(); });
  sound.play('theme');
  settingsStatus(`Theme: ${THEMES.find(([id]) => id === prefs.theme)[1]}.`);
});

// Look: ready-made looks, each a theme, a task card style and a surface that belong together, put on with one tap.
// The fine controls (theme, cards, surface and transparency) are one tap deeper, under Fine-tune. A look whose
// theme is not yet earned wears its padlock and total; choosing it puts it on for a few seconds instead, as a
// preview from Rewards does, and says what unlocks it. Nothing is chosen, stored or counted by a preview, and the
// sheet stays where it was scrolled to (what it says is in the footer, outside the part that scrolls).
const LOOKS = [
  ['jewel', 'Jewel box', 'jewel', 'list', 'solid'],
  ['pool', 'Midnight pool', 'noir', 'ocean', 'glass'],
  ['golden', 'Golden hour', 'sunset', 'sunset', 'solid'],
  ['daylight', 'Daylight', 'light', 'paper', 'solid'],
  ['neon', 'Neon nights', 'neon', 'neon', 'glass'],
  ['aurora', 'Northern lights', 'aurora', 'mint', 'glass'],
].map(([id, name, theme, cards, surface]) => ({ id, name, theme, cards, surface }));
const surfaceChoice = () => (prefs.surface === 'glass' ? 'glass' : 'solid');
const lookOn = () => LOOKS.find(look => look.theme === themeChoice() && look.cards === cardChoice() && look.surface === surfaceChoice());
$('look-choice').replaceChildren(...LOOKS.map(look => {
  const label = el('label');
  const radio = el('input'); radio.type = 'radio'; radio.name = 'look'; radio.value = look.id; radio.id = 'look-' + look.id;
  const scene = el('span', 'look-scene chip-' + look.theme);
  scene.dataset.look = look.theme; scene.dataset.surface = look.surface; scene.setAttribute('aria-hidden', 'true');
  const cards = [0, 1, 2].map(() => { const card = el('span', 'card-chip'); card.dataset.cs = look.cards; card.append(el('i'), el('b')); return card; });
  const rung = rungOf('theme', look.theme), lock = el('span', 'lock-at');
  if (rung) lock.append(icon('i-lock'), el('span', '', fmt(rung.at)));
  lock.hidden = true;
  scene.append(el('span', 'look-head'), ...cards, ...(rung ? [lock] : []), el('span', 'look-bar'));
  const card = el('span', 'look-card'); card.append(scene, el('span', 'look-name', look.name));
  label.append(radio, card);
  return label;
}));
// Which look is on (none, once fine-tuned away from all of them), which are still locked, and what Fine-tune holds now.
function paintLook() {
  const on = lookOn();             // (during a preview, the look that is chosen keeps its mark)
  for (const radio of $('look-choice').querySelectorAll('input')) {
    const look = LOOKS.find(l => l.id === radio.value), label = radio.closest('label'), locked = !canUse('theme', look.theme);
    radio.checked = look === on;
    if (label.hasAttribute('data-locked') !== locked) label.toggleAttribute('data-locked', locked);
    const lock = label.querySelector('.lock-at');
    if (!lock || lock.hidden !== locked) continue;
    lock.hidden = !locked;
    // (the picture is hidden from screen readers, so a locked look says its padlock and total in its name)
    if (locked) radio.setAttribute('aria-label', `${look.name}, locked. ${fmt(rungOf('theme', look.theme).at)} tasks cleared unlocks it. Choosing it shows a preview.`);
    else radio.removeAttribute('aria-label');
  }
  const name = (list, id) => list.find(([key]) => key === id)[1];
  const sum = `${name(THEMES, themeChoice())} · ${name(CARD_STYLES, cardChoice())} · ${surfaceChoice() === 'glass' ? `Frosted glass ${glassLevel()}%` : 'Solid'}`;
  if ($('fine-sum').textContent !== sum) $('fine-sum').textContent = sum;
}
$('look-choice').addEventListener('change', event => {
  const look = LOOKS.find(l => l.id === event.target.value);
  if (!canUse('theme', look.theme)) { previewLook(look); return; }
  stopTrying(false);
  endLookPreview();
  Object.assign(prefs, { theme: look.theme, cards: look.cards, surface: look.surface });
  savePrefs();
  swapLook(() => {
    applyTheme(); paintChrome();
    $('theme-' + look.theme).checked = true; $('cards-' + look.cards).checked = true; syncSurfaceControls();
    paintLook();
  });
  sound.play('theme');
  settingsStatus(`Look: ${look.name}.`);
});
// During a preview the chosen look keeps its mark, so tapping it fires no change: that tap means "back to mine".
$('look-choice').addEventListener('click', event => {
  if (trying?.look && event.target.name === 'look' && event.target.value === lookOn()?.id) { stopTrying(); endLookPreview(true); }
});
function previewLook(look) {
  stopTrying(false);
  endLookPreview();
  trying = { theme: look.theme, cards: look.cards, surface: look.surface, look: look.id, timer: setTimeout(() => { stopTrying(); endLookPreview(true); }, TRY_MS) };
  swapLook(() => { applyTheme(); paintChrome(); });
  paintLook();
  sound.play('theme');
  const label = $('look-' + look.id).closest('label');
  label.toggleAttribute('data-trying', true);
  const bar = label.querySelector('.look-bar');
  bar.run = calm.matches ? null : bar.animate([{ transform: 'scaleX(1)' }, { transform: 'scaleX(0)' }], { duration: TRY_MS, easing: 'linear', fill: 'forwards' });
  settingsStatus(`Previewing ${look.name}. Unlocks at ${fmt(rungOf('theme', look.theme).at)} tasks cleared. `);
  const stop = el('button', 'link-btn', 'Stop'); stop.type = 'button';
  stop.addEventListener('click', () => { stopTrying(); endLookPreview(true); });
  $('settings-status').append(stop);
}
// The preview's marks come off. `said`: it ended on its own or by Stop, so the footer says what is back on.
function endLookPreview(said = false) {
  const label = $('look-choice').querySelector('[data-trying]');
  if (!label) return;
  label.removeAttribute('data-trying');
  const bar = label.querySelector('.look-bar');
  bar.run?.cancel(); bar.run = null;
  paintLook();
  if (said) settingsStatus(`Back to ${lookOn()?.name ?? THEMES.find(([id]) => id === themeChoice())[1]}.`);
}
// A fine control touched during a preview: the preview ends first (quietly) and the chosen look is put back, then
// the change is made on top of it as usual. (Every path puts it back: a locked theme is refused and the transparency
// only saves, so neither would.) A theme that can be used is the exception: its own swap starts from what is on show.
function endPreviewForFine(event) {
  if (!trying?.look) return;
  stopTrying(false);
  endLookPreview();
  settingsStatus('');                                // (the preview's words go with it; the change says what it did)
  if (event.target.name === 'theme' && canUse('theme', event.target.value)) return;
  swapLook(() => { applyTheme(); paintChrome(); });
}
for (const type of ['input', 'change']) $('fine-panel').addEventListener(type, endPreviewForFine, true);   // (input: the slider, as the drag starts)
$('fine-panel').addEventListener('change', paintLook);
settingsDialog.addEventListener('close', () => { if (trying?.look) { stopTrying(); endLookPreview(); } });

// Fine-tune and Advanced open what they hold right under them: the panel's edge comes down and the rows below ride
// on it, as one move; closing, they go back up together, and only then is it hidden. With Reduce Motion it is
// simply there or gone.
function unfold(button, open) {
  const panel = $(button.getAttribute('aria-controls'));
  for (const move of panel.moves ?? []) move.cancel();
  panel.moves = null;
  button.setAttribute('aria-expanded', String(open));
  const section = panel.closest('section');
  const riders = [...nextAll(panel), ...nextAll(section)];
  if (calm.matches || !settingsDialog.open) { panel.hidden = !open; return; }
  const timing = { duration: open ? MOTION.move : MOTION.quick, easing: open ? MOTION.ease : MOTION.out };
  if (open) {
    const was = riders.map(node => node.getBoundingClientRect().top);
    panel.hidden = false;
    panel.moves = [panel.animate([{ clipPath: 'inset(0px 0px 100% 0px)' }, { clipPath: 'inset(0px 0px 0% 0px)' }], timing),
      ...riders.map((node, i) => node.animate([{ transform: `translateY(${was[i] - node.getBoundingClientRect().top}px)` }, { transform: 'none' }], timing))];
    riseIn([...panel.children], { by: 6, duration: MOTION.move });
    return;
  }
  const height = panel.offsetHeight;
  const moves = panel.moves = [panel.animate([{ clipPath: 'inset(0px 0px 0% 0px)' }, { clipPath: 'inset(0px 0px 100% 0px)' }], { ...timing, fill: 'forwards' }),
    ...riders.map(node => node.animate([{ transform: 'none' }, { transform: `translateY(${-height}px)` }], { ...timing, fill: 'forwards' }))];
  moves[0].finished.then(() => {
    if (panel.moves !== moves) return;
    panel.hidden = true; panel.moves = null;
    for (const move of moves) move.cancel();
  }, () => {});
}
const nextAll = node => { const after = []; for (let next = node.nextElementSibling; next; next = next.nextElementSibling) after.push(next); return after; };
for (const button of [$('fine-tune'), $('advanced-toggle')]) button.addEventListener('click', () => {
  const open = button.getAttribute('aria-expanded') !== 'true';
  unfold(button, open);
  if (open && button.id === 'advanced-toggle') loadConnections();       // (asked for only when it is to be seen)
  sound.play('tick');
});
// A change of theme is seen arriving rather than cut: the new look is applied at once (so every control under the
// finger is live), and a veil of the old room's colour, laid over everything including the open sheet, dissolves
// into it. Dark to light is a short rise in brightness, never one frame of full light; the veil starts thin enough
// that the screen under it is already there (from 0.9 the first frame was a blank wall of the old colour). Under it
// the new look lands in one piece: the small colour transitions that would replay it as a second wave are held off
// for that frame. (A captured transition was tried here: while it runs, taps are lost, so it is not used.) With
// Reduce Motion, or without a top layer, it is a clean cut: the same hold, no veil (Reduce Motion's short colour
// fades would otherwise replay the change element by element, light text on a sheet already turned light).
// A change of look (a theme, cards, a surface) is styled in one go: nothing on the page or in Settings runs a colour
// transition of its own to catch up with it a moment later.
function restyleAtOnce(apply) {
  const root = document.documentElement;
  root.classList.add('relooking');
  apply();
  getComputedStyle(root).color;                      // the new look is styled now, while nothing transitions
  root.classList.remove('relooking');
}
function swapLook(apply) {
  const was = getComputedStyle(document.documentElement).backgroundColor;
  restyleAtOnce(apply);
  if (calm.matches || !HTMLElement.prototype.showPopover) return;
  const veil = el('div', 'look-veil');
  veil.popover = 'manual'; veil.setAttribute('aria-hidden', 'true'); veil.style.background = was;
  document.body.append(veil);
  try { veil.showPopover(); } catch { veil.remove(); return; }
  afterMotion(veil.animate([{ opacity: 0.6 }, { opacity: 0 }], { duration: MOTION.move + 40, easing: MOTION.out, fill: 'forwards' }), () => veil.remove());
}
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
  recheckRewards();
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
  } else if (server) button = accountsUnmet() ? '' : 'Sign in to sync';
  else text = 'Saved in this browser only. No account, no sync.';
  if (line.textContent !== text) {
    if (line.textContent && !calm.matches) line.animate([{ opacity: 0.35 }, { opacity: 1 }], { duration: 120, easing: 'linear' });
    line.textContent = text;
  }
  if (action.textContent !== button) action.textContent = button;
  action.hidden = !button;
  syncDot(!account || (status.signedOut ?? sync.isSignedOut()) ? 'none' : status.online === false ? 'offline' : (status.pending ?? sync.pending()) ? 'waiting' : 'synced');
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
  // Said, not only shown: from now on what is changed here stays on this device until someone signs in again.
  if (status.signedOut) announce(`Signed out of ${account?.username ?? 'your account'} on this device. Changes made here are kept on this device until you sign in again.`);
  if (status.signedOut && settingsDialog.open) { renderAccount(); renderReminders(); settingsStatus('This device has been signed out.'); }
}
// A small dot beside the app's name: nothing while all is synced; it pulses only after 600ms of waiting (a change that
// syncs quickly shows nothing at all); steady amber while offline; a tick for a moment when the connection is back.
// Always silent.
let dotState = 'none', dotWait = 0, dotDone = 0;
function syncDot(next) {
  const dot = $('sync-dot');
  if (!dot || next === dotState) return;
  const was = dotState;
  dotState = next;
  clearTimeout(dotWait); clearTimeout(dotDone);
  if (next === 'waiting') { dotWait = setTimeout(() => { if (dotState === 'waiting') dot.dataset.state = 'waiting'; }, 600); return; }
  if (next === 'synced' && was === 'offline') { dot.dataset.state = 'back'; dotDone = setTimeout(() => { if (dotState === 'synced') delete dot.dataset.state; }, 1500); return; }
  if (next === 'offline') dot.dataset.state = 'offline'; else delete dot.dataset.state;
}

function localListsExist() {
  try { return !!storage.getItem(STORAGE_KEY); } catch { return false; }
}
function renderAccount() {
  $('account-none').hidden = !!server || !!account;
  const needsLogin = !!server && (!account || sync.isSignedOut());
  $('login-form').hidden = !needsLogin;
  $('account-in').hidden = !account || sync.isSignedOut();
  $('advanced').hidden = $('account-in').hidden;           // (an assistant connects to an account)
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
  if (!$('advanced-panel').hidden) loadConnections();       // (otherwise when Advanced is opened)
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
  state = keep ?? localState();
  activeId = state.lists[0].id;
  hideToast();
  render({ flip: false });
  renderSyncLine();
}
function offerLocalMove() {
  const local = store.load();
  if (local.problem) return;
  const tasks = local.state.lists.reduce((n, l) => n + l.tasks.length, 0), cleared = sweptOf(local.state);
  // (tasks cleared are not copied: the account counts only sweeps it has seen itself, so nobody can hand it a number)
  $('migrate-text').textContent = `This browser has ${plural(local.state.lists.length, 'list')} with ${plural(tasks, 'task')} saved from before you signed in. Copy them into your account? They are added beside what is already there, and the originals stay in this browser.${cleared ? ` Your ${clearedWords(cleared)} stay with this browser too; your account keeps its own count for rewards.` : ''}`;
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
// The browser's lists that fit in the account, in order. The server refuses a copy that would take the account past
// what it may hold (or past its number of lists), and would drop the whole copy without a word here, so only the
// lists that fit are sent and the rest are named. Bring your lists has no such budget signed out, so a browser can
// hold more than an account. A list copied before (the same id) adds nothing and always fits. Recently deleted is
// not counted, as Bring your lists does not count it: the server lets its oldest entries go to make room.
function listsThatFit(lists) {
  const trial = structuredClone(state), fit = [], left = [];
  let size = listsWeight(trial);
  for (const list of lists) {
    const had = trial.lists.length;
    try { applyOp(trial, { type: 'import_lists', lists: [list] }); } catch { left.push(list); continue; }
    const grew = trial.lists.length > had ? JSON.stringify(trial.lists.at(-1)).length + 1 : 0;
    if (size + grew > ACCOUNT_BYTES_MAX - 4096) { trial.lists.length = had; left.push(list); continue; }
    size += grew; fit.push(list);
  }
  return { fit, left };
}
$('migrate-yes').addEventListener('click', () => {
  const local = store.load();
  if (local.problem) { settingsStatus('The lists in this browser could not be read, so nothing was copied.'); return; }
  const { fit, left } = listsThatFit(local.state.lists);
  const copied = fit.length > 0 && act({ type: 'import_lists', lists: fit });
  rememberMoveAsked();
  if (copied) render();
  const still = left.length === 1 ? 'It is still in this browser and returns when you sign out.' : 'They are still in this browser and return when you sign out.';
  settingsStatus(!left.length ? (copied ? 'Copied. The originals are still in this browser and return when you sign out.' : '')
    : !copied ? `Your account has no room for ${left.length === 1 ? 'that list' : 'these lists'}, so nothing was copied. ${still}`
    : `Copied ${fmt(fit.length)} of ${plural(fit.length + left.length, 'list')}. ${left.length === 1 ? quoted(left[0].name) : plural(left.length, 'list')} did not fit in your account. ${still}`);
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
  settle: () => { hideToast(); return sync.settle(); },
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
  openSettings(section) { $('open-settings').click(); $('settings-body').classList.remove('later'); $(section).scrollIntoView({ block: 'start' }); },
});
$('signup-toggle').addEventListener('click', () => { signingUp = !signingUp; $('login-error').textContent = ''; renderAccount(); });
$('login-form').addEventListener('submit', async event => {
  event.preventDefault();
  const error = $('login-error'), submit = $('login-submit');
  error.textContent = '';
  submit.disabled = true;
  submit.textContent = signingUp ? 'Creating your account…' : 'Signing in…';       // waiting is said, and nothing is emptied until the answer
  try {
    const stuck = accountTools.blocks($('login-name').value, 'Below,');
    if (stuck) { error.textContent = stuck; return; }
    const body = { username: $('login-name').value, password: $('login-password').value };
    if (signingUp) body.setupCode = $('login-setup').value;
    const result = await api('POST', signingUp ? '/api/signup' : '/api/login', body);
    if (!result.ok) { error.textContent = result.data?.error ?? 'That did not work. Try again.'; refuse(); shake($('login-password')); return; }
    if (account && account.username !== result.data.user.username) sync.stop({ forget: true });
    $('login-password').value = ''; $('login-setup').value = '';
    signingUp = false;
    if (!(await enterAccount(result.data.user.username))) { error.textContent = 'Signed in, but your lists could not be loaded. Check the connection and try again.'; return; }
    renderAccount();
    renderReminders();
    if (prefs.pushOn && pushReady() && Notification.permission === 'granted') ensureReminders();     // this device already allowed them: keep them going for this account
    settingsStatus('Signed in. Your lists now sync.');
    sound.play('open');                         // (a way in: 'done' belongs to tasks)
    // the account section is brought to the top of the sheet and the signed-in panel rises into it
    $('account')?.scrollIntoView({ block: 'start', behavior: calm.matches ? 'auto' : 'smooth' });
    riseIn($('account-in').children);
    accountTools.showCode(result.data.recoveryCode);          // a new account gets its recovery code, shown this once
  } catch {
    error.textContent = 'Could not reach the server. Check the connection and try again.';
  } finally { submit.disabled = false; submit.textContent = signingUp ? 'Create account' : 'Sign in'; }
});
// Said when changes made here could not be sent, so letting go of the account now would lose them.
function notReached(waiting, next) {
  return `${plural(waiting, 'change')} ${waiting === 1 ? 'has' : 'have'} not reached your account yet. ${next} Signing out now would lose ${waiting === 1 ? 'it' : 'them'}.`;
}
$('logout').addEventListener('click', async () => {
  // Changes still on their way (and what an Undo offer was holding back) are sent first, and their answers waited for.
  const logout = $('logout');
  if (logout.disabled) return;
  hideToast();
  if (sync.pending()) settingsStatus(`Sending ${plural(sync.pending(), 'change')} to your account first…`);
  logout.disabled = true;
  const waiting = await sync.settle().finally(() => { logout.disabled = false; });
  if (waiting) { settingsStatus(notReached(waiting, 'Check the connection, then sign out again.')); return; }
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
      const before = from.tasks.length;
      const row = content.querySelector(`.row[data-id="${CSS.escape(taskId)}"]`);
      if (!act({ type: 'transfer_item', listId: from.id, itemId: taskId, toListId: list.id }, { toast: `Moved to ${quoted(list.name)}`, undo: true, toastDelay: 140 })) return;
      editingId = null;
      sound.play('move');
      // it leaves toward the side its new list is on, as paging there would travel; the toast waits for the sheet to clear
      const toward = state.lists.indexOf(list) > state.lists.indexOf(from) ? 1 : -1;
      if (from.tasks.length < before) sendOff(row, 'move', { toward });
      rollDelay = calm.matches ? 0 : 140;
      render({ skip: taskId });
      if (!calm.matches) $('pager').querySelector(`[data-id="${CSS.escape(list.id)}"]`)?.animate([{ transform: 'scale(1.6)' }, { transform: 'scale(1)' }], { duration: MOTION.popFor, delay: 120, easing: MOTION.pop });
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
  // Settings steps aside first, so the colours can be seen arriving and the Undo is on show while it can be used
  settingsDialog.quietClose = true;
  settingsDialog.close();
  if (!act(ops, { toast: `${b.textContent.trim()} colours on ${plural(own.length, 'list')}`, undo: true, toastDelay: 140 })) return;
  sound.play('theme');                          // (a fanfare is a reward's voice; this is the look changing)
  render({ flip: false });
  if (!calm.matches) listsEl.querySelectorAll('.tile').forEach((tile, i) => tile.animate([{ opacity: 0.4, transform: 'scale(0.97)' }, { opacity: 1, transform: 'none' }], { duration: MOTION.enter, delay: 120 + Math.min(i, 7) * MOTION.stagger * 1.5, easing: MOTION.out, fill: 'backwards' }));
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
const DAY_NAME = { weekday: 'short', day: 'numeric', month: 'short' };
const dayName = day => { const [y, m, d] = day.split('-').map(Number); return wordDate(new Date(y, m - 1, d), DAY_NAME); };
whenIdle(() => dayName(localDay(new Date())));       // (its formatter is made while nothing is going on, not on the tap)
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
  sound.play(due ? 'due' : 'tick');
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
  $('due-remind').setAttribute('aria-checked', String(next)); sound.play('toggle', { on: next }); syncDueRemind();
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
function openAgenda() { renderAgenda(); openSheet(agendaDialog); agendaDialog.querySelector('.agenda-item, [data-close]')?.focus(); }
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
  // the last pick leaves upward as the new one rolls in from below
  if (line.textContent && !calm.matches) {
    const old = el('div', 'pick-task pick-old', line.textContent);
    old.setAttribute('aria-hidden', 'true');
    line.before(old);
    afterMotion(old.animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'translateY(-14px) scale(0.97)' }], { duration: MOTION.quick, easing: MOTION.out, fill: 'forwards' }), () => old.remove());
  }
  line.textContent = task.text;
  if (!calm.matches) line.animate([{ opacity: 0, transform: 'translateY(14px) rotate(-3deg) scale(0.94)' }, { opacity: 1, transform: 'none' }], { duration: MOTION.popFor, easing: MOTION.pop });
  $('pick-note').textContent = open.length > 1 ? `One of ${fmt(open.length)} open here. The rest can wait.` : 'The only one left on this list.';
  $('pick-again').disabled = open.length < 2;
  return true;
}
$('pick').addEventListener('click', () => {
  if (editingId) finishEdit({ refocus: false });
  pickedId = null;
  if (!rollPick()) { refuse(); showToast('Nothing open on this list to pick from.'); return; }
  tint(pickDialog, current()?.color);
  openSheet(pickDialog);
  sound.play('pick');
  $('pick-done').focus();
});
$('pick-again').addEventListener('click', () => { if (rollPick()) sound.play('pick'); });
pickDialog.addEventListener('close', () => { $('pick-task').textContent = ''; });         // the next pick starts fresh rather than rolling over this one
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

/* ---------- rewards: tasks cleared, the ladder, and the moments a sweep earns ----------
   One number drives everything: tasks cleared, the done tasks a person has swept away. Rewards unlock at fixed
   totals of it (rewards.js). Finishing a list's last task is a small moment and an invitation; sweeping is what
   earns. A sweep that leaves tasks open rolls its "+N" into a small pill; one that leaves none is a clean sweep,
   with the chosen finale over a card; a sweep that reaches a reward is followed by an unlock card. All of it
   starts only from the person's own sweep (never from changes arriving from elsewhere), steps aside at a touch,
   and is taken back by Undo. */
const FIRST_RUNG = { at: 0, kind: 'finale', id: 'confetti', name: 'Confetti' };      // the finale that is there from the start
const PATH = [FIRST_RUNG, ...REWARD_LADDER];
const FINALES = PATH.filter(rung => rung.kind === 'finale').map(rung => rung.id);
const finaleChoice = () => (FINALES.includes(prefs.finale) ? prefs.finale : 'confetti');
const choiceOf = kind => (kind === 'theme' ? themeChoice() : kind === 'sounds' ? sound.pack : finaleChoice());
// Before rewards had totals, themes and sound packs were free to choose and finales were earned by clearing whole
// lists. The first time this version runs on a device it notes what was in use, and those stay unlocked here for
// good, so nobody loses the look they have. (Balloons is gone: a choice of it falls back to Confetti.)
const EARLIER_FINALE_AT = { fireworks: 3, petals: 10, poppers: 15, stars: 25, supernova: 50 };      // in lists cleared, as it was counted then
// The version before those finales had two others, earned at the same counts: a device still on one of them keeps
// the finale that took its place.
const EARLIER_FINALE_NAMES = { gems: 'petals', aurora: 'stars' };
if (!prefs.kept) {
  const was = EARLIER_FINALE_NAMES[prefs.finale] ?? prefs.finale;
  prefs.finale = clearedOf(state) >= (EARLIER_FINALE_AT[was] ?? Infinity) ? was : 'confetti';      // what was really playing: a finale had to be earned to be in use
  prefs.kept = { theme: themeChoice(), sounds: sound.pack, finale: prefs.finale };
  savePrefs();
}
// A reward can be chosen once its total is reached (or it was kept from before). What is in use is never taken away.
const canUse = (kind, id) => isUnlocked(kind, id, sweptOf(state), prefs.kept) || choiceOf(kind) === id;
// Makes a reward the one in use. Whether it may be is the caller's business (see canUse).
function useReward(kind, id) {
  if (kind === 'theme') { stopTrying(false); prefs.theme = id; swapLook(() => { applyTheme(); paintChrome(); }); }
  else if (kind === 'sounds') prefs.sounds = sound.setPack(id);
  else prefs.finale = id;
  savePrefs();
}
const lockedWords = rung => `${rung.name} unlocks at ${fmt(rung.at)} tasks cleared. ${fmt(rung.at - sweptOf(state))} to go.`;
const clearedWords = total => `${fmt(total)} ${total === 1 ? 'task' : 'tasks'} cleared`;
const toNext = total => { const to = progressTo(total); return `${fmt(to.left)} to ${to.next.name}`; };
const STAR_WORDS = 'Another 500. A star for that.';
// A line that is read out after another ends with one full stop, never two (the star's words bring their own).
const sentence = words => (/[.!?]$/.test(words) ? words : `${words}.`);
// What a sweep reached, as the pill and the clean-sweep card both say it: one or two by name, more as a number.
const unlockedWords = rungs => `${rungs.length > 2 ? `${rungs.length} rewards` : rungs.map(rung => rung.name).join(' and ')} unlocked`;
// The line of news under a count. A star just collected is shown, not only named.
const sayNews = (node, words, star) => node.replaceChildren(...(star ? [icon('i-star')] : []), words);

// A ring that fills toward the next reward (the same drawing as a list's own ring on the Lists screen).
function ringEl(share) {
  const ring = document.createElementNS(SVG, 'svg'); ring.setAttribute('viewBox', '0 0 36 36'); ring.setAttribute('class', 'ring'); ring.setAttribute('aria-hidden', 'true');
  for (const name of ['ring-track', 'ring-arc']) {
    const c = document.createElementNS(SVG, 'circle');
    c.setAttribute('cx', '18'); c.setAttribute('cy', '18'); c.setAttribute('r', '15'); c.setAttribute('pathLength', '100'); c.setAttribute('class', name);
    ring.append(c);
  }
  setShare(ring, share);
  return ring;
}
const setShare = (node, share) => (node.querySelector('.ring-arc') ?? node).style.setProperty('--p', String(Math.round(share * 100)));
// A reward shown small: a theme in its own colours, a sound pack as its voice in bars, a finale as its own mark.
function swatchEl(rung) {
  const box = el('span', 'rw-swatch'); box.dataset.kind = rung.kind;
  if (rung.kind === 'theme') box.append(el('span', 'theme-chip chip-' + rung.id));
  else if (rung.kind === 'sounds') { const mark = el('i', 'pack-mark'); mark.dataset.pack = rung.id; box.append(mark); }
  else box.append(icon('i-fin-' + rung.id));
  return box;
}
const chipWords = total => (total ? `${fmt(total)} cleared` : 'Rewards');
// On the Lists screen: tasks cleared, in a ring that fills toward the next reward. It opens Rewards. It is the same
// button from one redraw to the next: its ring fills on, and its number is left alone while a sweep counts it up.
function tallyChip(fresh = false) {
  const total = sweptOf(state), stars = starsAt(total);
  let chip = $('tally-chip');
  if (!chip) {
    chip = el('button', 'pulse-chip tally-chip'); chip.type = 'button'; chip.id = 'tally-chip';
    chip.append(ringEl(progressTo(total).share), el('span', 'chip-words', chipWords(total)));
    if (fresh) chip.classList.add('fresh');
  }
  setShare(chip, progressTo(total).share);
  const words = chip.querySelector('.chip-words');
  if (!counting.has(words)) words.textContent = chipWords(total);
  let gold = chip.querySelector('.tally-stars');
  if (stars && !gold) { gold = el('span', 'tally-stars'); gold.append(icon('i-star'), el('span', '')); chip.append(gold); }
  if (gold && !stars) gold.remove();
  else if (gold) gold.lastElementChild.textContent = fmt(stars);
  const named = total ? `${chipWords(total)}. Rewards: ${toNext(total)}` : `Rewards: ${clearedWords(total)}, ${toNext(total)}`;  // its shown words first
  chip.setAttribute('aria-label', `${named}${stars ? `, ${plural(stars, 'gold star')}` : ''}`);
  return chip;
}
let bannerTimer = 0;
function showBanner(title, text) {
  $('banner-title').textContent = title;
  $('banner-text').textContent = text;
  const banner = $('banner');
  showSoft(banner);
  clearTimeout(bannerTimer);
  bannerTimer = setTimeout(() => hideSoft(banner), 4200);
}
// Plays a one-shot animation class on a node, from its start, and takes the class off again afterwards (so it
// cannot replay when the node is next shown): when its animation ends, or after `ms` where other animations
// on the node would end first. Only a run still playing has to be restarted, which costs a layout; one that has
// ended has already lost its class.
function playOnce(node, name, ms = 0) {
  if (node.classList.contains(name)) { node.classList.remove(name); void node.offsetWidth; }
  node.classList.add(name);
  const done = () => node.classList.remove(name);
  node.playing ??= {};
  clearTimeout(node.playing[name]);                     // (a run started over is not cut short by the last one's timer)
  if (ms) node.playing[name] = setTimeout(done, ms); else node.addEventListener('animationend', done, { once: true });
}
// A small ring of sparks from the middle of something.
function puff(node, count, reach) {
  const from = node.getBoundingClientRect(), frame = app.getBoundingClientRect();
  if (!from.width) return;
  for (let i = 0; i < count; i++) {
    const spark = el('span', 'spark'), angle = (i / count) * Math.PI * 2 + Math.random() * 0.5, far = reach * (0.6 + Math.random() * 0.4);
    spark.style.left = `${from.left - frame.left + from.width / 2 - 3}px`;
    spark.style.top = `${from.top - frame.top + from.height / 2 - 3}px`;
    spark.style.setProperty('--bx', `${Math.cos(angle) * far}px`);
    spark.style.setProperty('--by', `${Math.sin(angle) * far}px`);
    spark.style.setProperty('--br', `${Math.random() * 300}deg`);
    app.append(spark);
    setTimeout(() => spark.remove(), 650);
  }
}
// Finishing a list's last open task: a small cheer, and the way to the big one made plain (the Sweep button steps
// forward). Nothing is earned yet. Called only for the person's own tick, never for changes from another device.
function allDoneMoment(list) {
  document.dispatchEvent(new CustomEvent('quiet:moment', { detail: { kind: 'alldone', listId: list.id } }));
  if (calm.matches || list !== current() || $('empty').hidden) return;
  playOnce($('empty'), 'cheer', 900);
  playOnce($('clear-done'), 'invite', 700);
  setTimeout(() => puff($('empty-art'), 14, 56), 300);          // (once the row it would land on has gone: style.css)
}

/* What a sweep shows. `won`: { count, clean, before, total, counted, unlocked (rungs this sweep reached), star, sweeps },
   and `news` (the rungs its unlock card will show) once it is being celebrated. */
const tallyPill = $('tally'), momentEl = $('moment'), sweepCard = $('sweep-card'), unlockCard = $('unlock-card');
const momentUp = () => !momentEl.hidden && !momentEl.classList.contains('leaving');
const CHORD = 360;                   // ms from here to the moment the clean-sweep sound lands on its held chord: the card's count, ring and finale start on it
const ENTER = 140;                   // ms the clean-sweep card waits, so the swept rows are seen leaving before the room dims
const COUNT = 560;                   // ms its count takes to go up; the finale waits for it, so nothing is thrown over the number while it counts
const bloom = momentEl.querySelector('.moment-bloom');
let momentTimers = [];               // everything a celebration has still to do, so a touch, a new sweep or Undo can call it off
let pendingUnlock = null;            // rungs whose card follows the clean-sweep card
let shownUnlock = null;              // rungs on the unlock card now
let unshown = [];                    // rungs the person's own sweeps reached whose card has not been on screen yet: a celebration
                                     // cut short (by the next sweep, Rewards or Undo) leaves them here for the next one to show
const usedNow = new Map();           // kind -> what was in use before "Use it now", until the next sweep: Undo may have to put it back
let momentFrom = null;               // what had focus when a card came up: it has it back when the card goes
let momentLeave = 0;                 // the card that is leaving is put away when its exit is over
const later = (ms, run) => { const timer = setTimeout(run, ms); momentTimers.push(timer); return timer; };
const counting = new WeakMap();         // node -> the frame of a count in progress (its own name: the preview puts every module in one script)
// Counts a number up on screen. With Reduce Motion, or nothing to count, it is simply there. `landed` runs once, on
// the frame the number first shows its new value (well before the count's last frame: it slows into it).
function roll(node, from, to, write, ms = 560, landed = null) {
  cancelAnimationFrame(counting.get(node) ?? 0);
  counting.delete(node);
  if (calm.matches || from === to) { node.textContent = write(to); landed?.(); return; }
  const start = performance.now();
  const step = now => {                     // (a frame's time can fall a little before `start`: never a "-0", never one less)
    const p = Math.min(1, Math.max(0, (now - start) / ms)), value = Math.round(from + (to - from) * (1 - (1 - p) ** 3));
    node.textContent = write(value);
    if (value === to && landed) { landed(); landed = null; }
    if (p < 1) counting.set(node, requestAnimationFrame(step)); else counting.delete(node);
  };
  counting.set(node, requestAnimationFrame(step));
}
// The line under a count says where things stand for the number beside it: where they stood while it still shows
// the old total, and the news as the count lands. Then it turns over the way numbers roll, the old words going up
// as the new ones come up from below, both in one place (never a blank line between them). With Reduce Motion it
// simply changes. Whoever calls a turn off writes the line themselves (standNews).
function turnNews(node, words, star) {
  for (const running of node.getAnimations({ subtree: true })) running.cancel();
  if (calm.matches) { sayNews(node, words, star); return; }
  const stack = el('span', 'news-turn'), was = el('span'), now = el('span');
  was.append(...node.childNodes); was.setAttribute('aria-hidden', 'true');
  sayNews(now, words, star);
  stack.append(was, now);
  node.replaceChildren(stack);
  const timing = { duration: MOTION.quick + 40, easing: MOTION.out, fill: 'both' };
  was.animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'translateY(-45%)' }], timing);
  now.animate([{ opacity: 0, transform: 'translateY(45%)' }, { opacity: 1, transform: 'none' }], timing).finished.then(() => { if (stack.isConnected) sayNews(node, words, star); }, () => {});
}
const standNews = (node, words) => { for (const running of node.getAnimations({ subtree: true })) running.cancel(); sayNews(node, words, false); };
// A line that will turn over keeps room for the longer of its two sayings from the start (as the number beside it
// does: fitTotal), so what it sits in never jumps wider, or narrower, in the frame the news comes: only the words move.
// (Read from the layout, which an entrance's transform does not change; call it while the line is on screen.)
function roomForNews(node, words, star) {
  node.style.minWidth = '';
  const was = [...node.childNodes], before = node.offsetWidth;
  sayNews(node, words, star);
  const after = node.offsetWidth;
  node.replaceChildren(...was);
  node.style.minWidth = `${Math.max(before, after)}px`;
}
// Calls off whatever a celebration is showing or was about to show. Nothing still to come happens; what is on
// show goes as it would anyway, only sooner (a card leaves, the pill steps out, a finale fades where it is).
function clearMoments() {
  for (const timer of momentTimers) clearTimeout(timer);
  momentTimers = [];
  pendingUnlock = shownUnlock = null;
  hideSoft(tallyPill, { quick: true });
  leaveMoment();
  for (const fly of document.querySelectorAll('.plus-fly')) afterMotion(fly.animate([{ opacity: 1 }, { opacity: 0 }], { duration: MOTION.press, fill: 'forwards' }), () => fly.remove());
  stopFinale($('finale'));
  settleChip();
}
// Undo after a sweep: its cards go quietly, and a reward put to use from its unlock card goes back to what was in
// use before, if the total no longer reaches it. (Call once the lists are back as they were.)
function takeBackRewards() {
  clearMoments();
  recheckRewards();
  usedNow.clear();
}
// The total went down: after Undo, when the account's copy counted a sweep for less than this device did (another
// device changed the list meanwhile, or swept it first), or when another tab saved an older copy. What "Use it now" put
// to use since the last sweep, and news not yet shown, keep only what the total still reaches.
function recheckRewards() {
  const total = sweptOf(state);
  for (const [kind, was] of usedNow) if (!isUnlocked(kind, choiceOf(kind), total, prefs.kept)) { useReward(kind, was); usedNow.delete(kind); }
  unshown = unshown.filter(rung => total >= rung.at);
}
// Called a frame after the person's own sweep has redrawn the list. `from`: where its "+N" sets out from.
function celebrateSweep(list, won, from) {
  clearMoments();
  if (!won.counted) { $('empty').classList.remove('unsettled'); return; }        // a guest's sweep tidies; there is nothing to show for it
  usedNow.clear();
  // the card shows what this sweep reached and anything an earlier one reached but was cut short before showing
  // (still reached, and not already put to use from Rewards meanwhile)
  unshown = [...new Set(unshown)].filter(rung => sweptOf(state) >= rung.at && choiceOf(rung.kind) !== rung.id).sort((a, b) => a.at - b.at);
  won.news = [...unshown];
  if (!calm.matches) {                      // the count on the Lists screen answers, gently; it counts up with the card (a pill does its own counting)
    const chip = $('tally-chip');
    chip.querySelector('.chip-words').textContent = chipWords(won.clean ? won.before : won.total);
    playOnce(chip, 'swept', 1000);
    chip.animate([{ transform: 'none' }, { transform: 'scale(1.07)', offset: 0.3 }, { transform: 'none' }], { duration: 900, easing: 'cubic-bezier(0.16, 1, 0.3, 1)' });
  }
  if (won.clean) showCleanSweep(list, won); else showTally(won, from, list);
}
// A total in a ring is drawn smaller the more figures it has (style.css); sized for the largest it will show, so it
// keeps one size while it counts up.
const fitTotal = (node, upTo) => node.style.setProperty('--chars', String(fmt(upTo).length));
// The count on the Lists screen goes up together with the card's, not ahead of it (beside a pill it is simply at the
// new total: two numbers counting at once would be one too many); and a celebration cut short never leaves it part-way.
const rollChip = won => roll($('tally-chip').querySelector('.chip-words'), won.before, won.total, chipWords);
function settleChip() {
  const words = $('tally-chip').querySelector('.chip-words');
  cancelAnimationFrame(counting.get(words) ?? 0);
  counting.delete(words);
  words.textContent = chipWords(sweptOf(state));
}
// A sweep with tasks still open: quick, small, and out of the way. A pill above the toast shows the total; the
// "+N" travels to it from where the done tasks were, and the number counts up. Tapping it opens Rewards.
function showTally(won, from, list) {
  const was = progressTo(won.before), now = progressTo(won.total), reached = won.unlocked.length > 0;
  const news = won.news.length ? unlockedWords(won.news) : won.star ? STAR_WORDS : toNext(won.total);
  const words = total => `${fmt(total)} cleared`, share = reached || won.star ? 1 : now.share;
  standNews($('tally-next'), toNext(won.before));               // (the news comes as the count lands)
  $('tally-plus').textContent = `+${fmt(won.count)}`;
  tallyPill.setAttribute('aria-label', `${clearedWords(won.total)}. ${sentence(news)} Open Rewards.`);
  announce(`${clearedWords(won.total)}. ${sentence(news)}`);          // (the toast says what was swept; this, what it came to)
  tallyPill.classList.toggle('above-toast', !toast.hidden);
  tallyPill.classList.remove('caught');
  tallyPill.toggleAttribute('data-star', won.star);
  // it arrives showing where things stood; when the "+N" lands it is caught, the number counts up and the ring moves on
  $('tally-total').textContent = words(won.before);
  setShare(tallyPill, was.next === now.next ? was.share : 0);
  showSoft(tallyPill);
  roomForNews($('tally-next'), news, won.star);
  document.dispatchEvent(new CustomEvent('quiet:moment', { detail: { kind: 'tally', count: won.count, total: won.total, star: won.star } }));
  const land = () => {
    tallyPill.classList.add('caught');
    roll($('tally-total'), won.before, won.total, words, 560, () => turnNews($('tally-next'), news, won.star));
    setShare(tallyPill, share);
    if (won.news.length) later(COUNT + 400, () => showUnlock(won.news));      // once the news has been seen in the pill
  };
  if (calm.matches) land();                 // (with Reduce Motion nothing travels or counts: the new total is simply there)
  else {
    // where its ring will rest: read from the layout, which its entrance (a transform) does not move
    const ring = tallyPill.querySelector('.tally-ring'), frame = app.getBoundingClientRect();
    const to = { x: frame.left + tallyPill.offsetLeft + tallyPill.clientLeft + ring.offsetLeft + ring.offsetWidth / 2,
      y: frame.top + tallyPill.offsetTop + tallyPill.clientTop + ring.offsetTop + ring.offsetHeight / 2 };
    later(from ? flyPlus(`+${fmt(won.count)}`, list, from, to) : 140, land);
  }
  later(calm.matches ? 4200 : 3400, () => hideSoft(tallyPill));
}
// The "+N" of a sweep travels on an arc from where the done tasks were to the counter, in the swept list's own
// colour (from the Lists screen that is not the open list's). It drops away at once and slows into the pill, so it
// is soon off whatever it started over. Returns how long it takes.
function flyPlus(text, list, from, to) {
  const frame = app.getBoundingClientRect(), fly = el('span', 'plus-fly'), chip = el('b', 'hue', text);
  fly.setAttribute('aria-hidden', 'true');
  tint(chip, list.color);
  fly.style.left = `${from.x - frame.left}px`; fly.style.top = `${from.y - frame.top}px`;
  fly.append(chip);
  app.append(fly);
  const ms = Math.round(Math.min(520, 300 + Math.hypot(to.x - from.x, to.y - from.y) * 0.3)), gone = () => fly.remove();
  // across at an even pace and down quickly at first: the two together make the arc
  fly.animate([{ transform: 'translateX(0)' }, { transform: `translateX(${to.x - from.x}px)` }], { duration: ms, easing: 'cubic-bezier(0.4, 0, 0.6, 1)', fill: 'forwards' });
  chip.animate([{ transform: 'translateY(0) scale(0.8)', opacity: 0 }, { transform: `translateY(${(to.y - from.y) * 0.25}px) scale(1)`, opacity: 1, offset: 0.15 }, { transform: `translateY(${to.y - from.y}px) scale(0.72)`, opacity: 0.9 }],
    { duration: ms, easing: 'cubic-bezier(0.2, 0.7, 0.3, 1)', fill: 'forwards' }).finished.then(gone, gone);
  return ms;
}
// One of the two cards, over a dimmed screen. The toast (and its Undo) stays above the dimming, within reach.
// While it is up, nothing behind it can be reached (applyView), and Back closes it. `clean`: a clean sweep's card,
// over a room turned down further (an unlock card that follows it keeps that room).
let handing = 0;                     // the card handing over to the next is put away when its exit is over
const HAND = 280, HAND_CALM = 200;   // ms one card takes to hand over to the next (style.css: --t-hand)
function openMoment(card, { clean = false } = {}) {
  const turning = momentUp();                                                       // one card follows the other: the dimming stays as it is
  const from = turning ? [sweepCard, unlockCard].find(other => other !== card && !other.hidden) : null;
  clearTimeout(handing);
  for (const other of [sweepCard, unlockCard]) { other.classList.remove('handing'); other.hidden = other !== card && other !== from; }
  if (from) {                                // it settles back and blurs away while the next one rises in over it (stylesheet)
    from.classList.add('handing');
    handing = setTimeout(() => { from.hidden = true; from.classList.remove('handing'); }, (calm.matches ? HAND_CALM : HAND) + 40);
  }
  momentEl.dataset.face = card === unlockCard ? 'unlock' : 'sweep';
  card.classList.toggle('turning', turning);
  if (!turning) {                            // (still leaving from a moment ago: it turns round from where it is)
    clearTimeout(momentLeave);
    if (momentEl.hidden) momentFrom = document.activeElement;
    momentEl.classList.remove('leaving');
    momentEl.classList.toggle('clean', clean);
    momentEl.hidden = false;
    app.classList.add('moment-up');
  }
  applyView();
  recolourBar();
  holdBack();
  momentEl.dataset.openedAt = String(performance.now());
}
function closeMoment() {
  if (!momentUp()) return;
  for (const timer of momentTimers) clearTimeout(timer);
  momentTimers = [];
  pendingUnlock = null;
  settleChip();
  leaveMoment();
  // the noise turned down: as the last card of a clean sweep leaves, the rows behind it are seen settling to a still line
  const rest = $('empty');
  if (rest.classList.contains('unsettled')) {
    rest.classList.remove('unsettled');
    playOnce(rest, 'settle', 2600);
  }
}
// A card that is up leaves: the room's light comes back first and its colour after it, the card fades and settles back,
// and what is behind is in reach again at once. It is gone (hidden) once that is over, unless a new card turned it round.
function leaveMoment() {
  if (!momentUp()) return;
  momentEl.classList.add('leaving');
  applyView();
  recolourBar();
  giveBackFocus();
  clearTimeout(momentLeave);
  momentLeave = setTimeout(() => {
    momentEl.hidden = true;
    momentEl.classList.remove('leaving', 'clean');
    app.classList.remove('moment-up');
    bloom.classList.remove('on');
    releaseBack();
  }, calm.matches ? 130 : MOTION.quick + 40);
}
// As a card goes, focus goes back to where it was (or, if that was drawn again or put away meanwhile, as the Sweep
// button is once the list is swept, to the screen's title).
function giveBackFocus() {
  const at = document.activeElement;
  if (at && at !== document.body && !momentEl.contains(at)) return;
  const there = momentFrom?.isConnected && !momentFrom.closest('[inert]') && momentFrom.getClientRects().length > 0;
  const back = there ? momentFrom : view === 'list' ? $('title') : $('new-list');
  back.focus({ preventScroll: true });
}
// Back (the phone's or the browser's) closes a card that is up, as it would a sheet, rather than leaving the screen
// under it: while a card is up there is one more step in the history, taken back again when the card goes.
let backStep = false, stepping = false, restep = false;
function holdBack() {
  if (backStep) return;
  if (stepping) { restep = true; return; }            // (the last card's step is still being taken back: this one follows it)
  try { history.pushState({ moment: true }, ''); backStep = true; } catch { /* a host may refuse: Escape and a touch still close it */ }
}
function releaseBack() {
  restep = false;
  if (!backStep) return;
  backStep = false;
  if (!history.state?.moment) return;                 // the history has moved on past it meanwhile: it is left where it is
  stepping = true;
  history.back();
}
addEventListener('popstate', () => {
  if (stepping) { stepping = false; if (restep && !momentEl.hidden) { restep = false; holdBack(); } return; }
  if (!backStep) return;
  backStep = false;
  if (!momentUp()) return;
  sendAway();
});
// A touch on the clean-sweep card moves things along: to the unlock card if one is waiting, or out of the way.
function nextMoment() {
  if (pendingUnlock) showUnlock(pendingUnlock); else closeMoment();
}
// The person sends a card away (a touch, Later, Escape or Back). Moving on to an unlock card, that card speaks for
// itself; otherwise the card goes with the soft sound a sheet makes leaving. (A card that leaves by itself, or goes
// with an Undo or a new sweep, goes quietly: the one cue is theirs.)
function sendAway() {
  if (momentEl.dataset.face === 'sweep' && pendingUnlock) { showUnlock(pendingUnlock); return; }
  cueSoft('dismiss');
  if (momentEl.dataset.face === 'sweep') closeMoment(); else closeUnlock(false);
}
// A clean sweep: the big moment. The swept rows are seen leaving, then the room dims and a calm card arrives with
// the sound, already saying what was cleared; on its held chord the count goes up, the ring closes on the next
// reward and a light comes up behind the card, and as the count lands the chosen finale plays over everything. It
// leaves by itself, or at a touch.
function showCleanSweep(list, won) {
  const was = progressTo(won.before), now = progressTo(won.total), reached = won.unlocked.length > 0;
  const share = reached || won.star ? 1 : now.share, news = won.news.length ? unlockedWords(won.news) : won.star ? STAR_WORDS : toNext(won.total);
  standNews($('sweep-next'), toNext(won.before));               // (the news comes as the count lands)
  $('sweep-count').textContent = won.finish ? 'What you added is still on the list' : won.sweeps === 1 ? 'Your first clean sweep' : `${fmt(won.sweeps)} clean sweeps`;
  sweepCard.querySelector('.moment-title').textContent = won.finish ? 'You’ve got it' : 'Clean sweep';
  sweepCard.toggleAttribute('data-star', won.star);
  sweepCard.classList.remove('landed');
  tint($('sweep-plus'), list.color);
  const open = () => {
    openMoment(sweepCard, { clean: true });
    document.dispatchEvent(new CustomEvent('quiet:moment', { detail: { kind: 'cleansweep', count: won.count, total: won.total, sweeps: won.sweeps, star: won.star } }));
  };
  // the finale opens from the ring, as if closing it set it off
  const finale = () => {
    const ring = sweepCard.querySelector('.moment-ring').getBoundingClientRect(), frame = app.getBoundingClientRect();
    runFinale(finaleChoice(), hueOf(list), $('finale'), { x: ring.left - frame.left + ring.width / 2, y: ring.top - frame.top + ring.height / 2 });
  };
  const land = () => {
    sweepCard.classList.add('landed');
    // Swept from the keyboard, what had focus is behind the card now, out of reach: the card takes it (once it is in
    // view), so it is read out and Tab goes on to its button. It still leaves in its own time; focus then goes back.
    if (usingKeyboard && !momentEl.contains(document.activeElement)) sweepCard.focus({ preventScroll: true });
    roll($('sweep-total'), won.before, won.total, fmt, COUNT, () => turnNews($('sweep-next'), news, won.star));
    setShare($('sweep-arc'), share);
    rollChip(won);
    // a light comes up behind the card
    const card = sweepCard.getBoundingClientRect(), stage = momentEl.getBoundingClientRect();
    Object.assign(bloom.style, { left: `${card.left + card.width / 2 - stage.left}px`, top: `${card.top + card.height / 2 - stage.top}px` });
    bloom.classList.add('on');                // (taken off when the card has gone, so it comes up afresh each time)
    if (calm.matches) finale(); else later(COUNT, finale);
  };
  $('sweep-plus').textContent = `+${fmt(won.count)}`;
  fitTotal($('sweep-total'), won.total); $('sweep-total').textContent = fmt(won.before);
  setShare($('sweep-arc'), was.next === now.next || reached ? was.share : 0);
  pendingUnlock = won.news.length ? won.news : null;
  announce(`${won.finish ? 'Start here, done' : 'Clean sweep'}. ${clearedWords(won.count)}, ${fmt(won.total)} in all. ${sentence(news)}`);
  if (calm.matches) { open(); land(); } else { later(ENTER, open); later(CHORD, land); }
  offerShare(list, won, pendingUnlock ? 3400 : calm.matches ? 5200 : 4400);
}
// The clean-sweep card's one quiet action: a picture of the moment to share, or to save where sharing a file is not
// possible (share-card.js). It shows the count, the day and the room, never a task or the list's name. The drawing
// starts as the finger lands. While the button is touched or has focus (a keyboard's or a screen reader's) the card
// does not leave from under it; let go, it takes its whole stay again.
let sweepShot = null;                // the clean sweep on the card: { color, count, at, stay (ms), leave (its timer), image (a promise) }
const shareBtn = $('sweep-share');
function offerShare(list, won, stay) {
  sweepShot = { color: list.color, count: won.count, at: new Date(), stay, leave: later(stay, nextMoment), image: null };
  const share = canShareFiles();
  // In the iPhone shell a download link saves nothing (store/ios/README.md): there it is offered only to share.
  shareBtn.hidden = !share && !!window.QuietNative;
  shareBtn.setAttribute('aria-label', share ? 'Share a picture of this clean sweep' : 'Save a picture of this clean sweep');
  shareBtn.title = share ? 'Share' : 'Save image';
  shareBtn.querySelector('use').setAttribute('href', share ? '#i-share' : '#i-save');
  shareBtn.removeAttribute('aria-busy');
}
const onSweepCard = shot => sweepShot === shot && momentUp() && momentEl.dataset.face === 'sweep';
function holdSweep() {
  if (!sweepShot) return;
  clearTimeout(sweepShot.leave);
  sweepShot.leave = 0;
}
function letSweepGo(shot = sweepShot) {
  if (!shot || shot.leave || !onSweepCard(shot) || shareBtn.getAttribute('aria-busy') === 'true') return;
  shot.leave = later(shot.stay, nextMoment);
}
function sweepImage(shot) {
  if (!shot.image) {
    const probe = el('i', 'hue');
    probe.hidden = true;
    tint(probe, shot.color);
    document.body.append(probe);
    const colours = cardColours(probe, document.documentElement.dataset.theme);
    probe.remove();
    shot.image = cardImage(cardWords(shot.count, shot.at), colours);
  }
  return shot.image;
}
async function shareSweep() {
  const shot = sweepShot;
  if (!shot || shareBtn.getAttribute('aria-busy') === 'true') return;
  holdSweep();
  shareBtn.setAttribute('aria-busy', 'true');
  let made = true;
  try { await shareOrSave(await sweepImage(shot)); } catch { made = false; }
  shareBtn.removeAttribute('aria-busy');
  if (!onSweepCard(shot)) return;                     // the card went meanwhile (Undo, a new sweep)
  if (made) { nextMoment(); return; }
  // said where it can be seen, on the card's foot line, and the card goes on its way as it would have
  $('sweep-count').textContent = 'The picture could not be made.';
  refuse();
  announce('The picture could not be made.');
  letSweepGo(shot);
}
shareBtn.addEventListener('pointerdown', () => { holdSweep(); if (sweepShot) sweepImage(sweepShot).catch(() => {}); });
shareBtn.addEventListener('focus', holdSweep);
shareBtn.addEventListener('blur', () => letSweepGo());
shareBtn.addEventListener('pointercancel', () => letSweepGo());
const UNLOCK_WORDS = { finale: 'A new finale for your clean sweeps.', theme: 'A new look for the whole app.', sounds: 'A new voice for every sound.' };
// A sweep reached one reward or several: one card says what, shows each, and offers to put them to use.
function showUnlock(rungs) {
  for (const timer of momentTimers) clearTimeout(timer);
  momentTimers = [];
  pendingUnlock = null; shownUnlock = rungs;
  unshown = unshown.filter(rung => !rungs.includes(rung));
  hideSoft(tallyPill, { quick: true });
  settleChip();
  const one = rungs.length === 1 ? rungs[0] : null;
  unlockCard.dataset.count = String(rungs.length);
  $('unlock-kicker').textContent = one ? 'Unlocked' : '';               // (several: the title says it)
  $('unlock-title').textContent = one ? one.name : `${rungs.length} rewards unlocked`;
  $('unlock-text').textContent = one ? UNLOCK_WORDS[one.kind] : 'Use them now, or choose later under Rewards.';
  $('unlock-at').textContent = `You've cleared ${fmt(sweptOf(state))} ${sweptOf(state) === 1 ? 'task' : 'tasks'}.`;
  $('unlock-use').textContent = one ? 'Use it now' : 'Use them now';
  $('unlock-list').replaceChildren(...rungs.map(rung => {
    const li = el('li');
    li.append(swatchEl(rung), el('b', '', rung.name), el('small', '', `${REWARD_KINDS[rung.kind]} · ${fmt(rung.at)} cleared`));
    return li;
  }));
  openMoment(unlockCard);
  unlockCard.scrollTop = 0;
  unlockCard.toggleAttribute('data-scrolls', unlockCard.scrollHeight > unlockCard.clientHeight + 1);
  sound.play('unlock'); haptics.play('unlock');
  announce(one ? `Unlocked: ${one.name}. ${UNLOCK_WORDS[one.kind]}` : `${rungs.length} rewards unlocked: ${rungs.map(rung => rung.name).join(', ')}.`);
  document.dispatchEvent(new CustomEvent('quiet:moment', { detail: { kind: 'unlock', ids: rungs.map(rung => rung.id) } }));
  // a look, or a listen, at what was just earned: a new finale plays from its own mark on the card
  const finale = rungs.findLast(rung => rung.kind === 'finale');
  if (finale) {
    const mark = $('unlock-list').querySelector(`.rw-swatch[data-kind="finale"]`).getBoundingClientRect(), frame = app.getBoundingClientRect();
    later(260, () => runFinale(finale.id, hueOf(current()), $('finale'), { x: mark.left - frame.left + mark.width / 2, y: mark.top - frame.top + mark.height / 2 }));
  }
  if (one?.kind === 'sounds') later(1150, () => sound.demo(one.id));
  $('unlock-use').focus({ preventScroll: true });
}
// "Use it now" puts the newest reward of each kind on the card to use; "Later" (or a tap outside) only closes it.
function closeUnlock(use) {
  const rungs = shownUnlock;
  if (!rungs) return;
  shownUnlock = null;
  stopFinale($('finale'));
  closeMoment();
  if (use) {
    const newest = new Map(rungs.map(rung => [rung.kind, rung]));
    for (const rung of newest.values()) { usedNow.set(rung.kind, choiceOf(rung.kind)); useReward(rung.kind, rung.id); }
    if (newest.has('sounds')) sound.demo(sound.pack); else sound.play(newest.has('theme') ? 'theme' : 'tick');
    announce(`${[...newest.values()].map(rung => rung.name).join(', ')} in use.`);
  }
}
momentEl.addEventListener('click', event => {
  if (performance.now() - Number(momentEl.dataset.openedAt) < 450) return;      // the second tap of a double tap on Sweep is not an answer
  if (event.target.closest('#sweep-share')) shareSweep();
  else if (event.target.closest('#unlock-use')) closeUnlock(true);
  else if (momentEl.dataset.face === 'sweep' || event.target.closest('#unlock-later') || !event.target.closest('.moment-card')) sendAway();
});
document.addEventListener('keydown', event => {
  if (!momentUp() || document.querySelector('dialog[open]')) return;        // (a sheet opened over a card keeps its own keys)
  if (event.key === 'Escape') { event.preventDefault(); sendAway(); }
  else if (event.key === 'Tab' && momentEl.dataset.face === 'unlock') {          // the card's two buttons hold the keyboard while it is up
    event.preventDefault();
    (document.activeElement === $('unlock-use') ? $('unlock-later') : $('unlock-use')).focus({ preventScroll: true });
  }
}, true);
tallyPill.addEventListener('click', openRewards);
// The pills that sit above the toast (this one, and a pull's) sit above all of it, however many lines it takes.
new ResizeObserver(() => { if (!toast.hidden) app.style.setProperty('--toast-h', `${toast.offsetHeight}px`); }).observe(toast);
// A new pull at the end of the list wants the spot above the toast for its own pill: this one steps out at once.
document.addEventListener('quiet:push', event => { if (event.detail.stage === 'pull') hideSoft(tallyPill, { quick: true }); });

/* The Rewards sheet: the total, what is next, and the whole path. */
const rewardsDialog = $('rewards-dialog');
const TRY_MS = 6000;                 // how long a previewed theme stays on show
function openRewards() {
  clearMoments();
  const note = $('trying');                  // (left on the sheet as it went, so nothing on it vanished on the way out)
  clearTimeout(note.leaving); note.hidden = true; note.removeAttribute('data-off');
  $('rewards-body').style.removeProperty('--note-room');
  renderRewards();
  // The path is built once and kept: opening only repaints the rungs whose state has changed. It is below the fold
  // while the sheet rises from the bottom edge, so it is drawn once the sheet's first frame is on the screen (the
  // frame that answers the tap lays out only the part that comes into view first), and the rungs below the first
  // screen are drawn as they near the view (style.css: .rung). (Faded in, on a wide screen, or turned round on its
  // way out, the whole sheet is in view: all there at once.)
  const later = !wide.matches && !calm.matches && !rewardsDialog.open && !rewardsDialog.classList.contains('leaving');
  if ($('rw-path').children.length) paintPath(); else fillPath();
  $('rw-path').classList.toggle('unshown', later);
  openSheet(rewardsDialog);
  $('rewards-body').scrollTop = 0;
  if (later) afterPaint(() => $('rw-path').classList.remove('unshown'));
}
function renderRewards() {
  const total = sweptOf(state), to = progressTo(total), stars = starsAt(total), sweeps = cleanSweepsOf(state);
  fitTotal($('rw-total'), total); $('rw-total').textContent = fmt(total);
  setShare($('rw-arc'), to.share);
  $('rw-next').textContent = to.next.kind === 'star' ? 'Next: a gold star' : `Next: ${to.next.name}`;
  $('rw-left').textContent = `${fmt(to.left)} to go`;
  $('rw-stars').hidden = !stars;
  $('rw-stars').replaceChildren(icon('i-star'), el('span', '', plural(stars, 'gold star')));
  $('rw-sweeps').textContent = `${fmt(sweeps)} clean ${sweeps === 1 ? 'sweep' : 'sweeps'}`;
  renderWeek();
}
function fillPath() {
  $('rw-path').replaceChildren(...PATH.map(rung => {
    const li = el('li', 'rung'); li.dataset.kind = rung.kind; li.dataset.id = rung.id;
    const main = el('button', 'rung-main'); main.type = 'button';
    main.append(el('b', '', rung.name), el('small'), el('i', 'rung-bar'));
    const play = el('button', 'preview-btn'); play.type = 'button';
    play.append(icon('i-play'), el('span', '', 'Preview'));
    li.append(swatchEl(rung), main, play);
    return li;
  }));
  paintPath();
}
// The streak as a rhythm: the last seven days as dots, today last (filled: something finished; hollow: a quiet day,
// absorbed; faint: nothing, or today not yet), how many of them, the best streak once this one is not it, and,
// while a quiet day is on show, what it means. (Only the streak going now has quiet days.)
function renderWeek() {
  const { streak, best, week, active } = rhythmOf(state), quiet = streak > 0 && week.some(d => d.state === 'quiet');
  $('rw-streak').textContent = streak ? `${streak}-day streak` : 'No streak yet';
  [...$('rw-week').querySelector('.rw-dots').children].forEach((dot, i) => { dot.dataset.state = week[i].state; });
  $('rw-week-count').textContent = active ? `${active} of 7 days` : '';             // (an empty week is only its dots: nothing to count yet)
  $('rw-week').setAttribute('aria-label', `${active} of the last 7 days${quiet ? ', and a quiet day, which keeps the streak going' : ''}`);
  $('rw-best').hidden = best <= streak;
  $('rw-best').textContent = `Best: ${plural(best, 'day')}`;
  $('rw-quiet').hidden = !quiet;
}
// Short phrases joined by dots that, on a narrow phone, wrap between phrases and never inside one. Each dot keeps
// together with the phrase after it, and a dot that would start a line is drawn just out of sight (CSS), so no line
// starts or ends with one. `state` (Tap to use, In use, 33 to go) always has a line of its own: every rung reads the
// same way and stands the same height.
function phrases(words, state) {
  const line = el('span', 'phrases'), inner = el('span');
  const piece = (w, i) => { const p = el('span', 'piece'); if (i) p.append(el('span', 'sep', '· ')); p.append(el('span', 'phrase', w)); return p; };
  inner.append(...[...words, ...(state ? [state] : [])].flatMap((w, i) => [...(i ? [' '] : []), piece(w, i)]));
  if (state) inner.lastChild.classList.add('state');
  line.append(inner);
  return line;
}
// Each rung's state, written onto the rows already there, so choosing one never rebuilds (or moves) the list:
// in use, unlocked (tap to use), next (with progress), or locked (and what unlocks it).
// (A rung whose state reads as it did last time is left as it is: nothing on it is rebuilt or restyled.)
function paintPath() {
  const total = sweptOf(state), to = progressTo(total);
  for (const li of $('rw-path').children) {
    const rung = PATH.find(r => r.kind === li.dataset.kind && r.id === li.dataset.id), kind = REWARD_KINDS[rung.kind];
    const used = choiceOf(rung.kind) === rung.id, open = canUse(rung.kind, rung.id);
    const state = used ? 'use' : open ? 'open' : rung === to.next ? 'next' : 'locked';
    const painted = [state, total >= rung.at, open, state === 'next' ? `${to.left} ${to.share}` : ''].join();
    if (li.painted === painted) continue;
    li.painted = painted;
    const main = li.querySelector('.rung-main'), meta = main.querySelector('small');
    li.dataset.state = state;
    li.toggleAttribute('data-reached', total >= rung.at);
    main.setAttribute('aria-pressed', String(used));
    main.toggleAttribute('aria-disabled', !open);
    const locked = el('span', 'sr', 'Locked. ');
    const at = rung.at ? [`${fmt(rung.at)} cleared`] : [];     // where on the path it is (the one there from the start has no total)
    meta.replaceChildren(...(state === 'use' ? [icon('i-check'), phrases([kind, ...at], 'In use')] : state === 'open' ? [phrases([kind, ...at], 'Tap to use')]
      : state === 'next' ? [icon('i-lock'), locked, phrases([kind, ...at], `${fmt(to.left)} to go`)] : [icon('i-lock'), locked, phrases([kind, ...at])]));
    main.querySelector('.rung-bar').style.setProperty('--p', String(state === 'next' ? Math.round(to.share * 100) : 0));
    li.querySelector('.preview-btn').setAttribute('aria-label', `Preview ${rung.name}${open ? '' : ', still locked'}`);
  }
}
// What a preview or a choice has to say appears in a pill pinned to the sheet's frame, outside the part that
// scrolls, for `ms`; `stop` adds a way to end a theme preview early.
let tryTimer = 0;
function tryNote(text, ms, stop = false) {
  const note = $('trying'), words = $('trying-text'), bar = $('trying-bar');
  if (!note.hidden && !note.hasAttribute('data-off') && !calm.matches) {
    // one on show already: it stays and gives a small nudge, as the toast does, and its words cross-fade
    if (words.textContent !== text) words.animate([{ opacity: 0 }, { opacity: 1 }], { duration: MOTION.press });
    note.animate([{ transform: 'scale(1.03)' }, { transform: 'none' }], { duration: MOTION.quick, easing: MOTION.out });
  }
  words.textContent = text;
  $('trying-stop').hidden = !stop;
  note.toggleAttribute('data-timed', stop);
  showSoft(note);
  // a theme preview's time runs out as a bar that empties (from full again for each one)
  bar.run?.cancel();
  bar.run = stop && !calm.matches ? bar.animate([{ transform: 'scaleX(1)' }, { transform: 'scaleX(0)' }], { duration: ms, easing: 'linear', fill: 'forwards' }) : null;
  // room for it at the path's foot, kept until the sheet closes, so the last reward can be scrolled out from under it
  // and nothing jumps when it goes
  const body = $('rewards-body'), room = Math.round(body.getBoundingClientRect().bottom - (note.offsetParent.getBoundingClientRect().top + note.offsetTop) + 10);
  if (room > (parseFloat(body.style.getPropertyValue('--note-room')) || 0)) body.style.setProperty('--note-room', `${room}px`);
  clearTimeout(tryTimer);
  tryTimer = setTimeout(() => hideSoft(note), ms);
}
// Ends a theme preview. `back`: put the chosen theme on again (not needed when the previewed one was just chosen).
function stopTrying(back = true) {
  if (!trying) return;
  clearTimeout(trying.timer);
  trying = null;
  if (!back) return;
  swapLook(() => { applyTheme(); paintChrome(); });
  if (rewardsDialog.open) tryNote(`Back to ${THEMES.find(([id]) => id === themeChoice())[1]}`, 1600);
}
// Trying a reward from the Rewards sheet: a finale plays in the sheet, a theme is put on for a few seconds and
// then taken off again, a sound pack plays its phrase. Nothing is unlocked, chosen or counted, and the sheet
// stays exactly where it is: the note is pinned to the frame (see tryNote) and nothing is scrolled into view.
// (It used to sit in the scrolling part, above the list, and be scrolled to, which threw the sheet to the top.)
function previewReward(rung) {
  stopTrying();
  if (rung.kind === 'theme') {
    trying = { theme: rung.id, timer: setTimeout(stopTrying, TRY_MS) };
    swapLook(() => { applyTheme(); paintChrome(); });
    sound.play('theme', undefined, { line: 'preview' });
    tryNote(`Previewing ${rung.name}`, TRY_MS, true);
  } else if (rung.kind === 'sounds') {
    sound.demo(rung.id, { line: 'preview' });
    tryNote(`Playing ${rung.name}`, 2000);
  } else {
    sound.play('cleansweep', undefined, { line: 'preview' });      // (previews in a row: each cuts the last one's fanfare short)
    runFinale(rung.id, hueOf(current()), $('rewards-canvas'));
    tryNote(`Previewing ${rung.name}${calm.matches ? '. Reduce Motion is on, so it is not played.' : ''}`, calm.matches ? 4200 : 2800);
  }
}
$('rw-path').addEventListener('click', event => {
  const li = event.target.closest('.rung');
  if (!li) return;
  const rung = PATH.find(r => r.kind === li.dataset.kind && r.id === li.dataset.id);
  if (event.target.closest('.preview-btn')) { previewReward(rung); return; }
  if (!event.target.closest('.rung-main')) return;
  if (!canUse(rung.kind, rung.id)) { sound.play('nope'); tryNote(lockedWords(rung), 3600); return; }
  if (choiceOf(rung.kind) === rung.id && trying?.theme !== rung.id) { stopTrying(); tryNote(`${rung.name} is in use`, 1600); return; }      // (a theme on preview goes, so the note is true)
  useReward(rung.kind, rung.id);
  if (rung.kind === 'sounds') sound.demo(rung.id); else sound.play(rung.kind === 'theme' ? 'theme' : 'tick');
  paintPath();
  tryNote(`${rung.name} is in use`, 1600);
});
$('trying-stop').addEventListener('click', () => stopTrying());
$('open-rewards').addEventListener('click', openRewards);
$('pulse').addEventListener('click', event => { if (event.target.closest('#tally-chip, .pulse-chip.streak')) openRewards(); });
rewardsDialog.addEventListener('close', () => { stopTrying(); clearTimeout(tryTimer); stopFinale($('rewards-canvas')); });

// In Settings, a theme or sound pack not yet earned wears a padlock and its total. Choosing one explains why not,
// and the choice stays where it was.
function paintLocks() {
  for (const kind of ['theme', 'sounds']) for (const radio of $(`${kind}-choice`).querySelectorAll('input')) {
    const label = radio.closest('label'), rung = rungOf(kind, radio.value), locked = !canUse(kind, radio.value);
    label.toggleAttribute('data-locked', locked);
    label.querySelector('.lock-at')?.remove();
    // named as a locked ready-made look is: "Arcade, locked. 300 tasks cleared unlocks it"
    if (locked) radio.setAttribute('aria-label', `${rung.name}, locked. ${fmt(rung.at)} tasks cleared unlocks it`); else radio.removeAttribute('aria-label');
    if (!locked) continue;
    const tag = el('span', 'lock-at'); tag.append(icon('i-lock'), el('span', '', fmt(rung.at)), el('span', 'sr', ' tasks cleared unlocks it'));
    label.querySelector('.theme-card, .pack-card').append(tag);
  }
}
function refuseLocked(kind, radio) {
  if (canUse(kind, radio.value)) return false;
  $(`${kind}-${choiceOf(kind)}`).checked = true;
  sound.play('nope');
  settingsStatus(`${lockedWords(rungOf(kind, radio.value))} `);
  const path = el('button', 'link-btn', 'See the whole path'); path.type = 'button';
  path.addEventListener('click', openRewards);
  $('settings-status').append(path);
  return true;
}

// The finale itself: a short burst drawn on a canvas above everything, then gone.
const finaleFrames = new WeakMap();       // one running animation per canvas
function stopFinale(canvas) {
  cancelAnimationFrame(finaleFrames.get(canvas) ?? 0);
  if (canvas.hidden || canvas.fading) return;
  const fading = canvas.fading = canvas.animate([{ opacity: 1 }, { opacity: 0 }], { duration: MOTION.quick, easing: 'linear', fill: 'forwards' });
  afterMotion(fading, () => {
    if (canvas.fading !== fading) return;            // (started again meanwhile)
    canvas.fading = null; canvas.hidden = true; fading.cancel();
  });
}
// `at`: where a finale that opens from one point opens from (the middle of the upper screen unless told).
function runFinale(kind, hue, canvas = $('finale'), at = null) {
  document.dispatchEvent(new CustomEvent('quiet:finale', { detail: { kind, shown: !calm.matches } }));
  if (calm.matches) return;
  cancelAnimationFrame(finaleFrames.get(canvas) ?? 0);
  const scale = Math.min(2, devicePixelRatio || 1), width = canvas.parentElement.clientWidth, height = canvas.parentElement.clientHeight;
  canvas.width = width * scale; canvas.height = height * scale;
  // shown afresh, so anything timed to it (the sheet's dimming) starts over
  const fading = canvas.fading;
  canvas.fading = null; fading?.cancel();
  if (canvas.hidden) canvas.hidden = false;
  else for (const timed of canvas.getAnimations()) timed.currentTime = 0;
  const ctx = canvas.getContext('2d');
  ctx.setTransform(scale, 0, 0, scale, 0, 0);
  const rand = (a, b) => a + Math.random() * (b - a);
  const pick = list => list[Math.floor(Math.random() * list.length)];
  const tint = (shift, light = 62, sat = 92) => `hsl(${(hue + shift + 360) % 360} ${sat}% ${light}%)`;
  const GOLD = ['hsl(46 96% 66%)', 'hsl(40 100% 74%)', 'hsl(50 100% 86%)'];
  const bits = [];
  const cx = at?.x ?? width / 2, cy = at?.y ?? height * 0.34;
  let length = 2300;
  const burst = (x, y, count, speed, delay = 0) => { for (let i = 0; i < count; i++) { const angle = rand(0, Math.PI * 2), v = rand(speed * 0.4, speed); bits.push({ x, y, vx: Math.cos(angle) * v, vy: Math.sin(angle) * v, g: 0.06, size: rand(2, 4), color: tint(rand(-40, 60), rand(58, 78)), life: rand(0.7, 1.1), delay, shape: 'dot', trail: true }); } };
  if (kind === 'focus') {                 // three rings open from the middle, one per task, then a ring of light flies outward
    const cx = width / 2, cy = height * 0.4, reach = Math.hypot(width, height) * 0.62;
    for (let i = 0; i < 3; i++) bits.push({ shape: 'ring', x: cx, y: cy, reach: reach * (0.55 + i * 0.22), width: 10 - i * 2.5, life: 1.25, delay: i * 0.16, color: i === 1 ? 'hsl(46 95% 70%)' : tint(i * 22, 70) });
    for (let i = 0; i < 48; i++) { const angle = (i / 48) * Math.PI * 2, v = rand(5.5, 8.5); bits.push({ x: cx, y: cy, vx: Math.cos(angle) * v, vy: Math.sin(angle) * v, g: 0.02, size: rand(2, 3.6), color: i % 3 ? tint(rand(-30, 30), rand(66, 82)) : 'hsl(46 95% 74%)', life: rand(0.9, 1.4), delay: 0.42, shape: 'dot', trail: true }); }
  }
  else if (kind === 'fireworks') { burst(cx - width * 0.2, cy - height * 0.02, 46, 6); burst(cx + width * 0.22, cy - height * 0.1, 46, 6, 0.28); burst(cx, cy + height * 0.11, 60, 7, 0.56); }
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
    const reach = Math.hypot(width, height) * 0.7;
    bits.push({ shape: 'flash', x: cx, y: cy, size: Math.min(width, height) * 0.6, color: 'hsl(48 100% 88%)', life: 0.7, delay: 0.05 });
    bits.push({ shape: 'rays', x: cx, y: cy, size: reach, color: tint(0, 78), life: 2.2, delay: 0.05, count: 14 });
    for (let i = 0; i < 2; i++) bits.push({ shape: 'ring', x: cx, y: cy, reach: reach * (0.7 + i * 0.3), width: 14 - i * 6, life: 1.3, delay: 0.08 + i * 0.22, color: i ? tint(30, 72) : 'hsl(46 100% 76%)' });
    for (let i = 0; i < 120; i++) { const a = rand(0, Math.PI * 2), v = rand(2.5, 9.5); bits.push({ shape: i % 4 ? 'dot' : 'sparkle', x: cx, y: cy, vx: Math.cos(a) * v, vy: Math.sin(a) * v, g: 0.025, swirl: 0.018, size: i % 4 ? rand(1.4, 3.2) : rand(4, 8), color: i % 3 ? tint(rand(-50, 50), rand(66, 84)) : pick(GOLD), life: rand(1.2, 2.3), delay: rand(0.08, 0.3), trail: true, spin: 0.05, turn: 0 }); }
  }
  else {                                 // confetti: thrown up from one point, then a slow, turning fall
    length = 3000;
    for (let i = 0; i < 150; i++) bits.push({ x: cx + rand(-30, 30), y: cy, vx: rand(-9, 9), vy: rand(-13, -3), g: 0.13, drag: 0.966, size: rand(6, 11), color: tint(i * 37, rand(58, 74)), life: rand(1.5, 2.7), delay: rand(0, 0.14), shape: 'card', spin: rand(-0.3, 0.3), turn: rand(0, 6) });
  }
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
      else { ctx.globalCompositeOperation = 'lighter'; ctx.beginPath(); ctx.arc(0, 0, b.size, 0, Math.PI * 2); ctx.fill(); ctx.globalAlpha = fade * 0.3; ctx.beginPath(); ctx.arc(0, 0, b.size * 2.4, 0, Math.PI * 2); ctx.fill(); }
      ctx.restore();
    }
    ctx.globalAlpha = 1;
    if (now - start < length) finaleFrames.set(canvas, requestAnimationFrame(frame));
    else { ctx.clearRect(0, 0, width, height); canvas.hidden = true; }
  };
  canvas.style.setProperty('--len', `${length}ms`);
  finaleFrames.set(canvas, requestAnimationFrame(frame));
}

/* ---------- steps: two or three small things under one task ---------- */
function toggleSteps(taskId, { open, from = 0, focusNew = false } = {}) {
  const list = current();
  const task = list.tasks.find(t => t.id === taskId && !t.done);
  if (!task) return;
  const want = open ?? expandedId !== taskId;
  const was = rowOf(taskId), tall = was?.offsetHeight, closing = !want && expandedId === taskId ? shrinkingRow(was) : null;
  expandedId = want ? taskId : null;
  sound.play(want ? 'spread' : 'tick');
  const room = stepsOf(task).length < STEP_MAX;
  // Opening an empty set goes straight to typing the first step; otherwise the keyboard stays down.
  render({ focus: want && room && (focusNew || !stepsOf(task).length) ? 'sn:' + taskId : want || stepsOf(task).length ? 'k:' + taskId : 't:' + taskId });
  const row = content.querySelector(`.row[data-id="${CSS.escape(taskId)}"]`);
  if (!row) return;
  if (want && was !== row) grewRow(taskId, tall, ['.steps']); else if (closing) closing(row);
  // Opened by a swipe: the card carries on from where the finger left it.
  if (from && !calm.matches) row.querySelector('.card')?.animate([{ transform: `translateX(${from}px)` }, { transform: 'translateX(0)' }], { duration: MOTION.snapFor, easing: MOTION.out });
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
  sound.play(box.checked ? 'step' : 'tick'); if (box.checked) haptics.play('success');       // a step is small, so un-ticking it is a tick: 'undone' belongs to a whole task
  announce((box.checked ? 'Step done: ' : 'Step reopened: ') + step.text);
  const chipWas = box.closest('.row')?.querySelector('.steps-chip > span:last-child')?.textContent;
  render({ flip: false, focus: 'sc:' + stepId });
  // The row is redrawn, so nothing else in it moves: only this step answers (its box pops and its mark draws, its
  // words are struck through), and the count in the chip rolls on by one.
  const row = content.querySelector(`.row[data-id="${CSS.escape(taskId)}"]`), now = row?.querySelector(`.step[data-step="${CSS.escape(stepId)}"]`);
  if (!now || calm.matches) return;
  if (box.checked) {
    tickIn(now.querySelector('.check input'));
    now.querySelector('.step-text')?.animate([{ textDecorationColor: 'transparent' }, { textDecorationColor: 'currentColor' }], { duration: MOTION.quick, delay: 60, easing: MOTION.out, fill: 'backwards' });
  }
  const words = row.querySelector('.steps-chip > span:last-child');
  if (words && chipWas) { const to = words.textContent; writeCount(words, chipWas); writeCount(words, to, { roll: true }); }
}
function removeStep(row) {
  const { list, taskId, stepId } = stepPlace(row);
  if (!act({ type: 'delete_step', listId: list.id, itemId: taskId, stepId })) return;
  sound.play('close');
  render({ focus: 'sn:' + taskId });
  announce('Step removed.');
}
function stepKey(event, taskId) {
  const input = event.target, isNew = input.classList.contains('step-new');
  if (event.key === 'Enter') {
    event.preventDefault();
    if (isNew && !input.value.trim()) { toggleSteps(taskId, { open: false }); return; }
    if (commitStepText(input) && isNew) sound.play('add');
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
  const tidy = stripMark;            // the same bullets, numbers and boxes Bring your lists understands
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
  try { act(ops, { toast: `Added ${plural(lines.length, 'task')}`, undo: true, throws: true }); }
  catch (error) { $('paste-error').textContent = error.message; render(); return; }
  pasteDialog.close();
  sound.play('add');
  if (scroller.scrollTop) scroller.scrollTop = 0;
  render({ delay: calm.matches ? 0 : 120 });          // (they arrive one after another as the sheet clears; the rest make room)
});
$('paste-open').addEventListener('click', () => { listDialog.close(); openPaste(''); });

/* ---------- bring your lists: another app's lists, read on this device, looked over, then brought in with one Undo ---------- */
const bringDialog = $('bring-dialog');
const BRING_FILE_MAX = 5 * 1024 * 1024;
let bringing = null;              // while the preview is up: what was read ({ kind, lists, left, from })
let bringMerge = false;
// Opens the sheet at its first step. Settings calls it; so can anything else that offers to bring lists in.
function openImport() {
  if (editingId) finishEdit({ refocus: false });
  bringing = null;
  bringMerge = false;
  $('bring-text').value = '';
  $('bring-error').textContent = '';
  $('bring-guide').hidden = STANDALONE;                       // (the single-file preview has no pages beside it)
  bringStep('source', { instant: true });
  openSheet(bringDialog);
}
// The two steps share one sheet: the next one comes in from the side it lies on, the way a page turns.
function bringStep(step, { instant = false, back = false } = {}) {
  const source = step === 'source';
  $('bring-source').hidden = !source;
  $('bring-preview').hidden = source;
  $('bring-back').hidden = source;
  $('bring-cancel').hidden = !source;
  $('bring-body').scrollTop = 0;
  syncBringGo();
  if (instant) return;
  const shown = $(source ? 'bring-source' : 'bring-preview');
  shown.animate(calm.matches ? [{ opacity: 0 }, { opacity: 1 }] : [{ opacity: 0, transform: `translateX(${back ? -28 : 28}px)` }, { opacity: 1, transform: 'none' }],
    { duration: calm.matches ? 120 : MOTION.move, easing: MOTION.out });
}
// Signed in, the account holds so much (the server refuses more), so an import is planned to fit what is left.
// Recently deleted is not counted: on a full account the server lets its oldest entries go to make room.
const listsWeight = doc => JSON.stringify({ ...doc, trash: [] }).length;
const bringRoom = () => (account ? ACCOUNT_BYTES_MAX - listsWeight(state) - 4096 : Infinity);
const bringPlan = () => planImport(state, bringing.lists, { merge: bringMerge, room: bringing.room });
function syncBringGo() {
  const go = $('bring-go');
  if (!bringing) { go.textContent = 'Look it over'; go.disabled = !$('bring-text').value.trim(); return; }
  const plan = bringPlan();
  const tasks = plan.added.reduce((n, a) => n + a.tasks, 0), fresh = plan.added.filter(a => !a.merged && a.tasks).length;
  go.textContent = fresh ? `Bring in ${plural(fresh, 'list')}` : `Add ${plural(tasks, 'task')}`;
  go.disabled = !tasks;
}
const KIND_WORDS = { todoist: 'a Todoist export', csv: 'a CSV file', text: 'text, one task per line' };
function readBring(text, { name = '', from = '' } = {}) {
  const found = readImport(text, { name, dayFirst: localDayFirst(navigator.language) });
  if (!found.lists.length) {
    $('bring-error').textContent = from ? `No tasks found in “${from}”. Choose a CSV file with a header row, or a text file with one task per line.`
      : 'No tasks found in that text. Put one task on each line.';
    refuse();
    return;
  }
  $('bring-error').textContent = '';
  bringing = { ...found, from, room: bringRoom() };
  bringMerge = false;
  renderBring();
  sound.play('open');
  bringStep('preview');
  $('bring-go').focus({ preventScroll: true });
}
function renderBring() {
  $('bring-lists').replaceChildren(...bringing.lists.map((list, i) => {
    const li = el('li', 'bring-card');
    const name = el('input', 'field bring-name');
    name.type = 'text'; name.value = list.name; name.maxLength = 80; name.dataset.at = String(i);
    name.setAttribute('aria-label', `Name of list ${i + 1}`);
    name.setAttribute('enterkeyhint', 'done');
    const peek = list.tasks.slice(0, 3).map(t => t.text).join(' · ') + (list.tasks.length > 3 ? ` · ${fmt(list.tasks.length - 3)} more` : '');
    li.append(el('span', 'bring-dot'), name, el('p', 'bring-meta'), el('p', 'bring-peek', peek));
    return li;
  }));
  const where = bringing.from ? `Read from “${bringing.from}”, as ${KIND_WORDS[bringing.kind]}.` : `Read as ${KIND_WORDS[bringing.kind]}.`;
  $('bring-kind').textContent = `${where} Rename a list here if you like.`;
  syncBring();
}
// Counts, colours, the merge switch and what stays behind, from the plan as it stands (names can change it).
function syncBring() {
  const plan = bringPlan();
  const cards = [...$('bring-lists').children];
  const matching = bringing.lists.filter(list => matchFor(state, list.name.trim() || 'Imported')).length;
  $('bring-merge-row').hidden = !matching;
  $('bring-merge').setAttribute('aria-checked', String(bringMerge));
  const one = bringing.lists.find(list => matchFor(state, list.name.trim() || 'Imported'));
  $('bring-merge-note').textContent = matching === 1
    ? (bringMerge ? `Its tasks go to the end of your “${matchFor(state, one.name.trim()).name}”.` : `“${one.name.trim()}” is already one of your lists. Off, a second one arrives.`)
    : bringMerge ? 'Their tasks go to the end of the lists you have.' : `${fmt(matching)} of these are already lists of yours. Off, they arrive as new lists.`;
  let lists = 0, tasks = 0;
  bringing.lists.forEach((list, i) => {
    const card = cards[i], got = plan.added.find(a => a.at === i);
    const dot = card.querySelector('.bring-dot'), meta = card.querySelector('.bring-meta');
    card.classList.toggle('out', !got?.tasks);
    if (!got?.tasks) { dot.style.background = ''; meta.textContent = 'Does not fit: a hundred lists is the most.'; return; }
    const [, l, c, h] = colourOf(got.color);
    dot.style.background = `oklch(${l} ${c} ${h})`;
    const kept = list.tasks.slice(0, got.tasks);
    const done = kept.filter(t => t.done).length, dated = kept.filter(t => t.due).length, stepped = kept.filter(t => t.steps?.length).length;
    const parts = [plural(got.tasks, 'task'), done && `${fmt(done)} done`, dated && `${fmt(dated)} with dates`, stepped && `${fmt(stepped)} with steps`].filter(Boolean);
    meta.textContent = got.merged ? `Adds ${plural(got.tasks, 'task')} to your “${got.name}”` : parts.join(' · ');
    lists += 1; tasks += got.tasks;
  });
  $('bring-count').textContent = `${plural(lists, 'list')}, ${plural(tasks, 'task')}`;
  const left = [];
  const { notes = 0, repeats = 0, dates = 0, labels = 0, sections = 0, deadlines = 0 } = bringing.left;
  const behind = [notes && plural(notes, 'note'), labels && `labels on ${plural(labels, 'task')}`, sections && plural(sections, 'section heading'),
    deadlines && plural(deadlines, 'deadline'), repeats && `${fmt(repeats)} repeating ${repeats === 1 ? 'date' : 'dates'}`,
    dates && `${fmt(dates)} unreadable ${dates === 1 ? 'date' : 'dates'}`].filter(Boolean);
  if (behind.length) left.push(`Left behind: ${behind.length > 1 ? `${behind.slice(0, -1).join(', ')} and ${behind.at(-1)}` : behind[0]}. Their tasks come across without them.`);
  const single = plan.cut === 1;
  if (plan.cut) left.push(`${plural(plan.cut, 'task')} ${single ? 'does' : 'do'} not fit${{
    account: ': your account is nearly full. Sweep away some done tasks first, or bring in a smaller file.',
    list: ': a list holds 10,000 tasks at most.',
    size: ` in one go. Bring ${single ? 'it' : 'them'} in from a smaller file.`,
  }[plan.why]}`);
  if (plan.skipped) left.push(`${plural(plan.skipped, 'list')} ${plan.skipped === 1 ? 'does' : 'do'} not fit: a hundred lists is the most.`);
  $('bring-left').textContent = left.join(' ');
  $('bring-left').hidden = !left.length;
  syncBringGo();
}
// Excel on Windows and Outlook save CSV in the old Windows encoding: bytes that are not UTF-8 are read that way.
function readBytes(bytes, encoding) {
  if (encoding !== 'utf-8') return new TextDecoder(encoding).decode(bytes);
  try { return new TextDecoder('utf-8', { fatal: true }).decode(bytes); }
  catch { return new TextDecoder('windows-1252').decode(bytes); }
}
async function readBringFile(file) {
  if (!file) return;
  const from = file.name || 'that file';
  if (file.size > BRING_FILE_MAX) { $('bring-error').textContent = `“${from}” is larger than 5 MB. Export one project or list at a time.`; refuse(); return; }
  let text;
  try {
    const bytes = new Uint8Array(await file.arrayBuffer());
    // spreadsheet programs often save CSV as UTF-16, marked by its first two bytes
    const encoding = bytes[0] === 0xff && bytes[1] === 0xfe ? 'utf-16le' : bytes[0] === 0xfe && bytes[1] === 0xff ? 'utf-16be' : 'utf-8';
    text = readBytes(bytes, encoding);
  } catch { $('bring-error').textContent = 'That file could not be read. Try choosing it again.'; refuse(); return; }
  if (/\u0000/.test(text.slice(0, 4096))) { $('bring-error').textContent = `“${from}” is not a text file. Choose a CSV, text or Markdown file.`; refuse(); return; }
  readBring(text, { name: nameFromFile(from), from });
}
$('bring-open').addEventListener('click', () => openImport());
$('bring-file-open').addEventListener('click', () => $('bring-file').click());
$('bring-file').addEventListener('change', event => { const file = event.target.files?.[0]; event.target.value = ''; readBringFile(file); });
$('bring-text').addEventListener('input', () => { $('bring-error').textContent = ''; syncBringGo(); });
$('bring-back').addEventListener('click', () => {
  bringing = null; sound.play('back');
  bringStep('source', { back: true });
  $('bring-file-open').focus({ preventScroll: true });          // Back hides itself: focus goes to the step's first control, not the page
});
$('bring-merge').addEventListener('click', () => { bringMerge = !bringMerge; sound.play('toggle'); syncBring(); });
$('bring-lists').addEventListener('input', event => {
  const field = event.target.closest('.bring-name');
  if (!field) return;
  bringing.lists[Number(field.dataset.at)].name = field.value;
  syncBring();
});
$('bring-lists').addEventListener('keydown', event => {
  if (event.key === 'Enter' && event.target.matches('.bring-name')) { event.preventDefault(); event.target.blur(); }        // a name is done; it never brings everything in by surprise
});
$('bring-lists').addEventListener('focusout', event => {
  const field = event.target.closest('.bring-name');
  if (field && !field.value.trim()) { field.value = 'Imported'; bringing.lists[Number(field.dataset.at)].name = 'Imported'; syncBring(); }
});
$('bring-form').addEventListener('submit', event => {
  event.preventDefault();
  if (!bringing) { readBring($('bring-text').value); return; }
  const plan = bringPlan();
  try {                                                                                              // all of it, or none of it
    const trial = structuredClone(state); for (const op of plan.ops) applyOp(trial, op);
    if (account && listsWeight(trial) > ACCOUNT_BYTES_MAX) throw Error('That is more than your account can hold. Sweep away some done tasks first, or bring in a smaller file.');
  } catch (error) { $('bring-left').hidden = false; $('bring-left').textContent = error.message; refuse(); return; }
  const fresh = plan.added.filter(a => !a.merged && a.tasks), tasks = plan.added.reduce((n, a) => n + a.tasks, 0);
  // Settings and this sheet step aside first, so the lists can be seen arriving with the Undo on show
  for (const dialog of [bringDialog, settingsDialog]) { dialog.quietClose = true; dialog.close(); }
  const words = fresh.length === plan.added.length ? `Brought in ${plural(fresh.length, 'list')}, ${plural(tasks, 'task')}` : `Brought in ${plural(tasks, 'task')}`;
  if (!act(plan.ops, { toast: words, undo: true, toastDelay: 140 })) return;
  bringing = null;
  sound.play('add'); haptics.play('success');
  if (!homeOnShow()) showHome({ focus: false });
  render({ flip: false });
  const arrived = new Set(plan.ops.flatMap(op => (op.type === 'import_lists' ? op.lists.map(l => l.id) : [op.listId])));
  const tiles = [...listsEl.children].filter(tile => arrived.has(tile.dataset.id));
  tiles[0]?.scrollIntoView({ block: 'nearest', behavior: calm.matches ? 'auto' : 'smooth' });
  // the new lists rise in one after another; with Reduce Motion they only fade in, still one after another
  tiles.forEach((tile, i) => tile.animate(calm.matches ? [{ opacity: 0 }, { opacity: 1 }] : [{ opacity: 0, transform: `translateY(${MOTION.rise}px) scale(0.97)` }, { opacity: 1, transform: 'none' }],
    { duration: calm.matches ? 160 : MOTION.enter, delay: 120 + Math.min(i, 7) * MOTION.stagger * 1.5, easing: MOTION.out, fill: 'backwards' }));
});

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
  if (armed) showSoft(releaseHint); else hideSoft(releaseHint, { quick: true });
  pushArm();                                   // a pull-up in progress steps aside while this is on offer, and comes back if it is withdrawn
  if (armed) { haptics.play('tick'); sound.play('arm'); announce('Release to view all lists.'); }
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
  if (!state.lists.some(list => list.tasks.some(t => !t.done))) { refuse(); showToast('Nothing open to focus on. Add a task first.'); return; }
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
  keepLocal();                             // the session must find its tasks again, under the same ids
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
  stage.toggleAttribute('data-long', entries.some(({ task }) => task.text.length > 56));
  tint(stage, (entries.find(entry => !entry.task.done)?.list ?? entries[0].list)?.color);
  $('focus-kicker').textContent = finished ? 'Focus complete' : 'Focus';
  $('focus-title').textContent = FOCUS_TITLES[finished ? 'done' : 'open'][total - 1];
  // The pips and the cards are kept from one redraw to the next: a tick fills one pip and changes one card (its own
  // transitions show it), and nothing on the stage leaves or arrives again.
  const pips = $('focus-progress');
  if (pips.querySelectorAll('i').length !== total) pips.replaceChildren(...entries.map(() => el('i')), el('span'));
  pips.querySelectorAll('i').forEach((pip, i) => pip.classList.toggle('on', i < doneCount));
  pips.lastElementChild.textContent = `${doneCount} of ${total} done`;
  const shown = new Map([...$('focus-cards').children].map(li => [li.dataset.task, li]));
  arrange($('focus-cards'), entries.map(({ list, task }) => {
    let li = shown.get(task.id);
    if (!li) {
      li = el('li', 'focus-card hue');
      const label = el('label', 'check'), box = el('input'); box.type = 'checkbox';
      label.append(box);
      li.append(label, el('div'));
    }
    tint(li, list?.color);
    li.dataset.list = list.id; li.dataset.task = task.id;
    li.toggleAttribute('data-done', task.done);
    const box = li.querySelector('input');
    box.checked = task.done; box.disabled = finished; box.dataset.fk = 'f:' + task.id;
    box.setAttribute('aria-label', (task.done ? 'Reopen: ' : 'Done: ') + task.text);
    const steps = stepsOf(task);
    const where = el('small');
    where.append(el('span', '', (list.icon ? list.icon + ' ' : '') + list.name));
    if (steps.length) where.append(el('span', '', `· ${steps.filter(s => s.done).length}/${steps.length} ${steps.length === 1 ? 'step' : 'steps'}`));
    li.lastElementChild.replaceChildren(el('b', '', task.text), where);
    return li;
  }));
  $('focus-done-text').hidden = !finished;
  $('focus-done-text').textContent = total === 1 ? 'The one task you picked is finished.' : `All ${total === 2 ? 'two' : 'three'} of the tasks you picked are finished.`;
  $('focus-end').hidden = $('focus-hide').hidden = finished;
  $('focus-again').hidden = !finished;
}
function openStage({ fresh = false } = {}) {
  renderStage();
  if (!focusSession() || stage.open) return;
  syncViewport();
  stage.showModal();
  sound.play(fresh ? 'pick' : 'open');
  // the three cards rise in once, as the stage arrives (never again on a redraw)
  riseIn($('focus-cards').children, { delay: 80, step: 2 * MOTION.stagger });
  $('focus-title').focus({ preventScroll: true });
  render({ flip: false, focus: 'none' });                    // the dock shows that a session is running
}
function endFocus() {
  prefs.focus = null; savePrefs();
  if (stage.open) stage.close();
}
function celebrateFocus(total) {
  sound.play('focus'); haptics.play('success');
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
  // the last of the three has the session's own voice (focus), so the task's own tick stays silent
  const last = box.checked && !focusSession()?.celebrated && focusSession()?.items.filter(ref => !taskAt(ref).task.done).length === 1;
  setDone(card.dataset.task, box.checked, null, { listId: card.dataset.list, staged: true, quiet: last });
  // the card is kept, so its own transitions draw the mark and ease it to its done look; the box pops as it lands
  if (box.checked && !calm.matches) box.animate([{ transform: 'scale(0.86)' }, { transform: 'scale(1.18)', offset: 0.45 }, { transform: 'none' }], { duration: MOTION.move, easing: MOTION.out });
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
  const finished = state.lists.find(l => l.id === pendingCheers.pop());       // a list finished from in here gets its small moment now
  pendingCheers.length = 0;
  if (finished) allDoneMoment(finished);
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
// A name quoted in a toast: short enough to keep the toast to a line or two (cut at a word when one is near), and
// isolated, so a Hebrew or Arabic name keeps its own direction and punctuation inside an English sentence.
function quoted(name, max = 30) {
  const chars = Array.from(name);
  let shown = name;
  if (chars.length > max) {
    const cut = chars.slice(0, max - 1).join(''), space = cut.lastIndexOf(' ');
    shown = (space > max * 0.6 ? cut.slice(0, space) : cut).replace(/[\s,.;:–-]+$/, '') + '…';
  }
  return `“\u2068${shown}\u2069”`;
}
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
        if (tasks.length > 12) ol.append(el('li', '', `and ${fmt(tasks.length - 12)} more`));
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
  const listName = state.lists.find(l => l.id === proposal.listId)?.name, named = listName ? quoted(listName) : 'the list';
  const text = proposal.kind === 'merge' ? `Merged in ${named}. The duplicates are in Recently deleted.` : `Reordered ${named}.`;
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
// The address a link given to someone else opens: this site, or in the iPhone shell (whose page lives at
// capacitor://localhost, which means nothing on another phone) the real server the shell talks to.
function siteAddress() {
  const server = window.QuietNative?.server;
  return typeof server === 'string' && /^https:\/\//.test(server) ? `${server.replace(/\/$/, '')}/` : `${location.origin}${location.pathname}`;
}
$('share-invite').addEventListener('click', async () => {
  const list = current(), status = $('share-status');
  status.textContent = 'Making an invitation…';
  try {
    await sync.flush();                                        // a list made a moment ago must reach the account first
    const result = await api('POST', '/api/shares', { listId: list.id }, asHeld());
    if (!result.ok) { status.textContent = result.data?.error ?? 'That did not work. Try again.'; return; }
    shareLink = { listId: list.id, url: `${siteAddress()}#join-${result.data.code}` };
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
    if (guest) { listDialog.close(); showHome(); showToast(`You left ${quoted(list.name)}.`); return; }
    $('share-status').textContent = 'Sharing has ended. The list and its tasks stay with you.';
    renderShare();
  } catch { $('share-status').textContent = 'Could not reach the server. Check the connection and try again.'; }
});
$('pin-toggle').addEventListener('click', () => {
  const on = prefs.pinnedId !== activeId;
  prefs.pinnedId = on ? activeId : null;
  savePrefs();
  keepLocal();                             // the pinned list must still be there, under the same id, next time
  $('pin-toggle').setAttribute('aria-checked', String(on));
  sound.play('toggle', { on });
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
      if (!result.ok) { error.textContent = result.data?.error ?? 'That did not work. Try again.'; refuse(); shake($('join-password')); return; }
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
    if (state.lists.some(l => l.id === listId)) { openList(listId, { replace: true }); showToast(`Joined ${quoted(current().name)}.`); }
    accountTools.showCode(recoveryCode);                       // an account made through the invitation gets its recovery code too
  } catch { error.textContent = 'Could not reach the server. Check the connection and try again.'; }
  finally { submit.disabled = false; }
});

/* ---------- the first run: "Start here" ---------- */
// `prefs.welcome` (on this device only): { ids: { list, right, add, drag, left, sweep } of the Start here list,
// hinted: [the kinds whose hint has played], met: true once Settings or a list's options (where Sharing is) have been
// opened, examples: [the list ids "See an example" added], counted: true once a sweep has counted its teaching tasks }.
function welcomeIds() {
  const ids = prefs.welcome?.ids;
  return ids && typeof ids === 'object' && typeof ids.list === 'string' ? ids : null;
}
// A Start here list: again with the kept ids (as it was), or new. Returns the document it is the one list of.
function plantWelcome(ids = null) {
  let doc;
  const touch = matchMedia('(pointer: coarse)').matches;        // its words teach the gestures there are: a touch screen's, or a mouse's
  try { doc = welcome(ids ?? {}, { touch }); } catch { doc = welcome({}, { touch }); }
  const list = doc.lists[0];
  prefs.welcome = { ...(ids ? prefs.welcome : {}), ids: { list: list.id, ...Object.fromEntries(WELCOME.map(([kind], i) => [kind, list.tasks[i].id])) } };
  return doc;
}
// This browser's own lists: as stored; or, with nothing stored, Start here again if this device began with it.
function localState() {
  return !STANDALONE && !localListsExist() && welcomeIds() ? plantWelcome(welcomeIds()) : store.load().state;
}
const isStartHere = list => !!list && list.id === welcomeIds()?.list;
const hintKind = taskId => WELCOME.find(([kind]) => welcomeIds()?.[kind] === taskId)?.[0] ?? null;
// Until Settings or Sharing has been opened, the Lists screen of a first run says nothing about accounts.
const accountsUnmet = () => !!prefs.welcome && !prefs.welcome.met;
for (const id of ['open-settings', 'list-more']) {
  $(id).addEventListener('click', () => {
    if (!accountsUnmet()) return;
    prefs.welcome.met = true;
    savePrefs();
    renderSyncLine();
  });
}

// Each teaching task shows its gesture once: a finger comes down on it and the card (or the list) moves the way the
// gesture would, then everything goes back. One at a time, and only when nothing else is going on: never while a
// finger is down or has just lifted, a sheet or card is up, or something is being edited. The first plays as the list
// settles; each next one after the person has done something. Never again once its task is done. With Reduce Motion
// none plays: each teaching task carries a small still arrow instead.
const HINT_PAUSE = 1600;
let hintTimer = 0, hinting = null, touchedAt = 0;
const fingersDown = new Set();  // pointers still down: no hint plays under a resting finger (a lost pointerup expires after 8s)
function hintSoon(wait = HINT_PAUSE) {
  clearTimeout(hintTimer);
  if (nextHint()) hintTimer = setTimeout(playHint, wait);
}
// The first open teaching task, in the list's order, whose hint has not played. The sweep's waits until something is
// done: before that, pulling up has nothing to sweep.
function nextHint() {
  const list = current();
  if (!isStartHere(list) || calm.matches || !touchFirst.matches) return null;          // (a finger's hints: with a mouse the words say it)
  const hinted = prefs.welcome.hinted ?? [], anyDone = list.tasks.some(t => t.done);
  for (const task of list.tasks) {
    const kind = !task.done && hintKind(task.id);
    if (kind && !hinted.includes(kind) && (kind !== 'sweep' || anyDone)) return { task, kind };
  }
  return null;
}
function playHint() {
  const next = nextHint();
  if (!next) return;
  if (document.hidden || !listOnShow() || gesture || editingId || draft || renaming || momentUp() || document.querySelector('dialog[open]')
    || performance.now() - touchedAt < (fingersDown.size ? 8000 : HINT_PAUSE)) { hintTimer = setTimeout(playHint, HINT_PAUSE); return; }
  const li = openEl.querySelector(`.row[data-id="${CSS.escape(next.task.id)}"]`);
  const box = li?.getBoundingClientRect(), frame = scroller.getBoundingClientRect();
  const middle = box && (box.top + box.bottom) / 2;
  if (!li || middle < frame.top || middle > frame.bottom) return;          // out of sight: it waits for the next change
  prefs.welcome.hinted = [...(prefs.welcome.hinted ?? []), next.kind];
  savePrefs();
  showHint(li, next.kind);
}
function showHint(li, kind) {
  const card = li.querySelector(':scope > .card');
  if (!card) return;
  endHint();
  const dot = el('span', 'hint-dot');
  dot.setAttribute('aria-hidden', 'true');
  // (the sweep's finger comes down near the foot of the screen, where a real pull up starts)
  if (kind === 'sweep') { dot.classList.add('at-foot'); pushEl.before(dot); } else card.append(dot);
  li.dataset.hint = kind;
  const T = 1700, anims = [];
  const run = (node, frames) => { const a = node.animate(frames, { duration: T, easing: 'linear' }); anims.push(a); return a; };
  const across = { right: 1, left: -1 }[kind] ?? 0, down = { add: 1, sweep: -1 }[kind] ?? 0;
  // the finger: lands (a soft press), goes with the card, lifts as the card is let go
  const lift = kind === 'drag' ? 0.78 : 0.66;
  run(dot, [
    { offset: 0, opacity: 0, transform: 'scale(1.35)', easing: MOTION.out },
    { offset: 0.12, opacity: 1, transform: 'scale(1)', easing: MOTION.out },
    { offset: kind === 'drag' ? 0.4 : 0.2, opacity: 1, transform: 'scale(0.86)', easing: MOTION.ease },
    { offset: 0.58, opacity: 1, transform: `translateY(${down * 22}px) scale(0.86)` },
    { offset: lift, opacity: 1, transform: `translateY(${down * 22}px) scale(0.86)`, easing: MOTION.out },
    { offset: lift + 0.12, opacity: 0, transform: `translateY(${down * 22}px) scale(1.15)` },
    { offset: 1, opacity: 0, transform: `translateY(${down * 22}px) scale(1.15)` },
  ]);
  if (across) {
    // as a swipe: the card goes most of the way to its first stop and the strip under it shows what letting go there does
    const strip = li.querySelector(`:scope > .reveal.${across > 0 ? 'left' : 'right'}`);
    run(card, [
      { offset: 0, transform: 'none' },
      { offset: 0.2, transform: 'none', easing: MOTION.ease },
      { offset: 0.58, transform: `translateX(${across * 58}px)` },
      { offset: 0.66, transform: `translateX(${across * 58}px)`, easing: MOTION.drawer },      // (no overshoot: it would show the strip's colour on the far side)
      { offset: 1, transform: 'none' },
    ]);
    run(strip, [{ offset: 0, opacity: 0 }, { offset: 0.26, opacity: 0 }, { offset: 0.44, opacity: 1 }, { offset: 0.72, opacity: 1 }, { offset: 0.9, opacity: 0 }, { offset: 1, opacity: 0 }]);
  } else if (down) {
    // as a pull: the list gives a little, as it does under a real pull, less far than the finger goes (pulled up,
    // only once something is done), and what a real pull shows comes up with it: "Pull to add" in the gap above
    // the list, or the sweep's pill with its own words
    const give = down > 0 ? 40 : 26;
    run(content, [
      { offset: 0, transform: 'none' },
      { offset: 0.2, transform: 'none', easing: MOTION.ease },
      { offset: 0.58, transform: `translateY(${down * give}px)` },
      { offset: 0.66, transform: `translateY(${down * give}px)`, easing: MOTION.snap },
      { offset: 1, transform: 'none' },
    ]);
    const shows = [{ offset: 0, opacity: 0 }, { offset: 0.26, opacity: 0 }, { offset: 0.5, opacity: 1 }, { offset: 0.66, opacity: 1 }, { offset: 0.86, opacity: 0 }, { offset: 1, opacity: 0 }];
    if (down > 0) run($('pull'), shows);
    else {
      pushWords(sweepable());
      delete pushEl.dataset.stage;
      run(pushEl, shows.map((frame, i) => ({ ...frame, transform: `translateY(${[30, 30, 6, 0, 0, 0][i]}px)` })));
    }
  } else {
    // as a hold: the card lifts once the finger has rested, travels a step down, and is set back in its place
    run(card, [
      { offset: 0, transform: 'none' },
      { offset: 0.4, transform: 'none', easing: MOTION.pop },
      { offset: 0.5, transform: 'scale(1.03)', easing: MOTION.ease },
      { offset: 0.7, transform: 'translateY(16px) scale(1.03)' },
      { offset: 0.78, transform: 'translateY(16px) scale(1.03)', easing: MOTION.snap },
      { offset: 1, transform: 'none' },
    ]);
    hinting = { li, dot, anims, timers: [setTimeout(() => li.classList.add('lifted'), T * 0.4), setTimeout(() => li.classList.remove('lifted'), T * 0.8)] };
  }
  hinting ??= { li, dot, anims, timers: [] };
  afterMotion(anims[0], () => { if (hinting?.dot === dot) endHint(); });
}
// Cut short (a finger landed), whatever moved goes home quickly from where it was, rather than jumping there under
// the finger; played out, everything is already home.
function endHint() {
  if (!hinting) return;
  const { li, dot, anims, timers } = hinting;
  hinting = null;
  for (const timer of timers) clearTimeout(timer);
  for (const animation of anims) {
    const node = animation.effect?.target, was = node && ['running', 'paused'].includes(animation.playState) && !calm.matches ? getComputedStyle(node) : null;
    const from = was && { offset: 0, transform: was.transform, opacity: was.opacity };
    animation.cancel();
    if (from && node !== dot) node.animate([from], { duration: 140, easing: MOTION.out });
  }
  dot.remove();
  delete li.dataset.hint;
  li.classList.remove('lifted');
}
// A finger landing anywhere takes over at once: a hint playing stops where it is, and the next waits.
addEventListener('pointerdown', e => { fingersDown.add(e.pointerId); touchedAt = performance.now(); endHint(); if (nextHint()) hintSoon(); }, true);
for (const type of ['pointerup', 'pointercancel']) addEventListener(type, e => { fingersDown.delete(e.pointerId); touchedAt = performance.now(); }, true);

// Each teaching task also says, to a screen reader, what does the same without the gesture.
const HINT_OR = { right: 'Or tick its circle.', add: 'Or type in Add a thought, at the top.', drag: 'Or press Alt with the up or down arrow.',
  left: 'Or press S for its steps.', sweep: 'Or press the Sweep button.' };
function describeWelcome(list) {
  if (!isStartHere(list) && !openEl.querySelector('[aria-description]')) return;
  for (const li of openEl.children) {
    const kind = isStartHere(list) ? hintKind(li.dataset.id) : null, text = li.querySelector(':scope > .card > .text');
    if (!text) continue;
    if (kind) text.setAttribute('aria-description', HINT_OR[kind]); else text.removeAttribute('aria-description');
  }
}
// Reduce Motion: a small still arrow beside each open teaching task, pointing the way of its gesture.
const HINT_ARROWS = { right: 'M5 12h13M12.5 6.5L18 12l-5.5 5.5', add: 'M12 5v13M6.5 12.5L12 18l5.5-5.5', drag: 'M12 4.5v15M8 8.5l4-4 4 4M8 15.5l4 4 4-4',
  left: 'M19 12H6M11.5 6.5L6 12l5.5 5.5', sweep: 'M12 19V6M6.5 11.5L12 6l5.5 5.5' };
function markWelcome(list) {
  const on = calm.matches && isStartHere(list);
  if (!on && !openEl.querySelector('.hint-arrow')) return;
  for (const li of openEl.children) {
    const kind = on ? hintKind(li.dataset.id) : null, text = li.querySelector(':scope > .card > .text'), had = text?.querySelector('.hint-arrow');
    if (had && had.dataset.kind !== kind) had.remove();
    if (!kind || !text || had?.dataset.kind === kind) continue;
    const svg = document.createElementNS(SVG, 'svg'), path = document.createElementNS(SVG, 'path');
    svg.setAttribute('viewBox', '0 0 24 24'); svg.setAttribute('aria-hidden', 'true'); svg.classList.add('hint-arrow'); svg.dataset.kind = kind;
    path.setAttribute('d', HINT_ARROWS[kind]);
    svg.append(path);
    text.append(svg);
  }
}

// Start here is done once none of its teaching tasks is left (swept, or put away): it then offers what comes next,
// a list of one's own or the examples (once; Undo offers them again): under the person's own tasks, if any are open.
const teaching = list => list.tasks.filter(t => hintKind(t.id));
const welcomeQuiet = list => isStartHere(list) && !teaching(list).length;
// A sweep of it that takes the last of them.
const welcomeEnds = list => isStartHere(list) && teaching(list).length > 0 && teaching(list).every(t => t.done);
function fillNext(node, list) {
  node.hidden = !welcomeQuiet(list);
  if (node.hidden) return;
  const examples = prefs.welcome.examples ?? [];
  const others = state.lists.filter(l => !isStartHere(l) && !examples.includes(l.id) && !isGuest(l)).length;
  node.querySelector('.first-list').textContent = others ? 'Make a new list' : 'Make your first list';
  node.querySelector('.see-example').hidden = !examplesNew().length;
}
// The example lists not already here: none twice, whether "See an example" added them or they were here already
// (the single-file preview opens on them).
const examplesNew = () => example().filter(list => !state.lists.some(l => l.name === list.name));
// Called from each drawing of the open list.
function welcomeRest(list) {
  const next = $('empty-next'), below = isStartHere(list) && list.tasks.some(t => !t.done);
  if (below !== next.classList.contains('after-open')) { next.classList.toggle('after-open', below); (below ? $('open') : $('empty-text')).after(next); }
  fillNext(next, list);
  markWelcome(list);
  describeWelcome(list);
  hintSoon();
}
// The same, for the list travelling in beside the open one (it must arrive looking exactly as it will be).
function ghostNext(empty, list) {
  if (!welcomeQuiet(list)) return;
  const next = $('empty-next').cloneNode(true);
  for (const node of [next, ...next.querySelectorAll('[id]')]) node.removeAttribute('id');
  for (const button of next.querySelectorAll('button')) button.tabIndex = -1;
  next.classList.toggle('after-open', list.tasks.some(t => !t.done));
  fillNext(next, list);
  empty.append(next);
}
$('first-list').addEventListener('click', () => openListDialog('new'));
$('bring-next').addEventListener('click', () => openImport());
$('see-example').addEventListener('click', () => {
  const lists = examplesNew();
  if (!lists.length || !act({ type: 'import_lists', lists }, { toast: `${plural(lists.length, 'example list')} added`, undo: true })) return;
  prefs.welcome.examples = lists.map(l => l.id);
  savePrefs();
  sound.play('add');
  showHome({ fold: true });
});
// Settings → About: Start here again, at the top, with its hints. The one already here is used (its teaching tasks
// open again, any that are gone come back first), or the one in Recently deleted; only when it has gone from there
// too is a new one put beside whatever is there.
$('replay-welcome').addEventListener('click', () => {
  const ids = welcomeIds(), there = ids && state.lists.find(l => l.id === ids.list && !isGuest(l));
  const binned = ids && !there && trashOf(state).find(entry => entry.kind === 'list' && entry.list?.id === ids.list);
  if (there) replayHere(there); else if (binned) replayHere(binned.list, binned); else plantAgain();
  prefs.welcome.met = true;
  prefs.welcome.hinted = [];
  savePrefs();
  settingsDialog.close();
  sound.play('open');
  openList(prefs.welcome.ids.list, { replace: true });
});
// `binned`: Start here's own entry in Recently deleted, which comes back first (with `list` as it was put there).
function replayHere(list, binned = null) {
  const ids = { ...welcomeIds() }, ops = binned ? [{ type: 'restore_trash', trashId: binned.id }] : [];
  const missing = WELCOME.filter(([kind]) => !list.tasks.some(t => t.id === ids[kind]));
  for (const [kind, onTouch, onMouse] of missing.reverse()) {
    // One swept or deleted comes back from Recently deleted as it was, so one already swept is never counted again
    // (a sweep counts each task once); only one gone from there too is written anew.
    const elsewhere = state.lists.some(l => l.tasks.some(t => t.id === ids[kind]));       // (moved to another list: it stays there)
    const binned = elsewhere ? null : trashOf(state).find(entry => entry.kind === 'task' && entry.listId === list.id && entry.task.id === ids[kind]);
    if (binned) { ops.push({ type: 'restore_trash', trashId: binned.id }); if (binned.task.done) ops.push({ type: 'update_item', listId: list.id, itemId: ids[kind], done: false }); continue; }
    ids[kind] = crypto.randomUUID(); ops.push({ type: 'add_item', listId: list.id, id: ids[kind], text: touchFirst.matches ? onTouch : onMouse, top: true });
  }
  for (const task of list.tasks) if (task.done && hintKind(task.id)) ops.push({ type: 'update_item', listId: list.id, itemId: task.id, done: false });
  if (state.lists[0] !== list) ops.push({ type: 'move_list', listId: list.id, beforeId: state.lists[0].id });
  if (!ops.length) return;
  const was = prefs.welcome.ids;
  prefs.welcome.ids = ids;
  if (!act(ops, { toast: binned ? '“Start here” is back, at the top' : '“Start here” is ready again, at the top', undo: true })) prefs.welcome.ids = was;
}
// A new Start here. Once the five have been counted by a sweep, the new five are marked as counted too, so deleting
// Start here and its Recently deleted and replaying cannot be a way to earn the same clean sweep again.
function plantAgain() {
  const was = prefs.welcome, list = plantWelcome().lists[0];
  if (was?.counted) for (const task of list.tasks) task.swept = true;
  prefs.welcome = { ...prefs.welcome, ...(was?.examples ? { examples: was.examples } : {}), ...(was?.counted ? { counted: true } : {}) };       // (the examples are not offered twice)
  if (!act([{ type: 'import_lists', lists: [list] }, { type: 'move_list', listId: list.id, beforeId: state.lists[0].id }],
    { toast: '“Start here” is back, at the top', undo: true })) prefs.welcome = was;
}

/* ---------- home-screen shortcuts (long-press the installed app's icon, where the phone supports it) ---------- */
function runShortcut(kind) {
  if (kind === 'add') {
    const list = state.lists.find(l => /^brain\s*dump$/i.test(l.name.trim()) && !isGuest(l)) ?? state.lists[0];
    openList(list.id, { replace: true });
    openQuickAdd(list.id);
  } else if (kind === 'bring') {
    openImport();                     // back from the guide to moving from Microsoft To Do, or its Open button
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
  if (account || editingId) return false;      // local mode only; do not pull the rug from under an open edit (the next change takes it in)
  state = incoming;
  if (!state.lists.some(l => l.id === activeId)) activeId = state.lists[0].id;
  recheckRewards();
  render({ flip: false });
});
addEventListener('hashchange', route);
wide.addEventListener('change', () => { applyView(); render({ flip: false }); });

// The address says which screen to start on and which list. It is read before anything is drawn, so the first
// frame is already the right one: no list drawn only to be left, no screen seen changing.
const startAt = location.hash.slice(1);
if (startAt === HOME_HASH || startAt === 'lists') view = 'home';
else if (startAt.startsWith('list-') && state.lists.some(l => l.id === startAt.slice(5))) activeId = startAt.slice(5);
applyView();
render({ flip: false });
renderSyncLine();
// The first screen arrives once, as a whole: until now the page has shown only the room's colour (boot.js).
// On a list the header comes down and the rows rise to meet it; on the Lists screen the tiles rise in.
// No sound, and nothing scales: this is the app arriving, not an effect.
function arrive() {
  const root = document.documentElement;
  root.style.removeProperty('background-color');          // (boot.js held last time's colour and scheme there; the stylesheet has them from here)
  root.style.removeProperty('color-scheme');
  root.removeAttribute('data-boot');
  const boot = $('boot');
  if (boot) afterMotion(boot.animate([{ opacity: 0 }], { duration: 120, fill: 'forwards' }), () => boot.remove());       // (from however far in it had faded)
  if (calm.matches) { app.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 120 }); return; }
  if (wide.matches) { riseIn([home, listPane], { by: 8 }); return; }
  if (view === 'home') { home.querySelector('.bar').animate([{ opacity: 0 }, { opacity: 1 }], { duration: MOTION.move }); arriveHome(); setTimeout(glint, MOTION.enter + 200); }
  else {
    $('list-bar').animate([{ transform: 'translateY(-100%)' }, { transform: 'none' }], { duration: MOTION.enter, easing: MOTION.drawer });
    riseIn([$('pager')], { delay: 120, by: 0 });
    arriveList(60);
  }
}
arrive();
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
