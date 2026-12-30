// Catch me if you can — ゲーム本体
import { ac, audio, expandScreen, isTouch, lite } from './device.js?p=6';
import { loadDaylight, applyDaylight } from './daylight.js?p=6';
import { createRadar } from './radar.js?p=6';
import * as THREE from '../../play/vendor/three.module.min.js';
import { createMischief, icon, NEST } from './mischief.js?p=6';
import { createChores } from './chores.js?p=6';
import { STATIONS, nextStation } from './routine.js?p=6';
import { RoomEnvironment } from '../../play/vendor/RoomEnvironment.js';
import { buildWorld, indoorLighting, loadAssets, sightClear, boxes, keepInside, resolveCircle, groundAt, ceilingAt, cameraFraction, los, mouseBlocked, mouseCovered, NavGrid, BOUNDS, WALL_H } from './world.js?p=6';
import { loadMotion } from './motion.js?p=6';
import { makeCat, makeDog, makePerson, setCharacterModels, buildMouse, buildVacuum, animateMouse, makeAlert, makeBlob, setFur, buildMouseFrom, setCloth } from './actors.js?p=6';

const $ = (id) => document.getElementById(id);
const TAU = Math.PI * 2;
const angDiff = (a, b) => { let d = (a - b) % TAU; if (d > Math.PI) d -= TAU; if (d < -Math.PI) d += TAU; return d; };
const lerpAngle = (a, b, t) => a + angDiff(b, a) * Math.min(1, t);
const rand = (a, b) => a + Math.random() * (b - a);

// ───────────── 描画 ─────────────
const canvas = $('c');
const coarse = isTouch || lite;
const renderer = new THREE.WebGLRenderer({ canvas, antialias: !lite, powerPreference: coarse ? 'default' : 'high-performance' });
let pixelRatio = Math.min(window.devicePixelRatio || 1, coarse ? 1.2 : 2);
renderer.setPixelRatio(pixelRatio);
renderer.shadowMap.enabled = !lite; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.14;
const scene = new THREE.Scene(); scene.background = new THREE.Color(0x8fc0f0);
if (!lite) {
  const pmrem = new THREE.PMREMGenerator(renderer);
  const room = new RoomEnvironment();
  scene.environment = pmrem.fromScene(room, 0.04, 0.1, 100, { size: coarse ? 64 : 256 }).texture;
  scene.environmentIntensity = .18;
  room.dispose();
  pmrem.dispose();
}
let catView = false, gait = 0, motion = 0, rush = 0, spin = 0, flip = null;
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
const camera = new THREE.PerspectiveCamera(62, 1, 0.05, 120);

scene.add(new THREE.HemisphereLight(0xbfd8ff, 0xd9c5ae, lite ? 1.32 : .67));
// 窓からの直射光。ベイク時の光線と同じ向きに合わせる。
const sun = new THREE.DirectionalLight(0xffe1bc, 4.65);
sun.position.set(10.6, 7, -20); sun.castShadow = true;
sun.shadow.mapSize.setScalar(coarse ? 1024 : 2048);
Object.assign(sun.shadow.camera, { left: -13, right: 13, top: 6.5, bottom: -6.5, near: 2, far: 46 });
sun.shadow.bias = -.0003; sun.shadow.normalBias = .024;
scene.add(sun, sun.target);

const { lights } = buildWorld(scene, coarse);
const updateLights = indoorLighting(scene, lights, coarse);
const DOG_H = .86;          // イヌの頭までの高さ。食卓（天板の下 0.7）はくぐれない
const navDog = new NavGrid(0.34, DOG_H), navMan = new NavGrid(0.34, 1.7);

// 端末の向きに合わせ、入力も描画も同じCSSピクセル座標で扱う。
const app = $('app');
let VW, VH;
function resize() {
  const viewport = window.visualViewport;
  const width = Math.round(viewport?.width || window.innerWidth);
  const height = Math.round(viewport?.height || window.innerHeight);
  if (!width || !height || (VW === width && VH === height)) return;
  if (VW && (VW < VH) !== (width < height)) clearInput();
  VW = width; VH = height;
  app.style.width = VW + 'px'; app.style.height = VH + 'px';
  document.body.classList.toggle('compact', VH < 470);
  renderer.setSize(VW, VH, false);
  camera.aspect = VW / VH;
  camera.fov = viewFov();
  camera.updateProjectionMatrix();
}
const pt = (e) => ({ x: e.clientX, y: e.clientY });
resize();

let perfT = 0, perfN = 0, furShown = true, quality = 'auto';
function setQuality(mode) {
  quality = mode;
  perfT = perfN = 0;
  const limit = mode === 'eco' ? 1 : mode === 'high' ? 2 : coarse ? 1.2 : 2;
  // タブレットでも描画バッファを増やしすぎない
  pixelRatio = Math.min(devicePixelRatio || 1, limit, Math.sqrt(3500000 / (VW * VH)));
  renderer.setPixelRatio(pixelRatio);
  furShown = mode !== 'eco';
  setFur(furShown);
  for (const button of document.querySelectorAll('[data-quality]')) {
    button.setAttribute('aria-pressed', String(button.dataset.quality === mode));
  }
}
let cached;
try { cached = localStorage.getItem('nekoris.graphics'); } catch {}
setQuality(lite ? 'eco' : ['high','eco'].includes(cached) ? cached : 'auto');
for (const button of document.querySelectorAll('[data-quality]')) {
  button.onclick = () => {
    setQuality(button.dataset.quality);
    try { localStorage.setItem('nekoris.graphics', quality); } catch {}
  };
}
function adaptQuality(rawDt) {
  if (quality !== 'auto') return;
  perfT += rawDt; perfN++;
  if (perfN < 90) return;
  const avg = perfT / perfN; perfT = perfN = 0;
  if (avg < 0.024) return;
  if (pixelRatio > 1) { pixelRatio = Math.max(1, pixelRatio - 0.25); renderer.setPixelRatio(pixelRatio); }
  else if (furShown && avg > 0.03) { furShown = false; setFur(false); }
  else if (pixelRatio > 0.75) { pixelRatio = 0.75; renderer.setPixelRatio(pixelRatio); }
}

// ───────────── 音 ─────────────
function tone(type, f0, f1, dur, vol = 0.15, delay = 0) {
  if (!ac) return; const t = ac.currentTime + delay, o = ac.createOscillator(), g = ac.createGain();
  o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + dur);
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.015); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(ac.destination); o.start(t); o.stop(t + dur + 0.02);
}
function noise(dur, freq, vol = 0.2, delay = 0) {
  if (!ac) return; const t = ac.currentTime + delay, n = Math.floor(ac.sampleRate * dur), buf = ac.createBuffer(1, n, ac.sampleRate), d = buf.getChannelData(0);
  for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n);
  const s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain();
  s.buffer = buf; f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = 0.8; g.gain.value = vol;
  s.connect(f).connect(g).connect(ac.destination); s.start(t);
}
const sfx = {
  meow() { tone('sawtooth', 620, 980, 0.16, 0.07); tone('sawtooth', 980, 560, 0.3, 0.07, 0.15); },
  squeak() { tone('sine', 2400, 3600, 0.07, 0.12); tone('sine', 3200, 2200, 0.09, 0.1, 0.08); },
  bark(vol = 1) { for (const d of [0, 0.2]) { tone('square', 210, 120, 0.12, 0.1 * vol, d); noise(0.12, 600, 0.25 * vol, d); } },
  hiss() { noise(0.5, 4500, 0.3); tone('sawtooth', 500, 250, 0.4, 0.05); },
  jump() { tone('sine', 300, 520, 0.09, 0.05); },
  smash() { noise(.32, 5200, .5); noise(.5, 2600, .3, .05); for (let i = 0; i < 6; i++) tone('sine', rand(2200, 5200), rand(1800, 4200), .13, .05, i * .035); },
  clang() { for (const [f, v] of [[523, .16], [1187, .1], [1861, .07]]) tone('triangle', f, f * .97, .9, v); noise(.1, 1800, .5); },
  rustle() { for (let i = 0; i < 4; i++) noise(.09, 3200, .2, i * .07); },
  slide() { noise(.25, 900, .18); },
  click() { tone('square', 900, 700, .05, .08); },
  type() { for (let i = 0; i < 9; i++) noise(.03, 2500, .35, i * .06); },
  huh() { tone('triangle', 230, 330, .22, .11); },
  whoosh() { noise(.35, 1300, .4); tone('sine', 420, 1250, .3, .09); },
  home(n) { for (let i = 0; i <= n + 1; i++) tone('triangle', 523 * 1.26 ** i, 523 * 1.26 ** i, .2, .12, i * .08); },
  hey() { tone('triangle', 330, 260, 0.14, 0.14); tone('triangle', 260, 200, 0.2, 0.14, 0.16); },
  bump() { tone('square', 140, 70, 0.12, 0.1); },
  clear() { [523, 659, 784, 1047].forEach((f, i) => tone('triangle', f, f, 0.22, 0.12, i * 0.13)); },
  over() { [392, 330, 262, 196].forEach((f, i) => tone('triangle', f, f * 0.97, 0.3, 0.12, i * 0.2)); },
};

// ───────────── 入力 ─────────────
const input = { x: 0, y: 0, dash: false, jumpBuf: 0, act: false };
const keys = new Set();
window.addEventListener('keydown', (e) => {
  if (game.state === 'title') return;
  if (e.code === 'Escape' && !e.repeat) {
    if (game.state === 'pause') resume();
    else if (game.state === 'play') pause();
    return;
  }
  if (game.state === 'pause' || e.target instanceof HTMLButtonElement) return;
  if (e.code === 'KeyV' && !e.repeat) toggleView();
  if (e.code === 'KeyR' && !e.repeat) centerView();
  if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault();
  if (e.code === 'Space' && !e.repeat) input.jumpBuf = 0.15;
  if ((e.code === 'Enter') && game.state !== 'play') $('oBtn').click();
  keys.add(e.code);
});
window.addEventListener('keyup', (e) => keys.delete(e.code));
window.addEventListener('blur', pause);

