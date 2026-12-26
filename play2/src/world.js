// 家の構築（壁・床・家具）、当たり判定、経路探索
import { dressLounge } from './lounge.js?p=2';
import { dressRooms, shapeProps, shaker, fitDoors, washerFront, laundrySpin } from './rooms.js?p=2';
import { loadDetails } from './detail.js?p=2';
import * as THREE from '../../play/vendor/three.module.min.js';
import { RoundedBoxGeometry } from '../../play/vendor/RoundedBoxGeometry.js';
import { GLTFLoader } from '../../play/vendor/GLTFLoader.js';

export const BOUNDS = { x0: -10, x1: 10, z0: -7, z1: 7 };
export const WALL_H = 2.7;
/** 当たり判定ボックス {x0,x1,z0,z1,y0,y1,sight} */
export const boxes = [];
/** いたずらで動く小物（mischief.js が使う） */
export const props = {};

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ───────────── 当たり判定 ─────────────

// 家具の押し出しや壁の裏側からの接触でも、外壁の外には出さない。
export function keepInside(p, r) {
  const x = clamp(p.x, BOUNDS.x0 + r, BOUNDS.x1 - r);
  const z = clamp(p.z, BOUNDS.z0 + r, BOUNDS.z1 - r);
  const hit = x !== p.x || z !== p.z;
  p.x = x; p.z = z;
  return hit;
}

/** 円(p.x,p.z,半径r)を高さ範囲[yLo,yHi]に重なるボックスから押し出す */
export function resolveCircle(p, r, yLo, yHi) {
  let hit = keepInside(p, r);
  for (let i = 0; i < boxes.length; i++) {
    const b = boxes[i];
    if (b.y0 >= yHi || b.y1 <= yLo) continue;
    const cx = clamp(p.x, b.x0, b.x1), cz = clamp(p.z, b.z0, b.z1);
    const dx = p.x - cx, dz = p.z - cz, d2 = dx * dx + dz * dz;
    if (d2 >= r * r) continue;
    hit = true;
    if (d2 > 1e-10) {
      const d = Math.sqrt(d2);
      p.x = cx + (dx / d) * r; p.z = cz + (dz / d) * r;
    } else {
      const l = p.x - b.x0, rr = b.x1 - p.x, t = p.z - b.z0, bt = b.z1 - p.z;
      const m = Math.min(l, rr, t, bt);
      if (m === l) p.x = b.x0 - r; else if (m === rr) p.x = b.x1 + r;
      else if (m === t) p.z = b.z0 - r; else p.z = b.z1 + r;
    }
  }
  return keepInside(p, r) || hit;
}

/** 足元の高さ（y以下にある一番高い天面） */
export function groundAt(x, z, r, y) {
  let g = 0;
  for (let i = 0; i < boxes.length; i++) {
    const b = boxes[i];
    if (b.y1 > g && b.y1 <= y + 0.06 && x > b.x0 - r && x < b.x1 + r && z > b.z0 - r && z < b.z1 + r) g = b.y1;
  }
  return g;
}

/** 頭上の高さ（yTop以上にある一番低い底面） */
export function ceilingAt(x, z, r, yTop) {
  let c = WALL_H;
  for (let i = 0; i < boxes.length; i++) {
    const b = boxes[i];
    if (b.y0 < c && b.y0 >= yTop - 0.05 && x > b.x0 - r && x < b.x1 + r && z > b.z0 - r && z < b.z1 + r) c = b.y0;
  }
  return c;
}

/** カメラだけが避ける物（観葉植物の葉など） */
export const camBoxes = [];
const slots = [], texJobs = [];
function segBox(b, ax, az, dx, dz, best) {
  let t0 = 0, t1 = best;
  if (Math.abs(dx) < 1e-9) { if (ax < b.x0 || ax > b.x1) return best; }
  else {
    let u = (b.x0 - ax) / dx, v = (b.x1 - ax) / dx;
    if (u > v) { const s = u; u = v; v = s; }
    if (u > t0) t0 = u; if (v < t1) t1 = v;
    if (t0 > t1) return best;
  }
  if (Math.abs(dz) < 1e-9) { if (az < b.z0 || az > b.z1) return best; }
  else {
    let u = (b.z0 - az) / dz, v = (b.z1 - az) / dz;
    if (u > v) { const s = u; u = v; v = s; }
    if (u > t0) t0 = u; if (v < t1) t1 = v;
    if (t0 > t1) return best;
  }
  return t0;
}
/** 線分a→bが背の高い物（壁・タンス等）に当たる位置 t(0..1)。当たらなければ1 */
export function rayT(ax, az, bx, bz, cam = false, catY = 0) {
  const dx = bx - ax, dz = bz - az;
  let best = 1;
  for (let i = 0; i < boxes.length; i++) {
    const b = boxes[i];     // カメラは、ネコより高い中くらいの家具（チェスト・カウンター等）にもめり込まない
    if (b.sight || (cam && b.y0 < 0.5 && b.y1 > 0.6 && b.y1 > catY + 0.12)) best = segBox(b, ax, az, dx, dz, best);
  }
  if (cam) for (let i = 0; i < camBoxes.length; i++) best = segBox(camBoxes[i], ax, az, dx, dz, best);
  return best;
}
export const los = (ax, az, bx, bz) => rayT(ax, az, bx, bz) >= 1;

// Sweep the camera along the requested 3D segment. A padded box protects
// the near plane even when the lens is next to a thin tabletop or window.
export function cameraFraction(x, y, z, dx, dy, dz) {
  let fraction = 1;
  const pad = .09;
  function clip(b) {
    const x0 = b.x0 - pad - x, x1 = b.x1 + pad - x;
    const z0 = b.z0 - pad - z, z1 = b.z1 + pad - z;
    if ((x0 > 0 && dx < x0) || (x1 < 0 && dx > x1) ||
        (z0 > 0 && dz < z0) || (z1 < 0 && dz > z1)) return;
    const y0 = (b.y0 ?? 0) - pad - y, y1 = (b.y1 ?? WALL_H) + pad - y;
    if ((y0 > 0 && dy < y0) || (y1 < 0 && dy > y1)) return;
    const enter = Math.max(dx ? (dx > 0 ? x0 : x1) / dx : -Infinity,
      dy ? (dy > 0 ? y0 : y1) / dy : -Infinity,
      dz ? (dz > 0 ? z0 : z1) / dz : -Infinity);
    if (enter < 0 || enter >= fraction) return;
    const exit = Math.min(dx ? (dx > 0 ? x1 : x0) / dx : Infinity,
      dy ? (dy > 0 ? y1 : y0) / dy : Infinity,
      dz ? (dz > 0 ? z1 : z0) / dz : Infinity);
    if (enter <= exit) fraction = enter;
  }
  for (const b of boxes) clip(b);
  for (const b of camBoxes) clip(b);
  return fraction;
}

/** 立体的な見通し：目(a)からネコ(b)までの間に壁や家具がなければ true */
export function sightClear(ax, ay, az, bx, by, bz) {
  const d = [bx - ax, by - ay, bz - az], o = [ax, ay, az], e = 0.02;
  for (let i = 0; i < boxes.length; i++) {
    const b = boxes[i], lo = [b.x0 + e, b.y0 + e, b.z0 + e], hi = [b.x1 - e, b.y1 - e, b.z1 - e];
    let t0 = 0, t1 = 1, hit = true;
    for (let k = 0; k < 3 && hit; k++) {
      if (Math.abs(d[k]) < 1e-9) { if (o[k] < lo[k] || o[k] > hi[k]) hit = false; }
      else {
        let u = (lo[k] - o[k]) / d[k], v = (hi[k] - o[k]) / d[k];
        if (u > v) { const t = u; u = v; v = t; }
        if (u > t0) t0 = u; if (v < t1) t1 = v;
        if (t0 > t1) hit = false;
      }
    }
    if (hit) return false;
  }
  return true;
}

