// staging/ の生成物を、ゲームで使う大きさ（色 1024、法線と質感 512 の JPEG、量子化した頂点）に詰める。
//   node tools/pack-furniture.mjs chair kitchen-chair
// 要: ImageMagick の convert と、npm i --no-save @gltf-transform/{core,extensions,functions}
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { dedup, flatten, join, prune, quantize, weld } from '@gltf-transform/functions';
import { execFileSync } from 'node:child_process';
import { statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const [, , from, to] = process.argv, root = fileURLToPath(new URL('..', import.meta.url));
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS), doc = await io.read(`${root}staging/${from}.glb`);
await doc.transform(dedup(), flatten(), join(), weld(), prune());
const color = new Set(doc.getRoot().listMaterials().map(m => m.getBaseColorTexture()));
for (const m of doc.getRoot().listMaterials()) { m.setAlphaMode('OPAQUE'); }
for (const t of doc.getRoot().listTextures()) {
  const size = color.has(t) ? 1024 : 512;
  const args = ['-', '-resize', `${size}x${size}>`, '-background', 'white', '-alpha', 'remove', '-alpha', 'off', '-strip', '-quality', '88', 'jpeg:-'];
  t.setImage(new Uint8Array(execFileSync('convert', args, { input: t.getImage(), maxBuffer: 32 * 1024 ** 2 }))).setMimeType('image/jpeg');
}
await doc.transform(quantize({ quantizePosition: 14 }));
const out = `${root}play/assets/glb/${to}.glb`;
await io.write(out, doc);
console.log(to, statSync(out).size);
