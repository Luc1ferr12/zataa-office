// Kenapa Cacing Naik Habis Hujan · Colored-Pencil Science Illustration (彩铅科普插画) — Cowo Bingung contoh, 1080×1920.
// Engine = the library's colored-pencil demo (styles/colored-pencil/demo/main.js): three.js builds the world, four G-buffer passes
// (albedo+id / light+depth+normal / hatch direction / anchor+reveal time) are re-drawn by a post shader as layered pencil hatching
// on paper tooth. Strokes are anchored (each shot keeps one camera orientation and only translates), things get "drawn in" over time.
// Ours: portrait frame, timeline from out/vo/dur.json (narration L1…L11), rain in cobalt pencil, a hero worm that crawls,
// a mole, and per-word captions (out/vo/words.json) on a paper slip. Story beats: lines.json.
import * as THREE from 'three';

const W = 1080, H = 1920, SS = 2, FPS = 24;  // post runs at 2x, then a 2x2 box downsample
const FOV = 50, HALF = FOV / 2 * Math.PI / 180;
const QS = new URLSearchParams(location.search);
const canvas = document.getElementById('gl');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, preserveDrawingBuffer: true });
renderer.setPixelRatio(1); renderer.setSize(W, H, false);
renderer.autoClear = false;

// ---------------------------------------------------------------- random & noise, geometry builder, materials (as the demo)
// ---------------------------------------------------------------- random & noise (JS)
function mulberry(a) { return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
const h2 = (x, y) => { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); };
function vn2(x, y) {
  const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  const a = h2(xi, yi), b = h2(xi + 1, yi), c = h2(xi, yi + 1), d = h2(xi + 1, yi + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
const fbm1 = (x, s = 0) => { let r = 0, a = 0.5, f = 1; for (let i = 0; i < 4; i++) { r += a * (vn2(x * f, s + i * 7.3) - 0.5); f *= 2.1; a *= 0.5; } return r; };
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const lerp = (a, b, t) => a + (b - a) * t;
const ss = t => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };

// ---------------------------------------------------------------- geometry builder
class Builder {
  constructor() { this.p = []; this.n = []; this.c = []; this.t = []; this.ao = []; this.r = []; this.i = []; this.rv = -100; }
  get vc() { return this.p.length / 3; }
  v(p, n, c, t, ao = 1, rv = this.rv) { this.p.push(p.x, p.y, p.z); this.n.push(n.x, n.y, n.z); this.c.push(c[0], c[1], c[2]); this.t.push(t.x, t.y, t.z); this.ao.push(ao); this.r.push(rv); }
  geo() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute('acol', new THREE.Float32BufferAttribute(this.c, 3));
    g.setAttribute('atan', new THREE.Float32BufferAttribute(this.t, 3));
    g.setAttribute('aao', new THREE.Float32BufferAttribute(this.ao, 1));
    g.setAttribute('arev', new THREE.Float32BufferAttribute(this.r, 1));
    g.setIndex(this.i);
    g.computeBoundingSphere();
    return g;
  }
}
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const UP = V(0, 1, 0);

// tube with per-point radius; rfn(i, angle) optional radius multiplier; cfn(i, k) colour
function tube(b, pts, rad, sides, cfn, rfn, aofn, rvfn) {
  const n = pts.length; if (n < 2) return;
  const base = b.vc;
  let T = pts[1].clone().sub(pts[0]).normalize();
  let N = Math.abs(T.y) < 0.9 ? V(0, 1, 0) : V(1, 0, 0);
  N.sub(T.clone().multiplyScalar(N.dot(T))).normalize();
  for (let i = 0; i < n; i++) {
    const a = pts[Math.max(0, i - 1)], c = pts[Math.min(n - 1, i + 1)];
    T = c.clone().sub(a).normalize();
    N.sub(T.clone().multiplyScalar(N.dot(T))).normalize();
    const B = T.clone().cross(N);
    for (let k = 0; k < sides; k++) {
      const ang = k / sides * Math.PI * 2;
      const d = N.clone().multiplyScalar(Math.cos(ang)).add(B.clone().multiplyScalar(Math.sin(ang)));
      const r = rad[i] * (rfn ? rfn(i, ang, d) : 1);
      b.v(pts[i].clone().add(d.clone().multiplyScalar(r)), d, cfn(i, k, d), T, aofn ? aofn(i, d) : 1, rvfn ? rvfn(i) : b.rv);
    }
  }
  for (let i = 0; i < n - 1; i++) for (let k = 0; k < sides; k++) {
    const k2 = (k + 1) % sides, a = base + i * sides + k, b1 = base + i * sides + k2, c = a + sides, d = b1 + sides;
    b.i.push(a, b1, c, b1, d, c);
  }
}
// append a three geometry with matrix + colour (fn of world pos & normal)
function append(b, geo, m, cfn, tan = UP, aofn) {
  const g = geo.index ? geo.toNonIndexed() : geo;
  const pa = g.attributes.position, na = g.attributes.normal;
  const nm = new THREE.Matrix3().getNormalMatrix(m);
  const base = b.vc;
  for (let i = 0; i < pa.count; i++) {
    const p = V(pa.getX(i), pa.getY(i), pa.getZ(i)).applyMatrix4(m);
    const n = V(na.getX(i), na.getY(i), na.getZ(i)).applyMatrix3(nm).normalize();
    b.v(p, n, cfn(p, n), tan, aofn ? aofn(p, n) : 1);
    b.i.push(base + i);
  }
}
function chaikin(pts, rad, it = 1) {
  for (let r = 0; r < it; r++) {
    const P = [pts[0]], R = [rad[0]];
    for (let i = 0; i < pts.length - 1; i++) {
      P.push(pts[i].clone().lerp(pts[i + 1], 0.25), pts[i].clone().lerp(pts[i + 1], 0.75));
      R.push(lerp(rad[i], rad[i + 1], 0.25), lerp(rad[i], rad[i + 1], 0.75));
    }
    P.push(pts[pts.length - 1]); R.push(rad[rad.length - 1]);
    pts = P; rad = R;
  }
  return [pts, rad];
}

// ---------------------------------------------------------------- materials
const SHARED = { uPass: { value: 0 }, uTime: { value: 0 }, uWindT: { value: 0 }, uRefVP: { value: new THREE.Matrix4() }, uOut: { value: new THREE.Vector2(W, H) } };
const VS = /* glsl */`
attribute vec3 acol; attribute vec3 atan; attribute float aao; attribute float arev;
uniform float uWind, uWindT;
varying vec3 vN, vW, vC, vT; varying float vZ, vAO, vRev;
void main(){
  vec4 wp = modelMatrix*vec4(position,1.0);
  if(uWind > 0.5 && wp.z > -9.0 && wp.y > 0.0){   // grass and flowers lean in the wind (time stepped at 12 drawings a second)
    float g = 0.7*sin(uWindT*1.7 + wp.x*0.9 + wp.z*0.6) + 0.3*sin(uWindT*2.9 + wp.x*2.3 - wp.z*1.1);
    wp.x += 0.10*wp.y*wp.y*(0.35 + g);
  }
  vW = wp.xyz; vN = normalize(mat3(modelMatrix)*normal); vC = acol; vT = normalize(mat3(modelMatrix)*atan); vAO = aao; vRev = arev;
  vec4 mv = viewMatrix*wp; vZ = -mv.z;
  gl_Position = projectionMatrix*mv;
}`;
const FS = /* glsl */`
uniform mat4 projectionMatrix;
uniform float uTip, uPass, uId, uKind, uDirMode, uAngle, uOutline, uDens, uAspect, uTime, uDisc, uRevMode, uRevT, uRevD;
uniform vec3 uColor; uniform mat4 uRefVP; uniform vec2 uOut;
varying vec3 vN, vW, vC, vT; varying float vZ, vAO, vRev;
float h31(vec3 p){ p = fract(p*0.3183099+0.1); p *= 17.0; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
float vn3(vec3 x){ vec3 i=floor(x), f=fract(x); f=f*f*(3.0-2.0*f);
  return mix(mix(mix(h31(i),h31(i+vec3(1,0,0)),f.x), mix(h31(i+vec3(0,1,0)),h31(i+vec3(1,1,0)),f.x),f.y),
             mix(mix(h31(i+vec3(0,0,1)),h31(i+vec3(1,0,1)),f.x), mix(h31(i+vec3(0,1,1)),h31(i+vec3(1,1,1)),f.x),f.y), f.z); }
float fbm3(vec3 p){ float s=0.0, a=0.5; for(int i=0;i<4;i++){ s+=a*vn3(p); p=p*2.03+vec3(1.7,9.2,3.1); a*=0.5; } return s; }
vec2 vor3(vec3 p){ vec3 i=floor(p), f=fract(p); float d1=9.0, d2=9.0; float id=0.0;
  for(int z=-1;z<=1;z++) for(int y=-1;y<=1;y++) for(int x=-1;x<=1;x++){
    vec3 g=vec3(x,y,z); vec3 o=vec3(h31(i+g), h31(i+g+11.3), h31(i+g+27.1));
    float d=length(g+o-f); if(d<d1){ d2=d1; d1=d; id=h31(i+g+5.7);} else if(d<d2) d2=d; }
  return vec2(d2-d1, id); }
vec3 albedo(){
  vec3 c = uColor*vC;
  if(uKind==1.0){            // soil: clods, grit, faint banding
    float n = fbm3(vW*vec3(2.2,3.5,2.2));
    c *= 0.78+0.44*n;
    // round grains (sand, dark crumbs, grey grit) on the cut face
    for(int k=0;k<2;k++){
      float sc = k==0 ? 26.0 : 11.0;
      vec2 q = vW.xy*sc + vec2(vW.z*7.0, float(k)*17.0);
      vec2 ci = floor(q), cf = fract(q);
      float hh = h31(vec3(ci, float(k)*3.1));
      vec2 o = 0.32 + 0.36*vec2(h31(vec3(ci,5.0+float(k))), h31(vec3(ci,9.0+float(k))));
      float rr = (0.10 + 0.17*h31(vec3(ci,13.0)))*(k==0?1.0:0.8);
      vec2 dd = (cf - o)*vec2(1.0, 1.25);
      float m = 1.0 - smoothstep(rr*0.75, rr, length(dd));
      if(k==0){ if(hh>0.90) c = mix(c, vec3(0.86,0.72,0.50), 0.75*m); else if(hh<0.08) c = mix(c, c*0.5, m); }
      else if(hh>0.93) c = mix(c, vec3(0.64,0.62,0.60), 0.8*m);
    }
    c *= 0.92+0.08*sin(vW.y*26.0+n*7.0);
  } else if(uKind==2.0){     // bark ridges + moss
    float s = fbm3(vec3(vW.x*7.0, vW.y*0.9, vW.z*7.0));
    c *= 0.72+0.56*s;
    float m = fbm3(vW*2.6+4.0);
    if(m>0.56 && vW.y<1.4) c = mix(c, vec3(0.46,0.56,0.22), smoothstep(0.56,0.64,m)*0.8);
  } else if(uKind==3.0){     // foliage: leaf cells
    vec2 v = vor3(vW*6.5);
    c *= 0.78+0.42*v.y;
    c = mix(c, c*vec3(1.15,1.12,0.7), step(0.82, v.y)*0.6);
    c *= mix(0.62, 1.0, smoothstep(0.02, 0.14, v.x));
  } else if(uKind==4.0){     // ground surface
    c *= 0.82+0.36*fbm3(vW*vec3(1.4,1.0,2.5));
  } else if(uKind==5.0){     // stone: mottling + speckle
    c *= 0.85+0.3*fbm3(vW*9.0);
    if(h31(floor(vW*60.0))>0.94) c*=0.75;
  }
  return clamp(c, 0.0, 1.0);
}
float revealTime(){
  if(uRevMode < 0.5) return vRev;
  // a sweep across the cut face, left to right, with a ragged front
  float x = clamp((vW.x + 6.0)/14.0, 0.0, 1.0);
  return uRevT + uRevD*x + 0.10*(fbm3(vec3(vW.x*1.3, vW.y*2.0, 0.0)) - 0.5);
}
void main(){
  vec3 N = normalize(vN); if(!gl_FrontFacing) N = -N;
  vec3 vn = normalize((viewMatrix*vec4(N,0.0)).xyz);
  float rt = revealTime() + uTip*length(vn.xy);    // uTip: the middle of a root leads its edges → a rounded growing tip
  if(uDisc > 0.5 && uTime < rt) discard;          // not drawn yet: leave what is behind
  if(uPass > 2.5){                                 // pass 3: anchor (reference-camera pixel) + reveal time
    vec4 c = uRefVP*vec4(vW,1.0);
    vec2 px = (c.xy/c.w*0.5 + 0.5)*uOut;
    gl_FragColor = vec4(px, rt, 1.0); return;
  }
  if(uPass < 0.5){ gl_FragColor = vec4(albedo(), uId/255.0); return; }
  if(uPass < 1.5){
    vec3 L = normalize(vec3(-0.5,0.78,0.45));
    float d = dot(N,L);
    float l = 0.30 + 0.12*N.y + 0.66*smoothstep(-0.15, 0.85, d);
    if(uKind==3.0) l *= mix(0.62, 1.0, smoothstep(1.3, 3.4, vW.y));
    if(uKind==6.0) l = 1.0;           // mycelium: never shaded
    l *= vAO;
    gl_FragColor = vec4(clamp(l,0.0,1.0), vZ, vn.xy*0.5+0.5); return;
  }
  // pass 2: hatch direction (doubled angle), outline weight, density
  vec2 fx = vec2(cos(2.0*uAngle), sin(2.0*uAngle));
  vec2 dv = fx;
  if(uDirMode > 0.5 && uDirMode < 1.5){
    vec4 a = projectionMatrix*viewMatrix*vec4(vW,1.0);
    vec4 b = projectionMatrix*viewMatrix*vec4(vW+vT*0.05,1.0);
    vec2 s = (b.xy/b.w - a.xy/a.w)*vec2(uAspect,1.0);
    if(length(s) > 1e-6){ float an = atan(s.y, s.x); dv = vec2(cos(2.0*an), sin(2.0*an)); }
  } else if(uDirMode > 1.5){
    float k = clamp(length(vn.xy)*1.3, 0.0, 1.0);
    float an = atan(vn.y, vn.x) + 1.5708;
    dv = normalize(mix(fx, vec2(cos(2.0*an), sin(2.0*an)), k*0.75) + 1e-4);
  }
  gl_FragColor = vec4(dv*0.5+0.5, uOutline, uDens);
}`;
function mat({ id, kind = 0, color = [1, 1, 1], dir = 0, angle = 0.8, outline = 1, dens = 1, side = THREE.FrontSide, disc = 0, wind = 0, rev = null, tip = 0 }) {
  return new THREE.ShaderMaterial({
    vertexShader: VS, fragmentShader: FS, side,
    uniforms: {
      uPass: SHARED.uPass, uTime: SHARED.uTime, uWindT: SHARED.uWindT, uRefVP: SHARED.uRefVP, uOut: SHARED.uOut,
      uDisc: { value: disc }, uWind: { value: wind }, uTip: { value: tip },
      uRevMode: { value: rev ? 1 : 0 }, uRevT: { value: rev ? rev[0] : 0 }, uRevD: { value: rev ? rev[1] : 0 },
      uId: { value: id }, uKind: { value: kind }, uDirMode: { value: dir },
      uAngle: { value: angle }, uOutline: { value: outline }, uDens: { value: dens },
      uAspect: { value: W / H }, uColor: { value: new THREE.Color(...color) },
    },
  });
}
const scene = new THREE.Scene();
const add = (geo, m) => { const o = new THREE.Mesh(geo, m); o.frustumCulled = false; scene.add(o); return o; };

