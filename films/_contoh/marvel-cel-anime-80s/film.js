// Ghost Rider: Pengendara Berkepala Api — Marvel Talk · 80s Cel Anime (portrait 1080×1920).
// Cel engine, backgrounds, riding shots, effects and the videotape/CRT post are the library demo's
// (styles/cel-anime-80s/demo, MIT, LemoLab), copied next to this file; patched: rider.js (an original closed helmet instead of
// the courier's face, GHOST.fire flames, GHOST.k scale), scenes2.js (helmet seen from behind), pal.js (black leather, gunmetal bike).
// What is new here: the portrait frame, the custom portrait shots (title, the devil's contract, transformation, penance stare,
// year cards, end card), karaoke subtitles and a timeline driven by the voice.
//
// Timeline from the voice: lines.json L1..Ln, out/vo/dur.json (line lengths), out/vo/words.json (word times → karaoke).
// Every line starts on a bar of the demo's 116 BPM score, so cuts land on the music; mix.py re-cuts the demo score bar by bar
// to fit (the 'music' event lists which demo bar plays under each film bar).
import { canvas, W, H, TAU, rgba, mix, vgrad, airbrush, hash, rng, cel, poly, path, line } from './cel.js';
import { makePost } from './post.js';
import { BAR, BEAT, SHOTS as DSHOTS } from './story.js';
import { streetPlate, skylinePlate, smear, reflectPlate, tallFar, tallNear } from './bg.js';
import { SHOTS_FN as S0 } from './shots.js';
import * as S1 from './scenes1.js';
import * as S2 from './scenes2.js';
import * as S3 from './scenes3.js';
import { GHOST, setK } from './rider.js';
import { FIRE, flame, fireGlow } from './ghost.js';

const PW = 1080, PH = 1920;
const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
const seg = (t, a, b) => clamp((t - a) / (b - a));
const ss = x => { x = clamp(x); return x * x * (3 - 2 * x); };
const lerp = (a, b, u) => a + (b - a) * u;
const f12 = t => Math.floor(t * 12 + 1e-6), q12 = t => f12(t) / 12, q8 = t => Math.floor(t * 8 + 1e-6) / 8;

// ---------------- voice → timeline ----------------
const LINES = [], DURS = {}, K = {}, SB = [];
let CHUNKS = [], EB = 0;
export let DUR = 60, EV = [];
const SH = [];          // film shots: { t0, t1, kind, ...}

// the shots of each line (fractions of the line's bars, cut on the nearest beat). demo = a riding shot from the library demo,
// played from demo time a (b: stretched to b over the shot) and cropped to 9:16 around cx; the rest are drawn here in portrait.
const SCENES = [
  [{ f: 0, kind: 'demo', name: 'crane', a: .4, b: 4.1, cx: () => 1120 }, { f: .5, kind: 'title' }],
  [{ f: 0, kind: 'demo', name: 'side', a: 14.6, fire: 0, k: .72, cx: () => 930, card: 'name' }],
  [{ f: 0, kind: 'deal', burn: 0 }],
  [{ f: 0, kind: 'deal', burn: 1 }],
  [{ f: 0, kind: 'transform' }, { f: .55, kind: 'demo', name: 'side', a: 15.4, fire: 1, k: .72, cx: () => 930 }],
  [{ f: 0, kind: 'stare' }],
  [{ f: 0, kind: 'demo', name: 'rear', a: 18.8, fire: 1, k: 1, cx: () => 960, card: 2007 }, { f: .5, kind: 'demo', name: 'jump', a: 33.1, b: 37.0, fire: 1, k: .72, cx: u => 830 + ss(u) * 240, card: 2016 }],
  [{ f: 0, kind: 'demo', name: 'dawnride', a: 39.4, fire: 1, k: .72, cx: () => 930, dawn: 1 }, { f: .32, kind: 'end' }],
];
const CARDS = {
  name: { chip: 'PEMBALAP STUNT · DEBUT 1972', kana: 'ジョニー・ブレイズ', big: 'JOHNNY BLAZE' },
  2007: { year: '2007', chip: 'FILM LAYAR LEBAR', big: 'NICOLAS CAGE' },
  2016: { year: '2016', chip: 'SERIAL TV · AGENTS OF SHIELD', big: 'ROBBIE REYES' },
};

