// Zaa Office mode jalan (orang pertama). Model: blender/polygon/export_web.py → data/office.{json,bin}.
import * as THREE from 'three';
import { createWorld } from './world.js';
import { createNav } from './nav.js';
import { createCrowd } from './crowd.js';
import { createAvatars } from './avatars.js';
import { createPlacer } from './place.js';
import { createTopView } from './top.js';

const $ = (s) => document.querySelector(s);
const EYE = 1.58, SPEED = 3.2, RUN = 6.2;

// ?embed=1 = jadi latar dashboard (../index.html): tanpa layar pembuka, menu & status dipegang halaman induk, dan
// posisi pegawai ikut status kerja asli (dikirim induk lewat zaa.apply). ?view=2d = mulai dari tampak atas
const QUERY = new URLSearchParams(location.search);
const EMBED = QUERY.has('embed') && parent !== window;
const tell = (zaa, id) => { if (EMBED) parent.postMessage({ zaa, id }, location.origin); };
document.body.classList.toggle('embed', EMBED);

const canvas = $('#view');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.shadowMap.autoUpdate = false;          // kantor nggak bergerak → bayangan dihitung sekali
const scene = new THREE.Scene();
// selalu malam: langit biru gelap + bintang + bulan. Warna gedung sudah dibagi di export_web.py: dalam = lampu hangat, luar = gelap
const NIGHT_SKY = '#0b1230';
scene.background = new THREE.Color(NIGHT_SKY);
scene.fog = new THREE.Fog(NIGHT_SKY, 45, 175);
const camera = new THREE.PerspectiveCamera(70, 1, 0.08, 300);
camera.rotation.order = 'YXZ';

scene.add(new THREE.HemisphereLight('#fff3e2', '#7a6550', 1.7));
const fill = new THREE.DirectionalLight('#ffe2bf', 0.4);     // pembeda sisi dinding di dalam ruangan (tanpa bayangan)
fill.position.set(-30, 18, -14);
scene.add(fill);
const sun = new THREE.DirectionalLight('#a9bcff', 0.75);      // cahaya bulan (berbayangan)
sun.position.set(-34, 56, 30);
sun.target.position.set(0, 3, -6);
sun.castShadow = true;
sun.shadow.mapSize.set(4096, 4096);
Object.assign(sun.shadow.camera, { left: -58, right: 58, top: 48, bottom: -48, near: 5, far: 160 });
sun.shadow.bias = -0.0004;
sun.shadow.normalBias = 0.04;
scene.add(sun, sun.target);

// ---------------------------------------------------------------- muat model
const LUT = new Float32Array(256).map((_, i) => new THREE.Color().setRGB(i / 255, 0, 0, THREE.SRGBColorSpace).r);
const MATS = {
  o: new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true, side: THREE.DoubleSide }),
  e: new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide }),
  g: new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide, transparent: true, opacity: 0.13, depthWrite: false }),
  t: new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true, side: THREE.DoubleSide, transparent: true, depthWrite: false }),
  c: new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide, color: new THREE.Color(0.8, 0.8, 0.8) }),   // plafon
};

// no-cache = selalu tanya server (ETag, 304 kalau sama): office.json & office.bin harus versi yang sama,
// kalau satu masih dari cache lama → "Invalid typed array length"
async function fetchOk(url) {
  const r = await fetch(url, { cache: 'no-cache' });
  if (!r.ok) throw new Error(`${url} → ${r.status}`);
  return r;
}

async function fetchBin(url, onProgress) {
  const r = await fetchOk(url);
  const total = +r.headers.get('content-length') || 0;
  if (!r.body) return r.arrayBuffer();
  const parts = []; let n = 0;
  for (const reader = r.body.getReader(); ;) {
    const { done, value } = await reader.read();
    if (done) break;
    parts.push(value); n += value.length;
    onProgress(n, total);
  }
  return new Blob(parts).arrayBuffer();
}

