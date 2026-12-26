// リビング以外の部屋の造作（扉・ラグ・カーテン・水まわり・小物）。
// 見た目だけを足し、当たり判定と経路には触れない。
import * as THREE from '../../play/vendor/three.module.min.js';

const canvas = (w, h, draw) => {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d', { willReadFrequently: true }), w, h); return c;
};
const texture = (c, srgb = true) => {
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace; return t;
};
/** 明暗を高さとみなした法線マップ */
function relief(c, strength) {
  const { width: w, height: h } = c, d = c.getContext('2d').getImageData(0, 0, w, h).data;
  const at = (x, y) => d[(((y + h) % h) * w + ((x + w) % w)) * 4] / 255;
  return texture(canvas(w, h, (g) => {
    const out = g.createImageData(w, h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const dx = (at(x + 1, y) - at(x - 1, y)) * strength, dy = (at(x, y + 1) - at(x, y - 1)) * strength, l = Math.hypot(dx, dy, 1), i = (y * w + x) * 4;
      out.data[i] = (-dx / l * .5 + .5) * 255; out.data[i + 1] = (dy / l * .5 + .5) * 255; out.data[i + 2] = (.5 / l + .5) * 255; out.data[i + 3] = 255;
    }
    g.putImageData(out, 0, 0);
  }), false);
}
const random = (seed) => () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };

/** 框組みの扉。枠と鏡板の段差は法線マップで出す */
let doorHeight;
export function shaker(std, color, n, o = {}) {
  doorHeight ??= canvas(256, 256, (g, w) => {
    g.fillStyle = '#fff'; g.fillRect(0, 0, w, w);
    g.fillStyle = '#000'; g.fillRect(0, 0, w, 2); g.fillRect(0, w - 2, w, 2); g.fillRect(0, 0, 2, w); g.fillRect(w - 2, 0, 2, w);
    for (let k = 0; k < 6; k++) { const v = 255 - k * 24; g.fillStyle = `rgb(${v},${v},${v})`; g.fillRect(34 + k, 30 + k, w - 68 - 2 * k, w - 60 - 2 * k); }
  });
  const map = texture(canvas(256, 256, (g, w) => {
    g.fillStyle = color; g.fillRect(0, 0, w, w);
    g.filter = 'blur(3px)'; g.strokeStyle = 'rgba(0,0,0,.30)'; g.lineWidth = 4; g.strokeRect(38, 34, w - 76, w - 68);
    g.filter = 'none'; g.strokeStyle = 'rgba(0,0,0,.62)'; g.lineWidth = 3; g.strokeRect(0, 0, w, w);
  }));
  const normalMap = relief(doorHeight, 1.6);
  map.repeat.set(n, 1); normalMap.repeat.set(n, 1);
  return std(0xffffff, { map, normalMap, normalScale: new THREE.Vector2(.8, .8), roughness: .46, ...o });
}
/** 扉の柄を、正面は n 枚・側面は 1 枚に割り付ける */
export function fitDoors(mesh, n, front = 'z') {
  const { uv, normal } = mesh.geometry.attributes;
  for (let i = 0; i < uv.count; i++) if (Math.abs(front === 'z' ? normal.getX(i) : normal.getZ(i)) > .5) uv.setX(i, uv.getX(i) / n);
  return mesh;
}

