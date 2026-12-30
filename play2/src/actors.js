// キャラクターのモデルとアニメーション（ネコ・イヌ・ネズミ・人・ロボット掃除機）
import { motions, clipFrom, makeSampler, makeFeet } from './motion.js?p=6';
import { petSurface, detailControl, mouseCoat, portraitSurface, whiskers, furShells, catLid, farOf } from './detail.js?p=6';
import { reshapeTail, makeTail } from './tail.js?p=6';
import * as THREE from '../../play/vendor/three.module.min.js';
import { rng } from './world.js?p=6';
import { isTouch, lite } from './device.js?p=6';
import { makeArms } from './arms.js?p=6';
import { clone as cloneSkinned } from '../../play/vendor/SkeletonUtils.js';

const std = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.95, ...o });
const SPH = new THREE.SphereGeometry(1, 24, 16);
const capZ = (r, len) => { const g = new THREE.CapsuleGeometry(r, len, 6, 16); g.rotateX(Math.PI / 2); return g; };
const capY = (r, len) => new THREE.CapsuleGeometry(r, len, 6, 14);

function part(geo, mat, parent, x, y, z, sx = 1, sy = sx, sz = sx) {
  const f = mat.userData.fur;
  if (f) {                                   // 毛皮：拡縮を形状に焼き込み、毛の層（シェル）を重ねる
    geo = (geo === SPH ? SPHZ : geo).clone().scale(sx, sy, sz);   // 球は縞が胴を一周する向きに
    const n = geo.attributes.normal;
    for (let i = 0; i < n.count; i++) {
      const a = n.getX(i) / sx, b = n.getY(i) / sy, c = n.getZ(i) / sz, l = Math.hypot(a, b, c) || 1;
      n.setXYZ(i, a / l, b / l, c / l);
    }
    sx = sy = sz = 1;
  }
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z); m.scale.set(sx, sy, sz); m.castShadow = true; parent.add(m);
  if (f) {
    const sh = new THREE.InstancedMesh(geo, f.shell, f.layers);
    for (let i = 0; i < f.layers; i++) sh.setMatrixAt(i, IDENT);
    sh.frustumCulled = false;
    sh.visible = furOn; shells.push(sh); m.add(sh);
  }
  return m;
}
const IDENT = new THREE.Matrix4(), SPHZ = SPH.clone().rotateX(Math.PI / 2), shells = [];
let furOn = true;
/** 毛の層の表示切り替え（重い端末では消す） */
export function setFur(on) { furOn = on; for (const s of shells) s.visible = on; }

/** 毛皮マテリアル。毛の1本1本を、外側へ少しずつ膨らませた半透明の層で表現する */
function furMat(map, color, len, density, layers = 12) {
  const base = std(color, { map });
  base.color.multiplyScalar(0.7);            // 地肌は暗め
  const shell = std(color, { map, roughness: 1 });
  shell.onBeforeCompile = (sd) => {
    sd.uniforms.furLen = { value: len }; sd.uniforms.furLayers = { value: layers }; sd.uniforms.furDensity = { value: density };
    sd.vertexShader = 'uniform float furLen; uniform float furLayers; varying vec3 vFurP; varying float vFurL;\n' + sd.vertexShader.replace('#include <begin_vertex>',
      `#include <begin_vertex>
       vFurL = (float(gl_InstanceID) + 1.0) / furLayers; vFurP = position;
       transformed += normalize(normal) * furLen * vFurL + vec3(0.0, -0.45, -0.75) * furLen * vFurL * vFurL;`);
    sd.fragmentShader = 'uniform float furDensity; varying vec3 vFurP; varying float vFurL;\n' + sd.fragmentShader.replace('#include <map_fragment>',
      `#include <map_fragment>
       vec3 fp = vFurP * furDensity; vec3 fc = floor(fp); vec3 ff = fract(fp) - 0.5;
       float rnd = fract(sin(dot(fc, vec3(12.9898, 78.233, 37.719))) * 43758.5453);
       float hgt = 0.6 + 0.4 * rnd;
       if (vFurL > hgt || length(ff) > 0.86 * (1.0 - 0.72 * vFurL / hgt)) discard;
       diffuseColor.rgb *= mix(0.64, 1.15, vFurL) * (0.86 + 0.28 * rnd);`);
  };
  shell.customProgramCacheKey = () => 'fur-shell';
  base.userData.fur = { shell, layers };
  return base;
}