function geometry(buf, m) {
  const q = new Int16Array(buf, m.pos, m.nv * 3), c = new Uint8Array(buf, m.col, m.nv * 4);
  const pos = new Float32Array(m.nv * 3), alpha = m.cls === 't', k = alpha ? 4 : 3;
  const col = new Float32Array(m.nv * k);
  for (let i = 0; i < m.nv; i++) {
    for (let a = 0; a < 3; a++) {
      pos[i * 3 + a] = m.mid[a] + (q[i * 3 + a] / 32767) * m.half[a];
      col[i * k + a] = LUT[c[i * 4 + a]];
    }
    if (alpha) col[i * 4 + 3] = c[i * 4 + 3] / 255;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.BufferAttribute(col, k));
  const Idx = m.wide ? Uint32Array : Uint16Array;
  g.setIndex(new THREE.BufferAttribute(new Idx(buf, m.idx, m.ni).slice(), 1));
  g.computeBoundingSphere();
  return g;
}

const groups = {};                              // 'luar' | 'f1'…'f4' → Group (lantai jauh disembunyikan saat di dalam)
const group = (name) => {
  if (!groups[name]) { groups[name] = new THREE.Group(); scene.add(groups[name]); }
  return groups[name];
};
function build(data, buf) {
  const dummy = new THREE.Object3D(), geos = new Map();
  const tone = (k) => new THREE.Color().setRGB(k[0], k[1], k[2], THREE.SRGBColorSpace);
  const WARM = tone(data.meta.warm ?? [1, 1, 1]), NIGHT = tone(data.meta.night ?? [1, 1, 1]);
  for (const m of data.meshes) {
    if (!geos.has(m.pos)) geos.set(m.pos, geometry(buf, m));
    const g = geos.get(m.pos), ceil = m.cls === 'c';
    let obj;
    if (m.at) {
      obj = new THREE.InstancedMesh(g, MATS[m.cls], m.at.length);
      const lit = m.cls !== 'e' && m.cls !== 'g' && m.at.some((a) => a.length > 5);
      m.at.forEach(([x, y, z, ry, s, indoor], i) => {
        dummy.position.set(x, y, z); dummy.rotation.set(0, ry, 0); dummy.scale.setScalar(s); dummy.updateMatrix();
        obj.setMatrixAt(i, dummy.matrix);
        if (lit) obj.setColorAt(i, indoor ? WARM : NIGHT);       // perabot sama dipakai di dalam & luar: warnanya per buah
      });
      obj.computeBoundingSphere();
    } else obj = new THREE.Mesh(g, MATS[m.cls]);
    obj.castShadow = m.cls === 'o' || ceil;
    obj.receiveShadow = m.cls === 'o';
    obj.matrixAutoUpdate = false;
    group(m.group).add(obj);
  }
  nightSky(data);
  new THREE.TextureLoader().load('../assets/logo.png', (tex) => {
    tex.colorSpace = THREE.SRGBColorSpace;
    const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true });
    for (const logo of data.logos) {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(logo.p.flat(), 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2));
      g.setIndex([0, 1, 2, 0, 2, 3]);
      group(logo.group).add(new THREE.Mesh(g, mat));
    }
  });
}

// bintang, bulan, dan genangan cahaya kuning di bawah tiap lampu jalan (murah: tanpa lampu sungguhan)
function nightSky(data) {
  const rnd = (() => { let s = 11; return () => (s = (s * 48271) % 2147483647) / 2147483647; })();
  const pos = [];
  for (let i = 0; i < 700; i++) {
    const a = rnd() * Math.PI * 2, h = 0.08 + rnd() * 0.92, r = 240;
    pos.push(Math.cos(a) * r * Math.sqrt(1 - h * h), h * r, Math.sin(a) * r * Math.sqrt(1 - h * h));
  }
  const stars = new THREE.Points(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)),
    new THREE.PointsMaterial({ color: '#e8eeff', size: 1.6, sizeAttenuation: false, fog: false, transparent: true, opacity: 0.85 }));
  const moon = new THREE.Mesh(new THREE.CircleGeometry(9, 28), new THREE.MeshBasicMaterial({ color: '#f4f1df', fog: false }));
  moon.position.set(-110, 120, 150);
  moon.lookAt(0, 0, 0);
  const halo = new THREE.Mesh(new THREE.CircleGeometry(22, 28), new THREE.MeshBasicMaterial({ color: '#8fa5ff', fog: false, transparent: true, opacity: 0.12, depthWrite: false }));
  halo.position.copy(moon.position).multiplyScalar(1.01);
  halo.lookAt(0, 0, 0);
  group('langit').add(stars, moon, halo);

  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d'), grad = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  grad.addColorStop(0, 'rgba(255,214,150,0.95)'); grad.addColorStop(0.35, 'rgba(255,190,120,0.45)'); grad.addColorStop(1, 'rgba(255,170,90,0)');
  g.fillStyle = grad; g.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const lamps = data.meta.lamps ?? [];
  const pool = new THREE.InstancedMesh(new THREE.PlaneGeometry(9, 9).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ map: tex, transparent: true, opacity: 0.6, depthWrite: false, blending: THREE.AdditiveBlending }), lamps.length);
  const d = new THREE.Object3D();
  lamps.forEach(([x, z], i) => { d.position.set(x, 0.035, z); d.updateMatrix(); pool.setMatrixAt(i, d.matrix); });
  pool.renderOrder = 2;
  group('luar').add(pool);
}