const HOME_PITCH = .365;
const neutralPitch = () => catView ? .08 : HOME_PITCH;
function viewFov() {
  if (!catView) return (VW < VH ? 66 : 50) + rush * 5;
  return (VW < VH ? 86 : 70) + motion * 3;
}
function toggleView() {
  if (game.state !== 'play' || radar.open) return;
  catView = !catView;
  centering = null;
  if (catView) camYaw = cat.yaw;            // いま猫が向いているほうを見る
  spin = 0; flip = null;
  camPitch = neutralPitch();
  motion = gait = 0;
  cat.model.group.visible = catBlob.visible = !catView;
  camera.fov = viewFov();
  camera.near = catView ? .022 : .05;
  camera.updateProjectionMatrix();
  distance.disabled = catView;
  $('catView').setAttribute('aria-pressed', String(catView));
  $('catView').title = catView ? '後方視点に戻す（V）' : '猫目線に切り替える（V）';
  $('catView').blur();
  showMsg(catView ? '猫目線　下に倒すと振り返る' : '後方視点', catView ? 1.8 : .8);
}
$('catView').onclick = toggleView;
let camYaw = Math.PI / 2, camPitch = HOME_PITCH, camDist = 1.7, centering = null;
const sensitivity = $('sensitivity'), distance = $('distance');
for (const slider of [sensitivity, distance]) {
  const key = 'nekoris.' + slider.id;
  try {
    const value = localStorage.getItem(key);
    if (value !== null) slider.value = value;
  } catch {}
  slider.oninput = () => {
    $(slider.id + 'Value').value = slider.value + '%';
    try { localStorage.setItem(key, slider.value); } catch {}
  };
  slider.oninput();
}
function centerView() {
  if (game.state !== 'play') return;
  centering = cat.yaw;
  $('centerView').blur();
}
$('centerView').onclick = centerView;
function rotateView(dx, dy, touch) {
  if (!dx && !dy) return;
  centering = null;
  // A swipe across the free half of the screen can turn a full 180 degrees.
  const gain = sensitivity.valueAsNumber / 100;
  const horizontal = touch ? Math.PI / THREE.MathUtils.clamp(VW * .365, 190, 365) : .0058;
  const vertical = touch ? 1.45 / THREE.MathUtils.clamp(VH * .69, 190, 360) : .0045;
  camYaw -= dx * horizontal * gain;
  camPitch = THREE.MathUtils.clamp(camPitch + dy * vertical * gain, catView ? -1.18 : -.29, 1.34);
}
canvas.addEventListener('wheel', e => {
  if (game.state !== 'play' || catView || e.ctrlKey || !e.deltaY) return;
  e.preventDefault();
  distance.valueAsNumber += Math.sign(e.deltaY) * 5;
  distance.oninput();
}, { passive: false });
const stick = { id: null, ox: 0, oy: 0, x: 0, y: 0 }, look = { id: null, x: 0, y: 0 };
const stickEl = $('stick'), knob = stickEl.firstElementChild;
canvas.addEventListener('pointerdown', (e) => {
  if (game.state !== 'play') return;
  canvas.setPointerCapture(e.pointerId);
  const q = pt(e);
  if (e.pointerType === 'touch' && q.x < VW * 0.48 && stick.id === null) {
    stick.id = e.pointerId; stick.ox = q.x; stick.oy = q.y; stick.x = stick.y = 0;
    Object.assign(stickEl.style, { left: Math.max(52, q.x) + 'px', top: Math.min(VH-52, Math.max(52, q.y)) + 'px', bottom: 'auto', opacity: 1 });
  } else if (look.id === null) { look.id = e.pointerId; look.x = q.x; look.y = q.y; }
});
canvas.addEventListener('pointermove', (e) => {
  const q = pt(e);
  if (e.pointerId === stick.id) {
    let dx = (q.x - stick.ox) / 50, dy = (q.y - stick.oy) / 50; const m = Math.hypot(dx, dy);
    if (m > 1) { dx /= m; dy /= m; }
    stick.x = dx; stick.y = -dy; knob.style.transform = `translate(${dx * 34}px,${dy * 34}px)`;
  } else if (e.pointerId === look.id) {
    rotateView(q.x - look.x, q.y - look.y, e.pointerType === 'touch');
    look.x = q.x; look.y = q.y;
  }
});
const pUp = (e) => {
  if (e.pointerId === stick.id) { stick.id = null; stick.x = stick.y = 0; knob.style.transform = ''; stickEl.removeAttribute('style'); }
  if (e.pointerId === look.id) look.id = null;
};
canvas.addEventListener('lostpointercapture', pUp); canvas.addEventListener('pointerup', pUp); canvas.addEventListener('pointercancel', pUp);
canvas.addEventListener('contextmenu', (e) => e.preventDefault());
let touchDash = false;
const releaseButtons = [];
const hold = (el, down, up) => {
  let px = 0, py = 0, id = null;
  el.addEventListener('pointerdown', (e) => {
    if (game.state !== 'play' || id !== null) return;
    id = e.pointerId; e.preventDefault(); el.setPointerCapture(id); el.classList.add('on');
    const q = pt(e); px = q.x; py = q.y; down();
  });
  el.addEventListener('pointermove', (e) => {      // ボタンを押したまま指をずらすと視点が回る
    if (id !== e.pointerId) return;
    const q = pt(e);
    rotateView(q.x - px, q.y - py, e.pointerType === 'touch');
    px = q.x; py = q.y;
  });
  const u = (e) => {
    if (e?.pointerId !== undefined && e.pointerId !== id) return;
    id = null; el.classList.remove('on'); up?.();
  };
  releaseButtons.push(u); el.release = u;
  el.addEventListener('lostpointercapture', u);
  el.addEventListener('pointerup', u); el.addEventListener('pointercancel', u); el.addEventListener('contextmenu', (e) => e.preventDefault());
};
hold($('bAct'), () => { input.act = true; });
hold($('bJump'), () => { input.jumpBuf = 0.15; });
hold($('bDash'), () => { touchDash = true; }, () => { touchDash = false; });

function clearInput() {
  keys.clear();
  pUp({ pointerId: stick.id }); look.id = null;
  for (const release of releaseButtons) release();
  Object.assign(input, { x: 0, y: 0, dash: false, jumpBuf: 0 });
}
function pause() {
  clearInput();
  if (game.state !== 'play') return;
  game.state = 'pause';
  document.body.classList.remove('playing');
  $('pauseMenu').hidden = false;
  $('resume').focus();
}
function resume() {
  if (game.state !== 'pause' || document.hidden) return;
  $('resume').blur();
  $('pauseMenu').hidden = true;
  document.body.classList.add('playing');
  game.state = 'play'; last = performance.now(); audio();
}
$('pause').onclick = pause;
$('resume').onclick = () => { expandScreen(); resume(); };
window.addEventListener('resize', resize);
window.visualViewport?.addEventListener('resize', resize);
document.addEventListener('fullscreenchange', resize);
document.addEventListener('webkitfullscreenchange', resize);
window.addEventListener('pagehide', pause);
function readInput(dt) {
  let x = stick.x, y = stick.y;
  if (keys.has('KeyW') || keys.has('ArrowUp')) y += 1;
  if (keys.has('KeyS') || keys.has('ArrowDown')) y -= 1;
  if (keys.has('KeyD') || keys.has('ArrowRight')) x += 1;
  if (keys.has('KeyA') || keys.has('ArrowLeft')) x -= 1;
  const m = Math.hypot(x, y); if (m > 1) { x /= m; y /= m; }
  input.x = x; input.y = y;
  if (keys.has('KeyF')) { input.act = true; keys.delete('KeyF'); }
  input.dash = touchDash || keys.has('ShiftLeft') || keys.has('ShiftRight');
  const pan = Number(keys.has('KeyE')) - Number(keys.has('KeyQ'));
  const tilt = Number(keys.has('KeyK')) - Number(keys.has('KeyI'));
  if (pan || tilt) rotateView(pan * 455 * dt, tilt * 280 * dt, false);
  input.jumpBuf -= dt;
}

// ───────────── ゲーム状態 ─────────────
const CAT_H = 0.28, CAT_R = 0.16, CAT_PROBES = [[0.25, 0.1], [-0.17, 0.09]], DOG_PROBES = [[0.4, 0.14], [-0.3, 0.1]], DUCK_PROBES = [[0.2, 0.14], [-0.3, 0.1]], _pr = { x: 0, z: 0 };
/** 体の前後に置いた小さな円でも当たり判定をして、長い体が壁や家具に突き刺さらないようにする */
function bodyProbes(a, probes, yLo, yHi, radius) {
  const fx = Math.sin(a.yaw), fz = Math.cos(a.yaw);
  for (const [off, r] of probes) {
    const px = a.x + fx * off, pz = a.z + fz * off; _pr.x = px; _pr.z = pz;
    if (resolveCircle(_pr, r, yLo, yHi)) { a.x += _pr.x - px; a.z += _pr.z - pz; }
  }
  keepInside(a, radius);
}
const SPAWN = { x: -2.45, z: -3.05 };
const game = { state: 'title', level: 1, score: 0, lives: 5, time: 0, mice: [], dogs: [], people: [], vac: null, caught: 0, noises: [], reach: null, home: 0, combo: 1, comboT: 0, slow: 0, tally: null };
const cat = { x: SPAWN.x, y: 0, z: SPAWN.z, vx: 0, vy: 0, vz: 0, yaw: Math.PI / 2, onGround: true, coyote: 0, stamina: 1, tired: false, inv: 0, stun: 0, dashing: false, model: null, carry: [] };
const catBlob = makeBlob(0.3); catBlob.scale.set(0.8, 1.25, 1); scene.add(catBlob);

function randFree(minCatDist = 0) {
  for (let i = 0; i < 200; i++) {
    const x = rand(BOUNDS.x0 + 0.5, BOUNDS.x1 - 0.5), z = rand(BOUNDS.z0 + 0.5, BOUNDS.z1 - 0.5);
    if (navMan.isFree(x, z) && Math.hypot(x - cat.x, z - cat.z) >= minCatDist) return { x, z };
  }
  return { x: 5, z: 2 };
}

