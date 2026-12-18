// Looking after an account: change the password, make a recovery code, use one after forgetting the
// password, sign out everywhere, delete the account, and let go of an account this device is signed out of.
// Also the About links at the end of Settings.
//
// app.js owns the lists, sync and the Settings sheet. It hands this module a handful of functions
// (`app`, below) and calls it when the Account section is drawn (render), when the server hands over a
// recovery code (showCode), when the server has said who is signed in (sessionSeen), before signing in
// (blocks) or out (heldBack), and once at start-up (start).
import { applyOp, validate, trashOf, daysOf } from './model.js';
import { api } from './sync.js';

export const APP_VERSION = '0.8.0';
const KEPT_KEY = 'quiet-list-kept';
// A delete request that got no answer is either carried out within moments or never. An account that is still
// signed in this long afterwards was not deleted.
const UNANSWERED_MS = 10 * 60 * 1000;

// After an account is deleted its own lists stay on the device, as the browser's lists. Lists the browser
// already held from before signing in are kept beside them (the import never overwrites anything), and so is
// what was in its Recently deleted, and so are the browser's own counts. Returns null when the account has no list of its own to keep; throws
// when the two sets do not fit together, so the caller can stop before anything is deleted.
export function listsToKeep(own, local = null) {
  let doc;
  try { doc = validate(structuredClone(own)); } catch { return null; }
  if (!local) return doc;
  const mine = new Set(doc.lists.map(list => list.id));
  keepAddedSinceCopy(doc, local);
  const others = local.lists.filter(list => !mine.has(list.id) && !list.link);
  if (others.length) applyOp(doc, { type: 'import_lists', lists: structuredClone(others) });
  const binned = new Set(trashOf(doc).map(entry => entry.id));
  const older = trashOf(local).filter(entry => !binned.has(entry.id));
  if (older.length) doc.trash = [...trashOf(doc), ...structuredClone(older)];
  keepCounts(doc, local);
  return validate(doc);
}
// The browser's tasks cleared, clean sweeps, old lists cleared and streak days were never copied into the account
// (the offer to copy lists says they stay with this browser), so they must not give way to the account's. Each
// number, and each day's count, is the larger of the two: never a sum, so working this out again on lists already
// kept (a deletion settled later meets the copy set aside at the time) counts nothing twice.
function keepCounts(doc, local) {
  const n = value => (Number.isInteger(value) && value > 0 ? value : 0), plain = v => (v && typeof v === 'object' && !Array.isArray(v) ? v : null);
  const lists = d => (Number.isInteger(plain(d.tally)?.lists) ? n(d.tally.lists) : n(plain(d.stats)?.cleared));
  const more = (field, of) => Math.max(n(of(doc)?.[field]), n(of(local)?.[field]));
  if (plain(doc.tally) || plain(local.tally)) {
    doc.tally = { ...plain(doc.tally), swept: more('swept', d => plain(d.tally)), sweeps: more('sweeps', d => plain(d.tally)), lists: Math.max(lists(doc), lists(local)) };
  }
  const cleared = more('cleared', d => plain(d.stats)), days = { ...daysOf(doc) };
  for (const [day, count] of Object.entries(daysOf(local))) days[day] = Math.max(days[day] ?? 0, count);
  if (!cleared && !Object.keys(days).length) return;
  doc.stats = { ...plain(doc.stats), cleared, ...(Object.keys(days).length ? { days } : {}) };
  if (!Object.keys(days).length) return;
  const record = plain(doc.streak) ?? {}, theirs = plain(local.streak) ?? {}, best = Math.max(n(record.best), n(theirs.best));
  doc.streak = { ...record, days: { ...days }, ...(best ? { best } : {}), ...(!record.carry && theirs.carry ? { carry: theirs.carry } : {}) };
}
// A browser list that was copied into the account earlier has the same id as the account's list. The account's
// version is the current one, but tasks the browser added to its own copy afterwards (while signed out) exist
// nowhere else: they join the account's list, each after the task it followed here. A task the account knows in
// any form (in a list or in Recently deleted) is the account's to decide about and is not brought back.
function keepAddedSinceCopy(doc, local) {
  const known = new Set();
  for (const list of doc.lists) for (const task of list.tasks) known.add(task.id);
  for (const entry of trashOf(doc)) for (const task of entry.task ? [entry.task] : entry.list?.tasks ?? []) known.add(task.id);
  for (const copy of local.lists) {
    const target = !copy.link && doc.lists.find(list => list.id === copy.id);
    if (!target) continue;
    let after = null;                        // the task the next one followed on this device, where it is in the account's list
    for (const task of copy.tasks) {
      if (known.has(task.id)) { if (target.tasks.some(t => t.id === task.id)) after = task.id; continue; }
      const at = after ? target.tasks.findIndex(t => t.id === after) + 1 : 0;
      target.tasks.splice(at, 0, structuredClone(task));
      known.add(task.id); after = task.id;
    }
  }
}

