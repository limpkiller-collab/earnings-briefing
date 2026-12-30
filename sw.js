/* 마켓브리핑 Service Worker — 오프라인 캐시(stale-while-revalidate) 전용
   웹푸시 알림은 대시홈(dashhome-auth)으로 이관 완료 (2026-12-30).
   CACHE 이름을 바꾸면 이전 캐시(구 mb-badge 포함)는 activate 때 지워진다. */
const CACHE = 'mb-cache-v9';
const FALLBACK_URL = './index.html';
const PRECACHE = ['./index.html', './manifest.json', './icon-192.png', './icon-512.png', './apple-touch-icon.png'];
const MAX_ENTRIES = 100;

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(PRECACHE)).catch(() => {}));
  self.skipWaiting();
});
self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

function cacheable(req) {
  if (req.method !== 'GET') return false;
  const u = new URL(req.url);
  if (u.pathname.includes('/signal/')) return false;   /* v2.19: 매수 시그널 점수는 항상 네트워크에서 */
  if (u.origin === self.location.origin) return true;
  return u.hostname === 'cdn.jsdelivr.net' && u.pathname.includes('pretendard');
}

async function trim(cache) {
  const keys = await cache.keys();
  if (keys.length <= MAX_ENTRIES) return;
  const del = keys.filter((r) => !PRECACHE.some((p) => r.url.endsWith(p.slice(1)))).slice(0, keys.length - MAX_ENTRIES);
  await Promise.all(del.map((r) => cache.delete(r)));
}

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (!cacheable(req)) return;
  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const cached = await cache.match(req, { ignoreSearch: true });
    const u0 = new URL(req.url);
    const idx = req.mode === 'navigate' && (u0.pathname.endsWith('/') || u0.pathname.endsWith('/index.html'));
    const network = fetch(idx ? new Request(req, { cache: 'no-cache' }) : req).then((res) => {
      if (res && (res.ok || res.type === 'opaque')) {
        cache.put(req, res.clone()).then(() => trim(cache)).catch(() => {});
      }
      return res;
    }).catch(() => null);
    if (idx) {
      const timed = new Promise((r) => setTimeout(() => r(null), 3000));
      const res = await Promise.race([network, timed]);
      if (res) return res;
      if (cached) return cached;
      return (await cache.match(FALLBACK_URL)) || Response.error();
    }
    if (cached) { network; return cached; }
    const res = await network;
    if (res) return res;
    if (req.mode === 'navigate') return (await cache.match(FALLBACK_URL)) || Response.error();
    return Response.error();
  })());
});