// ids: 0 sky · 1 hills · 2 ground · 3 grass · 6 litter strip · 7 topsoil · 8 subsoil · 9 weathered · 10 bedrock matrix
//      12 worms in the cut face · 13 stones · 16 mole · 19 far trees · 20 burrows · 21 fine roots · 22 hero worm · 24 worms on the ground

// ================================================================ the film's timeline: narration starts come from out/vo/dur.json
let LINES = [];                              // [{id, text}] from lines.json
const GAP = { L2: .45, L3: .3, L4: .6, L5: .7, L6: .45, L7: .9, L8: .7, L9: .7, L10: .35, L11: .6 };
const K = {}, DURS = {}; let DUR = 50, TL = {};
function timeline() {
  let t = .6; for (const { id } of LINES) { t += GAP[id] ?? 0; K[id] = t; t += DURS[id]; }
  DUR = Math.round((t + 3.6) * 10) / 10;
  TL = {
    cut1: K.L2 - .12,                              // hook (a worm on the wet ground, from above) → the meadow from the side
    x1: K.L3 + .05, x2: K.L4 + DURS.L4 * .5,       // red crosses through the two wrong guesses
    sink: [K.L3 - .2, K.L3 + 1.4], flood: K.L3 + DURS.L3 * .4,
    descend: [K.L5 - .1, K.L6 + .3],               // crane down the cut face
    circle: K.L7 - .8, pop: K.L7 - .25, popEnd: K.L7 + .9,
    shake: K.L7 + .35, mole: K.L7 + DURS.L7 * .42,
    crawl: [K.L8 - .3, K.L9 - .3],                 // the hero worm climbs its burrow and sets off over the wet ground
    cut5: K.L9 - .2, many: K.L9 + .1, q: K.L9 + 1.1, no: K.L10 + .1,
    title: K.L11 + .2, end: DUR,
  };
}

// ---------------------------------------------------------------- soil block (as the demo), coloured in at our own times
const TOP = -0.006, X0 = -20, X1 = 20, ZB = -7;
const bLit = x => -0.16 + 0.03 * fbm1(x * 1.3, 2);
const bTop = x => -1.5 + 0.24 * fbm1(x * 0.42, 5) + 0.05 * fbm1(x * 3, 6);
const bSub = x => -3.25 + 0.3 * fbm1(x * 0.35, 9) + 0.06 * fbm1(x * 2.5, 10);
const bWea = x => -4.02 + 0.2 * fbm1(x * 0.5, 13);
let REV = {};
const sweepX = x => clamp((x + 2) / 6, 0, 1);  // the pencil sweeps left → right over the part of the face we see
function soilRev(x, y) {
  const r = y > bLit(x) ? REV.lit : y > bTop(x) ? REV.top : y > bSub(x) ? REV.sub : y > bWea(x) ? REV.wea : REV.bed;
  return r[0] + r[1] * sweepX(x);
}
function layer(upper, lower, id, color, rev) {
  const sh = new THREE.Shape();
  const N = 320;
  for (let i = 0; i <= N; i++) { const x = lerp(X0, X1, i / N); i ? sh.lineTo(x, upper(x)) : sh.moveTo(x, upper(x)); }
  for (let i = N; i >= 0; i--) { const x = lerp(X0, X1, i / N); sh.lineTo(x, lower(x)); }
  const g = new THREE.ExtrudeGeometry(sh, { depth: -ZB, bevelEnabled: false, steps: 1, curveSegments: 1 });
  g.translate(0, 0, ZB);
  const b = new Builder();
  append(b, g, new THREE.Matrix4(), () => [1, 1, 1], V(1, 0, 0));
  // the shader sweeps x over −6..8; rescaled so the sweep runs over x −2..4 (the narrow portrait frame) in rev[1] seconds
  add(b.geo(), mat({ id, kind: 1, color, dir: 0, angle: 0.62 + id * 0.11, outline: 0.55, dens: 1.0, rev: [rev[0] - rev[1] * 4 / 6, rev[1] * 14 / 6] }));
}

// the hero worm's burrow: up the cut face, over the edge, then along the wet ground at the front (arc-length parametrised)
const BUR = [[-0.05, -1.76, .3], [0.32, -1.73, .3], [0.52, -1.55, .3], [0.6, -1.1, .3], [0.64, -0.55, .3], [0.66, -0.12, .3], [0.69, 0.03, .12],
  [0.8, 0.045, -0.08], [1.3, 0.045, -0.1], [2.2, 0.045, -0.12], [3.3, 0.045, -0.1], [4.2, 0.045, -0.12]];
let BP = [], BL = [], UNDER = 0;
function burrowInit() {
  const raw = BUR.map(a => V(...a)); const P = [];
  for (let i = 0; i < raw.length - 1; i++) for (let k = 0; k < 24; k++) P.push(raw[i].clone().lerp(raw[i + 1], k / 24));
  P.push(raw[raw.length - 1]);
  BP = P; BL = [0]; for (let i = 1; i < P.length; i++) BL.push(BL[i - 1] + P[i].distanceTo(P[i - 1]));
  let i = 0; while (i < BP.length && BP[i].z > 0.2) i++; UNDER = BL[Math.max(0, i - 1)];
}
function burAt(s) {
  s = clamp(s, 0, BL[BL.length - 1]); let i = 1; while (i < BL.length - 1 && BL[i] < s) i++;
  const k = (s - BL[i - 1]) / Math.max(1e-6, BL[i] - BL[i - 1]); return BP[i - 1].clone().lerp(BP[i], k);
}
const WLEN = 0.78, WR = 0.05, S0 = 0.62;
function heroHead(t) {                        // arc position of the head: a slow start, then a steady crawl
  const s1 = BL[BL.length - 1] - 0.9;
  const k = clamp((t - TL.crawl[0]) / (TL.crawl[1] - TL.crawl[0]), 0, 1);
  return lerp(S0, s1, k * k * (3 - 2 * k) * 0.3 + k * 0.7);
}
let HERO;
function heroGeo(t) {
  const h = heroHead(t), n = 70, P = [], R = [];
  const moving = t > TL.crawl[0] && t < TL.crawl[1] + .3, step = Math.floor(t * 12) / 12;
  for (let i = 0; i <= n; i++) {
    const s = i / n, a = Math.max(0, h - WLEN * (1 - s));
    const p = burAt(a), q = burAt(a + 0.02), T = q.clone().sub(p).normalize();
    const N = Math.abs(T.y) > 0.7 ? V(1, 0, 0) : V(0, 1, 0);
    const wig = (moving ? 0.016 : 0.006) * Math.sin(s * 13 - step * 9);
    P.push(p.addScaledVector(N.sub(T.clone().multiplyScalar(N.dot(T))).normalize(), wig));
    const taper = Math.min(1, ss(s / 0.12) * 0.85 + 0.15) * Math.min(1, ss((1 - s) / 0.14) * 0.8 + 0.2);
    const squeeze = moving ? 1 + 0.12 * Math.sin(s * 8 - step * 11) : 1;
    R.push(WR * taper * squeeze * (1 + (Math.abs(s - 0.72) < 0.05 ? 0.14 : 0)));
  }
  const b = new Builder(); b.rv = -100;
  tube(b, P, R, 12, (i) => { const s = i / n, ring = Math.abs(Math.sin(s * n * 0.9 * Math.PI)), v = 0.86 + 0.14 * ring; return Math.abs(s - 0.72) < 0.05 ? [0.80 * v, 0.44 * v, 0.42 * v] : [0.89 * v, 0.58 * v, 0.55 * v]; });
  return b.geo();
}
const SURF = [];                     // worms lying on the wet ground: [x, z, angle, len, reveal]
const STATIC = [];                   // worms in the cut face: [x, y, len, ang, reveal]
const MOLE_P = V(-0.5, -1.12, 0.34);

