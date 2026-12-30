// 人の用事を、見て分かるようにする。手に持つ物、えさ皿の中身、テレビとパソコンの画面。
import * as THREE from '../../play/vendor/three.module.min.js';
import { props } from './world.js?p=6';

const std = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: .75, ...o });
const clamp01 = v => Math.min(1, Math.max(0, v));
const BOWL = { x: 9.55, z: -1.3 };

function screen(w, h) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const map = new THREE.CanvasTexture(c); map.colorSpace = THREE.SRGBColorSpace;
  return { g: c.getContext('2d'), map };
}

/** テレビ番組。海の中・野山・ニュースを順に流す（毎秒12コマ、映っている間だけ描く） */
export function makeBroadcast() {
  const W = 320, H = 176, { g, map } = screen(W, H);
  let time = 0, next = 0;
  const sky = (a, b) => { const s = g.createLinearGradient(0, 0, 0, H); s.addColorStop(0, a); s.addColorStop(1, b); g.fillStyle = s; g.fillRect(0, 0, W, H); };
  const scenes = [
    t => {
      sky('#2f8fb5', '#0b2f52');
      g.fillStyle = 'rgba(190,235,245,.10)';
      for (let i = 0; i < 5; i++) { const x = 30 + i * 62 + 10 * Math.sin(t * .5 + i); g.beginPath(); g.moveTo(x, 0); g.lineTo(x + 24, 0); g.lineTo(x - 26, H); g.lineTo(x - 70, H); g.fill(); }
      g.fillStyle = '#123c4a'; for (let x = 0; x <= W; x += 40) { g.beginPath(); g.ellipse(x, H + 4, 34, 20 + 9 * Math.sin(x), 0, 0, 7); g.fill(); }
      for (let i = 0; i < 9; i++) {
        const v = 16 + (i * 7) % 15, dir = i % 3 ? 1 : -1, s = .7 + (i % 4) * .22;
        const x = dir * ((t * v + i * 71) % (W + 60) - 30) + (dir < 0 ? W : 0), y = 26 + (i * 37) % 112 + 5 * Math.sin(t * 1.3 + i);
        g.save(); g.translate(x, y); g.scale(dir * s, s); g.fillStyle = ['#f0a13a', '#e9d9a4', '#d8603e'][i % 3];
        g.beginPath(); g.ellipse(0, 0, 13, 6.5, 0, 0, 7); g.fill();
        const k = 4 * Math.sin(t * 9 + i); g.beginPath(); g.moveTo(-10, 0); g.lineTo(-20, -7 + k); g.lineTo(-20, 7 + k); g.fill();
        g.fillStyle = '#17212a'; g.beginPath(); g.arc(8, -1.5, 1.4, 0, 7); g.fill(); g.restore();
      }
    },
    t => {
      sky('#8fc0dc', '#f0dcb4');
      g.fillStyle = '#fff3cf'; g.beginPath(); g.arc(236, 46, 15, 0, 7); g.fill();
      [['#8aa3a4', 74, 17, 4], ['#5f8466', 104, 14, 9], ['#3b5f3f', 134, 11, 18]].forEach(([c, y, a, v], j) => {
        g.fillStyle = c; g.beginPath(); g.moveTo(0, H);
        for (let x = 0; x <= W; x += 8) { const u = x + t * v; g.lineTo(x, y + a * Math.sin(u * .021 + j * 2) + a * .4 * Math.sin(u * .053 + j)); }
        g.lineTo(W, H); g.fill();
      });
    },
    t => {
      sky('#27466b', '#16283f');
      g.fillStyle = '#6f97b8'; g.fillRect(170, 22, 128, 84); g.fillStyle = '#d9e2cf';
      g.beginPath(); g.ellipse(226, 70, 17, 31, .7, 0, 7); g.fill(); g.beginPath(); g.ellipse(256, 42, 12, 12, 0, 0, 7); g.fill();
      g.fillStyle = '#efb13c'; g.beginPath(); g.arc(210, 48, 6, 0, 7); g.fill();
      const n = 1.2 * Math.sin(t * 3.1);
      g.fillStyle = '#31343d'; g.beginPath(); g.ellipse(92, 150, 45, 50, 0, 0, 7); g.fill();
      g.fillStyle = '#efe9df'; g.beginPath(); g.moveTo(80, 104); g.lineTo(104, 104); g.lineTo(92, 134); g.fill();
      g.fillStyle = '#d9a887'; g.beginPath(); g.ellipse(92, 80 + n, 18, 23, 0, 0, 7); g.fill();
      g.fillStyle = '#2b211d'; g.beginPath(); g.ellipse(92, 66 + n, 20, 14, 0, Math.PI, 7); g.fill();
      g.fillStyle = '#7d3f38'; g.fillRect(87, 90 + n, 10, 1.5 + 2 * Math.abs(Math.sin(t * 8)));
      g.fillStyle = '#e8edf0'; g.fillRect(0, 140, W, 24); g.fillStyle = '#a63d33'; g.fillRect(0, 140, 48, 24);
      g.fillStyle = '#55606a'; for (let i = 0; i < 9; i++) g.fillRect(58 + i * 27, 148, 20 - (i % 3) * 4, 8);
    },
  ];
  const draw = () => { scenes[Math.floor(time / 6) % scenes.length](time); map.needsUpdate = true; };
  draw();
  return { map, update(dt) { time += dt; if (time >= next) { next = time + 1 / 12; draw(); } } };
}

