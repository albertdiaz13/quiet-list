// Quiet List's bridge to the iPhone. It is loaded only inside the Capacitor shell (store/ios), before the
// app's own script; on the web this file does not exist and `window.QuietNative` is undefined.
//
// The app asks the phone for things through `window.QuietNative?.…`. Until it does, what it already asks
// the browser for is answered natively here, with no change to the app: navigator.vibrate (haptics),
// navigator.setAppBadge / clearAppBadge (the number on the icon) and navigator.share.
//
// Everything travels over Capacitor's own message channel (window.Capacitor.nativePromise), which the shell
// puts on the page before any script runs. Nothing is imported, so the page's Content-Security-Policy stays
// as strict as it is on the web.
(() => {
  const cap = window.Capacitor;
  if (!cap?.isNativePlatform?.()) return;
  // A plugin that is missing, or a person saying no, must never break the app: every call settles quietly.
  const call = (plugin, method, options = {}) => cap.nativePromise(plugin, method, options).catch(() => null);
  document.documentElement.dataset.native = 'ios';          // so the app's styles can hide what only makes sense in a browser

  /* ---------- haptics ---------- */
  const TAPS = { tick: 'LIGHT', light: 'LIGHT', sweep: 'MEDIUM', medium: 'MEDIUM', heavy: 'HEAVY' };
  const NOTES = { success: 'SUCCESS', warning: 'WARNING', error: 'ERROR' };
  function haptic(name = 'tick') {
    if (NOTES[name]) call('Haptics', 'notification', { type: NOTES[name] });
    else call('Haptics', 'impact', { style: TAPS[name] ?? 'LIGHT' });
  }
  // The app's buzz(ms): a short buzz is a tick, a longer one a firmer tap, a pattern (the sweep) a medium tap.
  if (!('vibrate' in navigator)) {
    navigator.vibrate = pattern => { haptic(Array.isArray(pattern) ? 'sweep' : pattern >= 20 ? 'medium' : 'tick'); return true; };
  }

  /* ---------- the number on the app's icon ---------- */
  // iPhone shows a badge only once notifications are allowed. Nothing here asks: that question belongs to the
  // moment someone turns reminders on (reminders.allow below), so until then the badge simply stays off.
  async function badge(count) {
    if ((await call('Badge', 'checkPermissions'))?.display !== 'granted') return;
    await (count > 0 ? call('Badge', 'set', { count }) : call('Badge', 'clear'));
  }
  navigator.setAppBadge = count => badge(count);
  navigator.clearAppBadge = () => badge(0);

  /* ---------- share sheet ---------- */
  const share = ({ title, text, url } = {}) => call('Share', 'share', { title, text, url });
  if (!('share' in navigator)) navigator.share = share;

  /* ---------- reminders as local notifications ---------- */
  // sync([{ id, title, body, at }]) replaces everything scheduled with the reminders that are still to come.
  // `at` is a timestamp in milliseconds (a task's due.at). iPhone keeps 64 pending notifications per app.
  const numberOf = id => { let n = 0; for (const c of String(id)) n = (Math.imul(n, 31) + c.charCodeAt(0)) | 0; return Math.abs(n) || 1; };
  const reminders = {
    allow: async () => (await call('LocalNotifications', 'requestPermissions'))?.display === 'granted',
    allowed: async () => (await call('LocalNotifications', 'checkPermissions'))?.display === 'granted',
    async sync(wanted = []) {
      const pending = (await call('LocalNotifications', 'getPending'))?.notifications ?? [];
      if (pending.length) await call('LocalNotifications', 'cancel', { notifications: pending.map(({ id }) => ({ id })) });
      const next = wanted.filter(r => r.at > Date.now()).sort((a, b) => a.at - b.at).slice(0, 60);
      if (next.length) await call('LocalNotifications', 'schedule', { notifications: next.map(r => ({ id: numberOf(r.id), title: r.title, body: r.body, schedule: { at: new Date(r.at) } })) });
    },
  };

  /* ---------- status bar: light words on dark looks, dark words on light ones ---------- */
  // The app keeps <meta name="theme-color"> at the colour right under the status bar (the room, or an open list's
  // header). The words go whichever way reads better on it: dark once black has more contrast than white (WCAG).
  const themeMeta = document.querySelector('meta[name="theme-color"]');
  const linear = v => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
  function tintStatusBar() {
    const [r, g, b] = (themeMeta?.content.match(/[0-9a-f]{2}/gi) ?? ['00', '00', '00']).map(hex => linear(parseInt(hex, 16) / 255));
    const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    const style = (lum + 0.05) / 0.05 > 1.05 / (lum + 0.05) ? 'LIGHT' : 'DARK';       // 'LIGHT' means a light background: dark words
    if (style !== shown) { shown = style; call('StatusBar', 'setStyle', { style }); }
  }
  let shown = '';
  if (themeMeta) { new MutationObserver(tintStatusBar).observe(themeMeta, { attributes: true }); tintStatusBar(); }

  /* ---------- a second copy of the lists, outside the web view ---------- */
  // iPhone may empty a web view's storage when the phone runs short of space. For someone with no account that
  // storage is the only place their lists live, so each time the app leaves the screen its three records are
  // copied to the phone's own preferences, and brought back (once, with a reload) if they are ever found missing.
  const KEPT = ['quiet-list-v1', 'quiet-list-ui', 'quiet-list-account'];
  let checked = false;                                       // nothing is copied out until we know nothing needs bringing back
  (async () => {
    if (!KEPT.some(key => localStorage.getItem(key))) {
      let back = false;
      for (const key of KEPT) { const copy = await call('Preferences', 'get', { key }); if (copy?.value) { localStorage.setItem(key, copy.value); back = true; } }
      if (back) { location.reload(); return; }
    }
    checked = true;
  })();
  function keepCopy() {
    if (!checked) return;
    for (const key of KEPT) { const value = localStorage.getItem(key); if (value == null) call('Preferences', 'remove', { key }); else call('Preferences', 'set', { key, value }); }
  }
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') keepCopy(); });
  addEventListener('pagehide', keepCopy);

  /* ---------- the server ---------- */
  // The app's files are inside the phone (capacitor://localhost), so "/api/…" would lead nowhere. Requests for it
  // are sent to the real server instead. With CapacitorHttp switched on (capacitor.config.json) they leave the
  // phone as native requests: no cross-site rules apply, and the sign-in cookie is kept by the phone itself.
  // "Same place as the page" is judged by scheme and host, not by `origin`: capacitor: is not a web scheme, so
  // by the URL standard its origin is opaque ("null"), and WebKit and Chromium have not always agreed on that.
  const server = (document.currentScript?.dataset.server ?? '').replace(/\/$/, '');
  const ours = url => url.protocol === location.protocol && url.host === location.host;
  if (/^https:\/\/[a-z0-9.-]+$/i.test(server) && !server.endsWith('.example')) {
    const send = window.fetch;
    window.fetch = (input, init) => {
      const url = typeof input === 'string' ? new URL(input, location.href) : null;
      return url && ours(url) && url.pathname.startsWith('/api/') ? send(server + url.pathname + url.search, init) : send(input, init);
    };
  }

  window.QuietNative = { platform: 'ios', server, haptic, badge, share, reminders };
})();
