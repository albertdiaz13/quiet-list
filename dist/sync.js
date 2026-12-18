// Account mode: the server holds the lists; this keeps a copy on the device so the app
// opens instantly and keeps working offline.
//
//   shown lists = last server copy + changes not yet confirmed by the server
//
// Changes wait in a queue that survives reloads. Each carries its own id, so a retry after
// a dropped connection cannot apply twice. Nothing here touches the browser-local lists.
import { applyOp } from './model.js';

const CACHE_KEY = 'quiet-list-account';
// How often an open app looks at the server. Changes made here are always sent at once; this is only about
// noticing changes made elsewhere. A server on a free plan has a daily allowance of requests, so an app
// nobody is touching asks far less often, and a hidden or offline one does not ask at all.
export const POLL_ACTIVE_MS = 8000;        // someone is using the app
export const POLL_IDLE_MS = 30000;         // it is open, but nothing has been touched for a minute
export const ACTIVE_FOR_MS = 60000;

// The wait before the next look, or null for "not until something wakes us".
export function pollDelay({ visible, online, idleFor, failing = false }) {
  if (!visible || !online) return null;
  if (failing) return POLL_IDLE_MS;        // the server is not answering: keep trying, gently
  return idleFor < ACTIVE_FOR_MS ? POLL_ACTIVE_MS : POLL_IDLE_MS;
}

// After changes could not be sent, the wait before trying again: 2 seconds, doubling to a minute, or longer when the
// server says how long (its Retry-After, in seconds or as a date, up to ten minutes). A server that is struggling, or
// on its daily allowance, is not made busier by every device that has something waiting.
export const RETRY_FIRST_MS = 2000;
export const RETRY_MOST_MS = 60000;
const RETRY_ASKED_MOST_MS = 600000;
export function retryDelay(failures, retryAfter = null, now = Date.now()) {
  const backoff = Math.min(RETRY_MOST_MS, RETRY_FIRST_MS * 2 ** Math.max(0, failures - 1));
  const text = String(retryAfter ?? '').trim();
  const asked = !text ? NaN : /^\d+$/.test(text) ? Number(text) * 1000 : Date.parse(text) - now;
  return Number.isFinite(asked) ? Math.min(RETRY_ASKED_MOST_MS, Math.max(backoff, asked)) : backoff;
}

// Runs `look` on that rhythm. `visible`, `online` and `failing` are asked each time, never cached.
export function createPoller({ look, visible, online, failing = () => false, now = () => Date.now() }) {
  let timer = null, lastTouch = 0, lastLook = -Infinity, running = false;
  const lookNow = () => { lastLook = now(); look(); };
  function plan() {
    clearTimeout(timer); timer = null;
    if (!running) return;
    const delay = pollDelay({ visible: visible(), online: online(), idleFor: now() - lastTouch, failing: failing() });
    if (delay != null) timer = setTimeout(() => { timer = null; lookNow(); plan(); }, delay);
  }
  // Back on screen, back online, or a push message arrived: look now, then carry on. Coming back to the app
  // fires several of these together (focus and visibility); they share one look.
  function wake() {
    if (!running) return;
    if (visible() && online() && now() - lastLook >= 1000) lookNow();
    plan();
  }
  return {
    wake,
    refresh: plan,          // something the rhythm depends on has changed (the server started or stopped answering)
    start() { running = true; lastTouch = now(); plan(); },
    stop() { running = false; plan(); },
    // A touch, a key or a click. The first one after a quiet minute looks at once, so what is on screen is current.
    touched() {
      const wasIdle = now() - lastTouch >= ACTIVE_FOR_MS;
      lastTouch = now();
      if (running && wasIdle) wake();
    },
  };
}