/** 書きかけの文書 */
function desktop() {
  const W = 320, H = 184, { g, map } = screen(W, H);
  g.fillStyle = '#55738a'; g.fillRect(0, 0, W, H); g.fillStyle = '#e9e7e1'; g.fillRect(44, 12, 232, H - 12);
  g.fillStyle = '#c9ced1'; g.fillRect(44, 12, 232, 13); g.fillStyle = '#39434b'; g.fillRect(64, 38, 98, 8);
  g.fillStyle = '#8b939a'; for (let i = 0; i < 11; i++) g.fillRect(64, 56 + i * 11, i % 4 === 3 ? 96 : 190 - (i * 29) % 34, 4);
  map.needsUpdate = true; return map;
}

function foodBag() {
  const c = document.createElement('canvas'); c.width = 128; c.height = 192; const g = c.getContext('2d');
  g.fillStyle = '#b98a55'; g.fillRect(0, 0, 128, 192); g.fillStyle = '#7b3d2c'; g.fillRect(0, 48, 128, 100);
  g.fillStyle = '#f1e4cb'; g.beginPath(); g.ellipse(64, 108, 24, 19, 0, 0, 7); g.fill();
  for (const [x, y] of [[33, 86], [52, 71], [76, 71], [95, 86]]) { g.beginPath(); g.ellipse(x, y, 8, 11, 0, 0, 7); g.fill(); }
  const map = new THREE.CanvasTexture(c); map.colorSpace = THREE.SRGBColorSpace;
  const shape = new THREE.BoxGeometry(.2, .3, .11, 6, 8, 4), p = shape.attributes.position;
  for (let i = 0; i < p.count; i++) {              // 口に向かって薄く、腹はふくらむ
    const y = p.getY(i) / .3 + .5, k = 1 - .72 * y * y;
    p.setZ(i, p.getZ(i) * k * (1 + .25 * Math.cos(p.getX(i) * 14))); p.setX(i, p.getX(i) * (1 + .06 * Math.sin(y * 9)));
  }
  shape.computeVertexNormals();
  return new THREE.Mesh(shape, std(0xffffff, { map, roughness: .85 }));
}
function mug() {
  const g = new THREE.Group(), clay = std(0xe4ddcf, { roughness: .35 });
  const wall = [[0, 0], [.034, 0], [.038, .01], [.04, .09], [.036, .09], [.034, .012], [0, .012]].map(([r, y]) => new THREE.Vector2(r, y));
  const tea = new THREE.Mesh(new THREE.CircleGeometry(.036, 20), std(0x6d3a1c, { roughness: .15 })); tea.rotation.x = -Math.PI / 2; tea.position.y = .078;
  const ear = new THREE.Mesh(new THREE.TorusGeometry(.024, .006, 8, 18), clay); ear.position.set(-.046, .046, 0);
  g.add(new THREE.Mesh(new THREE.LatheGeometry(wall, 24), clay), tea, ear); return g;
}
function book() {
  const g = new THREE.Group(), cover = std(0x2f5262), paper = std(0xf0e8d6, { roughness: .95 }), ink = std(0x8a8378);
  for (const s of [-1, 1]) {
    const leaf = new THREE.Group(); leaf.rotation.z = s * .22;
    const add = (w, h, d, x, y, z, m) => { const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); b.position.set(x, y, z); leaf.add(b); };
    add(.135, .006, .2, s * .068, 0, 0, cover); add(.126, .014, .188, s * .063, .01, 0, paper);
    for (let i = 0; i < 8; i++) add(.094 - (i % 3) * .012, .001, .004, s * .063, .0175, -.07 + i * .02, ink);
    g.add(leaf);
  }
  return g;
}
function fryingPan() {
  const g = new THREE.Group(), iron = std(0x24262a, { roughness: .38, metalness: .5 }), wood = std(0xb98a58);
  const wall = [[0, .004], [.1, .004], [.128, .04], [.133, .04], [.104, 0], [0, 0]].map(([r, y]) => new THREE.Vector2(r, y));
  const pan = new THREE.Mesh(new THREE.LatheGeometry(wall, 36), iron); iron.side = THREE.DoubleSide;
  const grip = new THREE.Mesh(new THREE.CapsuleGeometry(.0105, .15, 4, 10), std(0x17181a, { roughness: .6 })); grip.position.set(.142, .05, -.175); grip.rotation.set(Math.PI / 2, 0, -.68, 'YXZ'); grip.rotation.y = -.68; grip.rotation.z = 0;
  const egg = new THREE.Mesh(new THREE.SphereGeometry(.058, 20, 8), std(0xf3eee2, { roughness: .4 })); egg.scale.set(1, .1, .86); egg.position.set(.028, .009, .03);
  const yolk = new THREE.Mesh(new THREE.SphereGeometry(.02, 16, 10), std(0xe8a323, { roughness: .3 })); yolk.scale.y = .6; yolk.position.set(.03, .015, .03);
  const spoon = new THREE.Group(), stick = new THREE.Mesh(new THREE.CapsuleGeometry(.0065, .24, 4, 8), wood), blade = new THREE.Mesh(new THREE.BoxGeometry(.046, .07, .006), wood);
  stick.position.y = .15; blade.position.y = .035; spoon.add(stick, blade); spoon.name = 'spoon'; spoon.position.set(-.05, .012, -.015); spoon.rotation.set(-.42, 0, .3);
  g.add(pan, grip, egg, yolk, spoon); g.userData.spoon = spoon; return g;
}
function handset() {
  const g = new THREE.Group();
  const face = new THREE.Mesh(new THREE.PlaneGeometry(.064, .138), std(0x101418, { emissive: 0xbcd3e6, emissiveIntensity: .8, roughness: .2 }));
  face.position.z = -.0056; face.rotation.y = Math.PI;                 // 画面は持ち主のほうを向く
  g.add(new THREE.Mesh(new THREE.BoxGeometry(.074, .15, .01), std(0x2c3137, { roughness: .35 })), face); return g;
}