/** 毛織りのラグ。糸の濃淡・色あせ・縁取りを重ねる */
function wool(w, h, { ground, border, motif, seed = 5, px = 150 }) {
  const W = Math.round(Math.min(1536, w * px)), H = Math.round(Math.min(1024, h * px)), R = random(seed);
  return texture(canvas(W, H, (g) => {
    g.fillStyle = ground; g.fillRect(0, 0, W, H);
    if (border) {
      const m = Math.min(W, H);
      g.strokeStyle = border; g.lineWidth = m * .045; g.strokeRect(m * .075, m * .075, W - m * .15, H - m * .15);
      g.lineWidth = m * .008; g.strokeRect(m * .13, m * .13, W - m * .26, H - m * .26);
    }
    if (motif) {                                   // 段ごとにずらした小さな菱形。線は細く、かすれさせる
      const s = Math.min(W, H) / 7; g.strokeStyle = motif; g.lineWidth = s * .07;
      const x0 = s * 1.35, y0 = s * 1.35;
      for (let j = 0, y = y0; y < H - y0 + 1; j++, y += s * .72) for (let x = x0 + (j % 2) * s * .72; x < W - x0 + 1; x += s * 1.44) {
        g.globalAlpha = .35 + .4 * R();
        for (const k of [.46, .24]) { g.beginPath(); g.moveTo(x, y - s * k); g.lineTo(x + s * k, y); g.lineTo(x, y + s * k); g.lineTo(x - s * k, y); g.closePath(); g.stroke(); }
      }
      g.globalAlpha = 1;
    }
    for (let i = 0; i < 46; i++) {                 // 踏まれて退色したむら
      const x = R() * W, y = R() * H, r = (0.1 + .3 * R()) * H, k = g.createRadialGradient(x, y, 0, x, y, r), light = R() < .6;
      k.addColorStop(0, light ? 'rgba(255,244,224,.10)' : 'rgba(30,18,8,.09)'); k.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = k; g.fillRect(x - r, y - r, 2 * r, 2 * r);
    }
    const image = g.getImageData(0, 0, W, H), d = image.data;       // 横糸
    for (let y = 0; y < H; y++) { const row = (y % 3 === 0 ? -17 : 3) + 9 * (R() - .5);
      for (let x = 0; x < W; x++) { const v = row + (x % 4 === (y % 2) * 2 ? -8 : 0) + 20 * (R() - .5), i = (y * W + x) * 4; d[i] += v; d[i + 1] += v; d[i + 2] += v; } }
    g.putImageData(image, 0, 0);
  }));
}

