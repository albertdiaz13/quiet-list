// Offline shell for the installed app. Caches only the app's own static files; never
// requests to /api, /oauth or /mcp, so no list data or sign-in traffic is stored here.
const CACHE = 'quiet-list-shell-v10';
const SHELL = ['./', 'style.css', 'boot.js', 'app.js', 'motion.js', 'model.js', 'store.js', 'sync.js', 'sound.js', 'haptics.js', 'share-card.js', 'rewards.js', 'importers.js', 'account.js',
  'manifest.webmanifest', 'privacy.html', 'support.html', 'delete-account.html', 'moving-from-microsoft-to-do.html', 'pages.css', 'pages.js',
  'fonts/bricolage-grotesque-latin.woff2', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/apple-touch-icon.png',
  'icons/icon.svg', 'icons/monochrome-512.png'];        // (the logo on the privacy, support and delete-account pages; Android's one-colour icon)
// Some hosts answer privacy.html by redirecting to /privacy. A stored answer that arrived through a redirect
// cannot be handed to a page load as it is; a plain copy of it can.
const plain = response => (response?.redirected
  ? new Response(response.body, { status: response.status, statusText: response.statusText, headers: response.headers }) : response);

self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', event => {
  const url = new URL(event.request.url);
  if (event.request.method !== 'GET' || url.origin !== location.origin) return;
  if (/^\/(api|oauth|mcp|\.well-known)(\/|$)/.test(url.pathname)) return;
  // Network first so a new version shows up at once; the cache answers when offline.
  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    try {
      const fresh = await fetch(event.request);
      if (fresh.ok) cache.put(event.request, fresh.clone());
      return fresh;
    } catch {
      return plain(await cache.match(event.request, { ignoreSearch: true })) || (event.request.mode === 'navigate' ? cache.match('./') : Response.error());
    }
  })());
});

// Reminders: the server sends an encrypted push at the chosen time; it carries only what the notification shows.
self.addEventListener('push', event => {
  let data = {};
  try { data = event.data ? event.data.json() : {}; } catch { data = { body: event.data?.text() ?? '' }; }
  const title = data.title || 'Quiet List';
  event.waitUntil(Promise.all([
    self.registration.showNotification(title, {
      body: data.body || '', tag: data.taskId || 'quiet-list', renotify: !!data.taskId,
      icon: 'icons/icon-192.png', badge: 'icons/icon-192.png',
      data: { listId: data.listId || null, taskId: data.taskId || null },
    }),
    // An open app takes this as a cue to fetch the latest lists straight away.
    self.clients.matchAll({ type: 'window' }).then(windows => { for (const client of windows) client.postMessage({ type: 'sync' }); }),
  ]));
});
// Tapping it opens the app on that task: an open window is reused, otherwise a new one starts there.
self.addEventListener('notificationclick', event => {
  event.notification.close();
  const { listId, taskId } = event.notification.data || {};
  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const open = windows.find(client => new URL(client.url).origin === location.origin);
    if (open) {
      await open.focus();
      if (taskId) open.postMessage({ type: 'open-task', listId, taskId });
      return;
    }
    const url = new URL('./', self.registration.scope);
    if (taskId) { url.searchParams.set('list', listId); url.searchParams.set('task', taskId); }
    await self.clients.openWindow(url.href);
  })());
});