/** ネズミが通れない場所か（床まで届いている物の中） */
export function mouseBlocked(x, z) {
  if (x < BOUNDS.x0 + 0.06 || x > BOUNDS.x1 - 0.06 || z < BOUNDS.z0 + 0.06 || z > BOUNDS.z1 - 0.06) return true;
  for (let i = 0; i < boxes.length; i++) {
    const b = boxes[i];
    if (b.y0 < 0.08 && x > b.x0 - 0.06 && x < b.x1 + 0.06 && z > b.z0 - 0.06 && z < b.z1 + 0.06) return true;
  }
  return false;
}
/** ネズミが家具の下に隠れているか（ネコの手が届かない） */
export function mouseCovered(x, z) {
  for (let i = 0; i < boxes.length; i++) {
    const b = boxes[i];
    if (b.y0 >= 0.08 && b.y0 < 0.3 && x > b.x0 + 0.08 && x < b.x1 - 0.08 && z > b.z0 + 0.08 && z < b.z1 - 0.08) return true;
  }
  return false;
}

// ───────────── 経路探索（グリッドA*） ─────────────

export class NavGrid {
  constructor(inflate, yMax) {
    this.cell = 0.25;
    this.nx = Math.round((BOUNDS.x1 - BOUNDS.x0) / this.cell);
    this.nz = Math.round((BOUNDS.z1 - BOUNDS.z0) / this.cell);
    const n = this.nx * this.nz;
    this.blocked = new Uint8Array(n);
    for (let j = 0; j < this.nz; j++) for (let i = 0; i < this.nx; i++) {
      const x = BOUNDS.x0 + (i + 0.5) * this.cell, z = BOUNDS.z0 + (j + 0.5) * this.cell;
      let bl = x < BOUNDS.x0 + inflate || x > BOUNDS.x1 - inflate || z < BOUNDS.z0 + inflate || z > BOUNDS.z1 - inflate;
      for (let k = 0; k < boxes.length && !bl; k++) {
        const b = boxes[k];
        if (b.y0 < yMax && b.y1 > 0.15 && x > b.x0 - inflate && x < b.x1 + inflate && z > b.z0 - inflate && z < b.z1 + inflate) bl = true;
      }
      this.blocked[j * this.nx + i] = bl ? 1 : 0;
    }
    this.g = new Float32Array(n); this.from = new Int32Array(n);
    this.mark = new Uint32Array(n); this.closed = new Uint32Array(n); this.gen = 0;
    this.heap = [];
  }
  ci(x) { return clamp(Math.floor((x - BOUNDS.x0) / this.cell), 0, this.nx - 1); }
  cj(z) { return clamp(Math.floor((z - BOUNDS.z0) / this.cell), 0, this.nz - 1); }
  isFree(x, z) { return !this.blocked[this.cj(z) * this.nx + this.ci(x)]; }
  nearestFree(i, j) {
    if (!this.blocked[j * this.nx + i]) return j * this.nx + i;
    for (let r = 1; r < 14; r++) {
      let best = -1, bd = 1e9;
      for (let dj = -r; dj <= r; dj++) for (let di = -r; di <= r; di++) {
        if (Math.max(Math.abs(di), Math.abs(dj)) !== r) continue;
        const a = i + di, b = j + dj;
        if (a < 0 || b < 0 || a >= this.nx || b >= this.nz || this.blocked[b * this.nx + a]) continue;
        const d = di * di + dj * dj;
        if (d < bd) { bd = d; best = b * this.nx + a; }
      }
      if (best >= 0) return best;
    }
    return -1;
  }
  /** 見通し（グリッド上） */
  visible(ax, az, bx, bz) {
    const d = Math.hypot(bx - ax, bz - az), n = Math.ceil(d / 0.12);
    for (let k = 0; k <= n; k++) {
      const t = n ? k / n : 0;
      if (!this.isFree(ax + (bx - ax) * t, az + (bz - az) * t)) return false;
    }
    return true;
  }
  path(ax, az, bx, bz) {
    const nx = this.nx, nz = this.nz;
    const s = this.nearestFree(this.ci(ax), this.cj(az)), e = this.nearestFree(this.ci(bx), this.cj(bz));
    if (s < 0 || e < 0) return [];
    const ei = e % nx, ej = (e / nx) | 0;
    const gen = ++this.gen, g = this.g, from = this.from, mark = this.mark, closed = this.closed, heap = this.heap;
    heap.length = 0;
    const h = (i, j) => { const dx = Math.abs(i - ei), dz = Math.abs(j - ej); return dx + dz - 0.586 * Math.min(dx, dz); };
    const push = (f, id) => {
      let k = heap.length; heap.push([f, id]);
      while (k > 0) { const p = (k - 1) >> 1; if (heap[p][0] <= heap[k][0]) break; const t = heap[p]; heap[p] = heap[k]; heap[k] = t; k = p; }
    };
    const pop = () => {
      const top = heap[0], last = heap.pop();
      if (heap.length) {
        heap[0] = last; let k = 0;
        for (;;) {
          const l = 2 * k + 1, r = l + 1; let m = k;
          if (l < heap.length && heap[l][0] < heap[m][0]) m = l;
          if (r < heap.length && heap[r][0] < heap[m][0]) m = r;
          if (m === k) break;
          const t = heap[m]; heap[m] = heap[k]; heap[k] = t; k = m;
        }
      }
      return top[1];
    };
    g[s] = 0; from[s] = -1; mark[s] = gen; push(h(s % nx, (s / nx) | 0), s);
    let best = s, bestH = h(s % nx, (s / nx) | 0), found = false;
    while (heap.length) {
      const c = pop();
      if (closed[c] === gen) continue;
      closed[c] = gen;
      if (c === e) { found = true; break; }
      const ci = c % nx, cj = (c / nx) | 0;
      for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
        if (!di && !dj) continue;
        const a = ci + di, b = cj + dj;
        if (a < 0 || b < 0 || a >= nx || b >= nz) continue;
        const id = b * nx + a;
        if (this.blocked[id] || closed[id] === gen) continue;
        if (di && dj && (this.blocked[cj * nx + a] || this.blocked[b * nx + ci])) continue;
        const ng = g[c] + (di && dj ? 1.414 : 1);
        if (mark[id] !== gen || ng < g[id]) {
          g[id] = ng; from[id] = c; mark[id] = gen;
          const hh = h(a, b);
          if (hh < bestH) { bestH = hh; best = id; }
          push(ng + hh, id);
        }
      }
    }
    const out = [];
    for (let c = found ? e : best; c >= 0; c = from[c]) {
      out.push({ x: BOUNDS.x0 + ((c % nx) + 0.5) * this.cell, z: BOUNDS.z0 + (((c / nx) | 0) + 0.5) * this.cell });
    }
    return out.reverse();
  }
}

// ───────────── テクスチャ ─────────────

function tex(w, h, draw, rx = 1, ry = 1) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(rx, ry); t.anisotropy = 4;
  return t;
}

/** カラーテクスチャの明暗を高さとみなして法線マップを作る */
function normalFrom(t, strength = 1) {
  const src = t.image, w = src.width, h = src.height;
  const d = src.getContext('2d').getImageData(0, 0, w, h).data;
  const H = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) H[i] = (d[i * 4] * 0.3 + d[i * 4 + 1] * 0.59 + d[i * 4 + 2] * 0.11) / 255;
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d'), out = g.createImageData(w, h), o = out.data;
  const at = (x, y) => H[((y + h) % h) * w + ((x + w) % w)];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const dx = (at(x + 1, y) - at(x - 1, y)) * strength, dy = (at(x, y + 1) - at(x, y - 1)) * strength;
    const l = Math.hypot(dx, dy, 1), i = (y * w + x) * 4;
    o[i] = (-dx / l * 0.5 + 0.5) * 255; o[i + 1] = (dy / l * 0.5 + 0.5) * 255; o[i + 2] = (1 / l * 0.5 + 0.5) * 255; o[i + 3] = 255;
  }
  g.putImageData(out, 0, 0);
  const n = new THREE.CanvasTexture(c); n.wrapS = n.wrapT = THREE.RepeatWrapping; n.repeat.copy(t.repeat); n.anisotropy = 4;
  return n;
}
/** 布の織り目 */
const weaveTex = (rep) => tex(128, 128, (g, w) => {
  const R = rng(17); g.fillStyle = '#808080'; g.fillRect(0, 0, w, w);
  for (let y = 0; y < w; y += 4) for (let x = 0; x < w; x += 4) {
    const v = 110 + R() * 60 + (((x + y) / 4) % 2 ? 30 : -30);
    g.fillStyle = `rgb(${v},${v},${v})`; g.fillRect(x, y, 4, 4);
  }
}, rep, rep);

