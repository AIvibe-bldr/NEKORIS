// 起動時はメニューだけを保存する。モデルはゲームが取得したものを再利用する。
const PREFIX = 'nekoris-play-';
const CACHE = PREFIX + 'mobile-15';
const MENU = ['index.html', 'src/ui.css?v=15', 'src/radar.css?v=15', 'src/title.js?v=15', 'src/device.js?v=15',
  'assets/mascot.png', 'assets/room.png', 'icons/icon.svg', 'manifest.json?v=15'];

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    await cache.addAll(MENU);
    await self.skipWaiting();
  })());
});
self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(k => k.startsWith(PREFIX) && k !== CACHE).map(k => caches.delete(k)));
    await self.clients.claim();
  })());
});
self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET' || !request.url.startsWith(self.registration.scope)) return;
  const path = request.url.slice(self.registration.scope.length);
  if (request.mode === 'navigate') {
    event.respondWith(fetch(request).catch(async () => (await caches.open(CACHE)).match('index.html')));
    return;
  }
  if (!/^(assets|vendor|src|icons)\//.test(path) && !path.startsWith('manifest.json')) return;
  const response = (async () => {
    const cache = await caches.open(CACHE);
    const hit = await cache.match(request);
    if (hit) return { result: hit };
    const result = await fetch(request);
    // 空き容量が足りなくても、取得したデータはそのままゲームに渡す。
    const saved = result.ok ? cache.put(request, result.clone()).catch(() => {}) : null;
    return { result, saved };
  })();
  event.respondWith(response.then(r => r.result));
  event.waitUntil(response.then(r => r.saved));
});
