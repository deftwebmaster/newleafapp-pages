// Increment CACHE_VERSION for each deployed change to an app shell file or the content.
const CACHE_VERSION = '1.9.3-11';
const scope = self.registration.scope;
const prefix = `daymark:${scope}:`;
const cacheName = prefix + CACHE_VERSION;
const shell = [
  '', 'offline.html', 'manifest.webmanifest', 'css/app.css',
  'assets/icons/newleaf-favicon-64.png', 'assets/icons/newleaf-192.png', 'assets/icons/newleaf-512.png',
  'assets/icons/newleaf-maskable-512.png', 'assets/icons/newleaf-apple-180.png', 'assets/images/daybreak.jpg',
  'assets/images/steponeart-logo.webp', 'assets/images/voidhaze-crest.webp', 'assets/images/voidhaze-mark.webp', 'assets/images/steponeart-artwork.webp', 'assets/images/grain.svg',
  'assets/images/newleaf-qr.png', 'assets/images/manicwebmaster-logo.webp',
  'assets/fonts/fraunces-latin-full-normal.woff2', 'assets/fonts/fraunces-latin-full-italic.woff2',
  'js/theme.js', 'js/config.js', 'js/app.js', 'js/registry.js', 'js/analytics.js',
  'js/core/content.js', 'js/core/dates.js', 'js/core/growth.js', 'js/core/storage.js', 'js/core/backup.js', 'js/core/ui.js',
  'js/core/files.js', 'js/core/passcode.js', 'js/core/vault.js',
  'js/modules/today.js', 'js/modules/prayers.js', 'js/modules/recovery.js',
  'js/modules/toolkit.js', 'js/modules/settings.js', 'js/modules/meeting-spark.js',
  'js/modules/sponsor-checkin.js',
  'js/modules/share-timer.js', 'js/modules/breathe.js', 'js/modules/journal.js', 'js/modules/milestone-card.js',
  'js/modules/step-four.js', 'js/modules/privacy-lock.js', 'js/modules/reminders.js',
  'js/modules/urge-surf.js', 'js/modules/checkin.js', 'js/modules/meetings.js', 'js/modules/amends.js',
  'content/library.json',
];
const assetURLs = new Set(shell.map(path => new URL(path, scope).href));
const indexPath = new URL('index.html', scope).pathname;
const entryPath = new URL(scope).pathname;
const offlineURL = new URL('offline.html', scope).href;

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(cacheName);
    await cache.addAll([...assetURLs].map(url => new Request(url, { cache: 'reload' })));
  })());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    for (const name of await caches.keys()) {
      if (name.startsWith(prefix) && name !== cacheName) await caches.delete(name);
    }
    await self.clients.claim();
  })());
});

self.addEventListener('message', event => {
  if (event.data?.type === 'SKIP_WAITING') event.waitUntil(self.skipWaiting());
});

self.addEventListener('fetch', event => {
  const { request } = event;
  if (request.method !== 'GET' || !request.url.startsWith(scope)) return;
  if (request.mode === 'navigate') {
    event.respondWith((async () => {
      const cache = await caches.open(cacheName);
      const url = new URL(request.url);
      if (url.pathname === entryPath || url.pathname === indexPath) {
        const entry = await cache.match(scope);
        if (entry) return entry;
      }
      try { return await fetch(request); }
      catch {
        const offline = await cache.match(offlineURL);
        if (!offline) return Response.error();
        // Pages may redirect offline.html. Navigation requests cannot reuse a followed redirect.
        return offline.redirected ? new Response(offline.body, {
          status: offline.status, statusText: offline.statusText, headers: offline.headers,
        }) : offline;
      }
    })());
    return;
  }
  if (assetURLs.has(request.url)) {
    event.respondWith(caches.open(cacheName).then(async cache => (await cache.match(request)) || fetch(request)));
  }
});
