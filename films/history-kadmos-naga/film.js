// Kadmos & Naga Ares — Zaa History · Stained Glass (portrait 1080×1920).
// Glass engine, figures, window, compositor and light follow the library demo (styles/stained-glass/demo, MIT, LemoLab);
// what is new here: portrait camera, the Kadmos story (cow, sown warriors), and a timeline driven by the voice.
// Timeline from the voice: lines.json L1..L9, out/vo/dur.json (line lengths), out/vo/words.json (word times → karaoke on the banderole).
// The demo's own clock ("τ", 0–56.5 s, fixed beats) is kept for every animation; each narration line start is pinned to one demo
// beat (TA below) and τ is stretched piecewise-linearly between them, so the story always lands on its line whatever the voice length.
import { clamp, lerp, seg, ss, eio, mulberry } from '/core/lib.js';
import { makeComp } from './comp.js';
import { renderScene, camMatrix, VW, VH } from './scene.js';
import { POSE, lerpPose, fk } from './knight.js';
import { DPOSE, lerpD, spine } from './dragon.js';
import { LX, BOT, APEX } from './window.js';

const D = Math.PI / 180;
const step = (t, fps = 8) => Math.floor(t * fps + 1e-6) / fps;           // glass moves in held steps
const sp = (t, a, b) => ss(seg(step(t), a, b));
const key = (t, ks) => { if (t <= ks[0][0]) return ks[0][1]; for (let i = 0; i < ks.length - 1; i++) { const [t0, v0, e] = ks[i], [t1, v1] = ks[i + 1]; if (t < t1) { const u = (e || eio)(seg(t, t0, t1)); return Array.isArray(v0) ? v0.map((x, j) => lerp(x, v1[j], u)) : lerp(v0, v1, u); } } return ks[ks.length - 1][1]; };

// ---------------- voice → timeline ----------------
const LINES = [], DURS = {}, K = {};
export let DUR = 60, EV = [];
// demo beat each line starts on: L1 dawn · L2 knight raises · L3 the walk · L4 the duel (floor) · L5 the blow · L6 the glow ·
// L7 kneel / the sown warriors · L8 dusk, pull back to the whole window · L9 the carved end card
const TA = [1.0, 10.0, 16.4, 23.4, 30.0, 33.6, 41.3, 47.2, 52.9], TEND = 56.5, GAP = .6;
let WT = [], WTAU = [];
const tau = t => { if (t <= WT[0]) return t * WTAU[0] / WT[0]; for (let i = 0; i < WT.length - 1; i++) if (t < WT[i + 1]) return lerp(WTAU[i], WTAU[i + 1], (t - WT[i]) / (WT[i + 1] - WT[i])); return WTAU[WTAU.length - 1]; };
const tOf = x => { if (x <= WTAU[0]) return x * WT[0] / WTAU[0]; for (let i = 0; i < WTAU.length - 1; i++) if (x < WTAU[i + 1]) return lerp(WT[i], WT[i + 1], (x - WTAU[i]) / (WTAU[i + 1] - WTAU[i])); return WT[WT.length - 1]; };

