import * as THREE from '../../play/vendor/three.module.min.js';

// The GLBs keep the original topology for distant views. Geometry is shared across clones.
const farGeometry = new WeakMap();

export async function loadDetails(gltf) {
  const loads = [];
  gltf.scene.traverse((node) => {
    const index = node.userData.farMesh;
    if (!node.isMesh || !Number.isInteger(index)) return;
    loads.push(gltf.parser.getDependency('mesh', index).then(({ geometry }) => {
      if (node.geometry.hasAttribute('color') && !geometry.hasAttribute('color')) {
        const white = new Uint8Array(geometry.attributes.position.count * 3).fill(255);
        geometry.setAttribute('color', new THREE.BufferAttribute(white, 3, true));
      }
      farGeometry.set(node.geometry, geometry);
    }));
  });
  await Promise.all(loads);
  return gltf;
}

export const farOf = (geometry) => farGeometry.get(geometry);

// Hysteresis prevents rapid changes at the distance threshold.
export function detailControl(group, range) {
  const meshes = [], extras = [];
  group.traverseVisible((node) => {
    if (node.userData.nearOnly) {
      extras.push(node);
      return;
    }
    if (!node.isMesh) return;
    const far = farGeometry.get(node.geometry);
    if (far) meshes.push({ node, near: node.geometry, far });
  });
  let close = true;
  return {
    setDistance(distance, mobile, fur) {
      const threshold = range * (mobile ? 0.68 : 1) * (close ? 1.12 : 1);
      const show = distance < threshold;
      if (close !== show) {
        for (const { node, near, far } of meshes) node.geometry = show ? near : far;
        close = show;
      }
      for (const o of extras) o.visible = close && (!o.userData.shell || fur);
    },
  };
}

// Work in the unposed mesh coordinate system so highlights stay on the correct material.
function surface(mat, key, code, roughness, light = '', uniforms = {}) {
  mat.customProgramCacheKey = () => key;
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = 'varying vec3 vRest;\n' + shader.vertexShader.replace(
      '#include <begin_vertex>', '#include <begin_vertex>\nvRest = position;');
    shader.fragmentShader = 'varying vec3 vRest;\n' + shader.fragmentShader
      .replace('#include <map_fragment>', '#include <map_fragment>\n' + code)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n' + roughness)
      .replace('#include <opaque_fragment>', light + '\n#include <opaque_fragment>');
  };
}

// Eyes are part of each textured face. Use the unposed coordinates so the
// eyelids and small corneal highlights follow the head through every pose.
const patched = new WeakSet();
/**
 * 腕を下ろした姿勢で作られた服は、腕に隠れていた脇と腰に、袖や手の色が写り込んでいる。
 * その部分を、まわりの正しい生地の色をメッシュ伝いになじませた色で埋める（_fill: 色と強さ）。
 */