export function dressRooms(scene, { M, V, std, plane, cyl, weaveN, windowDress, mobile }) {
  const metal = std(0xb9bcbd, { roughness: .34, metalness: .55 }), brass = std(0xb58a52, { roughness: .4, metalness: .55 });
  const rubber = std(0x26262a, { roughness: .8 });
  const add = (mesh, x, y, z, shadow = true) => { mesh.position.set(x, y, z); mesh.castShadow = shadow; mesh.receiveShadow = true; scene.add(mesh); return mesh; };
  const lathe = (points, mat, x, y, z) => add(new THREE.Mesh(new THREE.LatheGeometry(points.map(([r, h]) => new THREE.Vector2(r, h)), 40), mat), x, y, z);

  // ── ラグ ──
  const rug = (x0, z0, x1, z1, look) => {
    const map = wool(x1 - x0, z1 - z0, { ...look, px: mobile ? 90 : 150 }), nap = weaveN.clone();
    nap.repeat.set((x1 - x0) * 5, (z1 - z0) * 5);
    plane(x0, z0, x1, z1, .006, std(0xffffff, { map, normalMap: nap, normalScale: new THREE.Vector2(.5, .5), roughness: 1 }));
  };
  rug(-4, 1.5, 4, 2.5, { ground: '#59493f', border: '#b39a78', motif: '#c9b18c', seed: 5 });
  rug(-7.5, 3.9, -5.5, 6.1, { ground: '#c3b8a5', border: '#9d8f79', seed: 8 });
  rug(-.4, 4, 2.6, 5.9, { ground: '#6b665b', border: '#b8aa8c', motif: '#a89d86', seed: 13 });
  rug(-9.7, 1.6, -8.9, 2.4, { ground: '#5b5348', seed: 21 });
  rug(7, 4.6, 8.4, 5.4, { ground: '#a9b0ad', border: '#d8d8d0', seed: 34 });

  // ── カーテン ──
  windowDress(-6, 6.82, 1.8, Math.PI, { sides: [1] });
  windowDress(1.3, 6.86, 1.6, Math.PI, { bottom: .82 });
  windowDress(9.86, -3.5, 2.2, -Math.PI / 2);

  // ── 扉の取っ手 ──
  const bars = [];
  const bar = (x, y, z, sx, sy, sz) => bars.push(new THREE.Matrix4().makeScale(sx, sy, sz).setPosition(x, y, z));
  const step = 8.48 / 14;
  for (let i = 0; i < 14; i++) {
    const x = 1.5 + step * (i + (i % 2 ? .1 : .9));
    bar(x, .67, -6.295, .012, .17, .014); bar(x, 1.62, -6.595, .012, .15, .014);
  }
  for (const [i, edge] of [[0, .9], [1, .1], [2, .1]]) { const x = 5 + (i + edge) * 2 / 3; bar(x, .64, -3.475, .012, .17, .014); bar(x, .64, -4.425, .012, .17, .014); }
  for (const [i, edge] of [[0, .92], [1, .08], [2, .08]]) bar(-5.5 + (i + edge) * 2 / 3, 1.0, 6.378, .014, .26, .014);
  for (const z of [1.94, 2.06]) bar(9.478, .55, z, .014, .18, .014);
  const handles = new THREE.InstancedMesh(new THREE.BoxGeometry(), brass, bars.length);
  bars.forEach((m, i) => handles.setMatrixAt(i, m)); handles.castShadow = true; handles.frustumCulled = false; scene.add(handles);

  // ── キッチン ──
  V(1.5, -6.34, 9.98, -6.314, 0, .085, rubber);                                     // 巾木
  for (const [z0, z1] of [[-3.51, -3.494], [-4.406, -4.39]]) V(5, z0, 7, z1, 0, .085, rubber);
  const tiles = canvas(256, 128, (g) => {
    const R = random(4); g.fillStyle = '#8d897f'; g.fillRect(0, 0, 256, 128);
    for (let j = 0; j < 4; j++) for (let i = -1; i < 4; i++) { const v = 226 + 18 * R(); g.fillStyle = `rgb(${v},${v - 3},${v - 11})`; g.fillRect(i * 64 + (j % 2) * 32 + 1.5, j * 32 + 1.5, 61, 29); }
  });
  const splash = texture(tiles), joints = relief(tiles, 1.4);
  splash.repeat.set(14, 1.15); joints.repeat.copy(splash.repeat);
  V(1.5, -6.998, 9.98, -6.986, .9, 1.5, std(0xffffff, { map: splash, normalMap: joints, roughness: .24 }), { cast: false });
  const spout = new THREE.Mesh(new THREE.TorusGeometry(.085, .013, 10, 24, Math.PI), metal); spout.rotation.y = Math.PI / 2;
  add(spout, 6.45, 1.2, -6.775); cyl(6.45, -6.69, .013, 1.12, 1.2, metal); cyl(6.56, -6.84, .012, .9, .98, metal);
  V(.5, -6.196, 1.4, -6.192, 1.13, 1.142, rubber);                                  // 冷蔵庫の扉の合わせ目
  V(.6, -6.18, .625, -6.15, .55, 1.05, metal); V(.6, -6.18, .625, -6.15, 1.22, 1.6, metal);
  V(2.35, -6.93, 2.72, -6.9, .9, 1.2, M.woodLight, { r: .01 }).rotation.x = -.1;    // まな板
  lathe([[0, 0], [.085, 0], [.1, .03], [.095, .1], [.06, .15], [.02, .165], [0, .168]], metal, 4.2, .918, -6.72);   // やかん
  const grip = new THREE.Mesh(new THREE.TorusGeometry(.075, .009, 8, 20, Math.PI), rubber); add(grip, 4.2, 1.055, -6.72);
  for (const [x, c, h] of [[7.25, 0xa7583a, .13], [7.37, 0xd0b98d, .11], [7.48, 0x6b7355, .14]]) { cyl(x, -6.82, .042, .9, .9 + h, std(c, { roughness: .5 })); cyl(x, -6.82, .044, .9 + h, .915 + h, M.woodLight); }

  // ── ゴミ箱のふた・犬のベッド ──
  cyl(.55, .5, .186, .5, .53, rubber, .17);
  lathe([[.33, .02], [.44, .02], [.485, .07], [.47, .14], [.42, .165], [.365, .14], [.33, .09]], std(0x75675a, { roughness: 1, normalMap: weaveN }), 8.9, 0, .2);

  // 段ボールの合わせ目
  const tape = std(0xc9ad7c, { roughness: .5 });
  for (const [x0, z0, x1, z1, y] of [[-1.75, 6.2, -1.15, 6.8, .45], [-1.68, 6.28, -1.25, 6.7, .8], [-1.05, 6.4, -.55, 6.9, .4], [9.2, 3.3, 9.8, 3.9, .45]]) {
    const c = (z0 + z1) / 2; V(x0 - .002, c - .028, x1 + .002, c + .028, y - .1, y + .002, tape, { cast: false });
  }
}

/** 洗濯機の簡易版の正面。3Dモデルを読み込めないときだけ見える */
export function washerFront(parent, { M, V, std }, z) {
  const metal = std(0xb9bcbd, { roughness: .34, metalness: .55 }), dark = std(0x26262a, { roughness: .8 });
  const put = (geometry, x, y, at) => { const m = new THREE.Mesh(geometry, metal); m.position.set(x, y, at); m.castShadow = true; parent.add(m); return m; };
  put(new THREE.TorusGeometry(.215, .026, 14, 48), 9.19, .46, z).rotation.y = Math.PI / 2;
  put(new THREE.CylinderGeometry(.032, .034, .026, 28), 9.185, .815, z + .04).rotation.z = Math.PI / 2;
  V(9.186, z - .33, 9.2, z + .33, .745, .75, dark, { cast: false });
  V(9.194, z + .13, 9.2, z + .29, .785, .845, M.black);
}

