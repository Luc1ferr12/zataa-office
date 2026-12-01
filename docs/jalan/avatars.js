// Badan pegawai di mode jalan: SkinnedMesh 9 tulang per orang (rig dari blender/polygon/kit.py) + pose prosedural.
import * as THREE from 'three';

// urutan tulang: 0 badan · 1 paha kiri · 2 betis kiri · 3 paha kanan · 4 betis kanan · 5 lengan kiri · 6 lengan bawah kiri
// · 7 lengan kanan · 8 lengan bawah kanan. Sudut = putaran sumbu x; negatif = ayun ke depan.
const HIP = 0.9;
const sin = Math.sin, max = Math.max;

// target pose: { y: tinggi pinggul, lean: bungkuk badan, a: [8 sudut tulang 1..8] }
function target(pose, t, phase, hip) {
  const sit = (arms, h = hip) => ({ y: h, lean: 0, a: [-1.55, 1.55, -1.55, 1.55, ...arms] });
  const stand = (arms, lean = 0, y = HIP) => ({ y, lean, a: [-lean, 0, -lean, 0, ...arms] });
  switch (pose) {
    case 'walk': {
      const s = sin(phase), c = Math.cos(phase);
      return { y: HIP - 0.015 + Math.abs(c) * 0.03, lean: 0.05, a: [-s * 0.55, max(0, c) * 0.8, s * 0.55, max(0, -c) * 0.8, s * 0.45, -0.25, -s * 0.45, -0.25] };
    }
    case 'type': return sit([-0.5, -1.05 + sin(t * 13) * 0.05, -0.5, -1.05 + sin(t * 11 + 2) * 0.05]);
    case 'relax': return sit([-0.25, -0.75, -0.25, -0.75]);
    case 'meet': {                       // sesekali gestikulasi
      const g = max(0, sin(t * 0.9)) * (0.75 + sin(t * 4) * 0.15);
      return sit([-0.35, -1.0, -0.35 - g * 0.45, -1.0 - g * 0.7]);
    }
    case 'drink': {                      // angkat gelas tiap beberapa detik
      const g = max(0, sin(t * 0.8)) ** 3;
      return sit([-0.35, -0.95, -0.35 - g * 0.55, -0.95 - g * 1.05]);
    }
    case 'wash': return sit([-0.75 + sin(t * 5) * 0.12, -0.9, -0.75 - sin(t * 5) * 0.12, -0.9]);
    case 'make': return stand([-0.55 + sin(t * 3) * 0.12, -1.0, -0.55 - sin(t * 3) * 0.12, -1.0]);
    case 'chat': {
      const g = max(0, sin(t * 1.3)) * (0.6 + sin(t * 5) * 0.2);
      return stand([-0.05, -0.15, -0.25 - g * 0.5, -0.5 - g * 0.8]);
    }
    case 'play': return stand([-0.65 + sin(t * 7) * 0.25, -0.85, -0.65 - sin(t * 7) * 0.25, -0.85], 0.12);
    case 'cue': {                        // bungkuk lalu sodok
      const s = (t % 6) < 3.5 ? sin(t * 5) * 0.2 : 0, aim = (t % 6) < 4.4;
      return aim ? stand([-1.5, -0.2, -0.55 + s, -1.3 - s], 0.55) : stand([-0.1, -0.2, -0.3, -0.9]);
    }
    case 'sweep': {
      const s = sin(t * 3) * 0.3;
      return stand([-0.75 + s, -0.55, -0.6 + s, -0.85], 0.24);
    }
    case 'pray': {                       // berdiri → rukuk → berdiri → sujud → duduk
      const k = t % 14;
      if (k < 5) return stand([-0.2, -1.5, -0.2, -1.5]);
      if (k < 7) return stand([-1.35, 0, -1.35, 0], 1.35);
      if (k < 8) return stand([-0.05, -0.1, -0.05, -0.1]);
      const bow = k < 11;                // sujud lalu duduk
      return { y: 0.3, lean: bow ? 1.45 : 0.05, a: [-1.5 - (bow ? 1.45 : 0.05), 3.0, -1.5 - (bow ? 1.45 : 0.05), 3.0,
        bow ? -2.7 : -0.5, bow ? -0.2 : -0.8, bow ? -2.7 : -0.5, bow ? -0.2 : -0.8] };
    }
    case 'duduk': return { y: 0.3, lean: 0.05, a: [-1.55, 3.0, -1.55, 3.0, -0.5, -0.8, -0.5, -0.8] };   // duduk di lantai
    case 'swim': {                       // telungkup di air, kaki nendang, lengan gantian mengayuh
      const kick = sin(t * 7) * 0.3, arm = (t * 3) % (Math.PI * 2);
      return { y: 0.02, lean: 1.45, a: [0.1 + kick, 0.15, 0.1 - kick, 0.15, -arm - 1, -0.15, -arm - 1 - Math.PI, -0.15] };
    }
    default: return stand([-0.03 + sin(t * 1.4) * 0.03, -0.12, -0.03 - sin(t * 1.4) * 0.03, -0.12]);
  }
}

