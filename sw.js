// Offline-Speicher: Nach dem ersten Öffnen läuft die App auch ohne Internet.
// Bei jeder Änderung an der App VERSION erhöhen, damit Handys die neue Fassung laden.
const VERSION = 'v10';
const FILES = [
  './', 'index.html', 'manifest.json', 'css/app.css',
  'js/app.js', 'js/audio.js', 'js/pitch.js', 'js/tuner.js', 'js/metronome.js',
  'js/wiki.js', 'js/wiki-data.js', 'js/notation.js', 'js/synth.js', 'js/samples.js', 'js/ueben.js', 'js/store.js', 'js/backup.js', 'js/lernen.js', 'js/griffbrett.js',
  'icons/icon.svg', 'icons/icon-180.png', 'icons/icon-192.png', 'icons/icon-512.png',
];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(VERSION).then(async c => {
    await c.addAll(FILES);
    // Geigen-Aufnahmen (ca. 2 MB) gleich mitspeichern, damit das Wiki offline klingt
    try {
      const list = await (await fetch('samples/index.json')).json();
      await c.addAll(list.map(f => 'samples/' + f));
    } catch { /* werden sonst beim ersten Abspielen gespeichert */ }
  }).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k !== VERSION).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

// Erst Netz (für Updates), bei fehlendem Netz aus dem Speicher.
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  e.respondWith(
    fetch(e.request)
      .then(r => { const copy = r.clone(); caches.open(VERSION).then(c => c.put(e.request, copy)); return r; })
      .catch(() => caches.match(e.request, { ignoreSearch: true }))
  );
});