// ---------------------------------------------------------------- kontrol
let world, data, player, nav, crowd, avatars, yaw = 0, pitch = -0.03, started = false;
const keys = new Set();
let placer, top, flat = false;                 // flat = tampak atas ("2D")
const stick = { id: null, x0: 0, y0: 0, x: 0, y: 0 };
const look = { id: null, x: 0, y: 0 };
const menu = $('#menu'), intro = $('#intro');

const turn = (dx, dy, k) => {
  yaw -= dx * k;
  pitch = Math.max(-1.35, Math.min(1.35, pitch - dy * k));
};
const toggleMenu = (on = menu.hidden) => {
  menu.hidden = !on;
  if (on) { keys.clear(); document.exitPointerLock?.(); }
};

addEventListener('keydown', (e) => {
  if (!started) return;
  if (flat) { if (e.code === 'Escape') tell('esc'); return; }
  if (e.code === 'KeyM') { toggleMenu(); return; }
  if (e.code === 'Escape') { toggleMenu(false); tell('esc'); return; }
  if (e.code === 'KeyR') { go(world.spawn); return; }
  if (e.code.startsWith('Arrow') || e.code === 'Space') e.preventDefault();
  keys.add(e.code);
});
addEventListener('keyup', (e) => keys.delete(e.code));
addEventListener('blur', () => keys.clear());
document.addEventListener('mousemove', (e) => { if (document.pointerLockElement === canvas) turn(e.movementX, e.movementY, 0.0023); });

canvas.addEventListener('pointerdown', (e) => {
  if (!started || flat) return;
  toggleMenu(false);
  if (e.pointerType === 'touch' && e.clientX < innerWidth * 0.45 && stick.id === null) {
    Object.assign(stick, { id: e.pointerId, x0: e.clientX, y0: e.clientY, x: 0, y: 0 });
    const el = $('#stick');
    el.style.left = `${e.clientX}px`; el.style.top = `${e.clientY}px`; el.hidden = false;
  } else if (look.id === null) {
    Object.assign(look, { id: e.pointerId, x: e.clientX, y: e.clientY });
    if (e.pointerType === 'mouse' && document.pointerLockElement !== canvas) {
      try { canvas.requestPointerLock()?.catch?.(() => {}); } catch { /* tanpa kunci kursor: tahan & geser */ }
    }
  }
  try { canvas.setPointerCapture(e.pointerId); } catch { /* pointer sudah lepas */ }
});
canvas.addEventListener('pointermove', (e) => {
  if (e.pointerId === stick.id) {
    const dx = e.clientX - stick.x0, dy = e.clientY - stick.y0, d = Math.hypot(dx, dy), k = d > 50 ? 50 / d : 1;
    stick.x = (dx * k) / 50; stick.y = (dy * k) / 50;
    $('#stick i').style.transform = `translate(${dx * k}px, ${dy * k}px)`;
  } else if (e.pointerId === look.id && document.pointerLockElement !== canvas) {
    turn(e.clientX - look.x, e.clientY - look.y, e.pointerType === 'touch' ? 0.0055 : 0.004);
    look.x = e.clientX; look.y = e.clientY;
  }
});
const release = (e) => {
  if (e.pointerId === stick.id) { Object.assign(stick, { id: null, x: 0, y: 0 }); $('#stick').hidden = true; $('#stick i').style.transform = ''; }
  if (e.pointerId === look.id) look.id = null;
};
canvas.addEventListener('pointerup', release);
canvas.addEventListener('pointercancel', release);