function furTex(base, stripe, seed, n = 16, alpha = 0.5) {
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const g = c.getContext('2d'), R = rng(seed);
  g.fillStyle = base; g.fillRect(0, 0, 128, 128);
  g.strokeStyle = stripe; g.lineCap = 'round';
  for (let i = 0; i < n; i++) {           // 胴をぐるっと回る縞
    g.globalAlpha = alpha * (0.6 + R() * 0.6); g.lineWidth = 2.5 + R() * 5;
    const y = ((i + 0.5) / n) * 128 + R() * 4 - 2;
    g.beginPath(); g.moveTo(-5, y); g.bezierCurveTo(40, y + R() * 12 - 6, 90, y + R() * 12 - 6, 133, y); g.stroke();
  }
  g.globalAlpha = 1;
  for (let k = 0; k < 1800; k++) { g.fillStyle = `rgba(${R() < 0.5 ? '0,0,0' : '255,255,255'},.06)`; g.fillRect(R() * 128, R() * 128, 3, 1.5); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

/** 四つ足の動物（+z向き、原点は足元） */
function buildQuad(p) {
  const g = new THREE.Group(), body = new THREE.Group(); g.add(body);
  const { fur, belly } = p, br = p.bodyR, hl = p.bodyLen / 2, hr = p.headR;
  const hipY = p.legLen + p.legR * 1.2, by = hipY + br * 0.55;
  part(capZ(br, p.bodyLen), fur, body, 0, by, 0, 0.92, 1, 1);
  part(SPH, fur, body, 0, by + br * 0.05, hl * 0.95, br * 1.02, br * 1.06, br * 1.0);
  part(SPH, fur, body, 0, by, -hl, br * 1.0, br * 1.04, br * 1.02);
  part(SPH, belly, body, 0, by - br * 0.28, hl * 0.75, br * 0.72, br * 0.8, br * 0.95);

  const head = new THREE.Group();
  head.position.set(0, by + br * p.neckUp, hl + br * 0.55 + hr * 0.75); body.add(head);
  const neck = part(capZ(hr * 0.72, br * 0.9), fur, body, 0, by + br * p.neckUp * 0.55, hl + br * 0.45);
  neck.rotation.x = -0.75;
  part(SPH, fur, head, 0, 0, 0, hr, hr * 0.92, hr * 0.98);
  part(SPH, belly, head, 0, -hr * 0.28, hr * 0.7 + p.snout / 2, hr * 0.5, hr * 0.42, hr * 0.42 + p.snout / 2);
  part(SPH, fur, head, 0, -hr * 0.05, hr * 0.55 + p.snout * 0.35, hr * 0.42, hr * 0.38, hr * 0.5 + p.snout * 0.4);
  const noseM = std(p.nose, { roughness: 0.4 });
  part(SPH, noseM, head, 0, -hr * 0.14, hr * 1.1 + p.snout, hr * 0.13, hr * 0.1, hr * 0.09);
  const eyeM = std(p.eye, { roughness: 0.1, emissive: p.eye, emissiveIntensity: 0.25 }), black = std(0x050505, { roughness: 0.15 });
  for (const s of [-1, 1]) {
    part(SPH, eyeM, head, s * hr * 0.42, hr * 0.16, hr * 0.74, hr * 0.21);
    part(SPH, black, head, s * hr * 0.45, hr * 0.16, hr * 0.9, hr * p.pupil[0], hr * p.pupil[1], hr * 0.07);
    if (p.ear === 'cat') {
      const e = part(new THREE.ConeGeometry(hr * 0.4, hr * 0.8, 4), p.earFur, head, s * hr * 0.55, hr * 0.9, -hr * 0.05);
      e.rotation.set(-0.1, Math.PI / 4, -s * 0.28);
      const ei = part(new THREE.ConeGeometry(hr * 0.26, hr * 0.56, 4), std(0xe9a9a0), head, s * hr * 0.54, hr * 0.86, hr * 0.03);
      ei.rotation.copy(e.rotation); ei.castShadow = false;
      for (let k = -1; k <= 1; k++) {
        const w = part(new THREE.CylinderGeometry(0.0012, 0.0006, hr * 1.3, 4), std(0xffffff), head, s * hr * 1.0, -hr * 0.25 + k * hr * 0.06, hr * 0.85);
        w.rotation.set(0, s * -0.35, Math.PI / 2 + s * k * 0.16); w.castShadow = false;
      }
    } else {
      const e = part(SPH, p.earMat, head, s * hr * 0.88, hr * 0.2, -hr * 0.1, hr * 0.2, hr * 0.62, hr * 0.42);
      e.rotation.z = s * 0.3;
    }
  }
  if (p.collar) { const c = part(new THREE.TorusGeometry(hr * 0.75, hr * 0.1, 8, 20), std(p.collar, { roughness: 0.5 }), body, 0, by + br * p.neckUp * 0.5, hl + br * 0.42); c.rotation.x = 0.8; }

  const legs = [];
  for (const [sx, sz] of [[-1, 1], [1, 1], [-1, -1], [1, -1]]) {
    const L = new THREE.Group(); L.position.set(sx * br * 0.55, hipY, sz * hl * 0.92); body.add(L);
    part(capY(p.legR * (sz < 0 ? 1.15 : 1), p.legLen * 0.8), fur, L, 0, -p.legLen * 0.45, 0);
    if (sz < 0) part(SPH, fur, L, 0, -p.legLen * 0.05, 0, p.legR * 1.9, p.legLen * 0.45, p.legR * 2.4);
    part(SPH, belly, L, 0, -p.legLen, p.legR * 0.5, p.legR * 1.25, p.legR * 0.8, p.legR * 1.7);
    legs.push(L);
  }
  const tail = []; let parent = body;
  const n = 7, sl = p.tailLen / n;
  for (let i = 0; i < n; i++) {
    const s = new THREE.Group();
    if (i === 0) s.position.set(0, by + br * 0.5, -hl - br * 0.7); else s.position.set(0, 0, -sl);
    part(capZ(p.tailR * (1 - i * 0.07), sl), fur, s, 0, 0, -sl / 2);
    parent.add(s); parent = s; tail.push(s);
  }
  return { group: g, body, head, legs, tail, phase: 0, t: Math.random() * 10, p, headY: head.position.y };
}

export function buildCat() {
  const map = furTex('#d98a3d', '#8a4a18', 5, 9), fur = furMat(map, 0xffffff, 0.013, 520);
  return buildQuad({ earFur: std(0xffffff, { map }),
    bodyR: 0.075, bodyLen: 0.24, legLen: 0.145, legR: 0.02, headR: 0.075, snout: 0.012, neckUp: 0.9,
    tailLen: 0.34, tailR: 0.017, fur, belly: furMat(null, 0xf6efe4, 0.009, 520, 8), nose: 0xd98080, eye: 0xa8d848, pupil: [0.06, 0.17],
    ear: 'cat', stride: 9, tailCurl: 0.11, tailBase: 0.45, collar: 0x2f6fd0,
  });
}

export function buildDog(i = 0) {
  const tones = [['#edbb79', '#cb853f', 0xc67e38], ['#f0ca94', '#db9851', 0xd19651]][i % 2];
  const fur = furMat(furTex(tones[0], tones[1], 12 + i, 4, 0.14), 0xffffff, 0.02, 330);
  return buildQuad({
    bodyR: 0.15, bodyLen: 0.48, legLen: 0.33, legR: 0.04, headR: 0.12, snout: 0.1, neckUp: 1.25,
    tailLen: 0.43, tailR: 0.048, fur, belly: furMat(null, 0xead9bf, 0.014, 330, 8), nose: 0x111111, eye: 0x3a2412, pupil: [0.13, 0.13],
    ear: 'dog', earMat: furMat(null, tones[2], 0.012, 330, 8), stride: 4.2, tailCurl: 0.05, tailBase: -0.38, collar: 0xb5302a,
  });
}

/** 四つ足のアニメーション。speed[m/s]、o.run で全力疾走、o.air で空中 */
export function animateQuad(m, dt, speed, o = {}) {
  m.t += dt; m.phase += dt * speed * m.p.stride;
  const ph = m.phase, a = Math.min(1, speed / 1.2) * (o.run ? 0.95 : 0.6), L = m.legs;
  if (o.air) {
    const k = Math.min(1, dt * 14);
    L[0].rotation.x += (-1.0 - L[0].rotation.x) * k; L[1].rotation.x += (-1.0 - L[1].rotation.x) * k;
    L[2].rotation.x += (0.9 - L[2].rotation.x) * k; L[3].rotation.x += (0.9 - L[3].rotation.x) * k;
    m.body.rotation.x += (Math.max(-0.5, Math.min(0.5, -(o.vy || 0) * 0.07)) - m.body.rotation.x) * k;
    m.body.position.y = 0;
  } else {
    if (o.run) {
      L[0].rotation.x = Math.sin(ph) * a; L[1].rotation.x = Math.sin(ph + 0.5) * a;
      L[2].rotation.x = Math.sin(ph + 2.6) * a; L[3].rotation.x = Math.sin(ph + 3.1) * a;
      m.body.rotation.x = Math.sin(ph + 0.8) * 0.09 * a;
      m.body.position.y = (0.5 + 0.5 * Math.sin(ph + 1.2)) * m.p.bodyR * 0.3 * a;
    } else {
      L[0].rotation.x = L[3].rotation.x = Math.sin(ph) * a;
      L[1].rotation.x = L[2].rotation.x = Math.sin(ph + Math.PI) * a;
      m.body.rotation.x *= 0.8;
      m.body.position.y = Math.abs(Math.sin(ph)) * m.p.bodyR * 0.08 * a;
    }
  }
  const still = speed < 0.1 && !o.air;
  m.head.rotation.y = still ? Math.sin(m.t * 0.6) * 0.35 : m.head.rotation.y * 0.9;
  m.head.rotation.x = o.alert ? -0.25 : Math.sin(m.t * 0.9) * 0.04;
  const wag = o.wag ? 1 : 0;
  for (let i = 0; i < m.tail.length; i++) {
    const s = m.tail[i];
    s.rotation.x = (i === 0 ? m.p.tailBase + (o.run ? -m.p.tailBase : 0) : m.p.tailCurl * (o.run ? 0.25 : 1));
    s.rotation.y = Math.sin(m.t * (2 + wag * 12) - i * 0.7) * (0.12 + wag * 0.25) + (o.run ? Math.sin(ph - i) * 0.08 : 0);
  }
}

export function buildMouse() {
  const g = new THREE.Group(), s = 1.6;
  const grey = std(0x8c8780), pink = std(0xe2a39a, { roughness: 0.6 }), black = std(0x050505, { roughness: 0.2 });
  const body = new THREE.Group(); g.add(body); body.scale.setScalar(s);
  part(SPH, grey, body, 0, 0.028, 0, 0.027, 0.026, 0.048);
  part(SPH, grey, body, 0, 0.03, 0.046, 0.019, 0.018, 0.03);
  part(SPH, pink, body, 0, 0.027, 0.076, 0.005);
  for (const sx of [-1, 1]) {
    part(SPH, pink, body, sx * 0.017, 0.05, 0.036, 0.012, 0.012, 0.004);
    part(SPH, black, body, sx * 0.011, 0.038, 0.062, 0.0038);
    part(SPH, pink, body, sx * 0.016, 0.004, 0.03, 0.006, 0.004, 0.01);
    part(SPH, pink, body, sx * 0.018, 0.004, -0.028, 0.006, 0.004, 0.012);
  }
  const tail = []; let parent = body;
  for (let i = 0; i < 6; i++) {
    const t = new THREE.Group(); t.position.set(0, i ? 0 : 0.02, i ? -0.018 : -0.044);
    part(capZ(0.0032 - i * 0.0004, 0.018), pink, t, 0, 0, -0.009);
    parent.add(t); parent = t; tail.push(t);
  }
  return { group: g, body, tail, t: Math.random() * 10 };
}
export function animateMouse(m, dt, speed, turn = 0) {
  if (m.uni) {
    const { stride, sniff, motion, steer, swing, breath } = m.uni;
    const blend = Math.min(1, dt * 8);
    motion.value += (Math.min(1, speed / 2) - motion.value) * blend;
    steer.value += (THREE.MathUtils.clamp(turn * 0.14, -1, 1) - steer.value) * blend;
    stride.value = (stride.value + dt * Math.PI * 2 * speed / 0.38) % (Math.PI * 2);
    sniff.value = (sniff.value + dt * 9) % (Math.PI * 4);
    breath.value = (breath.value + dt * 7.6) % (Math.PI * 2);
    // The tip trails the hips on turns and settles with a damped spring.
    const force = (steer.value - swing.value) * 110 - m.tailSpeed * 13;
    m.tailSpeed += force * dt;
    swing.value += m.tailSpeed * dt;
    m.whiskers.position.set(Math.sin(sniff.value*.5)*.0012*(1-motion.value),
      (.0016 + Math.sin(sniff.value)*.0011)*(1-motion.value) + .0014*motion.value*Math.abs(Math.sin(stride.value)), 0);
    m.whiskers.scale.x = 1 + .07 * Math.sin(sniff.value * 2);
    return;
  }
  m.t += dt * (1 + speed * 4);
  m.body.position.y = speed > 0.1 ? Math.abs(Math.sin(m.t * 4)) * 0.006 : 0;
  m.body.rotation.x = speed < 0.1 ? -0.25 - Math.sin(m.t * 3) * 0.05 : 0;   // 止まると後ろ足で立って匂いをかぐ
  for (let i = 0; i < m.tail.length; i++) { m.tail[i].rotation.y = Math.sin(m.t * 2.2 - i * 0.8) * 0.22; m.tail[i].rotation.x = i === 0 ? 0.2 : -0.04; }
}

let cloth = null;
/** 服に使う実写の布テクスチャを設定する */
export function setCloth(c) { cloth = c && c.nor_gl ? c : null; }

export function buildPerson(i = 0) {
  const v = [
    { shirt: 0x3f6f9f, pants: 0x2b3345, hair: 0x2a1c12, skin: 0xe3b28f, shoe: 0x8a8f96, s: 1.0 },
    { shirt: 0xc9606a, pants: 0x6b6258, hair: 0x4a2a16, skin: 0xedc3a4, shoe: 0xd8c7b0, s: 0.93, long: true },
    { shirt: 0x5f8f5a, pants: 0x3a4a5f, hair: 0x15110f, skin: 0xd9a57f, shoe: 0x444444, s: 0.97 },
  ][i % 3];
  const g = new THREE.Group(), body = new THREE.Group(); g.add(body); g.scale.setScalar(v.s);
  const shirt = std(v.shirt), pants = std(v.pants);
  if (cloth) {                                   // ズボンはデニム、シャツは織り目だけ借りる
    pants.map = cloth.diff || null; pants.normalMap = cloth.nor_gl; pants.color.set(v.pants).lerp(new THREE.Color(0xffffff), 0.45);
    shirt.normalMap = cloth.nor_gl; shirt.normalScale = new THREE.Vector2(0.6, 0.6);
  }
  const skin = std(v.skin, { roughness: 0.7 }), hair = std(v.hair, { roughness: 0.8 }), shoe = std(v.shoe, { roughness: 0.8 });
  part(capY(0.15, 0.36), shirt, body, 0, 1.2, 0, 1.12, 1, 0.76);
  part(SPH, pants, body, 0, 0.96, 0, 0.175, 0.14, 0.125);
  part(capY(0.045, 0.06), skin, body, 0, 1.56, 0);
  const head = new THREE.Group(); head.position.set(0, 1.68, 0.01); body.add(head);
  part(SPH, skin, head, 0, 0, 0, 0.1, 0.12, 0.108);
  part(new THREE.SphereGeometry(1, 20, 12, 0, Math.PI * 2, 0, Math.PI * 0.58), hair, head, 0, 0.012, -0.012, 0.108, 0.124, 0.116);
  if (v.long) part(SPH, hair, head, 0, -0.08, -0.06, 0.1, 0.16, 0.07);
  part(SPH, skin, head, 0, -0.01, 0.105, 0.014, 0.02, 0.016);
  const dark = std(0x1a1210, { roughness: 0.3 });
  for (const s of [-1, 1]) { part(SPH, dark, head, s * 0.036, 0.012, 0.098, 0.011, 0.008, 0.006); part(SPH, skin, head, s * 0.1, -0.005, 0, 0.015, 0.028, 0.02); }
  const legs = [], knees = [], arms = [], elbows = [];
  for (const s of [-1, 1]) {
    const L = new THREE.Group(); L.position.set(s * 0.088, 0.93, 0); body.add(L);
    part(capY(0.072, 0.3), pants, L, 0, -0.2, 0);
    const K = new THREE.Group(); K.position.y = -0.44; L.add(K);
    part(capY(0.056, 0.3), pants, K, 0, -0.2, 0);
    part(SPH, shoe, K, 0, -0.45, 0.045, 0.052, 0.038, 0.115);
    legs.push(L); knees.push(K);
    const A = new THREE.Group(); A.position.set(s * 0.205, 1.44, 0); A.rotation.z = s * 0.07; body.add(A);
    part(capY(0.046, 0.22), shirt, A, 0, -0.14, 0);
    const E = new THREE.Group(); E.position.y = -0.29; A.add(E);
    part(capY(0.038, 0.2), skin, E, 0, -0.13, 0);
    part(SPH, skin, E, 0, -0.29, 0, 0.042, 0.052, 0.03);
    arms.push(A); elbows.push(E);
  }
  return { group: g, body, head, legs, knees, arms, elbows, phase: Math.random() * 6, t: 0 };
}
export function animatePerson(m, dt, speed, chase, pose = {}) {
  m.t += dt; m.phase += dt * speed * 3.4;
  const ph = m.phase, a = Math.min(1, speed / 1.0) * (chase ? 0.75 : 0.5), k = Math.min(1, dt * 8);
  for (let i = 0; i < 2; i++) {
    const s = Math.sin(ph + i * Math.PI);
    m.legs[i].rotation.x = s * a;
    m.knees[i].rotation.x = Math.max(0, Math.sin(ph + i * Math.PI + 1.3)) * a * 1.5;
    const armT = chase ? -1.15 + s * 0.1 : -s * a * 0.75;
    m.arms[i].rotation.x += (armT - m.arms[i].rotation.x) * k;
    m.elbows[i].rotation.x += ((chase ? -0.5 : -0.2 - a * 0.3) - m.elbows[i].rotation.x) * k;
  }
  m.body.rotation.x += ((chase ? 0.32 : 0.02) - m.body.rotation.x) * k;
  m.body.position.y = Math.abs(Math.cos(ph)) * 0.02 * a - (chase ? 0.06 : 0);
  const squat = pose.crouch || 0;
  if (pose.target) {
    m.body.position.y -= 0.38 * squat;
    for (let i = 0; i < 2; i++) {
      m.legs[i].rotation.x -= 1.1 * squat;
      m.knees[i].rotation.x += 2 * squat;
    }
    m.arms[0].rotation.x = -1.6 + 0.58 * squat;
    m.elbows[0].rotation.x = -0.25;
  }
  m.head.rotation.x = chase ? 0.25 : Math.sin(m.t * 0.5) * 0.05;
  m.head.rotation.y = speed < 0.1 ? Math.sin(m.t * 0.4) * 0.5 : 0;
}

export function buildVacuum() {
  const g = new THREE.Group();
  const b = part(new THREE.CylinderGeometry(0.17, 0.17, 0.075, 32), std(0x1d1f22, { roughness: 0.3, metalness: 0.4 }), g, 0, 0.05, 0);
  b.receiveShadow = true;
  part(new THREE.CylinderGeometry(0.06, 0.06, 0.012, 24), std(0x4a4d52, { roughness: 0.3, metalness: 0.7 }), g, 0, 0.093, 0);
  part(SPH, std(0x30ff70, { emissive: 0x30ff70, emissiveIntensity: 3 }), g, 0, 0.09, 0.12, 0.012, 0.006, 0.012).castShadow = false;
  return g;
}

/** 頭上の「！」マーク */
export function makeAlert() {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d');
  g.fillStyle = '#c9472fe6'; g.beginPath(); g.arc(32, 32, 27, 0, 7); g.fill();
  g.fillStyle = '#fff7ec'; g.beginPath(); g.moveTo(28, 14); g.lineTo(36, 14); g.lineTo(34, 38); g.lineTo(30, 38); g.fill(); g.beginPath(); g.arc(32, 46, 3.8, 0, 7); g.fill();
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, depthTest: false, toneMapped: false }));
  s.scale.setScalar(0.2); s.visible = false; s.renderOrder = 10;
  return s;
}