// ---------------- light (time of day, demo clock) ----------------
const DAWN = [.7, .83, 1.0], NOON = [1, .97, .9], AFT = [1, .84, .6], DUSK = [1, .6, .34], VIOLET = [.62, .34, .55], MOON = [.55, .66, 1.0];
const MID34 = (LX[2] + LX[3]) / 2;   // the sown warriors (lancet III) and Kadmos kneeling (IV) share the last light
function light(t) {
  let sunU = key(t, [[0, LX[0]], [15.6, LX[0]], [17.2, LX[1]], [22.6, LX[1]], [23.4, LX[2]], [30.0, LX[2]], [30.35, LX[3]], [43.4, LX[3]], [44.2, MID34], [47.2, MID34]]);
  let col = key(t, [[0, DAWN], [15.6, DAWN], [17.2, NOON], [22.6, NOON], [23.4, AFT], [29.9, AFT], [30.3, DUSK], [47.2, DUSK], [48.2, VIOLET], [49.2, MOON]]);
  let I = key(t, [[0, 0], [.5, 0, ss], [.56, 2.6, ss], [1.5, 2.2], [15.6, 2.2], [17.2, 2.7], [22.6, 2.7], [23.4, 2.35], [29.9, 2.35], [30.3, 2.6], [47.2, 2.6], [48.4, .6], [49.2, .5], [54.6, .5], [55.4, .9], [56.5, .9]]);
  I *= 1 + .05 * Math.sin(t * 1.7) * Math.sin(t * .63);
  let bandW = key(t, [[0, 18], [.5, 18, ss], [1.25, 310], [43.4, 310], [44.2, 660], [47.4, 660], [49.2, 3200], [54.8, 3200], [55.6, 310]]);
  if (t < 1.25) sunU = lerp(LX[0] - 140, LX[0], ss(seg(t, .5, 1.25)));
  if (t > 54.8) { sunU = lerp(0, LX[0], ss(seg(t, 54.8, 55.6))); col = col.map((c, j) => lerp(c, DAWN[j], ss(seg(t, 54.8, 55.6)))); }
  else if (t > 47.4) sunU = lerp(MID34, 0, ss(seg(t, 47.4, 49.2)));
  const sx = key(t, [[0, .42], [15.6, .42], [17.2, .06], [22.6, .06], [23.4, -.28], [29.9, -.44], [30.3, -.52], [47.2, -.6], [49.2, 0]]);
  const sz = key(t, [[0, 1.5], [15.6, 1.5], [17.2, .62], [22.6, .62], [24.2, 1.05, ss], [29.9, 1.95], [30.3, 2.1], [47.2, 2.3], [49.2, 1.2]]);
  const roseI = key(t, [[0, 0], [.6, 0], [1.6, .45], [15.6, .45], [17.2, 1.3], [22.6, 1.3], [23.4, .95], [29.9, .95], [30.3, .65], [47.2, .65], [48.6, 0]]);
  const roseCol = key(t, [[0, [.7, .8, 1]], [15.6, [.7, .8, 1]], [17.2, [1, .95, .85]], [23.4, [1, .82, .6]], [30.3, [1, .5, .3]]]);
  const amb = key(t, [[0, .03], [.6, .03], [1.8, .13], [15.6, .13], [17.2, .22], [22.6, .22], [23.4, .18], [29.9, .18], [30.3, .14], [47.2, .14], [49.2, .1], [56.5, .1]]);
  const ambCol = key(t, [[0, [.7, .76, .9]], [15.6, [.7, .76, .9]], [17.2, [.9, .88, .82]], [23.4, [.9, .8, .7]], [30.3, [.9, .62, .5]], [47.2, [.9, .62, .5]], [49.2, [.5, .58, .8]]]);
  const skyI = key(t, [[0, .02], [1.5, .12], [17.2, .16], [30.3, .12], [47.2, .12], [49.2, .06]]);
  const skyCol = key(t, [[0, [.5, .6, .9]], [17.2, [.6, .72, .95]], [30.3, [.8, .45, .5]], [49.2, [.4, .5, .9]]]);
  const skew = key(t, [[0, .45], [.5, .45], [1.4, .06]]);
  return { skew, sunU, sunCol: col, sunI: Math.max(0, I), bandW, sx, sz, roseI, roseCol, amb, ambCol, skyI, skyCol };
}

// ---------------- lancet contents (demo clock) ----------------
const Kst = (pose, x, y, s, flip) => ({ pose, x, y, s, flip });
function lancetI(t) {   // Kadmos, prince of Tyre, at dawn: sent to find Europa
  const lt = Math.min(t, 15.9);
  let p = { ...POSE.stand, neck: lerp(14 * D, 0, sp(lt, 2.5, 2.75)), face: 'resolute' };
  p = lerpPose(p, POSE.raise, sp(lt, 10.6, 11.1));
  return { knight: Kst(p, -20, 288, 1) };
}
function lancetII(t) {  // the oracle's road: follow the cow
  const lt = clamp(t, 16.9, 22.95), k = Math.floor((lt - 17.2) / .375 + 1e-6);
  const cyc = [POSE.walkA, lerpPose(POSE.walkA, POSE.walkB, .5), POSE.walkB, lerpPose(POSE.walkB, POSE.walkA, .5)];
  const p = { ...cyc[((k % 4) + 4) % 4] };
  const bob = (k & 1) ? -4 : 0;
  return { knight: Kst(p, -40, 318 + bob, 1), scroll: Math.max(0, k) * .22, cow: { x: 92, y: 500, step: Math.max(0, k) & 1 } };
}
// the sown warriors (Spartoi): seven rise out of the furrows, fight, two sink back, five remain (Apollodorus 3.4.1)
const SOWN = [
  { x: -72, s: .34, flip: false, at: 44.35, back: true, sink: true }, { x: 0, s: .34, flip: true, at: 44.55, back: true }, { x: 72, s: .34, flip: true, at: 44.75, back: true, sink: true },
  { x: -106, s: .42, flip: false, at: 44.0 }, { x: -36, s: .42, flip: true, at: 44.2 }, { x: 36, s: .42, flip: false, at: 44.45 }, { x: 106, s: .42, flip: true, at: 44.65 }];
