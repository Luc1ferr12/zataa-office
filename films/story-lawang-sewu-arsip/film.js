// Lawang Sewu (Archive Light Table, 9:16) — Zaa Story example. One continuous camera over one backlit table with five
// real KITLV photographs (CC BY 4.0, scans/ — fetched by tools/fonts.sh). A loupe lands on one print per line; twice it
// pushes in until the lens fills the frame. Picture: one WebGL2 fragment shader (table, prints, the loupe), adapted from
// the library demo styles/archive-lighttable/demo/film.js (MIT, LemoLab); marks, readings, captions on a 2D canvas above.
// Timeline from the voice: lines.json L1..L8, out/vo/dur.json (line lengths), out/vo/words.json (word times → karaoke).

const W = 1080, H = 1920;
const ORANGE = '#ff5a1f', INK = '#15171a', PAPERW = 'rgba(250,250,247,0.97)', PAPERD = 'rgba(250,250,247,0.72)';

// ---------------- helpers ----------------
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const seg = (t, a, b) => clamp((t - a) / (b - a), 0, 1);
const ss = x => x * x * (3 - 2 * x);
const eio = x => x < .5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
const eo = x => 1 - Math.pow(1 - x, 3);
const lerp = (a, b, x) => a + (b - a) * x;
const lerp2 = (a, b, x) => [lerp(a[0], b[0], x), lerp(a[1], b[1], x)];
function track(keys) {                              // monotone cubic (Fritsch–Carlson), [t, v]
  keys = keys.slice().sort((a, b) => a[0] - b[0]);
  for (let i = 1; i < keys.length; i++) if (keys[i][0] <= keys[i - 1][0]) keys[i] = [keys[i - 1][0] + 1e-3, keys[i][1]];
  const n = keys.length, d = [], m = [];
  for (let i = 0; i < n - 1; i++) d.push((keys[i + 1][1] - keys[i][1]) / (keys[i + 1][0] - keys[i][0]));
  for (let i = 0; i < n; i++) m.push(i === 0 || i === n - 1 ? 0 : (d[i - 1] * d[i] <= 0 ? 0 : (d[i - 1] + d[i]) / 2));
  for (let i = 0; i < n - 1; i++) {
    if (d[i] === 0) { m[i] = m[i + 1] = 0; continue; }
    const a = m[i] / d[i], b = m[i + 1] / d[i], s = a * a + b * b;
    if (s > 9) { const k = 3 / Math.sqrt(s); m[i] = k * a * d[i]; m[i + 1] = k * b * d[i]; }
  }
  return t => {
    if (t <= keys[0][0]) return keys[0][1];
    if (t >= keys[n - 1][0]) return keys[n - 1][1];
    let i = 0; while (t > keys[i + 1][0]) i++;
    const h = keys[i + 1][0] - keys[i][0], u = (t - keys[i][0]) / h, u2 = u * u, u3 = u2 * u;
    return (2 * u3 - 3 * u2 + 1) * keys[i][1] + (u3 - 2 * u2 + u) * h * m[i] + (-2 * u3 + 3 * u2) * keys[i + 1][1] + (u3 - u2) * h * m[i + 1];
  };
}
const track2 = keys => { const x = track(keys.map(k => [k[0], k[1][0]])), y = track(keys.map(k => [k[0], k[1][1]])); return t => [x(t), y(t)]; };
const rot = (v, a) => { const c = Math.cos(a), s = Math.sin(a); return [c * v[0] - s * v[1], s * v[0] + c * v[1]]; };

// ---------------- the table ----------------
// c: centre (world), r: rotation (deg), k: world units per texture px, size: texture px. Laid top to bottom in the
// order the camera first needs them: B (1909) above A (the main print), then D, C, E going down.
const IT = {
  B: { c: [-380, -3150], r: 3.0, k: 1.75, size: [1920, 1349], f: 'kitlv-31972.jpg' },     // Kantoor NIS, c. 1909
  A: { c: [0, 0], r: -1.2, k: 1.0, size: [3840, 2813], f: 'kitlv-84281.jpg' },             // Kantoor NIS, album 1916–1927
  D: { c: [420, 3050], r: -2.4, k: 0.85, size: [3840, 2810], f: 'kitlv-117572.jpg' },      // NIS (rechts), c. 1915
  C: { c: [-320, 5900], r: 2.0, k: 0.85, size: [3840, 2769], f: 'kitlv-68946.jpg' },       // Wilhelminaplein, 1920–21
  E: { c: [300, 8700], r: -1.5, k: 0.85, size: [3840, 2516], f: 'kitlv-d13345.jpg' },      // Tugu Muda, 1979 (colour slide)
};
const ORDER = ['B', 'A', 'D', 'C', 'E'];
const toW = (it, p) => { const o = rot([(p[0] - it.size[0] / 2) * it.k, (p[1] - it.size[1] / 2) * it.k], it.r * Math.PI / 180); return [it.c[0] + o[0], it.c[1] + o[1]]; };
const TABLE_LO = [-3700, -4900], TABLE_HI = [3700, 10350], TABLE_C = [0, 2700];

// points on the photographs (texture px, read off the scans)
const A_ENT = toW(IT.A, [1640, 1840]), A_GABLE = toW(IT.A, [1520, 1180]), A_TOWER = [1270, 980];
const B_PT = toW(IT.B, [930, 620]), B_PT2 = toW(IT.B, [1050, 700]);
const A_WING = toW(IT.A, [3020, 1830]), A_WING2 = toW(IT.A, [3150, 1850]);
const D_PT = toW(IT.D, [3020, 1300]), D_PT2 = toW(IT.D, [3100, 1250]);
const C_PT = toW(IT.C, [2350, 1700]), C_PT2 = toW(IT.C, [2600, 1650]);
const E_TUGU = toW(IT.E, [1075, 960]), E_TUGU2 = toW(IT.E, [1110, 860]);
// doorways counted in L4 (arches and doors on the ground and first floors of the main print)
const ARCH = [];
for (const x of [415, 480, 545, 610, 675, 740, 805, 870, 935, 1000, 1070]) ARCH.push([x, 1985]);
for (const x of [1440, 1640, 1840, 2230, 2480]) ARCH.push([x, 1990]);
for (const x of [2660, 2820, 2975, 3130, 3285, 3430, 3560]) ARCH.push([x, 1950]);
for (const x of [1600, 1700, 1810, 2310, 2520, 2600]) ARCH.push([x, 1560]);
for (const x of [2850, 2990, 3120, 3250, 3380, 3500]) ARCH.push([x, 1680]);

const LENS_RW = 820, MAG = 2.5, Z0 = 0.25, ZPUSH = 1.5;