/** 足元の丸い影 */
let blobTex = null;
export function makeBlob(r, opacity = 0.42) {
  if (!blobTex) {
    const c = document.createElement('canvas'); c.width = c.height = 64;
    const g = c.getContext('2d'), gr = g.createRadialGradient(32, 32, 2, 32, 32, 32);
    gr.addColorStop(0, 'rgba(0,0,0,1)'); gr.addColorStop(0.55, 'rgba(0,0,0,.55)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 64, 64); blobTex = new THREE.CanvasTexture(c);
  }
  const m = new THREE.Mesh(new THREE.PlaneGeometry(r * 2, r * 2), new THREE.MeshBasicMaterial({ map: blobTex, transparent: true, opacity, depthWrite: false }));
  m.rotation.x = -Math.PI / 2; m.renderOrder = 2;
  return m;
}

/** 実写スキャンのネズミから個体を作る。骨が無いので、しっぽと体の動きは頂点シェーダーで付ける */
export function buildMouseFrom(proto) {
  const g = new THREE.Group(), body = new THREE.Group(), m = proto.clone(true); g.add(body);
  const uni = {
    stride: { value: Math.random() * 2 * Math.PI }, sniff: { value: Math.random() * 2 * Math.PI },
    motion: { value: 0 }, steer: { value: 0 }, swing: { value: 0 }, breath: { value: 0 },
  };
  m.scale.setScalar(2.5);
  m.position.z = 0.085;
  body.add(m);

  function deform(shader) {
    Object.assign(shader.uniforms, uni);
    shader.vertexShader = `uniform float stride, sniff, motion, steer, swing, breath;
` + shader.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      float tail = 1.0 - smoothstep(-0.107, -0.034, position.z);
      float chest = (1.0 - smoothstep(0.0, 0.024, abs(position.z + .004))) * smoothstep(.008,.020,position.y);
      transformed.x *= 1.0 + .036 * chest * sin(breath);
      transformed.y += .00056 * chest * sin(breath);
      float ear = smoothstep(.024,.030,position.y) * smoothstep(.004,.008,abs(position.x))
        * smoothstep(.011,.018,position.z);
      transformed.z -= ear * (.0016 * motion + .0009 * pow(max(0.0,sin(breath)),10.0));
      float head = smoothstep(0.004, 0.041, position.z);
      float paw = (1.0 - smoothstep(0.004, 0.014, position.y))
        * smoothstep(0.005, 0.012, abs(position.x)) * (1.0 - tail);
      float beat = stride + (position.x < 0.0 ? 3.14159 : 0.0) + (position.z < 0.006 ? 3.14159 : 0.0);
      float lift = max(0.0, sin(beat));
      transformed.x += tail * (sin(stride + position.z * 26.0) * 0.005 * motion
        + sin(sniff * 0.4 + position.z * 32.0) * 0.002 + mix(steer, swing, tail) * 0.025);
      transformed.y += motion * (paw * lift * 0.003 + (1.0 - paw) * (1.0 - tail) * abs(sin(stride)) * 0.0014);
      transformed.z += paw * cos(beat) * motion * 0.003;
      transformed.y += head * (1.0 - motion) * (0.0016 + sin(sniff) * 0.0011);
      transformed.x += head * (1.0 - motion) * sin(sniff * 0.5) * 0.0012;
    `);
  }
  m.traverse((o) => {
    if (!o.isMesh) return;
    o.castShadow = o.receiveShadow = true;
    o.material = o.material.clone();
    o.material.normalScale.multiplyScalar(1.15);
    o.material.onBeforeCompile = (shader) => {
      deform(shader);
      shader.vertexShader = 'varying vec3 vMouse;\n' + shader.vertexShader.replace(
        '#include <begin_vertex>', '#include <begin_vertex>\nvMouse = position;');
      shader.fragmentShader = 'varying vec3 vMouse;\n' + shader.fragmentShader.replace(
        '#include <opaque_fragment>', `
        float rim = pow(1.0 - abs(dot(normal, normalize(vViewPosition))), 3.);
        float ear = smoothstep(.024,.030,vMouse.y) * smoothstep(.004,.008,abs(vMouse.x)) * smoothstep(.011,.018,vMouse.z);
        float coat = smoothstep(-.042,-.030,vMouse.z) * smoothstep(.005,.010,vMouse.y);
        outgoingLight += vec3(.11,.081,.054)*rim*coat + vec3(.24,.068,.038)*ear*(.24+rim);
        #include <opaque_fragment>`);
    };
    o.customDepthMaterial = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
    o.customDepthMaterial.onBeforeCompile = deform;
  });
  const coat = mouseCoat(m.getObjectByProperty('isMesh', true), deform);
  m.add(coat);
  const hairs = whiskers();
  m.add(hairs);
  const detail = detailControl(g, 2.1);
  return {
    group: g, uni, whiskers: hairs, tailSpeed: 0, setDistance: detail.setDistance,
    dispose() {
      coat.material.dispose();
      hairs.geometry.dispose();
      hairs.material.dispose();
      m.traverse((o) => {
        if (!o.isMesh) return;
        o.material.dispose();
        o.customDepthMaterial.dispose();
      });
    },
  };
}

