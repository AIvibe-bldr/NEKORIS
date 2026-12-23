import * as THREE from '../vendor/three.module.min.js';

// The GLBs keep the original topology for distant views. Geometry is shared across clones.
const farGeometry = new WeakMap();

// 裾が腰に引かれて膝を突き抜けないよう、裾側の重みを左右の太ももへ移す。
function adjustSkirt(geometry, skeleton) {
  const { position, skinIndex, skinWeight } = geometry.attributes;
  const hips = skeleton.bones.findIndex(bone => /^mixamorigHips_/.test(bone.name));
  const thighs = skeleton.bones.map(bone => /UpLeg_/.test(bone.name));
  for (let i = 0; i < position.count; i++) {
    const blend = 0.73 * (1 - THREE.MathUtils.smoothstep(position.getY(i), 1.75, 2.45));
    if (!blend) continue;
    let hipIndex = -1, legs = 0;
    for (let j = 0; j < 4; j++) {
      const bone = skinIndex.getComponent(i, j);
      if (bone === hips && skinWeight.getComponent(i, j)) hipIndex = j;
      if (thighs[bone]) legs += skinWeight.getComponent(i, j);
    }
    if (hipIndex < 0 || legs <= 0) continue;
    const w = skinWeight.getComponent(i, hipIndex);
    skinWeight.setComponent(i, hipIndex, w * (1 - blend));
    for (let j = 0; j < 4; j++) {
      if (thighs[skinIndex.getComponent(i, j)]) {
        skinWeight.setComponent(i, j, skinWeight.getComponent(i, j) * (1 + w * blend / legs));
      }
    }
  }
}

export async function loadDetails(gltf) {
  const loads = [];
  gltf.scene.traverse((node) => {
    const skirt = node.isSkinnedMesh && node.material.name === 'Midnight wool';
    if (skirt) adjustSkirt(node.geometry, node.skeleton);
    const index = node.userData.farMesh;
    if (!node.isMesh || !Number.isInteger(index)) return;
    loads.push(gltf.parser.getDependency('mesh', index).then(({ geometry }) => {
      if (node.geometry.hasAttribute('color') && !geometry.hasAttribute('color')) {
        const white = new Uint8Array(geometry.attributes.position.count * 3).fill(255);
        geometry.setAttribute('color', new THREE.BufferAttribute(white, 3, true));
      }
      if (skirt && geometry.attributes.skinWeight !== node.geometry.attributes.skinWeight) {
        adjustSkirt(geometry, node.skeleton);
      }
      farGeometry.set(node.geometry, geometry);
    }));
  });
  await Promise.all(loads);
  return gltf;
}

// Hysteresis prevents rapid changes at the distance threshold.
export function detailControl(group, range) {
  const meshes = [], extras = [], faces = [];
  group.traverseVisible((node) => {
    if (node.userData.nearOnly) {
      extras.push(node);
      return;
    }
    if (!node.isMesh) return;
    const far = farGeometry.get(node.geometry);
    if (far) meshes.push({ node, near: node.geometry, far });
    if (node.morphTargetDictionary?.Blink !== undefined) faces.push(node);
  });
  let close = true;
  let nextBlink = 1.4 + Math.random() * 3;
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
    expression(dt, alert) {
      nextBlink -= dt;
      if (nextBlink < -0.18) nextBlink = 2.1 + Math.random() * 3.7;
      if (!close) return;
      const blink = nextBlink < 0 ? Math.sin(-nextBlink * Math.PI / 0.18) ** 2 : 0;
      for (const o of faces) {
        const weights = o.morphTargetInfluences;
        weights[0] = blink;
        weights[1] = alert;
      }
    },
  };
}

// Work in the unposed mesh coordinate system so highlights stay on the correct material.
function surface(mat, key, code, roughness, light = '') {
  mat.customProgramCacheKey = () => key;
  mat.onBeforeCompile = (shader) => {
    shader.vertexShader = 'varying vec3 vRest;\n' + shader.vertexShader.replace(
      '#include <begin_vertex>', '#include <begin_vertex>\nvRest = position;');
    shader.fragmentShader = 'varying vec3 vRest;\n' + shader.fragmentShader
      .replace('#include <map_fragment>', '#include <map_fragment>\n' + code)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n' + roughness)
      .replace('#include <opaque_fragment>', light + '\n#include <opaque_fragment>');
  };
}

export function portraitSurface(mat) {
  if (mat.name === 'womanhair' || mat.name === 'man_hair') {
    mat.roughness = .54;
    surface(mat, 'hair', `
      float t = vRest.x * 1180. + vRest.z * 641. + sin(vRest.y * 8.)*8.;
      float contrast = 1.0/(1.0+fwidth(t)*.35);
      diffuseColor.rgb *= 1. + contrast * (.32*sin(t) + .19*sin(t*.53));
    `, '', 'outgoingLight += vec3(.028,.016,.008) * pow(1.-abs(dot(normal,normalize(vViewPosition))), 2.);');
  } else if (mat.name.startsWith('EyeBlack')) {
    mat.color.setHex(0x39251d);
    surface(mat, 'iris', `
      bool leftFace = vRest.x > 2.;
      vec2 eye = leftFace ? vec2(4.026,3.788) : vec2(-.001,4.056);
      vec2 offset = vRest.xy-eye;
      offset.x -= sign(offset.x) * (leftFace ? .084 : .079);
      float iris = 1.0-smoothstep(.018,.024,length(offset));
      diffuseColor.rgb *= .24 + .86 * iris * smoothstep(.007,.012,length(offset));
      float reflex = 1.0 - smoothstep(.0015,.0046,length(offset-vec2(-.005,.005)));
    `, 'roughnessFactor = mix(.8,.17,iris);', 'outgoingLight += vec3(.82,.86,.93) * reflex;');
  }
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
      ${cat ? '' : `
      float iris = smoothstep(.39,.65,length(xy)) * (1. - smoothstep(.72,1.,length(xy)));
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.009,.005,.003) + vec3(.17,.067,.021)*iris, eyeMask*.8);`}
    `, 'roughnessFactor = mix(roughnessFactor, .26, max(eyeMask,nose*.82));',
    'outgoingLight += vec3(.88,.91,.95)*sparkle + vec3(.018,.016,.014)*eyeMask*smoothstep(-.04,.33,xy.y);');
  });
}