const woodTex = (rx, ry) => tex(512, 512, (g, w, h) => {
  const R = rng(7), rows = 8, ph = h / rows;
  for (let r = 0; r < rows; r++) {
    let x = -R() * w * 0.4;
    while (x < w) {
      const len = w * (0.32 + R() * 0.3);
      g.fillStyle = `hsl(${26 + R() * 4},${44 + R() * 6}%,${36 + R() * 6}%)`;
      g.fillRect(x, r * ph, len, ph);
      g.fillStyle = 'rgba(35,18,6,.6)'; g.fillRect(x, r * ph, 1.5, ph);
      x += len;
    }
    for (let k = 0; k < 26; k++) {
      g.strokeStyle = `rgba(${R() < 0.5 ? '60,30,10' : '255,220,170'},${0.04 + R() * 0.08})`;
      g.lineWidth = 0.6 + R();
      const y = r * ph + 3 + R() * (ph - 6), x0 = R() * w, l = 40 + R() * 200;
      g.beginPath(); g.moveTo(x0, y); g.bezierCurveTo(x0 + l / 3, y + R() * 4 - 2, x0 + (2 * l) / 3, y + R() * 4 - 2, x0 + l, y); g.stroke();
    }
    g.fillStyle = 'rgba(35,18,6,.55)'; g.fillRect(0, r * ph, w, 1.5);
  }
}, rx, ry);

const tileTex = (rx, ry) => tex(256, 256, (g, w) => {
  const R = rng(3); g.fillStyle = '#8f8a80'; g.fillRect(0, 0, w, w);
  for (let j = 0; j < 2; j++) for (let i = 0; i < 2; i++) {
    g.fillStyle = `hsl(40,${8 + R() * 6}%,${80 + R() * 6}%)`;
    g.fillRect(i * 128 + 2, j * 128 + 2, 124, 124);
    for (let k = 0; k < 40; k++) { g.fillStyle = `rgba(120,110,95,${R() * 0.07})`; g.fillRect(i * 128 + R() * 120, j * 128 + R() * 120, 3 + R() * 14, 2 + R() * 8); }
  }
}, rx, ry);

const rugTex = (c1, c2, c3) => tex(256, 256, (g, w) => {
  g.fillStyle = c1; g.fillRect(0, 0, w, w);
  g.strokeStyle = c2; g.lineWidth = 10; g.strokeRect(14, 14, w - 28, w - 28);
  g.strokeStyle = c3; g.lineWidth = 3; g.strokeRect(30, 30, w - 60, w - 60);
  const R = rng(11);
  for (let k = 0; k < 2500; k++) { g.fillStyle = `rgba(${R() < 0.5 ? '0,0,0' : '255,255,255'},.05)`; g.fillRect(R() * w, R() * w, 2, 2); }
  g.fillStyle = c3;
  for (let i = 0; i < 5; i++) for (let j = 0; j < 5; j++) { g.save(); g.translate(64 + i * 32, 64 + j * 32); g.rotate(Math.PI / 4); g.fillRect(-5, -5, 10, 10); g.restore(); }
});

const doorsTex = (base, line, n) => tex(256, 256, (g, w) => {
  g.fillStyle = base; g.fillRect(0, 0, w, w);
  g.strokeStyle = line; g.lineWidth = 3; g.strokeRect(2, 2, w - 4, w - 4);
  g.strokeStyle = 'rgba(0,0,0,.12)'; g.lineWidth = 5; g.strokeRect(22, 22, w - 44, w - 44);
  g.fillStyle = '#b9b9b9'; g.fillRect(w - 20, w / 2 - 22, 5, 44);
}, n, 1);

const artTex = (seed) => tex(128, 128, (g, w) => {
  const R = rng(seed); g.fillStyle = `hsl(${R() * 360},30%,85%)`; g.fillRect(0, 0, w, w);
  for (let k = 0; k < 7; k++) {
    g.fillStyle = `hsla(${R() * 360},${50 + R() * 30}%,${40 + R() * 30}%,.8)`;
    g.beginPath(); g.arc(R() * w, R() * w, 10 + R() * 34, 0, 7); g.fill();
  }
});

// One shadow map serves the nearest ceiling fixture. Fade out before moving the light.
export function indoorLighting(scene, fixtures, mobile) {
  if (mobile) return () => {};
  const key = new THREE.SpotLight(0xffebcb, 0, 6.4, 1.11, 0.58, 1.6);
  key.castShadow = true;
  key.shadow.mapSize.set(768, 768);
  key.shadow.camera.near = 0.18;
  key.shadow.bias = -0.00025;
  key.shadow.normalBias = 0.03;
  scene.add(key, key.target);
  let current;
  return (cat, dt) => {
    let nearest = current, best = Infinity;
    for (const lamp of fixtures) {
      const d = (cat.x - lamp[0]) ** 2 + (cat.z - lamp[1]) ** 2;
      const score = d - (current === lamp ? 1 : 0);
      if (score < best) { best = score; nearest = lamp; }
    }
    if (nearest !== current) {
      key.intensity = Math.max(0, key.intensity - dt * 20);
      if (key.intensity > 0) return;
      current = nearest;
      key.position.set(current[0], WALL_H - .17, current[1]);
      key.target.position.set(current[0], 0, current[1]);
    }
    key.intensity = Math.min(2.3, key.intensity + dt * 12);
  };
}

// ───────────── 家の構築 ─────────────

