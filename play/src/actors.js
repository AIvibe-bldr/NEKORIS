// キャラクターのモデルとアニメーション（ネコ・イヌ・ネズミ・人・ロボット掃除機）
import { petSurface, detailControl, mouseCoat, portraitSurface, whiskers } from './detail.js?v=11';
import * as THREE from '../vendor/three.module.min.js';
import { rng } from './world.js?v=11';
import { clone as cloneSkinned } from '../vendor/SkeletonUtils.js';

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
  g.fillStyle = '#e8362a'; g.beginPath(); g.arc(32, 32, 28, 0, 7); g.fill();
  g.fillStyle = '#fff'; g.font = 'bold 46px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('!', 32, 35);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, depthTest: false, toneMapped: false }));
  s.scale.setScalar(0.28); s.visible = false; s.renderOrder = 10;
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
const _box = new THREE.Box3(), _v = new THREE.Vector3(), _c = new THREE.Vector3();

/** モデルを歩行ポーズで測り、足元を原点・指定の高さになるよう正規化する */
function prep(scene, clips, height, under) {
  const top = under ? scene.getObjectByName(under) : scene;
  const mixer = new THREE.AnimationMixer(scene), a = mixer.clipAction(clips.walk);
  a.play(); mixer.setTime(clips.walk.duration * 0.25); scene.updateMatrixWorld(true);
  _box.makeEmpty();
  top.traverse((o) => { if (o.isSkinnedMesh) { o.computeBoundingBox(); _box.union(o.boundingBox.clone().applyMatrix4(o.matrixWorld)); } });
  mixer.stopAllAction(); mixer.uncacheRoot(scene);
  _box.getSize(_v); _box.getCenter(_c);
  const s = height / _v.y;
  scene.traverse((o) => { if (o.isMesh) for (const m of [].concat(o.material)) { m.emissiveMap = null; if (m.emissive) m.emissive.set(0); m.metalness = 0; m.metalnessMap = null; m.roughness = Math.max(m.roughness, 0.75); } });
  return { scene, clips, s, off: new THREE.Vector3(-_c.x * s, -_box.min.y * s, -_c.z * s) };
}


// Both feet rest on the floor in the neutral pose. The separate clip can fade
// into any frame of the walk without holding a half-completed stride.
function standingPose(p, arm, walk, lady) {
  const mixer = new THREE.AnimationMixer(p.scene);
  const action = mixer.clipAction(walk).play();
  mixer.setTime(0);
  let skeleton, hips;
  const shoes = [];
  arm.traverse(node => {
    if (node.isSkinnedMesh) {
      skeleton = node.skeleton;
      if (['Material.009','Material.006'].includes(node.material.name)) shoes.push(node);
    }
  });
  const targets = new Map();
  const q = new THREE.Quaternion(), parent = new THREE.Quaternion();
  for (const [index,bone] of skeleton.bones.entries()) {
    const part = bone.name.replace(/^mixamorig/,'').replace(/_\d+$/, '');
    const sign = part.startsWith('Left') ? 1 : -1;
    const key = part.replace(/^(Left|Right)/, '');
    const angles = {
      Hips: [0,0,0], Spine: [0,0,0], Spine1: [0,0,0], Spine2: [0,0,0],
      Neck: [0,0,0], Head: [.012,0,0], Shoulder: [0,0,0],
      Arm: [lady ? -.023 : .02, -.04*sign, (lady ? -.234 : -.24)*sign],
      ForeArm: [lady ? .078 : .003, -.16*sign, (lady ? -.35 : -.33)*sign],
      Hand: [lady ? -.226 : -.244, -.07*sign, -.144*sign],
      UpLeg: [.0,.04*sign, (lady ? -.056 : -.042)*sign],
      Leg: [-.014,.05*sign, (lady ? -.057 : -.037)*sign],
      Foot: [0,.056*sign,0], ToeBase: [0,.056*sign,0]
    }[key];
    if (!angles) continue;
    if (key === 'Hips') hips=bone;
    q.setFromRotationMatrix(new THREE.Matrix4().extractRotation(skeleton.boneInverses[index])).invert();
    q.premultiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(...angles)));
    bone.parent.getWorldQuaternion(parent);
    bone.quaternion.copy(parent.invert().multiply(q));
    targets.set(bone.name+'.quaternion',bone.quaternion.toArray());
  }
  const idle = new THREE.AnimationClip('stand'+Number(lady),1,walk.tracks.map(t=>{
    const value=targets.get(t.name) || Array.from(t.values.slice(0,t.getValueSize()));
    return new t.constructor(t.name,[0,1],value.concat(value));
  }));
  action.stop();mixer.clipAction(idle).play();mixer.setTime(0);p.scene.updateMatrixWorld(true);
  const bounds=new THREE.Box3();
  arm.traverse(o=>{if(o.isSkinnedMesh){o.computeBoundingBox();bounds.union(o.boundingBox.clone().applyMatrix4(o.matrixWorld));}});
  p.s=(lady?1.63:1.76)/(bounds.max.y-bounds.min.y);
  hips.getWorldPosition(p.off);p.off.y=bounds.min.y;p.off.multiplyScalar(-p.s);
  p.clips.stand=idle;
  mixer.stopAllAction();
  // Precompute the lowest sole point through one cycle, once per model.
  const count=32, sole = new THREE.Vector3();
  action.reset().play().setEffectiveWeight(.86);
  mixer.clipAction(idle).reset().play().setEffectiveWeight(.14);
  p.ground = [];
  for (let frame=0;frame<count;frame++) {
    mixer.setTime(frame*walk.duration/count);
    p.scene.updateMatrixWorld(true);
    let low=Infinity;
    for (const shoe of shoes) {
      const size=shoe.geometry.attributes.position.count;
      for(let k=0;k<size;k++) {
        shoe.getVertexPosition(k,sole).applyMatrix4(shoe.matrixWorld);
        low=Math.min(low,sole.y);
      }
    }
    p.ground.push(-low*p.s);
  }
  mixer.stopAllAction();mixer.uncacheRoot(p.scene);
}