function go(spot, heading = spot.heading ?? 0) {
  Object.assign(player, { x: spot.x, y: spot.y, z: spot.z, vy: 0 });
  yaw = heading; pitch = -0.03;
  world.step(player, 0, 0, 0.016);
}

// datang ke satu pegawai: berdiri ±1,5 m darinya (usahakan seruangan) lalu menghadap dia
function visit(id) {
  if (flat) return top.focus(id);
  const g = crowd.agents.find((a) => a.id === id);
  if (!g) return false;
  if (g.held) { toggleMenu(false); return true; }      // Zamiir = kamu sendiri
  const y = data.meta.LY[g.L - 1];
  const roomOf = (p) => world.where({ x: p.x, y, z: p.z }).room?.id;
  const room = roomOf(g);
  let spot = null;
  // yang duduk di meja didatangi dari samping (dari depan ketutup monitor), yang lain dari depan
  const angles = g.pose === 'type' ? [1.4, -1.4, 2, -2, 2.6, -2.6, Math.PI, 0.8, -0.8, 0] : [0, 0.8, -0.8, 1.6, -1.6, 2.4, -2.4, Math.PI];
  for (const turnBy of angles) {
    const p = nav.near(g.L, g.x + Math.sin(g.ry + turnBy) * 1.6, g.z + Math.cos(g.ry + turnBy) * 1.6, 0.5);
    if (p && Math.hypot(p.x - g.x, p.z - g.z) > 0.8 && roomOf(p) === room) { spot = p; break; }
  }
  spot ??= nav.near(g.L, g.x, g.z, 2.5);
  if (!spot) return false;
  toggleMenu(false);
  go({ x: spot.x, y, z: spot.z }, Math.atan2(spot.x - g.x, spot.z - g.z));
  pitch = -0.22;
  return true;
}

function buildMenu() {
  const box = $('#rooms');
  const btn = (label, fn) => {
    const b = document.createElement('button');
    b.type = 'button'; b.textContent = label;
    b.addEventListener('click', () => { fn(); toggleMenu(false); });
    return b;
  };
  for (let L = 4; L >= 1; L--) {
    const h = document.createElement('h3'); h.textContent = `Lantai ${L}`; box.append(h);
    const row = document.createElement('div'); row.className = 'row';
    for (const r of data.rooms.filter((r) => r.L === L)) row.append(btn(r.name, () => go(world.spot(r))));
    if (L === 1) {
      row.append(btn('Gerbang depan', () => go(world.spawn)), btn('Gazebo', () => go({ x: -8, y: 0, z: 13 }, Math.PI / 2)),
        btn('Kolam renang', () => go({ x: 5, y: 0, z: 17 }, -Math.PI / 2.6)));
    }
    box.append(row);
  }
}