function buildWorld() {
  REV = { lit: [K.L2 + .3, 0.8], top: [K.L2 + .6, 0.9], sub: [K.L3 + .3, 1.0], wea: [TL.descend[0] + .4, 0.9], bed: [TL.descend[0] + 1.0, 0.9] };
  layer(() => TOP, bLit, 6, [0.30, 0.19, 0.11], REV.lit);
  layer(bLit, bTop, 7, [0.40, 0.25, 0.14], REV.top);
  layer(bTop, bSub, 8, [0.74, 0.46, 0.23], REV.sub);
  layer(bSub, bWea, 9, [0.70, 0.55, 0.36], REV.wea);
  layer(bWea, () => -15, 10, [0.40, 0.37, 0.35], REV.bed);
  // worms on the ground: the hook worm (there from the start) and the crowd that turns up after the rain
  SURF.push([0.3, -1.55, 0.3, 0.62, -100]);
  { const R = mulberry(57); for (let i = 0; i < 11; i++) SURF.push([lerp(-0.3, 2.5, (i + R() * 0.8) / 11.8), -0.35 - R() * 1.9, R() * 6.28, 0.42 + R() * 0.25, TL.many + i * 0.13]); }
  // ground surface + far land (wet: greyer greens, muddy patches where the worms lie)
  {
    const g = new THREE.PlaneGeometry(90, 70, 220, 160); g.rotateX(-Math.PI / 2); g.translate(0, 0, -35);
    const pa = g.attributes.position;
    for (let i = 0; i < pa.count; i++) { const x = pa.getX(i), z = pa.getZ(i); const far = ss((-z - 7) / 30); pa.setY(i, far * (1.4 + 2.2 * (vn2(x * 0.06, z * 0.05) - 0.3)) + 0.03 * vn2(x * 2, z * 2) * (1 - far)); }
    g.computeVertexNormals();
    const b = new Builder();
    append(b, g, new THREE.Matrix4(), (p) => {
      const t = vn2(p.x * 0.18, p.z * 0.2);
      let c = [lerp(0.50, 0.64, t), lerp(0.60, 0.68, t), lerp(0.30, 0.36, t)];
      const mud = Math.max(...SURF.map(([x, z], i) => 1 - Math.hypot(p.x - x, p.z - z) / (i ? 0.7 : 1.1)), 1 - Math.abs(p.z + 0.1) / 0.35 - (p.x < 0.5 || p.x > 4.3 ? 1 : 0), 0);
      const m = ss(mud * 1.6) * (0.65 + 0.35 * vn2(p.x * 4, p.z * 4));
      return [lerp(c[0], 0.50, m), lerp(c[1], 0.40, m), lerp(c[2], 0.30, m)];
    });
    add(b.geo(), mat({ id: 2, kind: 4, color: [1, 1, 1], dir: 0, angle: 0.15, outline: 0.6, dens: 0.95 }));
  }
  { // hills and far trees under the rain (cooler)
    const b = new Builder(), R = mulberry(31);
    const hills = [[-38, -6, -90, 34, 11, 14, [0.48, 0.58, 0.50]], [10, -7, -110, 46, 12, 16, [0.46, 0.55, 0.58]], [45, -5, -85, 30, 9.5, 12, [0.50, 0.60, 0.48]],
      [-10, -8, -70, 26, 9, 10, [0.56, 0.64, 0.46]], [28, -9, -62, 22, 10, 9, [0.54, 0.63, 0.46]]];
    for (const [x, y, z, sx, sy, sz, col] of hills) append(b, new THREE.SphereGeometry(1, 64, 32), new THREE.Matrix4().compose(V(x, y, z), new THREE.Quaternion(), V(sx, sy, sz)), () => col);
    add(b.geo(), mat({ id: 1, kind: 4, dir: 2, angle: 0.3, outline: 0.55, dens: 0.75 }));
    const bt = new Builder();
    for (let i = 0; i < 90; i++) {
      const h = hills[Math.floor(R() * hills.length)], ang = (R() - 0.5) * 1.6, r = 0.8 + R() * 1.1;
      append(bt, new THREE.SphereGeometry(1, 20, 14), new THREE.Matrix4().compose(V(h[0] + Math.sin(ang) * h[3] * 0.92, h[1] + Math.cos(ang) * h[4] * 0.97, h[2] + 3), new THREE.Quaternion(), V(r * (0.9 + R() * 0.4), r * (1.0 + R() * 0.5), r)), () => [0.30 + R() * 0.1, 0.42 + R() * 0.08, 0.30]);
    }
    for (let i = 0; i < 16; i++) {
      const x = (R() < 0.5 ? -1 : 1) * (4 + R() * 14), z = -14 - R() * 14, y = ss((-z - 7) / 30) * (1.4 + 2.2 * (vn2(x * 0.06, z * 0.05) - 0.3)), r = 0.5 + R() * 0.6;
      append(bt, new THREE.SphereGeometry(1, 20, 14), new THREE.Matrix4().compose(V(x, y + 0.3, z), new THREE.Quaternion(), V(r, r * 1.3, r)), () => [0.32 + R() * 0.08, 0.46 + R() * 0.08, 0.26]);
    }
    add(bt.geo(), mat({ id: 19, kind: 3, dir: 2, angle: 0.5, outline: 0.7, dens: 0.85 }));
  }
  // stones and pebbles in the cut face, bedrock
  {
    const R = mulberry(77), b = new Builder();
    const stone = (x, y, z, s, sq, col, detail = 1, jag = 0.22) => {
      const g = new THREE.IcosahedronGeometry(1, detail), pa = g.attributes.position, sd = R() * 50;
      for (let i = 0; i < pa.count; i++) { const p = V(pa.getX(i), pa.getY(i), pa.getZ(i)); p.multiplyScalar(1 + jag * (vn2(p.x * 1.8 + sd, p.y * 1.8 + p.z * 1.3) - 0.5)); pa.setXYZ(i, p.x, p.y, p.z); }
      g.computeVertexNormals();
      b.rv = y > 0 ? -100 : soilRev(x, y) + 0.18;
      append(b, g, new THREE.Matrix4().compose(V(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(R() * 3, R() * 3, R() * 3)), V(s * sq[0], s * sq[1], s * sq[2])), () => col);
    };
    const gcol = () => { const t = R(); return t < 0.35 ? [0.62 + R() * 0.08, 0.60 + R() * 0.06, 0.58 + R() * 0.06] : t < 0.7 ? [0.74, 0.62, 0.46] : t < 0.85 ? [0.58, 0.60, 0.64] : [0.88, 0.85, 0.78]; };
    for (let i = 0; i < 520; i++) {
      const x = lerp(-6, 7, R()), y = lerp(-4.0, -0.25, Math.pow(R(), 0.7)), depth = clamp(-y / 4.0, 0, 1);
      if (R() > 0.35 + depth * 0.65) continue;
      if (x > -0.85 && x < 0.95 && y > -2.0) continue;                   // keep the hero burrow and the mole clean
      if (STATIC_ZONES.some(([zx, zy]) => Math.abs(x - zx) < 0.5 && Math.abs(y - zy) < 0.22)) continue;
      const s = lerp(0.025, 0.07, R()) * (0.6 + depth * 1.3) * (R() < 0.06 ? 2.0 : 1);
      stone(x, y, -s * 0.3, s, [1.35, 0.72, 1], gcol());
    }
    for (let i = 0; i < 18; i++) stone(lerp(-6, 7, i / 17) + (R() - 0.5) * 0.6, -4.6 - R() * 0.35 + (i % 2) * -0.2, -0.45, lerp(0.62, 0.95, R()), [1.4, 0.78, 0.9], [0.52, 0.54, 0.58], 1, 0.42);
    for (let i = 0; i < 16; i++) stone(lerp(-6, 7, i / 15) + (R() - 0.5) * 0.8, -5.55 - R() * 0.3, -0.35, lerp(0.7, 1.0, R()), [1.4, 0.8, 0.9], [0.50, 0.52, 0.56], 1, 0.4);
    add(b.geo(), mat({ id: 13, kind: 5, dir: 2, angle: 0.7, outline: 1.0, dens: 1.0, disc: 1 }));
  }
  // fine grass roots just under the surface
  {
    const R = mulberry(211), b = new Builder();
    for (let k = 0; k < 90; k++) {
      let x = lerp(-3, 4.5, R()), y = -0.04, ang = -Math.PI / 2 + (R() - 0.5) * 0.8; const P = [V(x, y, 0.08)], n = 8 + Math.floor(R() * 22);
      if (x > -0.85 && x < 0.95) continue;
      for (let i = 0; i < n; i++) { ang += (R() - 0.5) * 0.5; ang += (-Math.PI / 2 - ang) * 0.08; x += Math.cos(ang) * 0.03; y += Math.sin(ang) * 0.03; P.push(V(x, y, 0.08)); }
      const r0 = 0.004 + R() * 0.006, rv = REV.top[0] + 0.3 + R() * 0.5;
      tube(b, P, P.map((_, i) => r0 * (1 - 0.7 * i / P.length)), 5, () => [0.86, 0.75, 0.58], null, null, i => rv + 0.4 * i / P.length);
    }
    add(b.geo(), mat({ id: 21, kind: 0, dir: 1, outline: 0.45, dens: 0.85, disc: 1 }));
  }
  // burrows (darker soil tubes on the cut face) and the worms in them
  {
    const bt = new Builder(), bw = new Builder();
    const burrow = (P, r, rv) => tube(bt, P, P.map(() => r), 10, () => [0.25, 0.16, 0.10], (i, a) => 1 + 0.08 * Math.sin(a * 3 + i), null, i => Math.max(rv + 0.5 * i / P.length, soilRev(P[i].x, P[i].y) + 0.3));
    const wormP = (x0, y0, len, amp, ph, ang, n = 90) => { const P = [], ca = Math.cos(ang), sa = Math.sin(ang); for (let i = 0; i <= n; i++) { const s = i / n, u = s * len, v = amp * Math.sin(s * Math.PI * 2.2 + ph) + amp * 0.4 * Math.sin(s * 9 + ph); P.push(V(x0 + u * ca - v * sa, y0 + u * sa + v * ca, 0.34)); } return P; };
    const worm = (P, r0, rv) => {
      const n = P.length - 1, Rr = P.map((_, i) => { const s = i / n; const taper = Math.min(1, ss(s / 0.1) * 0.85 + 0.15) * Math.min(1, ss((1 - s) / 0.16) * 0.8 + 0.2); return r0 * taper * (1 + 0.1 * Math.abs(Math.sin(s * n * 0.55 * Math.PI)) + (Math.abs(s - 0.3) < 0.05 ? 0.12 : 0)); });
      tube(bw, P, Rr, 12, (i) => { const s = i / n, ring = Math.abs(Math.sin(s * n * 0.55 * Math.PI)), v = 0.86 + 0.14 * ring; return Math.abs(s - 0.3) < 0.05 ? [0.80 * v, 0.44 * v, 0.42 * v] : [0.89 * v, 0.58 * v, 0.55 * v]; }, null, null, i => rv + 0.3 * i / n);
    };
    const HB = []; for (let s = 0; s <= UNDER; s += 0.02) HB.push(burAt(s).clone().setZ(0.24));
    burrow(HB, 0.085, REV.top[0] + 0.5);
    STATIC.push([-0.62, -0.62, 0.62, 0.08, K.L3 + 1.0], ...STATIC_ZONES.slice(1).map(([x, y, len, ang], i) => [x, y, len, ang, K.L6 + .2 + i * .35]));
    STATIC.forEach(([x, y, len, ang, rv], i) => {
      const P = wormP(x, y, len, 0.06, i * 1.3, ang);
      const BPth = wormP(x - 0.14 * Math.cos(ang), y - 0.14 * Math.sin(ang), len + 0.34, 0.06, i * 1.3, ang).map(p => p.setZ(0.24));
      burrow(BPth, 0.075, rv - 0.25); worm(P, 0.046, rv);
    });
    const MR = []; for (let i = 0; i <= 40; i++) { const s = i / 40; MR.push(V(lerp(-1.7, -0.45, s), -1.12 - 0.08 * Math.sin(s * 3), 0.22)); }
    burrow(MR, 0.13, TL.mole - 0.5);
    add(bt.geo(), mat({ id: 20, kind: 1, color: [1, 1, 1], dir: 1, outline: 0.7, dens: 1.0, disc: 1 }));
    add(bw.geo(), mat({ id: 12, kind: 0, dir: 1, outline: 1.0, dens: 1.0, disc: 1 }));
  }
  // the mole: a round dark body, a pink snout, two pale spade hands (drawn plainly, our own design)
  {
    const b = new Builder(); b.rv = TL.mole;
    const sph = (p, s, col, seg = 28) => append(b, new THREE.SphereGeometry(1, seg, 16), new THREE.Matrix4().compose(p, new THREE.Quaternion(), s), () => col);
    sph(V(-0.66, -1.12, 0.34), V(0.21, 0.12, 0.11), [0.36, 0.31, 0.31]);
    sph(V(-0.44, -1.11, 0.34), V(0.06, 0.035, 0.04), [0.90, 0.56, 0.56], 16);
    sph(V(-0.52, -1.21, 0.42), V(0.055, 0.024, 0.05), [0.92, 0.74, 0.66], 12);
    sph(V(-0.52, -1.03, 0.42), V(0.055, 0.024, 0.05), [0.92, 0.74, 0.66], 12);
    sph(V(-0.53, -1.07, 0.43), V(0.012, 0.012, 0.01), [0.08, 0.07, 0.07], 10);    // a tiny eye
    add(b.geo(), mat({ id: 16, kind: 0, dir: 2, angle: 0.5, outline: 1.0, dens: 1.0, disc: 1 }));
  }
  // the worms on the ground
  {
    const b = new Builder();
    for (const [x, z, ang, len, rv] of SURF) {
      const P = [], n = 70, ca = Math.cos(ang), sa = Math.sin(ang);
      for (let i = 0; i <= n; i++) { const s = i / n, u = (s - 0.5) * len, v = 0.05 * Math.sin(s * 7 + x * 3); P.push(V(x + u * ca - v * sa, 0.036, z + u * sa + v * ca)); }
      const Rr = P.map((_, i) => { const s = i / n; return 0.042 * Math.min(1, ss(s / 0.12) * 0.85 + 0.15) * Math.min(1, ss((1 - s) / 0.14) * 0.8 + 0.2); });
      b.rv = rv;
      tube(b, P, Rr, 10, (i) => { const s = i / n, v = 0.8 + 0.2 * Math.pow(Math.abs(Math.sin(s * 70)), 3); return Math.abs(s - 0.3) < 0.05 ? [0.80 * v, 0.44 * v, 0.42 * v] : [0.89 * v, 0.58 * v, 0.55 * v]; }, null, null, () => rv);
    }
    add(b.geo(), mat({ id: 24, kind: 0, dir: 1, outline: 1.0, dens: 1.0, disc: 1 }));
  }
  // grass (bare, muddy where the worms lie and along the hero worm's way) — leans in the rain wind
  {
    const R = mulberry(123), b = new Builder();
    const blade = (x, z, h, lean, col) => {
      const w = 0.018 + R() * 0.018, segs = 4, base = b.vc, nrm = V((R() - 0.5) * 0.6, 0.35, 1).normalize(), side = V(1, 0, -0.2 * (R() - 0.5)).normalize();
      for (let i = 0; i <= segs; i++) {
        const s = i / segs, ww = w * (1 - s * 0.92), c = V(x + lean * s * s * h, s * h - 0.01, z + 0.04 * s), k = 0.75 + 0.45 * s;
        b.v(c.clone().addScaledVector(side, -ww), nrm, [col[0] * k, col[1] * k, col[2] * k], V(lean * 2 * s, 1, 0).normalize(), 0.7 + 0.3 * s);
        b.v(c.clone().addScaledVector(side, ww), nrm, [col[0] * k, col[1] * k, col[2] * k], V(lean * 2 * s, 1, 0).normalize(), 0.7 + 0.3 * s);
      }
      for (let i = 0; i < segs; i++) { const a = base + i * 2; b.i.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    };
    const gcol = () => { const t = R(); return [lerp(0.40, 0.62, t), lerp(0.56, 0.70, t), lerp(0.22, 0.30, t)]; };
    for (let i = 0; i < 15000; i++) {
      const z = 0.12 - Math.pow(R(), 1.9) * 5.5, x = lerp(-6, 8, R());
      if (SURF.some(([sx, sz], j) => Math.hypot(x - sx, z - sz) < (j ? 0.42 : 0.6)) && R() < 0.9) continue;
      const nearHook = ss(Math.hypot(x - SURF[0][0], z - SURF[0][1]) / 1.6) * 0.65 + 0.35;
      if (x > 0.45 && x < 4.4 && z > -0.4 && R() < 0.93) continue;
      const front = ss((z + 1.2) / 1.3);
      blade(x, z, (0.07 + R() * 0.18) * (0.75 + front * 0.5) * nearHook, (R() - 0.5) * 0.7, gcol());
    }
    add(b.geo(), mat({ id: 3, kind: 0, dir: 1, outline: 0.75, dens: 1.0, side: THREE.DoubleSide, wind: 1 }));
  }
  HERO = add(heroGeo(0), mat({ id: 22, kind: 0, dir: 1, outline: 1.0, dens: 1.0 }));
}
// the other worms' burrows in the cut face: [x, y, len, angle] (the first one is the flooded topsoil worm of L3)
const STATIC_ZONES = [[-0.62, -0.62, 0.62, 0.08], [1.25, -2.55, 0.7, -0.1], [-1.25, -2.95, 0.66, 0.2], [1.55, -1.3, 0.6, 0.35], [-1.35, -1.75, 0.58, -0.25], [0.2, -3.5, 0.6, 0.05]];
function updateMovers(t) { HERO.geometry.dispose(); HERO.geometry = heroGeo(t); HERO.userData.on = t > REV.sub[0] + .9; }

// ---------------------------------------------------------------- G-buffer targets
const IW = W * SS, IH = H * SS;
const mkRT = (type, filter) => new THREE.WebGLRenderTarget(IW, IH, { type, minFilter: filter, magFilter: filter, depthBuffer: true, generateMipmaps: false });
const rtA = mkRT(THREE.HalfFloatType, THREE.NearestFilter), rtL = mkRT(THREE.HalfFloatType, THREE.NearestFilter), rtD = mkRT(THREE.HalfFloatType, THREE.NearestFilter);
const rtR = mkRT(THREE.FloatType, THREE.NearestFilter);      // anchor pixel (full float) + reveal time
const rtP1 = mkRT(THREE.UnsignedByteType, THREE.LinearFilter), rtP2 = mkRT(THREE.UnsignedByteType, THREE.LinearFilter), rtC = mkRT(THREE.UnsignedByteType, THREE.LinearFilter);
const camera = new THREE.PerspectiveCamera(FOV, W / H, 0.02, 400);
const refCam = new THREE.PerspectiveCamera(FOV, W / H, 0.02, 400);
// each shot has one fixed orientation (only translation inside a shot → strokes stay anchored); shots differ in pitch
const QF = p => new THREE.Quaternion().setFromEuler(new THREE.Euler(p, 0, 0, 'YXZ'));
const PIT = { side: -0.06, hook: -0.62, mid: -0.26, end: -0.30 };
const Q = Object.fromEntries(Object.entries(PIT).map(([k, p]) => [k, QF(p)]));
const aim = (cx, cy, zp, d, p) => V(cx, cy - d * Math.tan(p), zp + d);   // camera d in front of (cx, cy, zp), looking at it with pitch p

// ---------------------------------------------------------------- shots
const keys = (K, t) => {                      // [t, x, y, z, ease]
  if (t <= K[0][0]) return V(K[0][1], K[0][2], K[0][3]);
  for (let i = 1; i < K.length; i++) { const a = K[i - 1], b = K[i]; if (t <= b[0]) { let k = (t - a[0]) / (b[0] - a[0]); if (b[4]) k = ease5(k); return V(lerp(a[1], b[1], k), lerp(a[2], b[2], k), lerp(a[3], b[3], k)); } }
  const l = K[K.length - 1]; return V(l[1], l[2], l[3]);
};
const ease5 = k => k * k * k * (k * (k * 6 - 15) + 10);
const kf = (t, v, e = 0) => [t, v.x, v.y, v.z, e];
const ZP = 0.3, DC = 2.2, PXC = H / (2 * DC * Math.tan(HALF));    // close camera: DC in front of the worm plane; px per unit there
const C3 = [-0.4, -1.3];                                          // the magnifier's centre: the mole's run and the hero worm
let KW1, REF1, REFC, EXIT;
function camInit() {
  const side = (cx, cy, d) => aim(cx, cy, ZP, d, PIT.side);
  const a = side(0.62, 1.75, 7.2), a2 = side(0.74, 1.7, 7.0), b = side(0.7, 0.2, 6.6), c = side(0.35, -1.95, 7.0);
  KW1 = [kf(TL.cut1, a), kf(TL.sink[0], a2), kf(TL.sink[1], b, 1), kf(TL.descend[0], b), kf(TL.descend[1], c, 1), kf(TL.end, c)];
  REF1 = side(0.6, -0.3, 6.9);
  REFC = aim(C3[0], C3[1], ZP, DC, PIT.side);
  EXIT = burAt(UNDER);
  // the iris closes as the worm's head reaches the top of its burrow
  let t = TL.crawl[0]; while (t < TL.crawl[1] && heroHead(t) < UNDER - 0.3) t += 0.02;
  TL.irisIn = [t, t + 0.9];
}
const FOC_C = { 6: 0.85, 7: 0.85, 8: 0.85, 9: 0.85, 10: 0.85, 13: 0.75, 21: 0.6 };
function hookView(t) {
  const [hx, hz] = SURF[0], d = lerp(0.95, 1.55, ease5(seg(t, 0, TL.cut1)));
  return { pos: aim(hx + 0.05, 0.036, hz + 0.14, d, PIT.hook), ref: aim(hx + 0.05, 0.036, hz + 0.14, 1.25, PIT.hook), q: Q.hook, focus: {}, rainAll: 1 };
}
const sideView = t => ({ pos: keys(KW1, t), ref: REF1, q: Q.side, focus: {} });
function closeView(c, redraw) { return { pos: aim(c[0], c[1], ZP, DC, PIT.side), ref: REFC, q: Q.side, focus: FOC_C, redraw, hide: [3, 24, 1, 19, 2] }; }
function closeCentre(t) {
  if (t < TL.crawl[0]) { const k = seg(t, TL.popEnd, TL.crawl[0] - TL.popEnd); return [C3[0] + 0.05 * k, C3[1] - 0.02 * k]; }
  const h = burAt(heroHead(t)), kin = ease5(seg(t, TL.crawl[0], 1.4));
  return [lerp(C3[0] + 0.05, clamp(h.x - 0.05, -0.2, 0.45), kin), lerp(C3[1] - 0.02, clamp(h.y + 0.2, C3[1], -0.72), kin)];
}
function midView(t) {
  const hx = clamp(burAt(heroHead(t)).x + 0.12, 0.75, 3.4);
  return { pos: aim(hx, 0.045, -0.1, 1.7, PIT.mid), ref: aim(2.0, 0.045, -0.1, 1.7, PIT.mid), q: Q.mid, focus: {}, rainAll: 1 };
}
function endView(t) {
  const k = seg(t, TL.cut5, TL.end - TL.cut5);
  return { pos: aim(1.05, 0.036, -1.0, lerp(3.7, 4.5, ease5(k)), PIT.end), ref: aim(1.05, 0.036, -1.0, 4.1, PIT.end), q: Q.end, focus: {}, rainAll: 1 };
}
const RING = 150;
function views(t) {
  // { main, inset?, iris? } ; iris = { cx, cy, r, inner, ring: 0..1 drawn, ringA }
  if (t < TL.cut1) return { main: hookView(t) };
  if (t < TL.circle) return { main: sideView(t) };
  const P3 = V(C3[0], C3[1], ZP);
  if (t < TL.pop) {
    const w = sideView(t); setCamera(w); const c = proj(P3);
    return { main: w, iris: { cx: c[0], cy: c[1], r: RING, inner: false, ring: ease5(seg(t, TL.circle, 0.45)), ringA: 1 } };
  }
  if (t < TL.popEnd + 0.01) {
    const w = sideView(t); setCamera(w); const c0 = proj(P3);
    const k = ease5(seg(t, TL.pop, TL.popEnd - TL.pop));
    const cx = lerp(c0[0], W / 2, k), cy = lerp(c0[1], H / 2, k), r = lerp(RING, 2400, k * k);
    const cc = [P3.x - (cx - W / 2) / PXC, P3.y + (cy - H / 2) / PXC];
    return { main: w, inset: closeView(cc, { t: TL.pop - 0.05, cx, cy, k: 0.0009 }), iris: { cx, cy, r, inner: true, ring: 1, ringA: 1 - ss((k - 0.45) / 0.4) } };
  }
  if (t < TL.irisIn[0]) return { main: closeView(closeCentre(t), { t: TL.pop - 0.05, cx: W / 2, cy: H / 2, k: 0.0009 }) };
  if (t < TL.irisIn[1] + 0.6) {
    const mid = midView(t); setCamera(mid); const cw = proj(EXIT);
    const c5 = closeCentre(TL.irisIn[0]);
    const cs = [W / 2 + (EXIT.x - c5[0]) * PXC, H / 2 - (EXIT.y - c5[1]) * PXC];
    const k = ease5(seg(t, TL.irisIn[0], TL.irisIn[1] - TL.irisIn[0]));
    const cx = lerp(cs[0], cw[0], k), cy = lerp(cs[1], cw[1], k), r = lerp(2400, 90, Math.sqrt(k));
    const cc = [EXIT.x - (cx - W / 2) / PXC, EXIT.y + (cy - H / 2) / PXC];
    const inner = t < TL.irisIn[1];
    return { main: mid, inset: inner ? closeView(cc, null) : null, iris: { cx, cy, r, inner, ring: 1, ringA: inner ? ss((k - 0.3) / 0.4) : 1 - clamp((t - TL.irisIn[1]) / 0.55, 0, 1) } };
  }
  if (t < TL.cut5) return { main: midView(t) };
  return { main: endView(t) };
}
function setCamera(v) {
  camera.position.copy(v.pos); camera.quaternion.copy(v.q); camera.updateMatrixWorld(); camera.updateProjectionMatrix();
  refCam.position.copy(v.ref); refCam.quaternion.copy(v.q); refCam.updateMatrixWorld(); refCam.updateProjectionMatrix();
  SHARED.uRefVP.value.multiplyMatrices(refCam.projectionMatrix, refCam.matrixWorldInverse);
}
const proj = (v, cam = camera) => { const p = v.clone().project(cam); return [(p.x * 0.5 + 0.5) * W, (0.5 - p.y * 0.5) * H]; };


// ---------------------------------------------------------------- overlay canvases + pencil writing, lines, tags, leaders (as the demo)
// ---------------------------------------------------------------- overlay canvases: paper (tags, slips), graphite, coloured pencil
const tagC = document.createElement('canvas'), inkC = document.createElement('canvas'), colC = document.createElement('canvas'), OC = document.createElement('canvas');
for (const c of [tagC, inkC, colC, OC]) { c.width = W; c.height = H; }
const tg = tagC.getContext('2d'), ik = inkC.getContext('2d'), cl = colC.getContext('2d'), octx = OC.getContext('2d');
const tagT = new THREE.CanvasTexture(tagC), inkT = new THREE.CanvasTexture(inkC), colT = new THREE.CanvasTexture(colC);
const FONT = 'WK';
let GLY = null, BOIL = 0;
const hsh = (a, b = 0, c = 0) => h2(a * 1.731 + c * 0.377, b * 2.113 + c * 1.913);
const plen = P => { let L = 0; for (let i = 1; i < P.length; i++) L += Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]); return L; };
function textLayout(s, size, seed, o = {}) {
  const { jit = 1 } = o;
  ik.save(); ik.font = `${size}px ${FONT}`;
  const ch = [...s], ws = ch.map(c => ik.measureText(c).width); ik.restore();
  const R = mulberry(seed), rr = () => R() * 2 - 1;
  let cx = 0, L = 0; const chars = [], G = GLY.WK;
  ch.forEach((c, i) => {
    const dy = rr() * jit * size * 0.025, r = rr() * jit * 0.035;
    const sk = (G.g[c] || []).map(a => { const P = []; for (let j = 0; j < a.length; j += 2) P.push([a[j] * size, a[j + 1] * size]); return P; });
    const len = sk.map(plen).reduce((a, b) => a + b, 0) + sk.length * size * 0.12;
    chars.push({ c, ox: cx, dy, r, sk, len, L0: L }); L += len; cx += ws[i];
  });
  return { s, size, chars, L, hw: G.hw * size, tot: cx };
}
function textDraw(T, x, y, prog, alpha = 1) {   // write T at (x, y) (left, baseline) along its glyph skeletons up to prog
  const target = prog * T.L; if (target <= 0) return;
  ik.save(); ik.translate(x, y); ik.globalAlpha = alpha;
  ik.font = `${T.size}px ${FONT}`; ik.fillStyle = '#000'; ik.textBaseline = 'alphabetic';
  for (const C of T.chars) {
    if (C.L0 >= target) break;
    const part = target - C.L0;
    ik.save(); ik.translate(C.ox, C.dy); ik.rotate(C.r);
    if (part >= C.len || !C.sk.length) { ik.fillText(C.c, 0, 0); ik.restore(); continue; }
    const m = ik.getTransform();
    octx.setTransform(1, 0, 0, 1, 0, 0); octx.clearRect(0, 0, W, H);
    octx.setTransform(m); octx.font = ik.font; octx.fillStyle = '#000'; octx.textBaseline = 'alphabetic';
    octx.fillText(C.c, 0, 0);
    octx.globalCompositeOperation = 'destination-in'; octx.lineCap = 'round'; octx.lineJoin = 'round'; octx.lineWidth = T.hw * 2.9 + 1.5; octx.strokeStyle = '#000';
    let left = part; octx.beginPath();
    for (let k = 0; k < C.sk.length && left > 0; k++) {
      const P = C.sk[k]; octx.moveTo(P[0][0], P[0][1]); if (P.length === 1) octx.lineTo(P[0][0] + 0.1, P[0][1]);
      for (let j = 1; j < P.length && left > 0; j++) {
        const d = Math.hypot(P[j][0] - P[j - 1][0], P[j][1] - P[j - 1][1]);
        if (d <= left) { octx.lineTo(P[j][0], P[j][1]); left -= d; }
        else { const u = left / d; octx.lineTo(P[j - 1][0] + (P[j][0] - P[j - 1][0]) * u, P[j - 1][1] + (P[j][1] - P[j - 1][1]) * u); left = 0; }
      }
      left -= T.size * 0.12;
    }
    octx.stroke(); octx.globalCompositeOperation = 'source-over';
    ik.restore(); ik.save(); ik.setTransform(1, 0, 0, 1, 0, 0); ik.globalAlpha = alpha; ik.drawImage(OC, 0, 0); ik.restore();
  }
  ik.restore();
}
// a pencil line: fixed jitter per point (seeded) + a small boil (3 drawings); drawn up to prog of its length
function pline(c, pts, prog, w, seed, alpha = 1, col = '#000', dash = null) {
  if (prog <= 0 || pts.length < 2) return;
  const L = plen(pts);
  for (let pass = 0; pass < 2; pass++) {
    c.save(); c.globalAlpha = alpha * (pass ? 0.8 : 1); c.strokeStyle = col; c.lineWidth = w * (pass ? 0.65 : 1); c.lineCap = 'round'; c.lineJoin = 'round';
    if (dash) c.setLineDash(dash);
    c.beginPath(); let rem = prog * L;
    for (let i = 0; i < pts.length; i++) {
      const jx = (hsh(seed, i, pass) - 0.5) * 1.3 + (hsh(seed + 7, i, BOIL + 3 * pass) - 0.5) * 0.7;
      const jy = (hsh(seed + 3, i, pass) - 0.5) * 1.3 + (hsh(seed + 11, i, BOIL + 3 * pass) - 0.5) * 0.7;
      let [x, y] = pts[i];
      if (i) {
        const d = Math.hypot(x - pts[i - 1][0], y - pts[i - 1][1]);
        if (d > rem) { const u = rem / d; x = pts[i - 1][0] + (x - pts[i - 1][0]) * u; y = pts[i - 1][1] + (y - pts[i - 1][1]) * u; c.lineTo(x + jx, y + jy); break; }
        rem -= d; c.lineTo(x + jx, y + jy);
      } else c.moveTo(x + jx, y + jy);
    }
    c.stroke(); c.restore();
  }
}
const curve = (x0, y0, x1, y1, bend, n = 24) => {
  const pts = [], mx = (x0 + x1) / 2 - (y1 - y0) * bend, my = (y0 + y1) / 2 + (x1 - x0) * bend;
  for (let i = 0; i <= n; i++) { const s = i / n, a = (1 - s) * (1 - s), b = 2 * s * (1 - s), c = s * s; pts.push([a * x0 + b * mx + c * x1, a * y0 + b * my + c * y1]); }
  return pts;
};
const seg = (t, a, d) => clamp((t - a) / d, 0, 1);