const peopleFabrics = {
  'Material.001': 0x96a69a, 'Material.005': 0xc9c7b8, 'Material.003': 0x38333c, 'Material.006': 0x29262a,
};
const SCLERA = new Set(['material', 'Eye.004']);
const SKIN = new Set(['Material.004', 'Material.008', 'Material.007', 'Material.010']);

function shadePeople(scene) {
  scene.traverse((o) => {
    if (!o.isMesh) return;
    const mat = o.material;
    if (peopleFabrics[mat.name]) {
      mat.color.setHex(peopleFabrics[mat.name]);
      mat.roughness = 0.93;
      if (cloth) {
        if (mat.name === 'Material.001' || mat.name === 'Material.005') mat.map = cloth.shirt || null;
        mat.normalMap = cloth.nor_gl;
        mat.normalScale.set(0.28, 0.28);
      }
    } else if (SKIN.has(mat.name)) {
      mat.color.lerp(new THREE.Color(0xc98e76), 0.3);
      mat.roughness = 0.59;
    } else if (SCLERA.has(mat.name) || mat.name.startsWith('EyeBlack')) {
      if (SCLERA.has(mat.name)) mat.color.setHex(0xd6cfc5);
      else mat.color.setHex(0x201a16);
      mat.roughness = 0.29;
    }
    portraitSurface(mat);
  });
}