function mendClothes(mesh, woman, g = mesh.geometry) {
  if (!g || patched.has(g)) return; patched.add(g);
  const P = g.attributes.position, uv = g.attributes.uv, seam = g.attributes._seam, si = g.attributes.skinIndex, sw = g.attributes.skinWeight, n = P.count;
  const fill = new Float32Array(n * 4); g.setAttribute('_fill', new THREE.BufferAttribute(fill, 4));
  const image = mesh.material.map?.image; if (!image || !seam) return;
  const S = 1024, c = document.createElement('canvas'); c.width = c.height = S;
  const pen = c.getContext('2d', { willReadFrequently: true }); pen.drawImage(image, 0, 0, S, S);
  const px = pen.getImageData(0, 0, S, S).data, lin = v => ((v / 255 + .055) / 1.055) ** 2.4;
  const body = mesh.skeleton.bones.map(b => /Hips|Spine|UpLeg/.test(b.name));
  const waist = woman ? [.962, .994] : [1.0, 1.045], tone = woman ? [[.62, .52, .47], [.258, .256, .183]] : [[.03, .029, .041], [.64, .60, .635]];
  // 縫い目で分かれた頂点を位置でまとめる
  const ids = new Map(), node = new Int32Array(n).fill(-1), nodes = [];
  for (let i = 0; i < n; i++) {
    const y = P.getY(i); if (y < .5 || y > 1.24) continue;
    let k = 0; for (let j = 1; j < 4; j++) if (sw.getComponent(i, j) > sw.getComponent(i, k)) k = j;
    if (!body[si.getComponent(i, k)] || (seam.getX(i) > .02 && seam.getY(i) > .5)) continue;
    const key = Math.round(P.getX(i) * 5e3) + ',' + Math.round(y * 5e3) + ',' + Math.round(P.getZ(i) * 5e3);
    let id = ids.get(key); if (id === undefined) { ids.set(key, id = nodes.length); nodes.push({ y, x: Math.abs(P.getX(i)), part: y < waist[0] ? 0 : y > waist[1] ? 1 : 2, bad: 0, sum: [0, 0, 0], count: 0, near: new Set() }); }
    node[i] = id; const o = nodes[id], u = ((uv.getY(i) * S & S - 1) * S + (uv.getX(i) * S & S - 1)) * 4, rgb = [lin(px[u]), lin(px[u + 1]), lin(px[u + 2])];
    // 縫い目の内側か、体の横で生地と違う色をしている点は、埋める対象
    const t = tone[o.part === 1 ? 1 : 0], r = rgb.map((v, j) => v / t[j]), hi = Math.max(...r), lo = Math.min(...r);
    if (seam.getX(i) > .02) o.bad = 1; else if (o.part < 2 && o.x > .085 && (hi / lo > (woman ? 1.32 : 1.9) || hi > (woman ? 1.55 : 2.4) || lo < .5)) o.bad = 1;
    rgb.forEach((v, j) => o.sum[j] += v); o.count++;
  }
  const ix = g.index; if (!ix) return;
  for (let t = 0; t < ix.count; t += 3) for (let j = 0; j < 3; j++) {
    const a = node[ix.getX(t + j)], b = node[ix.getX(t + (j + 1) % 3)];
    if (a >= 0 && b >= 0 && a !== b && nodes[a].part === nodes[b].part) { nodes[a].near.add(b); nodes[b].near.add(a); }
  }
  // 境目のにじみごと、2周り広げて埋める
  for (let ring = 1; ring < 3; ring++) nodes.filter(o => !o.bad && o.part < 2 && [...o.near].some(k => nodes[k].bad === ring)).forEach(o => { o.bad = ring + 1; });
  const open = nodes.filter(o => o.bad && o.part < 2);
  for (const o of nodes) o.rgb = o.bad ? tone[o.part === 1 ? 1 : 0].slice() : o.sum.map(v => v / o.count);
  for (const o of open) o.near = [...o.near];
  for (let pass = 0; pass < 140; pass++) for (const o of open) {
    if (!o.near.length) continue; let r = 0, q = 0, b = 0;
    for (const k of o.near) { const v = nodes[k].rgb; r += v[0]; q += v[1]; b += v[2]; }
    const w = 1.7 / o.near.length, m = -.7; o.rgb[0] = o.rgb[0] * m + r * w; o.rgb[1] = o.rgb[1] * m + q * w; o.rgb[2] = o.rgb[2] * m + b * w;
  }
  for (let i = 0; i < n; i++) { const o = nodes[node[i]]; if (!o || !o.bad || o.part === 2) continue; fill.set(o.rgb, i * 4); fill[i * 4 + 3] = o.bad === 3 ? .5 : 1; }
  // 色のない頂点へ補間されて黒ずまないよう、となりの色を入れておく
  for (let t = 0; t < ix.count; t += 3) { const v = [0, 1, 2].map(j => ix.getX(t + j)), s = v.find(k => fill[k * 4 + 3] > 0); if (s !== undefined) for (const k of v) if (!fill[k * 4 + 3] && !fill[k * 4]) fill.set(fill.subarray(s * 4, s * 4 + 3), k * 4); }
}

