/* English Polo service worker — shell cache + lazy MP3 cache */
const VERSION = 'english-polo-v7';
const AUDIO_CACHE = 'english-polo-audio-v1';
const ASSETS = [
  './', './index.html', './manifest.json', './style.css', './app.js', './prep.js',
  './curriculum.json', './prep-config.json', './prep-plan.json',
  './audio/manifest.json',
  './icon.svg', './icon-192.png', './icon-512.png', './icon-maskable-512.png', './apple-touch-icon.png'
];
function freshRequest(url) {
  return new Request(url, { cache: 'reload' });
}
self.addEventListener('install', (e) => {
  e.waitUntil(
    caches.open(VERSION).then((c) => Promise.all(ASSETS.map((url) => c.add(freshRequest(url)))))
      .then(() => self.skipWaiting())
  );
});
self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((ks) => Promise.all(
      ks.filter((k) => k.indexOf('english-polo-test-') !== 0 && k !== VERSION && k !== AUDIO_CACHE).map((k) => caches.delete(k))
    )).then(() => self.clients.claim()).then(() => self.clients.matchAll({ type: 'window' })).then((clients) => {
      clients.forEach((client) => {
        try { client.postMessage({ type: 'ep-updated', version: VERSION }); } catch (err) {}
      });
    })
  );
});
function isAudioMp3(url) {
  return url.origin === self.location.origin && /\/audio\/[^/]+\.mp3$/i.test(url.pathname);
}
self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) return;
  const url = new URL(req.url);
  if (isAudioMp3(url)) {
    e.respondWith(caches.open(AUDIO_CACHE).then((cache) => cache.match(req, { ignoreSearch: true }).then((hit) => {
      if (hit) return hit;
      return fetch(req).then((res) => {
        if (res && res.ok) cache.put(req, res.clone());
        return res;
      });
    })));
    return;
  }
  if (req.mode === 'navigate') {
    e.respondWith(fetch(freshRequest(req.url)).then((res) => {
      const copy = res.clone();
      caches.open(VERSION).then((c) => c.put('./index.html', copy));
      return res;
    }).catch(() => caches.match('./index.html')));
    return;
  }
  e.respondWith(fetch(freshRequest(req.url)).then((res) => {
    if (res && res.ok) {
      const copy = res.clone();
      caches.open(VERSION).then((c) => c.put(req, copy));
    }
    return res;
  }).catch(() => caches.match(req, { ignoreSearch: true })));
});
