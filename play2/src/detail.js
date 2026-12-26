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
export function portraitSurface(root, woman) {
  const face = root.getObjectByName(root.name + 'Surface');
  const mat = face.material = face.material.clone();
  const lid = { value: 0 };
  surface(mat, root.name + 'Portrait', `
    // _SEAM holds the seam blend and the sleeve mask for the fitted rig.
    vec3 cloth = ${woman ? 'vec3(.214,.216,.142)' : 'vec3(.706,.626,.604)'};
    vec3 trousers = ${woman ? 'vec3(.628,.491,.402)' : 'vec3(.018,.016,.024)'};
    vec3 cuff = mix(vec3(.52,.26,.17),cloth,smoothstep(${woman ? '.966,.99' : '.854,.865'},vRest.y));
    vec3 side = mix(trousers,cloth,smoothstep(${woman ? '.925,.942' : '.962,.978'},vRest.y));
    diffuseColor.rgb = mix(diffuseColor.rgb,mix(side,cuff,vSeam.g)*.87,vSeam.r);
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
  `, `
    roughnessFactor = mix(.85-.23*skin,.33,socket*(1.-uLid));
  `, `
    // A warm diffuse fill softens the hard transition on skin in shaded rooms.
    outgoingLight += diffuseColor.rgb * (vec3(.175,.143,.125)*skin + .056*head);
    outgoingLight += diffuseColor.rgb * .075 * vSeam.b;
    outgoingLight += vec3(.42,.48,.51) * glint * (1.-uLid);
  `);
  const prepare = mat.onBeforeCompile;
  mat.onBeforeCompile = shader => {
    prepare(shader);
    shader.uniforms.uLid = lid;
    shader.vertexShader = 'attribute vec3 _seam; varying vec3 vSeam;\n' + shader.vertexShader
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvSeam = _seam;');
    shader.fragmentShader = 'uniform float uLid; varying vec3 vSeam;\n' + shader.fragmentShader;
  };
  let timer = 1 + 3 * Math.random();
  return { dispose: () => mat.dispose(), update(dt) {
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
      vec3 lay = vec3(0., -.35, -.95) * (1. - .55 * tail);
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
