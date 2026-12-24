import * as THREE from '../../play/vendor/three.module.min.js';

// リビング専用の造作。壁や床の共通マテリアルと当たり判定には触れない。
export function dressLounge(scene, { M, V, std, plane, weaveN, tex }) {
  const brass = std(0xaa7640, { metalness: 0.68, roughness: 0.36 });
  const linen = std(0xffefd4, {
    normalMap: weaveN, normalScale: new THREE.Vector2(0.2, 0.2),
    roughness: 1, vertexColors: true, side: THREE.DoubleSide, emissive: 0x342b21,
  });
  function windowDress(x, z, width, angle) {
    const frame = new THREE.Group();
    frame.position.set(x, 0, z);
    frame.rotation.y = angle;
    const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, width + 0.74, 12), brass);
    rod.rotation.z = Math.PI / 2;
    rod.position.y = 2.36;
    frame.add(rod);
    for (const side of [-1, 1]) {
      const cap = new THREE.Mesh(new THREE.SphereGeometry(0.034, 12, 8), brass);
      cap.position.set(side * (width / 2 + 0.37), 2.36, 0);
      frame.add(cap);
      // ひだの幅を裾で広げ、谷に陰を付ける。
      const cloth = new THREE.PlaneGeometry(1, 1, 56, 16);
      const { position, uv } = cloth.attributes;
      const colors = [];
      for (let i = 0; i < position.count; i++) {
        const u = uv.getX(i), v = uv.getY(i);
        const fold = u * Math.PI * 10 + 0.38 * Math.sin(5 * v + 7 * u + side);
        const span = width / 2 + 0.29 - (0.5 + 0.16 * (1 - v) ** 2) * u;
        const depth = Math.cos(fold);
        position.setXYZ(i, side * span, 0.047 + v * 2.30 + (1 - v) * 0.012 * depth, 0.053 * depth + 0.013 * Math.sin(7 * u));
        uv.setXY(i, u, v * 4);
        const shade = (0.76 + 0.22 * depth) * Math.min(1, 0.65 + 5 * v);
        colors.push(shade, shade, shade);
      }
      cloth.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
      cloth.computeVertexNormals();
      const panel = new THREE.Mesh(cloth, linen);
      panel.receiveShadow = true;
      frame.add(panel);
    }
    scene.add(frame);
  }
  windowDress(-3, -6.82, 1.8, 0);
  windowDress(-9.82, -1.2, 2.2, Math.PI / 2);

  // テレビ背面の格子をまとめて描画。
  V(-7.55, -6.998, -4.45, -6.989, 0, 2.7, M.woodDark);
  const slats = new THREE.InstancedMesh(new THREE.BoxGeometry(0.049, 2.7, 0.035), M.wood, 50);
  for (let i = 0; i < slats.count; i++) {
    slats.setMatrixAt(i, new THREE.Matrix4().makeTranslation(-7.519 + i * 0.062, 1.35, -6.97));
    slats.setColorAt(i, new THREE.Color().setScalar(0.87 + 0.13 * Math.sin(i * 41)));
  }
  slats.receiveShadow = true;
  scene.add(slats);
  const dado = std(0x888c77, { roughness: 0.85 });
  for (const [a, b] of [[-9.99, -6.05], [-4.55, -0.1]]) {
    V(a, 0.88, b, 0.899, 0.085, 0.85, dado);
    V(a, 0.852, b, 0.9, 0.84, 0.876, M.wood, { r: 0.006 });
  }
  M.rope.map = tex(128, 128, (g) => {
    for (let y = 0; y < 128; y += 8) {
      const thread = g.createLinearGradient(0, y, 0, y + 8);
      thread.addColorStop(0, '#957559');
      thread.addColorStop(0.45, '#fff5d9');
      thread.addColorStop(1, '#ad9278');
      g.fillStyle = thread;
      g.fillRect(0, y, 128, 8);
    }
  }, 2, 6);
  const map = tex(1024, 800, floorLight);
  const material = new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false, toneMapped: false });
  plane(-10, -7, -0.1, 0.9, 0.009, material).renderOrder = 1;
}

// 床板とラグに重ねる窓の反射と家具の接地影。左上がリビングの北西の角。
function floorLight(g, width, height) {
  g.scale(width / 9.9, height / 7.9);
  g.translate(10, 7);
  function pool(x, z, rx, rz, opacity, tint = '#28190e') {
    g.save();
    g.translate(x, z);
    g.scale(rx, rz);
    const gradient = g.createRadialGradient(0, 0, 0, 0, 0, 1);
    gradient.addColorStop(0, tint);
    gradient.addColorStop(0.48, tint + 'ab');
    gradient.addColorStop(1, tint + '00');
    g.globalAlpha = opacity;
    g.fillStyle = gradient;
    g.fillRect(-1, -1, 2, 2);
    g.restore();
  }
  pool(-3, -5.93, 1.74, 2.65, 0.3, '#fff4d7');
  pool(-8.83, -1.4, 2.4, 1.48, 0.29, '#fff4d7');
  pool(-4.3, -1.6, 1.4, 1.4, 0.21, '#ffca7a');
  g.save();
  g.translate(-3, -6.82);
  g.transform(1, 0, 0.30, 1, 0, 0);
  g.fillStyle = '#ffefd43f';
  g.filter = 'blur(7px)';
  for (const x of [-0.81, 0.055]) {
    for (const z of [0.25, 1.48]) g.fillRect(x, z, 0.755, 1.06);
  }
  g.restore();
  for (const x of [-6.7, -6, -5.3]) {
    pool(x, -1.91, 0.92, 0.82, 0.59);
    pool(x, -6.72, 1.03, 0.55, 0.64);
  }
  pool(-9.05, -3.15, 0.81, 0.74, 0.54);
  pool(-6, -4.05, 1, 0.69, 0.38);
  pool(-0.7, -6.4, 0.46, 0.46, 0.64);
  pool(-4.3, -1.6, 0.3, 0.3, 0.62);
  for (const [cx, cz, dx, dz] of [[-6, -4.05, 0.55, 0.35], [-9.05, -3.15, 0.38, 0.4], [-6, -1.92, 1.055, 0.37]]) {
    for (const x of [cx - dx, cx + dx]) for (const z of [cz - dz, cz + dz]) pool(x, z, 0.16, 0.14, 0.56);
  }
}