// labels (few, on purpose): each knows its anchor, its times and how it leaves
const LAB = [], EVX = [], TXT = [];
function addTag({ id, en, zh, at, t0, t1, size = 30, align = 'left', seed }) {
  const TE = textLayout(en, size, seed), TZ = zh ? textLayout(zh, Math.round(size * 1.05), seed + 1) : null;
  const gap = 14, pad = 18, w = TE.tot + (TZ ? gap + TZ.tot : 0) + pad * 2, h = size + 24;
  const tLine = t0 + 0.06, dLine = 0.28, tEn = t0 + 0.2, dEn = 0.18 + en.length * 0.045, tZh = tEn + dEn + 0.04, dZh = zh ? 0.12 + [...zh].length * 0.13 : 0;
  const rot = (hsh(seed, 1) - 0.5) * 0.04;
  LAB.push({
    id, t0, t1, draw(t) {
      if (t < t0 || t > t1) return null;
      const [ax, ay] = at(t); const x = align === 'right' ? ax - w : ax, y = ay;
      const pop = seg(t, t0, 0.14) * (1 - seg(t, t1 - 0.25, 0.25)), sc = 0.9 + 0.1 * ease5(seg(t, t0, 0.14));
      for (const c of [tg, ik]) { c.save(); c.translate(x + w / 2, y); c.rotate(rot); c.scale(sc, sc); c.translate(-w / 2, 0); }
      tg.globalAlpha = pop; tg.fillStyle = '#fff'; tg.beginPath(); tg.roundRect(0, -h / 2, w, h, 6); tg.fill(); tg.globalAlpha = 1;
      pline(ik, [[0, -h / 2], [w, -h / 2 + 1], [w + 1, h / 2], [0, h / 2 - 1], [0, -h / 2]], seg(t, tLine, dLine), 1.5, seed + 5, 0.7 * pop);
      ik.restore(); tg.restore();
      ik.save(); ik.translate(x + w / 2, y); ik.rotate(rot); ik.translate(-w / 2, 0);
      textDraw(TE, pad, size * 0.36, seg(t, tEn, dEn), pop);
      if (TZ) textDraw(TZ, pad + TE.tot + gap, size * 0.38, seg(t, tZh, dZh), 0.85 * pop);
      ik.restore();
      return { x0: x, y0: y - h / 2, x1: x + w, y1: y + h / 2, text: en + (zh ? ' ' + zh : '') };
    },
  });
  EVX.push({ t: t0, type: 'tag', d: 0.05, at }, { t: tEn, type: 'write', d: dEn, at }, ...(TZ ? [{ t: tZh, type: 'write', d: dZh, at }] : []), { t: tLine, type: 'line', d: dLine, at });
}
function addLeader({ from, to, t0, t1, d = 0.3, bend = 0.25, seed, head = true }) {
  LAB.push({
    t0, t1, draw(t) {
      if (t < t0 || t > t1) return null;
      const a = 1 - seg(t, t1 - 0.25, 0.25);
      const [x0, y0] = from(t), [x1, y1] = to(t);
      const pts = curve(x0, y0, x1, y1, bend), k = seg(t, t0, d);
      tg.save(); tg.globalAlpha = 0.55 * a; pline(tg, pts, k, 9, seed + 1); tg.restore();
      pline(ik, pts, k, 2.8, seed, 0.9 * a);
      if (head && k >= 1) {
        const [ax, ay] = pts[pts.length - 4], an = Math.atan2(y1 - ay, x1 - ax), hl = seg(t, t0 + d, 0.08);
        pline(ik, [[x1 - Math.cos(an - 0.5) * 16, y1 - Math.sin(an - 0.5) * 16], [x1, y1], [x1 - Math.cos(an + 0.5) * 16, y1 - Math.sin(an + 0.5) * 16]], hl, 2.6, seed + 9, 0.9 * a);
      }
      return null;
    },
  });
  EVX.push({ t: t0, type: 'line', d: d + 0.08, at: to });
}

