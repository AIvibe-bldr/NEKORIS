// オフラインでも遊べるようにファイルをキャッシュする（素材を変えたらCACHEも更新）
const PREFIX = 'nekoris-play-';
const CACHE = PREFIX + 'mobile-1';
const FILES = [
  './',
  'index.html',
  'src/ui.css', 'assets/mascot.png', 'assets/room.png',
  'manifest.json',
  'src/main.js',
  'src/world.js',
  'src/actors.js',
  'src/detail.js',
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
  'assets/glb/ArmChair_01.glb',
  'assets/glb/ClassicConsole_01.glb',
  'assets/glb/ClassicNightstand_01.glb',
  'assets/glb/GothicBed_01.glb',
  'assets/glb/WoodenTable_01.glb',
  'assets/glb/cat.glb',
  'assets/glb/dining_chair_02.glb',
  'assets/glb/dog.glb',
  'assets/glb/drawer_cabinet.glb',
  'assets/glb/modern_coffee_table_01.glb',
  'assets/glb/people.glb',
  'assets/glb/potted_plant_02.glb',
  'assets/glb/sofa_02.glb',
  'assets/glb/steel_frame_shelves_01.glb',
  'assets/glb/street_rat.glb',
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
self.addEventListener('install', (e) => { e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)).then(() => self.skipWaiting())); });
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k.startsWith(PREFIX) && k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET' || !e.request.url.startsWith(self.registration.scope)) return;
  // 更新時は新しいキャッシュへ一式を入れ替える。大きいモデルは再ダウンロードしない。
  const path = e.request.url.slice(self.registration.scope.length);
  if (path.startsWith('assets/') || path.startsWith('vendor/')) {
    e.respondWith(caches.open(CACHE).then(async cache =>
      (await cache.match(e.request, { ignoreSearch: true })) || fetch(e.request)));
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