/** 窓の中で回る洗濯物と泡。止まっている間は透明 */
export function laundrySpin() {
  const map = texture(canvas(256, 256, (g) => {
    const R = random(9); g.translate(128, 128); g.beginPath(); g.arc(0, 0, 126, 0, 7); g.clip();
    g.fillStyle = '#5d7480'; g.fillRect(-128, -128, 256, 256); g.filter = 'blur(3px)';
    for (const [a, r, c] of [[.4, 70, '#d8d2c4'], [1.7, 62, '#a8574a'], [2.9, 74, '#e8e4da'], [4.2, 60, '#50688a'], [5.4, 72, '#c9ab6c']]) {
      g.save(); g.rotate(a); g.fillStyle = c; g.beginPath(); g.ellipse(r, 0, 34, 58, .5, 0, 7); g.fill();
      g.strokeStyle = '#0003'; g.lineWidth = 5; g.beginPath(); g.ellipse(r - 6, 4, 16, 46, .5, 0, 7); g.stroke(); g.restore();
    }
    g.filter = 'blur(1px)';
    for (let i = 0; i < 90; i++) { const a = R() * 6.28, r = 60 + R() * 66; g.fillStyle = `rgba(245,250,252,${.2 + .45 * R()})`; g.beginPath(); g.arc(Math.cos(a) * r, Math.sin(a) * r, 2 + 7 * R(), 0, 7); g.fill(); }
    g.filter = 'none'; const edge = g.createRadialGradient(0, 0, 60, 0, 0, 126); edge.addColorStop(0, '#0000'); edge.addColorStop(1, '#000a'); g.fillStyle = edge; g.fillRect(-128, -128, 256, 256);
  }));
  const disc = new THREE.Mesh(new THREE.CircleGeometry(.165, 40), new THREE.MeshStandardMaterial({ map, transparent: true, opacity: 0, roughness: .3, depthWrite: false }));
  disc.rotation.y = -Math.PI / 2; return disc;
}

/** 花瓶・つぼ・なべを、いたずらの仕組み（円柱の高さを読む）と互換のまま形だけ作り直す */
export function shapeProps(props, std) {
  const turned = (mesh, points, mat) => {
    const h = mesh.geometry.parameters.height, g = new THREE.LatheGeometry(new THREE.SplineCurve(points.map(([r, y]) => new THREE.Vector2(r, (y - .5) * h))).getPoints(36), 44);
    g.parameters.height = h; mesh.geometry.dispose(); mesh.geometry = g; if (mat) mesh.material = mat; mesh.material.side = THREE.DoubleSide;
  };
  turned(props.vase, [[.0, .02], [.055, 0], [.082, .2], [.088, .42], [.052, .74], [.034, .88], [.052, 1]], std(0x86a7b0, { roughness: .16 }));
  turned(props.jar, [[.0, .02], [.045, 0], [.078, .28], [.08, .5], [.05, .78], [.038, .88], [.05, 1]], std(0xa9583a, { roughness: .62 }));
  const enamel = std(0x9f3a2e, { roughness: .22 }), steel = std(0xb9bcbd, { roughness: .32, metalness: .55 });
  props.pan.material = enamel;
  const h = props.pan.geometry.parameters.height;
  const put = (geometry, mat, x, y, z) => { const m = new THREE.Mesh(geometry, mat); m.position.set(x, y, z); m.castShadow = m.receiveShadow = true; props.pan.add(m); return m; };
  const lid = put(new THREE.SphereGeometry(.115, 32, 10, 0, Math.PI * 2, 0, Math.PI / 2), enamel, 0, h / 2, 0); lid.scale.y = .32;
  put(new THREE.TorusGeometry(.113, .006, 8, 40), steel, 0, h / 2, 0).rotation.x = Math.PI / 2;
  put(new THREE.SphereGeometry(.017, 16, 12), steel, 0, h / 2 + .046, 0);
  for (const s of [-1, 1]) { const ear = put(new THREE.TorusGeometry(.03, .008, 8, 20, Math.PI), enamel, s * .108, h * .28, 0); ear.rotation.set(Math.PI / 2, 0, -s * Math.PI / 2); }
}