/** 読み込んだモデルを登録する（無ければコード生成の簡易モデルを使う） */
export function setCharacterModels(m) {
  try {
    if (m.cat) {
      const clips = Object.fromEntries(m.cat.animations.map(clip => [clip.name, clip]));
      if (['idle', 'walk', 'run', 'leap'].every(name => clips[name])) {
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
      const sc = m.people.scene, clip = m.people.animations[0], arms = ['Armature_175', 'Armature__94'];
      protos.people = arms.map((name, i) => {
        const arm = sc.getObjectByName(name), names = new Set(); arm.traverse((o) => names.add(o.name));
        const walk = new THREE.AnimationClip('walk' + i, clip.duration, clip.tracks.filter((t) => names.has(t.name.slice(0, t.name.lastIndexOf('.')))));
        const p = prep(sc, { walk }, i ? 1.63 : 1.76, name); p.hide = arms[1 - i]; p.arm = name;
        standingPose(p,arm,walk,i===1);
        return p;
      });
      shadePeople(sc);
    }
  } catch (e) { console.warn('character models unavailable', e); }
}

function spawn(proto) {
  const root = cloneSkinned(proto.scene);
  if (proto.hide) root.getObjectByName(proto.hide).visible = false;
  root.traverse((o) => {
    if (!o.isMesh) return;
    o.castShadow = o.name !== 'Vibrissae';
    o.receiveShadow = !!proto.arm || proto === protos.dog;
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

export function makeCat() {
  if (!protos.cat) { const q = buildCat(); return { group: q.group, update: (dt, sp, o) => animateQuad(q, dt, sp, o) }; }
  const m = spawn(protos.cat), root = m.inner.children[0];
  const { walk, run, idle, leap } = m.acts;
  const B = rig(m, root, { neck: 'Neck', head: 'Head', ears: ['EarL', 'EarR'], tail: ['TailBase', 'TailMid', 'TailTip'] });
  const bones = Object.values(B).flat();
  const coat = root.getObjectByName('Down');
  if (coat) { coat.castShadow = false; coat.visible = furOn; shells.push(coat); }
  walk.paused = run.paused = leap.paused = true;
  const walkPeriod = walk.getClip().duration, runPeriod = run.getClip().duration;
  let time = 0, phase = 0, moving = 0, running = 0, air = 0;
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
    m.reset();
    m.mixer.update(dt);
    for (const bone of bones) bone.userData.rest.copy(bone.quaternion);
    const rest = (1 - moving) * onFoot;
    twist(B.neck[0], root, 0, 1, 0, Math.sin(time * 1.12) * 0.28 * rest);
    twist(B.head[0], root, 1, 0, 0, Math.sin(time * 1.73) * 0.055 * rest);
    B.ears.forEach((ear, j) => {
      const twitch = Math.max(0, Math.sin(2.3 * time + j * 3.8)) ** 24;
      twist(ear, root, 0, 1, 0, (j ? -1 : 1) * (0.17 * twitch + 0.16 * running));
    });
    B.tail.forEach((bone, j) => {
      twist(bone, root, 0, 0, 1, Math.sin(time * 2.04 - j * 0.87) * (0.13 + j * 0.042));
      twist(bone, root, 1, 0, 0, (j === 0 ? -0.58 * running * onFoot : 0) + 0.08 * Math.sin(time * 2.9 - j));
    });
    const pitch = Math.max(-0.45, Math.min(0.45, -(o.vy || 0) * 0.07)) * air;
    m.inner.rotation.x += (pitch - m.inner.rotation.x) * k;
  } };
}
// 足先を追う接地影。振り上げた足の影は小さくする。
function pawShadows(group, root) {
  const feet = ['ForeLPaw', 'ForeRPaw', 'RearLPaw', 'RearRPaw']
    .map(name => root.getObjectByName(name)).filter(Boolean);
  const stamp = makeBlob(0.095, 0.52);
  stamp.geometry.rotateX(-Math.PI / 2);
  const mesh = new THREE.InstancedMesh(stamp.geometry, stamp.material, feet.length);
  mesh.frustumCulled = false;
  mesh.renderOrder = 2;
  group.add(mesh);
  const pos = new THREE.Vector3(), transform = new THREE.Matrix4();
  return {
    update() {
      feet.forEach((foot, i) => {
        group.worldToLocal(foot.getWorldPosition(pos));
        const size = clamp01(1.27 - pos.y * 8);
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

export function makeDog(i = 0) {
  if (!protos.dog) {
    const q = buildDog(i);
    return { group: q.group, update: (dt, sp, o) => animateQuad(q, dt, sp, o) };
  }
  const m = spawn(protos.dog), root = m.inner.children[0];
  const { walk, run, idle, sit } = m.acts;
  const B = rig(m, root, { neck: 'Neck', head: 'Head', jaw: 'Jaw', tail: ['TailBase', 'TailMid', 'TailTip'] });
  const bones = Object.values(B).flat();
  const paws = pawShadows(m.group, root);
  const plume = root.getObjectByName('Plume');
  plume.castShadow = false;
  const walkDuration = walk.getClip().duration, runDuration = run.getClip().duration;
  walk.paused = run.paused = true;
  let phase = 0, time = Math.random() * 3, moving = 0, running = 0, sitting = 0;
  let wag = 0, look = 0, up = 0, bark = 0;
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
      phase = (phase + speed * dt / stride) % 1;
      walk.time = phase * walkDuration;
      run.time = phase * runDuration;
      walk.setEffectiveWeight(moving * (1 - running));
      run.setEffectiveWeight(moving * running);
      sit.setEffectiveWeight((1 - moving) * sitting);
      idle.setEffectiveWeight((1 - moving) * (1 - sitting));
      m.reset();
      m.mixer.update(dt);
      // 上書き前の回転を保存し、視線やしっぽの動きが次のフレームに累積するのを防ぐ。
      for (const bone of bones) bone.userData.rest.copy(bone.quaternion);

      wag += ((o.wag || o.alert ? 1 : 0.2) - wag) * k;
      look += ((o.look || 0) - look) * k;
      up += ((o.wag ? 1 : 0) - up) * k;
      bark += ((o.bark ? 1 : 0) - bark) * k;
      twist(B.neck[0], root, 0, 1, 0, look * 0.37);
      twist(B.head[0], root, 0, 1, 0, look * 0.21);
      twist(B.neck[0], root, 1, 0, 0, -0.32 * up);
      twist(B.jaw[0], root, 1, 0, 0, 0.17 * bark + 0.035 * running * Math.sin(time * 17));
      B.tail.forEach((bone, j) => {
        const angle = Math.sin(time * 9 - j * 0.61) * wag * (0.24 - j * 0.035);
        twist(bone, root, 0, 1, 0, angle);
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
    spine: /^mixamorigSpine_\d+$/, spine2: /^mixamorigSpine2_\d+$/, head: /^mixamorigHead_\d+$/,
    hips: /^mixamorigHips_\d+$/, thighs: pair('UpLeg'), shins: pair('Leg'), feet: pair('Foot'),
    arms: pair('Arm'), fore: pair('ForeArm'), hand: /^mixamorigRightHand_\d+$/, tip: /^mixamorigRightHandMiddle3_\d+$/,
  });
  const aim = reachingArm(B);
  const ankle = new THREE.Vector3(), moved = new THREE.Vector3();
  let squat = 0, lean = 0;
  const fingers = [];
  top.traverse((o) => {
    if (o.isBone && /RightHand(Index|Middle|Ring|Pinky)[12]_/.test(o.name)) fingers.push(o);
  });
  const originals = fingers.map((bone) => bone.quaternion.clone());
  const bend = new THREE.Quaternion();
  const axis = new THREE.Vector3(1, 0, 0);
  let T = Math.random() * 9, reach = 0, down = 0, look = 0, idle = 1;
  return { group: m.group, setDistance: m.detail.setDistance, dispose: m.dispose, update(dt, sp, o = {}) {
    T += dt;
    idle += ((sp < 0.1 ? 1 : 0) - idle) * (1 - Math.exp(-dt*13));
    a.timeScale = sp < 0.1 ? .35 : Math.min(2.4,sp/1.25);
    a.setEffectiveWeight(.86*(1-idle));
    m.acts.stand.setEffectiveWeight(.14+.86*idle);
    fingers.forEach((bone, i) => bone.quaternion.copy(originals[i]));
    m.reset();
    m.mixer.update(dt);
    // A constant clip can skip rewriting unchanged tracks. Restore only the
    // per-frame additive posing before evaluating the next animation sample.
    for (const bones of Object.values(B)) {
      for (const bone of bones) bone.userData.rest.copy(bone.quaternion);
    }
    const k = Math.min(1, dt * 6);
    reach += ((o.reach || 0) - reach) * k;
    down += ((o.chase ? 1 : 0) - down) * k;

    look += ((o.look || 0) - look) * k;

    m.detail.expression(dt, down);
    bend.setFromAxisAngle(axis, 0.14 * down - 0.23 * reach);
    fingers.forEach((finger, i) => {
      originals[i].copy(finger.quaternion);
      finger.quaternion.multiply(bend);
    });
    const stride = a.time / dur * Math.PI * 2;
    const phase = a.time / dur * p.ground.length, frame = Math.floor(phase);
    const floor = THREE.MathUtils.lerp(p.ground[frame%p.ground.length], p.ground[(frame+1)%p.ground.length], phase-frame);
    m.inner.position.y = THREE.MathUtils.lerp(floor,p.off.y,idle);
    // 膝を曲げた分だけ腰を下げ、足首が元の位置に残るようにする。
    m.inner.position.x = p.off.x;
    m.inner.position.z = p.off.z;
    const target = o.target;
    const progress = target ? THREE.MathUtils.smoothstep(o.reach, 0, 0.9) : 0;
    const depth = target ? clamp01((0.9 - target.y) / 0.9) : 0;
    squat += (((o.crouch || 0) * 0.92 || depth * 0.7 * progress) - squat) * Math.min(1, dt * 14);
    lean += ((0.68 + 0.45 * depth - 0.33 * (o.crouch || 0)) * progress - lean) * Math.min(1, dt * 14);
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
    const turn = Math.min(1, sp / 1.25) * Math.sin(stride);
    twist(B.spine2[0], root, 0, 1, 0, 0.042 * turn);
    twist(B.head[0], root, 0, 1, 0, -0.032 * turn);
    twist(B.spine[0], root, 1, 0, 0, 0.11 * down + 0.18 * reach);
    twist(B.spine2[0], root, 1, 0, 0, 0.11 * reach + Math.sin(T * 1.5) * 0.014);
    // 追跡中は腕を振り、手が届く距離で片手を前に出す。
    twist(B.arms[0], root, 1, 0, 0, 0.28 * reach - 0.06 * down * Math.sin(stride));
    twist(B.arms[1], root, 1, 0, 0, -0.86 * reach + 0.06 * down * Math.sin(stride));
    twist(B.fore[1], root, 1, 0, 0, -0.26 * reach);
    twist(B.head[0], root, 1, 0, 0, 0.2 * down - 0.75 * lean - 0.25 * squat);
    twist(B.arms[0], root, 1, 0, 0, -lean + 0.48 * squat);
    twist(B.fore[0], root, 1, 0, 0, -1.14 * squat);
    if (target) aim(target, m.group.rotation.y, progress);
    twist(B.head[0], root, 0, 1, 0, 0.65 * look + Math.sin(T * 0.54) * 0.096 * idle * (1 - down));
  } };
}
