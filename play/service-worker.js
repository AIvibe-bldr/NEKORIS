// オフラインでも遊べるようにファイルをキャッシュする（素材を変えたらCACHEも更新）
const PREFIX = 'nekoris-play-';
const CACHE = PREFIX + 'mobile-9';
const FILES = [
  './',
  'index.html',
  'src/ui.css?v=9', 'assets/mascot.png', 'assets/room.png',
  'manifest.json?v=9',
  'src/main.js?v=9',
  'src/world.js?v=9',
  'src/lounge.js?v=9',
  'src/actors.js?v=9',
  'src/detail.js?v=9',
  'assets/textures/shirt-weave.jpg',
  'vendor/BufferGeometryUtils.js',
  'vendor/GLTFLoader.js',
  'vendor/RoomEnvironment.js',
  'vendor/RoundedBoxGeometry.js',
  'vendor/SkeletonUtils.js',
  'vendor/three.core.min.js',
  'vendor/three.module.min.js',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'icons/icon-180.png', 'icons/icon.svg',
  'assets/glb/ClassicConsole_01.glb',
  'assets/glb/ClassicNightstand_01.glb',
  'assets/glb/GothicBed_01.glb',
  'assets/glb/WoodenTable_01.glb',
  'assets/characters/cat.glb',
  'assets/glb/dining_chair_02.glb',
  'assets/characters/dog.glb',
  'assets/glb/drawer_cabinet.glb',
  'assets/characters/people.glb',
  'assets/glb/potted_plant_02.glb',
  'assets/glb/steel_frame_shelves_01.glb',
  'assets/characters/street_rat.glb',
  'assets/glb/lounge-sofa.glb',
  'assets/glb/lounge-chair.glb',
  'assets/glb/lounge-console.glb',
  'assets/glb/lounge-table.glb',
  'assets/glb/lounge-plant.glb',
  'assets/glb/lounge-lamp.glb',
  'assets/glb/lounge-books.glb',
  'assets/glb/lounge-tea.glb',
  'assets/glb/lounge-bed.glb',
  'assets/textures/lounge-rug.jpg',
  'assets/textures/sunset-print.jpg',
  'assets/textures/plum-print.jpg',
  'assets/sky/suburban_garden.jpg',
  'assets/textures/denim_fabric/denim_fabric_diff_1k.jpg',
  'assets/textures/denim_fabric/denim_fabric_nor_gl_1k.jpg',
  'assets/textures/floor_tiles_06/floor_tiles_06_arm_1k.jpg',
  'assets/textures/floor_tiles_06/floor_tiles_06_diff_1k.jpg',
  'assets/textures/floor_tiles_06/floor_tiles_06_nor_gl_1k.jpg',
  'assets/textures/laminate_floor_02/laminate_floor_02_arm_1k.jpg',
  'assets/textures/laminate_floor_02/laminate_floor_02_diff_1k.jpg',
  'assets/textures/laminate_floor_02/laminate_floor_02_nor_gl_1k.jpg',
  'assets/textures/painted_plaster_wall/painted_plaster_wall_arm_1k.jpg',
  'assets/textures/painted_plaster_wall/painted_plaster_wall_nor_gl_1k.jpg'];
self.addEventListener('install', (e) => { e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES.map(path => new Request(path, { cache: 'no-cache' })))).then(() => self.skipWaiting())); });
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k.startsWith(PREFIX) && k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET' || !e.request.url.startsWith(self.registration.scope)) return;
  // 更新時は新しいキャッシュへ一式を入れ替える。大きいモデルは再ダウンロードしない。
  const path = e.request.url.slice(self.registration.scope.length);
  if (path.startsWith('assets/') || path.startsWith('vendor/')) {
    e.respondWith(caches.open(CACHE).then(async cache =>
      (await cache.match(e.request)) || fetch(e.request)));
    return;
  }
  e.respondWith(
    fetch(e.request).then((r) => {
      if (r.ok) { const copy = r.clone(); caches.open(CACHE).then((c) => c.put(e.request, copy)); }
      return r;
    }).catch(() => caches.open(CACHE).then(async (cache) => {
      const hit = await cache.match(e.request, { ignoreSearch: true });
      if (hit) return hit;
      if (e.request.mode === 'navigate') return cache.match('index.html');
      return Response.error();
    }))
  );
});