function buildChunks(WORDS) {   // ≤3 words per caption chunk, broken at punctuation
  CHUNKS = [];
  for (const [id] of LINES) {
    const ws = (WORDS[id] || []).map(w => Array.isArray(w) ? { w: w[0].replace(/[“”"]/g, ''), t0: K[id] + w[1], t1: K[id] + w[2] }   // words.json: [word, t0, t1]
      : { w: w.w ?? w.word, t0: K[id] + (w.t0 ?? w.start), t1: K[id] + (w.t1 ?? w.end) });
    let cur = []; const flush = () => { if (cur.length) CHUNKS.push({ words: cur, t0: cur[0].t0 - .05, t1: cur[cur.length - 1].t1 + .12 }); cur = []; };
    for (const w of ws) { cur.push(w); if (cur.length >= 3 || /[.,!?:;]$/.test(w.w)) flush(); }
    flush();
  }
  CHUNKS.forEach((c, i) => { if (CHUNKS[i + 1]) c.t1 = Math.min(c.t1, CHUNKS[i + 1].t0); });
}
function estimateChunks() {     // no words.json yet: spread the words over the line by length
  const ws = {};
  for (const [id, text] of LINES) {
    const parts = text.split(/\s+/).filter(Boolean), tot = parts.reduce((n, p) => n + p.length + 1, 0);
    let acc = 0; ws[id] = parts.map(p => { const a = acc / tot * DURS[id]; acc += p.length + 1; return { w: p, t0: a, t1: acc / tot * DURS[id] }; });
  }
  buildChunks(ws);
}

// ---------------- assets / canvases ----------------
const A = {};
const [LSc, LS] = canvas(W, H), [LEc, LE] = canvas(W, H);         // landscape picture + glow (demo shots draw here)
const [PGc, PG] = canvas(PW, PH), [PEc, PE] = canvas(PW, PH);     // portrait picture + glow
const [OVc, OV] = canvas(PW, PH);                                  // subtitles (go onto the "tape" after the picture)
let post;
const FN = { ...S0, crane: S1.crane, rear: S2.rear, jump: S3.jump };
const DSPAN = Object.fromEntries(DSHOTS.map(([a, b, n]) => [n, [a, b]]));

export async function init() {
  const lj = await (await fetch('lines.json')).json();
  for (const it of lj.items) LINES.push([it.id, it.text]);
  let dj = {}; try { const r = await fetch('out/vo/dur.json'); if (r.ok) dj = await r.json(); } catch (e) { }
  for (const [id, text] of LINES) DURS[id] = dj[id] ?? +(text.length / 14).toFixed(2);   // no voice yet → reading-speed estimate
  // each line starts on a bar; the transformation line (index 4) waits for the 3-bar pre-chorus build
  const LN = LINES.length, CHL = Math.min(4, LN - 2);
  let b = 0;
  LINES.forEach(([id], i) => {
    if (i === CHL && LN > 3) b = Math.max(b, (SB[1] ?? 0) + 5);
    SB[i] = b; K[id] = b * BAR + (i === 0 ? .7 : .3);
    b = Math.ceil((K[id] + DURS[id] + .3) / BAR - 1e-6);
  });
  EB = b; SB[LN] = EB;
  DUR = Math.round((EB * BAR + 3.2) * 10) / 10;
  try { const r = await fetch('out/vo/words.json'); if (r.ok) buildChunks(await r.json()); } catch (e) { }
  if (!CHUNKS.length) estimateChunks();

  // shots
  LINES.forEach((_, i) => {
    const sc = SCENES[Math.min(i, SCENES.length - 1)], t0 = SB[i] * BAR, t1 = i === LN - 1 ? DUR : SB[i + 1] * BAR;
    sc.forEach((s, j) => {
      const a = t0 + Math.round(s.f * (t1 - t0) / BEAT) * BEAT, z = j + 1 < sc.length ? t0 + Math.round(sc[j + 1].f * (t1 - t0) / BEAT) * BEAT : t1;
      SH.push({ ...s, t0: a, t1: z, line: i });
    });
  });

  // music: which demo bar plays under each film bar (the demo's sections: intro 0–4, title 5–6, verse 7–12, pre-chorus 13–15
  // with the one-beat cut-out, chorus 16–20, key-changed chorus 22–25, ending 26)
  const endAl = (src, loop, n) => { if (n <= 0) return []; const out = []; while (out.length < n - src.length) out.push(...loop); return [...out.slice(0, Math.max(0, n - src.length)), ...src].slice(-n); };
  const startAl = (src, loop, n) => { const out = [...src]; while (out.length < n) out.push(...loop); return out.slice(0, n); };
  const s1 = SB[1] ?? 1, sC = SB[CHL] ?? s1 + 5, sD = SB[LN - 1];
  const MB = [
    ...endAl([0, 1, 2, 3, 4], [0, 1, 2, 3], s1),
    ...startAl([5, 6, 7, 8, 9, 10, 11, 12], [9, 10, 11, 12], Math.max(0, sC - 3 - s1)),
    ...(sC - s1 > 0 ? [13, 14, 15].slice(-Math.min(3, sC - s1)) : []),
    ...startAl([16, 17, 18, 19, 20], [17, 18, 19, 20], Math.max(0, sD - sC)),
    ...endAl([22, 23, 24, 25], [22, 23], EB - sD),
    26, 27, 28];

  // sound events
  const E = [], add = (type, t, o = {}) => E.push({ type, t: +t.toFixed(3), ...o });
  add('crton', .02);
  add('music', 0, { bars: MB, bar: BAR });
  for (const s of SH) {
    const d = s.t1 - s.t0;
    if (s.t0 > .1 && s.kind !== 'transform') add('whoosh', s.t0 - .15, { v: .6 });
    if (s.kind === 'title') add('launch', s.t0);
    if (s.kind === 'deal' && !s.burn) add('sign', s.t0 + d * .3, { d: d * .5 });
    if (s.kind === 'deal' && s.burn) { add('ignite', s.t0 + .05, { v: .7 }); add('burn', s.t0, { d }); }
    if (s.kind === 'transform') { add('impact', s.t0); add('ignite', s.t0 + d * .3); add('roar', s.t0 + d * .3, { d: d * .7 + .6 }); }
    if (s.kind === 'stare') add('stare', s.t0, { d });
    if (s.kind === 'demo' && s.name !== 'crane') { add('engine', s.t0, { d, v: s.name === 'jump' ? 1.1 : .9 }); if (s.fire) add('fire', s.t0, { d }); }
    if (s.kind === 'demo' && !s.dawn && s.name !== 'jump') add('rain', s.t0, { d });
    if (s.name === 'jump') add('impact', s.t0, { v: .8 });
    if (s.card === 2007) add('tapenoise', s.t0 - 1 / 48, { d: 8 / 24 + .05 });
    if (s.kind === 'end') add('end', s.t0 + .1);
  }
  for (const [id] of LINES) add('vo', K[id], { id, d: DURS[id] });
  E.sort((a, b) => a.t - b.t); EV = E;

  // demo assets (drawn once)
  const st = streetPlate(4800, 700, 3, 'night'); A.street = smear(st, 16, 8); A.refl = reflectPlate(A.street, 340, .8);
  A.sky = skylinePlate(3840, 560, 9, 'night');
  const sd = streetPlate(4800, 700, 11, 'dawn'); A.streetDawn = smear(sd, 16, 8); A.reflDawn = reflectPlate(A.streetDawn, 340, .5);
  A.skyDawn = skylinePlate(3840, 560, 5, 'dawn');
  A.tallFar = tallFar(3200); A.tallNear = tallNear(st, 3600);
  A.jump = S3.jumpPlate();
  post = makePost(document.getElementById('gl'));
}

// ---------------- text helpers (every drawn word is recorded for readcheck) ----------------
let TX = [];
function txt(g, s, x, y, font, fill, o = {}) {
  g.save(); g.font = font; g.textAlign = o.align || 'center'; g.textBaseline = 'alphabetic'; g.lineJoin = 'round';
  if (o.ls) g.letterSpacing = o.ls + 'px';
  let m = g.measureText(s), sc = 1;
  if (o.maxW && m.width > o.maxW) sc = o.maxW / m.width;
  g.translate(x, y); g.scale(sc, sc);
  if (o.stroke) for (const [c, w] of o.stroke) { g.strokeStyle = c; g.lineWidth = w; g.strokeText(s, 0, 0); }
  g.fillStyle = fill; g.fillText(s, 0, 0);
  if (o.glow) { o.glow.save(); o.glow.font = font; o.glow.textAlign = g.textAlign; if (o.ls) o.glow.letterSpacing = o.ls + 'px'; o.glow.translate(x, y); o.glow.scale(sc, sc); o.glow.lineJoin = 'round';
    o.glow.strokeStyle = o.glowCol; o.glow.lineWidth = o.glowW || 14; o.glow.strokeText(s, 0, 0); o.glow.restore(); }
  g.restore();
  const w = m.width * sc, x0 = (o.align === 'left' ? x : o.align === 'right' ? x - w : x - w / 2);
  if ((o.alpha ?? 1) > .99 && g === PG && !o.noRec) TX.push({ id: s, text: s, x0, y0: y - m.actualBoundingBoxAscent * sc, x1: x0 + w, y1: y + m.actualBoundingBoxDescent * sc });
}
const chrome = (g, y0, y1) => { const gr = g.createLinearGradient(0, y0, 0, y1); gr.addColorStop(0, '#fff2e0'); gr.addColorStop(.46, '#ffc07a'); gr.addColorStop(.5, '#ffffff'); gr.addColorStop(.54, '#5a1a2a'); gr.addColorStop(.8, '#ff5a2a'); gr.addColorStop(1, '#ffd08a'); return gr; };

// ---------------- portrait backgrounds & shots ----------------
function nightSky(g, e, t, k = 0) {
  vgrad(g, 0, 0, PW, PH, [[0, '#04021a'], [.45, '#120a3a'], [.78, mix('#3a0d3a', '#5a1020', k)], [1, '#0a0410']]);
  const R = rng(91); for (let i = 0; i < 160; i++) { g.fillStyle = rgba('#ffffff', .2 + R() * .5); g.fillRect(R() * PW, R() * 1100, 2, 2); }
  const sk = A.sky, x = -((t * 40) % sk.w);
  for (const xx of [x, x + sk.w]) { g.drawImage(sk.c, xx, PH - 520 - sk.h * 1.2, sk.w * 1.2, sk.h * 1.2); e.drawImage(sk.e, xx, PH - 520 - sk.h * 1.2, sk.w * 1.2, sk.h * 1.2); }
  vgrad(g, 0, PH - 520, PW, 520, [[0, '#120a20'], [1, '#05030c']]);
}
function fireRow(g, e, y, hmax, u, seed = 1) {   // a wall of flame along the bottom of the frame
  for (let i = 0; i < 7; i++) { const x = 60 + i * 160, h = hmax * (.6 + .4 * hash(i * 3.1 + seed)) * u; flame(g, x, y, h, 220, 0, { seed: i + seed, lean: 0 }); fireGlow(e, x, y - h * .4, h * .9, .8 * u); }
}

function titleShot(g, e, t, lt) {
  nightSky(g, e, t, .6);
  fireRow(g, e, PH + 40, 520, ss(seg(lt, 0, .6)), 11);
  const flick = (() => { const k = f12(lt); return k < 1 ? 0 : k === 2 ? .3 : k === 4 ? .6 : 1; })();
  txt(g, 'ゴーストライダー', PW / 2, 560, '76px "Dela Gothic One"', '#35e7ff', { glow: e, glowCol: rgba('#35e7ff', .7 * flick), glowW: 10 });
  for (const [s, y] of [['GHOST', 820], ['RIDER', 1050]])
    txt(g, s, PW / 2, y, 'italic 900 250px Kanit', chrome(g, y - 190, y + 10), { maxW: 980, stroke: [['#1a0610', 28], ['#ff5a1c', 11]], glow: e, glowCol: rgba('#ff5a1c', .9 * flick), glowW: 18 });
  txt(g, '1972', 820, 1215, 'italic 900 150px Kanit', '#ff2a3a', { stroke: [['#1a0610', 14]], glow: e, glowCol: rgba('#ff2a3a', .8 * flick), glowW: 10 });
  txt(g, 'SIAPA DIA SEBENARNYA?', PW / 2, 1330, '600 50px "Barlow SC"', rgba('#ffe8d0', .95), { ls: 6 });
  const sx = -300 + seg(lt, .15, 1.2) * 1800;                         // running light across the letters
  e.save(); e.globalCompositeOperation = 'lighter';
  const sg = e.createLinearGradient(sx - 120, 0, sx + 120, 0); sg.addColorStop(0, rgba('#ffffff', 0)); sg.addColorStop(.5, rgba('#ffffff', .7)); sg.addColorStop(1, rgba('#ffffff', 0));
  e.fillStyle = sg; e.fillRect(sx - 120, 620, 240, 460); e.restore();
  if (lt < 2 / 24) { g.fillStyle = '#ffffff'; g.fillRect(0, 0, PW, PH); }
}

// the devil's contract: an original horned silhouette (no costume or likeness), the paper, the signature in red, then the burn
function devil(g, e, t, lt, laugh) {
  const cx = 540, by = 1000;
  airbrush(g, cx, 560, 520, 520, '#7a0a1a', .55);
  cel(g, [[cx - 560, by + 80], [cx - 420, 760], [cx - 220, 660], [cx, 640], [cx + 220, 660], [cx + 420, 760], [cx + 560, by + 80]], { f: '#0a0206', l: '#000', lw: 3, rim: { c: '#c81a2a', d: [0, 6] } });
  for (const sx of [-1, 1]) {   // horns curling up and out
    const hp = [[cx + sx * 90, 420], [cx + sx * 170, 330], [cx + sx * 230, 190], [cx + sx * 205, 90, 1], [cx + sx * 190, 190], [cx + sx * 140, 300], [cx + sx * 60, 380]];
    cel(g, hp, { f: '#1a080e', l: '#000', lw: 3, rim: { c: '#ff4a2a', d: [-sx * 4, 4] } });
  }
  const head = new Path2D(); head.ellipse(cx, 520, 150, 185, 0, 0, TAU);
  cel(g, head, { f: '#0c0208', l: '#000', lw: 3, rim: { c: '#c81a2a', d: [0, 6] } });
  cel(g, [[cx - 150, 560], [cx - 60, 700], [cx, 740, 1], [cx + 60, 700], [cx + 150, 560]], { f: '#0c0208' });   // pointed chin
  const blink = f12(lt) % 30 === 29 ? .15 : 1;
  for (const sx of [-1, 1]) {
    const ex = cx + sx * 62, ey = 520;
    cel(g, poly([[ex - sx * 48, ey - 18 * blink], [ex + sx * 40, ey + 6 * blink], [ex - sx * 30, ey + 18 * blink]]), { f: '#ffe27a', l: '#5a1a00', lw: 2 });
    airbrush(e, ex, ey, 80, 50, '#ffb02a', .8);
  }
  if (laugh > 0) {   // the grin opens when he cheats
    const o = 26 * laugh * (1 + .15 * Math.sin(f12(lt) * 2.1));
    cel(g, [[cx - 92, 628], [cx, 640 + o, 1], [cx + 92, 628], [cx, 646 + o * 1.6]], { f: '#ff4a2a', l: '#2a0004', lw: 2 });
    airbrush(e, cx, 640, 140, 40 + o, '#ff3a1a', .6 * laugh);
  }
}
function contract(g, e, t, lt, u, burn) {
  const cx = 540, cy = 1290, w = 660, h = 540, R = rng(7);
  g.save(); g.translate(cx, cy); g.rotate(-.06);
  // burn front climbs from the bottom; the paper only exists above it
  const front = burn ? lerp(h / 2 + 50, -h / 2 - 90, ss(seg(u, .02, .8))) : h / 2 + 200;
  const wave = x => front + Math.sin(x * .021 + t * 2) * 22 + Math.sin(x * .057 + 1.3) * 12;
  g.save();
  const clip = new Path2D(); clip.moveTo(-w, -h); clip.lineTo(w, -h); for (let x = w; x >= -w; x -= 20) clip.lineTo(x, wave(x)); clip.closePath();
  g.clip(clip);
  g.fillStyle = 'rgba(0,0,0,.45)'; g.fillRect(-w / 2 + 16, -h / 2 + 20, w, h);
  cel(g, poly([[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2]]), { f: '#f2e2b8', s: '#cdb487', so: [-10, -10], l: '#3a2410', lw: 3 });
  txt(g, 'PERJANJIAN', 0, -h / 2 + 90, '58px "Dela Gothic One"', '#6a1010', { noRec: 1 });
  for (let i = 0; i < 6; i++) { g.fillStyle = rgba('#5a4630', .55); let x = -w / 2 + 50; while (x < w / 2 - 60) { const ww = 30 + R() * 90; g.fillRect(x, -h / 2 + 150 + i * 38, Math.min(ww, w / 2 - 60 - x), 9); x += ww + 14; } }
  g.strokeStyle = '#3a2410'; g.lineWidth = 3; g.beginPath(); g.moveTo(-40, h / 2 - 60); g.lineTo(w / 2 - 50, h / 2 - 60); g.stroke();
  txt(g, 'TTD', -100, h / 2 - 66, '600 34px "Barlow SC"', '#3a2410', { noRec: 1 });
  const rev = burn ? 1 : ss(seg(u, .3, .8));
  g.save(); g.beginPath(); g.rect(-40, h / 2 - 150, (w / 2 + 10) * rev, 120); g.clip();
  txt(g, 'J. Blaze', 150, h / 2 - 72, 'italic 800 72px Kanit', '#9a0a0a', { alpha: rev, noRec: 1 });
  g.restore();
  if (!burn && rev > 0 && rev < 1) { const px = -40 + (w / 2 + 10) * rev; cel(g, poly([[px, h / 2 - 80], [px + 26, h / 2 - 150], [px + 40, h / 2 - 140], [px + 10, h / 2 - 74]]), { f: '#1a1418', l: '#000', lw: 2 }); }
  if (burn && front > -h / 2 - 40) {   // charred band along the front
    g.strokeStyle = '#2a1208'; g.lineWidth = 34; g.beginPath(); for (let x = -w; x <= w; x += 20) g[x === -w ? 'moveTo' : 'lineTo'](x, wave(x) - 6); g.stroke();
    g.strokeStyle = '#ff7a1c'; g.lineWidth = 6; g.stroke();
  }
  g.restore();
  if (burn && front > -h / 2 - 60) for (let x = -w / 2 + 30; x < w / 2; x += 95) { const y = wave(x); flame(g, x, y, 110 + 90 * hash(x + f12(t)), 110, 0, { seed: x, lean: .1 }); }
  g.restore();
  if (burn) {
    for (let x = -w / 2 + 30; x < w / 2; x += 190) fireGlow(e, cx + x, cy + wave(x) - 60, 230, ss(seg(u, 0, .1)) * (1 - ss(seg(u, .85, 1))));
    const Re = rng(300 + f12(t));   // embers
    for (let i = 0; i < 50; i++) { const x = cx - 400 + Re() * 800, y = cy + 300 - ((Re() * 900 + lt * 260) % 1100); g.fillStyle = rgba('#ffb02a', .8); g.fillRect(x, y, 4, 4); e.fillStyle = rgba('#ff7a1c', .6); e.fillRect(x - 3, y - 3, 10, 10); }
  }
}
function dealShot(g, e, t, lt, u, burn) {
  vgrad(g, 0, 0, PW, PH, [[0, '#0a0206'], [.5, '#3a0614'], [1, '#12020a']]);
  const Rr = rng(70 + f12(t)); for (let i = 0; i < 30; i++) { g.fillStyle = rgba('#ff5a2a', .4); g.fillRect(Rr() * PW, Rr() * PH, 3, 3); }
  devil(g, e, t, lt, burn ? ss(seg(u, .1, .3)) : 0);
  contract(g, e, t, lt, u, burn);
  if (!burn) {   // label: name chip
    const a = ss(seg(lt, .3, .6));
    g.save(); g.globalAlpha = a; g.fillStyle = rgba('#0a0620', .8); g.beginPath(); g.roundRect(70, 840, 520, 86, 10); g.fill(); g.strokeStyle = '#ff4a2a'; g.lineWidth = 3; g.stroke(); g.restore();
    txt(g, 'IBLIS · MEPHISTO', 330, 900, '700 50px "Barlow SC"', '#ffe0c0', { alpha: a, ls: 4 });
  } else {
    const a = ss(seg(u, .55, .7));
    if (a > 0) {
      txt(g, 'ROH IBLIS', PW / 2, 1200, '700 54px "Barlow SC"', rgba('#ffe0c0', a), { alpha: a, ls: 10 });
      txt(g, 'ZARATHOS', PW / 2, 1340, '122px "Dela Gothic One"', rgba('#ff2a1a', a), { alpha: a, maxW: 960, stroke: [['#1a0004', 16]], glow: e, glowCol: rgba('#ff3a10', .9 * a), glowW: 16 });
    }
  }
}

function helmetFront(g, e, cx, cy, s, glow, crack) {
  g.save(); g.translate(cx, cy); g.scale(s, s);
  const shell = new Path2D(); shell.ellipse(0, 0, 330, 360, 0, 0, TAU);
  cel(g, shell, { f: '#2e2a3a', s: '#1a1724', so: [26, 30], h: '#6e6890', ho: [-12, -16], l: '#08060c', lw: 5 });
  cel(g, poly([[-26, -360], [26, -360], [22, -120], [-22, -120]]), { f: '#ff8a2a', l: '#4a1806', lw: 3 });   // centre stripe
  const visor = path([[-300, -90], [0, -120], [300, -90], [290, 60], [0, 120], [-290, 60]]);
  cel(g, visor, { f: mix('#120c1e', '#ff8a2a', glow * .8), l: '#08060c', lw: 5 });
  g.save(); g.clip(visor);
  if (glow < .5) { g.strokeStyle = rgba('#7fd8ff', .7 * (1 - glow * 2)); g.lineWidth = 10; g.beginPath(); g.moveTo(-220, -60); g.lineTo(-60, -80); g.stroke(); }
  if (crack > 0) {   // the visor cracks from the centre, drawn on threes
    const R = rng(23); g.strokeStyle = '#fff4c0'; g.lineWidth = 5;
    for (let i = 0; i < 9; i++) { let x = 0, y = 0, a = R() * TAU; g.beginPath(); g.moveTo(0, 0); const L = 340 * crack * (.5 + R() * .5); for (let d = 0; d < L; d += 40) { a += (R() - .5) * .9; x += Math.cos(a) * 40; y += Math.sin(a) * 26; g.lineTo(x, y); } g.stroke(); }
  }
  if (glow > .3) for (const sx of [-1, 1]) { flame(g, sx * 120, 20, 120 * glow, 90, 0, { seed: sx + 4 }); }
  g.restore();
  cel(g, [[-180, 200], [180, 200], [140, 300], [-140, 300]], { f: '#1a1724', l: '#08060c', lw: 4 });   // chin vents
  for (let i = -2; i <= 2; i++) { g.fillStyle = '#08060c'; g.fillRect(i * 50 - 14, 222, 28, 54); }
  g.restore();
  if (glow > .3) for (const sx of [-1, 1]) fireGlow(e, cx + sx * 120 * s, cy + 10 * s, 220 * s * glow, 1);
}
function radialBurst(g, cx, cy, fr, cols, a = .5) {
  const R = rng(500 + fr);
  for (let i = 0; i < 70; i++) { const an = R() * TAU, w = .01 + R() * .03, r0 = 220 + R() * 240; g.fillStyle = rgba(cols[i % cols.length], a * (.4 + R() * .6)); g.beginPath(); g.moveTo(cx + Math.cos(an) * r0, cy + Math.sin(an) * r0); g.lineTo(cx + Math.cos(an - w) * 2400, cy + Math.sin(an - w) * 2400); g.lineTo(cx + Math.cos(an + w) * 2400, cy + Math.sin(an + w) * 2400); g.fill(); }
}
function transformShot(g, e, t, lt, u) {
  if (lt < 2 / 24) { g.fillStyle = '#ffffff'; g.fillRect(0, 0, PW, PH); return { bloom: .4 }; }   // impact frame on the chorus hit
  vgrad(g, 0, 0, PW, PH, [[0, '#1a0410'], [.5, '#5a0a14'], [1, '#12020a']]);
  radialBurst(g, 540, 900, Math.floor(lt * 8), ['#ff5a1c', '#ffb02a', '#2a0610'], .45);
  const fire = ss(seg(u, .28, .62)), s = 1 + q12(u) * .12;
  if (fire > 0) { flame(g, 540, 720, 1000 * fire, 700, 0, { seed: 9, n: 7 }); for (const sx of [-1, 1]) flame(g, 540 + sx * 300, 860, 520 * fire, 260, 0, { seed: sx + 12, lean: sx * .25 }); fireGlow(e, 540, 520, 900 * fire, 1); }
  helmetFront(g, e, 540, 920, s, ss(seg(u, .2, .4)), ss(seg(q8(u), .1, .3)));
  if (fire > .8) { const R = rng(9 + f12(t)); for (let i = 0; i < 40; i++) { const x = R() * PW, y = PH - ((R() * PH + lt * 500) % PH); g.fillStyle = rgba('#ffe27a', .8); g.fillRect(x, y, 5, 5); } }
  return { bloom: 1.1 };
}
function stareShot(g, e, t, lt, u) {
  vgrad(g, 0, 0, PW, PH, [[0, '#0a0206'], [1, '#1a0408']]);
  for (let i = 0; i < 6; i++) { const x = 90 + i * 180; flame(g, x, 640, 420 + 120 * hash(i + f12(t) * .3), 260, 0, { seed: i + 30 }); }
  fireGlow(e, 540, 400, 700, .9);
  cel(g, poly([[-20, 600], [1100, 600], [1100, 1340], [-20, 1340]]), { f: '#2e2a3a', l: '#08060c', lw: 5 });
  const visor = path([[-40, 700], [540, 660], [1120, 700], [1120, 1220], [540, 1260], [-40, 1220]]);
  cel(g, visor, { f: '#140a14', l: '#08060c', lw: 6 });
  g.save(); g.clip(visor);
  const ring = q12(lt);
  for (const ex of [300, 780]) {   // penance rings pour out of both eyes
    for (let k = 0; k < 7; k++) { const r = (ring * 150 + k * 70) % 490; g.strokeStyle = rgba(k % 2 ? '#ff7a1c' : '#ffd27a', .85 * (1 - r / 490)); g.lineWidth = 9; g.beginPath(); g.ellipse(ex, 950, r, r * .8, 0, 0, TAU); g.stroke(); }
    const core = new Path2D(); core.ellipse(ex, 950, 70, 46, 0, 0, TAU); cel(g, core, { f: '#fff4c0', l: '#ff7a1c', lw: 6 });
    flame(g, ex, 940, 120, 110, 0, { seed: ex });
  }
  // the enemy, tiny in the visor's reflection, curling up
  const fig = [[540, 1180], [500, 1180], [496, 1130], [478, 1100], [500, 1060], [520, 1046], [540, 1030], [560, 1046], [580, 1060], [600, 1100], [584, 1130], [580, 1180]];
  cel(g, fig, { f: rgba('#ff9a5a', .55) });
  g.restore();
  for (const ex of [300, 780]) { fireGlow(e, ex, 950, 380, 1); airbrush(e, ex, 950, 120, 80, '#fff0c0', .9); }
  const a = ss(seg(lt, .15, .5)), sl = (1 - a) * -300;
  txt(g, 'TATAPAN', 540 + sl, 260, 'italic 900 150px Kanit', chrome(g, 140, 270), { alpha: a, stroke: [['#1a0610', 20], ['#ff5a1c', 8]], glow: e, glowCol: rgba('#ff5a1c', .8 * a), glowW: 14 });
  txt(g, 'PENEBUSAN', 540 - sl, 420, 'italic 900 150px Kanit', chrome(g, 300, 430), { alpha: a, maxW: 1000, stroke: [['#1a0610', 20], ['#ff5a1c', 8]], glow: e, glowCol: rgba('#ff5a1c', .8 * a), glowW: 14 });
  txt(g, 'PENANCE STARE', 540, 1460, '700 56px "Barlow SC"', '#35e7ff', { alpha: a, ls: 10, glow: e, glowCol: rgba('#35e7ff', .6 * a), glowW: 8 });
  return { bloom: 1.0 };
}

function card(g, e, lt, c) {   // 80s anime caption card: slanted bar slides in on twos from the left
  const a = ss(seg(q12(lt), 0, .34)), x = (1 - a) * -1100;
  g.save(); g.translate(x, 0);
  g.fillStyle = rgba('#0a0620', .9); g.beginPath(); g.moveTo(-20, 150); g.lineTo(1040, 150); g.lineTo(980, 560); g.lineTo(-20, 560); g.fill();
  g.fillStyle = '#ff5a1c'; g.beginPath(); g.moveTo(-20, 560); g.lineTo(980, 560); g.lineTo(974, 574); g.lineTo(-20, 574); g.fill();
  g.restore();
  if (a < .99) return;
  if (c.year) {
    txt(g, c.year, 70, 370, 'italic 900 230px Kanit', '#ff2a3a', { align: 'left', stroke: [['#1a0610', 18]], glow: e, glowCol: rgba('#ff2a3a', .7), glowW: 12 });
    txt(g, c.chip, 70, 445, '700 50px "Barlow SC"', '#ffffff', { align: 'left', maxW: 900, ls: 4 });
    txt(g, c.big, 70, 535, 'italic 800 86px Kanit', chrome(g, 470, 540), { align: 'left', maxW: 900, stroke: [['#1a0610', 12], ['#ff5a1c', 5]] });
  } else {
    txt(g, c.kana, 70, 250, '54px "Dela Gothic One"', '#35e7ff', { align: 'left', glow: e, glowCol: rgba('#35e7ff', .6), glowW: 8 });
    txt(g, c.big, 70, 410, 'italic 900 140px Kanit', chrome(g, 300, 420), { align: 'left', maxW: 920, stroke: [['#1a0610', 18], ['#ff5a1c', 7]], glow: e, glowCol: rgba('#ff5a1c', .7), glowW: 12 });
    txt(g, c.chip, 70, 505, '700 50px "Barlow SC"', '#ffe0c0', { align: 'left', maxW: 900, ls: 4 });
  }
}

function endShot(g, e, t, lt) {
  nightSky(g, e, t, 1);
  fireRow(g, e, PH + 60, 600, 1, 21);
  const a = ss(seg(lt, 0, .5));
  g.save(); g.fillStyle = rgba('#05030c', .45 * a); g.fillRect(0, 0, PW, PH); g.restore();
  if (a < .99) return;
  txt(g, 'マーベル・トーク', PW / 2, 420, '60px "Dela Gothic One"', '#35e7ff', { glow: e, glowCol: rgba('#35e7ff', .7), glowW: 8 });
  for (const [s, y] of [['MARVEL', 640], ['TALK', 850]]) txt(g, s, PW / 2, y, 'italic 900 220px Kanit', chrome(g, y - 170, y + 10), { maxW: 960, stroke: [['#1a0610', 26], ['#ff5a1c', 10]], glow: e, glowCol: rgba('#ff5a1c', .85), glowW: 16 });
  txt(g, 'GHOST RIDER', PW / 2, 1060, 'italic 800 104px Kanit', '#ff8a2a', { stroke: [['#1a0610', 14]], glow: e, glowCol: rgba('#ff5a1c', .6), glowW: 10 });
  txt(g, 'MASUK AVENGERS?', PW / 2, 1160, '700 76px "Barlow SC"', '#ffffff', { ls: 6 });
  for (const [s, x, col] of [['YA', 330, '#35e7ff'], ['NGGAK', 750, '#ff3fa4']]) {
    g.fillStyle = rgba('#0a0620', .85); g.beginPath(); g.roundRect(x - 170, 1220, 340, 120, 16); g.fill(); g.strokeStyle = col; g.lineWidth = 6; g.stroke();
    e.strokeStyle = rgba(col, .8); e.lineWidth = 12; e.beginPath(); e.roundRect(x - 170, 1220, 340, 120, 16); e.stroke();
    txt(g, s, x, 1302, '700 76px "Barlow SC"', col);
  }
  const blink = Math.floor(lt * 3) % 2 ? 1 : .55;
  txt(g, 'TULIS DI KOMEN!', PW / 2, 1440, '700 58px "Barlow SC"', rgba('#ffe98a', blink), { ls: 8, alpha: 1 });
}

// ---------------- demo shot → 9:16 ----------------
function demoShot(s, lt, u) {
  const sp = DSPAN[s.name], dt = s.b != null ? s.a + (s.b - s.a) * u : s.a + lt;
  for (const x of [LS, LE]) { x.setTransform(1, 0, 0, 1, 0, 0); x.globalAlpha = 1; x.globalCompositeOperation = 'source-over'; x.filter = 'none'; x.fillStyle = '#000'; x.fillRect(0, 0, W, H); }
  GHOST.fire = s.dawn ? 1 - ss(seg(u, .2, .9)) : (s.fire || 0); setK(s.k ?? 1); GHOST.heads = []; GHOST.f = f12(dt);
  const over = FN[s.name]({ t: dt, lt: dt - sp[0], u: (dt - sp[0]) / (sp[1] - sp[0]), g: LS, e: LE, A, name: s.name }) || {};
  for (const [p, k] of GHOST.heads) fireGlow(LE, p.x, p.y, 300 * k, 1);
  const cw = H * PW / PH, sx = clamp(s.cx(u) - cw / 2, 0, W - cw);
  PG.drawImage(LSc, sx, 0, cw, H, 0, 0, PW, PH); PE.drawImage(LEc, sx, 0, cw, H, 0, 0, PW, PH);
  return over;
}

// ---------------- karaoke (cream words, the spoken one in flame orange) ----------------
function karaoke(t) {
  OV.clearRect(0, 0, PW, PH);
  const c = CHUNKS.find(c => t >= c.t0 && t < c.t1); if (!c) return;
  OV.save(); OV.font = '600 70px "Barlow SC"'; OV.textBaseline = 'middle'; OV.lineJoin = 'round';
  const sp = OV.measureText(' ').width, ws = c.words.map(w => OV.measureText(w.w).width);
  let sc = 1; const tw = ws.reduce((a, b) => a + b, 0) + sp * (ws.length - 1); if (tw > 960) sc = 960 / tw;
  OV.translate(PW / 2, 1640); OV.scale(sc, sc);
  let x = -tw / 2;
  c.words.forEach((w, k) => {
    OV.shadowColor = 'rgba(0,0,0,.55)'; OV.shadowBlur = 10; OV.shadowOffsetY = 3;
    OV.strokeStyle = '#120a1e'; OV.lineWidth = 11; OV.strokeText(w.w, x, 0); OV.shadowColor = 'transparent';
    OV.fillStyle = t >= w.t0 - .03 && t < w.t1 + .25 ? '#ffb02a' : '#fff0d0'; OV.fillText(w.w, x, 0);
    x += ws[k] + sp;
  });
  OV.restore();
}

// ---------------- page ----------------
export function render(t) {
  TX = [];
  FIRE.f = f12(t);
  for (const x of [PG, PE]) { x.setTransform(1, 0, 0, 1, 0, 0); x.globalAlpha = 1; x.globalCompositeOperation = 'source-over'; x.filter = 'none'; x.fillStyle = '#000'; x.fillRect(0, 0, PW, PH); }
  const s = SH.find(s => t >= s.t0 && t < s.t1) || SH[SH.length - 1];
  const lt = t - s.t0, u = clamp(lt / (s.t1 - s.t0));
  let over = {};
  if (s.kind === 'demo') { over = demoShot(s, lt, u); if (s.card) card(PG, PE, lt, CARDS[s.card]); }
  else if (s.kind === 'title') titleShot(PG, PE, t, lt);
  else if (s.kind === 'deal') dealShot(PG, PE, t, lt, u, s.burn);
  else if (s.kind === 'transform') over = transformShot(PG, PE, t, lt, u) || {};
  else if (s.kind === 'stare') over = stareShot(PG, PE, t, lt, u) || {};
  else if (s.kind === 'end') endShot(PG, PE, t, lt);
  karaoke(t);
  const tr = SH.find(x => x.card === 2007), trk = tr && t >= tr.t0 - 1 / 48 && t < tr.t0 + 8 / 24 ? 1 - .5 * ((t - tr.t0) * 24 / 8) : 0;
  const fade = clamp((DUR - t) / .8);
  if (fade < 1) for (const x of [PG, PE, OV]) { x.setTransform(1, 0, 0, 1, 0, 0); x.globalAlpha = 1 - fade; x.fillStyle = '#000'; x.fillRect(0, 0, PW, PH); x.globalAlpha = 1; }
  post.render(PGc, PEc, Math.round(t * 24), OVc, { power: Math.min(1, t / .6), track: trk, ...over });
}
export function TEXTS(t) {   // readcheck: titles, cards and end card (the karaoke is captions, not checked)
  render(t); return TX.filter(b => b.x1 - b.x0 > 4);
}
