// 人の両腕。手のひらで触れる点・指の向き・手のひらの向きを決め、そこから肘と肩を逆算する。
// 骨格は両手を下ろした姿勢が基準で、手の骨は -y が指先、+z が親指、手のひらは体の内側を向く。
import * as THREE from '../../play/vendor/three.module.min.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const clamp = THREE.MathUtils.clamp, smooth = THREE.MathUtils.smoothstep;
const DOWN = V(0, -1, 0), REST = [.14, .2];
// 肘を逃がす向き [外, 上, 前]
const BACK = [.42, -1, -.45], BELOW = [.3, -1, -.12], ASIDE = [.4, -1, .12];

/**
 * それぞれの用事での手の置き場所（体の向きを +z とした座標。s は左手 +1 / 右手 -1）
 * h.c は指の曲げ [付け根, 先]。c: { S 両肩の中点, K 膝[左,右], H 頭, t 時刻, at 用事の対象の高さなど, item 持ち物の位置と傾き }
 */
const knee = (h, s, c) => { const k = c.K[s > 0 ? 0 : 1]; h.g.set(k.x + .01 * s, k.y + .078, k.z - .1); h.d.set(-.16 * s, -.12, 1); h.n.set(0, -1, -.06); };
/** 傾けた板状の物（本）。up が上端の向き、face が読む面の向き */
function board(c, x, y, z, tilt) {
  c.item.at.set(c.S.x + x, c.S.y + y, c.S.z + z); c.item.tilt = -tilt; c.item.on = true;
  c.up.set(0, Math.sin(tilt), Math.cos(tilt)); c.face.set(0, Math.cos(tilt), -Math.sin(tilt));
}
const POSES = {
  knees: knee,
  keys(h, s, c) {
    const tap = Math.max(0, Math.sin(c.t * 10.5 + (s > 0 ? 0 : 2.1))) * (Math.sin(c.t * 1.3) > -.6 ? .011 : 0);
    h.g.set(.105 * s + .012 * Math.sin(c.t * 2.1 + s), c.at.y + .022 + tap, c.at.z); h.d.set(-.22 * s, -.16, 1); h.n.set(0, -1, -.1);
  },
  // 本は胸の高さに立てぎみに持つ。指は表紙の裏に回し、手のひらで外側の縁をはさむ
  book(h, s, c) {
    board(c, 0, -.075, .315, .84); const { face, up, item } = c;
    h.g.copy(item.at).addScaledVector(face, -.013).addScaledVector(up, -.03); h.g.x += .092 * s;
    h.n.copy(face); h.n.x -= .4 * s; h.d.copy(up); h.d.x -= .3 * s; h.c = [.06, .22]; h.p = BELOW;
  },
  // 右の耳に当てて話す。下端は口元へ寄せ、指を前の縁に回して握る
  phone(h, s, c) {
    if (s > 0) return false;                              // 左手は下ろしたまま
    const { up, face, side, item } = c;
    up.set(-.2, .8, -.57).normalize(); face.set(1, .12, 0).addScaledVector(up, -up.x - .12 * up.y).normalize(); side.crossVectors(face, up);
    item.at.set(-.112, .052, .002).addScaledVector(up, -.045); item.on = true;
    for (const v of [up, face, side, item.at]) v.applyQuaternion(c.head);
    item.at.add(c.H); item.q.setFromRotationMatrix(c.m.makeBasis(c.tmp.crossVectors(up, c.back.copy(face).negate()), up, c.back)); item.free = true;
    h.g.copy(item.at).addScaledVector(face, -.008).addScaledVector(side, -.004).addScaledVector(up, -.02);
    h.n.copy(face); h.d.copy(side).multiplyScalar(.42).addScaledVector(up, .9); h.c = [.2, .55]; h.p = ASIDE; h.fore = .84;
  },
  mug(h, s, c) {
    const table = c.at.y, sip = table ? smooth(Math.sin(c.t * .9), .55, .9) : 0;
    if (s < 0) {
      const a = c.item.at; a.set(-.1, table || c.S.y - .3, table ? c.at.z : c.S.z + .3);
      a.lerp(c.tmp.set(c.H.x, c.H.y - .045, c.H.z + .165), sip); c.item.tilt = -.55 * sip; c.item.on = true;
      h.c = [.45, .8]; h.g.set(a.x - .045, a.y + .048, a.z - .012); h.n.set(1, 0, .15); h.d.set(.25, .12 + .3 * sip, 1);
    } else if (table) { h.g.set(.15, table + .008, c.at.z - .03); h.d.set(-.75, 0, .7); h.n.copy(DOWN); } else return false;
  },
  // 台の上の作業。右手は円を描いて動かし、左手で押さえる
  counter(h, s, c) {
    const a = c.t * 3.1; h.g.set(.15 * s, c.at.y + .012, c.at.z); if (s < 0) { h.g.x += .055 * Math.cos(a); h.g.z += .03 * Math.sin(a); }
    h.d.set(-.4 * s, -.06, 1); h.n.copy(DOWN);
  },
  // 左手でフライパンの柄、右手で木べら
  stir(h, s, c) {
    if (s < 0) {
      const a = c.t * 3.4, i = c.item; i.at.set(0, c.at.y, c.at.z); i.tilt = 0; i.on = true; i.x = .035 * Math.cos(a); i.z = .03 * Math.sin(a);
      h.c = [.8, 1.2]; h.g.set(-.105 + i.x, c.at.y + .185, c.at.z - .1 + i.z); h.n.set(.75, -.4, .25); h.d.set(.45, -.35, 1);
    } else { h.c = [.6, 1.1]; h.g.set(.15, c.at.y + .062, c.at.z - .185); h.n.set(-.3, -1, 0); h.d.set(-.65, -.1, .9); }
  },
  // 流しで両手をこすり合わせる
  wash(h, s, c) { h.g.set(.022 * s, c.at.y + .06 + .012 * Math.sin(c.t * 5 + s), c.at.z + .035 * s * Math.sin(c.t * 5)); h.d.set(-.25 * s, -.35, 1); h.n.set(-s, -.25, 0); },
  // 扉の取っ手に手をかける
  reach(h, s, c) { h.c = [.5, .9]; h.g.set(.07 * s, c.at.y + .012, c.at.z - .012 - .02 * Math.max(0, Math.sin(c.t * 2.2)) * (s < 0 ? 1 : .3)); h.d.set(-.15 * s, .22, 1); h.n.set(-.55 * s, -1, 0); },
  bag(h, s, c) { if (s > 0) return knee(h, s, c); h.c = [.35, .6]; h.g.set(-.13, c.K[1].y + .1, c.K[1].z + .14); h.d.set(.1, -.45, 1); h.n.set(1, -.1, 0); },
  wipe(h, s, c) { if (s > 0) return knee(h, s, c); h.g.set(-.1 + .09 * Math.sin(c.t * 6), .02, c.K[1].z + .2 + .04 * Math.cos(c.t * 6)); h.d.set(.1, -.25, 1); h.n.copy(DOWN); },
};

