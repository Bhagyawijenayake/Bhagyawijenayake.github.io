// Offline cache: the app works without internet after the first visit.
importScripts('js/emoji.js');   // the list of icon pictures
const CACHE = 'pocket-ledger-v76', PICS = 'pl-pics-1';
const FILES = ['./', 'index.html', 'add.html', 'styles.css', 'manifest.webmanifest', 'js/store.js', 'js/importer.js', 'js/drive.js', 'js/tidy.js', 'js/sms.js', 'js/templates.js', 'js/emoji.js', 'js/icons.js', 'js/uicons.js', 'js/ui.js', 'js/motion.js', 'js/native.js', 'js/voice.js', 'js/share.js', 'js/app.js',
  'vendor/sql-wasm.js', 'vendor/sql-wasm.wasm', 'icons/icon-192.png', 'icons/icon-512.png'];

// the pictures have their own cache, so an update does not download them all again; one that fails never stops the update
async function getPics() {
  const c = await caches.open(PICS), have = new Set((await c.keys()).map(r => new URL(r.url).pathname.split('/').pop()));
  const need = self.EMOJI_PICS.filter(k => !have.has(k + '.webp'));
  for (let i = 0; i < need.length; i += 20) await Promise.all(need.slice(i, i + 20).map(k => c.add(`icons/emoji/${k}.webp`).catch(() => {})));
}
self.addEventListener('install', e => { e.waitUntil(Promise.all([caches.open(CACHE).then(c => c.addAll(FILES)), getPics().catch(() => {})])); self.skipWaiting(); });
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE && k !== PICS && k !== 'pl-settings').map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
// network first (so updates arrive), cache as fallback when offline
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  if ([...Object.values(self.BANK_LOGOS), ...Object.values(self.SHOP_LOGOS)].includes(e.request.url)) {   // a bank or shop logo: from their site once, then the saved copy
    e.respondWith(caches.open(PICS).then(async c => (await c.match(e.request.url)) || fetch(e.request).then(r => { if (r.ok || r.type === 'opaque') c.put(e.request.url, r.clone()); return r; })));
    return;
  }
  if (/\/icons\/emoji\/[^/]+\.webp$/.test(new URL(e.request.url).pathname)) {   // pictures never change: saved copy first
    e.respondWith(caches.open(PICS).then(async c => (await c.match(e.request, { ignoreSearch: true })) || fetch(e.request).then(r => { if (r.ok) c.put(e.request, r.clone()); return r; })));
    return;
  }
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
  await self.registration.showNotification('MoneyTalk', { body: "Time to add today's spending 💰", icon: 'icons/icon-192.png', badge: 'icons/icon-192.png', tag: 'daily-reminder' });
  await c.put('/__reminder_sent', new Response(key));
}
self.addEventListener('periodicsync', (e) => { if (e.tag === 'daily-reminder') e.waitUntil(reminderCheck()); });