// 表情。[眉を上げる, 眉を寄せる(怒り), 眉尻を下げる(困り), 口角], [目を見開く, 目を細める, 口を開く]
const MOODS = {
  calm: [0, 0, 0, -.3, 0, 0, 0], happy: [.1, 0, 0, .55, 0, .35, 0], wonder: [.55, 0, .1, -.45, .45, 0, .12],
  surprise: [1, 0, .15, -.4, .85, 0, .72], angry: [0, 1, 0, -1, .1, .4, 0], trouble: [.1, 0, 1, -1, 0, .25, .12],
};
// 顔の各部の位置（m）。cx, 目の高さ, 眉の高さ, 目の左右, 口の線の高さ, 口角の左右, 口の線の反り
const FACE = [[.002, 1.612, .017, .034, -.071, .031, 5.2], [-.003, 1.494, .016, .032, -.065, .028, 3.8]];
const faceWarp = ([cx, eye, brow, ex, my, mx, bend]) => `
  if (position.y > ${(eye - .13).toFixed(3)}) {
    vec2 f = position.xy - vec2(${cx.toFixed(4)}, ${eye.toFixed(4)}); float ax = abs(f.x), sx = sign(f.x), fr = smoothstep(.035, .056, position.z);
    float by = f.y - ${brow.toFixed(4)}, bw = (by > 0. ? exp(-by*by/.0005) : exp(-by*by/.00006)) * (1. - smoothstep(.052, .07, ax)) * fr;
    float inner = 1. - smoothstep(.01, .044, ax), arch = smoothstep(.012, .038, ax);
    transformed.y += bw * (uMood.x * (.0062 + .0022*arch) + uMood.z * (.0082*inner - .0042*(1.-inner)) - uMood.y * (.0078*inner - .0024*(1.-inner)));
    transformed.x -= sx * bw * inner * .0036 * (uMood.y + .5*uMood.z); transformed.z += bw * inner * .0022 * uMood.y;
    float lx = (1. - smoothstep(.013, .022, abs(ax - ${ex.toFixed(4)}))) * fr, lu = f.y - .0055, ll = f.y + .0085;
    transformed.y += lx * (exp(-lu*lu/.000022) * (uFace.x*.0036 - uFace.y*.0022 - uMood.y*.0016*(1.4-ax*25.)) + exp(-ll*ll/.00002) * (uFace.y*.0024 - uFace.x*.0014));
    float line = f.y - (${my.toFixed(4)} + ${bend.toFixed(2)}*f.x*f.x), ck = exp(-pow((ax - ${mx.toFixed(4)})/.013, 2.) - pow(line/.011, 2.)) * fr;
    transformed.y += ck * uMood.w * (uMood.w > 0. ? .0052 : .0078); transformed.x += sx * ck * (.0026*uMood.w - .0055*uFace.z);
    float jaw = (1. - smoothstep(-.0065, .0035, line)) * (1. - smoothstep(.016, .046, ax)) * smoothstep(-.075, -.028, line) * fr;
    transformed.y -= jaw * uFace.z * .0072; transformed.y += uFace.z * .0016 * smoothstep(-.001, .001, line) * exp(-line*line/.00006) * (1. - smoothstep(.01, .026, ax)) * fr;
  }`;