const T_FIGHT = [45.35, 45.85], T_SINK = 46.2;
function lancetIII(t) {
  if (t > 40) {
    const crowd = SOWN.map((w, i) => {
      const feet = w.back ? 578 : 604, yEnd = feet - 270 * w.s;
      let rise = sp(t, w.at, w.at + .9);
      if (w.sink) rise *= 1 - sp(t, T_SINK, T_SINK + .7);
      let p = { ...POSE.guard, face: 'fierce' };
      const hit = T_FIGHT.some((a, j) => (i + j) % 2 === 0 && t >= a && t < a + .375);
      if (hit) p = lerpPose(p, POSE.strike, 1);
      return { pose: p, x: w.x, y: yEnd + (1 - rise) * 170, s: w.s, flip: w.flip, o0: rise <= .001 ? 0 : 1 };
    });
    return { crowd, earth: true };
  }
  const lt = clamp(t, 0, 30.0);
  let k = { ...POSE.guard }, d = JSON.parse(JSON.stringify(DPOSE.rear));
  const lunge = { neck: [22, 30, 34, 38], head: 30, jaw: 34, rootA: -70 };
  const beat = (a) => sp(lt, a, a + .25) * (1 - sp(lt, a + .5, a + .75));
  d = lerpD(d, { ...d, ...lunge }, beat(24.75));
  k = lerpPose(k, { ...POSE.blow, face: 'fierce' }, beat(26.25));
  d = lerpD(d, { ...d, wing: { ...d.wing, humA: -150, foreA: 90 }, rootA: -90 }, beat(27.75));
  k = lerpPose(k, { ...POSE.strike }, sp(lt, 29.25, 29.5));
  return { knight: Kst(k, -80, 424, .76), dragon: { pose: d, x: 70, y: 214, s: .78, flip: true }, rock: 1 };
}
const IMPACT = [LX[3] - 22, 452];
const CRACKS = (() => {
  const rnd = mulberry(31), out = [];
  for (let i = 0; i < 9; i++) {
    const a = i / 9 * Math.PI * 2 + rnd() * .5; let x = IMPACT[0], y = IMPACT[1], ang = a; const pts = [[x, y]];
    const L = 70 + rnd() * 170;
    for (let l = 0; l < L; l += 14) { ang += (rnd() - .5) * .7; x += Math.cos(ang) * 14; y += Math.sin(ang) * 14; pts.push([x, y]); if (Math.abs(x - LX[3]) > 150 || y < APEX || y > BOT) break; }
    out.push({ pts, delay: rnd() * .12, w: 2.6 + rnd() * 2 });
    if (rnd() < .6) { const j = 2 + Math.floor(rnd() * (pts.length - 3)); let [bx, by] = pts[Math.max(0, j)], ba = ang + (rnd() > .5 ? 1 : -1) * (.6 + rnd() * .5); const bp = [[bx, by]]; for (let l = 0; l < 90; l += 12) { ba += (rnd() - .5) * .6; bx += Math.cos(ba) * 12; by += Math.sin(ba) * 12; bp.push([bx, by]); } out.push({ pts: bp, delay: .1 + rnd() * .1, w: 1.2 }); }
  }
  return out;
})();
const WELDS = [41.75, 42.5, 43.25, 44.0, 44.6];
const T_BLOW = 31.8;
function crackAfter(t) {
  return (P, base) => {
    if (t < T_BLOW) return;
    P.setTransform(base);
    const g = P.g, s = P.s, grow = seg(t, T_BLOW, T_BLOW + .28);
    CRACKS.forEach((c, i) => {
      const f = clamp((grow - c.delay) / (1 - c.delay)), n = Math.max(2, Math.ceil(c.pts.length * f)); if (f <= 0) return;
      const pts = c.pts.slice(0, n), path = new Path2D(); pts.forEach((q, k) => k ? path.lineTo(q[0], q[1]) : path.moveTo(q[0], q[1]));
      const mended = t >= WELDS[i % 4];
      if (!mended) { g.strokeStyle = 'rgba(255,248,232,.95)'; g.lineWidth = c.w; g.lineJoin = 'round'; g.stroke(path);
        if (P.mode === 'full') { s.strokeStyle = 'rgba(20,20,24,.55)'; s.lineWidth = c.w * .5; s.stroke(path); } }
      else P.lead(path, 3.2);
    });
  };
}
const STANDUP = { ...POSE.stand, wF: 30 * D, sF: -6 * D, eF: -30 * D, neck: 10 * D, lean: 2 * D, sB: 14 * D, eB: -24 * D, shA: -8 * D, shX: -10, shY: 20 };
function knightIV(t) {
  let p = { ...POSE.guard, face: 'fierce' };
  p = lerpPose(p, POSE.strike, sp(t, 30.25, 30.75));
  p = lerpPose(p, POSE.blow, sp(t, 31.65, 31.8));
  p = lerpPose(p, STANDUP, sp(t, 33.6, 34.6));
  if (t >= 34.3) p.face = t < 38.9 ? 'wonder' : 'gentle';
  // Athena's counsel: he kneels to sow the teeth; the pieces are re-leaded one group after another
  const Kn = { ...POSE.kneel }, off = {};
  if (t > 41.3) {
    const win = (a) => sp(t, a - .5, a);
    const gs = win(WELDS[0]), gl = win(WELDS[1]), gt = win(WELDS[2]), ga = win(WELDS[3]);
    const J0 = fk(STANDUP).sword, tgt = Kn.sword;
    p.sword = { free: true, x: lerp(J0[0], tgt.x, gs), y: lerp(J0[1], tgt.y, gs), a: lerp(J0[2], tgt.a, gs) };
    for (const k of ['hB', 'kB', 'aB', 'hF', 'kF', 'aF', 'rootDy']) p[k] = lerp(p[k] ?? 0, Kn[k] ?? 0, gl);
    p.sword.y += (Kn.rootDy - p.rootDy) * gs;
    for (const k of ['lean', 'neck']) p[k] = lerp(p[k] ?? 0, Kn[k] ?? 0, gt);
    for (const k of ['sF', 'eF', 'sB', 'eB', 'shA', 'shX', 'shY']) p[k] = lerp(p[k] ?? 0, Kn[k] ?? 0, ga);
    const bump = (a, parts, dx, dy) => { const u = sp(t, a - .5, a), b = Math.sin(u * Math.PI) * 7; for (const q of parts) off[q] = [dx * b, dy * b, 0]; };
    bump(WELDS[1], ['thB', 'shB', 'ftB', 'thF', 'shF', 'ftF'], 0, 1);
    bump(WELDS[2], ['torso', 'skirt', 'cloak', 'head'], -1, 0);
    bump(WELDS[3], ['upF', 'foF', 'haF', 'upB', 'foB', 'haB', 'shield'], 1, -1);
  }
  const shake = t > T_BLOW && t < T_BLOW + .1 ? 3 : 0;
  return { pose: p, x: -94 + shake, y: 429, s: .64, o: { off } };
}
// after the blow the serpent of Ares lies slain in its coil: the eye closes, and a light gathers there (Athena's counsel)
function glowLit(t) { return t < 32.5 ? 0 : clamp(ss(seg(t, 32.5, 34.8))); }
const DX = 22, DY = 480, DS = .68;
function lancetIV(t) {
  let d = JSON.parse(JSON.stringify(DPOSE.coil));
  const dead = sp(t, 32.0, 33.2);
  d.eyeLid = lerp(d.eyeLid ?? 1, .02, dead); d.head = lerp(d.head ?? 0, (d.head ?? 0) + 18, dead);
  return { knight: knightIV(t), dragon: { pose: d, x: DX, y: DY, s: DS, flip: true, o: { ember: { r: 27, lit: glowLit(t) } } }, after: crackAfter(t) };
}
function glowWorld(t) {
  const L = lancetIV(t), d = L.dragon, s = spine(d.pose); let x = 0, y = 0, n = 0;
  for (let k = 1; k < s.nT - 1; k++) { x += s.pts[k][0]; y += s.pts[k][1]; n++; }
  x /= n; y /= n; return [LX[3] + d.x + (d.flip ? -1 : 1) * x * d.s, d.y + y * d.s];
}
function knightJointWorld(t, name) {
  const k = knightIV(t), J = fk(k.pose), j = J[name];
  return [LX[3] + k.x + j[0] * k.s, k.y + (k.pose.rootDy || 0) * k.s + j[1] * k.s];
}