// The lists set aside on the device before the server is asked to delete an account, with whose they are and when.
// If the answer never arrives (a dropped connection, the app closed mid-request) the account may be gone all the
// same; this copy is then what the device falls back on. It is cleared only once the deletion is known to have
// happened (the lists become the device's own) or known not to have.
export function createAside(storage, now = () => Date.now()) {
  const read = () => { try { const kept = JSON.parse(storage.getItem(KEPT_KEY)); return kept?.username ? kept : null; } catch { return null; } };
  return {
    read,
    set(username, state) { try { storage.setItem(KEPT_KEY, JSON.stringify({ username, state, at: now() })); return true; } catch { return false; } },
    drop() { try { storage.removeItem(KEPT_KEY); } catch { /* nothing to clear */ } },
    // What the server's word on who is signed in means for the copy: 'adopt' (the session is gone, so the deletion
    // went through), 'drop' (that account is still signed in long after the request), or 'wait' (too soon to say,
    // someone else is signed in, or the server could not be asked: undefined).
    verdict(signedInAs) {
      const kept = read();
      if (!kept) return 'none';
      if (signedInAs === null) return 'adopt';
      return signedInAs === kept.username && now() - kept.at > UNANSWERED_MS ? 'drop' : 'wait';
    },
  };
}

const ACCOUNT_JOBS = {
  password: { title: 'Change password', fields: ['current', 'next'], currentLabel: 'Current password', go: 'Change password',
    lead: 'Your other devices are signed out when the password changes; this one stays signed in. Lists already on those devices stay visible there until they are removed on that device.' },
  recovery: { title: 'Recovery code', fields: ['current'], go: 'Make a new code',
    lead: 'A recovery code lets you set a new password if you ever forget yours. Making a new code switches the old one off.' },
  everywhere: { title: 'Sign out everywhere', fields: [], go: 'Sign out everywhere',
    lead: 'This signs you out on every phone, tablet and computer, including this one. Lists already on another device stay visible there until they are removed on that device. Assistants you connected stay connected.' },
  delete: { title: 'Delete account', fields: ['current'], currentLabel: 'Type your password to confirm', go: 'Delete my account', danger: true,
    lead: 'This erases everything below from the server, for good. It cannot be undone.' },
  recover: { title: 'Forgot password', fields: ['user', 'code', 'next'], go: 'Set new password',
    lead: 'Enter your username, the recovery code you saved when you made your account, and a new password. Every device is then signed out, and any assistant you connected is disconnected.' },
  code: { title: 'Your recovery code', fields: [], go: 'I have saved it',
    lead: 'Keep this somewhere safe. It is the only way back into your account if you forget your password, and it is shown only this once.' },
  forget: { title: 'Remove from this device', fields: [], go: 'Remove from this device', danger: true, lead: '' },
};
const TOO_MANY_LISTS = 'This device also holds lists from before you signed in, and together with your account’s there are more than fit. Remove a few lists, then try again.';
const NOT_STORED = 'This browser could not store your lists, so download a backup before you close it.';
const LOGIN_INTRO = 'Sign in to keep your lists on your account and see them on every device. The lists already in this browser stay here untouched.';

