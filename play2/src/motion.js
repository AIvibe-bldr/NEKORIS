// 人の動きの記録（モーションキャプチャ）。tools/mocap で作った assets/motion.bin を読む。
// The data used in this project was obtained from mocap.cs.cmu.edu.
// The database was created with funding from NSF EIA-0196217.
import * as THREE from '../../play/vendor/three.module.min.js';

export const motions = {};
/** 読めなければ空のまま（人は以前の歩き方・座り方で動く） */
export async function loadMotion() {
  try {
    const res = await fetch('assets/motion.bin?p=2'); if (!res.ok) throw new Error(res.status);
    const buf = await res.arrayBuffer(), n = new DataView(buf).getUint32(0, true);
    const head = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, n))), data = new Int16Array(buf, 4 + n);
    const w = head.bones.length * 4 + 3;
    for (const c of head.clips) motions[c.name] = { ...c, bones: head.bones, width: w, data: data.subarray(c.at, c.at + c.frames * w), length: c.loop ? c.frames / c.fps : (c.frames - 1) / c.fps };
  } catch (error) { console.warn('動きの記録を読めませんでした', error); }
}

/** 歩き・走り・待機は、これまでどおり AnimationMixer で混ぜる */
export function clipFrom(m, i, hips, name) {
  const n = m.frames + 1, times = Float32Array.from({ length: n }, (_, k) => k / m.fps), tracks = [];
  m.bones.forEach((bone, b) => {
    const v = new Float32Array(n * 4);
    for (let k = 0; k < n; k++) for (let j = 0; j < 4; j++) v[k * 4 + j] = m.data[(k % m.frames) * m.width + b * 4 + j] / 32767;
    tracks.push(new THREE.QuaternionKeyframeTrack(`mixamorig${bone}_${i}.quaternion`, times, v));
  });
  const p = new Float32Array(n * 3), at = m.width - 3;
  for (let k = 0; k < n; k++) hips.toArray(p, k * 3), [0, 1, 2].forEach(j => { p[k * 3 + j] += m.data[(k % m.frames) * m.width + at + j] / 20000; });
  tracks.push(new THREE.VectorKeyframeTrack(`mixamorigHips_${i}.position`, times, p));
  return new THREE.AnimationClip(name, m.length, tracks);
}