// ───────────── 骨格アニメーション付きのリアルなモデル（ネコ・イヌ・人） ─────────────
const protos = {};
// The residents are fitted in metres. Their bind pose is the standing pose.
// The walk already includes the heel/toe contact correction for each pair of shoes.
function resident(gltf, name, i) {
  const scene = gltf.scene.getObjectByName(name);
  const walk = gltf.animations.find(clip => clip.name === 'walk' + i);
  const stand = new THREE.AnimationClip('stand' + i, 1, walk.tracks.map(track => {
    const [node, property] = track.name.split('.');
    const value = scene.getObjectByName(node)[property].toArray();
    return new track.constructor(track.name, [0, 1], value.concat(value));
  }));
  // 実際の人の動きの記録があれば、歩きと待機はそちらを使う
  const hips = scene.getObjectByName('mixamorigHips_' + i).position, real = motions['walk' + i] && motions['idle' + i];
  const clips = real ? { walk: clipFrom(motions['walk' + i], i, hips, 'walk'), run: clipFrom(motions['run' + i] || motions['walk' + i], i, hips, 'run'), stand: clipFrom(motions['idle' + i], i, hips, 'stand') } : { walk, stand };
  return { scene, clips, arm: name, s: 1, off: new THREE.Vector3(), real, hips: hips.clone(), pace: real ? motions['walk' + i].speed : 1.25, dash: real && motions['run' + i]?.speed };
}

/** 読み込んだモデルを登録する（無ければコード生成の簡易モデルを使う） */
export function setCharacterModels(m) {
  try {
    if (m.cat) {
      const clips = Object.fromEntries(m.cat.animations.map(clip => [clip.name, clip]));
      if (['idle', 'walk', 'run', 'leap'].every(name => clips[name])) {
        try { reshapeTail(m.cat.scene, farOf); } catch (e) { console.warn('しっぽは元の形で表示します', e); }
        petSurface(m.cat.scene, true);
        protos.cat = { scene: m.cat.scene, clips, s: 1, off: new THREE.Vector3() };
      }
    }
    if (m.dog) {
      // Tripo の犬はメートル単位・足元原点。旧キャッシュのモデルは簡易表示に戻す。
      const clips = Object.fromEntries(m.dog.animations.map(clip => [clip.name, clip]));
      if (['idle', 'sit', 'walk', 'run'].every(name => clips[name]) && m.dog.scene.getObjectByName('Plume')) {
        petSurface(m.dog.scene, false);
        protos.dog = { scene: m.dog.scene, clips, s: 1, off: new THREE.Vector3() };
      }
    }
    if (m.people) {
      protos.people = ['Man', 'Woman'].map((name, i) => resident(m.people, name, i));
    }
  } catch (e) { console.warn('character models unavailable', e); }
}

function spawn(proto) {
  const root = cloneSkinned(proto.scene);
  root.traverse((o) => {
    if (!o.isMesh) return;
    o.castShadow = o.name !== 'Vibrissae';
    o.receiveShadow = true;
    o.frustumCulled = false;
  });
  const inner = new THREE.Group(); inner.scale.setScalar(proto.s); inner.position.copy(proto.off); inner.add(root);
  const group = new THREE.Group(); group.add(inner);
  const mixer = new THREE.AnimationMixer(root), acts = {};
  for (const k in proto.clips) { acts[k] = mixer.clipAction(proto.clips[k]); acts[k].play(); acts[k].setEffectiveWeight(k === 'walk' ? 1 : 0); }
  const detail = detailControl(group, proto.arm ? 4.8 : 3.5);
  return { group, inner, mixer, acts, detail,
    dispose() {
      root.traverse((o) => { if (o.isSkinnedMesh) o.skeleton.dispose(); });
    },
  };
}
const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);

// 骨を、モデル全体の向き（x:左右 / y:上 / z:前）を基準に追加で回す。素材に無い動きを足すのに使う
const _q = new THREE.Quaternion(), _qp = new THREE.Quaternion(), _ax = new THREE.Vector3();
function twist(bone, root, ax, ay, az, angle) {
  if (!bone || !angle) return;
  _qp.identity(); const chain = [];
  for (let o = bone.parent; o && o !== root; o = o.parent) chain.push(o);
  for (let i = chain.length - 1; i >= 0; i--) _qp.multiply(chain[i].quaternion);
  _q.setFromAxisAngle(_ax.set(ax, ay, az), angle);
  bone.quaternion.premultiply(_qp).premultiply(_q).premultiply(_qp.invert());
}
/** 名前（正規表現も可）で骨を集め、毎フレーム元の姿勢に戻せるようにする */
function rig(m, top, map) {
  const B = {}, all = [];
  for (const k in map) {
    B[k] = [].concat(map[k]).map((n) => { let f = null; top.traverse((o) => { if (!f && o.isBone && (n instanceof RegExp ? n.test(o.name) : o.name === n)) f = o; }); return f; }).filter(Boolean);
    for (const bn of B[k]) { bn.userData.rest = bn.quaternion.clone(); all.push(bn); }
  }
  m.B = B; m.reset = () => { for (const bn of all) bn.quaternion.copy(bn.userData.rest); };
  return B;
}