// ---------------- camera (demo keys; zoom remapped for a 9:16 frame) ----------------
// demo zoom 1 framed ~1080 world units of height on 1080 px; here 1920 px tall, so a lancet shot is ×1.6 and the whole-window
// shot is held at .70 (the four lancets, −660…660, fit the 1080 px width).
const pz = z => z >= 1 ? Math.min(4.2, z * 1.6) : .70 + (z - .52) / (1 - .52) * (1.6 - .70);
function camera0(t) {
  const W = [0, 175, .5];
  if (t < 4.8) return key(t, [[0, [LX[0], 236, 1.32]], [4.8, [LX[0], 214, 1.42]]]);
  if (t < 9.6) return key(t, [[4.8, [LX[0], 214, 1.42]], [7.3, W], [9.6, [0, 178, .52]]]);
  if (t < 15.6) return key(t, [[9.6, [0, 178, .52]], [11.0, [LX[0], 190, 1.28]], [15.6, [LX[0], 180, 1.34]]]);
  if (t < 17.2) return key(t, [[15.6, [LX[0], 180, 1.34]], [17.2, [LX[1], 200, 1.3]]]);
  if (t < 22.6) return key(t, [[17.2, [LX[1], 200, 1.3]], [22.6, [LX[1], 190, 1.36]]]);
  if (t < 24.2) return key(t, [[22.6, [LX[1], 190, 1.36]], [23.4, [LX[2], 220, 1.3]], [24.2, [LX[2] - 120, 1180, .8]]]);
  if (t < 30.0) return [LX[2], 300, 1];
  if (t < 33.8) return key(t, [[30.0, [LX[3], 330, 1.3]], [33.8, [LX[3], 340, 1.36]]]);
  if (t < 41.3) return key(t, [[33.8, [LX[3], 340, 1.36]], [36.4, [LX[3] + 20, 468, 2.6]], [41.3, [LX[3] + 22, 470, 2.62]]]);
  if (t < 47.2) return key(t, [[41.3, [LX[3] + 22, 470, 2.62]], [42.4, [LX[3], 420, 1.6]], [43.4, [LX[3], 420, 1.62]], [44.2, [LX[2], 410, 1.5]], [47.2, [LX[2], 420, 1.56]]]);
  return key(t, [[47.2, [LX[2], 420, 1.56]], [51.2, W], [52.9, [0, 182, .52]], [55.0, [0, 640, 1.0]], [56.5, [0, 636, 1.02]]]);
}
const camera = t => { const c = camera0(t); return [c[0], c[1], pz(c[2])]; };

