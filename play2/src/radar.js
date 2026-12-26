// One north-up floor plan for the HUD and the paused, full-size map.
// Coordinates in the drawing routines are in a 400 x 280 reference frame.
import { pawMark } from './mischief.js?p=2';

const W = 400, H = 280, scale = 17.6;
const X = x => W / 2 + x * scale, Z = z => H / 2 + z * scale;
const ink = '#17130f', gold = '#e6b566', red = '#e0604f';
const circle = (g, x, y, r) => {
  g.beginPath();
  g.arc(x, y, r, 0, 2 * Math.PI);
  g.fill();
};

function floorPlan(boxes, ratio) {
  const layer = document.createElement('canvas');
  layer.width = W * ratio;
  layer.height = H * ratio;
  const g = layer.getContext('2d');
  g.scale(ratio, ratio);
  g.fillStyle = ink;
  g.fillRect(0, 0, W, H);
  g.fillStyle = '#2b251f';
  g.fillRect(X(-10), Z(-7), 20 * scale, 14 * scale);
  // Omit small props and table legs. Thin walls still need to read at phone size.
  for (const wall of [false, true]) {
    g.fillStyle = wall ? '#cbbda7' : '#4d4338';
    for (const b of boxes) {
      const w = b.x1 - b.x0, h = b.z1 - b.z0;
      if (!!b.sight !== wall || b.y0 > 1 || (!wall && w * h < .19)) continue;
      const dx = Math.max(w * scale, 4.2), dz = Math.max(h * scale, 4.2);
      g.fillRect(X((b.x0 + b.x1) / 2) - dx / 2, Z((b.z0 + b.z1) / 2) - dz / 2, dx, dz);
    }
  }
  g.strokeStyle = '#cbbda7';
  g.lineWidth = 3.8;
  g.strokeRect(X(-10), Z(-7), 20 * scale, 14 * scale);
  return layer;
}

// Reuse the same silhouettes in the legend. Pursuers retain their shape.
function marker(g, kind, x, y, size, yaw = 0, chasing = false) {
  g.save();
  g.translate(x, y);
  g.scale(size, size);
  g.lineJoin = 'round';
  g.strokeStyle = ink;
  g.lineWidth = 3.8;
  if (kind === 'cat') {
    g.rotate(-yaw);
    g.beginPath();
    g.moveTo(0, 17); g.lineTo(-12, -12); g.lineTo(0, -7); g.lineTo(12, -12); g.closePath();
    g.lineWidth = 8; g.stroke();
    g.strokeStyle = '#fffbde'; g.lineWidth = 4; g.stroke();
    g.fillStyle = gold; g.fill();
  } else if (kind === 'mouse') {
    g.fillStyle = ink;
    for (const side of [-1, 1]) circle(g, 7 * side, -5, 7.4);
    circle(g, 0, 1, 11.5);
    g.fillStyle = '#fffdf2';
    for (const side of [-1, 1]) circle(g, 7 * side, -5, 5);
    circle(g, 0, 1, 9);
    g.fillStyle = ink;
    for (const side of [-1, 1]) circle(g, 3.8 * side, 1, 1.65);
  } else if (kind === 'nest') {
    g.fillStyle = gold; pawMark(g, 0, 0, 13);
  } else if (kind === 'vac') {
    g.fillStyle = ink; circle(g, 0, 0, 8);
    g.beginPath(); g.arc(0, 0, 5, 0, 2 * Math.PI);
    g.lineWidth = 3; g.strokeStyle = '#bac3d7'; g.stroke();
  } else {
    if (chasing) {
      g.fillStyle = '#e0604f66'; circle(g, 0, 0, 17);
      g.strokeStyle = '#ffefdf';
    }
    g.fillStyle = chasing ? red : kind === 'dog' ? '#d98b5f' : '#8fb3c9';
    if (kind === 'dog') g.rotate(Math.PI / 4);
    g.beginPath(); g.rect(-8.5, -8.5, 17, 17); g.fill(); g.stroke();
  }
  g.restore();
}