function clearActors() {
  for (const a of [...game.mice, ...cat.carry, ...game.dogs, ...game.people]) {
    a.model.dispose?.();
    scene.remove(a.model.group);
  }
  if (game.vac) scene.remove(game.vac.mesh);
  cat.carry = []; game.mice = []; game.dogs = []; game.people = []; game.vac = null;
}
function resetCat() {
  Object.assign(cat, { x: SPAWN.x, y: 0, z: SPAWN.z, vx: 0, vy: 0, vz: 0, yaw: -Math.PI / 2, stamina: 1, tired: false, stun: 0, onGround: true, dashing: false, coyote: 0 });
  syncCatPose(0);
  camYaw = cat.yaw; camPitch = neutralPitch(); motion = gait = 0; camDist = 1.7; centering = flip = null; spin = 0;
}
function startLevel(n) {
  clearInput(); clearActors(); resetCat(); cat.inv = 2;
  game.level = n; game.time = 0; game.caught = 0; game.home = 0; game.combo = 1; game.comboT = 0; game.slow = 0;
  game.tally = { mice: 0, prank: 0, miss: 0, big: 0, lost: 0 }; mischief.reset(); chores.reset();
  const nm = game.total = Math.min(12, 4 + n), nd = n >= 4 ? 2 : 1, np = n >= 5 ? 3 : n >= 2 ? 2 : 1;
  for (let i = 0; i < nm; i++) {
    const first = n === 1 && i === 0;
    const p = first ? { x: -3.82, z: -3.44 } : randFree(5), model = ratProto ? buildMouseFrom(ratProto) : buildMouse();
    game.mice.push({ ...p, first, yaw: first ? 0.4 : rand(0, TAU), tx: p.x, tz: p.z, wt: 0, pause: rand(0, 2), fleeT: 0, fs: Math.min(4.2, 3.3 + n * 0.1), spd: 0, model, ping: 3.5, call: rand(5, 13) });
    const bl = makeBlob(0.11, 0.35); bl.position.y = 0.011; model.group.add(bl); game.mice.at(-1).blob = bl;
    scene.add(model.group);
  }
  const dogStart = [{ x: 8.9, z: 0.2 }, { x: 7.5, z: 5 }];
  for (let i = 0; i < nd; i++) {
    const model = makeDog(i), alert = makeAlert(); alert.position.y = 0.95; model.group.add(alert);
    const bl = makeBlob(0.55); bl.scale.set(0.8, 1.3, 1); bl.position.y = 0.011; model.group.add(bl);
    game.dogs.push({ ...dogStart[i], yaw: Math.PI, turnRate: 0, waiting: 0, voice: 0, r: 0.22, probes: DOG_PROBES, duck: 0, yLo: 0.15, yHi: DOG_H, eye: 0.5, state: 'patrol', path: null, pi: 0, wait: 3 + i * 2, ignore: 0, lost: 0, repath: 0, barkT: 0, giveup: 0, timer: 0, lx: 0, lz: 0, spd: 0, cs: Math.min(5.2, 4.05 + n * 0.12), sus: 0, close: 0, model, alert, query: addQuery(model, 1.0) });
    scene.add(model.group);
  }
  const manStart = [{ x: 5, z: -1.5 }, { x: -6, z: 5 }, { x: 1.5, z: 5 }];
  for (let i = 0; i < np; i++) {
    const model = makePerson(i + n), alert = makeAlert(); alert.position.y = 1.95; alert.scale.setScalar(0.22); model.group.add(alert);
    const bl = makeBlob(0.42, 0.4); bl.position.y = 0.011; model.group.add(bl);
    // 人の走りはネコの普段の足より速い。ダッシュか、登るか、隠れるかで逃げ切る
    const p = { ...manStart[i], yaw: 0, r: 0.27, yLo: 0.15, yHi: 1.7, eye: 1.55, grab: 0, target: null, lost: 0, lx: 0, lz: 0, state: 'life', path: null, pi: 0, wait: 0, cool: 0, timer: 0, repath: 0, spd: 0, low: 0, cs: Math.min(4.6, 3.35 + n * 0.1), sus: 0, sit: 0, slide: 0, gasp: 0, huff: 0, fret: 0, day: i, hour: 0, station: null, doing: false, mess: null, model, alert, query: addQuery(model, 2.0), bubble: null };
    game.people.push(p); newErrand(p);
    scene.add(model.group);
  }
  game.vac = { x: 0, z: 2, dir: 0.4, mesh: buildVacuum(), turn: 0 }; { const bl = makeBlob(0.26, 0.45); bl.position.y = 0.011; game.vac.mesh.add(bl); } scene.add(game.vac.mesh);
  applyDaylight(scene);
  game.state = 'play'; document.body.classList.add('playing'); $('overlay').classList.add('hide');
  showMsg(`ネズミを ${nm} 匹、寝床まで運ぼう！`, 3);
}

// ───────────── HUD ─────────────
let msgT = 0;
function showMsg(t, dur = 1.6) { const m = $('msg'); m.textContent = t; m.classList.add('on'); msgT = dur; }
const hudCache = {};
function setText(id, t) { if (hudCache[id] !== t) { hudCache[id] = t; $(id).textContent = t; } }
function updateHud(dt) {
  setText('sLives', '♥ ' + game.lives); setText('sMice', `寝床 ${game.home} / ${game.total}`);
  const n = cat.carry.length;
  setText('carry', n ? `${n}匹くわえている　${n >= MAX_CARRY ? '口がいっぱい' : '寝床で +' + haul(n)}` : '');
  $('carry').hidden = !n;
  if (game.combo > 1) setText('combo', `×${game.combo}`);
  $('combo').classList.toggle('on', game.combo > 1);
  let sus = 0, found = false;
  for (const a of [...game.dogs, ...game.people]) { sus = Math.max(sus, a.sus); found ||= a.state === 'chase'; }
  $('eye').classList.toggle('on', sus > .08 || found); $('eye').classList.toggle('found', found);
  $('eye').querySelector('b').style.transform = `scaleX(${found ? 1 : sus.toFixed(2)})`;
  const prop = game.state === 'play' ? game.reach : null;
  if (prop !== hudCache.prop) {
    if (!prop) $('bAct').release();
    hudCache.prop = prop; $('act').hidden = $('bAct').hidden = !prop;
    if (prop) { $('act').innerHTML = `<kbd>F</kbd>${prop.name}`; $('actText').textContent = prop.name; }
  }
  setText('sScore', `スコア ${game.score}`); setText('sLvl', `ステージ ${game.level}`);
  $('stam').firstElementChild.style.transform = `scaleX(${cat.stamina.toFixed(3)})`;
  $('stam').classList.toggle('tired', cat.tired);
  $('stam').classList.toggle('full', cat.stamina > .995);
  if (isTouch) {
    $('bDash').style.setProperty('--energy', Math.round(cat.stamina * 360) + 'deg');
    $('bDash').classList.toggle('tired', cat.tired);
  }
  if (msgT > 0) { msgT -= dt; if (msgT <= 0) $('msg').classList.remove('on'); }
}
// 追っ手・疑っている相手の方向を、画面中央を囲む弧で示す（画面の上が正面）
$('threat').innerHTML = '<svg viewBox="0 0 100 100"><path d="M37 3.8A48 48 0 0 1 63 3.8"/></svg>'.repeat(5);
const arcs = [...$('threat').children];
function updateThreat() {
  let n = 0;
  if (game.state === 'play') for (const a of [...game.dogs, ...game.people]) {
    const chase = a.state === 'chase'; if (!chase && a.sus < .15 || n >= arcs.length) continue;
    const dx = a.x - cat.x, dz = a.z - cat.z, s = Math.sin(camYaw), c = Math.cos(camYaw), el = arcs[n++];
    el.style.transform = `rotate(${Math.atan2(dz * s - dx * c, dx * s + dz * c).toFixed(3)}rad)`;
    el.style.opacity = (chase ? THREE.MathUtils.clamp(1.25 - Math.hypot(dx, dz) / 9, .35, 1) : .25 + .5 * a.sus).toFixed(2);
    el.classList.toggle('chase', chase);
  }
  for (; n < arcs.length; n++) arcs[n].style.opacity = 0;
}
const radar = createRadar(boxes, game, cat, clearInput, NEST);

// ───────────── ネコ ─────────────
// 猫目線では、猫の顔とカメラをいつも同じ向きにする。スティックの左右は曲がる速さ、
// 下は振り返り。倒した向きを毎回カメラから測ると回り続けるので、振り返りは倒した時に一度だけ決める。
function steerEyes(dt, mx, my, mag) {
  const side = Math.atan2(mx, my), wide = Math.abs(side);        // 0 が正面、+ が右
  if (flip ? mag < .2 || wide < 1.65 : mag < .35 || wide < 2) flip = null;
  else flip ??= { left: -side, x: mx };
  let want, pace;
  if (flip) {
    const far = Math.abs(flip.left), step = Math.sign(flip.left) * Math.min(far, dt * THREE.MathUtils.clamp(far * 9, .8, 7.5));
    camYaw += step; flip.left -= step;
    want = far > .3 ? 0 : -2.6 * (mx - flip.x);                  // 振り返ったあとは、倒し具合の変化で曲がる
    pace = 1 - THREE.MathUtils.smoothstep(far, .35, 1.3);
  } else {
    want = mag > .1 ? -Math.sign(side) * 3.1 * mag * THREE.MathUtils.clamp((wide - .09) / 1.3, 0, 1) ** 1.15 : 0;
    pace = 1 - .58 * THREE.MathUtils.smoothstep(wide, .5, 1.6);
  }
  spin += (want - spin) * (1 - Math.exp(-11 * dt)); camYaw += spin * dt;
  if (mag > .1) centering = null;
  cat.yaw = camYaw;
  return mag * pace;
}
function updateCat(dt) {
  const c = cat;
  c.inv = Math.max(0, c.inv - dt); c.stun = Math.max(0, c.stun - dt);
  let mx = input.x, my = input.y, mag = Math.hypot(mx, my);
  if (c.stun > 0) mx = my = mag = 0;
  const drive = catView ? steerEyes(dt, mx, my, mag) : 0;
  const fx = Math.sin(camYaw), fz = Math.cos(camYaw);
  const dx = catView ? fx * drive : fx * my - fz * mx, dz = catView ? fz * drive : fz * my + fx * mx;
  c.dashing = input.dash && !c.tired && mag > 0.3;
  if (c.dashing) { c.stamina -= dt / 3.5; if (c.stamina <= 0) { c.stamina = 0; c.tired = true; } }
  else { c.stamina = Math.min(1, c.stamina + dt / 5); if (c.stamina > 0.3) c.tired = false; }
  const sp = (c.dashing ? 5.8 : 3.3) * [1, .93, .84, .74][c.carry.length];     // くわえるほど重い
  if (c.stun <= 0) {
    const k = Math.min(1, dt * (c.onGround ? 12 : 4));
    c.vx += (dx * sp - c.vx) * k; c.vz += (dz * sp - c.vz) * k;
  } else { c.vx *= 1 - Math.min(1, dt * 3); c.vz *= 1 - Math.min(1, dt * 3); }
  if (mag > 0.1 && !catView) c.yaw = lerpAngle(c.yaw, Math.atan2(dx, dz), dt * 12);
  c.coyote = c.onGround ? 0.1 : c.coyote - dt;
  if (input.jumpBuf > 0 && c.coyote > 0 && c.stun <= 0) { c.vy = 5.7; c.onGround = false; c.coyote = 0; input.jumpBuf = 0; sfx.jump(); }

  c.x += c.vx * dt; c.z += c.vz * dt;
  resolveCircle(c, CAT_R, c.y + 0.02, c.y + CAT_H);
  bodyProbes(c, CAT_PROBES, c.y + 0.02, c.y + CAT_H, CAT_R);      // 頭としっぽの付け根も壁にめり込ませない
  c.vy -= 14 * dt;
  let ny = c.y + c.vy * dt;
  const ceil = ceilingAt(c.x, c.z, 0.1, c.y + CAT_H);
  if (ny + CAT_H > ceil) { ny = ceil - CAT_H; if (c.vy > 0) c.vy = 0; }
  const ground = groundAt(c.x, c.z, 0.06, c.y);
  if (ny <= ground && c.vy <= 0) { ny = ground; c.vy = 0; c.onGround = true; } else c.onGround = false;
  c.y = ny;

  syncCatPose(dt);
}