// ---------------- timeline (filled by init) ----------------
const LINES = [], DURS = {}, K = {};
let DUR_ = 60;
const GAP = { L2: 0.35, L3: 1.15, L4: 1.0, L5: 1.15, L6: 1.0, L7: 1.15, L8: 1.3 };
const END = id => K[id] + DURS[id];
let camC, camLZ, camR, DIVES = [], T = {};
const camAt = t => ({ c: camC(t), z: Math.exp(camLZ(t)), th: camR(t) * Math.PI / 180 });
function w2s(w, cam) { const d = rot([(w[0] - cam.c[0]) * cam.z, (w[1] - cam.c[1]) * cam.z], cam.th); return [W / 2 + d[0], H / 2 + d[1]]; }

function buildTimeline() {
  // the loupe's beats: where it lands, when, and (for the two pushes) when the lens takes the frame
  const B = [];
  const land = (id, lw, lw2, drop, lift, roll, push) => B.push({ id, lw, lw2, drop, lift, roll, push });
  T.light = 0.62;
  land('A', A_ENT, A_GABLE, K.L1 + DURS.L1 * 0.42, END('L2') + 0.55, -1.0,
    { p0: K.L2 - 0.1, p1: K.L2 + 1.1, r0: END('L2') - 0.45, r1: END('L2') + 0.45, S: 0.6, S2: 0.74 });
  land('B', B_PT, B_PT2, K.L3 + 0.3, END('L3') + 0.25, 1.4);
  land('W', A_WING, A_WING2, K.L4 + 0.3, END('L4') + 0.25, -0.8);
  land('D', D_PT, D_PT2, K.L5 + 0.3, END('L5') + 0.25, 1.2);
  land('C', C_PT, C_PT2, K.L6 + 0.3, END('L6') + 0.25, -1.4);
  land('E', E_TUGU, E_TUGU2, K.L7 + 0.25, END('L7') + 0.6, 0.6,
    { p0: K.L7 + 0.7, p1: K.L7 + 1.9, r0: END('L7') - 0.35, r1: END('L7') + 0.5, S: 0.92, S2: 1.12 });
  T.beats = B;
  T.dim0 = END('L4') + 0.25; T.undim0 = END('L6') + 0.25;
  T.pull = END('L7') + 0.65; T.index = K.L8 + 0.5; T.end = K.L8 + DURS.L8 * 0.55;
  // camera keys: t, centre, zoom, roll (deg)
  const ck = [[0, [A_ENT[0] + 500, A_ENT[1] - 2500], 0.135, -2.5], [T.light + 0.3, [A_ENT[0] + 420, A_ENT[1] - 2150], 0.145, -2.3]];
  for (const b of B) {
    ck.push([b.drop - 0.05, b.lw, Z0, b.roll]);
    if (b.push) { ck.push([b.push.p0, b.lw, Z0 * 1.02, b.roll], [b.push.p1, b.lw, ZPUSH, b.roll], [b.push.r0, b.lw, ZPUSH, b.roll], [b.push.r1, b.lw, Z0 * 1.02, b.roll]); }
    ck.push([b.lift, b.lw, Z0 * 0.985, b.roll]);
  }
  ck.push([T.pull + 2.2, TABLE_C, 0.118, 0], [DUR_ + 0.5, [TABLE_C[0], TABLE_C[1] + 60], 0.115, 0]);
  camC = track2(ck.map(k => [k[0], k[1]])); camLZ = track(ck.map(k => [k[0], Math.log(k[2])])); camR = track(ck.map(k => [k[0], k[3]]));
  // inside the lens: scale S (screen px per world unit) and centre, starting and ending at the physical loupe
  DIVES = B.map(b => {
    const ph = t => camAt(t).z * MAG;
    const sk = [[b.drop, ph(b.drop)]], ckk = [[b.drop, b.lw]];
    if (b.push) {
      sk.push([b.push.p1, b.push.S], [b.push.r0, b.push.S2]); ckk.push([b.push.p1, b.lw], [b.push.r0, b.lw2]);
      sk.push([b.push.r1, ph(b.push.r1)]); ckk.push([b.push.r1, b.lw2]);
    } else { sk.push([b.drop + 0.5, ph(b.drop)], [b.lift - 0.35, ph(b.drop) * 1.14]); ckk.push([b.drop + 0.5, b.lw], [b.lift - 0.35, b.lw2]); }
    sk.push([b.lift, ph(b.lift)]); ckk.push([b.lift, b.push ? b.lw2 : b.lw2]);
    return { ...b, tDrop: b.drop, tLift: b.lift, S: track(sk), C: track2(ckk) };
  });
}

function shot(t) {
  const cam = camAt(t);
  let dv = null; for (const d of DIVES) if (t >= d.tDrop - 0.4 && t <= d.tLift + 0.4) dv = d;
  const st = { cam, t, on: 0, A: 0, lift: 1, ls: [0, 0], R: 0, S: 1, ic: [0, 0], k: 0.16, enter: 0, dive: dv };
  if (dv) {
    const inn = seg(t, dv.tDrop - 0.4, dv.tDrop), out = seg(t, dv.tLift, dv.tLift + 0.4);
    st.on = 1; st.A = eo(inn) * (1 - ss(out)); st.lift = 1 + 0.35 * (1 - eo(inn)) + 0.35 * eo(out);
    st.ls = w2s(dv.lw, cam); st.R = LENS_RW * cam.z * st.lift;
    const tt = clamp(t, dv.tDrop, dv.tLift);
    st.S = dv.S(tt); st.ic = dv.C(tt);
    if (t < dv.tDrop || t > dv.tLift) st.S = cam.z * MAG * st.lift;
    if (dv.push) {
      const p = dv.push;
      st.k = 0.16 * (1 - ss(seg(t, p.p0 + 0.3, p.p1))) + 0.16 * ss(seg(t, p.r0 + 0.3, p.r1));
      st.enter = ss(seg(t, p.p0 + 0.4, p.p1)) * (1 - ss(seg(t, p.r0, p.r0 + 0.8)));
    }
  }
  return st;
}
// inside the lens: world point -> screen (flat: no parallax in this film)
function int2s(w, st) { const q = [(w[0] - st.ic[0]) * st.S, (w[1] - st.ic[1]) * st.S]; const r = rot(q, st.cam.th); return [st.ls[0] + r[0], st.ls[1] + r[1]]; }
function lightAt(t) {
  if (t < T.light) return t < 0.14 ? 0 : t < 0.26 ? 0.55 : t < 0.37 ? 0.08 : t < 0.49 ? 0.8 : 0.45;
  return 1 - 0.48 * ss(seg(t, T.dim0, T.dim0 + 0.9)) + 0.48 * ss(seg(t, T.undim0, T.undim0 + 0.9));
}