// ---------------------------------------------------------------- HUD: nama ruang, peta kecil, papan nama pegawai
const map = $('#map'), mx = map.getContext('2d');
function drawMap(w) {
  const dpr = Math.min(devicePixelRatio, 2), cw = map.clientWidth, ch = map.clientHeight;
  if (!cw) return;
  if (map.width !== cw * dpr) { map.width = cw * dpr; map.height = ch * dpr; }
  const m = data.meta, outdoor = !w.inside && w.L === 1;
  const x0 = outdoor ? -34 : m.x0 - 1, x1 = outdoor ? 34 : m.x1 + 1, z0 = outdoor ? m.zb - 1 : m.zb - 1, z1 = outdoor ? 32 : m.zf + 1;
  const s = Math.min(map.width / (x1 - x0), map.height / (z1 - z0));
  const X = (x) => (map.width - (x1 - x0) * s) / 2 + (x - x0) * s, Z = (z) => (map.height - (z1 - z0) * s) / 2 + (z - z0) * s;
  mx.clearRect(0, 0, map.width, map.height);
  const rect = (a, b, c, d, fill, line) => {
    mx.fillStyle = fill; mx.fillRect(X(a), Z(c), (b - a) * s, (d - c) * s);
    if (line) { mx.strokeStyle = line; mx.lineWidth = dpr; mx.strokeRect(X(a), Z(c), (b - a) * s, (d - c) * s); }
  };
  if (outdoor) {
    const [px0, px1, pz0, pz1] = m.pool, [gx, gz, gs] = m.gazebo;
    rect(-33, 33, m.zb - 1, 31, '#24391f');
    rect(-1.7, 1.7, m.zf, 31, '#8d877a');
    rect(px0, px1, pz0, pz1, '#2b9fc0');
    rect(gx - gs / 2, gx + gs / 2, gz - gs / 2, gz + gs / 2, '#8a5a3a');
  }
  const L = outdoor ? 1 : w.L;
  for (const [a, b, c, d] of m.foot?.[L - 1] ?? [[m.x0, m.x1, m.zb, m.zf]]) rect(a, b, c, d, '#4a4658');
  if (L === 1 && m.bay) { mx.fillStyle = '#4a4658'; mx.beginPath(); mx.arc(X(0), Z(0), m.bay * s, 0, Math.PI); mx.fill(); }
  rect(-m.sx, m.sx, m.sb ?? m.zb, m.cb, '#6b4a37', '#8f86b8');
  for (const r of data.rooms.filter((r) => r.L === (outdoor ? 1 : w.L))) rect(r.x0, r.x1, r.z0, r.z1, w.room?.id === r.id ? '#7c3aed' : '#2a2638', '#8f86b8');
  for (const g of crowd.agents) {
    if (g.L !== L || g.held) continue;
    mx.fillStyle = g.def.color; mx.strokeStyle = '#fff'; mx.lineWidth = dpr * 0.6;
    mx.beginPath(); mx.arc(X(g.x), Z(g.z), 2.4 * dpr, 0, Math.PI * 2); mx.fill(); mx.stroke();
  }
  mx.save();
  mx.translate(X(player.x), Z(player.z));
  mx.rotate(-yaw);
  mx.fillStyle = '#ffd24a'; mx.strokeStyle = '#1a1622'; mx.lineWidth = dpr;
  mx.beginPath(); mx.moveTo(0, -7 * dpr); mx.lineTo(5 * dpr, 5 * dpr); mx.lineTo(0, 2 * dpr); mx.lineTo(-5 * dpr, 5 * dpr); mx.closePath(); mx.fill(); mx.stroke();
  mx.restore();
}

const tags = [], v3 = new THREE.Vector3();
function drawTags(w) {
  const list = [];
  crowd.agents.forEach((g, i) => {
    if (g.held) return;
    const d = Math.hypot(g.x - player.x, g.z - player.z);
    if (d > 8 || Math.abs(g.y - player.y) > 1.4) return;
    const r = w.room, sameRoom = r && g.L === r.L && g.x >= r.x0 && g.x <= r.x1 && g.z >= r.z0 && g.z <= r.z1;
    if (!sameRoom && d > 3.5) return;
    v3.set(g.x, g.y + avatars.headY(i) + 0.22, g.z).project(camera);
    if (v3.z > 1 || Math.abs(v3.x) > 1.05 || Math.abs(v3.y) > 1.05) return;
    list.push({ p: { id: g.id, name: g.def.name, title: g.label, color: g.def.color }, d,sx: (v3.x + 1) * innerWidth / 2, sy: (1 - v3.y) * innerHeight / 2 });
  });
  list.sort((a, b) => a.d - b.d);
  const shown = list.slice(0, 6);
  while (tags.length < shown.length) {
    const el = document.createElement('div'); el.className = 'tag';
    el.append(document.createElement('b'), document.createElement('span'));
    el.addEventListener('click', () => tell('select', el.dataset.id));
    $('#tags').append(el); tags.push(el);
  }
  tags.forEach((el, i) => {
    const t = shown[i];
    el.hidden = !t;
    if (!t) return;
    el.dataset.id = t.p.id;
    el.firstChild.textContent = t.p.name;
    el.lastChild.textContent = t.d < 5 ? t.p.title ?? '' : '';
    el.style.transform = `translate(-50%, -100%) translate(${t.sx}px, ${t.sy}px)`;
    el.style.borderColor = t.p.color;
    el.style.zIndex = String(100 - i);
  });
}