// ================================================================ our labels: a few tags (upper half), red crosses on the wrong guesses,
// the flooded topsoil, vibration lines, the "toll road", the question mark, the title — all drawn in pencil, all timed from TL
const RED = 'rgb(206,58,40)', AMBER = 'rgb(226,128,24)', BLUE = 'rgb(70,118,186)';
const P = (v, t) => { setCamera(views(t).main); return proj(v); };
function tagMid({ id, text, y, t0, t1, size = 46, seed, x = W / 2, at = null }) {      // a tag centred on x (or placed by at(t))
  const w = textLayout(text, size, seed).tot + 36;
  addTag({ id, en: text, zh: null, at: at || (() => [x - w / 2, y]), t0, t1, size, seed });
  return { w, h: size + 24 };
}
function cross({ t0, t1, cx, cy, w, h, seed }) {           // two red pencil strokes through a tag
  LAB.push({ t0, t1, draw(t) {
    if (t < t0 || t > t1) return null;
    const a = 1 - seg(t, t1 - 0.25, 0.25);
    pline(cl, [[cx - w / 2 - 10, cy - h / 2 - 8], [cx + w / 2 + 10, cy + h / 2 + 8]], ease5(seg(t, t0, 0.2)), 12, seed, a, RED);
    pline(cl, [[cx + w / 2 + 10, cy - h / 2 - 8], [cx - w / 2 - 10, cy + h / 2 + 8]], ease5(seg(t, t0 + 0.18, 0.2)), 12, seed + 3, a, RED);
    return null;
  } });
  EVX.push({ t: t0, type: 'color', d: 0.4, at: () => [cx, 0] }, { t: t0, type: 'wrong', d: 0.3, at: () => [cx, 0] });
}
function buildLabels() {
  const TOPY = 330;
  // L2 / L3: guess 1, crossed out
  const g1 = tagMid({ id: 'guess1', text: 'TEBAKAN 1: TAKUT TENGGELAM', y: TOPY, t0: K.L2 + .2, t1: K.L3 + DURS.L3 * .55, size: 52, seed: 131 });
  cross({ t0: TL.x1, t1: K.L3 + DURS.L3 * .55, cx: W / 2, cy: TOPY, w: g1.w, h: g1.h, seed: 135 });
  // L3: flooded topsoil (blue pencil hatch over the top band) + the worm in it, breathing through its skin
  LAB.push({ t0: TL.flood - .3, t1: TL.descend[0] + .4, draw(t) {
    if (t < TL.flood - .3 || t > TL.descend[0] + .4) return null;
    const a = 0.5 * (1 - seg(t, TL.descend[0] - .2, .6)), k = ease5(seg(t, TL.flood - .3, 1.3));
    const y0 = P(V(0.6, -0.02, 0.3), t)[1], y1 = P(V(0.6, -1.45, 0.3), t)[1];
    for (let i = 0, n = Math.ceil((W + (y1 - y0)) / 16); i < n * k; i++) { const x = -((y1 - y0)) + i * 16; pline(cl, [[x, y1], [x + (y1 - y0), y0]], 1, 6, 500 + i, a, BLUE); }
    return null;
  } });
  EVX.push({ t: TL.flood - .3, type: 'color', d: 1.3, at: () => [W / 2, 0] }, { t: TL.flood - .3, type: 'water', d: 1.6, at: () => [W / 2, 0] });
  const w0 = V(STATIC[0][0] + 0.3, STATIC[0][1], 0.34);
  tagMid({ id: 'skin', text: 'NAPAS LEWAT KULIT', y: 0, t0: TL.flood + .3, t1: K.L4 - .15, size: 50, seed: 141, at: t => { const p = P(w0, t); return [clamp(p[0] - 60, 40, W - 460), p[1] - 330]; } });
  addLeader({ from: t => { const p = P(w0, t); return [clamp(p[0] + 60, 80, W - 300), p[1] - 300]; }, to: t => { const p = P(w0, t); return [p[0], p[1] - 28]; }, t0: TL.flood + 1.0, t1: K.L4 - .15, bend: 0.2, seed: 145 });
  // L4: guess 2, crossed out
  const g2 = tagMid({ id: 'guess2', text: 'TEBAKAN 2: MINUM AIR', y: TOPY, t0: K.L4 + .15, t1: K.L5 - .1, size: 52, seed: 151 });
  cross({ t0: TL.x2, t1: K.L5 - .1, cx: W / 2, cy: TOPY, w: g2.w, h: g2.h, seed: 155 });
  // L6: the worms' tunnels
  const wz = V(STATIC_ZONES[1][0] + 0.3, STATIC_ZONES[1][1], 0.34);
  tagMid({ id: 'burrow', text: 'LORONG CACING', y: 0, t0: K.L6 + .5, t1: TL.circle - .1, size: 52, seed: 161, at: t => { const p = P(wz, t); return [clamp(p[0] - 260, 40, W - 420), p[1] - 300]; } });
  addLeader({ from: t => { const p = P(wz, t); return [clamp(p[0] - 80, 80, W - 200), p[1] - 270]; }, to: t => { const p = P(wz, t); return [p[0] - 10, p[1] - 26]; }, t0: K.L6 + 1.1, t1: TL.circle - .1, bend: -0.2, seed: 165 });
  // L7: theory 1 — vibrations (rain on the ground ≈ a mole digging); the mole named
  tagMid({ id: 'theory1', text: 'TEORI 1: GETARAN', y: 150, t0: K.L7 + .3, t1: K.L8 - .2, size: 54, seed: 171 });
  const ms = V(-0.42, -1.11, 0.34);
  tagMid({ id: 'mole', text: 'TIKUS TANAH', y: 0, t0: TL.mole + .35, t1: K.L8 - .2, size: 48, seed: 181, at: t => { const p = P(ms, t); return [clamp(p[0] - 300, 30, W - 330), p[1] + 250]; } });
  addLeader({ from: t => { const p = P(ms, t); return [clamp(p[0] - 160, 60, W - 200), p[1] + 222]; }, to: t => { const p = P(ms, t); return [p[0] - 60, p[1] + 40]; }, t0: TL.mole + .9, t1: K.L8 - .2, bend: 0.2, seed: 185 });
  LAB.push({ t0: TL.shake, t1: K.L8 + .2, draw(t) {
    if (t < TL.shake || t > K.L8 + .2) return null;
    const a = 1 - seg(t, K.L8 - .1, .3);
    // drumming from above: wavy lines that come down from the top edge, one after another
    for (let k = 0; k < 4; k++) {
      const ph = ((t - TL.shake) / 1.6 + k / 4) % 1, y = 90 + ph * 520, al = a * 0.75 * Math.sin(Math.PI * ph);
      const pts = []; for (let i = 0; i <= 40; i++) { const x = 40 + i * (W - 80) / 40; pts.push([x, y + 14 * Math.sin(i * 1.3 + k)]); }
      pline(ik, pts, 1, 6, 600 + k, al);
    }
    // the mole's digging: arcs ))) off its snout, same shape
    if (t > TL.mole + .2) { const p = P(ms, t); for (let k = 0; k < 3; k++) { const ph = ((t - TL.mole) / 0.9 + k / 3) % 1, r = 50 + ph * 220, pts = []; for (let i = 0; i <= 16; i++) { const an = -0.7 + 1.4 * i / 16; pts.push([p[0] + Math.cos(an) * r, p[1] + Math.sin(an) * r]); } pline(ik, pts, 1, 6, 640 + k, a * 0.9 * Math.sin(Math.PI * ph)); } }
    return null;
  } });
  for (let t = TL.shake; t < K.L8; t += 0.4) EVX.push({ t, type: 'thud', d: 0.2, at: () => [W / 2, 0] });
  // L8: theory 2 — the wet surface is a toll road: an amber dashed way ahead of the hero worm
  tagMid({ id: 'theory2', text: 'TEORI 2: JALAN TOL', y: TOPY, t0: K.L8 + .3, t1: TL.cut5 - .05, size: 54, seed: 191 });
  LAB.push({ t0: TL.irisIn[1] - .2, t1: TL.cut5, draw(t) {
    if (t < TL.irisIn[1] - .2 || t > TL.cut5) return null;
    const h = heroHead(t), pts = []; for (let s = h + 0.08; s < Math.min(BL[BL.length - 1], h + 1.8); s += 0.05) pts.push(P(burAt(s).setY(0.01), t));
    pline(cl, pts, ease5(seg(t, TL.irisIn[1] - .2, 1.0)), 11, 201, 1 - seg(t, TL.cut5 - .25, .25), AMBER, [26, 18]);
    return null;
  } });
  EVX.push({ t: TL.irisIn[1] - .2, type: 'color', d: 1.0, at: () => [W * 0.7, 0] });
  // L9–L10: both still theories, a pencilled "?"; not because of drowning
  tagMid({ id: 'both', text: 'DUA-DUANYA MASIH TEORI', y: TOPY, t0: K.L9 + .3, t1: K.L10 - .1, size: 52, seed: 211 });
  const QM = textLayout('?', 200, 221, { jit: 0.3 });
  LAB.push({ t0: TL.q, t1: K.L10 - .1, draw(t) {
    if (t < TL.q || t > K.L10 - .1) return null;
    textDraw(QM, W / 2 - 50, 640, seg(t, TL.q, 0.5), 1 - seg(t, K.L10 - .35, .25));
    return { x0: W / 2 - 60, y0: 480, x1: W / 2 + 60, y1: 660, text: '?' };
  } });
  EVX.push({ t: TL.q, type: 'write', d: 0.5, at: () => [W / 2, 0] });
  const nb = tagMid({ id: 'notdrown', text: 'BUKAN TAKUT TENGGELAM', y: TOPY, t0: TL.no, t1: K.L11 - .1, size: 54, seed: 231 });
  LAB.push({ t0: TL.no + .9, t1: K.L11 - .1, draw(t) {
    if (t < TL.no + .9 || t > K.L11 - .1) return null;
    pline(cl, [[W / 2 - nb.w / 2 + 6, TOPY + 40], [W / 2 + nb.w / 2 - 6, TOPY + 36]], ease5(seg(t, TL.no + .9, .35)), 8, 241, 1 - seg(t, K.L11 - .35, .25), RED);
    return null;
  } });
  EVX.push({ t: TL.no + .9, type: 'line', d: 0.35, at: () => [W / 2, 0] });
  // L11: the title in the sky, then the channel name
  const TT = textLayout('CACING & HUJAN', 104, 31, { jit: 0.6 }), TB = textLayout('cowo bingung', 52, 32, { jit: 0.6 });
  const tA = TL.title, dA = 1.1, tB = tA + 1.2, dB = 0.6;
  LAB.push({ id: 'title', t0: tA, t1: TL.end, draw(t) {
    if (t < tA) return null;
    const x = (W - TT.tot) / 2, y = 300;
    textDraw(TT, x, y, seg(t, tA, dA));
    textDraw(TB, (W - TB.tot) / 2, y + 80, seg(t, tB, dB), 0.85);
    ik.save(); ik.globalAlpha = 0.7; pline(ik, curve((W - TB.tot) / 2 - 10, y + 106, (W + TB.tot) / 2 + 10, y + 102, -0.02), seg(t, tB + dB, 0.3), 2.4, 77); ik.restore();
    return { x0: x, y0: y - 90, x1: x + TT.tot, y1: y + 110, text: 'CACING & HUJAN · cowo bingung' };
  } });
  EVX.push({ t: tA, type: 'write', d: dA, at: () => [W / 2, 0] }, { t: tB, type: 'write', d: dB, at: () => [W / 2, 0] }, { t: tB + dB, type: 'line', d: 0.3, at: () => [W / 2, 0] });
}