export function createAccountTools(app) {
  const $ = id => document.getElementById(id);
  const dialog = $('account-dialog'), form = $('acct-form'), error = $('acct-error'), submit = $('acct-submit'), peek = $('acct-next-show');
  const fields = { user: $('acct-user'), code: $('acct-code-in'), current: $('acct-current'), next: $('acct-next') };
  const aside = createAside(app.storage);
  let job = null, busy = false, shownCode = '', finishing = false;

  // Delete stays out of reach until a password is typed; everything else explains itself when pressed.
  const ready = () => { submit.disabled = busy || (job === 'delete' && !fields.current.value); };
  // Says what went wrong, in the sheet, where it can be seen even on a small screen with the keyboard up.
  function say(message) {
    error.textContent = message;
    error.scrollIntoView({ block: 'nearest' });
  }
  function fail(message, field) {
    field?.focus();
    say(message);
    return false;
  }
  // A reload or a closed tab would lose a code nobody has acknowledged yet, so while one is shown the browser asks first.
  const askBeforeLeaving = event => { event.preventDefault(); event.returnValue = ''; };
  function paintCode(code) {
    shownCode = code;
    window[code ? 'addEventListener' : 'removeEventListener']('beforeunload', askBeforeLeaving);
    const groups = code.split('-');
    $('acct-code').hidden = !code;
    [...$('acct-code').children].forEach((span, i) => { span.textContent = groups[i] ?? ''; });
  }
  // The new password, readable or not. It starts hidden every time the sheet opens.
  function showNext(visible) {
    fields.next.type = visible ? 'text' : 'password';
    peek.textContent = visible ? 'Hide' : 'Show';
    peek.setAttribute('aria-label', visible ? 'Hide the new password' : 'Show the new password');
  }
  // When a sheet closes and the button that opened it is gone (the sign-in form after signing in, the Manage
  // account rows after signing out), the keyboard and screen reader stay in the Account section.
  function backToAccount() {
    const active = document.activeElement;
    if (active && active !== document.body && active.offsetParent && !dialog.contains(active)) return;       // focus found its own way back
    if ($('account-title').offsetParent) $('account-title').focus();
  }

  function open(name, { code = '', lead = '' } = {}) {
    const spec = ACCOUNT_JOBS[name];
    job = name;
    $('acct-title').textContent = spec.title;
    $('acct-lead').textContent = lead || spec.lead;
    for (const box of form.querySelectorAll('[data-field]')) box.hidden = !spec.fields.includes(box.dataset.field);
    for (const input of Object.values(fields)) input.value = '';
    showNext(false);
    $('acct-current-label').textContent = spec.currentLabel ?? 'Password';
    $('acct-erased').hidden = $('acct-kept').hidden = name !== 'delete';
    paintCode(name === 'code' ? code : '');
    // A recovery code has one way out, "I have saved it". While it shows, the sheet is marked data-stay, which the
    // sheets in app.js honour: no tap outside, no Escape or back gesture, no swipe down.
    dialog.toggleAttribute('data-stay', name === 'code');
    $('acct-cancel').hidden = $('acct-close').hidden = name === 'code';
    $('acct-copy').hidden = name !== 'code';
    $('acct-copy').textContent = 'Copy';
    submit.textContent = spec.go;
    submit.classList.toggle('danger', !!spec.danger);
    error.textContent = '';
    busy = false;
    if (name === 'recover') fields.user.value = $('login-name').value.trim();     // what was typed in the sign-in form
    ready();
    app.openSheet(dialog);
    $('acct-body').scrollTop = 0;
    // Start typing straight away, except where there is something to read first.
    const first = name === 'delete' ? null : fields[spec.fields.find(key => !fields[key].value)];
    (first ?? (name === 'code' ? submit : $('acct-body'))).focus({ preventScroll: true });
  }

  // The server's answer to a request: { ok, status, data }, or { lost: true } when none arrived. A request about the
  // signed-in account names it (`as`), the way sync does: if this browser's session has since become someone else's
  // (signed in from another tab, or on an assistant's consent page), the server refuses instead of acting on them.
  async function send(path, body, as = null) {
    try {
      const result = await api('POST', path, body, as ? { 'x-quiet-user': as } : {});
      return { ok: result.ok, status: result.status, data: result.data ?? {} };
    } catch { return { lost: true }; }
  }
  // Returns the server's answer, or null after showing why it did not work.
  async function post(path, body, as) {
    const answer = await send(path, body, as);
    if (answer.ok) return answer.data;
    say(answer.lost ? 'Could not reach the server. Check the connection and try again.' : answer.data.otherAccount ? someoneElse(as) : answer.data.error ?? 'That did not work. Try again.');
    return null;
  }
  // The account a request from this sheet is about: the one signed in on this device. When the device has been signed
  // out of it since the sheet opened, says so and returns null; nothing is sent.
  function signedInAs() {
    const name = app.username();
    if (!name) say(`This device is signed out of “${app.held()?.username ?? 'your account'}”, so nothing was changed. Close this and sign in again first.`);
    return name;
  }
  // The server says this browser is signed in to another account now. Nothing was changed; the device shows as signed out.
  function someoneElse(name) {
    app.signedOut();
    return `This browser is now signed in to a different account, so nothing was changed. Sign in as “${name}” again first.`;
  }
  // Who the server says this device is signed in as: a username, null for nobody, undefined when it cannot be asked.
  async function whoAmI() {
    try {
      const result = await api('GET', '/api/session');
      return result.ok && result.data && 'user' in result.data ? result.data.user?.username ?? null : undefined;
    } catch { return undefined; }
  }
  const newPasswordOk = () => fields.next.value.length >= 12 || fail('Use a new password of at least 12 characters.', fields.next);

  // The lists that stay when this device lets go of the account: the account's own, beside whatever the browser
  // held from before signing in. Throws when together they are more than fit.
  function keepable() {
    const local = app.localLists();
    return listsToKeep(app.ownLists(), local && !local.problem ? local.state : null);
  }
  // The account is gone from the server. Its lists become this device's own, and the person is told, once: the
  // answer to the request and the device noticing it is signed out can both lead here.
  async function deleted(keep) {
    if (finishing) return;
    finishing = true;
    try {
      const stored = await app.leave(keep);
      if (stored) aside.drop();
      if (dialog.open) dialog.close();
      app.finish(!keep ? 'Your account is deleted.' : stored ? 'Your account is deleted. Your lists are still here, on this device only.' : `Your account is deleted. ${NOT_STORED}`);
    } finally { finishing = false; }
  }
  // A delete request went out from this device and was never answered, and now the session has ended: it went through.
  async function settle() {
    const kept = aside.read(), held = app.held();
    if (finishing || !kept || (held && held.username !== kept.username)) return;
    let keep = kept.state;                   // the copy made at the time, unless the device still holds something newer
    if (held) { try { keep = keepable() ?? keep; } catch { /* the copy made at the time will do */ } }
    else {
      const local = app.localLists();
      try { keep = listsToKeep(kept.state, local && !local.problem ? local.state : null); } catch { return; }       // too many to merge: leave the copy where it is
    }
    await deleted(keep);
  }

  const run = {
    async password() {
      const me = signedInAs();
      if (!me) return;
      if (!fields.current.value) return fail('Type your current password.', fields.current);
      if (!newPasswordOk()) return;
      if (!(await post('/api/account/password', { current: fields.current.value, next: fields.next.value }, me))) return;
      dialog.close();
      app.keepReminders();          // the server forgot every device's reminders with the old password; this one signs up again
      app.status('Password changed. Your other devices were signed out.');
    },
    async recovery() {
      const me = signedInAs();
      if (!me) return;
      if (!fields.current.value) return fail('Type your password.', fields.current);
      const made = await post('/api/account/recovery', { password: fields.current.value }, me);
      if (made?.recoveryCode) open('code', { code: made.recoveryCode });
    },
    async everywhere() {
      const me = signedInAs();
      if (!me) return;
      const waiting = await app.settle();
      if (waiting) return fail(`${waiting} change${waiting === 1 ? ' has' : 's have'} not reached your account yet. Reconnect, then try again, or ${waiting === 1 ? 'it' : 'they'} would be lost.`);
      if (!(await post('/api/account/signout-all', undefined, me))) return;
      await app.leave();
      aside.drop();                 // the server answered as this account just now, so no earlier deletion went through
      dialog.close();
      app.status('Signed out everywhere. This device no longer holds your account lists.');
      backToAccount();
    },
    async delete() {
      const me = signedInAs();
      if (!me) return;
      let keep;
      try { keep = keepable(); } catch { return fail(TOO_MANY_LISTS); }
      // Set the lists aside before anything is sent: whatever happens to the answer, they are on the device.
      const unanswered = !!aside.read();
      if (!aside.set(me, keep)) return fail('This browser has no room left to set your lists aside, so nothing was deleted. Download a backup first (Settings, then Backup), then try again.');
      const answer = await send('/api/account/delete', { password: fields.current.value }, me);
      if (answer.ok) return void await deleted(keep);
      if (answer.data?.otherAccount) {                      // refused: nothing was deleted, and nothing on the device changes
        if (!unanswered) aside.drop();
        return say(someoneElse(me));
      }
      // No answer, or "sign in first" after an earlier try got none: the account may be gone all the same. Ask the
      // server who this device is to it now; if nobody, it is.
      if (answer.lost || (unanswered && answer.status === 401)) {
        const who = await whoAmI();
        if (finishing || !app.held()) return;                 // the device noticed by itself while we were asking
        if (who === null) return void await deleted(keep);
      }
      if (!answer.lost && !unanswered) aside.drop();          // the server said no, so nothing was deleted
      say(answer.lost ? 'Could not reach the server. Check the connection and try again. Your lists stay on this device either way.' : answer.data.error ?? 'That did not work. Try again.');
      fields.current.select();
    },
    async recover() {
      if (!fields.user.value.trim()) return fail('Type your username.', fields.user);
      if (!fields.code.value.trim()) return fail('Type your recovery code.', fields.code);
      if (!newPasswordOk()) return;
      const stuck = tools.blocks(fields.user.value, 'Close this and');
      if (stuck) return fail(stuck, fields.user);
      const back = await post('/api/recover', { username: fields.user.value, code: fields.code.value, newPassword: fields.next.value });
      if (!back) return;
      if (!(await app.enter(back.user.username))) return fail('Your password is changed, but your lists could not be loaded. Check the connection, then sign in with the new password.');
      app.status('Signed in with your new password.');
      open('code', { code: back.recoveryCode, lead: 'You are signed in with your new password. The code you just used is spent, so here is a new one. Keep it somewhere safe: it is shown only this once.' });
    },
    async code() {
      paintCode('');
      dialog.close();
      backToAccount();
    },
    async forget() {
      await app.leave();
      aside.drop();
      dialog.close();
      app.status('Removed. This device no longer holds that account’s lists.');
      backToAccount();
    },
  };

  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (busy || !job) return;
    error.textContent = '';
    busy = true; ready();
    try { await run[job](); } finally { busy = false; ready(); }
  });
  fields.current.addEventListener('input', ready);
  peek.addEventListener('click', () => { showNext(fields.next.type === 'password'); fields.next.focus(); });
  $('acct-copy').addEventListener('click', async () => {
    try { await navigator.clipboard.writeText(shownCode); $('acct-copy').textContent = 'Copied'; }
    catch { say('This browser would not allow copying. Write the code down instead.'); }
  });
  dialog.addEventListener('close', () => {
    if (dialog.open) return;                 // already opened again for the next step
    // A browser can still force a dialog shut (a second Escape with no touch in between). A code that has not
    // been acknowledged is simply shown again: the same code, since there is no other way to see it.
    if (job === 'code' && shownCode) {
      app.openSheet(dialog);
      say('Save the code first, then press “I have saved it”. It cannot be shown again.');
      submit.focus({ preventScroll: true });
      return;
    }
    // Nothing typed or shown is left behind in a closed sheet.
    paintCode(''); showNext(false);
    for (const input of Object.values(fields)) input.value = '';
    dialog.removeAttribute('data-stay');
    job = null;
  });

  $('account-password').addEventListener('click', () => open('password'));
  $('account-recovery').addEventListener('click', () => open('recovery'));
  $('account-signout-all').addEventListener('click', () => open('everywhere'));
  $('account-delete').addEventListener('click', () => open('delete'));
  $('forgot-open').addEventListener('click', () => open('recover'));
  // Signed out, with the account's lists still on the device: the two ways to let go of the account here.
  $('account-keep').addEventListener('click', async () => {
    let keep;
    try { keep = keepable(); } catch { return app.status(TOO_MANY_LISTS); }
    const stored = await app.leave(keep);
    if (stored) aside.drop();
    app.status(stored ? 'Kept. These lists now belong to this device only, with no account and no sync.' : NOT_STORED);
    backToAccount();
  });
  $('account-forget').addEventListener('click', () => {
    const held = app.held(), waiting = app.pending();
    open('forget', { lead: `This removes the lists of “${held.username}” from this device. If the account still exists, they are safe in it and come back when you sign in. If it was deleted, this is the only copy: keep the lists or download a backup first.${
      waiting ? ` ${waiting} change${waiting === 1 ? '' : 's'} made here since you were signed out would be lost.` : ''}` });
  });

  const tools = {
    // Called whenever the Account section is drawn: what the sign-in form offers, and the About links.
    render({ signingUp = false } = {}) {
      const open = app.server()?.signup === 'open', held = app.held(), stranded = held?.signedOut ? held.username : null;
      $('setup-row').hidden = !signingUp || open;           // nobody needs a setup code while sign-up is open to all
      $('signup-hint').hidden = !signingUp || !open;
      $('forgot-open').hidden = signingUp;
      // Signed out but still holding the account's lists: say so, and offer the ways on besides signing in again.
      $('login-intro').textContent = stranded ? `You are signed out of “${stranded}” on this device. Its lists are still here. Sign in again to carry on syncing.` : LOGIN_INTRO;
      $('account-out').hidden = !stranded;
      if (stranded && !$('login-name').value) $('login-name').value = stranded;
      $('about-version').textContent = APP_VERSION;
      $('about-links').hidden = app.standalone();           // the single-file preview has no pages to link to
      $('about-delete').hidden = !app.username();
    },
    // The server shows a recovery code exactly once: after sign-up, after making a new one, and after using one.
    showCode(code) { if (typeof code === 'string' && code) open('code', { code }); },
    // The server has said who is signed in on this device (a username, or null). A deletion sent from here that
    // was never answered is settled by that: gone with the session, or not carried out after all.
    sessionSeen(username) {
      const verdict = aside.verdict(username);
      if (verdict === 'adopt') settle();
      else if (verdict === 'drop') aside.drop();
    },
    // Why `name` cannot sign in here just now, or ''. Signing in as someone else would throw away the lists of
    // the signed-out account still on this device, which may be the only copy; the person decides about them first.
    // `where` says where that choice is, from wherever the message is shown.
    blocks(name, where = 'In Settings, under Account,') {
      const held = app.held();
      return held?.signedOut && String(name).trim().toLowerCase() !== held.username
        ? `This device still holds the lists of “${held.username}”, who is signed out. ${where} choose to keep or remove them first.` : '';
    },
    // Signing out on this device while a deletion sent from it was never answered: the account may be gone, and
    // this copy the last one. Returns the lists to keep in that case, null for an ordinary sign-out.
    async heldBack() {
      const kept = aside.read();
      if (!kept || kept.username !== app.held()?.username) return null;
      if (aside.verdict(await whoAmI()) === 'drop') { aside.drop(); return null; }
      let keep = kept.state;
      try { keep = keepable() ?? keep; } catch { /* the copy made at the time will do */ }
      aside.drop();
      return keep;
    },
    // Opened as ?settings=account (the Delete account page links here) or ?settings=about (back from Privacy or Support).
    start(sessionReady) {
      const section = new URLSearchParams(location.search).get('settings');
      if (section !== 'account' && section !== 'about') return;
      try { history.replaceState(null, '', location.pathname + location.hash); } catch { /* some hosts refuse; harmless */ }
      sessionReady.then(() => app.openSettings(section));
    },
  };
  return tools;
}