// 顔を向ける相手。追っ手を優先し、次にいちばん近い見えているネズミ
function interest() {
  let best = null, score = Infinity;
  const weigh = (a, height, range, weight) => {
    const dx = a.x - cat.x, dz = a.z - cat.z, dist = Math.hypot(dx, dz), yaw = angDiff(Math.atan2(dx, dz), cat.yaw);
    if (dist > range || dist < .2 || Math.abs(yaw) > 1.9 || dist * weight > score || !los(cat.x, cat.z, a.x, a.z)) return;
    score = dist * weight;
    best = { yaw: THREE.MathUtils.clamp(yaw, -1.05, 1.05), pitch: THREE.MathUtils.clamp(-Math.atan2(height - cat.y - .29, dist), -.42, .4) };
  };
  for (const a of game.dogs) weigh(a, .55, a.state === 'chase' ? 6 : 3.5, a.state === 'chase' ? .3 : 1);
  for (const a of game.people) weigh(a, 1.5, a.state === 'chase' ? 6 : 3, a.state === 'chase' ? .3 : 1.2);
  if (!cat.carry.length) for (const a of game.mice) weigh(a, .05, 4, .8);
  return best;
}

// リスポーンしたフレームにも、猫・足元の影・カメラで同じ位置を使う。
function syncCatPose(dt) {
  const c = cat;
  const hs = Math.hypot(c.vx, c.vz), g = c.model.group;
  g.position.set(c.x, c.y, c.z); g.rotation.y = c.yaw;
  const gy = groundAt(c.x, c.z, 0.06, c.y);
  catBlob.position.set(c.x, gy + 0.012, c.z); catBlob.rotation.z = c.yaw; catBlob.material.opacity = 0.45 * Math.max(0.25, 1 - (c.y - gy) * 0.8);
  const turn = dt ? angDiff(c.yaw, c.lastYaw ?? c.yaw) / dt : 0; c.lastYaw = c.yaw;
  c.model.update(dt, hs, { look: interest(), turn, run: hs > 4.2, air: !c.onGround, vy: c.vy, effort: 1 - c.stamina, alert: c.stun > 0 || [...game.dogs, ...game.people].some(a => a.state === 'chase') });
  holdMice(dt);
}

// The eye stays inside the cat's collision volume. Integrate gait by distance
// travelled and keep the horizon level even when the animated skeleton turns.
function updateEyes(dt) {
  const speed = Math.hypot(cat.vx, cat.vz);
  const strength = reducedMotion.matches || !cat.onGround ? 0 : Math.min(1, speed / 5.8);
  motion += (strength - motion) * (1 - Math.exp(-9 * dt));
  gait = (gait + dt * speed * 5.6) % TAU;
  const eye = Math.min(cat.y + .287 + .009 * motion * Math.sin(gait),
    ceilingAt(cat.x, cat.z, .1, cat.y + CAT_H) - .055);
  const sin = Math.sin(camYaw), cos = Math.cos(camYaw);
  const ahead = .135 * cameraFraction(cat.x, eye, cat.z, .135 * sin, 0, .135 * cos);
  _pr.x = cat.x + ahead * sin; _pr.z = cat.z + ahead * cos;
  keepInside(_pr, .12);
  camera.position.set(_pr.x, eye, _pr.z);
  const pitch = camPitch + .004 * motion * Math.sin(gait - .45);
  camera.lookAt(_pr.x + sin * Math.cos(pitch), eye - Math.sin(pitch), _pr.z + cos * Math.cos(pitch));
  const fov = viewFov();
  if (Math.abs(camera.fov - fov) > .02) {
    camera.fov = fov;
    camera.updateProjectionMatrix();
  }
}
function updateCamera(dt, title) {
  if (title) camYaw += dt * .12;
  else if (centering !== null) {
    const k = 1 - Math.exp(-18 * dt);
    camYaw = lerpAngle(camYaw, centering, k);
    camPitch += (neutralPitch() - camPitch) * k;
    if (Math.abs(angDiff(centering, camYaw)) + Math.abs(neutralPitch() - camPitch) < .002) {
      camYaw = centering; camPitch = neutralPitch(); centering = null;
    }
  }

  if (catView) return updateEyes(dt);
  // 全力で走る間だけ、わずかに画角を広げる
  const fast = reducedMotion.matches || title ? 0 : THREE.MathUtils.smoothstep(Math.hypot(cat.vx, cat.vz), 3.6, 5.6);
  rush += (fast - rush) * (1 - Math.exp(-4 * dt));
  if (Math.abs(camera.fov - viewFov()) > .02) { camera.fov = viewFov(); camera.updateProjectionMatrix(); }

  // Keep the chosen bearing independent of the cat and of collision response.
  // First cap the desired boom at floor/ceiling height, then test the entire
  // line back from the cat. This also lets the camera pass under a tabletop.
  const x = cat.x, z = cat.z, sin = Math.sin(camYaw), cos = Math.cos(camYaw);
  const roof = ceilingAt(x, z, .10, cat.y + CAT_H);
  const y = Math.min(cat.y + .265, roof - .115);
  const reach = (VW < VH ? 1.46 : 1.75) * distance.valueAsNumber / 100;
  const rise = THREE.MathUtils.clamp(Math.sin(camPitch) * reach, .13 - y, roof - y - .12);
  const back = Math.sqrt(Math.max(.01, reach * reach - rise * rise));
  const limit = cameraFraction(x, y, z, -sin * back, rise, -cos * back);
  const wanted = reach * limit;
  // Retract immediately, ease out after passing a wall. Never push sideways.
  camDist = wanted < camDist ? wanted : camDist + (wanted - camDist) * (1 - Math.exp(-6 * dt));
  let horizontal = back * camDist / reach, height = rise * camDist / reach;
  if (camDist < 1.15) {
    // Lift a short boom over the tail. Check the new diagonal too, so the
    // camera can't cut through a shelf, hanging cabinet or door frame.
    const lift = 1.09 * (1 - THREE.MathUtils.smoothstep(camDist, .08, 1.15));
    height = Math.min(roof - y - .105, height + lift);
    const safe = cameraFraction(x, y, z, -sin * horizontal, height, -cos * horizontal);
    horizontal *= safe; height *= safe;
  }
  _pr.x = x - sin * horizontal; _pr.z = z - cos * horizontal;
  keepInside(_pr, .22);
  const eye = y + height;
  camera.position.set(_pr.x, eye, _pr.z);
  // Frame the cat below centre. At floor level the lens can still look up.
  const orbit = Math.atan2(height, Math.max(.01, horizontal));
  const space = THREE.MathUtils.smoothstep(camDist, .25, 1.1);
  const pitch = orbit - .04 - space * (.095 + Math.max(0, Math.asin(rise / reach) - camPitch));
  camera.lookAt(_pr.x + sin * Math.cos(pitch), eye - Math.sin(pitch), _pr.z + cos * Math.cos(pitch));
}

// ───────────── ネズミ ─────────────
function updateMouse(m, dt) {
  const prevX = m.x, prevZ = m.z;
  const dx = m.x - cat.x, dz = m.z - cat.z, dist = Math.hypot(dx, dz);
  if (m.first && (game.time > 4 || Math.hypot(cat.vx, cat.vz) > 0.25)) m.first = false;
  if (!m.first && dist < (cat.y < 0.6 ? 2.8 : 1.2) && los(m.x, m.z, cat.x, cat.z)) m.fleeT = 0.8;
  const priorYaw = m.yaw;
  let sp = 0;
  if (m.first) m.pause = 0;
  else if (m.fleeT > 0) {
    m.fleeT -= dt;
    const base = Math.atan2(dx, dz); let best = base, bs = -99;
    for (const off of [0, 0.6, -0.6, 1.2, -1.2, 1.9, -1.9, 2.6, -2.6]) {
      const a = base + off, sx = Math.sin(a), sz = Math.cos(a);
      const s = Math.cos(off) - (mouseBlocked(m.x + sx * 0.3, m.z + sz * 0.3) ? 2 : 0) - (mouseBlocked(m.x + sx * 0.7, m.z + sz * 0.7) ? 1 : 0) + Math.cos(angDiff(a, m.yaw)) * 0.35;
      if (s > bs) { bs = s; best = a; }
    }
    m.yaw = lerpAngle(m.yaw, best, dt * 14); sp = m.fs; m.pause = 0; m.wt = 0;
  } else if (m.pause > 0) m.pause -= dt;
  else {
    const tx = m.tx - m.x, tz = m.tz - m.z; m.wt -= dt;
    if (Math.hypot(tx, tz) < 0.15 || m.wt <= 0) {
      const a = rand(0, TAU), d = rand(0.8, 3), nx = m.x + Math.sin(a) * d, nz = m.z + Math.cos(a) * d;
      if (!mouseBlocked(nx, nz) && los(m.x, m.z, nx, nz)) { m.tx = nx; m.tz = nz; m.wt = 4; m.pause = Math.random() < 0.5 ? rand(0.3, 1.8) : 0; }
    } else { m.yaw = lerpAngle(m.yaw, Math.atan2(tx, tz), dt * 8); sp = 0.9; }
  }
  // 地図に映るのは、鳴いた直後と、ネコの目に見えているときだけ
  m.ping = Math.max(0, m.ping - dt); m.call -= dt;
  if (m.call <= 0) { m.call = rand(7, 14); m.ping = 2.6; if (dist < 9) tone('sine', 2600, 3400, .06, .05 * (1 - dist / 10)); }
  if (dist < 5 && los(m.x, m.z, cat.x, cat.z)) m.ping = Math.max(m.ping, .6);
  m.x += Math.sin(m.yaw) * sp * dt; m.z += Math.cos(m.yaw) * sp * dt;
  resolveCircle(m, 0.05, 0, 0.08);
  m.spd = sp;
  m.model.group.position.set(m.x, 0, m.z); m.model.group.rotation.y = m.yaw;
  const speed = Math.min(sp, Math.hypot(m.x - prevX, m.z - prevZ) / dt);
  animateMouse(m.model, dt, speed, angDiff(m.yaw, priorYaw) / dt);
  return dist < 0.42 && cat.y < 0.3 && cat.stun <= 0 && !mouseCovered(m.x, m.z);
}

