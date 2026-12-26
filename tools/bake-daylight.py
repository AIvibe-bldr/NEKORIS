"""Regenerate <game>/assets/daylight.bin.gz after changing furniture or windows.

Offline build only. Install numpy, scipy, embreex, playwright and Chromium.
Run python tools/bake-daylight.py [play|play2] from the repo root. No GPU required.
"""
import base64
import gzip
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import shutil
import sys
from threading import Thread

import numpy as np
from embreex import mesh_construction, rtcore_scene
from playwright.sync_api import sync_playwright
from scipy.ndimage import gaussian_filter

ROOT = Path(__file__).resolve().parents[1]
GAME = sys.argv[1] if len(sys.argv) > 1 else "play"
if GAME not in ("play", "play2"):
    raise SystemExit("play or play2")
SHAPE = (140, 27, 200)  # 10 cm cells, X runs fastest in WebGL
SUN = np.array([.53, .35, -1], dtype='f')
SUN /= np.linalg.norm(SUN)

# Load the same scene graph as the client without spawning any characters.
EXPORT = """async () => {
  const THREE = await import('/play/vendor/three.module.min.js');
  const {buildWorld, loadAssets} = await import('./src/world.js');
  const scene = new THREE.Scene();
  buildWorld(scene);
  await loadAssets(scene, () => {});
  scene.updateMatrixWorld();
  const arrays = [];
  let floats = 0;
  scene.traverseVisible(mesh => {
    if (!mesh.isMesh || !mesh.material.isMeshStandardMaterial || mesh.material.transparent) return;
    const {attributes, index} = mesh.geometry;
    const transform = new THREE.Matrix4();
    for (let i = 0; i < (mesh.isInstancedMesh ? mesh.count : 1); i++) {
      if (mesh.isInstancedMesh) {
        mesh.getMatrixAt(i,transform);
        transform.premultiply(mesh.matrixWorld);
      } else transform.copy(mesh.matrixWorld);
      const pos = attributes.position.clone().applyMatrix4(transform);
      const count = index ? index.count : pos.count;
      const xyz = new Float32Array(count * 3);
      for (let k = 0; k < count; k++) {
        const v = index ? index.getX(k) : k;
        xyz[k*3] = pos.getX(v);
        xyz[k*3+1] = pos.getY(v);
        xyz[k*3+2] = pos.getZ(v);
      }
      arrays.push(xyz);
      floats += xyz.length;
    }
  });
  window.bytes = new Uint8Array(floats * 4);
  let offset = 0;
  for (const array of arrays) {
    bytes.set(new Uint8Array(array.buffer), offset);
    offset += array.byteLength;
  }
  return bytes.length;
}"""


def triangles():
    handler = partial(SimpleHTTPRequestHandler, directory=ROOT)
    with ThreadingHTTPServer(('127.0.0.1', 0), handler) as server, sync_playwright() as pw:
        Thread(target=server.serve_forever, daemon=True).start()
        browser = pw.chromium.launch(executable_path=shutil.which('chromium') or '/opt/pw-browsers/chromium')
        page = browser.new_page()
        failed = []
        page.on('response', lambda r: failed.append(r.url) if r.status >= 400 and 'favicon' not in r.url else None)
        page.goto(f'http://127.0.0.1:{server.server_port}/{GAME}/')
        length = page.evaluate(EXPORT)
        if failed:
            raise RuntimeError(failed)
        data = bytearray()
        for offset in range(0, length, 32768):
            data.extend(base64.b64decode(page.evaluate(
                'i => btoa(String.fromCharCode(...bytes.subarray(i,i+32768)))', offset)))
        browser.close()
        server.shutdown()
        return np.frombuffer(data, dtype='<f4').reshape(-1, 3, 3)


def trace(scene, pos, directions):
    return scene.run(np.ascontiguousarray(pos, 'f'), np.ascontiguousarray(directions, 'f'),
                     query='DISTANCE')


def sample(scene, points, rng, count=80):
    # Stratify over a sphere, rotating the pattern independently at each cell.
    u = (np.arange(count) + .5) / count * 2 - 1
    phi = np.arange(count) * 2.39996323
    radius = np.sqrt(1 - u*u)
    angle = phi - rng.random((len(points), 1)) * (2*np.pi)
    directions = np.empty((len(points), count, 3), 'f')
    directions[:, :, 0] = np.cos(angle) * radius
    directions[:, :, 1] = u
    directions[:, :, 2] = np.sin(angle) * radius
    d = directions.reshape(-1, 3)
    p = np.repeat(points, count, axis=0)
    dist = trace(scene, p, d)
    ao = np.minimum(1, dist / 1.3) ** .58
    sky = (dist > 30) * (1 + .4 * d[:, 1])
    # Start just short of the hit to avoid self-intersections.
    q = p + d * np.maximum(.001, np.minimum(dist, 8) - .012)[:, None]
    sunlit = (trace(scene, q, np.broadcast_to(SUN, q.shape)) > 30) & (dist < 8)
    bounce = sunlit / (1 + dist * .14)
    direct = trace(scene, points, np.broadcast_to(SUN, points.shape)) > 30
    channels = [v.reshape(-1, count).mean(1) for v in (ao, sky, bounce)]
    return np.stack([*channels, direct], axis=1)


def bake():
    scene = rtcore_scene.EmbreeScene()
    mesh = mesh_construction.TriangleMesh(scene, triangles())
    grid = np.indices(SHAPE, dtype='f')[::-1].reshape(3, -1).T
    pts = ((grid + .5) * .1 - [10, 0, 7]).astype('f')
    rng = np.random.default_rng(829)
    chunks = [sample(scene, pts[i:i+12500], rng) for i in range(0, len(pts), 12500)]
    volume = np.concatenate(chunks).reshape(*SHAPE, 4)
    for i, sigma in enumerate([.56, 1.55, 1.6, .45]):
        volume[..., i] = gaussian_filter(volume[..., i], sigma, mode='nearest')
    volume[..., 1:3] = np.sqrt(volume[..., 1:3])
    data = np.round(np.clip(volume, 0, 1) * 255).astype('u1').tobytes()
    (ROOT / GAME / 'assets/daylight.bin.gz').write_bytes(gzip.compress(data, mtime=0))


if __name__ == '__main__':
    bake()