// ---------------- karaoke on the parchment banderole ----------------
const CHUNKS = [];
function buildChunks(WORDS) {
  for (const [id] of LINES) {
    const ws = (WORDS[id] || []).map(([w, a, b]) => ({ w: w.replace(/[“”"]/g, ''), t0: K[id] + a, t1: K[id] + b, id }));
    let cur = []; const flush = () => { if (cur.length) CHUNKS.push({ id, words: cur, t0: cur[0].t0 - .05, t1: cur[cur.length - 1].t1 + .12 }); cur = []; };
    ws.forEach((w, i) => { cur.push(w); if (cur.length >= 3 || /[.,!?…:]$/.test(w.w) || i === ws.length - 1) flush(); });
  }
  for (let i = 0; i < CHUNKS.length - 1; i++) if (CHUNKS[i + 1].t0 - CHUNKS[i].t1 < .45) CHUNKS[i].t1 = CHUNKS[i + 1].t0;
}
const FONT = '54px "IM Fell English"', CY = 1772, BH = 84;
let mctx = null;
const meas = s => { mctx = mctx || document.createElement('canvas').getContext('2d'); mctx.font = FONT; return mctx.measureText(s).width; };
const lineW = {};   // ribbon width per line = its widest chunk, so the ribbon holds still while the words change
function banderole(O, t) {
  const c = CHUNKS.find(c => t >= c.t0 && t < c.t1);
  const id = c ? c.id : null; if (!id) return;
  const lc = CHUNKS.filter(q => q.id === id), l0 = lc[0].t0, l1 = lc[lc.length - 1].t1;
  const open = ss(seg(t, l0 - .05, l0 + .25)), close = 1 - ss(seg(t, l1 - .05, l1 + .2)), k = Math.min(open, close);
  if (k <= 0) return;
  const tw = lineW[id] ??= Math.max(...lc.map(q => meas(q.words.map(w => w.w).join(' '))));
  const W = Math.min(VW - 60, tw + 150) * (.25 + .75 * k), H = BH, cx = VW / 2, cy = CY, x0 = cx - W / 2, x1 = cx + W / 2, sag = 8;
  O.save(); O.font = FONT; O.globalAlpha = clamp(k * 1.4);
  const end = (x, dir) => { O.fillStyle = '#b39a6c'; O.beginPath(); O.moveTo(x, cy - H / 2 + 6); O.lineTo(x + dir * 40, cy - H / 2 + 16); O.lineTo(x + dir * 24, cy); O.lineTo(x + dir * 40, cy + H / 2 + 12); O.lineTo(x, cy + H / 2 + 2); O.closePath(); O.fill();
    O.fillStyle = '#8c7348'; O.beginPath(); O.ellipse(x + dir * 2, cy + 4, 7, H / 2 - 2, 0, 0, 7); O.fill(); };
  end(x0 + 4, -1); end(x1 - 4, 1);
  O.shadowColor = 'rgba(0,0,0,.5)'; O.shadowBlur = 18; O.shadowOffsetY = 5;
  O.beginPath(); O.moveTo(x0, cy - H / 2); O.quadraticCurveTo(cx, cy - H / 2 + sag, x1, cy - H / 2); O.lineTo(x1, cy + H / 2); O.quadraticCurveTo(cx, cy + H / 2 + sag, x0, cy + H / 2); O.closePath();
  const gr = O.createLinearGradient(0, cy - H / 2, 0, cy + H / 2); gr.addColorStop(0, '#f3e6c6'); gr.addColorStop(.5, '#ecdcb6'); gr.addColorStop(1, '#d9c497');
  O.fillStyle = gr; O.fill(); O.shadowColor = 'transparent';
  O.strokeStyle = 'rgba(110,80,40,.55)'; O.lineWidth = 1.5; O.stroke();
  O.strokeStyle = 'rgba(140,40,30,.5)'; O.lineWidth = 1.3; O.beginPath(); O.moveTo(x0 + 12, cy - H / 2 + 8); O.quadraticCurveTo(cx, cy - H / 2 + sag + 8, x1 - 12, cy - H / 2 + 8); O.moveTo(x0 + 12, cy + H / 2 - 7); O.quadraticCurveTo(cx, cy + H / 2 + sag - 7, x1 - 12, cy + H / 2 - 7); O.stroke();
  if (c && k > .75) {
    O.save(); O.beginPath(); O.rect(x0 + 8, cy - H, W - 16, H * 2); O.clip();
    O.globalAlpha = clamp((k - .75) / .25); O.textBaseline = 'middle';
    const spc = O.measureText(' ').width, ws = c.words.map(w => ({ ...w, wd: O.measureText(w.w).width }));
    let x = cx - (ws.reduce((a, w) => a + w.wd, 0) + spc * (ws.length - 1)) / 2;
    for (const w of ws) { O.fillStyle = t >= w.t0 - .03 && t < w.t1 + .25 ? '#9b1c12' : '#3a2412'; O.fillText(w.w, x, cy + 6); x += w.wd + spc; }
    O.restore();
  }
  O.restore();
}

// ---------------- state (film time t → demo clock τ) ----------------
// the title is carved only for the opening (in portrait the band would sit half out of frame under the lancet shots); the end card replaces it
const INSCR = (x, endA) => [['KADMOS & NAGA ARES', 96, 0, (1 - ss(seg(x, 10.0, 10.8))) * (1 - endA)], ['ZAA HISTORY', 92, -16, endA], ['MITOS YUNANI · THEBES', 38, 46, endA]];
function state(t) {
  const x = tau(t), Lt = light(x), cam = camera(x);
  const st = { ...Lt, cam, time: x, lancets: [lancetI(x), lancetII(x), lancetIII(x), lancetIV(x)], floorMode: 1, floor: { camD: 2600, eyeH: 320 } };
  st.fade = key(x, [[0, 1], [.35, 1], [.6, 0], [55.9, 0], [56.5, 1]]);
  if (x >= 24.2 && x < 30.0) {   // top-down: the fight at the spring, seen in the light patch on the floor
    st.floorMode = 2;
    const z = key(x, [[24.2, 1.3], [30.0, 1.05]]), zc = key(x, [[24.2, [60, 780]], [30.0, [120, 980]]]);
    st.topCam = [zc[0], zc[1], z * 1.25]; st.pm = [-900, 150, 1500, 2300]; st.pmBlur = 2; st.patchK = 3.0; st.amb = .2; st.vign = .5; st.bloom = .65; st.thr = .45;
  }
  const pts = [], eL = glowLit(x);
  if (eL > 0) { const e = glowWorld(x), pulse = 1 + .12 * Math.sin(x * 3.1) + .06 * Math.sin(x * 7.3); const nt = seg(x, 47.2, 49.5); const rv = seg(x, 34.0, 36.0) * (1 - seg(x, 44.6, 47.2)) * .5; pts.push([e[0], e[1], (44 + 36 * eL) * (1 + .7 * nt + rv * .4), eL * 3.4 * pulse * (1 + .9 * nt + rv), [1, .78, .42]]); }
  const joints = ['shield', 'thF', 'torso', 'upF', 'head'];
  WELDS.forEach((w, i) => { const u = seg(x, w, w + .45); if (u > 0 && u < 1) { const j = knightJointWorld(w + .01, joints[i]); pts.push([j[0], j[1], 14, 5 * (1 - u) * (1 - u), [1, .8, .5]]); } });
  const fl = seg(x, T_BLOW, T_BLOW + .45); if (fl > 0 && fl < 1) pts.push([IMPACT[0], IMPACT[1], 40 + 90 * fl, 7 * (1 - fl) * (1 - fl), [1, .95, .85]]);
  st.pts = pts;
  const endA = seg(x, 52.9, 53.5);
  st.inscription = INSCR(x, endA);
  st.gild = key(x, [[0, 0], [5.4, 0], [7.0, .85], [47, .85], [49, .35], [52.9, .35], [53.6, 0]]);
  const sw = seg(x, 5.2, 7.6), sw2 = seg(x, 52.9, 55.0);
  if (sw > 0 && sw < 1) st.sweep = [lerp(-1100, 1100, sw), 380, 1.9 * Math.sin(sw * Math.PI), BOT + 166];
  else if (sw2 > 0) st.sweep = [lerp(-800, 0, eio(sw2)), lerp(420, 760, sw2), 2.6 * ss(sw2 * 1.6), BOT + 166];
  else if (x > 7.6 && x < 49) st.sweep = [0, 900, key(x, [[7.6, .9], [9.6, .9], [11, .25]]), BOT + 166];
  return st;
}

// ---------------- page ----------------
let comp, L, Lc;
export async function init() {
  const lj = await (await fetch('lines.json')).json();
  for (const it of lj.items) LINES.push([it.id, it.text]);
  let dj = {}; try { const r = await fetch('out/vo/dur.json'); if (r.ok) dj = await r.json(); } catch (e) { }
  for (const [id, text] of LINES) DURS[id] = dj[id] ?? +(text.length / 14).toFixed(2);   // no voice yet → reading-speed estimate
  // each line starts on its demo beat; a segment never plays faster than 1.65× the demo
  let t = TA[0];
  LINES.forEach(([id], i) => { K[id] = t; const next = TA[i + 1] ?? TEND; t += Math.max(DURS[id] + GAP, (next - TA[i]) * .6); });
  const last = LINES[LINES.length - 1][0];
  DUR = Math.round((K[last] + DURS[last] + 2.4) * 10) / 10;
  WT = [...LINES.map(([id]) => K[id]), DUR]; WTAU = [...TA.slice(0, LINES.length), TEND];
  try { const r = await fetch('out/vo/words.json'); if (r.ok) buildChunks(await r.json()); } catch (e) { }
  // sound events (placed on the demo clock, then mapped to film time)
  const E = [];
  const at = (x, o) => E.push({ ...o, t: +tOf(x).toFixed(3) });
  at(.5, { type: 'beam' }); at(5.4, { type: 'title' }); at(2.5, { type: 'tink', v: .5 }); at(10.6, { type: 'tink', v: .5 }); at(11.1, { type: 'tink', v: .8 });
  at(15.6, { type: 'move', d: 1.6 }); at(22.6, { type: 'move', d: .8 }); at(29.95, { type: 'move', d: .4 }); at(43.4, { type: 'move', d: .8 }); at(47.4, { type: 'dusk' }); at(54.8, { type: 'dawnwink' });
  for (let k = 0; k < 15; k++) { const x = 17.2 + k * .375; if (x < 22.9) at(x, { type: 'step', v: k & 1 ? .5 : .8 }); }
  for (const a of [24.75, 26.25, 27.75, 29.25]) at(a, { type: 'clash' });
  at(30.25, { type: 'creak' }); at(31.8, { type: 'crack' }); at(33.0, { type: 'grind', d: 1.3 }); at(32.6, { type: 'ignite' });
  WELDS.forEach((w, i) => { at(w - .5, { type: 'slide', d: .5 }); at(w, { type: i === 4 ? 'bell' : 'weld', i }); });
  SOWN.forEach(w => at(w.at, { type: 'rise', d: .9 })); T_FIGHT.forEach(a => at(a, { type: 'clash', v: .6 })); at(T_SINK, { type: 'sink', d: .7 });
  at(52.9, { type: 'endcard' });
  for (const [id] of LINES) E.push({ t: K[id], type: 'vo', id, d: DURS[id] });
  E.push({ t: 0, type: 'warp', wt: WT, wtau: WTAU });   // mix.py moves the demo-clock score onto film time with this
  E.sort((a, b) => a.t - b.t); EV = E;

  const cv = document.getElementById('gl');
  comp = makeComp(cv);
  const mk = (w = VW, h = VH) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
  L = { G: mk(), S: mk(), R: mk(), O: mk(), P: mk(1024, 768) };
  Lc = {}; for (const k in L) Lc[k] = L[k].getContext('2d');
}
export function render(t) {
  const st = state(t);
  st.overlay = (O) => banderole(O, t);
  renderScene(Lc, L, comp, st);
}
// readcheck: the carved title / end card (screen boxes from the camera); the karaoke ribbon is captions, not checked
export function TEXTS(t) {
  const st = state(t), M = camMatrix(st.cam), out = [], z = st.cam[2];
  if (st.fade > .5) return out;
  for (const [text, size, dy, al] of st.inscription) {
    if (al < .99) continue;
    mctx = mctx || document.createElement('canvas').getContext('2d'); mctx.font = `600 ${size}px Cinzel`;
    const w = mctx.measureText(text).width, p = M.transformPoint(new DOMPoint(0, BOT + 166 + dy));
    const x0 = p.x - w * z / 2, x1 = p.x + w * z / 2, y0 = p.y - size * z * .4, y1 = p.y + size * z * .4;
    if (x0 >= 0 && x1 <= VW && y0 >= 0 && y1 <= VH && size * z >= 26) out.push({ id: text, text, x0, y0, x1, y1 });
  }
  return out;
}