function draw(g, plan, game, cat, large, nest, now = performance.now()) {
  const size = large ? .68 : 1;
  g.drawImage(plan, 0, 0, W, H);
  const cx = X(cat.x), cy = Z(cat.z);
  g.save();
  g.translate(cx, cy);
  g.rotate(-cat.yaw);
  const beam = g.createRadialGradient(0, 0, 7, 0, 0, 62);
  beam.addColorStop(0, '#e6b566bb'); beam.addColorStop(1, '#e6b56600');
  g.fillStyle = beam;
  g.beginPath(); g.moveTo(0, 0); g.arc(0, 0, 62, .94, 2.20); g.fill();
  g.restore();

  // 寝床。運んでいるあいだは点滅する
  const pulse = cat.carry.length ? .5 + .5 * Math.sin(now / 130) : 0;
  g.fillStyle = `rgba(255,206,67,${.28 + .45 * pulse})`; circle(g, X(nest.x), Z(nest.z), 15 + 5 * pulse);
  g.strokeStyle = gold; g.lineWidth = 3; g.stroke();
  g.fillStyle = '#fffdf2'; pawMark(g, X(nest.x), Z(nest.z), 10);
  // 物音の輪
  for (const n of game.noises) {
    g.strokeStyle = `rgba(255,255,255,${.8 * (1 - n.t / 1.4)})`; g.lineWidth = 2.5;
    g.beginPath(); g.arc(X(n.x), Z(n.z), n.r * scale * Math.min(1, n.t / .7), 0, 7); g.stroke();
  }

  // Separate crowded markers without moving the player. Show each displaced
  // marker's exact position with a short line; the expanded view needs less offset.
  const marks = [{ x: cx, y: cy, radius: 22 * size }];
  function place(actor, kind, radius) {
    const x = X(actor.x), y = Z(actor.z);
    marks.push({ x, y, originX: x, originY: y, kind, radius: radius * size, chasing: actor.state === 'chase', wary: actor.state === 'investigate' || actor.state === 'search' || actor.sus > .3 });
  }
  for (const m of game.mice) if (m.ping > 0) place(m, 'mouse', 13);
  for (const p of game.people) place(p, 'person', 11);
  for (const d of game.dogs) place(d, 'dog', 12);
  if (game.vac) place(game.vac, 'vac', 8);
  for (let pass = 0; pass < 4; pass++) {
    let moved = false;
    for (let i = 1; i < marks.length; i++) {
      const a = marks[i];
      for (let j = 0; j < i; j++) {
        const b = marks[j];
        const dx = a.x - b.x, dy = a.y - b.y;
        const gap = a.radius + b.radius, distSq = dx * dx + dy * dy;
        if (distSq >= gap * gap) continue;
        const dist = Math.sqrt(distSq);
        const offset = (gap - dist) * (j ? .5 : 1);
        const ox = dist ? offset * dx / dist : offset, oy = dist ? offset * dy / dist : 0;
        a.x += ox; a.y += oy;
        if (j) { b.x -= ox; b.y -= oy; }
        moved = true;
      }
    }
    if (!moved) break;
    for (const m of marks) {
      m.x = Math.max(16, Math.min(W - 16, m.x));
      m.y = Math.max(15, Math.min(H - 15, m.y));
    }
  }
  g.strokeStyle = '#fffdf2'; g.lineWidth = 2;
  for (let i = marks.length - 1; i > 0; i--) {
    const m = marks[i];
    if (Math.hypot(m.x - m.originX, m.y - m.originY) > m.radius) {
      g.beginPath(); g.moveTo(m.originX, m.originY); g.lineTo(m.x, m.y); g.stroke();
    }
    if (m.wary && !m.chasing) { g.fillStyle = '#e6b56688'; circle(g, m.x, m.y, 17 * size); }
    marker(g, m.kind, m.x, m.y, size, 0, m.chasing);
  }
  marker(g, 'cat', cx, cy, size, cat.yaw);
}

export function createRadar(boxes, game, cat, clearInput, nest) {
  const button = document.getElementById('radar');
  button.title = 'マップを拡大（M）';
  const mini = document.getElementById('map').getContext('2d');
  const plan = floorPlan(boxes, mini.canvas.width / W);
  mini.scale(mini.canvas.width / W, mini.canvas.height / H);
  const dialog = document.createElement('dialog');
  dialog.id = 'floorMap';
  dialog.setAttribute('aria-labelledby', 'mapTitle');
  dialog.innerHTML = `
    <canvas width="1000" height="700" aria-label="家の見取り図"></canvas>
    <div><h2 id="mapTitle">おうちマップ</h2>
    <ul></ul>
    <button type="button" autofocus>▶　もどる</button></div>`;
  document.getElementById('app').append(dialog);
  const big = dialog.querySelector('canvas').getContext('2d');
  big.scale(2.5, 2.5);
  let bigPlan;
  for (const [kind, label] of [['cat','自分'], ['nest','寝床'], ['mouse','ネズミ（鳴いたとき）'], ['dog','イヌ'], ['person','人'], ['vac','掃除機'], ['chase','追跡中']]) {
    const row = document.createElement('li');
    const icon = document.createElement('canvas');
    icon.width = icon.height = 48;
    marker(icon.getContext('2d'), kind, 24, 24, 1.2, kind === 'cat' ? Math.PI : 0, kind === 'chase');
    row.append(icon, label);
    dialog.querySelector('ul').append(row);
  }
  function toggle() {
    if (dialog.open) { dialog.close(); return; }
    if (game.state !== 'play') return;
    clearInput();
    bigPlan ??= floorPlan(boxes, 2.5);
    draw(big, bigPlan, game, cat, true, nest);
    dialog.showModal();
  }
  button.onclick = toggle;
  dialog.querySelector('button').onclick = toggle;
  dialog.onclose = () => button.blur();
  dialog.onclick = e => {
    if (e.target === dialog || e.target === big.canvas) dialog.close();
  };
  window.addEventListener('keydown', e => {
    if (e.code === 'KeyM' && !e.ctrlKey && !e.metaKey && !e.altKey) {
      if (!e.repeat) toggle();
      e.stopImmediatePropagation();
    } else if (dialog.open) {
      // Keep Escape and Enter in the native dialog, away from the game's pause handler.
      e.stopImmediatePropagation();
    }
  }, true);
  return {
    get open() { return dialog.open; },
    draw() { draw(mini, plan, game, cat, false, nest); },
  };
}