function rigGeometry(buf, r, lut) {
  const q = new Int16Array(buf, r.pos, r.nv * 3), c = new Uint8Array(buf, r.col, r.nv * 4), b = new Uint8Array(buf, r.bone, r.nv);
  const pos = new Float32Array(r.nv * 3), col = new Float32Array(r.nv * 3), si = new Uint16Array(r.nv * 4), sw = new Float32Array(r.nv * 4);
  for (let i = 0; i < r.nv; i++) {
    for (let a = 0; a < 3; a++) { pos[i * 3 + a] = r.mid[a] + (q[i * 3 + a] / 32767) * r.half[a]; col[i * 3 + a] = lut[c[i * 4 + a]]; }
    si[i * 4] = b[i]; sw[i * 4] = 1;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.setAttribute('skinIndex', new THREE.BufferAttribute(si, 4));
  g.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4));
  const Idx = r.wide ? Uint32Array : Uint16Array;
  g.setIndex(new THREE.BufferAttribute(new Idx(buf, r.idx, r.ni).slice(), 1));
  return g;
}

// indoor(L, x, z) = kena lampu dalam gedung; di luar badan ikut gelap malam (sama dengan warna gedung dari export_web.py)
export function createAvatars(scene, data, buf, lut, indoor = () => true) {
  const tone = (k) => new THREE.Color().setRGB(k[0], k[1], k[2], THREE.SRGBColorSpace);
  const WARM = tone(data.meta.warm ?? [1, 1, 1]), NIGHT = tone(data.meta.night ?? [1, 1, 1]);
  const people = data.people.map((p) => {
    const material = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true, side: THREE.DoubleSide });
    const mesh = new THREE.SkinnedMesh(rigGeometry(buf, p.rig, lut), material);
    const bones = p.rig.joints.map(() => new THREE.Bone());
    p.rig.joints.forEach(([parent, at], i) => {
      const from = parent < 0 ? [0, 0, 0] : p.rig.joints[parent][1];
      bones[i].position.set(at[0] - from[0], at[1] - from[1], at[2] - from[2]);
      if (parent >= 0) bones[parent].add(bones[i]);
    });
    mesh.add(bones[0]);
    mesh.updateMatrixWorld(true);
    mesh.bind(new THREE.Skeleton(bones));
    mesh.frustumCulled = false;                       // badan bergerak jauh dari kotak pose awal; disaring manual di bawah
    scene.add(mesh);
    return { mesh, material, bones, y: HIP, lean: 0, a: new Array(8).fill(0), ready: false, offset: Math.random() * 20, lit: null };
  });

  // bayangan bulat di bawah kaki (bayangan matahari dihitung sekali, jadi orang yang bergerak nggak ikut)
  const blob = new THREE.InstancedMesh(new THREE.CircleGeometry(0.34, 14).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ color: '#000', transparent: true, opacity: 0.22, depthWrite: false }), people.length);
  blob.frustumCulled = false;
  scene.add(blob);
  const dummy = new THREE.Object3D(), frustum = new THREE.Frustum(), m4 = new THREE.Matrix4(), ball = new THREE.Sphere(new THREE.Vector3(), 1.4);

  // agents = crowd.agents (urutan sama dengan data.people); visible(L) = lantai itu sedang ditampilkan
  // camera null = tampak atas (tanpa saringan pandangan); size = perbesaran badan
  function update(agents, t, dt, camera, visible, size = 1) {
    if (camera) frustum.setFromProjectionMatrix(m4.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    agents.forEach((g, i) => {
      const v = people[i], goal = target(g.pose, t + v.offset, g.phase, g.hip);
      // lengan renang muter terus: ikuti langsung, jangan dihaluskan
      const k = v.ready && g.pose !== 'swim' ? Math.min(1, dt * (g.pose === 'walk' ? 18 : 7)) : 1;
      v.ready = true;
      v.y += (goal.y - v.y) * k;
      v.lean += (goal.lean - v.lean) * k;
      for (let j = 0; j < 8; j++) v.a[j] += (goal.a[j] - v.a[j]) * k;
      ball.center.set(g.x, g.y + 0.9, g.z);
      // g.held = badan Owner yang sedang "dipakai" pemain (kamera 3D = matanya) → nggak digambar
      const show = !g.held && visible(g.L) && (!camera || frustum.intersectsSphere(ball));
      v.mesh.visible = show;
      v.mesh.scale.setScalar(size);
      dummy.position.set(g.x, g.y + 0.025, g.z);
      dummy.scale.setScalar(!g.held && visible(g.L) && g.mode !== 'home' && g.pose !== 'swim' ? size : 0.001);
      const lit = indoor(g.L, g.x, g.z);
      if (lit !== v.lit) { v.lit = lit; v.material.color.copy(lit ? WARM : NIGHT); }
      dummy.updateMatrix();
      blob.setMatrixAt(i, dummy.matrix);
      if (!show) return;
      v.mesh.position.set(g.x, g.y, g.z);
      v.mesh.rotation.y = g.ry;
      v.bones[0].position.y = v.y;
      v.bones[0].rotation.x = v.lean;
      for (let j = 0; j < 8; j++) v.bones[j + 1].rotation.x = v.a[j];
    });
    blob.instanceMatrix.needsUpdate = true;
  }
  // tinggi puncak kepala (buat papan nama)
  const headY = (i) => people[i].y + 0.98 - Math.max(0, Math.sin(people[i].lean) * 0.5);
  return { update, headY };
}
