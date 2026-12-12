// Offline cache: the app works without internet after the first visit.
const CACHE = 'pocket-ledger-v45';
const FILES = ['./', 'index.html', 'styles.css', 'manifest.webmanifest', 'js/store.js', 'js/importer.js', 'js/drive.js', 'js/tidy.js', 'js/sms.js', 'js/icons.js', 'js/ui.js', 'js/native.js', 'js/app.js',
  'vendor/sql-wasm.js', 'vendor/sql-wasm.wasm', 'icons/icon-192.png', 'icons/icon-512.png'];

self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES))); self.skipWaiting(); });
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE && k !== 'pl-settings').map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
// network first (so updates arrive), cache as fallback when offline
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  const same = new URL(e.request.url).origin === location.origin;
  e.respondWith(fetch(e.request, same ? { cache: 'no-cache' } : undefined).then(r => {
    if (r.ok && new URL(e.request.url).origin === location.origin) { const copy = r.clone(); caches.open(CACHE).then(c => c.put(e.request, copy)); }
    return r;
  }).catch(() => caches.match(e.request, { ignoreSearch: true })));
});

self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
    for (const c of list) if ('focus' in c) return c.focus();
    return self.clients.openWindow('./');
  }));
});

// background reminder: Android wakes this a few times a day (it decides when)
const pad2 = (n) => String(n).padStart(2, '0');
async function reminderCheck() {
  const c = await caches.open('pl-settings');
  const res = await c.match('/__reminder'); if (!res) return;
  const r = await res.json(); if (!r.on) return;
  const now = new Date();
  if (!(r.days || []).includes(now.getDay())) return;
  const hm = pad2(now.getHours()) + ':' + pad2(now.getMinutes());
  const passed = (r.times || []).filter(t => t <= hm).sort().pop(); if (!passed) return;
  const day = now.getFullYear() + '-' + pad2(now.getMonth() + 1) + '-' + pad2(now.getDate());
  const [h, m] = passed.split(':').map(Number);
  const due = new Date(now.getFullYear(), now.getMonth(), now.getDate(), h, m).getTime();
  if (r.lastOpen && r.lastOpen >= due) return;                 // you already opened the app after the reminder time
  const sent = await c.match('/__reminder_sent');
  const key = day + ' ' + passed;
  if (sent && (await sent.text()) === key) return;              // already reminded for this time today
  await self.registration.showNotification('Pocket Ledger', { body: "Time to add today's spending 💰", icon: 'icons/icon-192.png', badge: 'icons/icon-192.png', tag: 'daily-reminder' });
  await c.put('/__reminder_sent', new Response(key));
}
self.addEventListener('periodicsync', (e) => { if (e.tag === 'daily-reminder') e.waitUntil(reminderCheck()); });
