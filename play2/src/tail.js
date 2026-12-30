// 猫のしっぽ。素材のしっぽは断面が平たく先が細く、骨も3本しかないので、
// 読み込んだ直後に断面を丸く・先を半球に整え、10本の骨でなめらかに曲がるようにする。
import * as THREE from '../../play/vendor/three.module.min.js';

const COUNT = 10, LENGTH = .27, STEP = LENGTH / COUNT, OLD = ['TailBase', 'TailMid', 'TailTip'];
const BASE = new THREE.Vector3(0, .2461, -.14168), LINE = new THREE.Vector3(0, .66, -.75).normalize(), LEAN = Math.atan2(.66, .75);
// 素材のしっぽの中心線（付け根から先へ、m）
const PATH = [[0, .2461, -.1417], [.004, .26, -.161], [.006, .274, -.176], [.009, .294, -.189], [.012, .32, -.197], [.013, .345, -.2015], [.017, .358, -.201], [.023, .37, -.197], [.029, .381, -.191], [.038, .391, -.182], [.05, .396, -.169], [.062, .398, -.156], [.069, .4, -.149]].map(p => new THREE.Vector3(...p));
const AT = [0]; for (let i = 1; i < PATH.length; i++) AT.push(AT[i - 1] + PATH[i].distanceTo(PATH[i - 1]));
const smooth = THREE.MathUtils.smoothstep, lerp = THREE.MathUtils.lerp;

/** 付け根から s（m）の所の太さ。先は半球で閉じる */
function girth(s) {
  const r = lerp(.0215, .0175, smooth(s, .02, LENGTH)), left = LENGTH - s;
  return left < r ? Math.sqrt(Math.max(0, r * r - (r - left) ** 2)) : r;
}
const p = new THREE.Vector3(), c = new THREE.Vector3(), t = new THREE.Vector3(), o = new THREE.Vector3(), n = new THREE.Vector3(), a = new THREE.Vector3(), b = new THREE.Vector3(), q = new THREE.Quaternion();
/** 点 p にいちばん近い中心線上の位置。c に中心、t に向き */
function project() {
  let best = 1e9, at = 0;
  for (let i = 0; i < PATH.length - 1; i++) {
    a.subVectors(PATH[i + 1], PATH[i]); const len = a.length(); a.divideScalar(len);
    let k = b.subVectors(p, PATH[i]).dot(a); k = Math.min(k, i === PATH.length - 2 ? 1 : len); k = i ? Math.max(0, k) : k;
    const d = b.copy(PATH[i]).addScaledVector(a, k).distanceToSquared(p);
    if (d < best) { best = d; at = AT[i] + k; c.copy(b); t.copy(a); }
  }
  // 向きは隣の節となめらかにつなぐ
  t.set(0, 0, 0); for (let i = 0; i < PATH.length - 1; i++) { const w = Math.max(0, 1 - Math.abs((AT[i] + AT[i + 1]) / 2 - Math.min(at, AT[AT.length - 1])) / .024); t.addScaledVector(a.subVectors(PATH[i + 1], PATH[i]).normalize(), w); }
  if (t.lengthSq() < 1e-6) t.copy(LINE); t.normalize(); return at;
}

/** 猫の素材に一度だけ行う。形・重み・骨を差し替える */
export function reshapeTail(scene, farOf) {
  const old = scene.getObjectByName('TailBase'), skins = [];
  scene.traverse(node => { if (node.isSkinnedMesh) skins.push(node); });
  const main = skins.find(node => node.name === 'Mikan');
  if (!old || !main || scene.getObjectByName('Tail0')) return false;
  const names = main.skeleton.bones.map(bone => bone.name), from = OLD.map(name => names.indexOf(name)), first = names.length;
  if (from.includes(-1)) return false;
  const bones = [];
  for (let i = 0; i < COUNT; i++) {
    const bone = new THREE.Bone(); bone.name = 'Tail' + i;
    if (i) { bone.position.copy(LINE).multiplyScalar(STEP); bones[i - 1].add(bone); } else { bone.position.copy(BASE); old.parent.add(bone); }
    bones.push(bone);
  }
  const inverses = bones.map((_, i) => new THREE.Matrix4().makeTranslation(-BASE.x - LINE.x * STEP * i, -BASE.y - LINE.y * STEP * i, -BASE.z - LINE.z * STEP * i));
  let end = 0; const seen = new Set();
  const share = (geometry, i) => { const { skinIndex: j, skinWeight: w } = geometry.attributes; let sum = 0; for (let k = 0; k < 4; k++) if (from.includes(j.getComponent(i, k))) sum += w.getComponent(i, k); return sum; };
  { const g = main.geometry, at = g.attributes.position; for (let i = 0; i < at.count; i++) if (share(g, i) > .5) { p.fromBufferAttribute(at, i); end = Math.max(end, project()); } }
  const reshape = (geometry, strands) => {
    if (!geometry || seen.has(geometry)) return; seen.add(geometry);
    const { position, normal, skinIndex, skinWeight } = geometry.attributes, count = position.count;
    const P = new Float32Array(count * 3), N = new Float32Array(count * 3), J = new Uint8Array(count * 4), W = new Float32Array(count * 4);
    for (let i = 0; i < count; i++) {
      p.fromBufferAttribute(position, i); n.fromBufferAttribute(normal, i);
      const mine = share(geometry, i), rest = [];
      for (let k = 0; k < 4; k++) { const j = skinIndex.getComponent(i, k), w = skinWeight.getComponent(i, k); if (w > 0 && !from.includes(j)) rest.push([j, w]); }
      if (mine > 0) {
        const raw = project(), s = Math.min(LENGTH, raw / end * LENGTH), k = smooth(raw, .006, .04) * smooth(mine, .3, .85);
        if (k > 0) {
          o.subVectors(p, c); o.addScaledVector(t, -o.dot(t)); const far = o.length(); q.setFromUnitVectors(t, LINE);
          o.applyQuaternion(q).addScaledVector(LINE, -o.dot(LINE)).normalize();
          const r = girth(s), slope = (LENGTH - s) < .0175 ? 1 - (LENGTH - s) / .0175 : 0;
          // 毛束は、もとの浮きを少しだけ残す
          b.copy(BASE).addScaledVector(LINE, s).addScaledVector(o, r + (strands ? Math.min(.004, Math.max(0, far - .02) * .25) : 0));
          p.lerp(b, k);
          b.copy(o).multiplyScalar(Math.sqrt(1 - slope * slope)).addScaledVector(LINE, slope); n.lerp(b, k).normalize();
        }
        const full = Math.max(mine, smooth(raw, .004, .036) * smooth(mine, .3, .6)), x = Math.max(0, s / STEP - .5), j = Math.min(COUNT - 1, Math.floor(x)), f = j === COUNT - 1 ? 0 : x - j;
        const sum = rest.reduce((v, e) => v + e[1], 0) || 1; for (const e of rest) e[1] *= (1 - full) / sum;
        rest.push([first + j, full * (1 - f)], [first + j + 1, full * f]); if (f === 0) rest.pop();
      }
      rest.sort((u, v) => v[1] - u[1]); rest.length = Math.min(4, rest.length); const sum = rest.reduce((v, e) => v + e[1], 0) || 1;
      rest.forEach(([j, w], k) => { J[i * 4 + k] = j; W[i * 4 + k] = w / sum; });
      p.toArray(P, i * 3); n.toArray(N, i * 3);
    }
    geometry.setAttribute('position', new THREE.BufferAttribute(P, 3)); geometry.setAttribute('normal', new THREE.BufferAttribute(N, 3));
    geometry.setAttribute('skinIndex', new THREE.BufferAttribute(J, 4)); geometry.setAttribute('skinWeight', new THREE.BufferAttribute(W, 4));
  };
  for (const node of skins) {
    reshape(node.geometry, node.name === 'Down'); reshape(farOf(node.geometry), node.name === 'Down');
    node.skeleton = new THREE.Skeleton([...node.skeleton.bones, ...bones], [...node.skeleton.boneInverses, ...inverses]);
  }
  return true;
}