// この猫の四肢の骨はすべて Root の直下にあるので、座り姿勢を関節の位置（y, z）で直接決め、
// 隣の関節へ向かう角度から回転を求める。
function sitting(root) {
  const all = [], byName = {};
  root.traverse((o) => { if (o.isBone) { all.push(o); byName[o.name] = o; } });
  const saved = all.map((bone) => ({ bone, p: bone.position.clone(), q: bone.quaternion.clone() }));
  const tilt = -.66, pivotY = .205, pivotZ = .105, drop = -.004;
  const swing = (y, z) => {                       // 肩を支点に、腰を床へ下ろす
    const c = Math.cos(tilt), s = Math.sin(tilt), dy = y - pivotY, dz = z - pivotZ;
    return [pivotY + dy * c - dz * s + drop, pivotZ + dy * s + dz * c];
  };
  const goals = [];
  const set = (name, y, z, angle, x = 0) => { const bone = byName[name]; if (bone) goals.push({ bone, y, z, x, angle }); };
  const heading = (a, b) => Math.atan2(b[1] - a[1], b[0] - a[0]);
  const chain = (side, names, stood, sat, spread) => names.forEach((name, i) => {
    const angle = i < names.length - 1 ? heading(sat[i], sat[i + 1]) - heading(stood[i], stood[i + 1]) : 0;
    set(name, ...sat[i], Math.atan2(Math.sin(angle), Math.cos(angle)), side * spread[i]);
  });
  set('Torso', ...swing(.189, 0), tilt);
  const tail = swing(.246, -.142);
  set('TailBase', tail[0], tail[1], -1.15);
  for (const [s, side] of [['L', 1], ['R', -1]]) {
    const at = (n) => { const p = byName[n].position; return [p.y, p.z]; };
    const rear = ['Upper', 'Lower', 'Ankle', 'Paw'].map((n) => `Rear${s}${n}`), fore = ['Upper', 'Lower', 'Ankle', 'Paw'].map((n) => `Fore${s}${n}`);
    const hip = swing(.194, -.101);
    chain(side, rear, rear.map(at), [hip, [hip[0] + .018, hip[1] + .074], [.026, hip[1] + .014], [.014, hip[1] + .068]], [.004, .014, .012, .012]);
    const shoulder = swing(.202, .115);
    chain(side, fore, fore.map(at), [shoulder, [.129, .083], [.049, .092], [.015, .1]], [0, -.004, -.012, -.014]);
  }
  const X = new THREE.Vector3(1, 0, 0), turn = new THREE.Quaternion();
  return {
    restore() { for (const { bone, p, q } of saved) { bone.position.copy(p); bone.quaternion.copy(q); } },
    keep() { for (const { bone, p, q } of saved) { p.copy(bone.position); q.copy(bone.quaternion); } },
    apply(w) {
      for (const { bone, x, y, z, angle } of goals) {
        bone.position.y += (y - bone.position.y) * w;
        bone.position.z += (z - bone.position.z) * w;
        bone.position.x += x * w;
        bone.quaternion.slerp(turn.setFromAxisAngle(X, angle), w);
      }
    },
    tilt,
  };
}

export function makeCat() {
  if (!protos.cat) { const q = buildCat(); return { group: q.group, update: (dt, sp, o) => animateQuad(q, dt, sp, o) }; }
  const m = spawn(protos.cat), root = m.inner.children[0];
  const { walk, run, idle, leap } = m.acts;
  const B = rig(m, root, { neck: 'Neck', head: 'Head', ears: ['EarL', 'EarR'], tail: ['TailBase', 'TailMid', 'TailTip'] });
  const coat = root.getObjectByName('Down');
  if (coat) { coat.castShadow = false; coat.visible = furOn; shells.push(coat); }
  const skin = root.getObjectByName('Mikan');
  if (skin && !lite) {
    const pelt = furShells(skin, isTouch ? 7 : 16);
    skin.parent.add(pelt); pelt.visible = furOn; shells.push(pelt);
  }
  const tail = makeTail(root), seat = sitting(root), chest = root.getObjectByName('Chest');
  const paws = pawShadows(m.group, root, .53);
  walk.paused = run.paused = leap.paused = true;
  const walkPeriod = walk.getClip().duration, runPeriod = run.getClip().duration;
  let time = 0, phase = 0, moving = 0, running = 0, air = 0, still = 0, sit = 0, blink = 2, breath = 0, puff = 0, gaze = 0, gazeUp = 0, bank = 0, squash = 0, fall = 0;
  return { group: m.group, update(dt, speed, o = {}) {
    time += dt;
    const k = 1 - Math.exp(-14 * dt);
    moving += (clamp01(speed / 0.35) - moving) * k;
    running += (clamp01((speed - 0.95) / 1.35) - running) * k;
    air += ((o.air ? 1 : 0) - air) * (1 - Math.exp(-18 * dt));
    // 歩行と走行の位相をそろえ、空中では四肢を伸ばす。
    const stride = THREE.MathUtils.lerp(0.42, 0.77, running);
    phase = (phase + (1 - air) * speed * dt / stride) % 1;
    walk.time = phase * walkPeriod;
    run.time = phase * runPeriod;
    const onFoot = 1 - air;
    idle.setEffectiveWeight((1 - moving) * onFoot);
    walk.setEffectiveWeight(moving * (1 - running) * onFoot);
    run.setEffectiveWeight(moving * running * onFoot);
    leap.setEffectiveWeight(air);
    seat.restore();
    m.mixer.update(dt);
    seat.keep();
    const rest = (1 - moving) * onFoot;
    // しばらく立ち止まると腰を下ろす。動き出せばすぐ立つ
    still = speed < .08 && !o.air && !o.alert ? still + dt : 0;
    sit += ((still > 3.2 ? 1 : 0) - sit) * (1 - Math.exp(-(still > 3.2 ? 3.4 : 16) * dt));
    if (sit > .002) {
      seat.apply(sit);
      twist(B.neck[0], root, 1, 0, 0, -seat.tilt * .62 * sit);
      twist(B.head[0], root, 1, 0, 0, -seat.tilt * .42 * sit);
    }
    // 呼吸は走った直後ほど速い
    puff += ((o.effort || 0) - puff) * (1 - Math.exp(-(o.effort > puff ? 2 : .35) * dt));
    breath += dt * (2.1 + 9 * puff);
    const swell = (.011 + .013 * puff) * Math.sin(breath);
    chest?.scale.set(1 + swell, 1 + swell * .7, 1);
    // 座ってくつろぐと、ゆっくり目を閉じる
    blink -= dt;
    const shut = .17 + .75 * sit;
    if (blink < -shut) blink = 2.2 + 4 * Math.random();
    catLid.value = blink < 0 ? Math.sin(-blink * Math.PI / shut) ** 2 : 0;
    // 気になる相手（獲物・追っ手）へ顔を向ける。いなければ、ときどき辺りを見回す
    const watch = o.look ? 1 : 0, ease = 1 - Math.exp(-7 * dt);
    gaze += ((o.look ? o.look.yaw : Math.sin(time * 1.12) * .28 * rest) - gaze) * ease;
    gazeUp += ((o.look ? o.look.pitch : Math.sin(time * 1.73) * .055 * rest) - gazeUp) * ease;
    twist(B.neck[0], root, 0, 1, 0, gaze * .55);
    twist(B.head[0], root, 0, 1, 0, gaze * .45 * watch);
    twist(B.head[0], root, 1, 0, 0, gazeUp);
    B.ears.forEach((ear, j) => {
      const twitch = Math.max(0, Math.sin(2.3 * time + j * 3.8)) ** 24;
      twist(ear, root, 0, 1, 0, (j ? -1 : 1) * (0.17 * twitch + 0.16 * running));
    });
    if (tail) tail.update(dt, { walk: moving, run: running * moving * onFoot, air, sit, phase, yaw: o.turn || 0 });
    else B.tail.forEach((bone, j) => {
      twist(bone, root, 0, 0, 1, Math.sin(time * (2.04 - .9 * sit) - j * 0.87) * (0.13 + j * 0.042));
      twist(bone, root, 1, 0, 0, (j === 0 ? -0.58 * running * onFoot : 0) + 0.08 * Math.sin(time * 2.9 - j));
    });
    const pitch = Math.max(-0.45, Math.min(0.45, -(o.vy || 0) * 0.07)) * air;
    m.inner.rotation.x += (pitch - m.inner.rotation.x) * k;
    // 走りながら曲がるときは内側へ傾き、着地では一瞬沈む
    bank += (Math.max(-.2, Math.min(.2, -(o.turn || 0) * .035 * running)) - bank) * (1 - Math.exp(-9 * dt));
    m.inner.rotation.z = bank;
    if (o.air) fall = Math.min(fall, o.vy || 0);
    else if (fall < 0) { squash = Math.min(1, -fall / 6); fall = 0; }
    squash *= Math.exp(-9 * dt);
    m.inner.scale.y = protos.cat.s * (1 - .11 * squash);
    paws.update(o.air);
  } };
}
// 足先を追う接地影。振り上げた足の影は小さくする。
function pawShadows(group, root, scale = 1) {
  const feet = ['ForeLPaw', 'ForeRPaw', 'RearLPaw', 'RearRPaw']
    .map(name => root.getObjectByName(name)).filter(Boolean);
  const stamp = makeBlob(.099 * scale, .64);
  stamp.geometry.rotateX(-Math.PI / 2);
  const mesh = new THREE.InstancedMesh(stamp.geometry, stamp.material, feet.length);
  mesh.frustumCulled = false;
  mesh.renderOrder = 2;
  group.add(mesh);
  const pos = new THREE.Vector3(), transform = new THREE.Matrix4();
  return {
    update(air) {
      mesh.visible = !air;
      if (air) return;
      feet.forEach((foot, i) => {
        group.worldToLocal(foot.getWorldPosition(pos));
        const size = clamp01(1.32 - pos.y * 9 / scale);
        transform.makeScale(size * 0.8, 1, size);
        transform.setPosition(pos.x, 0.012, pos.z + 0.008);
        mesh.setMatrixAt(i, transform);
      });
      mesh.instanceMatrix.needsUpdate = true;
    },
    dispose() {
      mesh.dispose();
      mesh.geometry.dispose();
      mesh.material.dispose();
    },
  };
}

