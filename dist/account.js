// Looking after an account: change the password, make a recovery code, use one after forgetting the
// password, sign out everywhere, delete the account. Also the About links at the end of Settings.
//
// app.js owns the lists, sync and the Settings sheet. It hands this module a handful of functions
// (`app`, below) and calls it at three points: when the Account section is drawn (render), when the
// server hands over a recovery code (showCode), and once at start-up (start).
import { applyOp, validate, trashOf } from './model.js';
import { api } from './sync.js';

export const APP_VERSION = '0.8.0';

// After an account is deleted its own lists stay on the device, as the browser's lists. Lists the browser
// already held from before signing in are kept beside them (the import never overwrites anything), and so is
// what was in its Recently deleted. Returns null when the account has no list of its own to keep; throws
// when the two sets do not fit together, so the caller can stop before anything is deleted.
export function listsToKeep(own, local = null) {
  let doc;
  try { doc = validate(structuredClone(own)); } catch { return null; }
  if (!local) return doc;
  const mine = new Set(doc.lists.map(list => list.id));
  const others = local.lists.filter(list => !mine.has(list.id) && !list.link);
  if (others.length) applyOp(doc, { type: 'import_lists', lists: structuredClone(others) });
  const binned = new Set(trashOf(doc).map(entry => entry.id));
  const older = trashOf(local).filter(entry => !binned.has(entry.id));
  if (older.length) doc.trash = [...trashOf(doc), ...structuredClone(older)];
  return validate(doc);
}

const ACCOUNT_JOBS = {
  password: { title: 'Change password', fields: ['current', 'next'], currentLabel: 'Current password', go: 'Change password',
    lead: 'Your other devices are signed out when the password changes. This one stays signed in.' },
  recovery: { title: 'Recovery code', fields: ['current'], go: 'Make a new code',
    lead: 'A recovery code lets you set a new password if you ever forget yours. Making a new code switches the old one off.' },
  everywhere: { title: 'Sign out everywhere', fields: [], go: 'Sign out everywhere',
    lead: 'This signs you out on every phone, tablet and computer, including this one. Assistants you connected stay connected.' },
  delete: { title: 'Delete account', fields: ['current'], currentLabel: 'Type your password to confirm', go: 'Delete my account', danger: true,
    lead: 'This erases everything below from the server, for good. It cannot be undone.' },
  recover: { title: 'Forgot password', fields: ['user', 'code', 'next'], go: 'Set new password',
    lead: 'Enter your username, the recovery code you saved when you made your account, and a new password.' },
  code: { title: 'Your recovery code', fields: [], go: 'I have saved it',
    lead: 'Keep this somewhere safe. It is the only way back into your account if you forget your password, and it is shown only this once.' },
};