// ---------------- WebGL ----------------
let gl, prog, U;
const VS = `#version 300 es
in vec2 p; void main(){ gl_Position = vec4(p, 0., 1.); }`;
const FS = `#version 300 es
precision highp float;
uniform sampler2D tA, tB, tC, tD, tE;
uniform vec4 uA, uB, uC, uD, uE;            // centre.xy, rotation (rad), world per texel
uniform vec2 uCam; uniform float uZ, uRot, uT, uLight;
uniform vec2 uLensC; uniform float uLensR, uLensOn, uLensA, uLift;
uniform vec2 uIntC; uniform float uS, uK, uEnter;
out vec4 o;
float h21(vec2 p){ p = fract(p*vec2(123.34, 456.21)); p += dot(p, p+45.32); return fract(p.x*p.y); }
float vn(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
  return mix(mix(h21(i),h21(i+vec2(1,0)),f.x), mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x), f.y); }
vec2 rot(vec2 v, float a){ float c=cos(a), s=sin(a); return vec2(c*v.x-s*v.y, s*v.x+c*v.y); }
vec4 tg(sampler2D t, vec2 uv, float fpx){ vec2 sz = vec2(textureSize(t, 0)); vec2 f = vec2(fpx)/sz; return textureGrad(t, uv, vec2(f.x, 0.), vec2(0., f.y)); }
vec2 itemUV(vec4 it, sampler2D t, vec2 w){ vec2 sz = vec2(textureSize(t, 0)); return (rot(w - it.xy, -it.z)/it.w + sz*0.5)/sz; }
bool inside(vec2 uv){ return uv.x > 0. && uv.y > 0. && uv.x < 1. && uv.y < 1.; }
vec3 lightTable(vec2 w){
  vec2 lo = vec2(${TABLE_LO.join('.,')}.), hi = vec2(${TABLE_HI.join('.,')}.);
  vec2 d = min(w - lo, hi - w); float e = min(d.x, d.y);
  vec2 cd = (w - vec2(${TABLE_C.join('.,')}.)) / vec2(5200., 12000.);
  float L = (1. - 0.12*dot(cd, cd)) + (vn(w*0.015) - 0.5)*0.010 + (vn(w*0.0021) - 0.5)*0.012;
  vec3 lit = vec3(0.968, 0.976, 0.986)*L*uLight + vec3(0.035, 0.037, 0.04)*(1. - uLight);
  vec3 frame = vec3(0.33, 0.34, 0.35) + 0.05*vn(vec2(w.x*0.002, w.y*0.4)) - 0.14*smoothstep(0., 260., e + 260.);
  vec3 desk = vec3(0.055, 0.058, 0.062) + 0.012*vn(w*0.003);
  return e > 0. ? lit : (e > -260. ? frame : desk);
}
// a photographic print lit from below: the paper base glows at its edge, the silver image reads a little denser
vec3 print_(vec3 L, vec3 tex, vec2 uv){
  vec2 m = min(uv, 1. - uv); float edge = smoothstep(0.0, 0.012, min(m.x, m.y));
  vec3 img = L * pow(tex, vec3(1.12)) * 0.95;
  return mix(L * vec3(1.0, 0.975, 0.93) * 0.9, img, edge) + vec3(0.02)*(1. - uLight);
}
// a colour slide: transmission
vec3 slide(vec3 L, vec3 tex){ return L * pow(tex, vec3(1.05)); }
float speck(vec2 p, float cell, float thr){
  vec2 g = floor(p/cell), f = p/cell - g;
  if (h21(g) < thr) return 0.;
  vec2 c = vec2(.2) + .6*vec2(h21(g+3.1), h21(g+7.7)); float r = .05 + .12*h21(g+1.3);
  return smoothstep(r, r*.35, length(f - c));
}
vec3 scene(vec2 w, bool interior, float fp){
  vec3 L = lightTable(w), col = L; vec2 u;
  u = itemUV(uB, tB, w); if (inside(u)) col = print_(L, tg(tB, u, fp/uB.w).rgb, u);
  u = itemUV(uA, tA, w); if (inside(u)) col = print_(L, tg(tA, u, fp/uA.w).rgb, u);
  u = itemUV(uD, tD, w); if (inside(u)) col = print_(L, tg(tD, u, fp/uD.w).rgb, u);
  u = itemUV(uC, tC, w); if (inside(u)) col = print_(L, tg(tC, u, fp/uC.w).rgb, u);
  u = itemUV(uE, tE, w); if (inside(u)) col = slide(L, tg(tE, u, fp/uE.w).rgb);
  float dd = speck(w, 70., 0.955)*0.5 + speck(w + 31., 19., 0.975)*0.35;
  col *= 1. - dd*(interior ? (1. - uEnter) : 0.8)*0.6;
  return col;
}
void main(){
  vec2 s = vec2(gl_FragCoord.x, ${H}. - gl_FragCoord.y);
  vec2 ctr = vec2(${W / 2}., ${H / 2}.);
  vec2 w = uCam + rot(s - ctr, -uRot) / uZ;
  vec2 dl = s - uLensC; float r = length(dl), rho = r / max(uLensR, 1.);
  vec3 table = scene(w, false, 1. / uZ);
  vec3 col = table;
  if (uLensOn > .5){
    vec2 sd = s - (uLensC + vec2(26., 34.)*(uLift - 1.)*uLensR/120.);
    float sr = length(sd)/uLensR;
    vec3 under = table * (1. - 0.22*(uLift - 1.)/0.35*uLensA*smoothstep(1.55, 1.05, sr));
    vec3 lc;
    if (rho < 1.0){
      vec3 c3;
      for (int i=0;i<3;i++){
        float k = uK*(1. + float(i-1)*0.10);
        vec2 q = dl / (1. + k*rho*rho) * (1. - float(i-1)*0.004*uK/0.16);
        vec2 wi = uIntC + rot(q, -uRot) / uS;
        c3[i] = scene(wi, true, 1. / uS)[i];
      }
      lc = c3;
      lc *= 1. + 0.55*(1. - uLight)*(1. - smoothstep(0.6, 1.0, rho));   // the dimmed table: the lens still gathers light
      lc *= 1. - 0.30*smoothstep(0.78, 1.0, rho)*(1. - uEnter);
      vec2 hp = dl/uLensR - vec2(-0.38, -0.46); lc += vec3(0.06)*exp(-dot(hp,hp)*7.)*(1. - uEnter);
      vec2 hp2 = dl/uLensR - vec2(0.42, 0.50); lc += vec3(0.025)*exp(-dot(hp2,hp2)*14.)*(1. - uEnter);
    } else if (rho < 1.065){
      float u = (rho - 1.0)/0.065; vec2 nd = dl / max(r, 1.);
      float lit = max(0., dot(nd, normalize(vec2(-0.55, -0.83))));
      float bev = exp(-pow((u - 0.18)/0.09, 2.))*0.9 + exp(-pow((u - 0.85)/0.07, 2.))*0.5;
      lc = vec3(0.040, 0.042, 0.046) + vec3(0.62, 0.64, 0.66)*pow(lit, 5.)*bev + 0.05*bev + vn(vec2(atan(dl.y, dl.x)*180., u*4.))*0.02;
    } else if (rho < 1.30){
      float u = (rho - 1.065)/0.235;
      vec2 s2 = uLensC + dl*(0.955 + 0.045*u);
      vec2 w2 = uCam + rot(s2 - ctr, -uRot) / uZ;
      lc = scene(w2, false, 1. / uZ)*0.93 + 0.035*uLight;
      lc *= 1. - 0.45*exp(-pow(u/0.05, 2.));
      lc += vec3(0.20, 0.21, 0.22)*exp(-pow((u - 0.93)/0.035, 2.))*uLight;
      lc *= 1. - 0.25*exp(-pow((u - 1.0)/0.015, 2.));
    } else {
      lc = under * (1. - (0.07*exp(-pow((rho - 1.31)/0.05, 2.)) + 0.03*exp(-pow((rho - 1.3)/0.25, 2.)))*(2. - uLift));
    }
    col = mix(under, lc, uLensA);
  }
  vec2 sv = (s - ctr) / vec2(760., 1180.);
  col *= 1. - 0.10*dot(sv, sv);
  float g = h21(s + fract(uT*24.*0.6180339)*vec2(311.7, 217.3)) - 0.5;
  col += g*(0.018 + 0.016*uEnter);
  o = vec4(clamp(col, 0., 1.), 1.);
}`;
function shd(type, src) { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); return s; }
function tex(unit, src) {
  const t = gl.createTexture(); gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, t);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src);
  gl.generateMipmap(gl.TEXTURE_2D);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  const ext = gl.getExtension('EXT_texture_filter_anisotropic'); if (ext) gl.texParameterf(gl.TEXTURE_2D, ext.TEXTURE_MAX_ANISOTROPY_EXT, 8);
}
const img = src => new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error('missing ' + src + ' (run tools/fonts.sh)')); i.src = src; });
const itU = it => [it.c[0], it.c[1], it.r * Math.PI / 180, it.k];