export function portraitSurface(root, woman) {
  const face = root.getObjectByName(root.name + 'Surface');
  mendClothes(face, woman); mendClothes(face, woman, farGeometry.get(face.geometry));      // 遠くで使う簡略メッシュも
  const mat = face.material = face.material.clone();
  const lid = { value: 0 }, mood = { value: new THREE.Vector4() }, shape = { value: new THREE.Vector3() }, spot = FACE[woman ? 1 : 0];
  surface(mat, root.name + 'Portrait', `
    // _SEAM holds the seam blend and the sleeve mask for the fitted rig.
    vec3 cloth = ${woman ? 'vec3(.292,.290,.208)' : 'vec3(.728,.690,.728)'};
    vec3 trousers = ${woman ? 'vec3(.748,.634,.578)' : 'vec3(.035,.034,.047)'};
    vec3 cuff = mix(vec3(.52,.26,.17),cloth,smoothstep(${woman ? '.966,.99' : '.854,.865'},vRest.y));
    vec3 side = mix(trousers,cloth,smoothstep(${woman ? '.990,.996' : '1.0,1.02'},vRest.y));
    ${woman ? 'side = mix(side,vec3(.36,.19,.11),smoothstep(.966,.970,vRest.y)*(1.-smoothstep(.990,.994,vRest.y)));' : ''}
    diffuseColor.rgb = mix(diffuseColor.rgb,mix(side,cuff,vSeam.g)*.87,vSeam.r);
    diffuseColor.rgb = mix(diffuseColor.rgb,vFill.rgb,vFill.a);
    vec2 eye = vRest.xy - ${woman ? 'vec2(-.003,1.494)' : 'vec2(.002,1.612)'};
    eye.x = abs(eye.x) - ${woman ? '.031' : '.034'};
    float front = smoothstep(.042,.058,vRest.z);
    float skin = smoothstep(.07,.22,diffuseColor.r-diffuseColor.b) * smoothstep(.09,.32,diffuseColor.r) * smoothstep(-.23,-.15,eye.y);
    float head = smoothstep(-.2,-.14,eye.y);
    float shape = length(eye * vec2(60.,148.));
    float socket = (1.-smoothstep(.76,1.12,shape)) * front;
    float glint = (1.-smoothstep(.0004,.0018,length(eye - vec2(-.001,.0016)))) * socket;
    float crease = smoothstep(.0002,.0013,abs(eye.y+.0025-15.*eye.x*eye.x));
    vec3 closed = mix(vec3(.061,.027,.021),vec3(.56,.31,.215),crease);
    diffuseColor.rgb = mix(diffuseColor.rgb,closed,uLid*socket);
    // 口の中と、眉間・額のしわ
    vec2 fp = vRest.xy - vec2(${spot[0].toFixed(4)},${spot[1].toFixed(4)}); float ax = abs(fp.x);
    float lips = fp.y - (${spot[4].toFixed(4)} + ${spot[6].toFixed(2)}*fp.x*fp.x);
    diffuseColor.rgb = mix(diffuseColor.rgb,vec3(.045,.012,.012),step(.03,uFace.z)*(1.-smoothstep(.72,1.,length(vec2(fp.x/.0115,(lips+.0008)/(.0006+.0034*uFace.z)))))*front);
    float knit = uMood.y*(1.-smoothstep(.0004,.0017,abs(ax-.0052-.10*(fp.y-.012))))*smoothstep(.002,.009,fp.y)*(1.-smoothstep(.016,.027,fp.y));
    float brow = max(uMood.x,uMood.z*.8)*(1.-smoothstep(.0003,.0014,abs(mod(fp.y-.034+6.*ax*ax,.009)-.0045)))*smoothstep(.029,.034,fp.y)*(1.-smoothstep(.046,.052,fp.y))*(1.-smoothstep(.016,.036,ax));
    diffuseColor.rgb *= 1. - front*(.38*knit + .10*brow);
  `, `
    roughnessFactor = mix(.85-.23*skin,.33,socket*(1.-uLid));
  `, `
    // A warm diffuse fill softens the hard transition on skin in shaded rooms.
    outgoingLight += diffuseColor.rgb * (vec3(.175,.143,.125)*skin + .056*head);
    outgoingLight += diffuseColor.rgb * .075 * vSeam.b * (1.-vFill.a);
    outgoingLight += vec3(.42,.48,.51) * glint * (1.-uLid);
  `);
  const prepare = mat.onBeforeCompile;
  mat.onBeforeCompile = shader => {
    prepare(shader);
    shader.uniforms.uLid = lid; shader.uniforms.uMood = mood; shader.uniforms.uFace = shape;
    shader.vertexShader = 'uniform vec4 uMood; uniform vec3 uFace; attribute vec3 _seam; attribute vec4 _fill; varying vec3 vSeam; varying vec4 vFill;\n' + shader.vertexShader
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvSeam = _seam; vFill = _fill;' + faceWarp(spot));
    shader.fragmentShader = 'uniform float uLid; uniform vec4 uMood; uniform vec3 uFace; varying vec3 vSeam; varying vec4 vFill;\n' + shader.fragmentShader
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal = normalize(mix(normal, nonPerturbedNormal, vFill.a));');
  };
  let timer = 1 + 3 * Math.random(); const now = MOODS.calm.slice();
  return { dispose: () => mat.dispose(), update(dt, name) {
    const to = MOODS[name] || MOODS.calm, k = 1 - Math.exp(-dt * (name === 'surprise' ? 22 : 7));
    now.forEach((v, i) => { now[i] = v + (to[i] - v) * k; }); mood.value.fromArray(now); shape.value.fromArray(now, 4);
    if (name === 'surprise') timer = Math.max(timer, .3);          // 驚いた瞬間はまばたきしない
    timer -= dt;
    if (timer < -.18) timer = 2.1 + 3.7 * Math.random();
    lid.value = timer < 0 ? Math.sin(-timer * Math.PI / .18) ** 2 : 0;
  } };
}

