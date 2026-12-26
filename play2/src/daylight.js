// Irradiance probes for the furnished house, sampled in world space. Moving
// characters therefore pick up the same window light as the floor beneath them.
import * as THREE from '../../play/vendor/three.module.min.js';

const applied = new WeakSet();
const size = [200, 27, 140];
let probes;

export async function loadDaylight() {
  try {
    const res = await fetch('../play/assets/daylight.bin.gz');
    if (!res.ok) return;
    const raw = await res.arrayBuffer();
    const data = new Uint8Array(new Uint8Array(raw)[0] === 31
      ? await new Response(new Response(raw).body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()
      : raw);
    if (data.length !== size[0] * size[1] * size[2] * 4) return;
    probes = new THREE.Data3DTexture(data, ...size);
    probes.minFilter = probes.magFilter = THREE.LinearFilter;
    probes.needsUpdate = true;
  } catch {
    // A failed download or a browser without gzip streams keeps the ordinary lights.
  }
}

// In the small-memory renderer there is no GPU shadow atlas. Use the baked
// visibility channel, with analytic window bars to preserve fine detail.
const sampleLight = `
  vec3 roomP = cameraPosition - (vec4(vViewPosition,0.) * viewMatrix).xyz;
  vec3 roomN = (vec4(normal,0.) * viewMatrix).xyz;
  vec3 probeUV = (roomP + roomN * .048 + vec3(10.,0.,7.)) / vec3(20.,2.7,14.);
  vec4 field = texture(uRoom, probeUV);
  float roomAO = smoothstep(.31,.91,field.r);
  float skyLight = field.g * field.g;
  float bounceLight = field.b * field.b;
  float solar = smoothstep(.0,.14,field.a);
  #ifndef USE_SHADOWMAP
    solar = smoothstep(.05,.51,field.a);
    if (roomP.x < 0. && roomP.z < 1.) {
      vec2 pane = abs(roomP.xy + (roomP.z+7.)*vec2(.53,.35) - vec2(-3.,1.5));
      vec2 bars = smoothstep(vec2(.006),vec2(.044),pane);
      solar *= bars.x * bars.y;
    }
  #endif
`;
const indirect = `
  // The two irradiance channels are sqrt-encoded fractions of the sphere.
  vec3 spill = vec3(.72,.80,.93) * min(1.2, skyLight * 11.)
             + vec3(1.,.57,.25) * min(.38, bounceLight * 2.1);
  reflectedLight.indirectDiffuse += spill * material.diffuseColor;
  reflectedLight.indirectDiffuse *= mix(.22,1.,roomAO);
  reflectedLight.indirectSpecular *= mix(.13,.9,roomAO);
  reflectedLight.directDiffuse *= mix(.41,1.,roomAO);
`;
const info = 'getDirectionalLightInfo( directionalLight, directLight );';
const lights = THREE.ShaderChunk.lights_fragment_begin.replace(info, info + '\n directLight.color *= solar;');

// Analytic rough reflections keep the perspective of the two lounge windows
// as the player moves, without drawing the house a second time.
const floorLight = `
  float windowLobe(vec3 ray, vec3 pos, vec2 center, float width) {
    float t = (-center.y - pos.z) / min(-.0001,ray.z);
    vec2 pane = abs(pos.xy + ray.xy * t - vec2(center.x,1.5));
    float blur = min(.63,.12 + .065 * t);
    vec2 visible = 1. - smoothstep(vec2(width,.58) - blur, vec2(width,.58) + blur, pane);
    return visible.x * visible.y * smoothstep(.01,.32,-ray.z);
  }
`;
const reflection = `
  if (roomP.x < 0. && roomP.z < .9) {
    vec3 incident = normalize(roomP - cameraPosition);
    vec3 ray = reflect(incident,normalize(mix(vec3(0.,1.,0.),roomN,.55)));
    float windows = windowLobe(ray,roomP,vec2(-3.,7.),.88)
                  + windowLobe(ray.zyx,roomP.zyx,vec2(-1.2,10.),1.08);
    outgoingLight += windows * (.028 + .24*pow(1.-abs(incident.y),4.))
                   * vec3(.8,.91,1.) * roomAO;
  }
`;

// In window coordinates the sloping shaft is a box. Clip the view segment
// against its three slabs to integrate the illuminated air without ray marching.
const air = `
  vec3 shaftPoint(vec3 p) {
    return vec3(p.xy + (p.z+7.)*vec2(.53,.35) - vec2(-3.,1.5),p.z+4.);
  }
  vec3 throughAir(vec3 radiance, vec3 pos) {
    vec3 a = shaftPoint(cameraPosition);
    vec3 b = shaftPoint(pos);
    vec3 inv = (step(vec3(0.),b-a)*2.-1.) / max(abs(b-a),vec3(.00001));
    vec3 box = vec3(.78,.54,3.);
    vec3 lo = (-box-a)*inv, hi = (box-a)*inv;
    vec3 entry = min(lo, hi), leave = max(lo, hi);
    float start = max(0.,max(entry.x,max(entry.y,entry.z)));
    float end = min(1.,min(leave.x,min(leave.y,leave.z)));
    vec3 delta = pos - cameraPosition;
    float d = length(delta);
    float column = max(0.,end-start) * d;
    float backlit = max(0.,dot(normalize(delta),vec3(.448,.295,-.844)));
    float haze = min(.1,.00092*d*d);
    return mix(radiance,vec3(.36,.38,.42),haze) +
      vec3(1.,.73,.4) * column * (.012 + .06*pow(backlit,5.));
  }
`;

function lightMaterial(mat) {
  if (!mat?.isMeshStandardMaterial || applied.has(mat)) return;
  applied.add(mat);
  const original = mat.onBeforeCompile;
  const floor = mat.userData.polishedFloor;
  const key = floor ? 'polished' : mat.customProgramCacheKey();
  mat.customProgramCacheKey = () => 'daylight-' + key;
  mat.onBeforeCompile = function(shader, renderer) {
    original.call(this, shader, renderer);
    if (floor) {
      shader.fragmentShader = floorLight + shader.fragmentShader.replace('#include <opaque_fragment>', reflection + '\n#include <opaque_fragment>');
    }
    shader.uniforms.uRoom = { value: probes };
    shader.fragmentShader = air + 'uniform highp sampler3D uRoom;\n' + shader.fragmentShader
      .replace('#include <opaque_fragment>', 'outgoingLight = throughAir(outgoingLight,roomP);\n#include <opaque_fragment>')
      .replace('#include <lights_fragment_begin>', sampleLight + lights)
      .replace('#include <aomap_fragment>', indirect + '\n#include <aomap_fragment>');
  };
  mat.needsUpdate = true;
}

export function applyDaylight(root) {
  if (!probes) return;
  root.traverse(o => {
    if (!o.isMesh) return;
    if (Array.isArray(o.material)) o.material.forEach(lightMaterial);
    else lightMaterial(o.material);
  });
}