// ---------------- overlay ----------------
let ov, TXT = [];
function text(c, id, s, x, y, font, color, opt = {}) {
  c.font = font; c.fillStyle = color; c.textBaseline = 'alphabetic'; c.textAlign = opt.align || 'left';
  c.fillText(s, x, y);
  if (id && c.globalAlpha > 0.6) {
    const m = c.measureText(s), wdt = m.width, x0 = opt.align === 'right' ? x - wdt : opt.align === 'center' ? x - wdt / 2 : x;
    const tf = c.getTransform(), p0 = tf.transformPoint({ x: x0, y: y - m.actualBoundingBoxAscent }), p1 = tf.transformPoint({ x: x0 + wdt, y: y + m.actualBoundingBoxDescent });
    TXT.push({ id, text: s, pass: !!opt.pass, x0: Math.min(p0.x, p1.x), y0: Math.min(p0.y, p1.y), x1: Math.max(p0.x, p1.x), y1: Math.max(p0.y, p1.y) });
  }
  c.textAlign = 'left';
  return c.measureText(s).width;
}
function wipe(c, x, y, w, h, k) { c.beginPath(); c.rect(x, y, w * k, h); c.clip(); }
function ring(c, p, r, k, lw = 2.4, col = ORANGE) { c.strokeStyle = col; c.lineWidth = lw; c.beginPath(); c.arc(p[0], p[1], r, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * k); c.stroke(); }
function dot(c, p, r = 3.5, col = ORANGE) { c.fillStyle = col; c.beginPath(); c.arc(p[0], p[1], r, 0, Math.PI * 2); c.fill(); }
function plate(c, x, y, w, h, a = 1) { c.fillStyle = `rgba(14,15,17,${Math.min(0.92, 0.74 * a)})`; c.beginPath(); c.roundRect(x, y, w, h, 4); c.fill(); }
const PM = (s, w = 500) => `${w} ${s}px PM`, PS = (s, w = 500) => `${w} ${s}px PS`, SS = (s, it = false) => `${it ? 'italic ' : ''}500 ${s}px SS`;

// a reading card at the top of the frame: rows of [font, colour, text, id, gap-before]; wipes in from the left
function card(c, t, t0, t1, y, rows, o = {}) {
  const k = seg(t, t0, t0 + 0.45), out = seg(t, t1, t1 + 0.35); if (k <= 0 || out >= 1) return null;
  const x = o.x ?? 64, wmax = o.w ?? 952;
  let h = 34; for (const r of rows) h += (r[4] ?? 0) + parseFloat(r[0].split(' ').slice(-2)[0]) * 1.18;
  h += 20;
  c.save(); c.globalAlpha = 1 - out;
  wipe(c, x - 4, y - 4, wmax + 8, h + 8, eo(k));
  plate(c, x, y, wmax, h, 1.15); c.fillStyle = ORANGE; c.fillRect(x, y, 3, h);
  let yy = y + 34;
  const ready = k >= 1 && out <= 0;
  for (const [f, col, s, id, gap] of rows) {
    yy += (gap ?? 0) + parseFloat(f.split(' ').slice(-2)[0]) * 0.92;
    c.globalAlpha = 1 - out;
    text(c, ready ? id : null, s, x + 32, yy, f, col);
    yy += parseFloat(f.split(' ').slice(-2)[0]) * 0.26;
  }
  c.restore();
  return { x, y, w: wmax, h };
}
// a label pinned to a point: ring + dot, a vertical leader, then text lines above it
function annot(c, t, t0, t1, a, rise, lines, idp) {
  const k = seg(t, t0, t0 + 0.45), out = seg(t, t1, t1 + 0.3); if (k <= 0 || out >= 1) return;
  c.save(); c.globalAlpha = 1 - out;
  const pr = 11 * eo(seg(t, t0, t0 + 0.25)); ring(c, a, pr, 1, 2.4); dot(c, a, 3.5);
  const b = [a[0], a[1] - rise], lk = eo(seg(t, t0 + 0.08, t0 + 0.4));
  c.strokeStyle = ORANGE; c.lineWidth = 2; c.beginPath(); c.moveTo(a[0], a[1] - pr); c.lineTo(a[0], lerp(a[1] - pr, b[1], lk)); c.stroke();
  const tk = eo(seg(t, t0 + 0.35, t0 + 0.8));
  if (tk > 0) {
    let y = b[1] - 18; const bl = [];
    for (let i = lines.length - 1; i >= 0; i--) { const [f, col, s] = lines[i]; c.font = f; bl.push([f, col, s, y, c.measureText(s).width]); y -= parseFloat(f.split(' ').slice(-2)[0]) * 1.2; }
    const top = y, wm = Math.max(...bl.map(q => q[4]));
    const x0 = clamp(b[0] - 24, 40, W - 40 - wm - 48);
    plate(c, x0, top + 4, (wm + 48) * tk, b[1] - top, 1.1);
    c.beginPath(); c.rect(x0, top, (wm + 48) * tk, b[1] - top + 10); c.clip();
    bl.forEach(([f, col, s, yy], j) => { c.globalAlpha = (1 - out); text(c, tk >= 1 && out <= 0 ? `${idp}${j}` : null, s, x0 + 24, yy, f, col); });
  }
  c.restore();
}