// この犬の四肢は各関節が Root の直下。着地した足先を床の座標に
// 留めて、旋回や歩走切り替えで生じるずれを脚全体に分配する。
function dogFootwork(root) {
  const base = root.getObjectByName('Root');
  const legs = ['ForeL', 'ForeR', 'RearL', 'RearR'].map(prefix => {
    const joints = ['Upper', 'Lower', 'Ankle', 'Paw'].map(part => root.getObjectByName(prefix + part));
    return { joints, pose: joints.map(b => b.position.clone()), fixed: false,
      anchor: new THREE.Vector3(), offset: new THREE.Vector3() };
  });
  const weights = [.08, .32, .76, 1];
  const inverse = new THREE.Matrix4(), delta = new THREE.Vector3();
  return {
    reset() {
      for (const leg of legs) leg.joints.forEach((b, i) => b.position.copy(leg.pose[i]));
    },
    apply(dt, active, phase, pivot) {
      base.updateWorldMatrix(true, false);
      inverse.copy(base.matrixWorld).invert();
      legs.forEach((leg, index) => {
        const { joints, pose, anchor, offset } = leg;
        joints.forEach((b, i) => pose[i].copy(b.position));
        const paw = pose[3];
        // その場の方向転換でも対角の足を交互に踏み替える。
        const beat = Math.sin(phase * 2 * Math.PI) * (index === 0 || index === 3 ? 1 : -1);
        const lift = Math.max(0, beat) * .052 * pivot;
        if (active && paw.y + lift < .044) {
          if (!leg.fixed) anchor.copy(paw).add(offset).applyMatrix4(base.matrixWorld);
          offset.copy(anchor).applyMatrix4(inverse).sub(paw);
          offset.y = 0;
          offset.clampLength(0, .052);
          leg.fixed = true;
        } else {
          leg.fixed = false;
          offset.multiplyScalar(Math.exp(-28 * dt));
        }
        delta.copy(offset).y = lift;
        joints.forEach((b, i) => b.position.addScaledVector(delta, weights[i]));
      });
    },
  };
}

export function makeDog(i = 0) {
  if (!protos.dog) {
    const q = buildDog(i);
    return { group: q.group, update: (dt, sp, o) => animateQuad(q, dt, sp, o) };
  }
  const m = spawn(protos.dog), root = m.inner.children[0];
  const { walk, run, idle, sit } = m.acts;
  const B = rig(m, root, {
    torso: 'Torso', chest: 'Chest', neck: 'Neck', head: 'Head', jaw: 'Jaw',
    ears: ['EarL', 'EarR'], tail: ['TailBase', 'TailMid', 'TailTip'],
  });
  const feet = dogFootwork(root);
  const bones = Object.values(B).flat();
  const paws = pawShadows(m.group, root);
  const plume = root.getObjectByName('Plume');
  plume.castShadow = false;
  const walkDuration = walk.getClip().duration, runDuration = run.getClip().duration;
  walk.paused = run.paused = true;
  let phase = 0, time = Math.random() * 3, moving = 0, running = 0, sitting = 0;
  let wag = 0, wagPhase = time, look = 0, pitch = 0, bark = 0, sniff = 0;
  let turn = 0, pivot = 0, lastSpeed = 0, lean = 0, duck = 0;
  idle.time = sit.time = time;
  return {
    group: m.group,
    setDistance: m.detail.setDistance,
    dispose() {
      paws.dispose();
      m.dispose();
    },
    update(dt, speed, o = {}) {
      time += dt;
      const k = 1 - Math.exp(-12 * dt);
      moving += (clamp01(speed / 0.45) - moving) * k;
      running += (clamp01((speed - 1.65) / 1.25) - running) * k;
      sitting += ((o.rest ? 1 : 0) - sitting) * (1 - Math.exp(-dt * (o.rest ? 5 : 11)));

      // 歩幅は GLB の接地中に足が戻る距離から換算。歩行と走行の位相をそろえる。
      const stride = THREE.MathUtils.lerp(0.85, 1.56, running);
      turn += (THREE.MathUtils.clamp((o.turning || 0) / 4, -1, 1) - turn) * k;
      const turningInPlace = Math.abs(turn) * (1 - THREE.MathUtils.smoothstep(speed, .08, .88));
      pivot += (turningInPlace - pivot) * k;
      phase = (phase + (speed / stride + 2.3 * pivot) * dt) % 1;
      walk.time = phase * walkDuration;
      run.time = phase * runDuration;
      walk.setEffectiveWeight(moving * (1 - running));
      run.setEffectiveWeight(moving * running);
      sit.setEffectiveWeight((1 - moving) * sitting);
      idle.setEffectiveWeight((1 - moving) * (1 - sitting));
      m.reset();
      feet.reset();
      m.mixer.update(dt);
      // 上書き前の回転を保存し、視線やしっぽの動きが次のフレームに累積するのを防ぐ。
      for (const bone of bones) bone.userData.rest.copy(bone.quaternion);

      feet.apply(dt, sitting < .12 && (moving > .06 || pivot > .05), phase, pivot);

      // 加減速時の重心移動、旋回時の内傾。頭は進路を先読みして先に向ける。
      const accel = THREE.MathUtils.clamp((speed - lastSpeed) / Math.max(.001, dt * 10), -1, 1);
      lastSpeed = speed;
      lean += (accel - lean) * k;
      twist(B.torso[0], root, 1, 0, 0, -.063 * lean);
      twist(B.torso[0], root, 0, 0, 1, -.115 * turn * moving);
      twist(B.chest[0], root, 0, 1, 0, .085 * turn);
      sniff += ((o.sniff ? 1 : 0) - sniff) * (1 - Math.exp(-7 * dt));
      look += ((o.look || 0) + .28 * sniff * Math.sin(5 * time) - look) * k;
      pitch += (THREE.MathUtils.clamp(o.pitch || 0, -.72, .44) - pitch) * k;
      bark += ((o.bark ? 1 : 0) - bark) * (1 - Math.exp(-24 * dt));
      duck += ((o.duck || 0) - duck) * (1 - Math.exp(-11 * dt));
      const nod = pitch * .83 * (1 - duck) + .95 * duck + sniff * (.68 + .05 * Math.sin(time * 15)) - .11 * bark;
      twist(B.neck[0], root, 0, 1, 0, look * .48);
      twist(B.head[0], root, 0, 1, 0, look * .32);
      twist(B.neck[0], root, 1, 0, 0, nod * .66);
      twist(B.head[0], root, 1, 0, 0, nod * .34);
      twist(B.jaw[0], root, 1, 0, 0, .21 * bark + running * (.047 + .031 * Math.sin(time * 17)));

      // 耳は着地のリズムに遅れて揺れ、尾は付け根から先へ波を送る。
      B.ears.forEach((ear, j) => {
        const flap = Math.sin(phase * 4 * Math.PI - .8 - j * .34);
        twist(ear, root, 1, 0, 0, moving * ((.06 + .095 * running) * flap + .13 * running));
        twist(ear, root, 0, 0, 1, -.14 * turn + (j ? -1 : 1) * (.07 * bark + .064 * running * flap));
      });
      wag += ((o.wag ? 1 : o.alert ? .64 : .24) - wag) * k;
      wagPhase += dt * (4.1 + 7 * wag + .72 * Math.sin(time * 2.3));
      B.tail.forEach((bone, j) => {
        const swing = Math.sin(wagPhase - j * .68) * wag * (.27 - j * .04);
        twist(bone, root, 0, 1, 0, swing * (1 - .48 * running) - .15 * turn);
        twist(bone, root, 1, 0, 0, .04 * Math.sin(wagPhase * .53 - j * .65) + .073 * wag);
      });
      paws.update();
    },
  };
}