const X = new THREE.Vector3(1, 0, 0), RAD = Math.PI / 180;
/** 毎フレームの動き。立つ・歩く・走る・跳ぶ・座るの形を混ぜ、付け根から先へ遅れて伝わる揺れを足す */
export function makeTail(root) {
  const old = root.getObjectByName('TailBase'), bones = Array.from({ length: COUNT }, (_, i) => root.getObjectByName('Tail' + i));
  if (!old || bones.includes(undefined)) return null;
  const up = new Float32Array(COUNT), side = new Float32Array(COUNT), turn = new Float32Array(COUNT);
  const axis = new THREE.Vector3(), now = new THREE.Quaternion(), last = new THREE.Quaternion(), bend = new THREE.Quaternion();
  let beat = Math.random() * 6, slow = Math.random() * 6, fresh = true;
  return {
    /** walk・run・air・sit は 0〜1、phase は走りの位相、yaw は曲がる速さ */
    update(dt, { walk, run, air, sit, phase, yaw }) {
      beat += dt * (2.0 + 1.5 * walk + 1.6 * run - .5 * sit); slow += dt * .63;
      const stroll = (1 - run) * (1 - sit), lively = .82 + .18 * Math.sin(slow);
      bones[0].position.copy(old.position);
      last.identity();
      for (let i = 0; i < COUNT; i++) {
        const u = (i + .5) / COUNT, wave = Math.sin(beat - u * 2.3), drift = Math.sin(slow * 1.7 - u * 1.4);
        // 上下の向き（度。0 が真後ろ、90 が真上）
        const stand = 46 + 62 * smooth(u, 0, .7) + 30 * u ** 3 + 5 * Math.sin(beat * .5 - u * 2);
        const dash = 30 - 34 * smooth(u, 0, .5) + 30 * smooth(u, .45, 1) + 9 * Math.sin(phase * 2 * Math.PI - u * 2.6) * (.3 + .7 * u);
        const floor = u < .36 ? lerp(-54, -2, smooth(u, .08, .36)) : 1.5;
        let e = lerp(lerp(stand, dash, run), 34 + 34 * u, air * .8); e = lerp(e, floor, sit);
        // 左右の揺れ。先ほど大きい
        let s = (13 + 56 * u ** 1.2) * wave * lively * (stroll + .42 * run) + 9 * drift * u * stroll;
        s += sit * (138 * smooth(u, .12, 1) + (4 + 38 * smooth(u, .4, 1)) * wave * lively);
        // 曲がると、しっぽは遅れてついてくる
        const drag = THREE.MathUtils.clamp(-yaw * 9, -48, 48) * (.25 + .75 * u) * (1 - sit);
        turn[i] += (drag - turn[i]) * (1 - Math.exp(-dt * (9 - 5.5 * u))); s += turn[i];
        const k = fresh ? 1 : 1 - Math.exp(-dt * (15 - 7 * u));
        up[i] += (e * RAD - up[i]) * k; side[i] += (s * RAD - side[i]) * k;
        bend.setFromAxisAngle(axis.set(0, Math.cos(up[i]), Math.sin(up[i])), side[i]);
        now.setFromAxisAngle(X, up[i] - LEAN).premultiply(bend);
        bones[i].quaternion.copy(last).invert().multiply(now); last.copy(now);
      }
      fresh = false;
    },
  };
}