// world-anchored tags on the table: number, title, catalogue number (ink on the lit table)
const TAGS = [
  { it: IT.B, no: '01', name: 'Kantor NIS · ±1909', id2: 'KITLV 31972' },
  { it: IT.A, no: '02', name: 'Kantor NIS · ±1927', id2: 'KITLV 84281' },
  { it: IT.D, no: '03', name: 'Kantor NIS (kanan) · ±1915', id2: 'KITLV 117572' },
  { it: IT.C, no: '04', name: 'Wilhelminaplein · 1920–21', id2: 'KITLV 68946' },
  { it: IT.E, no: '05', name: 'Tugu Muda · 1979', id2: 'KITLV D13345' },
];
function tableTags(c, t, st) {
  const cam = st.cam, La = lightAt(t);
  for (const g of TAGS) {
    const a = seg(t, T.light, T.light + 0.6) * (1 - seg(t, T.index - 0.2, T.index + 0.3)) * (0.35 + 0.65 * seg(La, 0.55, 0.95));
    if (a <= 0) continue;
    const it = g.it, corner = toW(it, [0, -60 / it.k]);
    const p = w2s(corner, cam);
    c.save(); c.translate(p[0], p[1]); c.rotate(cam.th + it.r * Math.PI / 180);
    const sc = clamp(cam.z / 0.25, 0.5, 1.4); c.scale(sc, sc); c.globalAlpha = a;
    const w0 = text(c, null, g.no, 0, 0, PM(30), ORANGE);
    const w1 = text(c, null, g.name, w0 + 16, 0, PS(30, 500), INK);
    text(c, null, g.id2, w0 + w1 + 34, 0, PM(24, 400), 'rgba(21,23,26,0.7)');
    c.restore();
  }
}