// 肩・肘・手首を猫の方へ向ける。肘は体の外側・下側へ曲げ、腕は伸縮させない。
function reachingArm(B) {
  const shoulder = B.arms[1], elbow = B.fore[1], hand = B.hand[0], finger = B.tip[0];
  const origin = new THREE.Vector3(), goal = new THREE.Vector3(), direction = new THREE.Vector3();
  const pole = new THREE.Vector3(), from = new THREE.Vector3(), to = new THREE.Vector3();
  const delta = new THREE.Quaternion(), parent = new THREE.Quaternion();
  function point(bone, end, aim, weight) {
    bone.getWorldPosition(from);
    end.getWorldPosition(to).sub(from).normalize();
    bone.parent.getWorldQuaternion(parent);
    delta.setFromUnitVectors(to, aim).multiply(parent).premultiply(parent.invert());
    delta.multiply(bone.quaternion);
    bone.quaternion.slerp(delta, weight);
  }
  return (cat, yaw, weight) => {
    if (!shoulder || !elbow || !hand || !finger || !weight) return;
    shoulder.getWorldPosition(origin);
    const upper = elbow.getWorldPosition(from).distanceTo(origin);
    const lower = hand.getWorldPosition(to).distanceTo(from) + finger.getWorldPosition(from).distanceTo(to);
    goal.set(cat.x, cat.y + 0.17, cat.z);
    direction.subVectors(goal, origin);
    const d = THREE.MathUtils.clamp(direction.length(), Math.abs(upper - lower) + 0.01, upper + lower - 0.002);
    direction.normalize();
    pole.set(-0.6 * Math.cos(yaw), -1, 0.6 * Math.sin(yaw));
    pole.addScaledVector(direction, -pole.dot(direction)).normalize();
    const along = (upper * upper + d * d - lower * lower) / (2 * d);
    pole.multiplyScalar(Math.sqrt(Math.max(0, upper * upper - along * along)));
    pole.addScaledVector(direction, along).normalize();
    point(shoulder, elbow, pole, weight);
    elbow.getWorldPosition(origin);
    direction.subVectors(goal, origin).normalize();
    point(elbow, hand, direction, weight);
    point(hand, finger, direction, weight);
  };
}

