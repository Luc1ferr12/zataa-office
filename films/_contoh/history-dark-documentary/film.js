// Ubar — Zaa History example in the Radar Sweep Documentary style (dark-documentary), portrait 1080×1920.
// A desert that is black until a scan passes. The space-radar swath reveals caravan tracks (the one warm element) that meet
// at Shisr; a low scan finds the fort; a ping from below shows the limestone cave it stood on, and part of the wall drops in.
// Timeline from the voice: lines.json L1..L9, out/vo/dur.json (line lengths), out/vo/words.json (word times → karaoke captions).
// Scan shader, terrain echoes, materials and post follow the library demo (styles/dark-documentary/demo/main.js, MIT, LemoLab).
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';

const W = 1080, H = 1920;
const BEAT = 60 / 92;

// ================= helpers =================
function rng(seed) { return () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
function hash2(x, y) { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); }
function vnoise(x, y) {
  const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi, u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  const a = hash2(xi, yi), b = hash2(xi + 1, yi), c = hash2(xi, yi + 1), d = hash2(xi + 1, yi + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
function fbm(x, y, o = 5) { let s = 0, a = .5, f = 1; for (let i = 0; i < o; i++) { s += a * vnoise(x * f, y * f); f *= 2.03; a *= .5; } return s; }
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const seg = (t, a, b) => clamp((t - a) / (b - a));
const ss = x => x * x * (3 - 2 * x);
const eio = x => x < .5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
const eo = x => 1 - Math.pow(1 - x, 3);
const lerp = (a, b, k) => a + (b - a) * k;
const V3 = (x, y, z) => new THREE.Vector3(x, y, z);
const sstep = (x, a, b) => THREE.MathUtils.smoothstep(x, a, b);

// ================= the story's places (metres; y up) =================
const FORT = { x: 0, z: 0, r: 19 };                 // the fort ring at Shisr (illustrative size)
const PIT = { x: 13, z: 5, r: 15, d: 13 };          // the collapse pit, cutting into the fort's east side
const CAVE = { x: 13, y: -7, z: 5, r: 21 };          // the limestone cavern under it (echo geometry only)

// ================= timeline from the voice =================
const LINES = [];            // [[id, text]]
const DURS = {}, K = {};
const GAP = { L2: .45, L3: .7, L4: .45, L5: .4, L6: .8, L7: .5, L8: .55, L9: .7 };
export let DUR = 60;
let SH = [];                 // shots [{id, t0, t1}]

// ================= terrain =================
function heightAt(x, z) {
  // long dunes from the north-east, rippled; a flat gravel plain round the oasis; the pit
  const r = Math.hypot(x - FORT.x, z - FORT.z);
  const u = x * 0.8 + z * 0.6, v = -x * 0.6 + z * 0.8;
  let dune = Math.pow(Math.abs(Math.sin(u / 95 + fbm(x * 0.002, z * 0.002, 3) * 3)), 2.2) * 26;
  dune += (fbm(x * 0.006 + 3, z * 0.006 - 2, 4) - 0.5) * 10 + Math.sin(v / 31 + u / 140) * 2.2;
  let h = dune * sstep(r, 160, 700) + (fbm(x * 0.02, z * 0.02, 3) - 0.5) * 1.2;
  h += (vnoise(x * 0.4, z * 0.4) - 0.5) * 0.25;
  const p = Math.hypot(x - PIT.x, z - PIT.z) / PIT.r;
  if (p < 1.25) h -= PIT.d * (1 - sstep(p, 0.55, 1.12));
  return h;
}

// ================= scan uniforms (one plane scan + a radial ping, as the demo) =================
const U = {
  S: { value: -1e6 }, SP: { value: -1e6 }, D: { value: new THREE.Vector2(1, 0) }, BI: { value: 1 }, RL: { value: 0 }, AMB: { value: 1 },
  L: { value: V3(-0.5, 0.65, 0.4).normalize() }, tel: { value: new THREE.Vector2(FORT.x, FORT.z) }, camPos: { value: new THREE.Vector3() },
  PR_: { value: 0 }, PA: { value: 0 }, GLS: { value: 1 }, TRK: { value: 0 }, CAV: { value: 0 }, FORTA: { value: 0 },
};
const SCAN_GLSL = /* glsl */`
  uniform float S; uniform float SP; uniform vec2 D; uniform float BI; uniform float RL; uniform float AMB;
  uniform vec3 L; uniform vec2 tel; uniform vec3 camPos; uniform float PR_; uniform float PA; uniform float GLS;
  float scanD(vec3 wp){ float x = dot(wp.xz, D); float d = S - x; return d > 0. ? d : SP - x; }
  float beamD(vec3 wp){ return S - dot(wp.xz, D); }
  float beamF(float d, float w){ return exp(-(d*d)/(w*w)); }
  float glowF(float d, float len){ return d > 0. ? exp(-d/len) : 0.; }
  float pingF(vec3 wp, float w){ float r = length(wp.xz - tel); float x = (r - PR_) / w; return PA * exp(-x*x); }
  float pingTrail(vec3 wp){ float r = length(wp.xz - tel); float x = PR_ - r; return x > 0. ? PA * exp(-x / 160.) : 0.; }
  float nearFade(vec3 wp){ return smoothstep(15., 90., length(wp - camPos)); }   // the front never flares in the lens
  const vec3 ECHO = vec3(0.70, 0.86, 1.0);
`;
const LINE_AA = `float lineAA(float v, float px){ float f = abs(fract(v - .5) - .5); return 1. - smoothstep(0., px, f / max(fwidth(v), 1e-5)); }`;

const scene = new THREE.Scene(); scene.background = new THREE.Color(0x000000);
let renderer, composer, camera, grade;

function buildTerrain() {
  const g = new THREE.PlaneGeometry(9000, 9000, 640, 640); g.rotateX(-Math.PI / 2);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    let x = p.getX(i), z = p.getZ(i);
    const k = v => Math.sign(v) * Math.pow(Math.abs(v) / 4500, 1.9) * 4500;     // dense near the fort, coarse far away
    x = k(x); z = k(z); p.setXYZ(i, x, heightAt(x, z), z);
  }
  g.computeVertexNormals();
  const m = new THREE.ShaderMaterial({
    uniforms: U,
    vertexShader: `varying vec3 wp; varying vec3 nrm; void main(){ vec4 w = modelMatrix*vec4(position,1.); wp=w.xyz; nrm=normal; gl_Position=projectionMatrix*viewMatrix*w; }`,
    fragmentShader: SCAN_GLSL + LINE_AA + /* glsl */`
      varying vec3 wp; varying vec3 nrm;
      void main(){
        vec3 n = normalize(nrm);
        float d = scanD(wp), db = beamD(wp), nf = nearFade(wp);
        float dist = length(wp - camPos);
        float fw = fwidth(dot(wp.xz, D));
        float beam = beamF(db, max(0.5, fw * 0.9)) * BI * nf;
        float halo = beamF(db, max(6., fw * 3.)) * BI * nf;
        float glow = glowF(d, 130. * GLS), trail = glowF(d, 650. * GLS);
        float lam = clamp(dot(n, L), 0., 1.);
        float graze = pow(1. - clamp(n.y, 0., 1.), 0.6);
        float cfade = 1. - smoothstep(0.35, 1.2, fwidth(wp.y / 1.5));
        float cont = lineAA(wp.y / 1.5, 0.9) * cfade;
        float rr = length(wp.xz - tel);
        float rs = 60. * GLS; float ring = lineAA(rr / rs, 1.0) * (1. - smoothstep(0.08, 0.5, fwidth(rr / rs)));
        float grid = lineAA(wp.x / 25., 0.6) + lineAA(wp.z / 25., 0.6);
        grid *= (1. - smoothstep(0.1, 0.6, fwidth(wp.x / 25.) + fwidth(wp.z / 25.))) * 0.35;
        float sv = dot(wp.xz, D) / 9.;
        float ghost = lineAA(sv, 0.8) * (1. - smoothstep(0.15, 0.7, fwidth(sv)));
        float pg = pingF(wp, max(9., fw * 4.)), pt = pingTrail(wp);
        vec3 col = vec3(0.004, 0.005, 0.007) * (0.4 + lam) * AMB;
        col += ECHO * ghost * glowF(d, 70.) * 0.35;
        col += ECHO * (0.05 + lam * 0.45 + graze * 0.35) * (beam * 1.6 + halo * 0.3 + glow * 0.38 + trail * 0.03 * GLS + pg * 0.5);
        col += vec3(1.0) * beam * 0.5;
        col += ECHO * cont * (beam * 0.5 + glow * 0.45 + trail * 0.12 * min(GLS, 2.5) + pg * 0.35);
        col += ECHO * ring * (beam + glow * 0.7 + trail * 0.28 + pg * 1.2 + pt * 0.9) * 0.8;
        col += ECHO * grid * (glow * 0.10 + trail * 0.03 + pg * 0.25);
        float fog = 1. - exp(-dist / 2400.);
        col = mix(col, vec3(0.010, 0.012, 0.016) * AMB, fog * 0.85);
        gl_FragColor = vec4(col, 1.);
      }`,
  });
  scene.add(new THREE.Mesh(g, m));
}

// ================= fort materials (as the demo's telescope) =================
function surfMat({ base = 0.03, gain = 1 } = {}) {
  return new THREE.ShaderMaterial({
    uniforms: U, transparent: true,
    vertexShader: `varying vec3 wp; varying vec3 nrm; void main(){ vec4 w = modelMatrix*vec4(position,1.); wp=w.xyz; nrm=normalize(mat3(modelMatrix)*normal); gl_Position=projectionMatrix*viewMatrix*w; }`,
    fragmentShader: SCAN_GLSL + `uniform float FORTA;
      varying vec3 wp; varying vec3 nrm;
      void main(){
        vec3 n = normalize(nrm); if (!gl_FrontFacing) n = -n;
        vec3 V = normalize(camPos - wp);
        float d = scanD(wp), db = beamD(wp), nf = nearFade(wp);
        float beam = beamF(db, 1.6) * BI * nf, halo = beamF(db, 10.) * BI * nf;
        float glow = glowF(d, 80.), trail = glowF(d, 500.);
        float pg = pingF(wp, 6.);
        float lam = clamp(dot(n, L), 0., 1.);
        float rim = pow(1. - clamp(dot(n, V), 0., 1.), 3.);
        vec3 col = vec3(${base.toFixed(3)}) * (0.25 + lam) * 0.25 * AMB;
        col += ECHO * (0.08 + lam * 0.85 + rim * 0.35) * (beam * 1.4 + halo * 0.4 + glow * 0.55 + trail * 0.10 + pg * 0.6) * ${gain.toFixed(2)};
        col += vec3(1.) * beam * 0.4;
        col += vec3(0.50, 0.70, 1.0) * rim * RL * 0.55;
        gl_FragColor = vec4(col, FORTA);
      }`,
  });
}
const lineMat = (k = 1, xray = false) => new THREE.ShaderMaterial({
  uniforms: U, transparent: true, depthWrite: false, depthTest: !xray, blending: THREE.AdditiveBlending,
  vertexShader: `varying vec3 wp; void main(){ vec4 w = modelMatrix*vec4(position,1.); wp=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }`,
  fragmentShader: SCAN_GLSL + `uniform float FORTA; uniform float CAV; varying vec3 wp; void main(){ float d = scanD(wp), db = beamD(wp);
    float a = beamF(db, 2.) * 1.2 * BI + glowF(d, 90.) * 0.55 + glowF(d, 600.) * 0.24 + pingF(wp, 6.) * 0.8 + RL * 0.17;
    gl_FragColor = vec4(ECHO * a * ${k.toFixed(2)} * ${xray ? 'CAV' : 'FORTA'}, 1.); }`,
});
const ghostMat = () => new THREE.ShaderMaterial({
  uniforms: { gA: { value: 0 } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  vertexShader: `void main(){ gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
  fragmentShader: `uniform float gA; void main(){ gl_FragColor = vec4(vec3(0.70, 0.86, 1.0) * gA, 1.); }`,
});

// ================= the fort: a ring of mud-brick walls with towers (illustrative), part of the east side over the pit =================
const fort = new THREE.Group(), fall = new THREE.Group(), GHOSTS = [];
let FALL_PIV;
function buildFort() {
  scene.add(fort); fort.add(fall);
  const wall = surfMat({ base: 0.05, gain: 0.75 }), tower = surfMat({ base: 0.05, gain: 0.85 });
  const N = 9, pts = [];
  for (let i = 0; i < N; i++) { const a = i / N * Math.PI * 2 + 0.2, rr = FORT.r * (1 + 0.12 * Math.sin(i * 2.3)); pts.push([FORT.x + Math.cos(a) * rr, FORT.z + Math.sin(a) * rr]); }
  const inPit = (x, z) => Math.hypot(x - PIT.x, z - PIT.z) < PIT.r * 0.8;
  const ground = (x, z) => Math.max(heightAt(x, z), inPit(x, z) ? 0.2 : -99);       // the falling part starts at the old ground level
  const add = (mesh, par, k = 0.8) => { par.add(mesh); const e = new THREE.LineSegments(new THREE.EdgesGeometry(mesh.geometry, 25), lineMat(k)); e.position.copy(mesh.position); e.rotation.copy(mesh.rotation); par.add(e); return e; };
  const ghostSrc = [];
  for (let i = 0; i < N; i++) {
    const [x0, z0] = pts[i], [x1, z1] = pts[(i + 1) % N];
    const len = Math.hypot(x1 - x0, z1 - z0), mx = (x0 + x1) / 2, mz = (z0 + z1) / 2, hgt = 3.2 - 0.9 * vnoise(i * 3.1, 2);
    const fallIt = inPit(mx, mz);
    const par = fallIt ? fall : fort;
    // a wall in three uneven lengths (eroded tops)
    for (let j = 0; j < 3; j++) {
      const f0 = j / 3, f1 = (j + 1) / 3, cx = lerp(x0, x1, (f0 + f1) / 2), cz = lerp(z0, z1, (f0 + f1) / 2), h = hgt * (0.7 + 0.3 * vnoise(i * 7 + j, 5));
      const m = new THREE.Mesh(new THREE.BoxGeometry(len / 3 + 0.05, h, 1.4), wall);
      m.position.set(cx, ground(cx, cz) + h / 2 - 0.2, cz); m.rotation.y = -Math.atan2(z1 - z0, x1 - x0);
      const e = add(m, par); if (fallIt) ghostSrc.push(e);
    }
    const tx = x0, tz = z0, th = 5.2 + 1.2 * vnoise(i, 9), tr = 2.3;
    const tw = new THREE.Mesh(new THREE.CylinderGeometry(tr * 0.85, tr, th, 14, 1), tower);
    tw.position.set(tx, ground(tx, tz) + th / 2 - 0.2, tz);
    const e = add(tw, inPit(tx, tz) ? fall : fort, 0.9); if (inPit(tx, tz)) ghostSrc.push(e);
  }
  // a few inner rooms (low walls)
  const rr = rng(4);
  for (let i = 0; i < 7; i++) {
    const a = rr() * Math.PI * 2, d = rr() * FORT.r * 0.55, x = FORT.x + Math.cos(a) * d - 3, z = FORT.z + Math.sin(a) * d;
    if (inPit(x, z)) continue;
    const m = new THREE.Mesh(new THREE.BoxGeometry(3 + rr() * 4, 1.1, 0.8), wall); m.position.set(x, heightAt(x, z) + 0.4, z); m.rotation.y = rr() * 3; add(m, fort, 0.5);
  }
  FALL_PIV = V3(PIT.x - 6, 0.2, PIT.z);
  for (let k = 0; k < 4; k++) { const g = new THREE.Group(); for (const e of ghostSrc) { const l = new THREE.LineSegments(e.geometry, ghostMat()); l.position.copy(e.position); l.rotation.copy(e.rotation); g.add(l); } scene.add(g); GHOSTS.push(g); }
}
// the falling side: hinge on the pit's near rim, slide and tip into the pit
function fallPose(t) {
  const k = seg(t, K.fall, K.fall + 1.5), q = k * k;
  return { dy: -PIT.d * 0.85 * q, rot: 0.55 * q, dx: 3.5 * q };
}
function applyFall(obj, p) {
  // rotate about a hinge through FALL_PIV (axis z), then slide down into the pit
  obj.position.copy(FALL_PIV).negate().applyAxisAngle(V3(0, 0, 1), -p.rot).add(FALL_PIV).add(V3(p.dx, p.dy, 0));
  obj.rotation.set(0, 0, -p.rot);
}

// ================= caravan tracks (warm, visible only behind the radar swath) =================
const TRACKS = [];
function buildTracks() {
  const r = rng(11), mat = new THREE.ShaderMaterial({
    uniforms: U, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: `varying vec3 wp; void main(){ vec4 w = modelMatrix*vec4(position,1.); wp=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }`,
    fragmentShader: SCAN_GLSL + `uniform float TRK; varying vec3 wp; void main(){
      float x = dot(wp.xz, D), d = S - x;
      float seen = d > 0. ? (0.45 + 0.55 * exp(-d / 500.)) : 0.;          // only what the swath has passed
      float a = (seen + beamF(d, 30.) * 1.5 + pingF(wp, 14.) * 1.2) * TRK;
      gl_FragColor = vec4(vec3(0.95, 0.77, 0.55) * a, 1.); }`,
  });
  const ANG = [-2.7, -2.1, -1.35, -0.55, 0.35, 1.2, 2.0, 2.6];
  for (const a0 of ANG) {
    const pts = []; let a = a0 + (r() - 0.5) * 0.2;
    for (let s = 0; s <= 60; s++) {
      const rad = 28 + Math.pow(s / 60, 1.4) * (2600 + r() * 900);
      a += (vnoise(s * 0.25, a0 * 9) - 0.5) * 0.05;
      const x = FORT.x + Math.cos(a) * rad, z = FORT.z + Math.sin(a) * rad;
      pts.push(V3(x, heightAt(x, z) + 0.6, z));
    }
    // a flat ribbon on the ground (width grows with distance so it stays visible from orbit height)
    const pos = [];
    for (let i = 0; i < pts.length - 1; i++) {
      const p = pts[i], q = pts[i + 1], dir = q.clone().sub(p).setY(0).normalize(), sd = V3(-dir.z, 0, dir.x);
      const w0 = 1.2 + p.distanceTo(V3(FORT.x, 0, FORT.z)) * 0.004, w1 = 1.2 + q.distanceTo(V3(FORT.x, 0, FORT.z)) * 0.004;
      const a1 = p.clone().addScaledVector(sd, -w0), b1 = p.clone().addScaledVector(sd, w0), a2 = q.clone().addScaledVector(sd, -w1), b2 = q.clone().addScaledVector(sd, w1);
      pos.push(...a1.toArray(), ...b1.toArray(), ...b2.toArray(), ...a1.toArray(), ...b2.toArray(), ...a2.toArray());
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    const m = new THREE.Mesh(g, mat); m.renderOrder = 2; scene.add(m);
    TRACKS.push(pts);
  }
}

// ================= the cave: a dome of echo lines under the pit, seen through the ground (x-ray) =================
function buildCave() {
  const g = new THREE.SphereGeometry(CAVE.r, 22, 10, 0, Math.PI * 2, 0, Math.PI * 0.55);
  g.scale(1.25, 0.6, 1);
  const e = new THREE.LineSegments(new THREE.WireframeGeometry(g), lineMat(0.28, true));
  e.position.set(CAVE.x, CAVE.y - 3, CAVE.z); e.renderOrder = 3; scene.add(e);
  const floor = new THREE.LineSegments(new THREE.WireframeGeometry(new THREE.CircleGeometry(CAVE.r * 1.2, 22, 0, Math.PI * 2)), lineMat(0.2, true));
  floor.rotation.x = -Math.PI / 2; floor.position.set(CAVE.x, CAVE.y - 3, CAVE.z); scene.add(floor);
}

// ================= stars (fixed; the camera never rotates on a star shot... it barely moves) =================
function buildStars() {
  const r = rng(3), pos = [];
  for (let i = 0; i < 2600; i++) { const u = r() * 2 - 1, a = r() * Math.PI * 2, y = Math.abs(u) * 0.95 + 0.02, s = Math.sqrt(1 - y * y); pos.push(Math.cos(a) * s * 15000, y * 15000, Math.sin(a) * s * 15000); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  const m = new THREE.PointsMaterial({ color: 0x8d9bb0, size: 2.0, sizeAttenuation: false, transparent: true, opacity: 0.55, depthWrite: false });
  scene.add(new THREE.Points(g, m));
}

// ================= shots, cameras, scans =================
const shotAt = t => SH.find(s => t >= s.t0 && t < s.t1) || SH[SH.length - 1];
function camSpec(t) {
  const s = shotAt(t), u = seg(t, s.t0, s.t1);
  switch (s.id) {
    case 'A': return { pos: V3(lerp(-90, -40, u), lerp(46, 40, u), lerp(310, 220, u)), look: V3(lerp(40, 60, u), -12, -140), fov: 52 };
    case 'B': { const k = eio(seg(t, K.L5 - .2, K.L6 - .3)); return { pos: V3(lerp(900, 120, k), lerp(2300, 330, k), lerp(1500, 260, k)), look: V3(lerp(-40, 0, k), 0, lerp(-200, 0, k)), fov: 48 }; }
    case 'C': return { pos: V3(lerp(-58, -44, u), lerp(9, 7, u), lerp(52, 40, u)), look: V3(4, 2.5, 0), fov: 50 };
    case 'D': { const k = eio(u); return { pos: V3(lerp(-12, -18, k), lerp(24, 30, k), lerp(46, 52, k)), look: V3(PIT.x - 2, -5, PIT.z - 2), fov: 52 }; }
    default: { const k = eio(seg(t, s.t0, s.t0 + 6)); return { pos: V3(lerp(-30, -900, k), lerp(26, 1300, k), lerp(70, 1700, k)), look: V3(0, lerp(0, -40, k), 0), fov: 50 }; }
  }
}
// scan front position: a steady drift plus an ease-out push on every beat
const surge = (t, t0, s0, v) => { const x = Math.max(0, t - t0) / BEAT; return s0 + v * BEAT * (0.45 * x + 0.55 * (Math.floor(x) + eo(x - Math.floor(x)))); };
function scanState(t) {
  const s = shotAt(t), D = new THREE.Vector2(1, 0);
  let S = -1e6, SP = -1e6, BI = 1, PA = 0, PRr = 0, tel = [FORT.x, FORT.z];
  if (s.id === 'A') { D.set(1, -0.35).normalize(); S = surge(t, s.t0 + .2, -420, 95); }
  if (s.id === 'B') {
    D.set(0.52, 0.86).normalize();                                            // the swath runs down the frame, toward the camera
    if (t < K.L4 - .1) { S = surge(t, s.t0 + .3, -3400, 430); BI = 0.8; }      // first pass: the sand only
    else { SP = 2500; S = surge(t, K.L4 - .1, -3200, 760); }                  // second pass with the optical images: the tracks
    if (t > K.L5) { PA = Math.min(1, (t - K.L5) * 2) * (1 - seg(t, K.L6 - .6, K.L6 - .2)); PRr = (t - K.L5) * 320; }
  }
  if (s.id === 'C') { D.set(1, 0.2).normalize(); S = surge(t, s.t0 + .1, -90, 30); }
  if (s.id === 'D') {
    D.set(1, 0.2).normalize(); SP = 400; S = 400; BI = 0; tel = [PIT.x, PIT.z];
    const tp = [s.t0 + .25, K.fall + .05, K.L8 + .3];                          // pings: arrival, the collapse, "masih teori"
    for (const p of tp) if (t > p) { PRr = (t - p) * 70; PA = Math.exp(-(t - p) * 0.9); }
  }
  if (s.id === 'E') { D.set(1, 0.2).normalize(); SP = 4000; S = 4000; BI = 0; const p = s.t0 + .6; if (t > p) { PRr = (t - p) * 420; PA = Math.exp(-(t - p) * 0.35); } }
  return { S, SP, D, BI, PA, PRr, tel };
}

// ================= overlay =================
let ov, g2;
const SANS = '"Plex", sans-serif', MONO = '"JBM", monospace';
const C = { hi: [238, 242, 246], mid: [196, 206, 216], lo: [150, 162, 176], echo: [190, 220, 255], warm: [242, 196, 141] };
const rgba = (c, a) => `rgba(${c[0]},${c[1]},${c[2]},${clamp(a).toFixed(3)})`;
const proj = v => { const p = v.clone().project(camera); return [(p.x + 1) / 2 * W, (1 - p.y) / 2 * H, p.z]; };
function spaced(txt, x, y, sp) { for (const ch of txt) { g2.fillText(ch, x, y); x += g2.measureText(ch).width + sp; } return x; }
function spacedW(txt, sp) { let w = 0; for (const ch of txt) w += g2.measureText(ch).width + sp; return w - sp; }
function quiet(x, y, w, h, a = 0.8) {
  if (a <= 0) return;
  const cx = x + w / 2, cy = y + h / 2; g2.save(); g2.translate(cx, cy); g2.scale(w * 0.62, h * 0.75);
  const gr = g2.createRadialGradient(0, 0, 0, 0, 0, 1); gr.addColorStop(0, `rgba(0,0,0,${a.toFixed(3)})`); gr.addColorStop(0.6, `rgba(0,0,0,${(a * 0.8).toFixed(3)})`); gr.addColorStop(1, 'rgba(0,0,0,0)');
  g2.fillStyle = gr; g2.beginPath(); g2.arc(0, 0, 1, 0, Math.PI * 2); g2.fill(); g2.restore();
}
// text written by a scanning bar: the clip grows left → right with a bright 1 px edge leading
function scanWrite(txt, x, y, font, sp, col, a, k, edgeH) {
  if (k <= 0) return 0;
  g2.font = font; const w = spacedW(txt, sp);
  const xe = x - 4 + (w + 8) * eo(clamp(k));
  g2.save(); g2.beginPath(); g2.rect(x - 6, y - edgeH * 1.1, xe - x + 6, edgeH * 1.6); g2.clip();
  g2.fillStyle = rgba(col, a); spaced(txt, x, y, sp); g2.restore();
  if (k < 1) { const ea = Math.sin(Math.PI * clamp(k)) * 0.9; g2.fillStyle = rgba([235, 245, 255], ea * Math.min(1, a * 1.3)); g2.fillRect(xe, y - edgeH * 1.05, 1.5, edgeH * 1.45); }
  return w;
}
let TEXTS_NOW = [];
// a block of lines: written on by the scan bar, held, then gone
function block(id, t, t0, t1, x, y, lines, { out = 0.25 } = {}) {
  if (t < t0 || t > t1 + out) return;
  const a = 1 - seg(t, t1, t1 + out);
  let yy = y, maxw = 0;
  lines.forEach((L, i) => {
    const d0 = t0 + (L.delay ?? i * 0.2), k = seg(t, d0, d0 + (L.dur ?? 0.5));
    yy += L.dy ?? 0;
    const w = scanWrite(L.text, x, yy, L.font, L.sp ?? 1.6, L.col ?? C.mid, (L.a ?? 0.92) * a, k, L.eh ?? 24);
    maxw = Math.max(maxw, w);
    if (k >= 1 && a >= 1) TEXTS_NOW.push({ id: `${id}-${i}`, text: L.text, x0: x, y0: yy - (L.eh ?? 24), x1: x + w, y1: yy + 8 });
  });
}
const mono = (px, w = 300) => `${w} ${px}px ${MONO}`, sans = (px, w = 200) => `${w} ${px}px ${SANS}`;
// a leader from a label to a point in the world
function leader(t, t0, p, x, y, a, col = C.echo) {
  const [px, py, pz] = proj(p); if (pz > 1) return;
  const k = eo(seg(t, t0, t0 + 0.5)); if (k <= 0) return;
  g2.strokeStyle = rgba(col, 0.75 * a); g2.lineWidth = 1.5; g2.beginPath(); g2.moveTo(x, y); g2.lineTo(lerp(x, px, k), lerp(y, py, k)); g2.stroke();
  if (k >= 1) { g2.beginPath(); g2.arc(px, py, 5, 0, Math.PI * 2); g2.stroke(); }
}
function tag(txt, x, y, a, col) {   // a small boxed reading: FAKTA / MITOS / TEORI
  g2.font = mono(26, 500); const w = spacedW(txt, 3) + 26;
  g2.strokeStyle = rgba(col, a); g2.lineWidth = 1.5; g2.strokeRect(x, y - 30, w, 42);
  g2.fillStyle = rgba(col, a); spaced(txt, x + 13, y, 3);
}

// ---------- karaoke captions (≤ 3 words, the word being spoken warm) ----------
const CHUNKS = [];
function buildChunks(WORDS) {
  for (const [id] of LINES) {
    const ws = (WORDS[id] || []).map(([w, a, b]) => ({ w: w.replace(/[“”"]/g, ''), t0: K[id] + a, t1: K[id] + b }));
    let cur = []; const flush = () => { if (cur.length) CHUNKS.push({ words: cur, t0: cur[0].t0 - .05, t1: cur[cur.length - 1].t1 + .12 }); cur = []; };
    ws.forEach((w, i) => { cur.push(w); if (cur.length >= 3 || /[.,!?…:]$/.test(w.w) || i === ws.length - 1) flush(); });
  }
  for (let i = 0; i < CHUNKS.length - 1; i++) if (CHUNKS[i + 1].t0 - CHUNKS[i].t1 < .45) CHUNKS[i].t1 = CHUNKS[i + 1].t0;
}
const CAP = { y: 1530, size: 60 };
function karaoke(t) {
  const c = CHUNKS.find(c => t >= c.t0 && t < c.t1); if (!c) return;
  g2.save(); g2.font = sans(CAP.size, 600); g2.textBaseline = 'middle';
  const sp = g2.measureText(' ').width, ws = c.words.map(w => ({ ...w, wd: g2.measureText(w.w).width }));
  const tw = ws.reduce((a, w) => a + w.wd, 0) + sp * (ws.length - 1);
  quiet(W / 2 - tw / 2 - 60, CAP.y - 60, tw + 120, 120, 0.7);
  let x = W / 2 - tw / 2;
  for (const w of ws) { g2.fillStyle = t >= w.t0 - .03 && t < w.t1 + .25 ? rgba(C.warm, 1) : rgba(C.hi, 0.97); g2.fillText(w.w, x, CAP.y); x += w.wd + sp; }
  g2.restore();
}

function overlay(t) {
  g2.setTransform(1, 0, 0, 1, 0, 0); g2.clearRect(0, 0, W, H); TEXTS_NOW = [];
  const s = shotAt(t);
  if (s.id === 'A') {
    quiet(40, 200, 760, 280, 0.6);
    block('title', t, K.L1 + .5, s.t1 - .3, 80, 360, [
      { text: 'Ubar', font: sans(150, 200), col: C.hi, sp: 2, eh: 120, dur: .7 },
      { text: 'KOTA YANG HILANG · OMAN', font: mono(28), col: C.mid, dy: 70, sp: 3, delay: .5 }]);
    const a = 1 - seg(t, s.t1 - .3, s.t1);
    if (t > K.L2 + .9) {
      block('legend', t, K.L2 + .9, s.t1 - .3, 80, 1180, [
        { text: 'LEGENDA', font: mono(26), col: C.lo, sp: 3 },
        { text: 'ditelan pasir?', font: sans(64, 300), col: C.hi, dy: 74, eh: 60, sp: 1 }]);
      if (t > K.L2 + 1.6) tag('MITOS', 80, 1340, a * seg(t, K.L2 + 1.6, K.L2 + 1.9), C.warm);
    }
  }
  if (s.id === 'B') {
    // the shuttle's ground track across the top of the frame, and its reading
    const k = seg(t, s.t0 + .2, K.L4 - .2);
    const ax = -40, ay = 330, bx = W + 40, by = 250, x = lerp(ax, bx, k), y = lerp(ay, by, k);
    const a = 1 - seg(t, K.L5 - .2, K.L5 + .2);
    if (k > 0 && a > 0) {
      g2.strokeStyle = rgba(C.echo, 0.55 * a); g2.lineWidth = 1.5; g2.setLineDash([10, 8]); g2.beginPath(); g2.moveTo(ax, ay); g2.lineTo(x, y); g2.stroke(); g2.setLineDash([]);
      g2.fillStyle = rgba(C.hi, a); g2.beginPath(); g2.moveTo(x + 16, y - 1.5); g2.lineTo(x - 10, y - 9); g2.lineTo(x - 6, y + 6); g2.closePath(); g2.fill();
      // its radar beam fanning down to the swath
      g2.fillStyle = rgba(C.echo, 0.03 * a); g2.beginPath(); g2.moveTo(x, y); g2.lineTo(x - 90, H * 0.55); g2.lineTo(x + 90, H * 0.55); g2.closePath(); g2.fill();
    }
    quiet(40, 120, 760, 220, 0.5 * a);
    block('orbit', t, s.t0 + .5, K.L5 - .2, 80, 200, [
      { text: '1984', font: sans(96, 200), col: C.hi, eh: 80, sp: 2 },
      { text: 'CHALLENGER · RADAR SIR-B', font: mono(28), col: C.mid, dy: 52, sp: 3, delay: .4 }]);
    // the tracks, once the second pass has found them
    if (t > K.L4 + 1.2 && t < K.L5 + .2) {
      const trk = TRACKS[3][34], a2 = 1 - seg(t, K.L5 - .1, K.L5 + .2);
      quiet(40, 1120, 760, 200, 0.6 * a2);
      block('tracks', t, K.L4 + 1.2, K.L5 - .1, 80, 1200, [
        { text: 'JEJAK KAFILAH', font: mono(34, 500), col: C.warm, sp: 4, eh: 30 },
        { text: 'tak tampak dari darat', font: sans(46, 300), col: C.hi, dy: 62, eh: 44, sp: 1 }]);
      leader(t, K.L4 + 1.5, trk, 400, 1210, a2, C.warm);
    }
    if (t > K.L5 + .3) {
      const p = proj(V3(FORT.x, 0, FORT.z)), a3 = 1 - seg(t, s.t1 - .3, s.t1);
      block('shisr', t, K.L5 + .5, s.t1 - .3, 80, 1180, [
        { text: 'SHISR', font: sans(88, 200), col: C.warm, eh: 72, sp: 6 },
        { text: 'DHOFAR, OMAN · SEMUA JEJAK BERTEMU', font: mono(26), col: C.mid, dy: 56, sp: 2, delay: .35 }]);
      leader(t, K.L5 + .8, V3(FORT.x, 0, FORT.z), 300, 1100, a3, C.warm);
      void p;
    }
  }
  if (s.id === 'C') {
    quiet(40, 140, 700, 240, 0.6);
    block('dig', t, K.L6 + .4, s.t1 - .25, 80, 270, [
      { text: '1992', font: sans(120, 200), col: C.hi, eh: 100, sp: 2 },
      { text: 'PENGGALIAN DI SHISR', font: mono(28), col: C.mid, dy: 58, sp: 3, delay: .4 }]);
    if (t > K.L6 + 2.2) {
      block('fort', t, K.L6 + 2.2, s.t1 - .25, 80, 1220, [{ text: 'REruntuhan benteng'.toUpperCase(), font: mono(30, 500), col: C.hi, sp: 3, eh: 28 }]);
      leader(t, K.L6 + 2.4, V3(-8, 3.5, 12), 330, 1240, 1 - seg(t, s.t1 - .25, s.t1));
      tag('FAKTA', 80, 1310, seg(t, K.L6 + 2.6, K.L6 + 2.9) * (1 - seg(t, s.t1 - .25, s.t1)), C.echo);
    }
  }
  if (s.id === 'D') {
    const a = 1 - seg(t, s.t1 - .25, s.t1);
    block('cave', t, K.L7 + .5, K.L8 - .1, 80, 300, [
      { text: 'GUA KAPUR', font: mono(34, 500), col: C.hi, sp: 4, eh: 30 },
      { text: 'di bawah benteng', font: sans(46, 300), col: C.mid, dy: 60, eh: 44, sp: 1 }]);
    if (t > K.L7 + .8 && t < K.L8) leader(t, K.L7 + .8, V3(CAVE.x - 8, CAVE.y - 4, CAVE.z + 6), 420, 310, 1 - seg(t, K.L8 - .3, K.L8));
    if (t > K.fall + .3) {
      block('fall', t, K.fall + .3, s.t1 - .25, 80, 1200, [{ text: 'SEBAGIAN BESAR TEMBOK AMBRUK', font: mono(28, 500), col: C.hi, sp: 2.5, eh: 26 }]);
      if (t > K.fall + .7) tag('FAKTA', 80, 1270, seg(t, K.fall + .7, K.fall + 1) * a, C.echo);
    }
    if (t > K.L8 + .2) {
      quiet(40, 210, 820, 260, 0.6 * a);
      block('why', t, K.L8 + 1.0, s.t1 - .25, 80, 330, [
        { text: 'ditelan tanahnya sendiri', font: sans(56, 300), col: C.hi, eh: 52, sp: 1 },
        { text: 'KAPAN & KENAPA', font: mono(28), col: C.lo, dy: 64, sp: 3, delay: .5 }]);
      if (t > K.L8 + 2.2) tag('TEORI', 80, 470, seg(t, K.L8 + 2.2, K.L8 + 2.5) * a, C.warm);
    }
  }
  if (s.id === 'E') {
    const endT = K.L9 + DURS.L9 + .4;
    if (t < endT) {
      quiet(40, 1080, 900, 340, 0.6);
      block('q', t, K.L9 + .3, endT - .2, 80, 1230, [
        { text: 'Ubar?', font: sans(140, 200), col: C.warm, eh: 112, sp: 2 },
        { text: 'KOTANYA, ATAU POS KAFILAH?', font: mono(28), col: C.mid, dy: 70, sp: 3, delay: .6 },
        { text: 'PARA AHLI BELUM SEPAKAT', font: mono(28), col: C.lo, dy: 46, sp: 3, delay: 2.2 }]);
    } else {
      quiet(140, 760, 800, 340, 0.75);
      block('end', t, endT + .1, DUR + 1, 180, 900, [
        { text: 'Zaa History', font: sans(92, 200), col: C.hi, eh: 76, sp: 2 },
        { text: 'SUMBER: NASA/JPL · J. ZARINS', font: mono(24), col: C.lo, dy: 64, sp: 2, delay: .5 }]);
    }
  }
  karaoke(t);
}

// ================= render =================
export function render(t) {
  const st = scanState(t);
  U.S.value = st.S; U.SP.value = st.SP; U.D.value.copy(st.D); U.BI.value = st.BI; U.PA.value = st.PA; U.PR_.value = st.PRr; U.tel.value.set(st.tel[0], st.tel[1]);
  const s = shotAt(t);
  U.GLS.value = s.id === 'B' ? 7 : s.id === 'E' ? 4 : s.id === 'A' ? 2.2 : 1;
  U.TRK.value = s.id === 'B' ? (t > K.L4 - .1 ? 1 : 0) : s.id === 'E' ? 0.9 : 0;
  U.FORTA.value = s.id === 'A' || s.id === 'B' ? 0 : 1; fort.visible = U.FORTA.value > 0;
  U.RL.value = s.id === 'C' ? seg(t, s.t0 + 1.2, s.t0 + 2.5) : s.id === 'D' || s.id === 'E' ? 1 : 0;
  U.CAV.value = s.id === 'D' ? ss(seg(t, s.t0 + .2, s.t0 + 1.2)) * (1 - 0.6 * seg(t, K.L8 + 2, K.L8 + 3)) : 0;
  // the falling side and its after-images
  const fp = fallPose(t); applyFall(fall, fp);
  GHOSTS.forEach((g, i) => {
    const tt = t - (i + 1) * 0.09, moving = t > K.fall && t < K.fall + 2.2;
    g.visible = moving && s.id === 'D'; if (!g.visible) return;
    applyFall(g, fallPose(tt)); g.children.forEach(l => { l.material.uniforms.gA.value = 0.32 * (1 - i / 4) * (1 - seg(t, K.fall + 1.5, K.fall + 2.2)); });
  });
  const c = camSpec(t);
  if (s.id === 'D' && t > K.fall) { const k = Math.exp(-(t - K.fall) * 2.2) * seg(t, K.fall, K.fall + .05); c.pos.x += Math.sin(t * 53) * 0.35 * k; c.pos.y += Math.sin(t * 71 + 1) * 0.3 * k; }   // the ground shakes once
  camera.fov = c.fov; camera.position.copy(c.pos); camera.lookAt(c.look); camera.updateProjectionMatrix(); camera.updateMatrixWorld();
  U.camPos.value.copy(camera.position);
  grade.uniforms.fade.value = Math.min(seg(t, 0, .5), 1 - seg(t, DUR - .4, DUR));
  composer.render();
  overlay(t);
}
export function TEXTS(t) { render(t); return TEXTS_NOW; }

// ================= events for the mix =================
export const EV = [];
function buildEvents() {
  const E = (t, type, o = {}) => EV.push({ t: +t.toFixed(3), type, ...o });
  for (const s of SH) E(s.t0, 'shot', { id: s.id });
  // a surge (air push) on every beat while a plane scan runs
  for (const s of SH) if (s.id === 'A' || s.id === 'B' || s.id === 'C') for (let t = s.t0 + .2; t < s.t1 - .1; t += BEAT) E(t, 'surge', { id: s.id });
  E(K.L4 - .1, 'swath'); E(K.L5, 'ping', { big: 1 });
  E(SH.find(s => s.id === 'D').t0 + .25, 'ping'); E(K.fall, 'collapse'); E(K.fall + .05, 'ping'); E(K.L8 + .3, 'ping');
  E(SH.find(s => s.id === 'E').t0 + .6, 'ping', { big: 1, last: 1 });
  E(K.L2 + 1.6, 'tag'); E(K.L6 + 2.6, 'tag'); E(K.fall + .7, 'tag'); E(K.L8 + 2.2, 'tag');
  E(K.L9 + DURS.L9 + .5, 'end');
  for (const [id] of LINES) E(K[id], 'vo', { id, d: DURS[id] });
  EV.sort((a, b) => a.t - b.t);
}

// ================= assembly =================
export async function init() {
  const lj = await (await fetch('lines.json')).json();
  for (const it of lj.items) LINES.push([it.id, it.text]);
  let dj = {}; try { const r = await fetch('out/vo/dur.json'); if (r.ok) dj = await r.json(); } catch (e) { }
  for (const [id, text] of LINES) DURS[id] = dj[id] ?? +(text.length / 14).toFixed(2);       // no voice yet → reading-speed estimate
  let t = 1.4; for (const [id] of LINES) { t += GAP[id] ?? 0; K[id] = t; t += DURS[id]; }
  DUR = Math.round((t + 3.4) * 10) / 10;
  K.fall = K.L7 + DURS.L7 * 0.62;
  SH = [
    { id: 'A', t0: 0, t1: K.L3 - .25 },
    { id: 'B', t0: K.L3 - .25, t1: K.L6 - .3 },
    { id: 'C', t0: K.L6 - .3, t1: K.L7 - .3 },
    { id: 'D', t0: K.L7 - .3, t1: K.L9 - .35 },
    { id: 'E', t0: K.L9 - .35, t1: DUR + 1 },
  ];
  try { const r = await fetch('out/vo/words.json'); if (r.ok) buildChunks(await r.json()); } catch (e) { }

  renderer = new THREE.WebGLRenderer({ antialias: false, preserveDrawingBuffer: true });
  renderer.setPixelRatio(1); renderer.setSize(W, H);
  document.getElementById('stage').appendChild(renderer.domElement);
  camera = new THREE.PerspectiveCamera(50, W / H, 0.5, 40000);
  composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(W, H, { type: THREE.HalfFloatType, samples: 4 }));
  composer.addPass(new RenderPass(scene, camera));
  composer.addPass(new UnrealBloomPass(new THREE.Vector2(W, H), 0.55, 0.5, 0.6));
  grade = new ShaderPass({
    uniforms: { tDiffuse: { value: null }, fade: { value: 1 } },
    vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }`,
    fragmentShader: `varying vec2 vUv; uniform sampler2D tDiffuse; uniform float fade;
      float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
      void main(){ vec3 c = texture2D(tDiffuse, vUv).rgb;
        vec2 q = vUv - .5; q.y *= 0.6; c *= 1. - dot(q, q) * 1.1;
        c = c / (1. + c * 0.25); c *= fade;
        c += (h(gl_FragCoord.xy) - .5) * (1.0 / 255.);
        gl_FragColor = vec4(max(c, 0.), 1.); }`,
  });
  composer.addPass(grade);
  ov = document.getElementById('ov'); g2 = ov.getContext('2d');
  buildTerrain(); buildFort(); buildTracks(); buildCave(); buildStars();
  buildEvents();
}
