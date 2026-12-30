// Offline-Cache für die App-Dateien. Bei Änderungen VERSION erhöhen.
// Nur eigene Caches („sl-…“) löschen – die Rhetorik-App liegt unter derselben Adresse („rh-…“).
const VERSION = 'sl-v100';
const FILES = ['./', 'index.html', 'style.css', 'app.js', 'data/it.js', 'data/en.js', 'data/it-words.js', 'data/en-words.js', 'data/builder.js', 'data/teen.js', 'data/grammar.js', 'data/packs.js', 'data/emoji.js', 'data/dialoge.js', 'data/videos.js', 'data/haeppchen.js', 'audio/sys/voice.mp3', 'audio/sys/blocked.mp3', 'audio/sys/busy.mp3', 'audio/sys/network.mp3', 'vendor/anthropic-sdk.js', 'vendor/qrcode.min.js', 'vendor/nunito.woff2', 'manifest.webmanifest', 'icons/icon.svg', 'icons/icon-192.png', 'icons/icon-512.png'];
// Gesprächs-Audio (audio/dlg/…): eigener Speicher, bleibt bei App-Updates erhalten. Hochzählen, wenn sich Audiodateien ändern.
const AUDIO = 'sl-audio-1';

self.addEventListener('install', e => {
  e.waitUntil(caches.open(VERSION).then(c => c.addAll(FILES)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k.startsWith('sl-') && k !== VERSION && k !== AUDIO).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
// Netzwerk zuerst (damit Updates ankommen), offline aus dem Cache
self.addEventListener('fetch', e => {
  // Nur eigene Dateien – API-Anfragen (z. B. GitHub-Sync) nie abfangen oder cachen
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== self.location.origin) return;
  if (/\/audio\/dlg\//.test(e.request.url)) { // einmal geladen → nur noch aus dem Speicher (spart mobile Daten)
    e.respondWith(caches.open(AUDIO).then(async c => {
      const hit = await c.match(e.request.url);
      if (hit) return hit;
      const res = await fetch(e.request);
      if (res.status === 200) c.put(e.request.url, res.clone());
      return res;
    }));
    return;
  }
  // „no-cache“: am Server nachfragen statt Browser-Zwischenspeicher (GitHub Pages erlaubt 10 Min.) – sonst kommt ein Update erst nach bis zu 10 Min. an
  e.respondWith(
    fetch(e.request.url, { cache: 'no-cache', credentials: 'same-origin' })
      .then(res => { const copy = res.clone(); caches.open(VERSION).then(c => c.put(e.request, copy)); return res; })
      .catch(() => caches.match(e.request, { ignoreSearch: true }))
  );
});