// ---------------- karaoke captions (≤ 3 words, the spoken word in the signal colour) ----------------
const CHUNKS = [];
function buildChunks(WORDS) {
  for (const [id] of LINES) {
    const ws = (WORDS[id] || []).map(([w, a, b]) => ({ w: w.replace(/[“”"]/g, ''), t0: K[id] + a, t1: K[id] + b }));
    let cur = []; const flush = () => { if (cur.length) CHUNKS.push({ words: cur, t0: cur[0].t0 - .05, t1: cur[cur.length - 1].t1 + .12 }); cur = []; };
    ws.forEach((w, i) => { cur.push(w); if (cur.length >= 3 || /[.,!?…:]$/.test(w.w) || i === ws.length - 1) flush(); });
  }
  for (let i = 0; i < CHUNKS.length - 1; i++) if (CHUNKS[i + 1].t0 - CHUNKS[i].t1 < .45) CHUNKS[i].t1 = CHUNKS[i + 1].t0;
}
const CAP_Y = 1655;
function karaoke(c, t) {
  const q = CHUNKS.find(q => t >= q.t0 && t < q.t1); if (!q) return;
  c.save(); c.font = PS(56, 600); c.textBaseline = 'middle';
  const sp = c.measureText(' ').width, ws = q.words.map(w => ({ ...w, wd: c.measureText(w.w).width }));
  const tw = ws.reduce((a, w) => a + w.wd, 0) + sp * (ws.length - 1);
  const x0 = W / 2 - tw / 2 - 40, pw = tw + 80;
  plate(c, x0, CAP_Y - 52, pw, 104, 1.1); c.fillStyle = ORANGE; c.fillRect(x0, CAP_Y - 52, 3, 104);
  let x = W / 2 - tw / 2;
  for (const w of ws) { c.fillStyle = t >= w.t0 - .03 && t < w.t1 + .25 ? ORANGE : PAPERW; c.fillText(w.w, x, CAP_Y + 2); x += w.wd + sp; }
  c.restore();
}

function overlay(t, st) {
  const c = ov.getContext('2d'); TXT = [];
  c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, W, H);
  const cam = st.cam;
  const lensClip = () => { if (st.on && st.A > 0.5) { c.beginPath(); c.rect(0, 0, W, H); c.arc(st.ls[0], st.ls[1], st.R * 1.31, 0, Math.PI * 2, true); c.clip('evenodd'); } };
  const bt = id => DIVES.find(d => d.id === id);

  // ---- table layer (hidden under the loupe)
  c.save(); lensClip(); tableTags(c, t, st);
  // L4: every doorway on the main print gets a ring, left to right, while the count runs
  const dW = bt('W'), c0 = K.L4 + DURS.L4 * 0.38, c1 = K.L4 + DURS.L4 * 0.9;
  if (t > c0 && t < T.dim0 + 1.0) {
    const fa = 1 - seg(t, dW.tLift + 0.1, dW.tLift + 0.7);
    c.save(); c.globalAlpha = fa;
    ARCH.forEach((p, i) => { const t0 = lerp(c0, c1, i / (ARCH.length - 1)); const k = eo(seg(t, t0, t0 + 0.25)); if (k > 0) ring(c, w2s(toW(IT.A, p), cam), 30 * cam.z / 0.25, k, 2.4); });
    c.restore();
  }
  c.restore();

  // ---- L1: the title
  {
    const t0 = T.light + 0.35, t1 = K.L2 + 0.4;
    const k = seg(t, t0, t0 + 0.5), out = seg(t, t1, t1 + 0.35);
    if (k > 0 && out < 1) {
      c.save(); c.globalAlpha = 1 - out; wipe(c, 60, 130, 960, 300, eo(k));
      plate(c, 64, 134, 952, 270, 1.15); c.fillStyle = ORANGE; c.fillRect(64, 134, 3, 270);
      const rd = k >= 1 && out <= 0;
      text(c, rd ? 't-a' : null, 'SEMARANG · JAWA TENGAH', 100, 196, PM(28), ORANGE);
      text(c, rd ? 't-b' : null, 'Lawang Sewu', 96, 300, SS(96), PAPERW);
      text(c, rd ? 't-c' : null, '“seribu pintu”', 100, 372, SS(40, true), PAPERD);
      const mk = seg(t, K.L1 + DURS.L1 * 0.55, K.L1 + DURS.L1 * 0.55 + 0.3);
      if (mk > 0) {
        c.globalAlpha = (1 - out) * mk; c.strokeStyle = ORANGE; c.lineWidth = 2; c.beginPath(); c.roundRect(744, 330, 236, 54, 4); c.stroke();
        text(c, mk >= 1 && rd ? 't-d' : null, 'KONON · MITOS', 762, 368, PM(26), ORANGE);
      }
      c.restore();
    }
  }

  // ---- L2: inside the main print, the catalogue record
  const dA = bt('A');
  if (st.dive === dA && st.enter > 0.3) {
    annot(c, t, dA.push.p1 + 0.2, dA.push.r0 - 0.1, int2s(toW(IT.A, A_TOWER), st), 100, [[SS(44), PAPERW, 'Gedung A'], [PM(24), ORANGE, 'kantor pusat NIS']], 'a2-');
  }
  card(c, t, dA.push.p1 - 0.3, dA.push.r0 + 0.2, 1110, [
    [PM(24), ORANGE, 'KITLV 84281 · CATATAN ARSIP', 'r2-a'],
    [SS(38, true), PAPERW, '“Kantoor van de Nederlandsch-', 'r2-b', 6],
    [SS(38, true), PAPERW, 'Indische Spoorweg Maatschappij', 'r2-c'],
    [SS(38, true), PAPERW, 'te Semarang”', 'r2-d'],
    [PS(32, 500), PAPERD, 'NIS = perusahaan kereta api pertama', 'r2-e', 10],
    [PS(32, 500), PAPERD, 'di Hindia Belanda', 'r2-f'],
  ]);

  // ---- L3: the 1909 print — built 1904, building A finished 1907
  const dB = bt('B');
  {
    const y = 130, k = seg(t, dB.tDrop + 0.1, dB.tDrop + 0.55), out = seg(t, dB.tLift + 0.25, dB.tLift + 0.6);
    if (k > 0 && out < 1) {
      c.save(); c.globalAlpha = 1 - out; wipe(c, 60, y - 4, 960, 400, eo(k));
      plate(c, 64, y, 952, 360, 1.15); c.fillStyle = ORANGE; c.fillRect(64, y, 3, 360);
      const rd = k >= 1 && out <= 0;
      text(c, rd ? 'r3-a' : null, 'KITLV 31972 · FOTO ±1909', 100, y + 58, PM(26), ORANGE);
      text(c, rd ? 'r3-b' : null, '1904', 100, y + 200, PM(110), PAPERW);
      text(c, rd ? 'r3-c' : null, 'mulai dibangun', 104, y + 258, PS(30, 500), PAPERD);
      const n = seg(t, K.L3 + DURS.L3 * 0.55, K.L3 + DURS.L3 * 0.55 + 0.6);
      if (n > 0) {
        c.strokeStyle = ORANGE; c.lineWidth = 3; c.beginPath(); c.moveTo(420, y + 160); c.lineTo(420 + 110 * eo(n), y + 160); c.stroke();
        if (n > 0.4) { c.beginPath(); c.moveTo(530, y + 160); c.lineTo(514, y + 150); c.moveTo(530, y + 160); c.lineTo(514, y + 170); c.stroke(); }
        const yr = 1904 + Math.round(3 * eio(n));
        text(c, null, String(yr), 570, y + 200, PM(110), ORANGE);
        if (n >= 1 && rd) TXT.push({ id: 'r3-d', text: '1907', x0: 570, y0: y + 120, x1: 840, y1: y + 202 });
        text(c, n >= 1 && rd ? 'r3-e' : null, 'gedung A selesai', 574, y + 258, PS(30, 500), PAPERD);
      }
      text(c, rd ? 'r3-f' : null, 'seluruh kompleks rampung 1919', 104, y + 324, PM(24, 400), 'rgba(250,250,247,0.6)');
      c.restore();
    }
  }

  // ---- L4: a thousand doors? the count
  const dW_ = bt('W');
  {
    const y = 130, k = seg(t, dW_.tDrop + 0.05, dW_.tDrop + 0.5), out = seg(t, dW_.tLift + 0.3, dW_.tLift + 0.65);
    if (k > 0 && out < 1) {
      c.save(); c.globalAlpha = 1 - out; wipe(c, 60, y - 4, 960, 380, eo(k));
      plate(c, 64, y, 952, 340, 1.15); c.fillStyle = ORANGE; c.fillRect(64, y, 3, 340);
      const rd = k >= 1 && out <= 0;
      text(c, rd ? 'r4-a' : null, 'LAWANG SEWU = SERIBU PINTU?', 100, y + 58, PM(26), ORANGE);
      const n = eio(seg(t, c0, c1)), cnt = Math.round(928 * n);
      text(c, null, String(cnt).padStart(3, '0'), 100, y + 210, PM(130), ORANGE);
      if (n >= 1 && rd) TXT.push({ id: 'r4-b', text: '928', x0: 100, y0: y + 115, x1: 340, y1: y + 212 });
      text(c, rd ? 'r4-c' : null, 'pintu', 356, y + 206, PS(48, 500), PAPERW);
      const s1 = seg(t, c1 + 0.1, c1 + 0.45);
      text(c, rd ? 'r4-d' : null, '1000', 690, y + 206, PM(72, 400), 'rgba(250,250,247,0.55)');
      if (s1 > 0) { c.strokeStyle = ORANGE; c.lineWidth = 6; c.beginPath(); c.moveTo(680, y + 186); c.lineTo(680 + 190 * eo(s1), y + 170); c.stroke(); }
      text(c, rd ? 'r4-e' : null, 'menurut satu hitungan · lingkaran = ilustrasi', 104, y + 296, PM(22, 400), 'rgba(250,250,247,0.6)');
      c.restore();
    }
  }

  // ---- L5: 1942 (the table light goes down)
  const dD = bt('D');
  card(c, t, dD.tDrop + 0.05, dD.tLift + 0.3, 130, [
    [PM(26), ORANGE, 'KITLV 117572 · FOTO ±1915', 'r5-a'],
    [PM(120), ORANGE, '1942', 'r5-b', 4],
    [PS(36, 500), PAPERW, 'Jepang mengambil alih gedung', 'r5-c', 4],
    [PS(32, 400), PAPERD, 'ruang bawah tanah → penjara', 'r5-d', 6],
    [PM(22, 400), 'rgba(250,250,247,0.6)', 'MENURUT SEJARAH SETEMPAT', 'r5-e', 4],
  ]);

  // ---- L6: October 1945
  const dC = bt('C');
  {
    const y = 130, k = seg(t, dC.tDrop + 0.05, dC.tDrop + 0.5), out = seg(t, dC.tLift + 0.3, dC.tLift + 0.65);
    if (k > 0 && out < 1) {
      c.save(); c.globalAlpha = 1 - out; wipe(c, 60, y - 4, 960, 420, eo(k));
      plate(c, 64, y, 952, 384, 1.15); c.fillStyle = ORANGE; c.fillRect(64, y, 3, 384);
      const rd = k >= 1 && out <= 0;
      text(c, rd ? 'r6-a' : null, '15–19 OKTOBER 1945', 100, y + 58, PM(28), ORANGE);
      text(c, rd ? 'r6-b' : null, 'Pertempuran Lima Hari', 100, y + 136, SS(58), PAPERW);
      const f = seg(t, K.L6 + DURS.L6 * 0.62, K.L6 + DURS.L6 * 0.62 + 0.4);
      if (f > 0) {
        c.save(); c.globalAlpha = (1 - out) * f;
        text(c, f >= 1 && rd ? 'r6-c' : null, '5', 100, y + 300, PM(150), ORANGE);
        text(c, f >= 1 && rd ? 'r6-d' : null, 'pegawai kereta api', 210, y + 246, PS(36, 500), PAPERW);
        text(c, f >= 1 && rd ? 'r6-e' : null, 'tewas di gedung ini', 210, y + 296, PS(36, 500), PAPERW);
        c.restore();
      }
      text(c, rd ? 'r6-f' : null, 'KITLV 68946 · WILHELMINAPLEIN 1920–21', 104, y + 356, PM(22, 400), 'rgba(250,250,247,0.6)');
      c.restore();
    }
  }

  // ---- L7: into the 1979 slide — Tugu Muda
  const dE = bt('E');
  if (st.dive === dE && st.enter > 0.3) {
    annot(c, t, dE.push.p1 - 0.1, dE.push.r0 - 0.1, int2s(toW(IT.E, [1075, 520]), st), 150,
      [[SS(64), PAPERW, 'Tugu Muda'], [PS(32, 500), PAPERD, 'diresmikan Bung Karno'], [PM(28), ORANGE, '20 MEI 1953']], 'a7-');
    const ca = seg(t, dE.push.p1 + 0.2, dE.push.p1 + 0.6) * (1 - seg(t, dE.push.r0, dE.push.r0 + 0.3));
    if (ca > 0) {
      c.save(); c.globalAlpha = ca; plate(c, 64, 1440, 720, 64, 1.1);
      text(c, ca >= 1 ? 'r7-a' : null, 'Foto: Fridus Steijlen, 1979 · KITLV D13345', 88, 1482, PM(22, 400), PAPERD);
      c.restore();
    }
  }

  // ---- L8: the index, then the end card
  if (t > T.index - 0.1) indexPanel(c, t, st);
  if (t > T.end - 0.1) endCard(c, t);
  karaoke(c, t);
}

const ROWS = [
  ['01', 'Kantor NIS', '±1909', '1904 → 1907', 'KITLV 31972', IT.B],
  ['02', 'Kantor NIS', '±1927', '928 pintu', 'KITLV 84281', IT.A],
  ['03', 'Kantor NIS (kanan)', '±1915', '1942', 'KITLV 117572', IT.D],
  ['04', 'Wilhelminaplein', '1920–21', 'Okt 1945', 'KITLV 68946', IT.C],
  ['05', 'Tugu Muda', '1979', '1953', 'KITLV D13345', IT.E],
];
function indexPanel(c, t, st) {
  const x0 = 96, y0 = 150, rw = 888, rh = 96;
  const pa = eo(seg(t, T.index, T.index + 0.5)) * (1 - seg(t, T.end + 0.9, T.end + 1.3) * 0);
  c.save(); c.globalAlpha = pa;
  const arrived = ROWS.reduce((acc, r, i) => acc + eio(seg(t, T.index + 0.2 + i * 0.15, T.index + 0.65 + i * 0.15)), 0);
  plate(c, x0 - 32, y0 - 40, rw + 64, 96 + arrived * rh + 16 * Math.min(1, arrived), 1.2);
  c.fillStyle = ORANGE; c.fillRect(x0 - 32, y0 - 40, 3, 96 + arrived * rh + 16 * Math.min(1, arrived));
  const rd = pa >= 1;
  text(c, rd ? 'ix-h' : null, 'Indeks arsip', x0, y0 + 20, SS(40), PAPERW);
  text(c, rd ? 'ix-h2' : null, 'LEIDEN UNIV. LIBRARIES / KITLV · CC BY 4.0', x0 + 290, y0 + 16, PM(20, 400), ORANGE);
  c.restore();
  ROWS.forEach((r, i) => {
    const t0 = T.index + 0.2 + i * 0.15, k = eio(seg(t, t0, t0 + 0.45)); if (k <= 0) return;
    const from = w2s(r[5].c, st.cam), to = [x0, y0 + 84 + i * rh];
    const p = lerp2(from, to, k);
    c.save(); c.globalAlpha = Math.min(1, k * 2);
    c.strokeStyle = 'rgba(250,250,247,0.18)'; c.lineWidth = 1; c.beginPath(); c.moveTo(x0, to[1] - 30); c.lineTo(x0 + rw, to[1] - 30); c.stroke();
    const done = k >= 1;
    text(c, done ? `ix${i}a` : null, r[0], p[0], p[1] + 14, PM(26), ORANGE);
    text(c, done ? `ix${i}b` : null, r[1], p[0] + 56, p[1] + 14, PS(32, 500), PAPERW);
    text(c, done ? `ix${i}c` : null, r[2], p[0] + 400, p[1] + 14, PM(24, 400), 'rgba(250,250,247,0.75)');
    text(c, done ? `ix${i}d` : null, r[3], p[0] + rw, p[1] + 14, PS(30, 600), ORANGE, { align: 'right' });
    text(c, done ? `ix${i}e` : null, r[4], p[0] + 56, p[1] + 50, PM(20, 400), 'rgba(250,250,247,0.5)');
    c.restore();
  });
}
function endCard(c, t) {
  const k = eo(seg(t, T.end, T.end + 0.6)); if (k <= 0) return;
  const x = 96, y = 1020;
  c.save(); c.globalAlpha = k; wipe(c, x - 40, y - 110, 1000, 440, k);
  plate(c, x - 32, y - 100, 952, 400, 1.2); c.fillStyle = ORANGE; c.fillRect(x - 32, y - 100, 3, 400);
  const rd = k >= 0.99;
  text(c, rd ? 'end-a' : null, 'HANTU', x, y - 40, PM(26), 'rgba(250,250,247,0.6)');
  text(c, rd ? 'end-b' : null, 'konon · mitos', x + 140, y - 40, PS(30, 500), PAPERD);
  text(c, rd ? 'end-c' : null, 'SEJARAH', x, y + 6, PM(26), ORANGE);
  text(c, rd ? 'end-d' : null, 'nyata · arsip', x + 140, y + 6, PS(30, 600), PAPERW);
  c.fillStyle = ORANGE; c.fillRect(x, y + 36, 820, 2);
  text(c, rd ? 'end-e' : null, 'Berani masuk malam-malam?', x, y + 112, SS(52), PAPERW);
  text(c, rd ? 'end-f' : null, 'TULIS DI KOMEN', x, y + 172, PM(32), ORANGE);
  text(c, rd ? 'end-g' : null, 'Zaa Story', x, y + 252, SS(40, true), PAPERD);
  text(c, null, 'Piano: Salamander Grand Piano V3 (CC BY 3.0)', x + 300, y + 250, PM(18, 400), 'rgba(250,250,247,0.45)');
  c.restore();
}

// ---------------- page contract ----------------
function setU(st, t) {
  const cam = st.cam, u = (n, ...v) => gl[`uniform${v.length}f`](U[n], ...v);
  u('uCam', ...cam.c); u('uZ', cam.z); u('uRot', cam.th); u('uT', t); u('uLight', lightAt(t));
  u('uLensC', ...st.ls); u('uLensR', st.R); u('uLensOn', st.on); u('uLensA', st.A); u('uLift', st.lift);
  u('uIntC', ...st.ic); u('uS', st.S); u('uK', st.k); u('uEnter', st.enter);
}
export const DUR = () => DUR_;
export function render(t) {
  const st = shot(t);
  if (gl) { gl.viewport(0, 0, W, H); setU(st, t); gl.drawArrays(gl.TRIANGLES, 0, 3); }
  overlay(t, st);
  if (gl) gl.finish();
}
export function TEXTS(t) { render(t); return TXT; }

// ================= events for the mix =================
export const EV = [];
function buildEvents() {
  const E = (t, type, o = {}) => EV.push({ t: +t.toFixed(3), type, ...o });
  for (const t of [0.0, 0.14, 0.26, 0.37, 0.49]) E(t, 'starter');
  E(T.light, 'light');
  for (const d of DIVES) {
    E(d.tDrop - 0.02, 'drop', { id: d.id }); E(d.tLift, 'lift', { id: d.id });
    if (d.push) { E(d.push.p0, 'push', { id: d.id, d: d.push.p1 - d.push.p0 }); E(d.push.p1, 'enter', { id: d.id }); E(d.push.r0, 'rise', { id: d.id }); E(d.push.r0 - 0.2, 'inside', { id: d.id, d: d.push.r0 - d.push.p1 + 0.6, t0: d.push.p0 + 0.6 }); }
  }
  const lifts = DIVES.map(d => d.tLift);
  for (const t of lifts) E(t + 0.05, 'glide');
  const c0 = K.L4 + DURS.L4 * 0.38, c1 = K.L4 + DURS.L4 * 0.9;
  ARCH.forEach((p, i) => E(lerp(c0, c1, i / (ARCH.length - 1)), 'tick'));
  E(c1, 'reading', { id: '928' }); E(c1 + 0.1, 'strike');
  E(K.L3 + DURS.L3 * 0.55, 'count', { d: 0.6 }); E(K.L3 + DURS.L3 * 0.55 + 0.6, 'reading', { id: '1907' });
  E(K.L1 + DURS.L1 * 0.55, 'mark');
  E(T.dim0, 'dim', { d: 0.9 }); E(T.undim0, 'undim', { d: 0.9 });
  E(K.L5 + 0.4, 'reading', { id: '1942' });
  E(K.L6 + DURS.L6 * 0.62 - 0.55, 'hush', { d: 0.55 }); E(K.L6 + DURS.L6 * 0.62, 'reading', { id: 'five', big: 1 });
  E(T.pull, 'pull'); E(T.index, 'index');
  ROWS.forEach((r, i) => E(T.index + 0.65 + i * 0.15, 'row'));
  E(T.end, 'end');
  for (const [id] of LINES) E(K[id], 'vo', { id, d: DURS[id] });
  EV.sort((a, b) => a.t - b.t);
}

// ================= assembly =================
export async function init() {
  const lj = await (await fetch('lines.json')).json();
  for (const it of lj.items) LINES.push([it.id, it.text]);
  let dj = {}; try { const r = await fetch('out/vo/dur.json'); if (r.ok) dj = await r.json(); } catch (e) { }
  for (const [id, text] of LINES) DURS[id] = dj[id] ?? +(text.length / 14).toFixed(2);       // no voice yet → reading-speed estimate
  let t = 1.0; for (const [id] of LINES) { t += GAP[id] ?? 0; K[id] = t; t += DURS[id]; }
  DUR_ = Math.round((t + 3.8) * 10) / 10;
  buildTimeline();
  try { const r = await fetch('out/vo/words.json'); if (r.ok) buildChunks(await r.json()); } catch (e) { }
  ov = document.getElementById('ov');
  const cv = document.getElementById('gl');
  gl = cv.getContext('webgl2', { preserveDrawingBuffer: true, antialias: false });
  if (gl) {
    prog = gl.createProgram();
    gl.attachShader(prog, shd(gl.VERTEX_SHADER, VS)); gl.attachShader(prog, shd(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog));
    gl.useProgram(prog);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const aLoc = gl.getAttribLocation(prog, 'p'); gl.enableVertexAttribArray(aLoc); gl.vertexAttribPointer(aLoc, 2, gl.FLOAT, false, 0, 0);
    U = {}; for (const n of ['uCam', 'uZ', 'uRot', 'uT', 'uLight', 'uLensC', 'uLensR', 'uLensOn', 'uLensA', 'uLift', 'uIntC', 'uS', 'uK', 'uEnter']) U[n] = gl.getUniformLocation(prog, n);
    const ims = await Promise.all(ORDER.map(k => img('scans/' + IT[k].f)));
    ORDER.forEach((k, i) => { tex(i, ims[i]); gl.uniform1i(gl.getUniformLocation(prog, 't' + k), i); gl.uniform4f(gl.getUniformLocation(prog, 'u' + k), ...itU(IT[k])); });
  }
  buildEvents();
}