// ───────────── イヌ・人（経路追従） ─────────────
function setPath(a, nav, x, z) { a.path = nav.path(a.x, a.z, x, z); a.pi = 0; }
function follow(a, nav, speed, dt, move = steer) {
  if (!a.path || a.pi >= a.path.length) { a.spd = 0; return true; }
  let k = Math.min(a.path.length - 1, a.pi + 6);
  for (; k > a.pi; k--) if (nav.visible(a.x, a.z, a.path[k].x, a.path[k].z)) break;
  a.pi = k;
  const t = a.path[k], dx = t.x - a.x, dz = t.z - a.z, d = Math.hypot(dx, dz);
  if (d < 0.15) {
    a.pi++;
    if (a.pi >= a.path.length) a.spd = 0;
    return a.pi >= a.path.length;
  }
  move(a, dx / d, dz / d, Math.min(speed, d / dt), dt, k === a.path.length - 1 ? d : Infinity);
  return false;
}
function steer(a, ux, uz, speed, dt) {
  const ty = Math.atan2(ux, uz);
  a.yaw = lerpAngle(a.yaw, ty, dt * 10);
  const turn = Math.max(0.25, Math.cos(angDiff(ty, a.yaw)));
  a.x += ux * speed * turn * dt; a.z += uz * speed * turn * dt; a.spd = speed * turn;
  resolveCircle(a, a.r, a.yLo, a.yHi);
}
function canSee(a, range, near, cone = -0.15) {
  const dx = cat.x - a.x, dz = cat.z - a.z, dist = Math.hypot(dx, dz);
  if (cat.inv > 0 || dist > range) return false;
  const front = Math.cos(angDiff(Math.atan2(dx, dz), a.yaw)) > cone;
  // 間に壁や家具があれば見えない（目の高さからネコの体までを立体的に判定）
  return (front || dist < near) && sightClear(a.x, a.eye, a.z, cat.x, cat.y + 0.15, cat.z);
}

// Dogs turn into a corner before pushing off. Keep the heading and direction
// of travel together, especially when a new path doubles back behind the dog.
function turnDog(d, target, dt) {
  const error = angDiff(target, d.yaw);
  const limit = d.state === 'patrol' ? 3.4 : 5.8;
  const rate = THREE.MathUtils.clamp(error * 10, -limit, limit);
  d.turnRate += (rate - d.turnRate) * (1 - Math.exp(-18 * dt));
  const step = d.turnRate * dt;
  d.yaw += step * error > 0 ? Math.sign(step) * Math.min(Math.abs(step), Math.abs(error)) : 0;
  d.lead = THREE.MathUtils.clamp(angDiff(target, d.yaw), -1, 1);
}

function steerDog(d, ux, uz, speed, dt, remaining = Infinity) {
  const target = Math.atan2(ux, uz);
  turnDog(d, target, dt);
  const alignment = Math.max(0, Math.cos(angDiff(target, d.yaw)));
  const patrol = d.state === 'patrol';
  const brake = patrol ? 4.5 : 12;
  const wanted = Math.min(speed, Math.sqrt(2 * brake * Math.max(0, remaining - .12))) * alignment;
  d.spd += THREE.MathUtils.clamp(wanted - d.spd, -brake * dt, (patrol ? 3.4 : 9) * dt);
  const stride = Math.min(remaining, d.spd * dt * alignment);
  d.x += Math.sin(d.yaw) * stride;
  d.z += Math.cos(d.yaw) * stride;
  resolveCircle(d, d.r, d.yLo, d.yHi);
  // 頭を下げている間は、肩から先だけ天板の下に入る
  bodyProbes(d, d.duck > .6 ? DUCK_PROBES : d.probes, d.yLo, d.yHi, d.r);
  if (d.duck > .6) bodyProbes(d, [d.probes[0]], d.yLo, .6, d.r);
}

/** 格子では通れない椅子の間も、体の半径で通れるなら true */
const _nc = { x: 0, z: 0 };
function navClear(d, g) {
  const n = Math.ceil(Math.hypot(g.x - d.x, g.z - d.z) / .1);
  for (let i = 1; i <= n; i++) { _nc.x = d.x + (g.x - d.x) * i / n; _nc.z = d.z + (g.z - d.z) * i / n; if (resolveCircle(_nc, d.r - .02, d.yLo, d.yHi)) return false; }
  return true;
}
function updateDog(d, dt) {
  const x0 = d.x, z0 = d.z, yaw0 = d.yaw;
  const dx = cat.x - d.x, dz = cat.z - d.z, dist = Math.hypot(dx, dz);
  // ローテーブルや椅子の上も安全。床からの小さなジャンプは従来通り。
  const elevated = cat.y >= 0.36 || (cat.onGround && cat.y > 0.1);
  // 食卓の下に逃げたネコには、縁から頭を下げて差し入れる
  const roof = catFurniture(), hiding = !!roof?.table && cat.y < roof.y0;
  d.duck += ((d.state === 'chase' && hiding && dist < 1.5 ? 1 : 0) - d.duck) * Math.min(1, dt * 9);
  d.ignore = Math.max(0, d.ignore - dt);
  const alertDog = d.state === 'chase' || d.state === 'search';
  const sees = d.ignore <= 0 && canSee(d, 8, alertDog ? 2.5 : 1.3, alertDog ? -.15 : .2);
  suspicion(d, sees, dist, 8, dt, d.state === 'search' ? 2 : d.waiting > 1.5 ? .55 : 1);
  d.voice = Math.max(0, d.voice - dt);
  d.lead = 0;
  function bark(volume) {
    sfx.bark(volume);
    d.voice = .40;
  }
  let wag = false;
  if (d.state === 'patrol') {
    if (d.sus >= 1) { d.state = 'chase'; d.lx = cat.x; d.lz = cat.z; d.lost = 0; d.repath = 0; d.giveup = 0; bark(1); showMsg('イヌに見つかった！ 高いところへ逃げろ！', 1.6); }
    else if (d.sus > .35 && sees) { d.spd = 0; d.path = null; d.wait = 1.6; d.waiting = 0; turnDog(d, Math.atan2(dx, dz), dt); }        // 立ち止まってじっと見る
    else if (follow(d, navDog, 1.4, dt, steerDog)) { d.wait -= dt; if (d.eating) turnDog(d, Math.atan2(9.55 - d.x, -1.3 - d.z), dt); if (d.wait <= 0) { const p = dogErrand(d); setPath(d, navDog, p.x, p.z); d.wait = p.stay; } }
  } else if (d.state === 'chase') {
    // 追跡中にすぐ近くまで来たら、家具の上にいて見えなくても匂いと音で居場所が分かる
    if (sees || (cat.inv <= 0 && dist < 1.8 && los(d.x, d.z, cat.x, cat.z))) { d.lost = 0; d.lx = cat.x; d.lz = cat.z; } else d.lost += dt;
    if (d.lost > 1.5 || cat.inv > 0) { d.state = 'search'; d.sus = Math.min(d.sus, .5); setPath(d, navDog, d.lx, d.lz); d.timer = 2.5; d.scanYaw = null; }
    else if (elevated && dist < 1.5) {            // 高い所にいて届かない → 吠える
      // 天板の手前で踏ん張って止まり、猫を見上げる。
      if (dist > 1.31 && d.spd > .05) steerDog(d, dx / dist, dz / dist, 0, dt, dist - 1.3);
      else { d.spd = 0; turnDog(d, Math.atan2(dx, dz), dt); }
      wag = true;
      d.barkT -= dt; if (d.barkT <= 0) { bark(.7); d.barkT = 1; }
      d.giveup += dt; if (d.giveup > 6) { d.state = 'patrol'; d.sus = 0; d.ignore = 7; d.path = null; d.wait = 0; }
    } else if (hiding && dist < 3.5) {               // 椅子の間や天板の端など、頭を入れられる所へ回りこむ
      d.repath -= dt;
      if (d.repath <= 0) { d.goal = approachPoint(d, roof, true); setPath(d, navDog, d.goal?.x ?? d.lx, d.goal?.z ?? d.lz); d.repath = .3; }
      const g = d.goal, gx = g ? g.x - d.x : 0, gz = g ? g.z - d.z : 0, gd = Math.hypot(gx, gz);
      if (dist < .95 || (g && gd < .3)) steerDog(d, dx / dist, dz / dist, 1.6, dt);
      else if (g && gd < 1.5 && navClear(d, g)) steerDog(d, gx / gd, gz / gd, d.cs * .7, dt);
      else follow(d, navDog, d.cs, dt, steerDog);
      // 届かないまま動けなければ、吠えてあきらめる
      if (Math.hypot(d.x - x0, d.z - z0) < .3 * dt) {
        d.giveup += dt; d.barkT -= dt; if (d.barkT <= 0) { bark(.7); d.barkT = 1; }
        if (d.giveup > 5) { d.state = 'patrol'; d.sus = 0; d.ignore = 7; d.path = null; d.wait = 0; }
      }
    } else if (sees && elevated && dist < 2.45 &&
               navDog.visible(d.x, d.z, cat.x - dx * 1.4 / dist, cat.z - dz * 1.4 / dist)) {
      steerDog(d, dx / dist, dz / dist, d.cs, dt, dist - 1.18);
    } else if (sees && dist > 0 && dist < 1.4 && !elevated) steerDog(d, dx / dist, dz / dist, d.cs, dt);
    else { d.repath -= dt; if (d.repath <= 0) { setPath(d, navDog, d.lx, d.lz); d.repath = 0.3; } follow(d, navDog, d.cs, dt, steerDog); }
  } else {                                             // search
    if (d.sus >= 1) { d.state = 'chase'; d.lx = cat.x; d.lz = cat.z; d.lost = 0; d.giveup = 0; bark(.7); }
    else if (follow(d, navDog, 2.8, dt, steerDog)) {
      // Look either side of the last known location instead of spinning in place.
      d.scanYaw ??= d.yaw;
      const scan = Math.sin((2.5 - d.timer) * TAU / 2.5);
      turnDog(d, d.scanYaw + .48 * scan, dt);
      d.lead = scan * .94;
      d.timer -= dt;
      if (d.timer <= 0) { d.state = 'patrol'; d.path = null; d.wait = 0; }
    }
  }
  mark(d);
  // 鼻先でかわす
  if (d.state === 'chase' && dist < 1.0 && !elevated) d.close = .9; else d.close = Math.max(0, d.close - dt);
  if (d.close > 0 && (dist > 1.5 || (elevated && dist > .3)) && cat.inv <= 0) { d.close = 0; nearMiss(); }
  const stepSpeed = Math.min(d.cs, Math.hypot(d.x - x0, d.z - z0) / dt);
  const turning = angDiff(d.yaw, yaw0) / dt;
  if (Math.abs(turning) < .001) d.turnRate = 0;
  if (d.path && d.pi >= d.path.length) d.path = null;
  d.waiting = d.state === 'patrol' && stepSpeed < .04 && !d.path ? d.waiting + dt : 0;
  const tracking = d.state === 'chase' && (sees || wag);
  d.model.group.position.set(d.x, 0, d.z); d.model.group.rotation.y = d.yaw;
  d.model.update(dt, stepSpeed, {
    run: stepSpeed > 3, wag, alert: d.state !== 'patrol', turning,
    rest: d.waiting > .85 && d.wait > .45,
    sniff: d.state === 'search' || d.eating || (d.waiting > .12 && d.waiting < .8),
    look: tracking || (sees && d.sus > .35) ? THREE.MathUtils.clamp(angDiff(Math.atan2(dx, dz), d.yaw), -1, 1) : d.lead,
    pitch: tracking ? Math.atan2(d.eye - cat.y - .17, Math.max(.45, dist)) : 0,
    bark: d.voice > 0 && d.voice % .2 > .09, duck: d.duck,
  });
  return d.state === 'chase' && cat.inv <= 0 && !elevated &&
    Math.hypot(cat.x - d.x, cat.z - d.z) < (hiding && d.duck > .6 ? .9 : .6) && sightClear(d.x, 0.32, d.z, cat.x, cat.y + 0.15, cat.z);
}