export function whiskers() {
  const positions = [];
  for (const side of [-1, 1]) {
    for (let i = 0; i < 6; i++) {
      const base = new THREE.Vector3(.0031*side, .012 + i*.00046, .0368 - i*.00047);
      const tip = new THREE.Vector3(side*(.019 + i*.0015), .008 + .0033*i, .043 - .0056*i);
      const bend = base.clone().lerp(tip, .42);
      bend.y += .0027;
      bend.z += .005;
      const curve = new THREE.QuadraticBezierCurve3(base,bend,tip);
      const points = curve.getPoints(6);
      for (let j = 1; j < points.length; j++) positions.push(...points[j-1].toArray(), ...points[j].toArray());
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions,3));
  const lines = new THREE.LineSegments(geometry, new THREE.LineBasicMaterial({
    color: 0xe6cead, transparent: true, opacity: .42, depthWrite: false,
  }));
  lines.userData.nearOnly = true;
  return lines;
}

// A few short guard hairs on the silhouette. Reuse the vertices for all mice.
const coatBuffers = new WeakMap();
export function mouseCoat(mesh, deform) {
  const source = mesh.geometry;
  let geometry = coatBuffers.get(source);
  if (!geometry) {
    const { position, normal } = source.attributes;
    const points = [];
    const root = new THREE.Vector3(), tip = new THREE.Vector3();
    for (let i = 0; i < position.count; i += 3) {
      root.fromBufferAttribute(position, i);
      if (root.z < -.034 || root.z > .024 || root.y < .008) continue;
      if (root.z > .012 && Math.abs(root.x) > .005 && root.y > .023) continue;
      tip.fromBufferAttribute(normal, i);
      tip.z -= .62;
      tip.normalize().multiplyScalar(.00048 + .0005 * ((i * 37) % 101) / 101).add(root);
      points.push(root.x, root.y, root.z, tip.x, tip.y, tip.z);
    }
    geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
    coatBuffers.set(source, geometry);
  }
  const material = new THREE.LineBasicMaterial({
    color: 0x967960, transparent: true, opacity: .095, depthWrite: false,
  });
  material.onBeforeCompile = deform;
  const fur = new THREE.LineSegments(geometry, material);
  fur.userData.nearOnly = fur.userData.shell = true;
  return fur;
}

// 猫のまぶた。0 で開き、1 で閉じる
export const catLid = { value: 0 };

// 目と鼻だけに濡れた光沢を付ける。座標はスキニング前のモデル固有の位置（m）。
export function petSurface(scene, cat) {
  scene.traverse((node) => {
    if (!node.isSkinnedMesh || node.name !== (cat ? 'Mikan' : 'Honey')) return;
    const eye = cat ? 'vec3(.0373,.638,.483)' : 'vec3(.0413,.741,.471)';
    const radius = cat ? 'vec2(.017,.015)' : 'vec2(.012,.009)';
    surface(node.material, cat ? 'tabby' : 'retriever', `
      vec3 p = vRest / ${cat ? '0.46' : '1.'};
      vec3 eyeCenter = ${eye};
      vec2 xy = vec2(p.x - sign(p.x)*eyeCenter.x, p.y-eyeCenter.y) / ${radius};
      float front = 1. - smoothstep(.012,.021,abs(p.z-eyeCenter.z));
      float eyeMask = front * (1. - smoothstep(.76,1.02,length(xy)));
      float sparkle = eyeMask * (1. - smoothstep(.064,.22,length(xy-vec2(-.21,.29))));
      float nose = smoothstep(${cat ? '.523,.532' : '.55,.57'}, p.z);
      ${cat ? `
      // 上から下りるまぶた。閉じた線だけ暗く残す
      float lidEdge = mix(1.25, -.55, uLid) + .28 * xy.x * xy.x;
      float lid = eyeMask * smoothstep(-.09, .09, xy.y - lidEdge) * step(.001, uLid);
      float crease = 1. - smoothstep(.05, .2, abs(xy.y - lidEdge));
      diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(.50,.215,.066), vec3(.045,.018,.01), crease), lid);
      eyeMask *= 1. - lid; sparkle *= 1. - lid;` : `
      float iris = smoothstep(.39,.65,length(xy)) * (1. - smoothstep(.72,1.,length(xy)));
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.009,.005,.003) + vec3(.17,.067,.021)*iris, eyeMask*.8);`}
    `, 'roughnessFactor = mix(roughnessFactor, .26, max(eyeMask,nose*.82));',
    `
      // Back-scattering at grazing angles softens the silhouette of the coat.
      float fuzz = pow(1. - min(1.,abs(dot(normal, normalize(vViewPosition)))), 3.);
      float fur = (1.-eyeMask)*(1.-nose);
      outgoingLight += (.075 + .23 * outgoingLight) * sqrt(diffuseColor.rgb) * fur * fuzz;
      outgoingLight += vec3(.88,.91,.95)*sparkle + vec3(.018,.016,.014)*eyeMask*smoothstep(-.04,.33,xy.y);
    `, cat ? { uLid: catLid } : {});
    if (cat) {
      const prepare = node.material.onBeforeCompile;
      node.material.onBeforeCompile = (shader) => {
        prepare(shader);
        shader.fragmentShader = 'uniform float uLid;\n' + shader.fragmentShader;
      };
    }
  });
}