/** 座る・立つは、進み具合に合わせて直接読む */
export function makeSampler(top, i) {
  const bones = motions['sit' + i].bones.map(b => top.getObjectByName(`mixamorig${b}_${i}`)), a = new THREE.Quaternion(), b = new THREE.Quaternion();
  return (m, t, weight, move, skip) => {
    if (weight < .002) return;
    const x = (m.loop ? (t % m.length + m.length) % m.length : THREE.MathUtils.clamp(t, 0, m.length)) * m.fps, k = Math.min(m.frames - 1, Math.floor(x)), f = x - k;
    const p = k * m.width, q = (m.loop ? (k + 1) % m.frames : Math.min(k + 1, m.frames - 1)) * m.width, d = m.data;
    bones.forEach((bone, j) => {
      if (!bone || skip?.test(bone.name)) return;
      const o = j * 4; a.set(d[p + o], d[p + o + 1], d[p + o + 2], d[p + o + 3]).normalize(); b.set(d[q + o], d[q + o + 1], d[q + o + 2], d[q + o + 3]).normalize();
      a.slerp(b, f); if (weight > .998) bone.quaternion.copy(a); else bone.quaternion.slerp(a, weight);
    });
    if (move) { const o = m.width - 3, g = (j) => (d[p + o + j] * (1 - f) + d[q + o + j] * f) / 20000; move.set(g(0), g(1), g(2)); }
  };
}

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
/** 歩いていない間、足の裏を床に留める。体が離れたら、片足ずつ踏み替える */
export function makeFeet(group, inner, B) {
  group.updateWorldMatrix(true, true);
  const feet = [0, 1].map(i => ({ s: i ? -1 : 1, thigh: B.thighs[i], shin: B.shins[i], foot: B.feet[i], home: group.worldToLocal(B.feet[i].getWorldPosition(V())), at: V(), yaw: 0, from: V(), to: V(), y0: 0, y1: 0, t: 1, dur: .3, lift: 0 }));
  const want = V(), hip = V(), knee = V(), ankle = V(), goal = V(), dir = V(), pole = V(), a = V(), b = V(), last = V(), vel = V();
  const q = new THREE.Quaternion(), hq = new THREE.Quaternion(), pq = new THREE.Quaternion(), Y = V(0, 1, 0), e = new THREE.Euler();
  let w = 0, fresh = true, rest = 0;
  function aim(bone, end, to) {
    bone.getWorldPosition(a); end.getWorldPosition(b).sub(a).normalize(); a.subVectors(to, a).normalize();
    bone.parent.getWorldQuaternion(pq); bone.getWorldQuaternion(hq); bone.quaternion.copy(pq.invert().multiply(q.setFromUnitVectors(b, a).multiply(hq)));
  }
  const out = {
    feet,
    /** still: 0 歩いている 〜 1 止まっている */
    update(dt, still) {
      const yaw = group.rotation.y;
      vel.copy(group.position).sub(last).divideScalar(Math.max(dt, .001)); last.copy(group.position);
      if (vel.length() > 6) { fresh = true; vel.set(0, 0, 0); }
      const speed = vel.length(); rest = speed > .05 ? 0 : rest + dt;
      const on = still > .5;
      if (!on || fresh) for (const f of feet) {                // 歩いている間は、足の位置を覚えておくだけ
        f.foot.getWorldPosition(f.at); f.lift = Math.max(0, f.at.y - f.home.y); f.at.y = 0; f.yaw = yaw; f.t = 1;
        if (fresh) { f.at.copy(f.home).applyAxisAngle(Y, yaw).add(group.position).setY(0); f.lift = 0; }
      }
      fresh = false;
      w += ((on ? 1 : 0) - w) * (1 - Math.exp(-dt * (on ? 16 : 12))); if (w < .004) { w = on ? w : 0; if (!on) return; }
      if (on) {
        let far = null, most = 0; const moving = feet.some(f => f.t < 1);
        for (const f of feet) {
          want.copy(f.home).applyAxisAngle(Y, yaw).add(group.position).setY(0);
          if (f.t < 1) {
            f.t = Math.min(1, f.t + dt / f.dur); f.to.lerp(goal.copy(want).addScaledVector(vel, f.dur * (.45 + .5 * (1 - f.t))), .35); f.y1 = f.yaw0 + wrap(yaw - f.yaw0);
            const u = THREE.MathUtils.smootherstep(f.t, .04, .96); f.at.lerpVectors(f.from, f.to, u); f.yaw = f.yaw0 + (f.y1 - f.yaw0) * u; f.lift = Math.sin(Math.PI * f.t) * f.high + f.lift0 * (1 - f.t) ** 2;
            continue;
          }
          const d = want.distanceTo(f.at) + Math.abs(wrap(yaw - f.yaw)) * .16 + f.lift * 3;
          if (d > most) { most = d; far = f; }
        }
        if (!moving && far && most > (rest > .22 ? .03 : .085)) {
          const f = far; want.copy(f.home).applyAxisAngle(Y, yaw).add(group.position).setY(0);
          f.t = 0; f.from.copy(f.at); f.to.copy(want); f.yaw0 = f.yaw; f.lift0 = f.lift; f.dur = THREE.MathUtils.clamp(.36 - speed * .14, .2, .36); f.high = THREE.MathUtils.clamp(most * .28, .018, .055);
        }
      }
      // 脚が届かない分だけ腰を下げる
      let drop = 0;
      group.updateWorldMatrix(true, true);
      for (const f of feet) {
        f.goal ??= V(); f.goal.set(f.at.x, f.home.y + f.lift, f.at.z); f.foot.getWorldPosition(a); f.goal.lerpVectors(a, f.goal, w);
        f.thigh.getWorldPosition(hip); f.len ??= [f.shin.position.length(), f.foot.position.length()];
        const flat = Math.hypot(f.goal.x - hip.x, f.goal.z - hip.z), full = (f.len[0] + f.len[1]) * .997;
        drop = Math.max(drop, hip.y - f.goal.y - Math.sqrt(Math.max(.01, full * full - flat * flat)));
      }
      inner.position.y -= Math.min(.12, drop) * w; inner.updateWorldMatrix(false, true);
      for (const f of feet) {
        const [up, low] = f.len; f.thigh.getWorldPosition(hip); f.shin.getWorldPosition(knee);
        dir.copy(f.goal).sub(hip); const d = THREE.MathUtils.clamp(dir.length(), Math.abs(up - low) + .02, (up + low) * .9985); dir.normalize();
        pole.copy(knee).sub(hip); pole.x += Math.sin(yaw) * .03; pole.z += Math.cos(yaw) * .03; pole.addScaledVector(dir, -pole.dot(dir)).normalize();
        const along = (up * up + d * d - low * low) / (2 * d);
        knee.copy(hip).addScaledVector(dir, along).addScaledVector(pole, Math.sqrt(Math.max(0, up * up - along * along)));
        aim(f.thigh, f.shin, knee); goal.copy(hip).addScaledVector(dir, d); aim(f.shin, f.foot, goal);
        f.shin.getWorldQuaternion(pq); f.foot.getWorldQuaternion(hq);
        q.setFromEuler(e.set(f.t < 1 ? .5 * f.lift / .05 * (1 - f.t) * .6 : 0, yaw + wrap(f.yaw - yaw), 0, 'YXZ')); hq.slerp(q, w); f.foot.quaternion.copy(pq.invert().multiply(hq));
      }
    },
  };
  return out;
}
