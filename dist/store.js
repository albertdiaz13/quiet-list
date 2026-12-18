// Persistence boundary. The UI only ever talks to a store through load / save / watch,
// so a future owner-scoped remote store can replace this one without touching the views.
//
// This implementation keeps everything in one browser's localStorage: unencrypted,
// no account, no sync. It is not a backend and must not be described as one.

import { validate, sample, STORAGE_KEY } from './model.js';

// Several tabs of one browser can have the lists open at once. Each saves the whole document, so before a change
// a tab takes in any newer save from another tab (`newer`), and the changes themselves are logged (`key-log`, the
// last LOG_MAX) so that an Undo in one tab can put its own document back and replay what the other tabs did
// meanwhile, instead of throwing their work away. The document itself is stored exactly as before.
const LOG_MAX = 100;

export function createLocalStore(storage, key = STORAGE_KEY) {
  const logKey = key + '-log';
  const tab = Math.random().toString(36).slice(2) + Date.now().toString(36);
  let seen = null;                          // the stored text as this tab last read, wrote or took in
  const readLog = () => { try { const log = JSON.parse(storage.getItem(logKey)); return Array.isArray(log) ? log : []; } catch { return []; } };
  const writeLog = log => { try { storage.setItem(logKey, JSON.stringify(log.slice(-LOG_MAX))); } catch { try { storage.removeItem(logKey); } catch { /* the log is a help, not a must */ } } };
  return {
    // Returns { state, problem }. A read failure never overwrites what is stored.
    load() {
      let raw = null;
      try {
        raw = storage.getItem(key);
        seen = raw;
        if (raw) return { state: validate(JSON.parse(raw)), problem: null };
        return { state: sample(), problem: null };
      } catch {
        // Set the unreadable copy aside so the next save cannot destroy it.
        try { if (raw) storage.setItem(key + '-unreadable', raw); } catch { /* nothing more we can do */ }
        return { state: sample(), problem: 'unreadable' };
      }
    },
    // `ops`: the changes that made this state, for the log (the log is written first, so a tab that hears of the
    // save finds them there).
    save(state, ops = []) {
      try {
        if (ops.length) {
          const log = readLog();
          let seq = Number(log.at(-1)?.seq) || 0;
          for (const op of ops) log.push({ seq: ++seq, tab, op });
          writeLog(log);
        }
        const raw = JSON.stringify(state);
        storage.setItem(key, raw);
        seen = raw;
        return true;
      } catch {
        return false;
      }
    },
    // What another tab saved since this one last looked, or null. Storage events arrive late, and the app sets
    // them aside during an edit; a change is applied to this, never to a copy another tab has moved on from.
    newer() {
      try {
        const raw = storage.getItem(key);
        if (!raw || raw === seen) return null;
        const state = validate(JSON.parse(raw));
        seen = raw;
        return state;
      } catch { return null; }
    },
    // Undo's bookmark in the log, and the changes other tabs logged after it, oldest first.
    mark: () => Number(readLog().at(-1)?.seq) || 0,
    othersSince: mark => readLog().filter(entry => entry.seq > mark && entry.tab !== tab).map(entry => entry.op),
    // This tab's own changes after the bookmark were undone: they are no longer there for another tab to replay.
    forget(mark) {
      const log = readLog();
      const kept = log.filter(entry => !(entry.seq > mark && entry.tab === tab));
      if (kept.length !== log.length) writeLog(kept);
    },
    // Calls back with the new state when another tab of this browser saves. A save that has already been
    // overtaken (by this tab or another) is not news. `onChange` returns false when it does not take it in now.
    watch(onChange) {
      addEventListener('storage', event => {
        if (event.key !== key || !event.newValue || event.newValue === seen) return;
        try { if (event.newValue !== storage.getItem(key)) return; } catch { return; }
        try { if (onChange(validate(JSON.parse(event.newValue))) !== false) seen = event.newValue; } catch { /* ignore a bad write from elsewhere */ }
      });
    },
  };
}

export function safeStorage() {
  try {
    const probe = '__quiet_probe__';
    localStorage.setItem(probe, '1');
    localStorage.removeItem(probe);
    return localStorage;
  } catch {
    const memory = new Map();
    return {
      getItem: k => (memory.has(k) ? memory.get(k) : null),
      setItem: (k, v) => { memory.set(k, String(v)); },
      removeItem: k => { memory.delete(k); },
      volatile: true,
    };
  }
}
