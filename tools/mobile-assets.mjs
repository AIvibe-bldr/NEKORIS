// Run with node tools/mobile-assets.mjs (requires ImageMagick's convert).
// Pass furniture names (node tools/mobile-assets.mjs kitchen-chair) to pack only those.
// Pack smaller mip sources into the same models. Leave animation, skins,
// custom LOD metadata and all non-image buffer views intact.
import { readFileSync, writeFileSync, mkdirSync, readdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

process.chdir(fileURLToPath(new URL('../play/assets/', import.meta.url)));
function compress(bytes, limit, format = 'jpeg') {
  return execFileSync('convert', ['-', '-resize', limit + 'x' + limit + '>', '-strip',
    '-quality', '86', format + ':-'], { input: bytes, maxBuffer: 16 * 1024 ** 2 });
}
function save(path, data) {
  mkdirSync(dirname('mobile/' + path), { recursive: true });
  writeFileSync('mobile/' + path, data);
}
function chunk(type, bytes) {
  const padded = Buffer.alloc(8 + Math.ceil(bytes.length / 4) * 4, type === 'JSON' ? 32 : 0);
  padded.writeUInt32LE(padded.length - 8);
  padded.write(type, 4);
  bytes.copy(padded, 8);
  return padded;
}
function pack(path, colorSize, detailSize) {
  const src = readFileSync(path);
  const end = 20 + src.readUInt32LE(12);
  const gltf = JSON.parse(src.subarray(20, end));
  const bin = src.subarray(end + 8);
  const albedo = new Set(gltf.materials.map(m =>
    gltf.textures[m.pbrMetallicRoughness?.baseColorTexture?.index]?.source));
  const images = new Map(gltf.images.map((im, i) => [im.bufferView, {
    size: albedo.has(i) ? colorSize : detailSize, format: im.mimeType.split('/')[1],
  }]));
  const parts = [];
  let offset = 0;
  for (const [i, view] of gltf.bufferViews.entries()) {
    const start = view.byteOffset || 0;
    const bytes = bin.subarray(start, start + view.byteLength);
    const map = images.get(i);
    const data = map ? compress(bytes, map.size, map.format) : bytes;
    view.byteOffset = offset;
    view.byteLength = data.length;
    const pad = (4 - data.length % 4) % 4;
    parts.push(data, Buffer.alloc(pad));
    offset += data.length + pad;
  }
  gltf.buffers[0].byteLength = offset;
  const out = Buffer.concat([src.subarray(0, 12), chunk('JSON', Buffer.from(JSON.stringify(gltf))),
    chunk('BIN\0', Buffer.concat(parts))]);
  out.writeUInt32LE(out.length, 8);
  save(path, out);
}
const only = process.argv.slice(2);
for (const name of only) pack(`glb/${name}.glb`, 512, 256);
if (only.length) process.exit();
for (const file of readdirSync('characters')) {
  // Residents have a separate reduced mesh and face textures on phones.
  if (file === 'residents.glb') continue;
  if (file.endsWith('.glb')) pack('characters/' + file, file === 'street_rat.glb' ? 384 : 1024, 512);
}
for (const file of readdirSync('glb')) {
  if (!file.endsWith('.glb') || ['ArmChair_01.glb', 'modern_coffee_table_01.glb', 'sofa_02.glb'].includes(file)) continue;
  pack('glb/' + file, file === 'lounge-sofa.glb' ? 768 : 512, 256);
}
for (const folder of ['sky', 'textures']) {
  for (const file of readdirSync(folder, { recursive: true })) {
    if (!file.endsWith('.jpg') || file === 'kilim-rug.jpg') continue;
    const path = folder + '/' + file;
    save(path, compress(readFileSync(path), folder === 'sky' ? 1024 : file === 'lounge-rug.jpg' ? 768 : 512));
  }
}