// ---------------------------------------------------------------- loop
let prev = performance.now(), hud = 0, lastPlace = '', clock = 0;
function frame(now) {
  const dt = Math.min(0.05, (now - prev) / 1000);
  prev = now;
  const down = (...c) => c.some((k) => keys.has(k));
  if (down('ArrowLeft', 'KeyQ')) yaw += 1.9 * dt;
  if (down('ArrowRight', 'KeyE')) yaw -= 1.9 * dt;
  let f = (down('KeyW', 'ArrowUp') ? 1 : 0) - (down('KeyS', 'ArrowDown') ? 1 : 0) - stick.y;
  let s = (down('KeyD') ? 1 : 0) - (down('KeyA') ? 1 : 0) + stick.x;
  const len = Math.hypot(f, s);
  if (len > 1) { f /= len; s /= len; }
  const v = (down('ShiftLeft', 'ShiftRight') || Math.hypot(stick.x, stick.y) > 0.96 ? RUN : SPEED) * dt;
  world.step(player, (-Math.sin(yaw) * f + Math.cos(yaw) * s) * v, (-Math.cos(yaw) * f - Math.sin(yaw) * s) * v, dt);

  clock += dt;
  if (flat) {                       // tampak atas: nggak ada badan Owner yang jalan
    crowd.update(dt);
    top.render(clock, dt);
    return;
  }
  // pegawai hidup terus; badan Owner nggak bisa menembus mereka
  crowd.update(dt, started ? player : null);
  if (me) {                       // Zamiir = pemain: posisinya di kantor (2D, peta, jadwal) ikut langkah pemain
    const moved = Math.hypot(player.x - me.x, player.z - me.z) > 1e-3;
    Object.assign(me, { x: player.x, y: player.y, z: player.z, L: world.where(player).L, ry: yaw + Math.PI, pose: moved ? 'walk' : 'idle' });
  }
  if (started) {
    for (const g of crowd.agents) {
      if (g.held) continue;
      const dx = player.x - g.x, dz = player.z - g.z, d = Math.hypot(dx, dz);
      if (d < 0.48 && d > 1e-3 && Math.abs(g.y - player.y) < 1) world.step(player, (dx / d) * (0.48 - d), (dz / d) * (0.48 - d), 0);
    }
  }

  // naik tangga terasa halus: tinggi kamera mengejar tinggi kaki
  const eye = player.y + EYE;
  camera.position.set(player.x, Math.abs(camera.position.y - eye) > 2 ? eye : camera.position.y + (eye - camera.position.y) * Math.min(1, dt * 14), player.z);
  camera.rotation.set(pitch, yaw, 0);

  const w = world.where(player);
  // di dalam gedung cukup tampilkan lantai sendiri + tetangganya (yang lain tertutup pelat lantai)
  for (const [name, g] of Object.entries(groups)) g.visible = name === 'luar' || name === 'langit' || !w.inside || Math.abs(+name.slice(1) - w.L) <= 1;
  const shown = (L) => !w.inside || Math.abs(L - w.L) <= 1;
  camera.updateMatrixWorld();
  avatars.update(crowd.agents, clock, dt, camera, shown);
  if (started) drawTags(w);
  if ((hud += dt) > 0.08) {
    hud = 0;
    const place = w.room ? w.room.name : w.stairs ? 'Tangga' : w.corridor ? `Koridor Lt.${w.L}` : w.inside ? `Lantai ${w.L}` : 'Halaman';
    if (place !== lastPlace) { lastPlace = place; $('#room').textContent = place; }
    $('#floor').textContent = `Lantai ${w.L}`;
    drawMap(w);
  }
  renderer.render(scene, camera);
}

function resize() {
  renderer.setSize(innerWidth, innerHeight, false);
  camera.aspect = innerWidth / innerHeight;
  camera.fov = camera.aspect < 1 ? 82 : 70;
  camera.updateProjectionMatrix();
  if (flat) top.fit();
}
addEventListener('resize', resize);

