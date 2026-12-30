// いたずらできる小物、割れた破片、ネコの寝床。
import * as THREE from '../../play/vendor/three.module.min.js';
import { props, boxes, groundAt } from './world.js?p=5';
import { makeBroadcast } from './chores.js?p=5';

const std = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: .7, ...o });
const angle = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const rand = (a, b) => a + Math.random() * (b - a);
export const NEST = { x: -1.35, z: .12, r: .72 };

/** 寝床の印。猫の肉球を線画なしの面で描く */
export function pawMark(g, x, y, r) {
  g.save(); g.translate(x, y); g.scale(r / 14, r / 14);
  g.beginPath(); g.ellipse(0, 4.4, 6.6, 5.2, 0, 0, 7); g.fill();
  for (const [px, py, a] of [[-8.6, -1.6, -.45], [-3.4, -6.8, -.12], [3.4, -6.8, .12], [8.6, -1.6, .45]]) { g.beginPath(); g.ellipse(px, py, 2.6, 3.7, a, 0, 7); g.fill(); }
  g.restore();
}

/** 絵文字1つの板。サイズは画面の高さに対する割合（fixed）か、メートル */
export function icon(text, size, fixed = false, bg = null) {
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const g = c.getContext('2d');
  if (bg) { g.fillStyle = bg; g.beginPath(); g.arc(64, 64, 60, 0, 7); g.fill();  }
  g.fillStyle = '#1c1712'; g.font = `900 ${bg ? 78 : 96}px system-ui, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; if (text) g.fillText(text, 64, 70); else pawMark(g, 64, 66, 40);
  const map = new THREE.CanvasTexture(c); map.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map, depthTest: !fixed, transparent: true, toneMapped: false, sizeAttenuation: !fixed }));
  s.scale.setScalar(size); s.renderOrder = 9;
  return s;
}

export function createMischief(scene, { noise, sfx }) {
  // ── 寝床 ──
  const nest = new THREE.Group(); nest.position.set(NEST.x, 0, NEST.z);
  // 起毛した布のベッド。縁の一か所が低く、中央がくぼむ
  const weave = new THREE.TextureLoader().load('../play/assets/textures/denim_fabric/denim_fabric_nor_gl_1k.jpg');
  weave.wrapS = weave.wrapT = THREE.RepeatWrapping; weave.repeat.set(9, 2);
  const cloth = (color, scale) => std(color, { roughness: 1, normalMap: weave, normalScale: new THREE.Vector2(scale, scale) });
  const profile = [[.485, 0], [.525, .03], [.54, .08], [.525, .13], [.485, .162], [.435, .158], [.395, .12], [.375, .075]].map(([r, y]) => new THREE.Vector2(r, y));
  const soften = (geometry, amount) => {
    const p = geometry.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i), a = Math.atan2(z, x);
      const dip = 1 - .42 * Math.exp(-((angle(a - 2.2)) ** 2) / .16);
      const fold = 1 + amount * (.5 * Math.sin(a * 11 + 1.3) + .5 * Math.sin(a * 17 + y * 30));
      p.setXYZ(i, x * fold, y * (y > .05 ? dip : 1) + amount * .12 * Math.sin(a * 7), z * fold);
    }
    geometry.computeVertexNormals();
    return geometry;
  };
  const rim = new THREE.Mesh(soften(new THREE.LatheGeometry(new THREE.SplineCurve(profile).getPoints(28), 96), .012), cloth(0x8d7f6d, 1.1));
  rim.material.side = THREE.DoubleSide; rim.castShadow = rim.receiveShadow = true;
  const cushion = [[0, .052], [.12, .055], [.25, .068], [.34, .078], [.4, .06]].reverse().map(([r, y]) => new THREE.Vector2(r, y));
  const pad = new THREE.Mesh(soften(new THREE.LatheGeometry(new THREE.SplineCurve(cushion).getPoints(20), 72), .006), cloth(0xd9cdb8, .8));
  pad.material.side = THREE.DoubleSide; pad.receiveShadow = true;
  const ring = new THREE.Mesh(new THREE.RingGeometry(NEST.r - .05, NEST.r, 48), new THREE.MeshBasicMaterial({ color: 0xffce43, transparent: true, opacity: .8, depthWrite: false, toneMapped: false }));
  ring.rotation.x = -Math.PI / 2; ring.position.y = .014; ring.renderOrder = 3;
  const fc = document.createElement('canvas'); fc.width = 4; fc.height = 64;
  { const g = fc.getContext('2d'), k = g.createLinearGradient(0, 0, 0, 64); k.addColorStop(0, '#fff0'); k.addColorStop(1, '#fff'); g.fillStyle = k; g.fillRect(0, 0, 4, 64); }
  const fade = new THREE.CanvasTexture(fc);
  const beam = new THREE.Mesh(new THREE.CylinderGeometry(.5, .52, 1.5, 32, 1, true), new THREE.MeshBasicMaterial({ map: fade, color: 0xffd766, transparent: true, opacity: .16, depthWrite: false, toneMapped: false }));
  beam.position.y = .76;
  const sign = icon('', .058, true, '#e6b566'); sign.position.y = 1.0;       // 壁ごしにも見える道しるべ
  nest.add(rim, pad, ring, beam, sign); scene.add(nest);

  // ── 小物 ──
  // y: 物がのっている高さ。ネコがそこに届くときだけ触れる
  const at = m => ({ x: m.position.x, z: m.position.z });
  const list = [
    { id: 'tissue', name: 'ティッシュを出す', icon: '🧻', mesh: props.tissue, y: .41, pts: 80, r: 3, kind: 'pull' },
    { id: 'vase', name: '花瓶を落とす', icon: '🏺', mesh: props.vase, y: .75, pts: 150, r: 9, kind: 'smash', color: 0x9fc4d8 },
    { id: 'jar', name: 'つぼを落とす', icon: '🏺', mesh: props.jar, y: .86, pts: 150, r: 9, kind: 'smash', color: 0xb5653c },
    { id: 'pan', name: 'なべを落とす', icon: '🍲', mesh: props.pan, y: .9, pts: 150, r: 11, kind: 'clang' },
    { id: 'fruit', name: 'くだものを転がす', icon: '🍎', mesh: props.fruit[0], y: .9, pts: 120, r: 5, kind: 'roll' },
    { id: 'pc', name: 'キーボードをふむ', icon: '⌨️', mesh: props.keyboard, y: .76, pts: 100, r: 4, kind: 'type' },
    { id: 'tv', name: 'テレビをつける', icon: '📺', mesh: props.tv, y: 0, reach: 1.25, pts: 50, r: 8, kind: 'switch' },
    { id: 'washer', name: '洗濯機を回す', icon: '🫧', mesh: props.washer, y: 0, reach: 1.0, pts: 50, r: 8, kind: 'switch' },
  ];
  for (const p of list) {
    Object.assign(p, at(p.mesh)); p.home = p.mesh.position.clone(); p.spin = p.mesh.rotation.clone();
    if (p.kind === 'switch') p.mat = p.mesh.material = p.mesh.material.clone();
  }
  const tv = list.find(p => p.id === 'tv'), show = makeBroadcast();
  tv.mat.emissiveMap = show.map; tv.mat.emissive.set(0);
  const fruitHome = props.fruit.map(f => f.position.clone());
  const bits = [];
  const cube = new THREE.BoxGeometry(1, 1, 1), sheet = new THREE.PlaneGeometry(.2, .2, 2, 2), paper = std(0xffffff, { side: THREE.DoubleSide, roughness: 1 });
  let time = 0;

  function bit(mesh, x, y, z, v, o = {}) {
    mesh.position.set(x, y, z);
    bits.push({ mesh, v, w: new THREE.Vector3(rand(-9, 9), rand(-9, 9), rand(-9, 9)), life: Infinity, ...o });
    if (!mesh.parent) scene.add(mesh);
  }
  function shatter(p, x, z) {
    p.mesh.visible = false;
    const mat = std(p.color, { roughness: .35 });
    for (let i = 0; i < 13; i++) {
      const m = new THREE.Mesh(cube, mat); m.scale.set(rand(.02, .08), .012, rand(.02, .07)); m.castShadow = true;
      bit(m, x, .1, z, new THREE.Vector3(rand(-1.7, 1.7), rand(.6, 2.2), rand(-1.7, 1.7)), { owner: p });
    }
  }
  /** 天板のいちばん近い縁の向き（ネコから遠ざかる側を優先） */
  function edge(p, cat) {
    const b = boxes.find(b => p.x > b.x0 && p.x < b.x1 && p.z > b.z0 && p.z < b.z1 && Math.abs(b.y1 - p.y) < .02);
    if (!b) return [0, 1, .5];
    const c = [[-1, 0, p.x - b.x0], [1, 0, b.x1 - p.x], [0, -1, p.z - b.z0], [0, 1, b.z1 - p.z]]
      .filter(([ex, ez, d]) => !boxes.some(w => w.sight && w !== b && p.x + ex * (d + .3) > w.x0 && p.x + ex * (d + .3) < w.x1 && p.z + ez * (d + .3) > w.z0 && p.z + ez * (d + .3) < w.z1))
      .filter(([ex, ez, d]) => Math.abs(p.x + ex * (d + .3)) < 9.9 && Math.abs(p.z + ez * (d + .3)) < 6.9);
    c.sort((a, q) => (a[2] - .3 * ((p.x - cat.x) * a[0] + (p.z - cat.z) * a[1])) - (q[2] - .3 * ((p.x - cat.x) * q[0] + (p.z - cat.z) * q[1])));
    return c[0] || [0, 1, .5];
  }

  return {
    list, sign, beam,
    reset() {
      for (const b of bits) if (!b.keep) scene.remove(b.mesh);
      bits.length = 0;
      for (const p of list) {
        p.done = false; p.on = p.busy = false; p.mess = null; p.pulls = 0;
        p.mesh.visible = true; p.mesh.position.copy(p.home); p.mesh.rotation.copy(p.spin);
      }
      props.fruit.forEach((f, i) => { f.position.copy(fruitHome[i]); });
    },
    /** いま前足が届く小物 */
    near(cat) {
      let best = null, bd = 9;
      for (const p of list) {
        if (p.done || p.on || p.busy) continue;
        const d = Math.hypot(p.x - cat.x, p.z - cat.z);
        if (d < (p.reach || .8) && d < bd && cat.y > p.y - .4) { best = p; bd = d; }
      }
      return best;
    },
    use(p, cat) {
      const x = p.x, z = p.z;
      if (p.kind === 'switch') { p.on = true; p.t = 0; noise(x, z, p.r, p); sfx.click(); return p.scored ? 0 : (p.scored = true, p.pts); }
      if (p.kind === 'pull') {
        for (let i = 0; i < 4; i++) { const m = new THREE.Mesh(sheet, paper); m.castShadow = true; bit(m, x, p.y + .12, z, new THREE.Vector3(rand(-1.3, 1.3), rand(1.4, 2.6), rand(-1.3, 1.3)), { owner: p, drag: 3.4 }); }
        sfx.rustle(); noise(x, z, p.r, p);
        if (++p.pulls >= 3) { p.done = true; p.mess = { x, z }; }
        return p.pts;
      }
      p.done = true;
      if (p.kind === 'type') { noise(x, z, p.r, p); sfx.type(); return p.pts; }
      if (p.kind === 'roll') {
        props.fruit.forEach(f => bit(f, f.position.x, f.position.y, f.position.z, new THREE.Vector3(rand(-1.6, 1.6), 1.2, rand(1.2, 2.2)), { keep: true, bounce: .45, ball: .055 }));
        sfx.rustle(); noise(x, z, p.r, p); p.mess = { x, z: z + 1 };
        return p.pts;
      }
      const [ex, ez, d] = edge(p, cat), k = Math.max(.9, (d + .28) / .42);
      const half = p.mesh.geometry.parameters.height / 2;
      bit(p.mesh, x, p.mesh.position.y, z, new THREE.Vector3(ex * k, .5, ez * k), { keep: true, solid: half, land: (b) => {
        const q = b.mesh.position;
        if (p.kind === 'smash') { shatter(p, q.x, q.z); sfx.smash(); b.life = 0; }
        else sfx.clang();
        p.mess = { x: q.x, z: q.z };
        noise(q.x, q.z, p.r, p);
      } });
      sfx.slide();
      return p.pts;
    },
    /** 人が自分で使っている間。ネコのいたずらとは違い、音で人を呼ばない */
    serve(id, busy) { const p = list.find(q => q.id === id); p.busy = busy; if (busy) p.on = false; },
    /** 人が片づけた・電源を切った */
    tidy(p) {
      p.on = false; p.mess = null;
      for (const b of bits) if (b.owner === p) b.life = 0;
    },
    update(dt, cat) {
      time += dt;
      const loaded = cat.carry.length > 0;
      ring.visible = loaded; ring.material.opacity = .5 + .2 * Math.sin(time * 4);
      beam.visible = sign.visible = loaded;
      const far = Math.hypot(cat.x - NEST.x, cat.z - NEST.z);
      sign.visible = loaded && far > 1.6;
      for (const p of list) {
        if (p.id === 'washer') p.mat.opacity += ((p.on || p.busy ? .88 : 0) - p.mat.opacity) * Math.min(1, dt * 5);
        const live = p.on || p.busy;
        if (p === tv) { p.mat.emissive.setScalar(live ? 1 : 0); if (live) show.update(dt); }
        else if (live && p.kind === 'switch') p.mesh.rotation.z += dt * 7;
        if (!p.on) continue;
        p.t += dt;
        if (p.t > 2.4) { p.t = 0; noise(p.x, p.z, p.r, p, true); }
      }
      for (let i = bits.length - 1; i >= 0; i--) {
        const b = bits[i], q = b.mesh.position;
        if (b.life <= 0) { if (!b.keep) scene.remove(b.mesh); bits.splice(i, 1); continue; }
        if (b.rest) continue;
        b.v.y -= (b.drag ? 2.6 : 9.8) * dt;
        if (b.drag) b.v.multiplyScalar(1 - Math.min(1, b.drag * dt * .5));
        q.addScaledVector(b.v, dt);
        q.x = Math.max(-9.85, Math.min(9.85, q.x)); q.z = Math.max(-6.85, Math.min(6.85, q.z));
        b.mesh.rotation.x += b.w.x * dt * (b.solid ? .35 : 1); b.mesh.rotation.z += b.w.z * dt * (b.solid ? .35 : 1);
        const floor = groundAt(q.x, q.z, 0, q.y) + (b.solid || b.ball || .012);
        // 天板から押し出している間は、その上をすべらせる
        if (b.v.y < 0 && q.y <= floor) {
          q.y = floor;
          if (b.solid && floor > b.solid + .05) { b.v.y = 0; b.mesh.rotation.set(0, 0, 0); continue; }
          if (b.land) { const f = b.land; b.land = null; f(b); if (b.life <= 0) continue; }
          if (b.v.y < -.6) { b.v.y *= -(b.bounce || .28); b.v.x *= .7; b.v.z *= .7; b.w.multiplyScalar(.5); }
          else if (b.ball && Math.hypot(b.v.x, b.v.z) > .08) { b.v.y = 0; b.v.multiplyScalar(1 - .9 * dt); }
          else { b.rest = true; if (!b.ball) b.mesh.rotation.set(b.drag ? -Math.PI / 2 + rand(-.2, .2) : 0, rand(0, 6), b.solid ? Math.PI / 2 : 0); if (b.drag) q.y = floor + .012; }
        }
      }
    },
  };
}