// 気持ちを表すしぐさ
Object.assign(POSES, {
  // 腰に手を当てる（叱る）
  hips(h, s, c) { const slim = .179 - c.wide; h.g.set((.158 - 1.35 * slim) * s, c.S.y - .385 + 2.8 * slim, c.S.z + .015); h.n.set(-s, -.1, -.15); h.d.set(-.42 * s, -.35, .85); h.c = [.25, .4]; h.p = [1.3, -.25, -.55]; },
  // はっとして、胸の前で両手を開く
  startle(h, s, c) { h.g.set(.165 * s, c.S.y - .02, c.S.z + .27); h.n.set(-.25 * s, -.1, 1); h.d.set(.16 * s, 1, .12); h.c = [.05, .15]; h.p = [.75, -1, -.1]; },
  // 頭を抱える
  fret(h, s, c) {
    h.g.set(.084 * s, .105, .03).applyQuaternion(c.head).add(c.H); h.d.set(-.24 * s, .9, -.34).applyQuaternion(c.head); h.n.set(-s, -.25, -.1).applyQuaternion(c.head);
    h.c = [.3, .3]; h.p = [1, -.35, .55]; h.fore = .84;
  },
});

export function makeArms(group, B) {
  const sides = [0, 1].map(i => ({
    s: i ? -1 : 1, knuckle: B.knuckles[i], tip: B.tips[i], curl: [0, 0], reach: B.hands[i].position.clone(), scale: 1, shoulder: B.arms[i], elbow: B.fore[i], hand: B.hands[i], w: 0, on: false, miss: 0,
    now: { g: V(), d: V(0, 0, 1), n: V(0, -1, 0) }, want: { g: V(), d: V(0, 0, 1), n: V(0, -1, 0), c: REST, p: BACK }, pole: V(...BACK),
  }));
  const c = { wide: .179, S: V(), K: [V(), V()], H: V(), t: 0, at: V(), item: { at: V(), tilt: 0, on: false, free: false, q: new THREE.Quaternion() }, up: V(), face: V(), side: V(), back: V(), tmp: V(), head: new THREE.Quaternion(), m: new THREE.Matrix4() };
  const O = V(), E = V(), W = V(), dir = V(), pole = V(), X = V(), Y = V(), Z = V(), a = V(), b = V(), m = new THREE.Matrix4();
  const q = new THREE.Quaternion(), pq = new THREE.Quaternion(), hq = new THREE.Quaternion(), body = new THREE.Quaternion();
  const keep = [new THREE.Quaternion(), new THREE.Quaternion(), new THREE.Quaternion()];
  const local = (bone, out) => group.worldToLocal(bone.getWorldPosition(out));

  function aim(bone, end, to) {
    bone.getWorldPosition(a); end.getWorldPosition(b).sub(a).normalize(); a.copy(to).sub(bone.getWorldPosition(X)).normalize();
    bone.parent.getWorldQuaternion(pq); bone.getWorldQuaternion(hq);
    q.setFromUnitVectors(b, a).multiply(hq); bone.quaternion.copy(pq.invert().multiply(q));
  }
  function solve(A, weight) {
    const { shoulder, elbow, hand, s, now } = A, bones = [shoulder, elbow, hand];
    bones.forEach((bone, i) => keep[i].copy(bone.quaternion));
    // 手の向き（世界座標）
    Y.copy(now.d).normalize(); X.copy(now.n).addScaledVector(Y, -now.n.dot(Y)).normalize();
    W.copy(now.g).addScaledVector(Y, -.072).addScaledVector(X, -.022); group.localToWorld(W);
    X.multiplyScalar(-s); Y.negate(); Z.crossVectors(X, Y);
    const turn = new THREE.Quaternion().setFromRotationMatrix(m.makeBasis(X, Y, Z)).premultiply(body);
    // 肘の位置
    shoulder.getWorldPosition(O); const upper = elbow.getWorldPosition(E).distanceTo(O), lower = hand.getWorldPosition(a).distanceTo(E);
    dir.copy(W).sub(O); const far = dir.length(), d = clamp(far, Math.abs(upper - lower) + .02, (upper + lower) * .992); dir.normalize(); A.miss = Math.max(0, far - d);
    W.copy(O).addScaledVector(dir, d);
    pole.copy(A.pole).setX(A.pole.x * s).applyQuaternion(body); pole.addScaledVector(dir, -pole.dot(dir)).normalize();
    const along = (upper * upper + d * d - lower * lower) / (2 * d);
    E.copy(O).addScaledVector(dir, along).addScaledVector(pole, Math.sqrt(Math.max(0, upper * upper - along * along)));
    aim(shoulder, elbow, E); aim(elbow, hand, W);
    // 手首のひねりは前腕と分け合う（手首だけがねじ切れて見えないように）
    elbow.getWorldQuaternion(hq); q.copy(hq).invert().multiply(turn);
    let roll = 2 * Math.atan2(q.y, q.w); roll = Math.atan2(Math.sin(roll), Math.cos(roll));
    elbow.quaternion.multiply(q.setFromAxisAngle(Y.set(0, 1, 0), clamp(roll * .6, -1.5, 1.5)));
    elbow.getWorldQuaternion(hq); hand.quaternion.copy(hq.invert().multiply(turn));
    if (weight < .999) bones.forEach((bone, i) => { q.copy(bone.quaternion); bone.quaternion.copy(keep[i]).slerp(q, weight); });
  }

  return {
    sides, item: c.item,
    /** name: POSES の名前。at: 対象の高さ y と、体からの前方距離 z */
    update(dt, name, at, free) {
      const pose = POSES[name], k = 1 - Math.exp(-7 * dt);
      c.t += dt; c.item.on = c.item.free = false; c.at.set(0, at?.y || 0, at?.z || 0);
      group.updateWorldMatrix(true, false); group.getWorldQuaternion(body);
      local(sides[0].shoulder, c.S).add(local(sides[1].shoulder, a)).multiplyScalar(.5); c.wide = Math.abs(a.x - c.S.x);
      local(B.shins[0], c.K[0]); local(B.shins[1], c.K[1]); local(B.head[0], c.H);
      B.head[0].getWorldQuaternion(c.head).premultiply(q.copy(body).invert());
      for (const A of [sides[1], sides[0]]) {
        A.want.c = REST; A.want.p = BACK; A.want.fore = 0; const on = !!pose && pose(A.want, A.s, c) !== false;
        // 腕を下ろしている状態からは、その場所へまっすぐ上げる
        if (on && A.w < .02) { A.now.g.copy(A.want.g); A.now.d.copy(A.want.d); A.now.n.copy(A.want.n); A.pole.set(...A.want.p); }
        A.w += ((on ? 1 : 0) - A.w) * k; if (on && A.w > .995) A.w = 1;
        if (on) { const f = A.name === name || A.w < .7 ? 1 : k * 1.6; A.now.g.lerp(A.want.g, Math.min(1, f)); A.now.d.lerp(A.want.d, Math.min(1, f)); A.now.n.lerp(A.want.n, Math.min(1, f)); if (A.now.g.distanceTo(A.want.g) < .03) A.name = name; }
        else A.name = null;
        // 指は手のひらの側へ曲げる
        for (let i = 0; i < 2; i++) { A.curl[i] += ((on ? A.want.c[i] : 0) - A.curl[i]) * k; const bone = i ? A.tip : A.knuckle; if (bone && A.curl[i] > .002) bone.quaternion.multiply(q.setFromAxisAngle(Y.set(0, 0, 1), -A.s * A.curl[i] * free)); }
        // 耳元まで上げる時だけ、短めの前腕を実際の比率（上腕の fore 倍）に近づけて肘を下げる
        const natural = A.elbow.position.length() / A.reach.length();
        A.scale += ((on && A.want.fore ? Math.max(1, A.want.fore * natural) : 1) - A.scale) * k; A.hand.position.copy(A.reach).multiplyScalar(1 + (A.scale - 1) * free);
        if (on) A.pole.lerp(a.set(...A.want.p), k);
        const w = A.w * free; if (w > .003) solve(A, w); else A.miss = 0;
      }
    },
  };
}