// Di dashboard, pemain 3D = Zamiir (Owner). Masuk 3D → kamera pindah ke tempat Zamiir sekarang (bukan ke gerbang),
// badannya disembunyikan & ikut langkah pemain. Balik 2D → Zamiir muncul di tempat pemain berdiri lalu jalan sendiri
// ke tujuan jadwalnya. Jadi 2D & 3D selalu sepakat soal posisi Zamiir.
const OWNER = 'owner';
let me = null, placed = false;
function standNear(g) {
  const s = g.mode === 'walk' || g.mode === 'free' ? null : g.spot ?? (g.mode === 'home' ? { a: [g.def.home.a[0], g.def.home.a[2]] } : null);
  const want = s?.a ? { x: s.a[0], z: s.a[1] } : { x: g.x, z: g.z };
  return nav.near(g.L, want.x, want.z, 2.5) ?? want;
}
function takeOver() {
  if (!EMBED || me || flat) return;
  const g = crowd.agents.find((a) => a.id === OWNER);
  if (!g) return;
  const at = standNear(g);
  go({ x: at.x, y: data.meta.LY[g.L - 1], z: at.z }, g.ry + Math.PI);
  me = crowd.hold(OWNER, true);
}
function letGo() {
  if (!me) return;
  Object.assign(me, { x: player.x, z: player.z, L: world.where(player).L });
  crowd.hold(OWNER, false);
  me = null;
}

const sky = { background: scene.background, fog: scene.fog };
function setView(v) {
  flat = v === '2d';
  if (flat) letGo();
  else if (placed) takeOver();
  document.body.classList.toggle('top', flat);
  keys.clear();
  Object.assign(stick, { id: null, x: 0, y: 0 }); $('#stick').hidden = true;
  look.id = null;
  document.exitPointerLock?.();
  toggleMenu(false);
  scene.background = flat ? null : sky.background;
  scene.fog = flat ? null : sky.fog;
  renderer.setClearColor('#14122a');
  renderer.setScissorTest(false);
  resize();
}
// tujuan tiap pegawai dari dashboard; how: 'init' | 'walk' | 'rush'
function apply(list, how) {
  for (const o of placer.assign(new Map(list.map((i) => [i.id, i])))) crowd.send(o.id, o.spot, o.pose, o.label, how);
  placed = true;
  if (!flat) takeOver();          // pertama kali dapat posisi asli: kamera 3D langsung di tempat Zamiir
}

(async () => {
  const status = $('#status'), enter = $('#enter');
  try {
    data = await (await fetchOk('data/office.json')).json();
    const buf = await fetchBin('data/office.bin', (n, total) => { status.textContent = total ? `Memuat kantor… ${Math.min(100, Math.round((n / total) * 100))}%` : `Memuat kantor… ${(n / 1e6).toFixed(1)} MB`; });
    build(data, buf);
    world = createWorld(data);
    player = { ...world.spawn };
    status.textContent = 'Menyiapkan pegawai…';
    nav = createNav(world, data);
    crowd = createCrowd(data, nav, Math.random, { driven: EMBED });
    avatars = createAvatars(scene, data, buf, LUT, world.indoor);
    if (EMBED) {
      placer = createPlacer(data, nav);
      top = createTopView({ renderer, scene, groups, data, canvas, avatars, crowd, onSelect: (id) => { top.select(id); tell('select', id); } });
    }
    buildMenu();
    resize();
    renderer.shadowMap.needsUpdate = true;
    renderer.render(scene, camera);             // bayangan dihitung sekali selagi semua lantai masih tampil
    const want = QUERY.get('ruang');
    const room = want && data.rooms.find((r) => r.id === want);
    if (room) go(world.spot(room));
    else go(world.spawn);
    renderer.setAnimationLoop(frame);
    status.textContent = '';
    enter.disabled = false;
    enter.textContent = 'Masuk kantor';
    window.zaa = { player, world, go, crowd, visit, apply, view: setView, highlight: (id) => top?.select(id), menu: () => toggleMenu(), tick: (n, dt = 0.1) => { for (let i = 0; i < n; i++) crowd.update(dt); }, look: (y, p = pitch) => { yaw = y; pitch = p; }, info: () => renderer.info.render };
    if (EMBED) { enterOffice(); setView(QUERY.get('view') ?? '3d'); tell('ready'); }
  } catch (err) {
    status.textContent = `Gagal memuat kantor: ${err.message}. Coba muat ulang halaman.`;
    tell('error');
  }
})();

function enterOffice() { started = true; intro.hidden = true; document.body.classList.add('playing'); }
$('#enter').addEventListener('click', enterOffice);
$('#btnMenu').addEventListener('click', () => toggleMenu());
$('#btnClose').addEventListener('click', () => toggleMenu(false));