export function buildWorld(scene, mobile = false) {
  boxes.length = 0; camBoxes.length = 0; slots.length = 0; texJobs.length = 0;
  let parent = scene;
  const loungeShadows = new Set();
  /** 3Dモデルに差し替える家具。fn は読み込み前・失敗時に表示する簡易版を作る */
  const piece = (id, box, rot, fn) => {
    const first = boxes.length;
    const g = new THREE.Group(); scene.add(g); parent = g; fn(); parent = scene;
    if (id.startsWith('lounge-')) {
      for (let i = first; i < boxes.length; i++) loungeShadows.add(boxes[i]);
    }
    for (const b of (Array.isArray(box[0]) ? box : [box])) slots.push({ id, box: b, rot, fallback: g });
  };
  /** 実写テクスチャ（読み込めたら差し替える） */
  const photoTex = (mat, name, rx, ry, withColor) => {
    const job = (suffix, apply, srgb) => texJobs.push({ url: `assets/textures/${name}/${name}_${suffix}_1k.jpg`, apply: (t) => {
      t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rx, ry); t.anisotropy = mobile ? 2 : 8; if (srgb) t.colorSpace = THREE.SRGBColorSpace;
      apply(t); mat.needsUpdate = true; } });
    if (withColor) job('diff', (t) => { mat.map = t; mat.color.set(0xffffff); }, true);
    job('nor_gl', (t) => { mat.normalMap = t; const k = withColor ? 1 : 0.35; mat.normalScale = new THREE.Vector2(k, k); });
    job('arm', (t) => { mat.roughnessMap = t; mat.aoMap = t; mat.roughness = 1; });
  };
  /** 箱の面に、大きさによらず同じ縮尺で模様がのるようにUVを振り直す */
  const worldUV = (m) => {
    const g = m.geometry, P = g.attributes.position, N = g.attributes.normal, U = g.attributes.uv;
    for (let k = 0; k < P.count; k++) {
      const x = P.getX(k) + m.position.x, y = P.getY(k) + m.position.y, z = P.getZ(k) + m.position.z;
      if (Math.abs(N.getX(k)) > 0.5) U.setXY(k, z / 2, y / 2); else if (Math.abs(N.getZ(k)) > 0.5) U.setXY(k, x / 2, y / 2); else U.setXY(k, x / 2, z / 2);
    }
    return m;
  };
  const std = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.85, ...o });
  const M = {
    wall: std(0xefe6d6, { roughness: 0.95 }), base: std(0xfbfaf6, { roughness: 0.6 }),
    ceil: std(0xf7f4ee, { roughness: 1 }),
    wood: std(0x8a5a36, { roughness: 0.55 }), woodDark: std(0x4a2e1c, { roughness: 0.6 }), woodLight: std(0xc9a373, { roughness: 0.6 }),
    white: std(0xf2f2ef, { roughness: 0.5 }), sofa: std(0x4f6d8a, { roughness: 1 }), sofa2: std(0x9b5a45, { roughness: 1 }),
    cushion: std(0xd9b36a, { roughness: 1 }), linen: std(0xe9e4da, { roughness: 1 }), duvet: std(0x6f8fb0, { roughness: 1 }),
    metal: std(0xc4c8cc, { roughness: 0.28, metalness: 0.9 }), black: std(0x121214, { roughness: 0.35 }),
    stone: std(0x2f3033, { roughness: 0.22, metalness: 0.1 }), cabinet: std(0xe6e1d6, { roughness: 0.5 }),
    leaf: std(0x3f7d3a, { roughness: 0.8 }), pot: std(0xb5653c, { roughness: 0.9 }), card: std(0xb58e5f, { roughness: 1 }),
    carpet: std(0xb9a58a, { roughness: 1 }), rope: std(0xcdb890, { roughness: 1 }), wicker: std(0xa98458, { roughness: 1 }),
    lamp: std(0xfff3d6, { emissive: 0xffe2a8, emissiveIntensity: 2.2 }), glass: std(0x0b1220, { roughness: 0.08, metalness: 0.6, emissive: 0x0a1626 }),
    red: std(0xb5403a), steelDark: std(0x55585c, { roughness: 0.4, metalness: 0.8 }),
  };

  const weaveN = normalFrom(weaveTex(7), 2.2);
  for (const k of ['sofa', 'sofa2', 'cushion', 'linen', 'duvet', 'carpet']) { M[k].normalMap = weaveN; M[k].normalScale = new THREE.Vector2(0.55, 0.55); }
  const col = (x0, z0, x1, z1, y0, y1, table = false) => boxes.push({ x0, z0, x1, z1, y0, y1, table, sight: y0 < 0.4 && y1 > 1.4 });
  function B(x0, z0, x1, z1, y0, y1, mat, o = {}) {
    const w = x1 - x0, h = y1 - y0, d = z1 - z0;
    const geo = o.r ? new RoundedBoxGeometry(w, h, d, 3, Math.min(o.r, w / 2.01, h / 2.01, d / 2.01)) : new THREE.BoxGeometry(w, h, d);
    const m = new THREE.Mesh(geo, mat);
    m.position.set((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
    m.castShadow = o.cast !== false; m.receiveShadow = true;
    parent.add(m);
    if (o.col !== false) col(x0, z0, x1, z1, y0, y1, o.table);
    return m;
  }
  const V = (x0, z0, x1, z1, y0, y1, mat, o = {}) => B(x0, z0, x1, z1, y0, y1, mat, { ...o, col: false });
  function cyl(x, z, r, y0, y1, mat, r2 = r, cast = true) {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(r2, r, y1 - y0, 20), mat);
    m.position.set(x, (y0 + y1) / 2, z); m.castShadow = cast; m.receiveShadow = true; parent.add(m); return m;
  }
  function plane(x0, z0, x1, z1, y, mat) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(x1 - x0, z1 - z0), mat);
    m.rotation.x = -Math.PI / 2; m.position.set((x0 + x1) / 2, y, (z0 + z1) / 2); m.receiveShadow = true; parent.add(m); return m;
  }
  /** 壁に貼る板（axis: 'x'なら±x向き） */
  function panel(x, y, z, w, h, facing, mat) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
    m.position.set(x, y, z);
    m.rotation.y = { '+x': Math.PI / 2, '-x': -Math.PI / 2, '+z': 0, '-z': Math.PI }[facing];
    parent.add(m); return m;
  }
  function legs(x0, z0, x1, z1, h, t, mat) {
    for (const [x, z] of [[x0, z0], [x1 - t, z0], [x0, z1 - t], [x1 - t, z1 - t]]) V(x, z, x + t, z + t, 0, h, mat);
  }

  // 床・天井
  const floorMat = (t, rough, ns) => std(0xffffff, { map: t, normalMap: normalFrom(t, 2.5), normalScale: new THREE.Vector2(ns, ns), roughness: rough });
  const woodF = floorMat(woodTex(10, 7), 0.5, 0.5), tileA = floorMat(tileTex(9.9, 7.9), 0.32, 0.8), tileB = floorMat(tileTex(4.9, 3.9), 0.32, 0.8);
  plane(-10, -7, 10, 7, 0, woodF); plane(0.1, -7, 10, 0.9, 0.003, tileA); plane(5.1, 3.1, 10, 7, 0.003, tileB);
  woodF.userData.polishedFloor = true;
  photoTex(woodF, 'laminate_floor_02', 12, 8.4, true); photoTex(tileA, 'floor_tiles_06', 6.6, 5.27, true); photoTex(tileB, 'floor_tiles_06', 3.27, 2.6, true);
  photoTex(M.wall, 'painted_plaster_wall', 1, 1, false);
  V(-10.2, -7.2, 10.2, 7.2, WALL_H, WALL_H + 0.15, M.ceil);          // 天井（日光をさえぎる）

  // 壁
  const wall = (x0, z0, x1, z1) => {
    worldUV(B(x0, z0, x1, z1, 0, WALL_H, M.wall));
    V(x0 - 0.012, z0 - 0.012, x1 + 0.012, z1 + 0.012, 0, 0.09, M.base, { cast: false });
  };
  const lintel = (x0, z0, x1, z1) => {
    worldUV(B(x0, z0, x1, z1, 2.08, WALL_H, M.wall));
    const horiz = x1 - x0 > z1 - z0, e = 0.03;
    // 枠の内側の面は壁の端より少し出す（同じ位置に重ねると、ちらつく）
    const t = 0.014;
    if (horiz) { V(x0 - 0.05, z0 - e, x0 + t, z1 + e, 0, 2.08 - t, M.base); V(x1 - t, z0 - e, x1 + 0.05, z1 + e, 0, 2.08 - t, M.base); V(x0 - 0.05, z0 - e, x1 + 0.05, z1 + e, 2.08 - t, 2.14, M.base); }
    else { V(x0 - e, z0 - 0.05, x1 + e, z0 + t, 0, 2.08 - t, M.base); V(x0 - e, z1 - t, x1 + e, z1 + 0.05, 0, 2.08 - t, M.base); V(x0 - e, z0 - 0.05, x1 + e, z1 + 0.05, 2.08 - t, 2.14, M.base); }
  };
  // 外壁（窓は本当に開いていて、日光が差し込む）
  const glass = std(0xcfe6ff, { transparent: true, opacity: 0.1, roughness: 0.03, depthWrite: false });
  const outer = (alongX, a0, a1, c0, c1, wins) => {
    const P = (u0, u1, y0, y1, mat, o) => worldUV(alongX ? V(u0, c0, u1, c1, y0, y1, mat, o) : V(c0, u0, c1, u1, y0, y1, mat, o));
    let u = a0;
    for (const [c, w] of wins) {
      const w0 = c - w / 2, w1 = c + w / 2;
      P(u, w0, 0, WALL_H, M.wall); P(w0, w1, 0, 0.9, M.wall); P(w0, w1, 2.1, WALL_H, M.wall);
      for (const [f0, f1, y0, y1] of [[w0, w0 + 0.05, 0.9, 2.1], [w1 - 0.05, w1, 0.9, 2.1], [w0, w1, 2.05, 2.1], [w0, w1, 0.9, 0.95], [c - 0.02, c + 0.02, 0.95, 2.05], [w0, w1, 1.48, 1.52]]) P(f0, f1, y0, y1, M.base, { cast: true });
      const mid = (c0 + c1) / 2, s0 = Math.min(mid, mid + (c0 + c1 > 0 ? -1 : 1) * 0.16);   // 室内側に張り出す窓台
      if (alongX) V(w0 - 0.05, s0, w1 + 0.05, s0 + 0.16, 0.86, 0.9, M.base, { cast: false }); else V(s0, w0 - 0.05, s0 + 0.16, w1 + 0.05, 0.86, 0.9, M.base, { cast: false });
      const gm = new THREE.Mesh(new THREE.PlaneGeometry(w, 1.2), glass); gm.position.set(alongX ? c : mid, 1.5, alongX ? mid : c); if (!alongX) gm.rotation.y = Math.PI / 2; gm.material.side = THREE.DoubleSide; parent.add(gm);
      u = w1;
    }
    P(u, a1, 0, WALL_H, M.wall);
    if (alongX) { col(a0, c0, a1, c1, 0, WALL_H); V(a0, c0 - 0.012, a1, c1 + 0.012, 0, 0.09, M.base, { cast: false }); }
    else { col(c0, a0, c1, a1, 0, WALL_H); V(c0 - 0.012, a0, c1 + 0.012, a1, 0, 0.09, M.base, { cast: false }); }
  };
  outer(true, -10.2, 10.2, -7.2, -7, [[-3, 1.8]]);
  outer(true, -10.2, 10.2, 7, 7.2, [[-6, 1.8], [1.3, 1.6], [7.5, 1.2]]);
  outer(false, -7, 7, -10.2, -10, [[-1.2, 2.2]]);
  outer(false, -7, 7, 10, 10.2, [[-3.5, 2.2]]);
  // リビング｜キッチン (x=0)
  wall(-0.1, -7, 0.1, -4.2); wall(-0.1, -1.2, 0.1, 0.9); lintel(-0.1, -4.2, 0.1, -1.2);
  // リビング・キッチン｜廊下 (z=1)
  wall(-10, 0.9, -6, 1.1); lintel(-6, 0.9, -4.6, 1.1); wall(-4.6, 0.9, 4.6, 1.1); lintel(4.6, 0.9, 6, 1.1); wall(6, 0.9, 10, 1.1);
  // 廊下｜個室 (z=3)
  wall(-10, 2.9, -7, 3.1); lintel(-7, 2.9, -5.7, 3.1); wall(-5.7, 2.9, 1, 3.1); lintel(1, 2.9, 2.3, 3.1);
  wall(2.3, 2.9, 7, 3.1); lintel(7, 2.9, 8.3, 3.1); wall(8.3, 2.9, 10, 3.1);
  wall(-2.1, 3.1, -1.9, 7); wall(4.9, 3.1, 5.1, 7);

  // 窓・絵・照明器具
  // 屋外：庭の全天球写真（読み込むまでは空色のグラデーション）
  {
    const c = document.createElement('canvas'); c.width = 4; c.height = 256;
    const g = c.getContext('2d'), gr = g.createLinearGradient(0, 0, 0, 256);
    gr.addColorStop(0, '#2f6fc4'); gr.addColorStop(0.45, '#8fc0f0'); gr.addColorStop(0.5, '#e6f1fb'); gr.addColorStop(0.51, '#7fa85c'); gr.addColorStop(1, '#5f8f46');
    g.fillStyle = gr; g.fillRect(0, 0, 4, 256);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
    const mat = new THREE.MeshBasicMaterial({ map: t, side: THREE.BackSide, toneMapped: false });
    const sky = new THREE.Mesh(new THREE.SphereGeometry(55, 48, 24), mat);
    sky.position.y = 1.6; sky.scale.x = -1; sky.rotation.y = 2.2; parent.add(sky);
    texJobs.push({ url: 'assets/sky/suburban_garden.jpg', apply: (tx) => { tx.colorSpace = THREE.SRGBColorSpace; mat.map = tx; mat.color.setScalar(1.6); mat.needsUpdate = true; } });
  }
  // 窓からの空の明かり（補助光）
  for (const [x, z] of (mobile ? [[-8.7, -1.2], [8.7, -3.5]] : [[-8.7, -1.2], [8.7, -3.5], [-6, 5.9], [1.3, 5.9]])) { const pl = new THREE.PointLight(0xcaddff, 3.9, 7.5, 1.7); pl.position.set(x, 1.6, z); parent.add(pl); }
  // 通信に失敗した場合は手続き生成の絵とラグを残す。
  function decor(name, material) {
    texJobs.push({ url: `assets/textures/${name}.jpg`, apply(t) {
      t.colorSpace = THREE.SRGBColorSpace;
      t.anisotropy = 4;
      material.map.dispose();
      material.map = t;
      material.needsUpdate = true;
    } });
  }
  function art(x, y, z, facing, w, h, seed, print) {
    const mat = std(0xffffff, { map: artTex(seed), roughness: 0.85 });
    if (print) decor(print, mat);
    const picture = panel(x, y, z, w, h, facing, mat);
    if (!print) return;
    picture.translateZ(0.035);
    const frame = new THREE.Mesh(new THREE.BoxGeometry(w + 0.14, h + 0.14, 0.036), M.woodDark);
    frame.position.z = -0.022;
    const backing = new THREE.Mesh(new THREE.PlaneGeometry(w + 0.09, h + 0.09), M.linen);
    backing.position.z = -0.002;
    picture.add(frame, backing);
  }
  art(-2.5, 1.6, 1.105, '+z', 0.92, 0.69, 5, 'sunset-print'); art(3, 1.6, 1.105, '+z', 0.6, 0.8, 9, 'plum-print');
  art(-7.83, 1.70, 0.895, '-z', 0.71, 0.94, 11, 'plum-print');
  art(-2.00, 1.6, 0.895, '-z', 1.04, 0.78, 21, 'sunset-print');
  art(-9.995, 2.0, 5, '+x', 0.72, 0.54, 33, 'sunset-print'); art(-1.895, 1.6, 5, '+x', 0.6, 0.8, 41, 'plum-print'); art(0.105, 1.7, -5.6, '+x', 0.51, 0.68, 51, 'plum-print');
  const lights = [[-5, -3], [5, -3], [-5, 2], [5, 2], [-6, 5], [1.5, 5], [7.5, 5]];
  for (const [x, z] of lights) cyl(x, z, 0.24, WALL_H - 0.06, WALL_H, M.lamp, 0.24, false);
  for (const [x, z, i] of [[-5, -3, 9], [5, -3, 9], [-6, 5, 6], [1.5, 5, 6]]) {
    const pl = new THREE.PointLight(0xffe4c6, i * (mobile ? .3 : .19), 9, 1.6); pl.position.set(x, 2.35, z); parent.add(pl);
  }

  // ── リビング ──
  const rug = std(0xffffff, { map: rugTex('#7a3b35', '#d8c39a', '#e9dcc0'), roughness: 1, normalMap: weaveN });
  decor('lounge-rug', rug);
  const { windowDress } = dressLounge(scene, { M, V, std, plane, weaveN, tex });
  plane(-8.21, -5.53, -3.79, -2.35, 0.006, rug);
  piece('lounge-console', [-7.2, -6.98, -4.8, -6.5, 0, 0.5], -Math.PI / 2, () => {
    B(-7.2, -6.98, -4.8, -6.5, 0, 0.5, M.woodDark);
  });
  piece('lounge-plant', [-7.26, -6.96, -6.72, -6.45, 0.5, 1.16], 0, () => {});
  V(-6.2, -6.82, -5.8, -6.66, 0.5, 0.56, M.black);
  B(-6.75, -6.78, -5.25, -6.71, 0.56, 1.42, M.black);                               // テレビ
  props.tv = panel(-6, 0.99, -6.705, 1.42, 0.78, '+z', M.glass.clone());
  piece('lounge-sofa', [-7.25, -2.45, -4.75, -1.38, 0, 0.98], -Math.PI / 2, () => {
    V(-7.2, -2.4, -4.8, -1.4, 0.12, 0.34, M.sofa, { r: 0.05 });                       // ソファ
    V(-6.93, -2.38, -6.02, -1.68, 0.33, 0.5, M.sofa, { r: 0.07 }); V(-5.98, -2.38, -5.07, -1.68, 0.33, 0.5, M.sofa, { r: 0.07 });
    col(-7.2, -2.4, -4.8, -1.4, 0.12, 0.5);
    B(-7.2, -1.7, -4.8, -1.4, 0.34, 0.92, M.sofa, { r: 0.09 });
    B(-7.2, -2.4, -6.95, -1.7, 0.34, 0.64, M.sofa, { r: 0.08 }); B(-5.05, -2.4, -4.8, -1.7, 0.34, 0.64, M.sofa, { r: 0.08 });
    V(-6.7, -1.95, -6.3, -1.72, 0.5, 0.86, M.cushion, { r: 0.09 });
    legs(-7.15, -2.35, -4.85, -1.45, 0.12, 0.07, M.woodDark);
  });
  piece('lounge-table', [-6.6, -4.45, -5.4, -3.65, 0, 0.41], Math.PI / 2, () => {
    B(-6.6, -4.45, -5.4, -3.65, 0.36, 0.41, M.wood, { table: true, r: 0.015 });                    // ローテーブル
    legs(-6.55, -4.4, -5.45, -3.7, 0.36, 0.06, M.woodDark);
  });
  // ローテーブルの茶器と本。移動やジャンプの当たり判定には含めない。
  piece('lounge-tea', [-5.90, -4.18, -5.49, -3.80, 0.41, 0.65], Math.PI / 2, () => {
    const glaze = std(0x336467, { roughness: 0.26 });
    cyl(-5.75, -4, 0.085, 0.41, 0.419, M.woodLight);
    cyl(-5.75, -4, 0.042, 0.419, 0.522, glaze, 0.052);
    cyl(-5.75, -4, 0.046, 0.522, 0.523, std(0x4d2715, { roughness: 0.12 }));
    const handle = new THREE.Mesh(new THREE.TorusGeometry(0.03, 0.007, 8, 18), glaze);
    handle.position.set(-5.7, 0.47, -4);
    parent.add(handle);
  });
  piece('lounge-books', [-6.51, -4.17, -6.18, -3.88, 0.41, 0.765], Math.PI / 2, () => {
    const book = (y, cover, angle) => {
      const binding = V(-6.38, -4.22, -6.16, -3.93, y, y + 0.034, cover, { r: 0.004 });
      const pages = V(-6.376, -4.221, -6.159, -3.929, y + 0.004, y + 0.03, M.linen);
      binding.rotation.y = pages.rotation.y = angle;
    };
    book(0.41, M.sofa, 0.12);
    book(0.444, M.sofa2, -0.09);
  });
  // 棚板・本・背表紙の箔をまとめ、棚ごとに1回で描画する。
  function bookcase(x, z, facing, seed) {
    col(x - 0.19, z - 1, x + 0.19, z + 1, 0, 1.9);
    const random = rng(seed), pieces = [];
    const wood = 0x825036, gilt = 0xd5b679;
    const colors = [0x8d4537, 0xce9b52, 0x3a5956, 0x405670, 0xbab097, 0x663337, 0x524039, 0xdbceb1];
    const cover = () => colors[Math.floor(random() * colors.length)];
    function block(depth, height, width, offset, y, u, color) {
      const matrix = new THREE.Matrix4().makeScale(depth, height, width);
      matrix.setPosition(offset * facing, y + height / 2, u);
      pieces.push({ matrix, color });
    }
    block(0.02, 1.9, 2, -0.18, 0, 0, 0x40281d);
    for (const u of [-0.98, 0, 0.98]) block(0.38, 1.9, 0.04, 0, 0, u, wood);
    for (let row = 0; row <= 5; row++) {
      block(0.38, 0.04, 2, 0, row * 0.372, 0, wood);
      if (row === 5) break;
      const floor = 0.04 + row * 0.372;
      for (const u of [-0.96, 0.02]) {
        const stack = random() < 0.45;
        const end = u + (stack ? 0.60 : 0.94);
        for (let i = u; i + 0.07 < end;) {
          const w = 0.033 + random() * 0.036, h = 0.21 + random() * 0.106;
          const front = 0.10 + random() * 0.06;
          block(0.24, h, w, front - 0.12, floor, i + w / 2, cover());
          block(0.003, 0.006, w * 0.8, front, floor + h * 0.79, i + w / 2, gilt);
          i += w + 0.003;
        }
        if (stack) for (let i = 0; i < 4; i++) {
          block(0.23, 0.044, 0.275, 0, floor + i * 0.045, u + 0.77 + random() * 0.02, cover());
        }
      }
    }
    const shelf = new THREE.InstancedMesh(new THREE.BoxGeometry(), std(0xffffff), pieces.length);
    pieces.forEach(({ matrix, color }, i) => {
      shelf.setMatrixAt(i, matrix);
      shelf.setColorAt(i, new THREE.Color(color));
    });
    shelf.position.set(x, 0, z);
    shelf.castShadow = shelf.receiveShadow = true;
    parent.add(shelf);
  }
  bookcase(-9.79, -5.3, 1, 4);
  piece('lounge-chair', [-9.55, -3.62, -8.55, -2.68, 0, 1.0], 0, () => {
    V(-9.5, -3.6, -8.6, -2.7, 0.12, 0.44, M.sofa2, { r: 0.08 }); col(-9.5, -3.6, -8.6, -2.7, 0.12, 0.44);   // 一人掛け
    B(-9.5, -3.6, -9.28, -2.7, 0.3, 0.9, M.sofa2, { r: 0.08 });
    B(-9.3, -3.6, -8.6, -3.42, 0.3, 0.62, M.sofa2, { r: 0.07 }); B(-9.3, -2.88, -8.6, -2.7, 0.3, 0.62, M.sofa2, { r: 0.07 });
  });
  // 観葉植物
  const plant = (x, z, s = 1, id = 'potted_plant_02') => piece(id, [x - 0.42 * s, z - 0.4 * s, x + 0.42 * s, z + 0.4 * s, 0, 1.0 * s], 0, () => {
    cyl(x, z, 0.17 * s, 0, 0.4 * s, M.pot, 0.23 * s); col(x - 0.2 * s, z - 0.2 * s, x + 0.2 * s, z + 0.2 * s, 0, 0.42 * s);
    cyl(x, z, 0.025, 0.4 * s, 1.0 * s, M.woodDark);
    camBoxes.push({ x0: x - 0.4 * s, x1: x + 0.4 * s, z0: z - 0.4 * s, z1: z + 0.4 * s });
    const R = rng(Math.round(x * 31 + z * 17));
    for (let i = 0; i < 9; i++) {
      const l = new THREE.Mesh(new THREE.SphereGeometry(1, 10, 8), M.leaf);
      const a = R() * 6.28, rr = 0.1 + R() * 0.22;
      l.position.set(x + Math.cos(a) * rr * s, (0.75 + R() * 0.7) * s, z + Math.sin(a) * rr * s);
      l.scale.set((0.1 + R() * 0.1) * s, (0.2 + R() * 0.14) * s, (0.1 + R() * 0.1) * s);
      l.rotation.set(R() - 0.5, R() * 3, R() - 0.5); l.castShadow = true; parent.add(l);
    }
  });
  plant(-0.7, -6.4, 1.2, 'lounge-plant'); plant(-9.5, 6.55, 0.9); plant(4.4, 3.6, 1.0);
  // フロアランプ
  piece('lounge-lamp', [-4.63, -1.93, -3.97, -1.27, 0, 1.72], 0, () => {
    cyl(-4.3, -1.6, 0.16, 0, 0.03, M.steelDark); cyl(-4.3, -1.6, 0.015, 0.03, 1.5, M.steelDark);
    cyl(-4.3, -1.6, 0.2, 1.42, 1.72, M.lamp, 0.13, false); col(-4.36, -1.66, -4.24, -1.54, 0, 1.5);
  });
  {
    const fl = new THREE.PointLight(0xffbd75, 2.1, 5, 1.8);
    fl.position.set(-4.3, 1.3, -1.9);
    parent.add(fl);
  }
  // キャットタワー
  piece('lounge-bed', [-9.86, 0.12, -9.22, 0.76, 1.525, 1.67], 0, () => {});
  B(-9.85, -0.4, -8.75, 0.75, 0, 0.06, M.carpet, { r: 0.022 });
  for (const [x, z, h] of [[-9.5, 0.4, 1.5], [-9.05, 0.45, 1.0], [-9.5, -0.1, 0.5]]) { cyl(x, z, 0.06, 0.06, h, M.rope); col(x - 0.06, z - 0.06, x + 0.06, z + 0.06, 0, h); }
  B(-9.85, -0.4, -9.2, 0.2, 0.5, 0.55, M.carpet, { r: 0.02 });
  B(-9.35, 0.15, -8.75, 0.75, 1.0, 1.05, M.carpet, { r: 0.02 });
  B(-9.88, 0.1, -9.2, 0.78, 1.5, 1.56, M.carpet, { r: 0.02 });

  // ── キッチン・ダイニング ──
  piece('kitchen-fridge', [0.5, -6.98, 1.4, -6.17, 0, 1.85], -Math.PI / 2, () => {     // 冷蔵庫
    B(0.5, -6.98, 1.4, -6.2, 0, 1.85, M.white, { r: 0.03 });
    V(0.5, -6.21, 1.4, -6.196, 0.68, 0.69, M.black);
    V(0.6, -6.2, 0.625, -6.17, 0.85, 1.5, M.steelDark); V(0.6, -6.2, 1.3, -6.17, 0.58, 0.6, M.steelDark);
  });
  const cabM = shaker(std, '#dcd6c8', 14);
  fitDoors(V(1.5, -6.98, 9.98, -6.32, 0, 0.86, cabM), 14); V(1.5, -6.98, 9.98, -6.28, 0.86, 0.9, M.stone); col(1.5, -6.98, 9.98, -6.28, 0, 0.9);
  fitDoors(B(1.5, -6.98, 9.98, -6.62, 1.5, 2.25, cabM), 14);
  V(3.6, -6.9, 4.4, -6.36, 0.9, 0.912, M.black);                                    // コンロ
  for (const [x, z] of [[3.8, -6.75], [4.2, -6.75], [3.8, -6.5], [4.2, -6.5]]) cyl(x, z, 0.08, 0.912, 0.918, M.steelDark, 0.08, false);
  V(6, -6.85, 6.9, -6.4, 0.895, 0.905, M.metal);                                    // シンク
  cyl(6.45, -6.86, 0.014, 0.9, 1.2, M.metal);
  props.pan = cyl(8.2, -6.6, 0.11, 0.9, 1.12, M.red);                                           // 鍋
  cyl(9.3, -6.6, 0.08, 0.9, 1.2, M.white);
  fitDoors(V(5, -4.4, 7, -3.5, 0, 0.86, shaker(std, '#5a6462', 3)), 3);   // アイランド
  V(4.95, -4.45, 7.05, -3.45, 0.86, 0.9, M.woodLight, { r: 0.012 }); col(4.95, -4.45, 7.05, -3.45, 0, 0.9);
  cyl(6, -3.95, 0.16, 0.9, 0.97, M.wicker, 0.2);
  props.fruit = [];
  for (const [dx, dz, c] of [[0, 0, 0xd8472b], [0.08, 0.05, 0xe8a530], [-0.07, 0.06, 0x7fae3a]]) {
    const f = new THREE.Mesh(new THREE.SphereGeometry(0.055, 12, 10), std(c, { roughness: 0.5 })); f.position.set(6 + dx, 1.0, -3.95 + dz); f.castShadow = true; parent.add(f); props.fruit.push(f);
  }
  piece('WoodenTable_01', [2.2, -2.05, 4.4, -1.15, 0, 0.75], 0, () => {                // ダイニングテーブル
    B(2.2, -2.05, 4.4, -1.15, 0.7, 0.75, M.wood, { table: true, r: 0.015 }); legs(2.28, -1.97, 4.32, -1.23, 0.7, 0.08, M.wood);
  });
  const chair = (x, z, back) => piece('kitchen-chair', [x - 0.27, z - 0.26, x + 0.27, z + 0.26, 0, 0.88], back * Math.PI / 2, () => {   // back: 背もたれが+z側なら1、-z側なら-1
    B(x - 0.21, z - 0.21, x + 0.21, z + 0.21, 0.4, 0.45, M.woodLight, { r: 0.012 });
    legs(x - 0.2, z - 0.2, x + 0.2, z + 0.2, 0.4, 0.04, M.woodLight);
    const bz = z + back * 0.19;
    B(x - 0.21, bz - 0.02, x + 0.21, bz + 0.02, 0.6, 0.88, M.woodLight, { r: 0.012 });
    V(x - 0.2, bz - 0.02, x - 0.16, bz + 0.02, 0.45, 0.6, M.woodLight); V(x + 0.16, bz - 0.02, x + 0.2, bz + 0.02, 0.45, 0.6, M.woodLight);
  });
  chair(2.8, -2.42, -1); chair(3.8, -2.42, -1); chair(2.8, -0.78, 1); chair(3.8, -0.78, 1);
  props.vase = cyl(3.3, -1.6, 0.09, 0.75, 0.95, std(0x9fc4d8, { roughness: 0.1, transparent: true, opacity: 0.7 }), 0.06);   // 花瓶
  cyl(8.9, 0.2, 0.46, 0, 0.1, std(0x6b4a38, { roughness: 1 }), 0.4);                // 犬のベッド
  cyl(8.9, 0.2, 0.33, 0.06, 0.12, M.cushion, 0.33);
  cyl(9.55, -1.3, 0.1, 0, 0.06, M.metal, 0.085); cyl(9.55, -1.0, 0.1, 0, 0.06, M.metal, 0.085);   // えさ皿
  cyl(0.55, 0.5, 0.16, 0, 0.5, std(0x9a9c9b, { roughness: 0.42, metalness: 0.4 }), 0.18); col(0.38, 0.33, 0.72, 0.67, 0, 0.5);           // ゴミ箱

  // ── 廊下 ──
  fitDoors(B(9.5, 1.3, 9.98, 2.7, 0, 0.9, shaker(std, '#b48d60', 2)), 2, 'x');   // 下駄箱
  piece('ClassicConsole_01', [-0.75, 2.4, 0.75, 2.9, 0, 0.86], Math.PI, () => {                                  // コンソール
    B(-0.7, 2.43, 0.7, 2.88, 0.8, 0.86, M.woodDark, { table: true }); legs(-0.68, 2.45, 0.68, 2.86, 0.8, 0.04, M.woodDark);
  });
  props.jar = cyl(-0.3, 2.66, 0.06, 0.86, 1.1, M.pot, 0.035);
  V(-9.99, 1.45, -9.95, 2.55, 0, 2.05, std(0x6b4630, { roughness: 0.5 }), { cast: false });                     // 玄関ドア
  cyl(-9.93, 2.4, 0.02, 1.0, 1.04, M.metal);

  // ── 寝室 ──
  piece('bedroom-bed', [-9.98, 4.12, -7.68, 5.88, 0, 1.05], 0, () => {
  V(-9.75, 4.2, -7.7, 5.8, 0.2, 0.32, M.woodLight); V(-9.72, 4.23, -7.72, 5.77, 0.32, 0.55, M.linen, { r: 0.07 });   // ベッド
  V(-8.9, 4.19, -7.69, 5.81, 0.46, 0.6, M.duvet, { r: 0.06 });
  V(-9.62, 4.35, -9.12, 4.95, 0.53, 0.66, M.white, { r: 0.06 }); V(-9.62, 5.05, -9.12, 5.65, 0.53, 0.66, M.white, { r: 0.06 });
  col(-9.75, 4.2, -7.7, 5.8, 0.2, 0.58);
  B(-9.98, 4.15, -9.75, 5.85, 0, 1.05, M.woodLight, { r: 0.02 });
  legs(-9.7, 4.25, -7.75, 5.75, 0.2, 0.08, M.woodDark);
  });
  piece('ClassicNightstand_01', [-9.98, 5.97, -9.48, 6.53, 0, 0.6], Math.PI / 2, () => { B(-9.98, 6.0, -9.5, 6.5, 0, 0.6, M.woodLight); });   // ナイトテーブル
  cyl(-9.74, 6.25, 0.07, 0.6, 0.66, M.steelDark); cyl(-9.74, 6.25, 0.012, 0.66, 0.85, M.steelDark); cyl(-9.74, 6.25, 0.12, 0.82, 1.0, M.lamp, 0.08, false);
  piece('bedroom-wardrobe', [-5.5, 6.38, -3.5, 6.98, 0, 2.05], Math.PI / 2, () => {      // 洋服ダンス
    fitDoors(B(-5.5, 6.4, -3.5, 6.98, 0, 2.05, shaker(std, '#cbbd9f', 3)), 3);
  });
  piece('drawer_cabinet', [-2.7, 3.9, -2.12, 5.3, 0, 1.9], -Math.PI / 2, () => { B(-2.7, 3.9, -2.12, 5.3, 0, 1.9, std(0xffffff, { map: doorsTex('#d9c7a6', '#a08a63', 1), roughness: 0.6 })); });    // 引き出し棚

  // ── 書斎 ──
  B(0.4, 6.3, 2.2, 6.97, 0.72, 0.76, M.woodLight, { table: true, r: 0.012 }); legs(0.44, 6.33, 2.16, 6.93, 0.72, 0.05, M.steelDark);   // 机
  V(1.25, 6.75, 1.35, 6.82, 0.76, 0.9, M.black); V(0.95, 6.78, 1.65, 6.81, 0.86, 1.28, M.black);
  panel(1.3, 1.07, 6.775, 0.66, 0.38, '-z', M.glass);
  props.keyboard = V(1.05, 6.45, 1.55, 6.6, 0.76, 0.775, M.black);
  props.tissue = V(-6.1, -4.38, -5.9, -4.27, 0.41, 0.48, std(0x7fb5c9, { roughness: 0.9 }));
  B(1.08, 5.55, 1.52, 5.99, 0.42, 0.48, M.black, { r: 0.02 }); cyl(1.3, 5.77, 0.03, 0.06, 0.42, M.steelDark); cyl(1.3, 5.77, 0.26, 0.02, 0.06, M.steelDark, 0.04);   // 椅子
  B(1.08, 5.52, 1.52, 5.57, 0.55, 1.0, M.black, { r: 0.02 });
  bookcase(4.69, 5.4, -1, 8);
  B(-1.75, 6.2, -1.15, 6.8, 0, 0.45, M.card); B(-1.68, 6.28, -1.25, 6.7, 0.45, 0.8, M.card); B(-1.05, 6.4, -0.55, 6.9, 0, 0.4, M.card);   // 段ボール

  // ── 洗面・物置 ──
  const washer = (z0) => {
    piece('laundry-washer', [9.16, z0 + 0.02, 9.95, z0 + 0.7, 0, 0.9], Math.PI, () => {
      B(9.2, z0, 9.97, z0 + 0.72, 0, 0.9, M.white, { r: 0.03 });
      washerFront(parent, { M, V, std }, z0 + 0.36);
      const window = new THREE.Mesh(new THREE.CircleGeometry(0.2, 24), M.glass); window.position.set(9.195, 0.46, z0 + 0.36); window.rotation.y = -Math.PI / 2; parent.add(window);
    });
    if (props.washer) return;
    props.washer = laundrySpin(); props.washer.position.set(9.172, 0.445, z0 + 0.36); parent.add(props.washer);   // 運転中だけ見える洗濯物
  };
  washer(4.9); washer(5.7);
  piece('steel_frame_shelves_01', [[5.14, 4.2, 5.56, 5.0, 0, 1.8], [5.14, 5.0, 5.56, 5.8, 0, 1.8], [5.14, 5.8, 5.56, 6.6, 0, 1.8]], Math.PI / 2, () => {
  V(5.15, 4.2, 5.55, 6.6, 0, 0.04, M.steelDark);                                    // スチールラック
  for (const y of [0.45, 0.9, 1.35, 1.8]) V(5.15, 4.2, 5.55, 6.6, y - 0.03, y, M.steelDark);
  for (const [x, z] of [[5.15, 4.2], [5.52, 4.2], [5.15, 6.57], [5.52, 6.57]]) V(x, z, x + 0.03, z + 0.03, 0, 1.8, M.steelDark);
  col(5.15, 4.2, 5.55, 6.6, 0, 1.8);
  const R = rng(99);
  for (const y of [0.04, 0.45, 0.9, 1.35]) for (let z = 4.3; z < 6.3; z += 0.5) if (R() < 0.75) V(5.2, z, 5.5, z + 0.3 + R() * 0.12, y, y + 0.18 + R() * 0.16, R() < 0.5 ? M.card : std(new THREE.Color().setHSL(R(), 0.35, 0.55)));
  });
  B(7, 6.3, 7.6, 6.9, 0, 0.5, M.wicker, { r: 0.04 });                               // 洗濯かご
  B(9.2, 3.3, 9.8, 3.9, 0, 0.45, M.card);

  dressRooms(scene, { M, V, std, plane, cyl, weaveN, windowDress, mobile });
  shapeProps(props, std);

  // 接地の陰影（家具や壁のまわりの床をほんのり暗くする）
  {
    const pos = [], colr = [], idx = [];
    const vert = (x, z, a) => { pos.push(x, 0.009, z); colr.push(0, 0, 0, a); return pos.length / 3 - 1; };
    for (const b of boxes) {
      if (b.y0 > 0.75 || b.x0 < -10.1 || b.x1 > 10.1 || b.z0 < -7.1 || b.z1 > 7.1) continue;
      if (loungeShadows.has(b)) continue; // ソファやテーブルは lounge.js で脚ごとに影を付ける
      const tall = b.y1 - b.y0 > 1.2, m = tall ? 0.3 : 0.2, a = (tall ? 0.42 : 0.5) * (1 - b.y0 / 0.8);
      const i0 = [vert(b.x0, b.z0, a), vert(b.x1, b.z0, a), vert(b.x1, b.z1, a), vert(b.x0, b.z1, a)];
      const o0 = [vert(b.x0 - m, b.z0 - m, 0), vert(b.x1 + m, b.z0 - m, 0), vert(b.x1 + m, b.z1 + m, 0), vert(b.x0 - m, b.z1 + m, 0)];
      if (b.y0 > 0.02) idx.push(i0[0], i0[2], i0[1], i0[0], i0[3], i0[2]);
      for (let k = 0; k < 4; k++) { const n = (k + 1) % 4; idx.push(o0[k], i0[n], o0[n], o0[k], i0[k], i0[n]); }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(colr, 4)); g.setIndex(idx);
    const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide }));
    m.renderOrder = 1; parent.add(m);
  }
  return { lights };
}