// 短毛の厚み。元の形を外側へ少しずつ膨らませた層を重ね、毛の1本ずつを抜き出す。
// 座標はスキニング前（m）なので、どの姿勢でも毛は体に付いて動く。
export function furShells(skin, layers) {
  const source = farOf(skin.geometry) || skin.geometry;
  const geometry = new THREE.InstancedBufferGeometry();
  geometry.index = source.index;
  for (const name in source.attributes) geometry.setAttribute(name, source.attributes[name]);
  geometry.instanceCount = layers;
  const base = skin.material;
  const material = new THREE.MeshStandardMaterial({ map: base.map, roughness: .95, alphaToCoverage: true });
  material.customProgramCacheKey = () => 'cat-fur';
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uLayers = { value: layers };
    shader.vertexShader = `uniform float uLayers; varying vec3 vRoot; varying float vTip, vLen;
` + shader.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      vRoot = position; vTip = (float(gl_InstanceID) + 1.) / uLayers;
      vec3 q = position;
      float headZone = smoothstep(.13, .19, q.z) * smoothstep(.20, .245, q.y);
      float muzzle = smoothstep(.195, .226, q.z) * smoothstep(.20, .23, q.y);
      float ear = smoothstep(.318, .338, q.y) * smoothstep(.1, .15, q.z);
      float leg = 1. - smoothstep(.055, .15, q.y);
      float tail = smoothstep(-.135, -.165, q.z) * smoothstep(.2, .24, q.y);
      vLen = mix(.0072, .0042, headZone);
      vLen = mix(vLen, .0105, max(tail, smoothstep(.09,.14,q.z) * (1.-headZone) * smoothstep(.12,.17,q.y)));
      vLen = mix(vLen, .0026, leg);
      vLen *= (1. - .93 * muzzle) * (1. - .85 * ear);
      // 毛は後ろと下へ寝る
      vec3 lay = mix(vec3(0., -.35, -.95), vec3(0., .40, -.45), tail);
      transformed += (normalize(normal) + lay * vTip * 1.15) * vLen * vTip;`);
    shader.fragmentShader = `varying vec3 vRoot; varying float vTip, vLen;
      float hash3(vec3 p) { p = fract(p * vec3(.1031,.1030,.0973)); p += dot(p, p.yxz + 33.33); return fract((p.x + p.y) * p.z); }
` + shader.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>
      if (vLen < .0009) discard;
      vec3 cell = vRoot * vec3(620., 620., 470.);
      vec3 id = floor(cell), inCell = fract(cell) - .5;
      float rnd = hash3(id + 91.), clump = hash3(floor(vRoot * vec3(170., 170., 105.)) + 17.);
      float tall = .42 + .38 * rnd + .2 * clump;
      float width = .74 * (1. - .8 * vTip / tall);
      float gap = width - length(inCell);
      float soft = max(fwidth(gap), .06);
      float cover = vTip > tall ? 0. : smoothstep(-soft, soft, gap);
      if (cover < .12) discard;
      diffuseColor.a = cover;
      diffuseColor.rgb *= mix(.66, 1.06, vTip) * (.90 + .10 * rnd + .10 * clump);`)
      .replace('#include <opaque_fragment>', `
      float rim = pow(1. - min(1., abs(dot(normal, normalize(vViewPosition)))), 2.5);
      outgoingLight += outgoingLight * .55 * rim * vTip;
      #include <opaque_fragment>`);
  };
  const fur = new THREE.SkinnedMesh(geometry, material);
  fur.name = 'Pelt';
  fur.bind(skin.skeleton, skin.bindMatrix);
  fur.castShadow = false; fur.receiveShadow = true; fur.frustumCulled = false;
  return fur;
}