// 高さは猫の足元で判定。キッチンの作業台とアイランドが上限。
const WAIST = 0.9, ARM_RANGE = 0.92;
function catFurniture() {
  for (const b of boxes) {
    if (cat.x < b.x0 - 0.06 || cat.x > b.x1 + 0.06 || cat.z < b.z0 - 0.06 || cat.z > b.z1 + 0.06) continue;
    if (b.table && cat.y + CAT_H <= b.y0 + 0.01) return b;
    if (cat.onGround && cat.y > 0 && Math.abs(cat.y - b.y1) < 0.01) return b;
  }
  return null;
}

// 天板の下は低い位置から確認する。脚や壁の向こう側には手を出さない。
function armClear(x, z, under) {
  return sightClear(x, under ? 0.24 : 1.2, z, cat.x, cat.y + 0.16, cat.z);
}

// 猫の真下は人が立てない。天板の四辺から、椅子も避けて届く場所を選ぶ。
function approachPoint(p, b, under) {
  let best = null, score = Infinity;
  const gap = p.r + 0.02;
  function consider(x, z) {
    const reach = Math.hypot(cat.x - x, cat.z - z);
    const cost = Math.hypot(x - p.x, z - p.z) + reach * 0.5;
    if (reach > ARM_RANGE - 0.01 || cost >= score) return;
    const point = { x, z };
    if (resolveCircle(point, p.r, p.yLo, p.yHi) || !armClear(x, z, under)) return;
    best = point;
    score = cost;
  }
  // ダイニングの椅子の間には、天板の中央から入れる。
  consider((b.x0 + b.x1) / 2, b.z0 - gap);
  consider((b.x0 + b.x1) / 2, b.z1 + gap);
  for (let i = -8; i <= 8; i++) {
    const x = THREE.MathUtils.clamp(cat.x + i * 0.1, b.x0, b.x1);
    const z = THREE.MathUtils.clamp(cat.z + i * 0.1, b.z0, b.z1);
    consider(x, b.z0 - gap); consider(x, b.z1 + gap);
    consider(b.x0 - gap, z); consider(b.x1 + gap, z);
  }
  return best;
}

function approachCat(p, dt, surface, under) {
  p.repath -= dt;
  if (p.repath <= 0 || p.approachSurface !== surface) {
    p.approachSurface = surface;
    const goal = surface ? approachPoint(p, surface, under) : null;
    // 同じ立ち位置へ向かう途中で、到着済みのグリッドに引き戻さない。
    if (!goal || !p.goal || Math.hypot(goal.x - p.goal.x, goal.z - p.goal.z) > 0.1) {
      setPath(p, navMan, goal?.x ?? p.lx, goal?.z ?? p.lz);
    }
    p.goal = goal;
    p.repath = 0.35;
  }
  if (!follow(p, navMan, p.cs, dt) || !p.goal) return;
  // 椅子の間など、経路グリッドより狭い隙間は最後だけ実際の半径で進む。
  const x = p.goal.x - p.x, z = p.goal.z - p.z, d = Math.hypot(x, z);
  if (d > 0.01) steer(p, x / d, z / d, Math.min(p.cs, d / dt), dt);
}

function startChase(p) {
  p.state = 'chase'; p.doing = false; p.sus = 1; p.timer = 9.45; p.gasp = .45; p.huff = 0;      // 追う前に、一瞬はっとする
  p.repath = 0; p.goal = null; p.lost = 0; p.lx = cat.x; p.lz = cat.z;
  sfx.hey(); showMsg('「こらっ、待ちなさい！」', 1.4);
}
function backToLife(p, cool = 0) {
  if (cool) p.huff = 1.9;                          // 追うのをやめたあと、その場で怒る（捕まえた時は、ほっとする）
  p.state = 'life'; p.cool = cool; p.sus = Math.min(p.sus, .2); p.path = null; p.mess = null; p.grab = 0; p.target = null;
  if (!p.doing) newErrand(p);
}
function newErrand(p) {
  p.station = nextStation(p, game.people); p.doing = false; p.path = null; p.wait = STATIONS[p.station].dur * rand(.8, 1.2);
}
function investigate(p, x, z, mess = null) {
  p.state = 'investigate'; p.doing = false; p.mess = mess; p.lx = x; p.lz = z; p.timer = 2.4; p.path = null; p.arrived = false; p.fret = mess ? 1.6 : 0; p.huff = 0;
}
/** 最後の数十センチは、経路の格子を離れて決まった立ち位置へ寄る */
function stepTo(p, x, z, yaw, dt) {
  const dx = x - p.x, dz = z - p.z, d = Math.hypot(dx, dz), k = Math.min(1, .9 * dt / Math.max(d, .001));
  p.x += dx * k; p.z += dz * k; p.spd = d > .04 ? .7 : 0; p.yaw = lerpAngle(p.yaw, yaw, dt * 6);
  return d < .03 && Math.abs(angDiff(p.yaw, yaw)) < .15;
}

const seatWalk = (p, speed) => Math.max(.2, Math.hypot(p.seat[0] - p.sx, p.seat[1] - p.sz) / speed);
function toSeat(p) {
  const e = THREE.MathUtils.lerp(p.slide, THREE.MathUtils.smoothstep(p.slide, 0, 1), .6);
  p.x = THREE.MathUtils.lerp(p.sx, p.seat[0], e); p.z = THREE.MathUtils.lerp(p.sz, p.seat[1], e);
}

