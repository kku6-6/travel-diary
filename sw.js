// 여행일기 서비스 워커: 앱 파일을 기기에 저장해 오프라인에서도 열리게 합니다.
const VERSION = 'v10';
const SHELL_CACHE = 'shell-' + VERSION;
const TILE_CACHE = 'tiles';
const SHELL = [
  './',
  './index.html',
  './manifest.webmanifest',
  './leaflet.js',
  './leaflet.css',
  './PoorStory-Regular.woff2',
  './icon-180.png',
  './icon-192.png',
  './icon-512.png'
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(SHELL_CACHE).then((c) => c.addAll(SHELL.map((u) => new Request(u, {cache: 'reload'})))).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== SHELL_CACHE && k !== TILE_CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

async function trimTiles(cache) {
  const keys = await cache.keys();
  if (keys.length > 800) {
    await Promise.all(keys.slice(0, 150).map((k) => cache.delete(k)));
  }
}

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  // 지도 타일: 한 번 본 지역은 저장해 두었다가 오프라인에서 다시 보여줍니다.
  if (url.hostname.endsWith('tile.openstreetmap.org')) {
    e.respondWith((async () => {
      const cache = await caches.open(TILE_CACHE);
      const hit = await cache.match(req);
      if (hit) return hit;
      try {
        const res = await fetch(req);
        if (res.ok) { cache.put(req, res.clone()); trimTiles(cache); }
        return res;
      } catch (err) {
        return new Response('', { status: 504 });
      }
    })());
    return;
  }

  // 앱 파일: 저장본을 먼저 보여주고, 연결돼 있으면 뒤에서 새 버전으로 갱신합니다.
  if (url.origin === self.location.origin) {
    e.respondWith((async () => {
      const cache = await caches.open(SHELL_CACHE);
      const hit = await cache.match(req, { ignoreSearch: true });
      const net = fetch(req.url, {cache: 'no-cache'}).then((res) => {
        if (res.ok) cache.put(req, res.clone());
        return res;
      }).catch(() => null);
      if (hit) { e.waitUntil(net); return hit; }
      const res = await net;
      if (res) return res;
      if (req.mode === 'navigate') {
        const shell = await cache.match('./index.html');
        if (shell) return shell;
      }
      return new Response('오프라인입니다.', { status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
    })());
  }
  // 날씨·환율 요청은 앱 화면에서 직접 처리합니다(마지막 결과를 기기에 저장).
});