export function createAccountTools(app) {
  const $ = id => document.getElementById(id);
  const dialog = $('account-dialog'), form = $('acct-form'), error = $('acct-error'), submit = $('acct-submit');
  const fields = { user: $('acct-user'), code: $('acct-code-in'), current: $('acct-current'), next: $('acct-next') };
  let job = null, busy = false, shownCode = '';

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
  function paintCode(code) {
    shownCode = code;
    const groups = code.split('-');
    $('acct-code').hidden = !code;
    [...$('acct-code').children].forEach((span, i) => { span.textContent = groups[i] ?? ''; });
  }

  function open(name, { code = '', lead = '' } = {}) {
    const spec = ACCOUNT_JOBS[name];
    job = name;
    $('acct-title').textContent = spec.title;
    $('acct-lead').textContent = lead || spec.lead;
    for (const box of form.querySelectorAll('[data-field]')) box.hidden = !spec.fields.includes(box.dataset.field);
    for (const input of Object.values(fields)) input.value = '';
    $('acct-current-label').textContent = spec.currentLabel ?? 'Password';
    $('acct-erased').hidden = $('acct-kept').hidden = name !== 'delete';
    paintCode(name === 'code' ? code : '');
    // A recovery code has one way out, "I have saved it", so a stray tap cannot lose it.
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

  // Returns the server's answer, or null after showing why it did not work.
  async function post(path, body) {
    try {
      const result = await api('POST', path, body);
      if (result.ok) return result.data ?? {};
      say(result.data?.error ?? 'That did not work. Try again.');
    } catch { say('Could not reach the server. Check the connection and try again.'); }
    return null;
  }
  const newPasswordOk = () => fields.next.value.length >= 12 || fail('Use a new password of at least 12 characters.', fields.next);

  const run = {
    async password() {
      if (!fields.current.value) return fail('Type your current password.', fields.current);
      if (!newPasswordOk()) return;
      if (!(await post('/api/account/password', { current: fields.current.value, next: fields.next.value }))) return;
      dialog.close();
      app.keepReminders();          // the server forgot every device's reminders with the old password; this one signs up again
      app.status('Password changed. Your other devices were signed out.');
    },
    async recovery() {
      if (!fields.current.value) return fail('Type your password.', fields.current);
      const made = await post('/api/account/recovery', { password: fields.current.value });
      if (made?.recoveryCode) open('code', { code: made.recoveryCode });
    },
    async everywhere() {
      const waiting = await app.settle();
      if (waiting) return fail(`${waiting} change${waiting === 1 ? ' has' : 's have'} not reached your account yet. Reconnect, then try again, or they would be lost.`);
      if (!(await post('/api/account/signout-all'))) return;
      await app.leave();
      dialog.close();
      app.status('Signed out everywhere. This device no longer holds your account lists.');
    },
    async delete() {
      let keep;
      try {
        const local = app.localLists();
        keep = listsToKeep(app.ownLists(), local && !local.problem ? local.state : null);
      } catch { return fail('This device also holds lists from before you signed in, and together with your account’s there are more than fit. Remove a few lists, then try again.'); }
      if (!(await post('/api/account/delete', { password: fields.current.value }))) { fields.current.select(); return; }
      const stored = await app.leave(keep);
      dialog.close();
      app.finish(!keep ? 'Your account is deleted.'
        : stored ? 'Your account is deleted. Your lists are still here, on this device only.'
        : 'Your account is deleted. This browser could not store your lists, so download a backup before you close it.');
    },
    async recover() {
      if (!fields.user.value.trim()) return fail('Type your username.', fields.user);
      if (!fields.code.value.trim()) return fail('Type your recovery code.', fields.code);
      if (!newPasswordOk()) return;
      const back = await post('/api/recover', { username: fields.user.value, code: fields.code.value, newPassword: fields.next.value });
      if (!back) return;
      if (!(await app.enter(back.user.username))) return fail('Your password is changed, but your lists could not be loaded. Check the connection, then sign in with the new password.');
      app.status('Signed in with your new password.');
      open('code', { code: back.recoveryCode, lead: 'You are signed in with your new password. The code you just used is spent, so here is a new one. Keep it somewhere safe: it is shown only this once.' });
    },
    async code() { dialog.close(); },
  };

  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (busy || !job) return;
    error.textContent = '';
    busy = true; ready();
    try { await run[job](); } finally { busy = false; ready(); }
  });
  fields.current.addEventListener('input', ready);
  $('acct-copy').addEventListener('click', async () => {
    try { await navigator.clipboard.writeText(shownCode); $('acct-copy').textContent = 'Copied'; }
    catch { say('This browser would not allow copying. Write the code down instead.'); }
  });
  // Tapping outside closes every other sheet; this one holds something that cannot be shown again.
  dialog.addEventListener('click', event => { if (job === 'code' && event.target === dialog) event.stopImmediatePropagation(); }, true);
  // Nothing typed or shown is left behind in a closed sheet (unless it has already been opened again for the next step).
  dialog.addEventListener('close', () => { if (dialog.open) return; paintCode(''); for (const input of Object.values(fields)) input.value = ''; job = null; });

  $('account-password').addEventListener('click', () => open('password'));
  $('account-recovery').addEventListener('click', () => open('recovery'));
  $('account-signout-all').addEventListener('click', () => open('everywhere'));
  $('account-delete').addEventListener('click', () => open('delete'));
  $('forgot-open').addEventListener('click', () => open('recover'));

  return {
    // Called whenever the Account section is drawn: what the sign-in form offers, and the About links.
    render({ signingUp = false } = {}) {
      const open = app.server()?.signup === 'open';
      $('setup-row').hidden = !signingUp || open;           // nobody needs a setup code while sign-up is open to all
      $('signup-hint').hidden = !signingUp || !open;
      $('forgot-open').hidden = signingUp;
      $('about-version').textContent = APP_VERSION;
      $('about-links').hidden = app.standalone();           // the single-file preview has no pages to link to
      $('about-delete').hidden = !app.username();
    },
    // The server shows a recovery code exactly once: after sign-up, after making a new one, and after using one.
    showCode(code) { if (typeof code === 'string' && code) open('code', { code }); },
    // Opened as ?settings=account (the Delete account page links here) or ?settings=about (back from Privacy or Support).
    start(sessionReady) {
      const section = new URLSearchParams(location.search).get('settings');
      if (section !== 'account' && section !== 'about') return;
      try { history.replaceState(null, '', location.pathname + location.hash); } catch { /* some hosts refuse; harmless */ }
      sessionReady.then(() => app.openSettings(section));
    },
  };
}