// 持つ物。carry は用事へ向かう途中から持っていくもの
const ITEMS = {
  cook: { make: fryingPan }, feed: { make: foodBag, carry: true }, tea: { make: mug, carry: true }, bed: { make: book },
  books: { make: book }, phone: { make: handset },
};

export function createChores(scene, mischief) {
  const group = new THREE.Group(); scene.add(group);
  const held = new Map(), palm = new THREE.Vector3(), mouth = new THREE.Vector3(), M = new THREE.Matrix4();
  const grain = std(0x8a5630, { roughness: .95 });
  // えさ皿の中身。盛るほど高くなり、イヌが食べると減る
  const heap = new THREE.Mesh(new THREE.SphereGeometry(.082, 22, 8, 0, Math.PI * 2, 0, Math.PI / 2), grain);
  heap.position.set(BOWL.x, .046, BOWL.z); group.add(heap);
  const drops = new THREE.InstancedMesh(new THREE.SphereGeometry(.011, 7, 5), grain, 26); drops.frustumCulled = false; group.add(drops);
  const water = new THREE.Mesh(new THREE.CircleGeometry(.088, 24), std(0x5d6e74, { roughness: .05, metalness: .2 }));
  water.rotation.x = -Math.PI / 2; water.position.set(BOWL.x, .062, -1.0); group.add(water);
  const monitor = props.monitor?.material;
  if (monitor) { monitor.emissiveMap = desktop(); monitor.emissive.set(0); monitor.needsUpdate = true; }
  let level = .25, time = 0;

  function item(p) {
    const at = p.state === 'life' && ITEMS[p.station], id = at && (at.carry && !(p.sit > 0) && !(p.huff > 0) || p.doing) ? p.station : null;
    let h = held.get(p);
    if (h && h.id !== id) { h.size -= .12; if (h.size <= 0) { drop(p, h); h = null; } }
    if (!h && id && p.model.hand) {
      h = { id, size: 0, mesh: ITEMS[id].make(), pour: 0 }; h.mesh.traverse(o => { o.castShadow = o.isMesh; }); group.add(h.mesh); held.set(p, h);
    }
    if (h && h.id === id) h.size = Math.min(1, h.size + .12);
    return h;
  }
  function drop(p, h) {
    group.remove(h.mesh); held.delete(p);
    h.mesh.traverse(o => { if (o.isMesh) { o.geometry.dispose(); o.material.map?.dispose(); o.material.dispose(); } });
  }

  return {
    reset() { for (const [p, h] of held) drop(p, h); level = .25; },
    get level() { return level; },
    update(dt, people, dogs) {
      time += dt;
      const using = id => people.some(p => p.state === 'life' && p.doing && p.station === id);
      mischief.serve('tv', people.some(p => p.state === 'life' && p.doing && p.station === 'tv' && p.sit > .5));
      mischief.serve('washer', using('laundry'));
      if (monitor) monitor.emissive.setScalar(using('pc') ? .95 : 0);
      let pouring = null;
      for (const p of people) {
        const h = item(p); if (!h) continue;
        p.model.hand(palm);
        const m = h.mesh, fx = Math.sin(p.yaw), fz = Math.cos(p.yaw), busy = p.doing && h.id === p.station;
        m.scale.setScalar(Math.max(.01, h.size)); m.rotation.set(0, p.yaw, 0, 'YXZ'); m.position.copy(palm);
        if (h.id === 'feed') {
          h.pour += ((busy ? 1 : 0) - h.pour) * Math.min(1, dt * 3);
          m.rotation.x = 1.95 * h.pour; m.position.y -= .1 * (1 - h.pour); m.position.x += fx * .06; m.position.z += fz * .06;
          if (h.pour > .8) { m.updateMatrixWorld(); pouring = m.localToWorld(mouth.set(0, .16, 0)); }
        } else {                                     // 本・マグ・スマホは、両手の姿勢と同じ場所に置く
          const it = p.model.arms.item;
          if (it.on) { p.model.group.localToWorld(m.position.copy(it.at)); m.rotation.x = it.tilt; h.at = true; if (it.free) m.quaternion.copy(p.model.group.quaternion).multiply(it.q); if (m.userData.spoon) m.userData.spoon.position.set(-.05 + it.x, .012, -.015 + it.z); } else if (!h.at) m.scale.setScalar(.01);
        }
      }
      const eating = dogs.some(d => d.eating && d.state === 'patrol' && Math.hypot(d.x - BOWL.x, d.z - BOWL.z) < 1.1);
      level = clamp01(level + dt * (pouring ? .3 : eating ? -.09 : 0));
      heap.visible = level > .02; heap.scale.set(.6 + .4 * level, .15 + .55 * level, .6 + .4 * level);
      drops.visible = !!pouring;
      if (pouring) {
        for (let i = 0; i < drops.count; i++) {
          const u = (time * 2.3 + i * .618) % 1, s = .012 * Math.sin(i * 9);
          M.makeTranslation(pouring.x + (BOWL.x - pouring.x) * u + s, pouring.y + (.06 - pouring.y) * u * u, pouring.z + (BOWL.z - pouring.z) * u + .012 * Math.cos(i * 7));
          drops.setMatrixAt(i, M);
        }
        drops.instanceMatrix.needsUpdate = true;
      }
    },
  };
}