export async function api(method, path, body, headers = {}) {
  const response = await fetch(path, {
    method, credentials: 'same-origin', cache: 'no-store',
    headers: { ...(body !== undefined ? { 'content-type': 'application/json' } : {}), ...(method !== 'GET' ? { 'x-quiet': '1' } : {}), ...headers },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  let data = null;
  if (response.status !== 304 && (response.headers.get('content-type') || '').includes('json')) {
    try { data = await response.json(); } catch { /* treated as no data */ }
  }
  return { status: response.status, ok: response.ok, data, retryAfter: response.headers.get('retry-after') };
}

// `onSignedOut` is called when the server itself refuses this device's session (a 401 to one of its own requests),
// with `{ otherAccount: true }` when the browser's session turned out to be a different account's.
export function createAccountSync({ storage, onChange, onStatus, onSignedOut = () => {} }) {
  let username = null, base = null, version = 0, queue = [];
  let held = false, sending = false, online = true, signedOut = false, retry = 0;
  let sent = Promise.resolve();            // settles when the request in flight (if any) has been answered
  // Sends in a row that did not get through, and the moment before which the server is not sent to again after it
  // answered "busy" or failed (only a request someone makes on purpose goes sooner).
  let failures = 0, pauseUntil = 0;

  // Every tab of this browser signed in to the account shares the stored copy, and each holds its own queue. Before
  // a tab writes the copy it takes in what the others queued (and a newer server copy one of them received), so the
  // tab that saves last never drops another's changes. A change it once saw stored that is gone from there now was
  // sent, or undone, by another tab: it is let go here too.
  const known = new Set();                 // every change this tab has held: one it has let go of never comes back
  const stored = new Set();                // the changes this tab has seen in the stored copy
  const mine = new Map();                  // the changes made in this tab, in order: Undo takes back only its own
  let made = 0, written = null;            // the stored text as this tab last wrote it: unchanged, there is nothing to take in
  function adopt() {
    let cached;
    try {
      const raw = storage.getItem(CACHE_KEY);
      if (raw === written) return false;
      cached = JSON.parse(raw);
    } catch { return false; }
    if (!cached || cached.username !== username || !Array.isArray(cached.queue)) return false;
    const there = new Set(cached.queue.map(entry => entry?.opId));
    const before = queue.length;
    queue = queue.filter(entry => there.has(entry.opId) || !stored.has(entry.opId));
    let changed = queue.length !== before;
    for (const entry of cached.queue) {
      if (typeof entry?.opId !== 'string' || known.has(entry.opId)) continue;
      known.add(entry.opId); queue.push(entry); changed = true;
    }
    for (const id of there) stored.add(id);
    if (cached.base && Number(cached.version) > version) { base = cached.base; version = Number(cached.version); changed = true; }
    return changed;
  }
  const persist = () => {
    adopt();
    try { storage.setItem(CACHE_KEY, written = JSON.stringify({ username, version, base, queue })); } catch { /* cache only */ }
    for (const { opId } of queue) { stored.add(opId); known.add(opId); }
  };
  // Another tab saved the stored copy: what it queued shows here at once, and goes with this tab's own changes.
  const heard = event => { if (event.key === CACHE_KEY && active() && !signedOut && adopt()) { onChange(); report(); } };
  const report = () => onStatus({ username, pending: queue.length, online, signedOut, sending });
  // Whether the last request got through. The polling rhythm depends on it, so it is told when this flips.
  const reached = ok => { if (online !== ok) { online = ok; poller.refresh(); } };
  const active = () => !!username && !!base;
  const refused = data => { signedOut = true; onSignedOut({ otherAccount: data?.otherAccount === true }); };
  // Every sync request says whose lists it is about, so a session that belongs to someone else is refused
  // instead of answered with (or changed by) the wrong account's lists.
  const whose = () => ({ 'x-quiet-user': username });

  function current() {
    const doc = structuredClone(base);
    for (const { op } of queue) { try { applyOp(doc, op); } catch { /* the server copy moved on; this change no longer applies */ } }
    return doc;
  }

  async function pull() {
    if (!username || sending || signedOut) return;
    try {
      const result = await api('GET', '/api/state', undefined, { ...whose(), ...(base ? { 'if-none-match': `"${version}"` } : {}) });
      reached(true);
      if (result.status === 401) refused(result.data);
      else if (result.status === 200 && result.data?.doc && !sending && result.data.version >= version) {   // never step back to an older copy
        base = result.data.doc; version = result.data.version;
        persist(); onChange();
      }
    } catch { reached(false); }
    report();
  }

  // Sends the waiting changes. `eager` is for a request someone makes on purpose (signing out, sharing a list): one
  // request, so it goes even while the server has asked for a pause.
  async function flush({ eager = false } = {}) {
    clearTimeout(retry);
    if (sending || held || !queue.length || !active() || signedOut) return;
    if (!eager && Date.now() < pauseUntil) { later(pauseUntil - Date.now()); return; }
    sending = true; report();
    let answered;
    sent = new Promise(resolve => { answered = resolve; });
    const batch = queue.slice(0, 100);
    const ids = new Set(batch.map(entry => entry.opId));
    let missed = null;                       // why it did not get through: the server's answer, or {} for no answer at all
    try {
      const result = await api('POST', '/api/ops', { ops: batch }, whose());
      reached(true);
      if (result.status === 401) refused(result.data);
      else if (result.ok && result.data?.doc) {
        queue = queue.filter(entry => !ids.has(entry.opId));
        base = result.data.doc; version = result.data.version;
        persist(); onChange();
      } else if (result.status >= 400 && result.status < 500 && ![408, 409, 429].includes(result.status)) {
        queue = queue.filter(entry => !ids.has(entry.opId));   // the server will never accept these; do not wedge the queue
        persist(); onChange();
      } else missed = result;                                    // busy, or failing: these are tried again, later
    } catch { reached(false); missed = {}; }
    sending = false; answered(); report();
    const more = queue.length && !held && !signedOut;
    if (missed) {
      const wait = retryDelay(++failures, missed.retryAfter);
      if (missed.status) pauseUntil = Date.now() + wait;      // no answer at all is different: coming back online sends at once
      if (more) later(wait);
    } else {
      failures = pauseUntil = 0;
      if (more) retry = setTimeout(flush, 50);               // more than one batch, or changes made meanwhile: straight on
    }
  }
  // A try after a failure waits for the app to be on screen: a hidden tab asks nothing, and showing it again wakes sync.
  function later(wait) { if (visible()) retry = setTimeout(() => { if (visible()) flush(); }, wait); }

  const visible = () => document.visibilityState === 'visible';
  // While changes are waiting, sending them is what brings the newest copy back, so there is nothing to look for.
  const poller = createPoller({ look: () => { if (!queue.length) pull(); }, visible, online: () => navigator.onLine !== false, failing: () => !online });
  const wake = () => { if (visible()) flush(); poller.wake(); };
  const touched = () => poller.touched();
  const pushed = event => { if (event.data?.type === 'sync') poller.wake(); };       // the offline worker says a push message came in
  function listen(on) {
    const change = on ? 'addEventListener' : 'removeEventListener';
    for (const type of ['online', 'focus']) window[change](type, wake);
    window[change]('storage', heard);
    document[change]('visibilitychange', wake);
    for (const type of ['pointerdown', 'keydown', 'touchstart']) window[change](type, touched, { capture: true, passive: true });
    navigator.serviceWorker?.[change]('message', pushed);
    if (on) poller.start(); else poller.stop();
  }

  return {
    current, pull,
    flush: () => flush({ eager: true }),
    pending: () => queue.length,
    username: () => username,
    isSignedOut: () => signedOut,
    // Returns the cached username if this device already holds an account copy.
    resume() {
      try {
        const cached = JSON.parse(storage.getItem(CACHE_KEY));
        if (!cached?.username || !cached.base) return null;
        ({ username, version, base } = cached);
        queue = Array.isArray(cached.queue) ? cached.queue : [];
        for (const { opId } of queue) { stored.add(opId); known.add(opId); }
        return username;
      } catch { return null; }
    },
    // Starts syncing as `name`. A cached copy that belongs to someone else is discarded.
    async begin(name) {
      if (username !== name) { username = name; base = null; version = 0; queue = []; known.clear(); stored.clear(); mine.clear(); }
      signedOut = false; failures = pauseUntil = 0;
      listen(true);
      await pull();
      if (base) flush();
      return active();
    },
    markSignedOut() { signedOut = true; report(); },
    record(ops) {
      for (const op of ops) {
        const opId = crypto.randomUUID();
        queue.push({ opId, op }); known.add(opId); mine.set(opId, ++made);
      }
      persist(); report();
      clearTimeout(retry);
      retry = setTimeout(flush, 250);
    },
    // Undo's bookmark: how many changes this tab had made when it was offered. Changes before it may be confirmed (and
    // leave the queue) while the offer is on screen, and another tab's may join it, so a position in the queue would
    // point at the wrong change. Undo takes back only this tab's own changes made after the bookmark.
    mark: () => made,
    rewind(mark) {
      queue = queue.filter(entry => !(mine.get(entry.opId) > mark));
      persist(); report();
    },
    // Sends everything waiting, Undo's offer included, and waits for the answers (a request already in flight
    // too). Resolves with how many changes are still waiting: 0 unless the server could not be reached or refused.
    async settle() {
      held = false;
      for (let round = 0; round < 50 && queue.length && active() && !signedOut; round++) {
        if (sending) { await sent; continue; }
        const before = queue.length;
        await flush({ eager: true });
        if (queue.length >= before) break;                     // it did not get through: say so rather than wait
      }
      return queue.length;
    },
    // While an Undo offer is on screen nothing is sent, so undoing is just forgetting the change.
    hold(value) { held = value; if (!held) flush(); },
    stop({ forget = false } = {}) {
      listen(false); clearTimeout(retry);
      if (forget) { try { storage.removeItem(CACHE_KEY); } catch { /* nothing to clear */ } }
      username = null; base = null; queue = []; version = 0; signedOut = false; held = false; failures = pauseUntil = 0;
      known.clear(); stored.clear(); mine.clear();
    },
  };
}