function updatePerson(p, dt, surface) {
  const dx = cat.x - p.x, dz = cat.z - p.z, dist = Math.hypot(dx, dz), toCat = Math.atan2(dx, dz);
  const under = surface?.table && cat.y < surface.y0;
  const chasing = p.state === 'chase', st = STATIONS[p.station], busy = p.state === 'life' && p.doing;
  p.eye = 1.55 - .42 * p.sit - (p.state === 'clean' ? .5 : 0);
  p.cool = Math.max(0, p.cool - dt);
  const sees = p.cool <= 0 && (canSee(p, chasing ? 8 : 7, chasing ? 1.4 : 1, chasing ? -.15 : busy ? .5 : .25) ||
    (chasing && under && cat.inv <= 0 && dist < 3 && armClear(p.x, p.z, true)));
  if (!chasing) suspicion(p, sees, dist, 7, dt, p.state === 'clean' ? .3 : busy ? st.att : 1);
  if (!chasing && p.sus >= 1) startChase(p);
  let catching = false, reaching = false, pose = null;
  const seated = busy && st.seat && p.sus < .55;

  if ((p.sit > 0 || p.slide > 0) && !seated) {   // まず椅子から立ち上がり、通路へ出る。ネコに気づいた時は急ぐ
    const hurry = p.state !== 'life' || p.sus > .4; p.spd = 0; p.gasp = Math.max(0, p.gasp - dt);
    if (p.sit > 0) p.sit = Math.max(0, p.sit - dt / (hurry ? .55 : 1.25));
    else p.slide = Math.max(0, p.slide - dt / seatWalk(p, hurry ? 1.5 : .62));
    toSeat(p);
  } else if (p.gasp > 0 && chasing) {
    p.gasp -= dt; p.spd = 0; p.yaw = lerpAngle(p.yaw, toCat, dt * 9); p.lx = cat.x; p.lz = cat.z;
  } else if (p.huff > 0 && p.state === 'life') {
    p.huff -= dt; p.spd = 0; if (cat.inv <= 0 || dist > 1) p.yaw = lerpAngle(p.yaw, Math.atan2(p.lx - p.x, p.lz - p.z), dt * 3);
  } else if (p.state === 'life') {
    if (p.sus > .4 && sees) {                    // 手を止めて、気配のほうを見る
      p.spd = 0; p.lx = cat.x; p.lz = cat.z; p.peek = 1.1; p.yaw = lerpAngle(p.yaw, toCat, dt * 4);
    } else if (p.peek > 0) {
      p.spd = 0; p.peek -= dt;
      if (p.peek <= 0 && p.sus > .25) { sfx.huh(); investigate(p, p.lx, p.lz); }
    } else if (!p.doing) {
      if (!p.path) setPath(p, navMan, st.x, st.z);
      if (follow(p, navMan, 1.25, dt) && stepTo(p, st.x, st.z, st.yaw, dt)) { p.doing = true; p.sx = p.x; p.sz = p.z; p.seat = st.seat; }
    } else {
      p.spd = 0; pose = !st.seat || p.sit > .8 ? st.pose : null;      // 腰を下ろしきってから手元を見る
      if (st.seat) {
        // 座面の前まで足を運び、止まってから腰を下ろす
        if (p.slide < 1) p.slide = Math.min(1, p.slide + dt / seatWalk(p, .62)); else p.sit = Math.min(1, p.sit + dt / 1.65);
        toSeat(p);
      }
      p.yaw = lerpAngle(p.yaw, st.yaw, dt * 4);
      p.wait -= dt; if (p.wait <= 0) newErrand(p);
    }
  } else if (p.state === 'investigate') {
    if (sees) { p.lx = cat.x; p.lz = cat.z; p.path = null; p.arrived = false; p.timer = 2.4; }
    if (!p.path) setPath(p, navMan, p.lx, p.lz);
    if (p.sus > .45 && sees && dist < 2.2) { p.spd = 0; p.yaw = lerpAngle(p.yaw, toCat, dt * 6); }
    else if (follow(p, navMan, 2.0, dt)) {
      p.spd = 0;
      const m = p.mess;
      if (m && m.mess && p.fret > 0) { p.fret -= dt; p.yaw = lerpAngle(p.yaw, Math.atan2(m.mess.x - p.x, m.mess.z - p.z), dt * 6); }      // 散らかりようを見て頭を抱える
      else if (m && (m.on || m.mess)) { p.state = 'clean'; p.timer = m.on ? 1.1 : 4.2; }
      else { p.base ??= p.yaw; p.yaw = lerpAngle(p.yaw, p.base + Math.sin((2.4 - p.timer) * 2.6) * 1.1, dt * 5); p.timer -= dt; if (p.timer <= 0) { p.base = null; backToLife(p); } }
    }
  } else if (p.state === 'clean') {              // 片づけ中は、ほとんど周りを見ていない
    const m = p.mess, t = m.mess || m;
    p.spd = 0; pose = m.on ? 'work' : 'crouch';
    p.yaw = lerpAngle(p.yaw, Math.atan2(t.x - p.x, t.z - p.z), dt * 6);
    p.timer -= dt; if (p.timer <= 0) { mischief.tidy(m); backToLife(p); }
  } else {
    p.timer -= dt;
    if (sees) { p.lost = 0; p.lx = cat.x; p.lz = cat.z; } else p.lost += dt;
    if (cat.inv > 0 || p.timer <= 0) backToLife(p, 5);
    else if (p.lost > 1.8) { p.sus = .5; investigate(p, p.lx, p.lz); }
    else if (sees && surface && cat.y <= WAIST && dist <= ARM_RANGE && armClear(p.x, p.z, under)) {
      p.spd = 0;
      p.yaw = lerpAngle(p.yaw, toCat, dt * 10);
      if (Math.abs(angDiff(toCat, p.yaw)) < 0.4) {
        if (surface !== p.target || under !== p.under) p.grab = 0;
        reaching = true; p.target = surface; p.under = under;
        p.grab = Math.min(1, p.grab + dt / (under ? 0.85 : 0.55));
        catching = p.grab >= 1;
      }
    } else if (sees && !surface && dist < 1.3 && los(p.x, p.z, cat.x, cat.z)) {
      if (dist > 0.3) steer(p, dx / dist, dz / dist, p.cs, dt);
      catching = dist < 0.48 && cat.y <= WAIST && armClear(p.x, p.z, false);
    } else {
      approachCat(p, dt, sees && cat.y <= WAIST ? surface : null, under);
    }
  }
  const chase = p.state === 'chase';
  if (!reaching) { p.grab = 0; p.target = null; }
  mark(p);
  const doing = p.state === 'life' && p.doing;
  // 何をしているかの印は「？」が出ている間も消さない
  const task = doing ? st.icon : p.state === 'clean' ? '🧹' : null;
  if (p.bubbleFor !== task) {
    p.bubbleFor = task;
    if (p.bubble) { p.model.group.remove(p.bubble); p.bubble.material.map.dispose(); p.bubble.material.dispose(); p.bubble = null; }
    if (task) { p.bubble = icon(task, .3, false, '#fff6dc'); p.model.group.add(p.bubble); }
  }
  p.low += ((pose === 'crouch' ? .5 : 0) - p.low) * Math.min(1, dt * 6);
  const top = 2.02 - .42 * p.sit - p.low;
  if (p.bubble) p.bubble.position.y = top;
  p.query.position.y = top + (p.bubble ? .32 : 0);
  const last = p.model.group.position;
  const stepSpeed = p.sit > 0 || p.slide > 0 ? 0 : Math.min(p.spd, Math.hypot(last.x - p.x, last.z - p.z) / dt);
  p.model.group.position.set(p.x, 0, p.z); p.model.group.rotation.y = p.yaw;
  const eyeing = sees && (chase || p.sus > .3);
  // 気持ち：表情 mood と、体のしぐさ act
  const gasp = chase && p.gasp > 0 && !(p.sit > 0), huff = p.state === 'life' && p.huff > 0, dismay = p.state === 'investigate' && !!p.mess?.mess && p.spd === 0 && p.fret > 0 && p.fret < 1.6;
  const act = gasp ? 'startle' : dismay ? 'fret' : huff && cat.inv <= 0 ? 'hips' : null;
  const mood = chase ? (p.gasp > 0 || p.sit > 0 ? 'surprise' : 'angry') : huff ? (cat.inv > 0 ? 'happy' : 'angry') : p.mess || p.state === 'clean' ? 'trouble' : p.sus > .3 || p.peek > 0 || p.state === 'investigate' ? 'wonder' : doing && (p.station === 'tv' || p.station === 'phone' || p.station === 'tea') ? 'happy' : 'calm';
  p.model.update(dt, stepSpeed, {
    chase, mood, pose: act || pose, hands: act ? act : doing && (!st.seat || p.sit > .85) ? st.hands : pose === 'crouch' ? 'wipe' : pose === 'work' && p.state === 'clean' ? 'reach' : task === null && p.state === 'life' && p.station === 'tea' ? 'mug' : null, at: doing ? st.at : p.state === 'clean' ? { y: .95, z: .42 } : null,
    sit: p.sit, rise: !seated,
    reach: p.grab || (chase && sees && !surface && cat.y <= WAIST ? THREE.MathUtils.clamp((1.25 - dist) / 0.8, 0, 1) : 0),
    crouch: under && p.grab ? Math.min(1, p.grab * 1.6) : 0,
    target: p.grab ? cat : null,
    table: p.grab && under ? surface : null,
    look: eyeing ? THREE.MathUtils.clamp(angDiff(toCat, p.yaw), -0.9, 0.9) : 0,
    pitch: eyeing ? Math.atan2(p.eye - cat.y - .17, dist) : pose === 'crouch' ? .7 : pose === 'work' || pose === 'type' || pose === 'hold' ? .42 : 0,
  });
  return catching;
}

// ───────────── 気配・物音 ─────────────
function addQuery(model, y) {
  const s = icon('?', .3, false, '#ffce43'); s.position.y = y; s.visible = false; s.material.depthTest = false; model.group.add(s); return s;
}
function mark(a) {
  a.alert.visible = a.state === 'chase';
  a.query.visible = !a.alert.visible && (a.sus > .15 || a.state === 'investigate' || a.state === 'search');
  a.query.scale.setScalar(.17 + .2 * a.sus);
}
/** 近いほど・速く動くほど早く気づかれる。ゆっくり歩けば半分 */
function suspicion(a, seen, dist, range, dt, attention) {
  if (seen) {
    const near = 1 - THREE.MathUtils.clamp((dist - 1.2) / (range - 1.2), 0, 1), sp = Math.hypot(cat.vx, cat.vz);
    a.sus += dt * (.33 + 1.9 * near * near) * (sp > 4 ? 1.5 : sp < 1.7 ? .5 : 1) * attention * (1 + .15 * cat.carry.length);
  } else a.sus -= dt * .28;
  a.sus = THREE.MathUtils.clamp(a.sus, 0, 1);
}
/** 音は壁を回りこむので、届く範囲の人とイヌが見に来る */
function makeNoise(x, z, r, prop, again = false) {
  game.noises.push({ x, z, r, t: 0 });
  for (const p of game.people) {
    if (p.state === 'chase' || p.state === 'clean' || p.mess === prop || Math.hypot(p.x - x, p.z - z) > r) continue;
    if (game.people.some(q => q !== p && q.mess === prop)) continue;       // 1か所に行くのは1人
    p.sus = Math.max(p.sus, .3); if (!again) sfx.huh();
    investigate(p, x, z, prop);
  }
  for (const d of game.dogs) {
    if (again || d.state === 'chase' || d.ignore > 0 || Math.hypot(d.x - x, d.z - z) > r * .8) continue;
    dogHears(d, x, z);
  }
}
function dogHears(d, x, z) { d.state = 'search'; d.sus = Math.max(d.sus, .3); d.lx = x; d.lz = z; setPath(d, navDog, x, z); d.timer = 2.5; d.scanYaw = null; d.eating = false; }
function dogErrand(d) {
  const cookFor = game.people.find(p => p.station === 'feed' && p.doing);
  d.eating = !!cookFor || Math.random() < .12;
  if (d.eating) return { x: 9.0, z: -.72, stay: 6 };
  if (Math.random() < .28) return { x: 8.75, z: .15, stay: rand(7, 11) };     // 自分のベッドで休む
  // くわえたネズミの匂いに、なんとなく寄ってくる
  if (cat.carry.length && Math.random() < .5) { const a = rand(0, TAU); return { x: cat.x + 2.5 * Math.sin(a), z: cat.z + 2.5 * Math.cos(a), stay: 1.5 }; }
  return { ...randFree(), stay: rand(1, 3) };
}