export function makePerson(i = 0) {
  if (!protos.people) { const q = buildPerson(i); return { group: q.group, update: (dt, sp, o) => animatePerson(q, dt, sp, o?.chase, o) }; }
  const p = protos.people[i % 2], m = spawn(p), root = m.inner.children[0], a = m.acts.walk, dur = a.getClip().duration; a.time = 0;
  const top = root.getObjectByName(p.arm);
  const pair = part => ['Left', 'Right'].map(side => new RegExp('^mixamorig' + side + part + '_[0-9]+$'));
  const B = rig(m, top, {
    neck: /^mixamorigNeck_\d+$/,
    spine: /^mixamorigSpine_\d+$/, spine2: /^mixamorigSpine2_\d+$/, spine1: /^mixamorigSpine1_\d+$/, clavicle: pair('Shoulder'), head: /^mixamorigHead_\d+$/,
    hips: /^mixamorigHips_\d+$/, thighs: pair('UpLeg'), shins: pair('Leg'), feet: pair('Foot'),
    arms: pair('Arm'), fore: pair('ForeArm'), hand: /^mixamorigRightHand_\d+$/, tip: /^mixamorigRightHandMiddle3_\d+$/, hands: pair('Hand'), knuckles: pair('HandMiddle1'), tips: pair('HandMiddle3'),
  });
  const aim = reachingArm(B), arms = makeArms(m.group, B), who = i % 2;
  const real = p.real, sample = real && makeSampler(top, who), feet = real && makeFeet(m.group, m.inner, B);
  const hips = B.hips[0], hipsRest = hips.position.clone(), move = new THREE.Vector3(); let rising = 0, seated = 0, seatT = Math.random() * 3;
  // 走りは歩行を土台に、脚の振りを大きくして作る（歩きの早回しに見えないように）
  const legs = [...B.thighs, ...B.shins].map(bone => ({ bone, stand: bone.quaternion.clone() }));
  const dq = new THREE.Quaternion();
  function stretchStride(gain) {
    for (const { bone, stand } of legs) {
      dq.copy(stand).invert().multiply(bone.quaternion); if (dq.w < 0) dq.set(-dq.x, -dq.y, -dq.z, -dq.w);
      const half = Math.acos(Math.min(1, dq.w)), k = half > 1e-4 ? Math.sin(half * gain) / Math.sin(half) : gain;
      dq.set(dq.x * k, dq.y * k, dq.z * k, Math.cos(half * gain)).normalize();
      bone.quaternion.copy(stand).multiply(dq);
    }
  }
  const poses = { work: 0, type: 0, sit: 0, phone: 0, startle: 0, hips: 0, fret: 0 };
  const dash = p.dash ? m.acts.run : null; if (dash) a.paused = dash.paused = true;
  let sit = 0, sprint = 0, phase = 0;
  const ankle = new THREE.Vector3(), moved = new THREE.Vector3();
  let squat = 0, lean = 0, gaze = 0, table = null;
  const head = new THREE.Vector3();
  const shoulder = B.arms[1], shoulderRest = shoulder.position.clone();
  // Keep a head-sized clearance from the closest edge during the whole
  // crouch, including the recovery if the cat escapes mid-reach.
  function clearTable() {
    if (!table) return;
    const { x0, x1, z0, z1, y1 } = table;
    for (let j = 0; j < 9; j++) {
      B.head[0].localToWorld(head.set(0, .045, .018));
      const dx = head.x - THREE.MathUtils.clamp(head.x, x0, x1);
      const dz = head.z - THREE.MathUtils.clamp(head.z, z0, z1);
      const gap = Math.hypot(dx, dz, Math.max(0, head.y - y1));
      if (gap >= .235) break;
      // Rotate the trunk back around the waist, leaving both feet planted.
      const lift = Math.min(.15, (.24 - gap) * 2.3);
      twist(B.spine[0], root, 1, 0, 0, -lift);
      twist(B.neck[0], root, 1, 0, 0, lift * .52);
    }
  }
  const face = portraitSurface(top, i % 2);
  const curl = B.tip[0].parent;
  let T = Math.random() * 9, reach = 0, down = 0, look = 0, idle = 1;
  const palm = new THREE.Vector3();
  /** 右の手のひらの位置 */
  const hand = out => B.hand[0].getWorldPosition(out).lerp(B.tip[0].getWorldPosition(palm), .6);
  return { group: m.group, hand, arms, setDistance: m.detail.setDistance, dispose() { face.dispose(); m.dispose(); }, update(dt, sp, o = {}) {
    T += dt;
    idle += ((sp < 0.1 ? 1 : 0) - idle) * (1 - Math.exp(-dt*13));
    if (dash) {                              // 歩きと走りは、同じ足が出る位相にそろえて混ぜる
      const stride = THREE.MathUtils.lerp(p.pace * dur, p.dash * dash.getClip().duration, sprint);
      phase = (phase + Math.min(2.1, sp / stride) * dt) % 1; a.time = phase * dur; dash.time = phase * dash.getClip().duration;
    } else a.timeScale = sp < 0.1 ? .35 : Math.min(2.4, sp / (p.pace + .5 * sprint));
    sprint += (THREE.MathUtils.smoothstep(sp, 2.1, 3.4) - sprint) * (1 - Math.exp(-dt * 9));
    for (const key in poses) poses[key] += ((o.pose === key ? 1 : 0) - poses[key]) * (1 - Math.exp(-dt * (key === 'startle' ? 16 : 6)));
    sit = real ? 0 : THREE.MathUtils.smoothstep(o.sit || 0, 0, 1);
    a.setEffectiveWeight((1 - idle) * (dash ? 1 - sprint : 1)); dash?.setEffectiveWeight((1 - idle) * sprint);
    m.acts.stand.setEffectiveWeight(idle);
    curl.quaternion.identity();
    m.reset(); hips.position.copy(hipsRest);
    m.mixer.update(dt); hipsRest.copy(hips.position);
    // A constant clip can skip rewriting unchanged tracks. Restore only the
    // per-frame additive posing before evaluating the next animation sample.
    for (const bones of Object.values(B)) {
      for (const bone of bones) bone.userData.rest.copy(bone.quaternion);
    }
    const k = Math.min(1, dt * 6);
    reach += ((o.reach || 0) - reach) * k;
    down += ((o.chase ? 1 : 0) - down) * k;

    look += ((o.look || 0) - look) * k;
    gaze += (THREE.MathUtils.clamp(o.pitch || 0, -.36, 1.05) - gaze) * k;

    face.update(dt, o.mood);
    curl.rotation.z = 0.16 * (1 - reach) + 0.24 * THREE.MathUtils.smoothstep(o.reach || 0, .82, 1);
    if (sprint > .01 && !dash) stretchStride(1 + .48 * sprint);
    const stride = a.time / dur * Math.PI * 2;
    m.inner.position.copy(p.off);
    if (!dash) m.inner.position.y += .035 * sprint * Math.abs(Math.sin(stride));
    if (real && o.sit > 0) {                 // 座る・立つ：記録を進み具合 o.sit に合わせて読む
      const k = 1 - Math.exp(-dt * 9), down = motions['sit' + who], up = motions['rise' + who];
      rising += ((o.rise ? 1 : 0) - rising) * k; seated += ((o.sit >= 1 ? 1 : 0) - seated) * (1 - Math.exp(-dt * 3)); seatT += dt;
      const w = THREE.MathUtils.smoothstep(o.sit, 0, .1);
      sample(down, o.sit * down.length, w, move); ankle.copy(move);
      if (rising > .002) { sample(up, (1 - o.sit) * up.length, w * rising, move); ankle.lerp(move, rising); }
      sample(motions['seated' + who], seatT, seated, null, /Leg|Foot/);
      hips.position.lerp(moved.copy(p.hips).add(ankle), w);
    } else rising = seated = 0;
    if (sit > .001) {                       // 足首を残したまま、腰を後ろの座面に下ろす
      m.group.updateWorldMatrix(true, true);
      m.group.worldToLocal(B.feet[0].getWorldPosition(ankle));
      for (let i = 0; i < 2; i++) { twist(B.thighs[i], root, 1, 0, 0, -1.46 * sit); twist(B.shins[i], root, 1, 0, 0, 1.46 * sit); }
      m.group.updateWorldMatrix(true, true);
      m.group.worldToLocal(B.feet[0].getWorldPosition(moved));
      m.inner.position.add(ankle.sub(moved));
    }
    // 膝を曲げた分だけ腰を下げ、足首が元の位置に残るようにする。
    const target = o.target;
    const progress = target ? THREE.MathUtils.smoothstep(o.reach, 0, 0.9) : 0;
    const depth = target ? clamp01((0.9 - target.y) / 0.9) : 0;
    if (o.table) table = o.table;
    else if (squat < .01 || target) table = null;
    squat += (((o.crouch || 0) * 1.06 || (o.pose === 'crouch' ? .8 : 0) || depth * 0.7 * progress) - squat) * Math.min(1, dt * 14);
    lean += ((o.pose === 'crouch' ? .5 : (0.68 + 0.45 * depth - 0.56 * (o.crouch || 0)) * progress) - lean) * Math.min(1, dt * 14);
    if ((squat > 0.001 || lean > 0.001) && B.feet.length === 2) {
      m.group.worldToLocal(B.feet[0].getWorldPosition(ankle));
      twist(B.hips[0], root, 1, 0, 0, lean);
      for (let i = 0; i < 2; i++) {
        twist(B.thighs[i], root, 1, 0, 0, -lean - 1.63 * squat);
        twist(B.shins[i], root, 1, 0, 0, 2.31 * squat);
        twist(B.feet[i], root, 1, 0, 0, -0.68 * squat);
      }
      m.group.worldToLocal(B.feet[0].getWorldPosition(moved));
      m.inner.position.add(ankle.sub(moved));
    }
    const turn = real ? 0 : Math.min(1, sp / 1.25) * Math.sin(stride);
    twist(B.spine2[0], root, 0, 1, 0, 0.042 * turn);
    twist(B.head[0], root, 0, 1, 0, -0.032 * turn);
    twist(B.spine[0], root, 1, 0, 0, 0.11 * down * (dash ? 1 - sprint : 1) + 0.18 * reach);
    twist(B.spine2[0], root, 1, 0, 0, 0.11 * reach + Math.sin(T * 1.5) * 0.014);
    const swing = dash ? 0 : down;
    // 追跡中は腕を振り、手が届く距離で片手を前に出す。
    twist(B.arms[0], root, 1, 0, 0, 0.28 * reach - 0.06 * swing * Math.sin(stride));
    twist(B.arms[1], root, 1, 0, 0, -0.86 * reach + 0.06 * swing * Math.sin(stride));
    const jog = THREE.MathUtils.smoothstep(sp, 1.35, 2.55) * (1 - reach) * (dash ? .5 * (1 - sprint) : 1);
    twist(B.fore[0], root, 1, 0, 0, -.57 * jog);
    twist(B.fore[1], root, 1, 0, 0, -.26 * reach - .57 * jog);
    // Let the neck share the turn. Compensate for the forward tilt of
    // the torso so the face stays directed toward the cat when crouching.
    const pitch = .63 * gaze - .09 * down - .71 * lean - .24 * squat - .16 * reach;
    twist(B.neck[0], root, 1, 0, 0, pitch * .34);
    twist(B.head[0], root, 1, 0, 0, pitch * .66);
    twist(B.neck[0], root, 0, 1, 0, .22 * look);
    twist(B.head[0], root, 0, 0, 1, .15 * poses.phone);          // 受話器のほうへ首をかしげる
    twist(B.arms[0], root, 1, 0, 0, -lean + 0.48 * squat);
    twist(B.fore[0], root, 1, 0, 0, -1.14 * squat);
    twist(B.head[0], root, 0, 1, 0, 0.62 * look + Math.sin(T * 0.54) * 0.096 * idle * (1 - down));
    // Lower the reaching shoulder and open the other arm outside the knee.
    const stretch = squat * reach;
    const shoulderTurn = .53 * stretch;
    shoulder.position.copy(shoulderRest);
    shoulder.position.z += .045 * stretch;
    shoulder.position.y -= .036 * stretch;
    twist(B.arms[0], root, 0, 0, 1, .23 * squat);
    twist(B.spine2[0], root, 0, 0, 1, .38 * stretch);
    twist(B.neck[0], root, 0, 0, 1, -.28 * stretch);
    twist(B.spine2[0], root, 0, 1, 0, shoulderTurn);
    twist(B.head[0], root, 0, 1, 0, -shoulderTurn);
    // 家事・読書などの前かがみ。手の位置は arms.js が決める
    twist(B.spine[0], root, 1, 0, 0, .16 * poses.work + .17 * poses.type - .10 * poses.sit);
    // 驚き：のけぞって肩が上がる　叱る：前へ乗り出して首を振る　困る：うなだれて首を振る
    const { startle, hips: scold, fret } = poses;
    if (startle + scold + fret > .004) {
      twist(B.spine[0], root, 1, 0, 0, -.13 * startle + .07 * scold + .13 * fret);
      twist(B.spine2[0], root, 1, 0, 0, -.05 * startle + .13 * fret);
      twist(B.head[0], root, 1, 0, 0, .06 * startle + .10 * scold + .20 * fret);
      twist(B.head[0], root, 0, 1, 0, Math.sin(T * 9) * .09 * scold + Math.sin(T * 5.2) * .13 * fret);
      B.clavicle.forEach((bone, j) => twist(bone, root, 0, 0, 1, (j ? -1 : 1) * (.16 * startle + .10 * fret)));
    }
    clearTable();
    feet && feet.update(dt, sp < .1 ? 1 : 0);
    arms.update(dt, o.hands, o.at, 1 - Math.max(reach, progress));
    if (target) aim(target, m.group.rotation.y, progress);
  } };
}