/** 実写の3Dモデル・テクスチャを読み込んで差し替える。失敗したものは簡易版のまま残る */
export async function loadAssets(scene, onProgress, mobile = false, lite = false) {
  const L = new GLTFLoader(), TL = new THREE.TextureLoader(), models = {};
  const root = mobile ? '../play/assets/mobile/' : '../play/assets/';
  const ids = [...new Set(slots.map(s => s.id))];
  const chars = {};
  const jobs = [];
  for (const id of ids) {
    if (lite && !id.startsWith('lounge-')) continue;
    jobs.push(async () => {
      const gltf = await L.loadAsync(root + 'glb/' + id + '.glb');
      models[id] = gltf.scene;
    });
  }
  for (const job of texJobs) {
    if (lite && /_(nor_gl|arm)_1k/.test(job.url)) continue;
    jobs.push(async () => job.apply(await TL.loadAsync(job.url.replace(/^assets\//, root))));
  }
  for (const id of ['people', 'dog', 'cat', 'street_rat']) {
    jobs.push(async () => {
      const file = id === 'people' ? 'residents' : id;
      const gltf = await L.loadAsync(root + 'characters/' + file + '.glb');
      chars[id] = await loadDetails(gltf);
    });
  }
  // 同時に展開する GLB と画像の数を制限し、Safari のメモリ使用量のピークを抑える。
  let next = 0, done = 0;
  async function worker() {
    while (next < jobs.length) {
      const load = jobs[next++];
      try { await load(); }
      catch (error) { console.warn('簡易モデルまたは標準の材質を使用します', error); }
      onProgress(++done / (jobs.length + 1));
    }
  }
  await Promise.all(Array.from({ length: lite ? 1 : mobile ? 2 : 6 }, worker));
  const size = new THREE.Vector3(), bb = new THREE.Box3();
  for (const s of slots) {
    const src = models[s.id]; if (!src) continue;
    const w = new THREE.Group(), turn = new THREE.Group(); turn.rotation.y = s.rot; turn.add(src.clone(true)); w.add(turn);
    bb.setFromObject(w, s.id.startsWith('lounge-')); bb.getSize(size);
    const [x0, z0, x1, z1, y0, y1] = s.box, sx = (x1 - x0) / size.x, sy = (y1 - y0) / size.y, sz = (z1 - z0) / size.z;
    w.scale.set(sx, sy, sz); w.position.set(x0 - bb.min.x * sx, y0 - bb.min.y * sy, z0 - bb.min.z * sz);
    w.traverse((o) => {
      if (!o.isMesh) return;
      o.castShadow = o.receiveShadow = true;
      // 黒くつぶれていた革と古材を、写真として自然な明るさに戻す
      const lift = { 'kitchen-chair': [1.7, 1.6, 1.5], WoodenTable_01: [1.75, 1.55, 1.35], ClassicConsole_01: [5.2, 3.9, 2.9] }[s.id];
      if (lift && !o.material.userData.lifted) { o.material.color.setRGB(...lift); o.material.userData.lifted = true; }
    });
    scene.add(w); if (s.fallback.parent) scene.remove(s.fallback);
  }
  // 人物の服地（デニム）
  const cloth = {};
  if (!chars.people) await Promise.all([['diff', true], ['nor_gl', false]].map(([k, srgb]) => TL.loadAsync(`${root}textures/denim_fabric/denim_fabric_${k}_1k.jpg`).then((t) => {
    t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(3, 3); if (srgb) t.colorSpace = THREE.SRGBColorSpace; cloth[k] = t; }).catch(() => {})));
  onProgress(1);
  return { rat: chars.street_rat?.scene || null, cloth, chars };
}