// ---------------------------------------------------------------- rain: short cobalt pencil strokes, a new drawing 12 times a second
const rainAmt = t => t < K.L9 - .3 ? 1 : lerp(1, 0.16, seg(t, K.L9 - .3, 2.6));
function drawRain(t, vs, ir) {
  if (ir && ir.inner && ir.r > 900) return;                 // inside the magnifier: underground
  const v = vs.main; let lim = H;
  if (!v.rainAll) { setCamera(v); lim = proj(V(v.pos.x, 0.02, 0.0))[1] + 30; }
  if (lim <= 0) return;
  const fr = Math.floor(t * 12), R = mulberry(9000 + fr), n = Math.round(150 * rainAmt(t) * Math.min(1, lim / H));
  for (let i = 0; i < n; i++) {
    const len = 34 + R() * 54, x = R() * (W + 120) - 20, y = R() * (lim - len * 0.6) - len * 0.4;
    if (y + len > CAP_Y - 90 && y < CAP_Y + 90) continue;
    pline(cl, [[x, y], [x - 0.22 * len, y + len]], 1, 2.2 + R() * 1.2, fr * 7 + i, 0.55 + 0.25 * R(), BLUE);
  }
}

// the spoken word: its own coloured-pencil canvas, laid over the paper slip (the shared colour canvas sits under paper)
const hiC = document.createElement('canvas'); hiC.width = W; hiC.height = H; const hi = hiC.getContext('2d'), hiT = new THREE.CanvasTexture(hiC);
// ---------------------------------------------------------------- captions: chunks of ≤3 words on a paper slip; the word being spoken in red pencil
const CAP_Y = 1585, CAP_SIZE = 72, CHUNKS = [];
function buildChunks(WORDS) {
  for (const { id, text } of LINES) {
    let ws = (WORDS && WORDS[id] || []).map(([w, a, b]) => ({ w: w.replace(/[“”"]/g, ''), t0: K[id] + a, t1: K[id] + b }));
    if (!ws.length) { const tk = text.split(/\s+/), d = DURS[id] / tk.length; ws = tk.map((w, i) => ({ w, t0: K[id] + i * d, t1: K[id] + (i + 1) * d })); }
    let cur = [];
    const flush = () => { if (cur.length) CHUNKS.push({ words: cur, t0: cur[0].t0 - .05, t1: cur[cur.length - 1].t1 + .12 }); cur = []; };
    ws.forEach((w, i) => { cur.push(w); if (cur.length >= 3 || /[.,!?…:]$/.test(w.w) || i === ws.length - 1) flush(); });
  }
  for (let i = 0; i < CHUNKS.length - 1; i++) { const gap = CHUNKS[i + 1].t0 - CHUNKS[i].t1; if (gap < .45) CHUNKS[i].t1 = CHUNKS[i + 1].t0; }
}
function karaoke(t) {
  const c = CHUNKS.find(c => t >= c.t0 && t < c.t1); if (!c) return null;
  let size = CAP_SIZE; ik.save(); ik.font = `${size}px ${FONT}`;
  const sp = () => ik.measureText(' ').width;
  let ws = c.words.map(w => ({ ...w, s: w.w.toUpperCase() })); const tw = () => ws.reduce((a, w) => a + ik.measureText(w.s).width, 0) + sp() * (ws.length - 1);
  while (tw() > W - 150 && size > 40) { size -= 4; ik.font = `${size}px ${FONT}`; }
  const total = tw(), w = total + 64, h = size + 46, x0 = (W - w) / 2, y0 = CAP_Y - h / 2;
  const pop = seg(t, c.t0, 0.1), rot = (hsh(Math.round(c.t0 * 10), 3) - 0.5) * 0.02;
  tg.save(); tg.translate(W / 2, CAP_Y); tg.rotate(rot); tg.translate(-W / 2, -CAP_Y); tg.globalAlpha = 0.94 * pop; tg.fillStyle = '#fff';
  tg.beginPath(); tg.moveTo(x0, y0 + 4); tg.lineTo(x0 + w, y0); tg.lineTo(x0 + w - 3, y0 + h); tg.lineTo(x0 + 3, y0 + h - 3); tg.closePath(); tg.fill(); tg.restore();
  let x = (W - total) / 2; const yb = CAP_Y + size * 0.34;
  cl.save(); cl.font = ik.font; cl.textBaseline = 'alphabetic'; ik.textBaseline = 'alphabetic';
  for (const wd of ws) {
    const on = t >= wd.t0 - .03 && t < wd.t1 + .25;
    for (const c2 of [ik, cl]) { c2.save(); c2.translate(W / 2, CAP_Y); c2.rotate(rot); c2.translate(-W / 2, -CAP_Y); }
    if (on) { hi.globalAlpha = pop; hi.fillStyle = RED; hi.save(); hi.translate(W / 2, CAP_Y); hi.rotate(rot); hi.translate(-W / 2, -CAP_Y); hi.font = ik.font; hi.textBaseline = 'alphabetic'; hi.fillText(wd.s, x, yb); hi.restore(); }
    else { ik.globalAlpha = pop; ik.fillStyle = '#000'; ik.fillText(wd.s, x, yb); }
    ik.restore(); cl.restore();
    x += ik.measureText(wd.s).width + sp();
  }
  cl.restore(); ik.restore();
  return { x0, y0, x1: x0 + w, y1: y0 + h, text: c.words.map(w => w.w).join(' ') };
}
function drawOverlay(t, vs, ir) {
  for (const c of [tg, ik, cl, hi]) { c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, W, H); }
  TXT.length = 0;
  drawRain(t, vs, ir);
  for (const el of LAB) { const r = el.draw(t); if (r && r.x1 > 0 && r.x0 < W && r.y1 > 0 && r.y0 < H) TXT.push({ id: el.id || 'q', ...r }); }
  drawRing(ir);
  const cap = karaoke(t); if (cap) TXT.push({ id: 'cap', ...cap });
  tagT.needsUpdate = true; inkT.needsUpdate = true; colT.needsUpdate = true; hiT.needsUpdate = true;
}
function drawRing(ir) {
  if (!ir || ir.ringA <= 0.01) return;
  const n = 140, pts = [], pts2 = [];
  for (let i = 0; i <= n; i++) { const a = -Math.PI * 0.6 + i / n * Math.PI * 2; pts.push([ir.cx + Math.cos(a) * ir.r, ir.cy + Math.sin(a) * ir.r]); pts2.push([ir.cx + Math.cos(a + 0.05) * (ir.r + 7), ir.cy + Math.sin(a + 0.05) * (ir.r + 7)]); }
  tg.save(); tg.globalAlpha = 0.5 * ir.ringA; pline(tg, pts, ir.ring, 12, 301); tg.restore();
  pline(ik, pts, ir.ring, 3.2, 311, 0.95 * ir.ringA);
  pline(ik, pts2, ir.ring, 1.6, 321, 0.55 * ir.ringA);
}
const POST_FS = /* glsl */`
uniform sampler2D tA, tL, tD, tR, tFoc; uniform vec2 uRes, uRdC; uniform float uSS, uTime, uBoil, uRdT, uRdK;
varying vec2 vUv;
float h21(vec2 p){ p = fract(p*vec2(123.34, 456.21)); p += dot(p, p+45.32); return fract(p.x*p.y); }
vec2 h22(vec2 p){ float n = h21(p); return vec2(n, h21(p+n*17.31+3.7)); }
float vn(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f);
  return mix(mix(h21(i),h21(i+vec2(1,0)),f.x), mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x), f.y); }
float fbm(vec2 p){ float s=0.0, a=0.5; for(int i=0;i<4;i++){ s+=a*vn(p); p=p*2.03+17.1; a*=0.5; } return s; }
// paper tooth: fine grain + laid fibres + soft cockling
float tooth(vec2 p){
  float a = vn(p*0.68);
  vec2 q = mat2(0.94,-0.34,0.34,0.94)*p;
  float b = vn(q*vec2(0.11,0.85));
  float c = vn(p*0.23+3.1);
  return clamp(0.48*a + 0.3*b + 0.22*c, 0.0, 1.0);
}
float cov(float pr, float t){ return smoothstep(t-0.17, t+0.17, pr); }
float ramp(float e, float a, float b){ return clamp((e-a)/(b-a), 0.0, 1.0); }
// one pencil layer: patches of short parallel strokes, each patch slightly re-angled.
// amt (0..1) = how much of the layer has been drawn so far: each stroke has its own turn.
float hatch(vec2 p, float ang, float sp, float cs, float seed, float jit, float amt){
  if(amt <= 0.0) return 0.0;
  vec2 g = floor(p/cs); float acc = 0.0;
  for(int j=-1;j<=1;j++) for(int i=-1;i<=1;i++){
    vec2 c = g + vec2(float(i), float(j)); vec2 h = h22(c + seed*7.13);
    vec2 ctr = (c + 0.15 + 0.7*h)*cs;
    float a0 = ang + (h.x-0.5)*jit;
    vec2 d = vec2(cos(a0), sin(a0)), n = vec2(-d.y, d.x);
    vec2 q = p - ctr; float u = dot(q,d), v = dot(q,n);
    v += u*u*(h.y-0.5)*0.006;
    float w = 1.0 - smoothstep(cs*0.45, cs*0.92, length(q));
    float k = floor(v/sp), f = fract(v/sp);
    float r = h21(vec2(k, dot(c, vec2(7.0,13.0)) + seed));
    float r2 = h21(vec2(k*1.7 + seed, c.x - c.y*3.0));
    if(amt < 1.0){ float turn = h21(vec2(k*0.61 + seed*3.3, dot(c, vec2(3.1, 5.7)))); w *= step(turn, amt); }
    float L = cs*(0.75 + 0.7*r);
    float uu = u - (r2-0.5)*cs*0.7;
    float taper = smoothstep(-L*0.5, -L*0.5 + L*0.2, uu) * (1.0 - smoothstep(L*0.5 - L*0.3, L*0.5, uu));
    float hw = sp*(0.26 + 0.2*r2);
    float dd = abs(f-0.5)*sp;
    float prof = 1.0 - smoothstep(hw-0.55, hw+0.55, dd);
    float press = (0.72 + 0.28*r) * (0.85 + 0.15*sin(uu*0.08 + r*6.0));
    acc = max(acc, w*prof*taper*press);
  }
  return acc;
}
vec4 gA(vec2 uv){ return texture2D(tA, uv); }
void main(){
  vec2 p = gl_FragCoord.xy / uSS;              // output-pixel coordinates (y up), fixed to the screen
  vec4 A = gA(vUv), Lb = texture2D(tL, vUv), Db = texture2D(tD, vUv), Rb = texture2D(tR, vUv);
  float id = floor(A.a*255.0 + 0.5);
  vec3 alb = A.rgb; float light = Lb.r, vz = Lb.g;
  float ang = atan(Db.g*2.0-1.0, Db.r*2.0-1.0)*0.5;
  float ow = Db.b, dens = Db.a;
  float yN = vUv.y;
  vec2 pa = p; float ev = 100.0;                // anchor coords (strokes stick to surfaces) and time since this surface was drawn
  if(id > 0.5){ pa = Rb.rg; ev = uTime - Rb.b; }
  if(uRdT > -50.0) ev = min(ev, uTime - (uRdT + uRdK*length(p - uRdC)));   // a fresh drawing (the magnifier) spreads out from its centre
  float fo = texture2D(tFoc, vec2((id + 0.5)/32.0, 0.5)).r;            // focus: 1 = fully drawn, lower = a light wash behind
  // things that grow in (roots, worms, stones, hyphae, leaves) arrive already half coloured and finish fast,
  // so the growing tip never reads as a blank white stick on the soil
  if(id > 10.5 && id < 21.5 && id != 14.0 && id != 16.0 && id != 17.0 && id != 19.0) ev = ev*2.2 + 0.32;
  if(id < 0.5){                                 // sky: loose blue wash, clouds left as paper
    float cl = smoothstep(0.40, 0.66, fbm(p*vec2(0.0032, 0.006) + vec2(2.0, 5.0)));   // rain clouds
    alb = mix(vec3(0.76,0.80,0.84), vec3(0.52,0.60,0.71), smoothstep(0.6, 1.0, yN));   // a grey-blue rainy sky
    alb = mix(alb, vec3(0.86,0.87,0.88), cl*0.8);
    light = 0.93; ang = 0.32; ow = 0.0; dens = 0.85*(1.0 - cl*0.75); vz = 0.0;
  }
  float t = tooth(pa);
  alb = mix(mix(vec3(dot(alb, vec3(0.333))), alb, 0.6)*0.35 + vec3(0.62), alb, mix(0.25, 1.0, fo));
  dens *= mix(0.55, 1.0, fo);
  float lum = dot(alb, vec3(0.299, 0.587, 0.114));
  float dark = clamp(1.0 - light, 0.0, 1.0);
  float fog = smoothstep(22.0, 150.0, vz)*0.6;
  vec3 paper = vec3(0.972, 0.955, 0.918) * (0.965 + 0.035*fbm(p*0.006));
  alb = mix(alb, vec3(0.74, 0.82, 0.84), fog*0.35);
  dark *= 1.0 - fog*0.6;
  vec3 pig = clamp(sqrt(alb/paper), 0.0, 1.0);
  vec3 col = paper;
  float hi = smoothstep(0.78, 0.98, light);
  // how far each of the four layers has been drawn on this surface
  float r0 = ramp(ev, 0.0, 0.42), r1 = ramp(ev, 0.10, 0.62)*mix(0.6, 1.0, fo), r2 = ramp(ev, 0.30, 0.90)*fo, r3 = ramp(ev, 0.50, 1.15)*fo*fo;
  vec2 bq = mat2(0.8,-0.6,0.6,0.8)*pa;
  float g0 = smoothstep(0.0, 0.14, r0*1.2 - vn(bq*vec2(0.03, 0.11)));
  // L0 underlayer: soft side-of-the-lead fill
  float c0 = cov((0.52 + 0.28*(1.0-lum) - 0.22*hi) * dens * (1.0 - 0.25*fog), t) * g0;
  col *= mix(vec3(1.0), pig, c0);
  // L1 local colour, strokes along the hatch direction
  float h1 = hatch(pa, ang, 4.4, 40.0, 1.0, 0.55, r1);
  float c1 = cov(h1 * (0.82 + 0.4*(1.0-lum) - 0.25*hi) * dens * (1.0 - 0.35*fog), t*0.92);
  col *= mix(vec3(1.0), pig, c1);
  // L2 shading: cross strokes in a darker, cooler version of the colour
  vec3 sh = clamp(alb*alb*vec3(0.95, 0.92, 1.08) + vec3(0.0, 0.0, 0.03), 0.0, 1.0);
  float h2 = hatch(pa, ang + 1.0, 3.8, 34.0, 2.0, 0.6, r2);
  float c2 = cov(h2 * smoothstep(0.1, 0.6, dark) * 1.3 * dens, t);
  col *= mix(vec3(1.0), sqrt(sh), c2);
  // L3 deepest accents: sepia/indigo, a third angle
  float h3 = hatch(pa, ang - 0.55, 3.2, 26.0, 3.0, 0.4, r3);
  float c3 = cov(h3 * smoothstep(0.42, 0.85, dark) * 1.15 * dens, t*1.05);
  col *= mix(vec3(1.0), mix(vec3(0.46, 0.36, 0.34), vec3(0.36, 0.38, 0.5), 0.35), c3);

  // contour lines: id / depth / normal breaks, sampled through a wobble anchored to the surface,
  // plus a small boil (a new drawing every 2 frames, 3 drawings cycled)
  vec2 px = 1.0/uRes;
  vec2 bo = vec2(uBoil*3.7, uBoil*1.9);
  vec2 wob = (vec2(vn(pa*0.045), vn(pa*0.045 + 9.3)) - 0.5) * 2.0 + (vec2(vn(pa*0.07 + bo), vn(pa*0.07 + 5.1 + bo)) - 0.5) * 1.5;
  vec2 uv0 = vUv + wob*uSS*px;
  vec4 A0 = gA(uv0), L0 = texture2D(tL, uv0); float ow0 = texture2D(tD, uv0).b;
  float id0 = floor(A0.a*255.0 + 0.5);
  float e = 0.0;
  for(int k=0;k<4;k++){
    vec2 o = k==0 ? vec2(1,0) : k==1 ? vec2(-1,0) : k==2 ? vec2(0,1) : vec2(0,-1);
    vec2 uv1 = uv0 + o*1.25*uSS*px;
    vec4 A1 = gA(uv1), L1 = texture2D(tL, uv1); float ow1 = texture2D(tD, uv1).b;
    float id1 = floor(A1.a*255.0 + 0.5);
    float de = step(0.5, abs(id1 - id0));
    float z0 = max(L0.g, 1e-3), z1 = max(L1.g, 1e-3);
    if(id0 < 0.5) z0 = 400.0; if(id1 < 0.5) z1 = 400.0;
    de = max(de, smoothstep(0.012, 0.035, abs(z1 - z0)/min(z0, z1)));
    de = max(de, 0.6*smoothstep(0.35, 0.75, length(L1.ba - L0.ba)*2.0));
    float wgt = (z1 < z0) ? ow1 : ow0;     // the nearer surface owns the line
    e = max(e, de * wgt);
  }
  // lines appear with their surface; soil horizons are pencilled in faintly from the start
  float ev0 = id0 > 0.5 ? uTime - texture2D(tR, uv0).b : 100.0;
  if(uRdT > -50.0) ev0 = min(ev0, uTime - (uRdT + uRdK*length(p - uRdC)) + 0.1);
  float fo0 = texture2D(tFoc, vec2((id0 + 0.5)/32.0, 0.5)).r;
  float lg = smoothstep(0.0, 0.12, ramp(ev0, -0.05, 0.3)*1.15 - vn(pa*0.035 + 2.0));
  if(id0 > 5.5 && id0 < 10.5) lg = max(lg, 0.4);
  e *= lg * (1.0 - fog*0.55) * mix(0.3, 1.0, fo0);
  vec3 lineCol = mix(alb*0.32, vec3(0.20, 0.14, 0.11), 0.55);
  float lc = cov(e * (0.62 + 0.38*vn(pa*0.11 + 4.0)), t*0.72);
  col *= mix(vec3(1.0), lineCol, lc*0.82);

  float lu = dot(col, vec3(0.299, 0.587, 0.114));
  col = clamp(mix(vec3(lu), col, 1.12), 0.0, 1.0);
  gl_FragColor = vec4(col, 1.0);
}`;
const COMP_FS = /* glsl */`
uniform sampler2D tV1, tV2, tTag, tInk, tCol, tHi; uniform vec4 uIris; uniform vec2 uLabOff; uniform float uSS, uLabS;
varying vec2 vUv;
float h21(vec2 p){ p = fract(p*vec2(123.34, 456.21)); p += dot(p, p+45.32); return fract(p.x*p.y); }
float vn(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f);
  return mix(mix(h21(i),h21(i+vec2(1,0)),f.x), mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x), f.y); }
float tooth(vec2 p){
  float a = vn(p*0.68); vec2 q = mat2(0.94,-0.34,0.34,0.94)*p; float b = vn(q*vec2(0.11,0.85)); float c = vn(p*0.23+3.1);
  return clamp(0.48*a + 0.3*b + 0.22*c, 0.0, 1.0);
}
float cov(float pr, float t){ return smoothstep(t-0.17, t+0.17, pr); }
void main(){
  vec2 p = gl_FragCoord.xy / uSS;                         // output pixels, y up
  vec3 col = texture2D(tV1, vUv).rgb;
  if(uIris.w > 0.5){                                      // the magnifier: inside the ring, the other view
    vec2 c = vec2(uIris.x, ${H}.0 - uIris.y);
    float d = length(p - c);
    col = mix(texture2D(tV2, vUv).rgb, col, smoothstep(uIris.z - 0.8, uIris.z + 0.8, d));
  }
  vec2 pl = p*uLabS + uLabOff; float tl = tooth(pl);
  // coloured pencil (amber path), paper (tags, slips, halos), graphite (writing, lines)
  vec4 cc = texture2D(tCol, vUv);
  if(cc.a > 0.0) col *= mix(vec3(1.0), cc.rgb/max(cc.a, 1e-3), cc.a*(0.75 + 0.25*cov(0.85, tl)));
  float tag = texture2D(tTag, vUv).a, ink = texture2D(tInk, vUv).a;
  if(tag + ink > 0.0){
    vec3 tp = vec3(0.975, 0.95, 0.88) * (0.955 + 0.045*tl);
    col = mix(col, tp, tag);
    col *= mix(vec3(1.0), vec3(0.22, 0.17, 0.14), ink * (0.82 + 0.18*cov(0.8, tl*0.6)));
  }
  vec4 hc = texture2D(tHi, vUv);                          // the spoken caption word, coloured pencil over the paper slip
  if(hc.a > 0.0) col = mix(col, hc.rgb*(0.9 + 0.1*tl), hc.a*(0.8 + 0.2*cov(0.75, tl*0.6)));
  gl_FragColor = vec4(col, 1.0);
}`;
const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2));
const qScene = new THREE.Scene(); qScene.add(quad);
const qCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
const QVS = `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;
const focData = new Float32Array(32 * 4), focTex = new THREE.DataTexture(focData, 32, 1, THREE.RGBAFormat, THREE.FloatType);
focTex.minFilter = focTex.magFilter = THREE.NearestFilter;
const postMat = new THREE.ShaderMaterial({
  vertexShader: QVS, fragmentShader: POST_FS,
  uniforms: { tA: { value: rtA.texture }, tL: { value: rtL.texture }, tD: { value: rtD.texture }, tR: { value: rtR.texture }, tFoc: { value: focTex },
    uRes: { value: new THREE.Vector2(IW, IH) }, uSS: { value: SS }, uTime: SHARED.uTime, uBoil: { value: 0 },
    uRdT: { value: -100 }, uRdC: { value: new THREE.Vector2() }, uRdK: { value: 0 } },
});
const compMat = new THREE.ShaderMaterial({
  vertexShader: QVS, fragmentShader: COMP_FS,
  uniforms: { tV1: { value: rtP1.texture }, tV2: { value: rtP2.texture }, tTag: { value: tagT }, tInk: { value: inkT }, tCol: { value: colT }, tHi: { value: hiT },
    uIris: { value: new THREE.Vector4() }, uLabOff: { value: new THREE.Vector2() }, uLabS: { value: 1 }, uSS: { value: SS } },
});
const downMat = new THREE.ShaderMaterial({
  vertexShader: QVS, uniforms: { tP: { value: rtC.texture }, uPx: { value: new THREE.Vector2(1 / IW, 1 / IH) } },
  fragmentShader: `uniform sampler2D tP; uniform vec2 uPx; varying vec2 vUv;
  void main(){ vec3 c = texture2D(tP, vUv).rgb*0.5 + 0.125*(texture2D(tP, vUv+vec2(uPx.x*1.5,0.)).rgb + texture2D(tP, vUv-vec2(uPx.x*1.5,0.)).rgb + texture2D(tP, vUv+vec2(0.,uPx.y*1.5)).rgb + texture2D(tP, vUv-vec2(0.,uPx.y*1.5)).rgb);
  gl_FragColor = vec4(c, 1.0); }`,
});

// ---------------------------------------------------------------- render
function pass(n, rt, clear) {
  SHARED.uPass.value = n;
  renderer.setRenderTarget(rt);
  renderer.setClearColor(new THREE.Color(clear[0], clear[1], clear[2]), clear[3]);
  renderer.clear(true, true, true);
  renderer.render(scene, camera);
}
function renderView(v, out) {
  setCamera(v);
  const hide = v.hide || [];
  for (const o of scene.children) o.visible = !hide.includes(o.material.uniforms.uId.value) && o.userData.on !== false;
  focData.fill(1); for (const [k, f] of Object.entries(v.focus || {})) focData[+k * 4] = f;
  focTex.needsUpdate = true;
  const rd = v.redraw; postMat.uniforms.uRdT.value = rd ? rd.t : -100;
  if (rd) { postMat.uniforms.uRdC.value.set(rd.cx, H - rd.cy); postMat.uniforms.uRdK.value = rd.k; }
  pass(0, rtA, [0, 0, 0, 0]);
  pass(1, rtL, [1, 400, 0.5, 0.5]);
  pass(2, rtD, [Math.cos(0.64) * 0.5 + 0.5, Math.sin(0.64) * 0.5 + 0.5, 0, 0.6]);
  pass(3, rtR, [0, 0, -100, 0]);
  const dbg = QS.get('dbg');
  if (dbg) { quad.material = downMat; downMat.uniforms.tP.value = [rtA, rtL, rtD, rtR][+dbg].texture; renderer.setRenderTarget(out); renderer.render(qScene, qCam); downMat.uniforms.tP.value = rtC.texture; return; }
  quad.material = postMat; renderer.setRenderTarget(out); renderer.render(qScene, qCam);
}
function labelTooth(v) {                      // paper tooth for overlay marks: the page plane seen by the reference vs the current camera
  setCamera(v);
  const P0 = V(camera.position.x, camera.position.y, 0.3), P1 = P0.clone().add(V(1, 1, 0));
  const a0 = P0.clone().project(refCam), b0 = P0.clone().project(camera), a1 = P1.clone().project(refCam), b1 = P1.clone().project(camera);
  const sc = (a1.x - a0.x) / (b1.x - b0.x);
  compMat.uniforms.uLabS.value = sc;
  compMat.uniforms.uLabOff.value.set((a0.x * 0.5 + 0.5) * W - sc * (b0.x * 0.5 + 0.5) * W, (a0.y * 0.5 + 0.5) * H - sc * (b0.y * 0.5 + 0.5) * H);
}

// ---------------------------------------------------------------- render
function renderFilm(t) {
  const f = Math.round(t * FPS); BOIL = Math.floor(f / 2) % 3;
  postMat.uniforms.uBoil.value = BOIL;
  const only = QS.get('only'); if (only) scene.children.forEach(o => o.visible = only.split(',').includes(String(o.material.uniforms.uId.value)));
  const tt = QS.get('all') ? 100 : t;
  SHARED.uTime.value = tt;
  SHARED.uWindT.value = Math.floor(t * 12) / 12;
  updateMovers(t);
  const vs = views(t);
  renderView(vs.main, rtP1);
  if (vs.inset) renderView(vs.inset, rtP2);
  const ir = vs.iris;
  compMat.uniforms.uIris.value.set(ir ? ir.cx : 0, ir ? ir.cy : 0, ir ? ir.r : 0, ir && ir.inner && vs.inset ? 1 : 0);
  drawOverlay(tt, vs, ir);
  labelTooth(ir && ir.inner && ir.r > 900 ? vs.inset : vs.main);
  quad.material = compMat; renderer.setRenderTarget(rtC); renderer.render(qScene, qCam);
  quad.material = downMat; downMat.uniforms.tP.value = rtC.texture; renderer.setRenderTarget(null); renderer.render(qScene, qCam);
  setCamera(vs.main);
}
export function render(t) { renderFilm(t); }
export function TEXTS(t) { renderFilm(t); return TXT.map(x => ({ id: x.id, text: x.text, x0: x.x0, y0: x.y0, x1: x.x1, y1: x.y1 })); }
let EV = [];
export async function init() {
  LINES = (await (await fetch('lines.json')).json()).items.map(({ id, text }) => ({ id, text }));
  try { Object.assign(DURS, await (await fetch('out/vo/dur.json')).json()); } catch (e) { }
  for (const { id, text } of LINES) if (!(DURS[id] > 0)) DURS[id] = Math.max(1.5, text.length / 14);   // before the voice exists
  timeline(); burrowInit(); camInit(); buildWorld();
  GLY = await (await fetch('glyphs.json')).json();
  let WORDS = null; try { WORDS = await (await fetch('out/vo/words.json')).json(); } catch (e) { }
  buildChunks(WORDS);
  buildLabels();
  // events for the mix (film seconds)
  const E = [];
  const panAt = (t, at) => clamp(at(t)[0] / W * 2 - 1, -1, 1);
  for (const e of EVX) E.push({ t: +e.t.toFixed(3), type: e.type, d: e.d, pan: +panAt(e.t + e.d / 2, e.at).toFixed(3) });
  for (const [k, r] of Object.entries(REV)) for (let i = 0; i < 4; i++)
    E.push({ t: +(r[0] + r[1] * i / 4).toFixed(3), type: 'color', d: +(r[1] / 4 + 0.45).toFixed(3), pan: +(-0.7 + 1.4 * (i + 0.5) / 4).toFixed(3), layer: k });
  STATIC.forEach(([x, , , , rv]) => E.push({ t: +rv.toFixed(3), type: 'worm', d: 0.4, pan: +clamp(x / 2, -1, 1).toFixed(3) }));
  SURF.slice(1).forEach(([x, , , , rv]) => E.push({ t: +rv.toFixed(3), type: 'worm', d: 0.3, pan: +clamp((x - 1) / 2, -1, 1).toFixed(3) }));
  E.push({ t: TL.mole, type: 'mole', d: 0.6, pan: -0.3 });
  E.push({ t: TL.circle, type: 'line', d: 0.45, pan: -0.1 }, { t: TL.pop, type: 'pop', d: 0.1, pan: 0 }, { t: TL.pop, type: 'color', d: 1.3, pan: 0.2 });
  E.push({ t: TL.irisIn[0], type: 'line', d: 0.8, pan: 0.1 }, { t: TL.irisIn[1], type: 'pop', d: 0.1, pan: 0.2 });
  E.push({ t: TL.crawl[0], type: 'crawl', d: +(TL.crawl[1] - TL.crawl[0]).toFixed(3), pan: 0.2 });
  E.push({ t: TL.cut1, type: 'cut', d: 0, pan: 0 }, { t: TL.cut5, type: 'cut', d: 0, pan: 0 }, { t: TL.many, type: 'many', d: 1.5, pan: 0 }, { t: TL.title, type: 'title', d: 2, pan: 0 });
  for (const { id } of LINES) E.push({ t: +K[id].toFixed(3), type: 'vo', id, d: +DURS[id].toFixed(3) });
  for (let t = 0; t <= DUR; t += 0.1) {
    const vs = views(t), v = vs.main, ir = vs.iris, inner = ir && ir.inner && ir.r > 900;
    let vis = 1; if (inner || v.hide) vis = 0; else if (!v.rainAll) { setCamera(v); vis = clamp((proj(V(v.pos.x, 0.02, 0))[1] + 30) / H, 0, 1); }
    E.push({ t: +t.toFixed(2), type: 'cam', y: +v.pos.y.toFixed(3), under: v.pos.y < 0 || inner || v.hide ? 1 : 0, close: inner || v.hide ? 1 : 0, rain: +(vis * rainAmt(t)).toFixed(3) });
  }
  E.sort((a, b) => a.t - b.t);
  EV = E;
  renderFilm(0);
}
export { DUR, EV };