// ───────────── くわえて運ぶ・コンボ ─────────────
const MAX_CARRY = 3, haul = n => 100 * n * n;
const _mouth = new THREE.Vector3();
let headBone;
function holdMice(dt) {
  if (!cat.carry.length) return;
  headBone ??= cat.model.group.getObjectByName('Head') || null;
  const fx = Math.sin(cat.yaw), fz = Math.cos(cat.yaw);
  if (headBone) headBone.getWorldPosition(_mouth); else _mouth.set(cat.x + fx * .2, cat.y + .27, cat.z + fz * .2);
  cat.carry.forEach((m, i) => {
    const o = (i - (cat.carry.length - 1) / 2) * .05;
    m.model.group.position.set(_mouth.x + fx * (.085 + (i % 2) * .02) - fz * o, _mouth.y - .075 - i * .012, _mouth.z + fz * (.085 + (i % 2) * .02) + fx * o);
    m.model.group.rotation.set(0, cat.yaw + Math.PI / 2 + (i - 1) * .35, 0);
    m.model.group.scale.setScalar(.62);
    if (dt) animateMouse(m.model, dt, .6, 0);
  });
}
function bump(points, text) {
  const got = points * game.combo; game.score += got;
  if (text) showMsg(`${text}　+${got}${game.combo > 1 ? `（×${game.combo}）` : ''}`, 1.7);
  game.combo = Math.min(5, game.combo + 1); game.comboT = 11;
}
function bite(i) {
  const m = game.mice.splice(i, 1)[0]; m.blob.visible = false; cat.carry.push(m);
  game.caught++; m.squeal = 2.5; sfx.squeak();
  const n = cat.carry.length;
  showMsg(n === 1 ? 'くわえた！ 寝床まで運ぼう' : `${n}匹くわえた！ 運べば +${haul(n)}`, 1.8);
  game.comboT = Math.max(game.comboT, 11);
}
function carrying(dt) {
  const n = cat.carry.length; if (!n) return;
  if (cat.y < .3 && Math.hypot(cat.x - NEST.x, cat.z - NEST.z) < NEST.r) {
    for (const m of cat.carry) { scene.remove(m.model.group); m.model.dispose?.(); }
    cat.carry = []; game.home += n; game.tally.mice += n; game.tally.big = Math.max(game.tally.big, n);
    sfx.home(n); sfx.meow(); bump(haul(n), n > 1 ? `${n}匹まとめて到着！` : '寝床に到着！');
    return;
  }
  // くわえたネズミが鳴くと、近くのイヌが気にする。数が多いほど遠くまで届く
  const m = cat.carry[0]; m.squeal -= dt;
  if (m.squeal > 0) return;
  m.squeal = rand(3.6, 5.2); sfx.squeak();
  const r = 2 + n * 1.1; game.noises.push({ x: cat.x, z: cat.z, r, t: 0 });
  for (const d of game.dogs) if (d.state === 'patrol' && d.ignore <= 0 && Math.hypot(d.x - cat.x, d.z - cat.z) < r) dogHears(d, cat.x, cat.z);
}
function dropAll() {
  for (const m of cat.carry) {
    const g = m.model.group; g.scale.setScalar(1); m.blob.visible = true;
    Object.assign(m, randFree(5), { fleeT: 0, pause: 1, wt: 0, ping: 2.6 }); m.tx = m.x; m.tz = m.z;
    game.mice.push(m);
  }
  const n = cat.carry.length; cat.carry = []; game.tally.lost += n; return n;
}
let missCool = 0;
function nearMiss() {
  if (missCool > 0) return;
  missCool = 2.5; game.slow = .5; game.tally.miss++;
  cat.stamina = Math.min(1, cat.stamina + .45); cat.tired = false;
  sfx.whoosh(); bump(50, 'ギリギリ回避！');
}

const mischief = createMischief(scene, { noise: (...a) => makeNoise(...a), sfx });
const chores = createChores(scene, mischief);

function updateVacuum(v, dt) {
  if (v.turn > 0) { v.turn -= dt; v.dir += dt * 2.5; }
  else {
    v.x += Math.sin(v.dir) * 0.55 * dt; v.z += Math.cos(v.dir) * 0.55 * dt;
    if (resolveCircle(v, 0.18, 0, 0.09) || v.x < -9.8 || v.x > 9.8 || v.z < -6.8 || v.z > 6.8) v.turn = rand(0.4, 1.3);
  }
  v.mesh.position.set(v.x, 0, v.z); v.mesh.rotation.y = v.dir;
  const dx = cat.x - v.x, dz = cat.z - v.z, d = Math.hypot(dx, dz);
  if (d < 0.32 && cat.y < 0.09 && cat.stun <= 0 && cat.inv <= 0) {
    cat.stun = 0.7; cat.vx = (dx / (d || 1)) * 4; cat.vz = (dz / (d || 1)) * 4; cat.vy = 3.2; cat.onGround = false; cat.stamina = 0; cat.tired = true;
    v.turn = 1; sfx.bump(); sfx.hiss(); showMsg('ロボット掃除機にびっくり！', 1.3);
  }
}

// ───────────── ルール ─────────────
function loseLife(who) {
  game.lives--; sfx.hiss(); if (navigator.vibrate) navigator.vibrate(120);
  const f = $('flash'); f.classList.add('on'); requestAnimationFrame(() => requestAnimationFrame(() => f.classList.remove('on')));
  if (game.lives <= 0) {
    game.state = 'over'; sfx.over();
    panel('ゲームオーバー', `<p>${who}につかまってしまった…</p><p>ステージ ${game.level}　／　スコア <b>${game.score}</b></p>`, 'もう一度あそぶ');
    return;
  }
  const lost = dropAll(); game.combo = 1; game.comboT = 0; game.slow = 0;
  showMsg(`${who}につかまった！${lost ? ` ネズミ${lost}匹に逃げられた…` : ''}　のこり ${game.lives}`, 2.2);
  resetCat(); cat.inv = 3;
  for (const d of game.dogs) { d.state = 'patrol'; d.sus = 0; d.close = 0; d.ignore = 4; d.path = null; d.wait = 0.5; mark(d); }
  for (const p of game.people) { p.sus = 0; p.cool = 4; if (p.state === 'chase' || p.state === 'investigate') backToLife(p, 4); }
}
function panel(title, html, btn) {
  clearInput(); document.body.classList.remove('playing');
  $('oTitle').textContent = title; $('oBody').innerHTML = html; $('oBtn').textContent = btn;
  $('overlay').classList.remove('hide');
}

function step(dt) {
  game.time += dt; missCool -= dt;
  if (game.comboT > 0 && (game.comboT -= dt) <= 0) game.combo = 1;
  for (const n of game.noises) n.t += dt;
  while (game.noises[0]?.t > 1.4) game.noises.shift();
  updateCat(dt); carrying(dt); mischief.update(dt, cat); chores.update(dt, game.people, game.dogs);
  game.reach = cat.stun > 0 ? null : mischief.near(cat);
  if (input.act && game.reach) {
    const prop = game.reach, points = mischief.use(prop, cat); game.reach = null;
    if (points) { game.tally.prank++; bump(points, `いたずら！ ${prop.icon}`); } else showMsg(`${prop.icon} おとり作戦！`, 1.2);
  }
  input.act = false;
  for (let i = game.mice.length - 1; i >= 0; i--) {
    if (updateMouse(game.mice[i], dt) && cat.carry.length < MAX_CARRY) {
      bite(i);
    }
  }
  for (const d of game.dogs) if (updateDog(d, dt) && game.state === 'play') { loseLife('イヌ'); break; }
  if (game.state === 'play') {
    const surface = catFurniture();
    for (const p of game.people) if (updatePerson(p, dt, surface)) { loseLife('人'); break; }
  }
  if (game.state === 'play' && game.vac) updateVacuum(game.vac, dt);
  if (game.state === 'play' && game.home >= game.total) {
    const tb = Math.max(0, Math.round(300 - game.time * 2)), lb = game.lives * 50;
    game.score += tb + lb; game.lives = Math.min(5, game.lives + 1); game.state = 'clear'; sfx.clear();
    const t = game.tally, row = (a, b) => `<tr><td>${a}</td><td>${b}</td></tr>`;
    panel(`ステージ ${game.level} クリア！`, `<table class="result">${row('運んだネズミ', t.mice + ' 匹')}${row('いちどに運んだ最高', t.big + ' 匹')}${row('いたずら', t.prank + ' 回')}${row('ギリギリ回避', t.miss + ' 回')}${row('タイム ' + Math.round(game.time) + ' 秒', '+' + tb)}${row('♥ のこりライフ', '+' + lb)}${row('スコア', game.score)}</table><p>ライフが1つ回復（♥ ${game.lives}）</p>`, '次のステージへ');
  }
}

let ratProto = null;
export async function prepare(progress) {
  const [assets] = await Promise.all([loadAssets(scene, progress, coarse, lite), loadDaylight(), loadMotion()]);
  ratProto = assets.rat;
  setCloth(assets.cloth);
  setCharacterModels(assets.chars);
  cat.model = makeCat();
  scene.add(cat.model.group);
  window.__ready = true;
}

export function start() {
  resize();
  last = performance.now();
  $('overlay').classList.remove('home');
  $('oBtn').blur();
  if (game.state === 'clear') startLevel(game.level + 1);
  else { game.score = 0; game.lives = 5; startLevel(1); }
}
document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); last = performance.now(); });

// ───────────── メインループ ─────────────
let last = performance.now();
function frame(now) {
  requestAnimationFrame(frame);
  if (radar.open) { last = now; return; }
  if (document.hidden || game.state === 'title' || game.state === 'pause') return;
  const raw = (now - last) / 1000;
  if (quality === 'eco' && raw < 0.032) return;
  last = now;
  const dt = Math.min(1/30, Math.max(0.001, raw));
  if (raw > 0 && raw < 0.25) adaptQuality(raw);
  if (game.state === 'play') {
    game.slow = Math.max(0, game.slow - dt); $('slow').classList.toggle('on', game.slow > 0);
    readInput(dt); step(game.slow > 0 ? dt * .32 : dt); updateCamera(dt, false);
  }
  else {
    updateCamera(dt, true);
  }
  updateLights(cat, dt);
  for (const actors of [game.people, game.dogs, game.mice, cat.carry]) {
    for (const { model } of actors) {
      const distance = camera.position.distanceTo(model.group.position);
      model.setDistance?.(distance, coarse, furShown);
    }
  }
  updateHud(dt); updateThreat(); radar.draw();
  renderer.render(scene, camera);
}
requestAnimationFrame(frame);

window.__game = { mischief, chores, STATIONS, scene, camera, game, cat, input, keys, step, startLevel, navDog, navMan, boxes, setCam: (y, p) => { centering = null; camYaw = y; if (p != null) camPitch = p; } };
