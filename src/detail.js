import * as THREE from '../vendor/three.module.min.js';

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

export function dogCoat(scene) {
  scene.traverse((o) => {
    if (!o.isMesh || o.material.name !== 'Doggo_Base') return;
    const mat = o.material;
    mat.normalScale.setScalar(0.48);
    surface(mat, 'retriever', `
      vec3 p = vec3(abs(vRest.x), vRest.yz);
      float eye = 1.0 - smoothstep(0.080, 0.109, length((p-vec3(.236,4.478,2.388))*vec3(.91,1.,1.)));
      float nose = smoothstep(2.84, 2.98, p.z) * smoothstep(4.08,4.18,p.y);
      float tongue = smoothstep(2.39,2.60,p.z) * (1.0-smoothstep(3.97,4.07,p.y));
      float shiny = max(eye, max(nose, tongue * .75));
      float shade = dot(diffuseColor.rgb,vec3(.25,.64,.11));
      float coat = smoothstep(.045,.24,shade) * (1.0-shiny);
      float streak = sin(p.x*462. + p.z*71. + sin(p.y*109.)*2.3);
      diffuseColor.rgb *= mix(vec3(1.),vec3(.92,.79,.64)*(1. + .048*streak),coat);
      diffuseColor.rgb = mix(diffuseColor.rgb,vec3(.034,.013,.005),eye*.65);
    `, 'roughnessFactor = mix(roughnessFactor, .14, shiny);', `
      float windowLight = pow(max(dot(normal, normalize(vec3(-.38,.48,.78))),0.), 68.);
      outgoingLight += vec3(.95,.96,1.) * windowLight * (eye*.85 + nose*.26);
      outgoingLight += vec3(.065,.042,.021) * coat * pow(1.0-max(dot(normal,normalize(vViewPosition)),0.),3.);
    `);
  });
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
