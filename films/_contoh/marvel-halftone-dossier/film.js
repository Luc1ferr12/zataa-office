// Berkas: Villain Pengganti — Marvel Talk · Halftone Dossier (portrait 1080×1920).
// Engine pieces (el/txt/tf, per-char pop, halftone(), caption bar, stamp, dot wipe, paper + grain, render loop) follow the library
// demo styles/halftone-dossier/demo/index.html (MIT, LemoLab), resized to 9:16. Figures are original hooded silhouettes:
// no Marvel logo, costume, likeness or music.
// Timeline from the voice: lines.json L1..L9, out/vo/dur.json (line lengths), out/vo/words.json (word times → karaoke in the caption bar).
// One beat (scene) per line: scene i runs from line i's start to line i+1's start; cuts are dot wipes.
'use strict';
const NS = 'http://www.w3.org/2000/svg';
const W = 1080, H = 1920, FPS = 30;
const C = {
  paper: '#F2E8D5', navy: '#1B2038', blue: '#2E55D6', pink: '#FF5A87', yellow: '#FFC628', red: '#E3373F',
  cream: '#FFF4E2', night: '#171D38', night2: '#2A3568', steel: '#8F9BB8',
};
const F = { slab: "'Alfa Slab One'", bagel: "'Bagel Fat One'", mono: "'JetBrains Mono'", sans: "'Archivo Black'" };

// ---------------- helpers (demo) ----------------
function el(tag, attrs = {}, parent) { const e = document.createElementNS(NS, tag); for (const k in attrs) e.setAttribute(k, attrs[k]); if (parent) parent.appendChild(e); return e; }
function txt(parent, str, attrs) { const e = el('text', attrs, parent); e.textContent = str; return e; }
function tf(e, x = 0, y = 0, s = 1, r = 0, sy) { e.setAttribute('transform', `translate(${x.toFixed(2)} ${y.toFixed(2)}) rotate(${r.toFixed(2)}) scale(${s.toFixed(4)} ${(sy ?? s).toFixed(4)})`); }
function op(e, o) { e.setAttribute('opacity', Math.max(0, Math.min(1, o)).toFixed(3)); }
function show(e, v) { e.style.display = v ? '' : 'none'; }
const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
const seg = (t, a, b) => clamp((t - a) / (b - a));
const lerp = (a, b, p) => a + (b - a) * p;
const E = {
  out: p => 1 - Math.pow(1 - p, 3), in: p => p * p * p,
  io: p => p < .5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2,
  back: p => { const c = 1.9; return 1 + (c + 1) * Math.pow(p - 1, 3) + c * Math.pow(p - 1, 2); },
};
const pop = (t, t0, d = 0.38) => t < t0 ? 0 : E.back(seg(t, t0, t0 + d));
function rng(seed) { return () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
const mctx = document.createElement('canvas').getContext('2d');
function measure(str, size, family, weight = 400) { mctx.font = `${weight} ${size}px ${family}`; return mctx.measureText(str).width; }

function chars(parent, str, o) {
  const { x, y, size, family = F.slab, weight = 400, fill = C.navy, anchor = 'start', ls = 0, shadow, stroke, sw = 0 } = o;
  const g = el('g', {}, parent), arr = [...str];
  const widths = arr.map(c => measure(c, size, family, weight));
  const total = widths.reduce((a, b) => a + b, 0) + ls * (arr.length - 1);
  let cx = anchor === 'middle' ? x - total / 2 : anchor === 'end' ? x - total : x;
  const x0 = cx;
  const items = arr.map((ch, i) => {
    const cg = el('g', {}, g);
    const base = { x: 0, y: 0, 'font-size': size, 'font-family': family, 'font-weight': weight, 'text-anchor': 'middle' };
    if (shadow) txt(cg, ch, { ...base, x: shadow.dx, y: shadow.dy, fill: shadow.fill, class: 'mul' });
    const st = stroke ? { stroke, 'stroke-width': sw, 'paint-order': 'stroke', 'stroke-linejoin': 'round' } : {};
    txt(cg, ch, { ...base, fill, ...st });
    const it = { g: cg, x: cx + widths[i] / 2, y, w: widths[i], size };
    cx += widths[i] + ls; tf(cg, it.x, it.y); return it;
  });
  return { g, items, total, box: [x0, y - size * .78, x0 + total, y + size * .12], str };
}
function charsPop(c, t, t0, stagger = 0.05, d = 0.38, from = 60) {
  c.items.forEach((it, i) => {
    const s = t0 + i * stagger, p = seg(t, s, s + d), h = it.size * 0.35;
    if (t < s) { op(it.g, 0); return; }
    op(it.g, 1);
    const sc = E.back(p), sq = 1 + 0.25 * Math.sin(p * Math.PI) * (1 - p);
    it.g.setAttribute('transform', `translate(${it.x} ${it.y + from * (1 - E.out(p))}) translate(0 ${-h}) scale(${(sc / sq).toFixed(3)} ${(sc * sq).toFixed(3)}) translate(0 ${h})`);
  });
}
function halftone(parent, { x0 = 0, y0 = 0, w = W, h = H, step = 24, angle = 15, color, f, maxK = 0.62 }) {
  const a = angle * Math.PI / 180, ca = Math.cos(a), sa = Math.sin(a), n = Math.ceil(Math.hypot(w, h) / step / 2) + 2;
  let d = '';
  for (let i = -n; i <= n; i++) for (let j = -n; j <= n; j++) {
    const u = i * step, v = j * step, x = x0 + w / 2 + u * ca - v * sa, y = y0 + h / 2 + u * sa + v * ca;
    if (x < x0 - step || x > x0 + w + step || y < y0 - step || y > y0 + h + step) continue;
    const s = clamp(f(x, y)); if (s < 0.05) continue;
    const r = s * step * maxK;
    d += `M${(x - r).toFixed(1)} ${y.toFixed(1)}a${r.toFixed(1)} ${r.toFixed(1)} 0 1 0 ${(2 * r).toFixed(1)} 0a${r.toFixed(1)} ${r.toFixed(1)} 0 1 0 ${(-2 * r).toFixed(1)} 0`;
  }
  return el('path', { d, fill: color }, parent);
}
const radial = (cx, cy, R, pw = 1.2) => (x, y) => Math.pow(clamp(1 - Math.hypot(x - cx, y - cy) / R), pw);
const edge = (R = 1100, pw = 1.6) => (x, y) => Math.pow(clamp(Math.hypot((x - W / 2) * 1.5, y - H / 2) / R - 0.35), pw) * 1.3;
const ramp = (y0, y1, pw = 1.3) => (x, y) => Math.pow(seg(y, y0, y1), pw);
function bg(parent, color) { return el('rect', { width: W, height: H, fill: color }, parent); }
function stampEl(parent, str, { size = 150, color = C.red, family = F.sans, padX = 44, padY = 22, border = 11 } = {}) {
  const g = el('g', {}, parent), inner = el('g', { filter: 'url(#stampInk)' }, g);
  const w = measure(str, size, family) + padX * 2, h = size * 1.08 + padY * 2;
  el('rect', { x: -w / 2, y: -h / 2, width: w, height: h, rx: 20, fill: 'none', stroke: color, 'stroke-width': border }, inner);
  el('rect', { x: -w / 2 + border * 1.8, y: -h / 2 + border * 1.8, width: w - border * 3.6, height: h - border * 3.6, rx: 11, fill: 'none', stroke: color, 'stroke-width': border * 0.35 }, inner);
  txt(inner, str, { x: 0, y: size * 0.36, 'font-size': size, 'font-family': family, fill: color, 'text-anchor': 'middle' });
  return { g, w, h, str };
}
function stampAnim(s, t, t0, x, y, rot) {
  if (t < t0 - 0.09) { op(s.g, 0); return false; }
  const p = seg(t, t0 - 0.09, t0), after = Math.max(0, t - t0), bounce = 1 + 0.05 * Math.sin(after * 30) * Math.exp(-after * 9);
  op(s.g, p < 1 ? 0.3 + 0.7 * p : 0.93); tf(s.g, x, y, lerp(2.6, 1, E.in(p)) * bounce, rot);
  return p >= 1;
}

// ---------------- props & figures (original) ----------------
const INK = { stroke: C.navy, 'stroke-width': 7, 'stroke-linejoin': 'round', 'stroke-linecap': 'round' };
// a hooded figure, feet at (0,0), ~640 tall. face: 'q' (question mark), 'slits' (mask), 'blank'
function figure(parent, { cloak = C.navy2 ?? C.night2, face = 'q', faceFill = C.cream, halo = null } = {}) {
  const g = el('g', {}, parent), b = el('g', { filter: 'url(#boil)' }, g);
  if (halo) { const hg = el('g', {}, b); el('circle', { cx: 0, cy: -470, r: 172, fill: 'none', stroke: halo, 'stroke-width': 10, 'stroke-dasharray': '14 22' }, hg); el('circle', { cx: 0, cy: -470, r: 200, fill: 'none', stroke: halo, 'stroke-width': 4 }, hg); g.halo = hg; }
  el('path', { d: 'M-150 -330 C-190 -200 -230 -90 -250 0 L250 0 C230 -90 190 -200 150 -330 C90 -372 -90 -372 -150 -330 Z', fill: cloak, ...INK }, b);
  el('path', { d: 'M-40 -330 L0 -150 L40 -330', fill: 'none', ...INK, 'stroke-width': 5 }, b);
  el('path', { d: 'M-120 -430 C-130 -560 -60 -610 0 -612 C60 -610 130 -560 120 -430 C110 -360 60 -330 0 -330 C-60 -330 -110 -360 -120 -430 Z', fill: cloak, ...INK }, b);
  el('ellipse', { cx: 0, cy: -452, rx: 70, ry: 84, fill: faceFill, ...INK, 'stroke-width': 6 }, b);
  const eyes = el('g', {}, b);
  if (face === 'q') txt(eyes, '?', { x: 0, y: -412, 'font-size': 120, 'font-family': F.bagel, fill: C.navy, 'text-anchor': 'middle' });
  if (face === 'slits') { el('rect', { x: -46, y: -478, width: 34, height: 12, rx: 4, fill: C.navy }, eyes); el('rect', { x: 12, y: -478, width: 34, height: 12, rx: 4, fill: C.navy }, eyes); el('path', { d: 'M-30 -405 L30 -405', ...INK, 'stroke-width': 5 }, eyes); el('path', { d: 'M0 -536 L0 -500', ...INK, 'stroke-width': 4 }, eyes); }
  g.eyes = eyes; return g;
}
function clockProp(parent, r = 120) {
  const g = el('g', {}, parent), b = el('g', { filter: 'url(#boil)' }, g);
  el('circle', { cx: 0, cy: 0, r, fill: C.cream, ...INK }, b);
  for (let i = 0; i < 12; i++) { const a = i / 12 * Math.PI * 2; el('line', { x1: Math.sin(a) * r * .78, y1: -Math.cos(a) * r * .78, x2: Math.sin(a) * r * .9, y2: -Math.cos(a) * r * .9, ...INK, 'stroke-width': i % 3 ? 4 : 7 }, b); }
  const hm = el('line', { x1: 0, y1: 0, x2: 0, y2: -r * .5, ...INK, 'stroke-width': 9 }, b), hh = el('line', { x1: 0, y1: 0, x2: 0, y2: -r * .72, stroke: C.red, 'stroke-width': 6, 'stroke-linecap': 'round' }, b);
  el('circle', { cx: 0, cy: 0, r: 9, fill: C.navy }, b);
  return { g, set: (t) => { hm.setAttribute('transform', `rotate(${(t * 40) % 360})`); hh.setAttribute('transform', `rotate(${(t * 480) % 360})`); } };
}
function starburst(parent, r0, r1, n, fill) {
  let d = ''; for (let i = 0; i < n * 2; i++) { const a = i / (n * 2) * Math.PI * 2, r = i % 2 ? r0 : r1; d += (i ? 'L' : 'M') + (Math.cos(a) * r).toFixed(1) + ' ' + (Math.sin(a) * r).toFixed(1); }
  return el('path', { d: d + 'Z', fill, ...INK }, parent);
}
function bigNumeral(parent, str, x, y, size, fill, dots, id) {
  const g = el('g', {}, parent);
  txt(g, str, { x, y, 'font-size': size, 'font-family': F.bagel, fill, 'text-anchor': 'middle' });
  const cp = el('clipPath', { id }, g); txt(cp, str, { x, y, 'font-size': size, 'font-family': F.bagel, 'text-anchor': 'middle' });
  const hg = el('g', { 'clip-path': `url(#${id})`, class: 'mul' }, g);
  halftone(hg, { color: dots, step: 22, angle: 45, f: ramp(y - size * .8, y, 1.0), maxK: .7 });
  return g;
}
function card(parent, w, h, fill = C.cream, rot = 0) {
  const g = el('g', {}, parent);
  el('rect', { x: -w / 2 + 10, y: -h / 2 + 12, width: w, height: h, rx: 10, fill: C.pink, class: 'mul' }, g);
  el('rect', { x: -w / 2, y: -h / 2, width: w, height: h, rx: 10, fill, ...INK, 'stroke-width': 6 }, g);
  return g;
}
function lines(parent, x, y, w, n, gap = 34) { for (let i = 0; i < n; i++) el('rect', { x, y: y + i * gap, width: w * (i === n - 1 ? .55 : .9 - (i % 3) * .08), height: 12, rx: 6, fill: C.navy, opacity: .55 }, parent); }

// ---------------- stage ----------------
const world = document.getElementById('world'), cam = document.getElementById('cam'), hud = document.getElementById('hud'), capL = document.getElementById('cap');
const wipeL = document.getElementById('wipe'), flash = document.getElementById('flash'), fade = document.getElementById('fade');
const scenes = [];
let TXT = [];   // readcheck registry: {s (scene), c (chars), t0}
function scene(t0, t1, build) { const g = el('g', {}, world); const s = { g, t0, t1 }; s.update = build(g, s); scenes.push(s); return s; }
const reg = (s, c, t0) => (TXT.push({ s, c, t0 }), c);

// ---------------- voice → timeline ----------------
const LINES = [], DURS = {}, K = {}, GAP = .55;
let DUR = 60, EV = [], CHUNKS = [], CUTS = [], SHAKES = [], FLASHES = [];
const ev = (t, type, o = {}) => EV.push({ t: +t.toFixed(3), type, ...o });

function buildChunks(WORDS) {
  for (const [id] of LINES) {
    const ws = (WORDS[id] || []).map(([w, a, b]) => ({ w: w.replace(/[“”"]/g, ''), t0: K[id] + a, t1: K[id] + b }));
    let cur = []; const flush = () => { if (cur.length) CHUNKS.push({ words: cur, t0: cur[0].t0 - .05, t1: cur[cur.length - 1].t1 + .12 }); cur = []; };
    ws.forEach((w, i) => { cur.push(w); if (cur.length >= 3 || /[.,!?…:]$/.test(w.w) || i === ws.length - 1) flush(); });
  }
  for (let i = 0; i < CHUNKS.length - 1; i++) if (CHUNKS[i + 1].t0 - CHUNKS[i].t1 < .45) CHUNKS[i].t1 = CHUNKS[i + 1].t0;
}
// karaoke = the dossier's caption bar: navy pill, pink overprint shadow, cream words, the spoken word in yellow
const CAPY = 1655, CAPS = 58;
let capG, capBack, capFront, capText, capOn = -1;
function buildCaption() {
  capG = el('g', {}, capL);
  capBack = el('rect', { rx: 16, fill: C.pink, class: 'mul' }, capG);
  capFront = el('rect', { rx: 16, fill: C.navy }, capG);
  capText = el('text', { 'font-size': CAPS, 'font-family': F.sans }, capG);
}
function karaoke(t) {
  const i = CHUNKS.findIndex(c => t >= c.t0 && t < c.t1);
  show(capG, i >= 0); if (i < 0) return;
  const c = CHUNKS[i];
  if (capOn !== i) {
    capOn = i; capText.textContent = '';
    c.spans = c.words.map((w, k) => { const sp = el('tspan', {}, capText); sp.textContent = (k ? ' ' : '') + w.w; return sp; });
    const tw = measure(c.words.map(w => w.w).join(' '), CAPS, F.sans), px = 34, hg = CAPS * 1.7;
    for (const [r, d] of [[capBack, 9], [capFront, 0]]) { r.setAttribute('x', -tw / 2 - px + d); r.setAttribute('y', -hg / 2 + d); r.setAttribute('width', tw + px * 2); r.setAttribute('height', hg); }
    capText.setAttribute('x', -tw / 2); capText.setAttribute('y', CAPS * .36);
  }
  c.words.forEach((w, k) => c.spans[k].setAttribute('fill', t >= w.t0 - .03 && t < w.t1 + .25 ? C.yellow : C.cream));
  const p = seg(t, c.t0, c.t0 + .3);
  tf(capG, W / 2, CAPY + 30 * (1 - E.out(p)), lerp(.86, 1, E.back(p)), -.8);
}

// ---------------- the file ----------------
function buildAll() {
  const L = i => K['L' + i], D = i => DURS['L' + i];
  const S = i => [i === 1 ? 0 : L(i) - .15, i === 9 ? DUR : L(i + 1) - .15];
  const head = (g, s, str, x, y, size, o = {}) => reg(s, chars(g, str, { x, y, size, family: F.slab, fill: o.fill || C.navy, shadow: { fill: o.sh || C.blue, dx: 8, dy: 8 }, ...o }), o.t0 ?? s.t0);
  const mono = (g, str, x, y, size = 30, fill = C.navy, anchor = 'start') => txt(g, str, { x, y, 'font-size': size, 'font-family': F.mono, 'font-weight': 800, fill, 'text-anchor': anchor, 'letter-spacing': 2 });

  // 1 · the case opens: the big villain is missing
  scene(...S(1), (g, s) => {
    bg(g, C.paper);
    halftone(g, { color: C.pink, step: 24, angle: 15, f: edge(1150, 1.5), maxK: .66 });
    halftone(g, { color: C.yellow, step: 24, angle: 70, f: radial(540, 1180, 560, 1.1), maxK: .62 }).setAttribute('class', 'mul');
    const sub = mono(g, 'STATUS: RAHASIA', 70, 300, 30, C.red);
    const h1 = head(g, s, 'VILLAIN', 70, 470, 172), h2 = head(g, s, 'HILANG', 70, 640, 172, { sh: C.pink });
    const fg = el('g', {}, g), fig = figure(fg, { cloak: C.night2, face: 'q' });
    const st = stampEl(g, 'DICARI', { size: 150 });
    const t1 = L(1) + .3, tS = L(1) + Math.min(D(1) * .62, 3.2);
    ev(t1, 'pops', { n: 7 }); ev(tS, 'stamp'); SHAKES.push([tS, 16, .3]);
    return (t) => {
      op(sub, seg(t, L(1) + .1, L(1) + .2)); charsPop(h1, t, t1, .05); charsPop(h2, t, t1 + .4, .05);
      tf(fg, 540, lerp(2300, 1480, E.back(seg(t, L(1) + .7, L(1) + 1.2))), 1 + .006 * Math.sin(t * 2.4));
      stampAnim(st, t, tS, 700, 1080, -9);
    };
  });
  // 2 · exhibit 01: Kang, the time traveller, set up since Loki (2021)
  scene(...S(2), (g, s) => {
    bg(g, C.paper);
    bigNumeral(g, '01', 760, 1060, 540, C.yellow, C.pink, 'n01');
    halftone(g, { color: C.blue, step: 22, angle: 20, f: radial(300, 1250, 650, 1.3), maxK: .6 }).setAttribute('class', 'mul');
    const chip = mono(g, 'BARANG BUKTI 01', 70, 300, 32, C.red);
    const h1 = head(g, s, 'KANG', 70, 470, 190);
    const sub = mono(g, 'PENJELAJAH WAKTU', 74, 540, 34);
    const fg = el('g', {}, g), fig = figure(fg, { cloak: C.blue, face: 'blank', faceFill: C.steel, halo: C.yellow });
    const ck = clockProp(g, 110);
    const note = el('g', {}, g); card(note, 320, 150, C.yellow, -4); txt(note, 'SERIAL', { x: 0, y: -10, 'font-size': 34, 'font-family': F.mono, 'font-weight': 800, fill: C.navy, 'text-anchor': 'middle' }); txt(note, 'LOKI · 2021', { x: 0, y: 44, 'font-size': 44, 'font-family': F.sans, fill: C.navy, 'text-anchor': 'middle' });
    const tag = stampEl(g, 'FAKTA', { size: 90, color: C.blue });
    const tN = L(2) + D(2) * .55, tT = L(2) + D(2) * .85;
    ev(L(2) + .1, 'pops', { n: 4 }); ev(tN, 'slide'); ev(tT, 'stamp', { small: 1 }); ev(L(2) + .9, 'tick', { d: D(2) - .9 });
    return (t) => {
      op(chip, seg(t, s.t0 + .1, s.t0 + .2)); charsPop(h1, t, L(2) + .1, .07); op(sub, seg(t, L(2) + .5, L(2) + .6));
      tf(fg, 360, lerp(2300, 1470, E.back(seg(t, L(2) + .3, L(2) + .8))));
      fig.halo.setAttribute('transform', `translate(0 -470) rotate(${t * 30}) translate(0 470)`);
      tf(ck.g, 830, 1150, pop(t, L(2) + .6), Math.sin(t * 3) * 3); ck.set(t);
      tf(note, 790, lerp(2200, 1400, E.back(seg(t, tN, tN + .4))), 1, -5);
      stampAnim(tag, t, tT, 820, 700, 8);
    };
  });
  // 3 · exhibit 02: late 2023, the actor's contract is cut
  scene(...S(3), (g, s) => {
    bg(g, C.paper);
    halftone(g, { color: C.yellow, step: 24, angle: 15, f: edge(1100, 1.4), maxK: .66 });
    const chip = mono(g, 'BARANG BUKTI 02', 70, 300, 32, C.red);
    const h1 = head(g, s, 'AKHIR', 70, 460, 150), h2 = head(g, s, '2023', 70, 620, 170, { sh: C.pink });
    const doc = el('g', {}, g); card(doc, 640, 760, C.cream, 0);
    txt(doc, 'KONTRAK', { x: -270, y: -290, 'font-size': 64, 'font-family': F.slab, fill: C.navy });
    txt(doc, 'PEMERAN · KANG', { x: -270, y: -230, 'font-size': 30, 'font-family': F.mono, 'font-weight': 800, fill: C.navy });
    lines(doc, -270, -170, 540, 9);
    el('path', { d: 'M-250 290 C-200 250 -160 320 -110 280 C-70 250 -40 300 0 285', fill: 'none', ...INK, 'stroke-width': 5 }, doc);
    const st = stampEl(g, 'DIPUTUS', { size: 140 });
    const tS = L(3) + Math.min(D(3) * .6, 3.0);
    ev(L(3) + .1, 'pops', { n: 9 }); ev(L(3) + .5, 'slide'); ev(tS, 'stamp', { big: 1 }); SHAKES.push([tS, 22, .4]);
    return (t) => {
      op(chip, seg(t, s.t0 + .1, s.t0 + .2)); charsPop(h1, t, L(3) + .1, .06); charsPop(h2, t, L(3) + .45, .08);
      tf(doc, 560, lerp(2400, 1180, E.back(seg(t, L(3) + .5, L(3) + 1.0))), 1, lerp(8, -3, seg(t, L(3) + .5, L(3) + 1.0)));
      stampAnim(st, t, tS, 560, 1180, -12);
    };
  });
  // 4 · the film changes its name (night page: a secret)
  scene(...S(4), (g, s) => {
    bg(g, C.night);
    halftone(g, { color: C.night2, step: 24, angle: 15, f: (x, y) => .35 + .5 * radial(540, 900, 900, 1)(x, y), maxK: .7 });
    halftone(g, { color: C.blue, step: 24, angle: 70, f: edge(1100, 1.3), maxK: .6 });
    const chip = mono(g, 'JUDUL FILM · AVENGERS 5', 70, 300, 32, C.yellow);
    const old = reg(s, chars(g, 'THE KANG', { x: 540, y: 700, size: 130, family: F.slab, fill: C.cream, anchor: 'middle', shadow: { fill: C.blue, dx: 8, dy: 8 } }), L(4));
    const old2 = reg(s, chars(g, 'DYNASTY', { x: 540, y: 850, size: 130, family: F.slab, fill: C.cream, anchor: 'middle', shadow: { fill: C.blue, dx: 8, dy: 8 } }), L(4));
    const bar1 = el('rect', { x: 110, y: 638, height: 30, rx: 6, fill: C.red }, g), bar2 = el('rect', { x: 130, y: 788, height: 30, rx: 6, fill: C.red }, g);   // struck through, still readable
    const arrow = txt(g, '▼', { x: 540, y: 1040, 'font-size': 90, 'font-family': F.sans, fill: C.yellow, 'text-anchor': 'middle' });
    const nw = reg(s, chars(g, 'AVENGERS:', { x: 540, y: 1220, size: 112, family: F.bagel, fill: C.yellow, anchor: 'middle', shadow: { fill: C.red, dx: 8, dy: 8 } }), L(4) + D(4) * .5);
    const nw2 = reg(s, chars(g, 'DOOMSDAY', { x: 540, y: 1370, size: 138, family: F.bagel, fill: C.yellow, anchor: 'middle', shadow: { fill: C.red, dx: 8, dy: 8 } }), L(4) + D(4) * .5);
    const tR = L(4) + D(4) * .3, tN = L(4) + D(4) * .5;
    ev(L(4) + .1, 'pops', { n: 6 }); ev(tR, 'swipe'); ev(tN, 'pops', { n: 8, hi: 1 }); ev(tN + .6, 'boing');
    return (t) => {
      op(chip, seg(t, s.t0 + .1, s.t0 + .2)); charsPop(old, t, L(4) + .1, .04); charsPop(old2, t, L(4) + .3, .04);
      const r = E.out(seg(t, tR, tR + .25)), r2 = E.out(seg(t, tR + .15, tR + .4));
      bar1.setAttribute('width', (860 * r).toFixed(1)); bar2.setAttribute('width', (820 * r2).toFixed(1));
      op(arrow, seg(t, tN - .2, tN)); charsPop(nw, t, tN, .04, .38, 80); charsPop(nw2, t, tN + .3, .045, .38, 80);
    };
  });
  // 5 · exhibit 03: July 2024, a famous face comes back
  scene(...S(5), (g, s) => {
    bg(g, C.paper);
    bigNumeral(g, '03', 400, 1560, 560, C.pink, C.blue, 'n03');
    halftone(g, { color: C.yellow, step: 22, angle: 15, f: radial(700, 1050, 620, .9), maxK: .7 }).setAttribute('class', 'mul');
    const chip = mono(g, 'BARANG BUKTI 03', 70, 300, 32, C.red);
    const h1 = head(g, s, 'JULI', 70, 460, 160), h2 = head(g, s, '2024', 70, 630, 170, { sh: C.pink });
    const sub = mono(g, 'SDCC · SAN DIEGO', 74, 700, 34);
    const bg2 = el('g', {}, g); starburst(bg2, 190, 300, 14, C.yellow);
    const fg = el('g', {}, g); figure(fg, { cloak: C.night2, face: 'q' });
    const word = chars(g, 'BALIK!', { x: 720, y: 820, size: 120, family: F.bagel, fill: C.cream, stroke: C.navy, sw: 16, anchor: 'middle', shadow: { fill: C.pink, dx: 7, dy: 7 } });
    const st = stampEl(g, 'KEMBALI', { size: 120, color: C.red });
    const tW = L(5) + D(5) * .45, tS = L(5) + D(5) * .8;
    ev(L(5) + .1, 'pops', { n: 8 }); ev(tW, 'boing'); ev(tS, 'stamp'); SHAKES.push([tS, 14, .3]);
    return (t) => {
      op(chip, seg(t, s.t0 + .1, s.t0 + .2)); charsPop(h1, t, L(5) + .1, .06); charsPop(h2, t, L(5) + .4, .08); op(sub, seg(t, L(5) + .8, L(5) + .9));
      tf(bg2, 700, 1150, pop(t, L(5) + .4, .45) * (1 + .03 * Math.sin(t * 6)), t * 12);
      tf(fg, 700, lerp(2300, 1500, E.back(seg(t, L(5) + .5, L(5) + 1.0))), .92);
      charsPop(word, t, tW, .05);
      stampAnim(st, t, tS, 640, 1300, -8);
    };
  });
  // 6 · the mugshot: not the hero you remember
  scene(...S(6), (g, s) => {
    bg(g, C.cream);
    for (let k = 0; k <= 8; k++) { const y = 1500 - k * 100; el('line', { x1: 0, y1: y, x2: W, y2: y, stroke: C.navy, 'stroke-width': k % 2 ? 3 : 6, opacity: .7 }, g); txt(g, String(150 + k * 10), { x: 40, y: y - 10, 'font-size': 28, 'font-family': F.mono, 'font-weight': 800, fill: C.navy }); }
    halftone(g, { color: C.blue, step: 22, angle: 15, f: edge(1150, 1.6), maxK: .62 }).setAttribute('class', 'mul');
    const fg = el('g', {}, g), fig = figure(fg, { cloak: C.night2, face: 'slits', faceFill: C.steel });
    const plate = el('g', {}, g);
    el('rect', { x: -330, y: -80, width: 660, height: 160, rx: 10, fill: C.navy }, plate);
    const pOld = txt(plate, 'IRON MAN', { x: 0, y: 26, 'font-size': 80, 'font-family': F.sans, fill: C.cream, 'text-anchor': 'middle' });
    const xMark = el('path', { d: 'M-250 -50 L250 50 M-250 50 L250 -50', stroke: C.red, 'stroke-width': 16, 'stroke-linecap': 'round', fill: 'none' }, plate);
    const pNew = txt(plate, 'DOCTOR DOOM', { x: 0, y: 26, 'font-size': 80, 'font-family': F.sans, fill: C.yellow, 'text-anchor': 'middle' });
    const h1 = head(g, s, 'BUKAN', 70, 420, 150, { sh: C.pink }), h2 = head(g, s, 'PAHLAWAN', 70, 570, 130);
    const tX = L(6) + D(6) * .35, tN = L(6) + D(6) * .6;
    FLASHES.push(L(6) + .25, L(6) + 1.0); ev(L(6) + .25, 'shutter'); ev(L(6) + 1.0, 'shutter'); ev(tX, 'stamp', { small: 1 }); ev(tN, 'pops', { n: 6, hi: 1 });
    return (t) => {
      charsPop(h1, t, L(6) + .1, .06); charsPop(h2, t, L(6) + .4, .05);
      tf(fg, 560, 1500, 1 + .04 * seg(t, s.t0, s.t1));
      tf(plate, 560, 1210, pop(t, L(6) + .4), -2);
      op(pOld, 1 - seg(t, tN - .05, tN)); op(xMark, seg(t, tX, tX + .05) * (1 - seg(t, tN - .05, tN))); op(pNew, seg(t, tN, tN + .05));
    };
  });
  // 7 · evidence board: the theory (Doom = a Tony from another universe)
  scene(...S(7), (g, s) => {
    bg(g, C.paper);
    halftone(g, { color: C.pink, step: 24, angle: 15, f: edge(1050, 1.3), maxK: .68 });
    const h1 = head(g, s, 'TEORI', 70, 440, 170, { sh: C.pink });
    const sub = mono(g, 'BELUM DIKONFIRMASI MARVEL', 74, 510, 30, C.red);
    const cA = el('g', {}, g); card(cA, 380, 470, C.cream);
    const hA = el('g', {}, cA); el('circle', { cx: 0, cy: -60, r: 90, fill: C.steel, ...INK }, hA); el('path', { d: 'M-130 140 C-110 40 110 40 130 140 Z', fill: C.steel, ...INK }, hA);
    txt(cA, 'TONY STARK', { x: 0, y: 200, 'font-size': 44, 'font-family': F.sans, fill: C.navy, 'text-anchor': 'middle' });
    const cB = el('g', {}, g); card(cB, 380, 470, C.cream);
    const fB = el('g', {}, cB); const fg2 = figure(fB, { cloak: C.night2, face: 'slits', faceFill: C.steel }); tf(fg2, 0, 170, .5);
    txt(cB, 'DOOM', { x: 0, y: 200, 'font-size': 44, 'font-family': F.sans, fill: C.navy, 'text-anchor': 'middle' });
    const str = el('path', { d: 'M290 870 C420 1000 560 980 760 1170', fill: 'none', stroke: C.red, 'stroke-width': 8, 'stroke-linecap': 'round' }, g);
    for (const [x, y] of [[290, 870], [760, 1170]]) el('circle', { cx: x, cy: y, r: 16, fill: C.red, ...INK, 'stroke-width': 5 }, g);
    const q = chars(g, '?', { x: 560, y: 1080, size: 220, family: F.bagel, fill: C.yellow, stroke: C.navy, sw: 16, anchor: 'middle' });
    const st = stampEl(g, 'TEORI', { size: 110, color: C.blue });
    const tS = L(7) + D(7) * .8;
    ev(L(7) + .1, 'pops', { n: 5 }); ev(L(7) + .6, 'slide'); ev(L(7) + 1.1, 'slide'); ev(L(7) + 1.6, 'string'); ev(tS, 'stamp', { small: 1 });
    const len = 760;
    str.setAttribute('stroke-dasharray', len);
    return (t) => {
      charsPop(h1, t, L(7) + .1, .07); op(sub, seg(t, L(7) + .5, L(7) + .6));
      tf(cA, 290, lerp(2400, 1000, E.back(seg(t, L(7) + .6, L(7) + 1.05))), 1, -6);
      tf(cB, 780, lerp(2400, 1290, E.back(seg(t, L(7) + 1.1, L(7) + 1.55))), 1, 5);
      str.setAttribute('stroke-dashoffset', (len * (1 - E.out(seg(t, L(7) + 1.6, L(7) + 2.1)))).toFixed(1));
      charsPop(q, t, L(7) + 2.0, .05);
      stampAnim(st, t, tS, 560, 1430, -10);
    };
  });
  // 8 · the answer has a date
  scene(...S(8), (g, s) => {
    bg(g, C.blue);
    halftone(g, { color: C.navy, step: 24, angle: 15, f: edge(1000, 1.2), maxK: .66 }).setAttribute('class', 'mul');
    halftone(g, { color: C.yellow, step: 22, angle: 70, f: radial(540, 1000, 700, 1.0), maxK: .62 });
    const chip = mono(g, 'JADWAL TAYANG', 70, 300, 32, C.cream);
    const cal = el('g', {}, g); card(cal, 640, 760, C.cream);
    el('rect', { x: -320, y: -380, width: 640, height: 170, rx: 10, fill: C.red, ...INK, 'stroke-width': 6 }, cal);
    txt(cal, 'DESEMBER', { x: 0, y: -265, 'font-size': 84, 'font-family': F.sans, fill: C.cream, 'text-anchor': 'middle' });
    const day = chars(cal, '18', { x: 0, y: 190, size: 400, family: F.bagel, fill: C.navy, anchor: 'middle', shadow: { fill: C.pink, dx: 10, dy: 10 } });
    txt(cal, '2026', { x: 0, y: 320, 'font-size': 80, 'font-family': F.mono, 'font-weight': 800, fill: C.navy, 'text-anchor': 'middle' });
    reg(s, { box: [220, 1450, 860, 1520], str: 'AVENGERS: DOOMSDAY' }, L(8) + .6);
    const ttl = txt(g, 'AVENGERS: DOOMSDAY', { x: 540, y: 1510, 'font-size': 64, 'font-family': F.sans, fill: C.cream, 'text-anchor': 'middle' });
    const st = stampEl(g, 'TAYANG', { size: 120, color: C.red });
    const tD = L(8) + D(8) * .45, tS = L(8) + D(8) * .85;
    ev(L(8) + .3, 'slide'); ev(tD, 'pops', { n: 2, hi: 1 }); ev(tS, 'stamp', { big: 1 }); SHAKES.push([tS, 24, .45]); FLASHES.push(tS);
    return (t) => {
      op(chip, seg(t, s.t0 + .1, s.t0 + .2));
      tf(cal, 540, lerp(2500, 1030, E.back(seg(t, L(8) + .3, L(8) + .8))), 1, -2);
      charsPop(day, t, tD, .12, .45, 120); op(ttl, seg(t, L(8) + .6, L(8) + .75));
      stampAnim(st, t, tS, 780, 1300, 10);
    };
  });
  // 9 · your verdict + the case stays open
  scene(...S(9), (g, s) => {
    bg(g, C.paper);
    halftone(g, { color: C.yellow, step: 24, angle: 15, f: radial(540, 1000, 800, 1.0), maxK: .64 });
    halftone(g, { color: C.pink, step: 24, angle: 70, f: edge(1100, 1.5), maxK: .6 }).setAttribute('class', 'mul');
    const h1 = head(g, s, 'DOOM', 70, 440, 170), h2 = head(g, s, '= TONY?', 70, 610, 150, { sh: C.pink });
    const nA = el('g', {}, g); card(nA, 360, 220, C.yellow); txt(nA, 'YA', { x: 0, y: 34, 'font-size': 110, 'font-family': F.bagel, fill: C.navy, 'text-anchor': 'middle' });
    const nB = el('g', {}, g); card(nB, 360, 220, C.cream); txt(nB, 'BUKAN', { x: 0, y: 34, 'font-size': 96, 'font-family': F.bagel, fill: C.navy, 'text-anchor': 'middle' });
    const word = chars(g, 'KOMEN!', { x: 540, y: 1300, size: 130, family: F.bagel, fill: C.cream, stroke: C.navy, sw: 16, anchor: 'middle', shadow: { fill: C.pink, dx: 7, dy: 7 } });
    const end = el('g', {}, g);
    el('rect', { width: W, height: H, fill: C.navy }, end);
    halftone(end, { color: C.night2, step: 24, angle: 15, f: radial(540, 900, 900, 1), maxK: .7 });
    const e1 = chars(end, 'KASUS', { x: 540, y: 820, size: 150, family: F.slab, fill: C.cream, anchor: 'middle', shadow: { fill: C.blue, dx: 8, dy: 8 } });
    const e2 = chars(end, 'BELUM DITUTUP', { x: 540, y: 970, size: 108, family: F.slab, fill: C.yellow, anchor: 'middle', shadow: { fill: C.red, dx: 7, dy: 7 } });
    const brand = txt(end, 'MARVEL TALK', { x: 540, y: 1140, 'font-size': 52, 'font-family': F.mono, 'font-weight': 800, fill: C.cream, 'text-anchor': 'middle', 'letter-spacing': 10 });
    const tK = L(9) + D(9) * .55, tE = L(9) + D(9) + .25;
    reg(s, e1, tE); reg(s, e2, tE + .3);
    ev(L(9) + .1, 'pops', { n: 7 }); ev(L(9) + .8, 'slide'); ev(L(9) + 1.1, 'slide'); ev(tK, 'boing'); CUTS.push([tE, C.navy]); ev(tE + .2, 'pops', { n: 6 }); ev(tE + 1.0, 'end');
    return (t) => {
      charsPop(h1, t, L(9) + .1, .07); charsPop(h2, t, L(9) + .4, .06);
      tf(nA, 310, lerp(2300, 1000, E.back(seg(t, L(9) + .8, L(9) + 1.2))), 1, -5); tf(nB, 780, lerp(2300, 1040, E.back(seg(t, L(9) + 1.1, L(9) + 1.5))), 1, 4);
      charsPop(word, t, tK, .06);
      show(end, t >= tE); charsPop(e1, t, tE + .2, .06); charsPop(e2, t, tE + .5, .04); op(brand, seg(t, tE + 1.0, tE + 1.15));
    };
  });

  // ---------------- HUD ----------------
  const hudG = el('g', {}, hud);
  const caseNo = txt(hudG, 'BERKAS No. MCU-2026-05', { x: 60, y: 104, 'font-size': 26, 'font-family': F.mono, 'font-weight': 800 });
  const chip = el('g', {}, hudG), chipBg = el('rect', { x: 60, y: 122, height: 46, rx: 6 }, chip);
  const chipA = txt(chip, '', { x: 76, y: 156, 'font-size': 28, 'font-family': F.sans }), chipB = txt(chip, '', { y: 156, 'font-size': 28, 'font-family': F.sans });
  const date = el('g', {}, hudG), dateBg = el('rect', { x: 820, y: 70, width: 200, height: 54, rx: 8, fill: 'none', 'stroke-width': 4 }, date);
  const rec = el('circle', { cx: 848, cy: 97, r: 10, fill: C.red }, date), dateT = txt(date, 'DES 26', { x: 870, y: 108, 'font-size': 30, 'font-family': F.mono, 'font-weight': 800 }, date);
  const CH = [['BERKAS', 'DICARI'], ['BUKTI 01', 'KANG'], ['BUKTI 02', 'KONTRAK'], ['BUKTI 02', 'JUDUL'], ['BUKTI 03', 'SDCC'], ['FOTO', 'TERSANGKA'], ['TEORI', 'PAPAN BUKTI'], ['JADWAL', 'TAYANG'], ['VONIS', 'KAMU']];
  hudUpdate = (t) => {
    const i = scenes.findIndex(s => t >= s.t0 && t < s.t1), endOn = CUTS.length && t >= CUTS[CUTS.length - 1][0];
    show(hudG, i >= 0 && !endOn); if (i < 0) return;
    const dark = i === 3 || i === 7, ink = dark ? C.cream : C.navy;
    caseNo.setAttribute('fill', ink); chipBg.setAttribute('fill', dark ? C.cream : C.navy);
    chipA.textContent = CH[i][0]; chipA.setAttribute('fill', dark ? C.red : C.yellow);
    chipB.textContent = CH[i][1]; chipB.setAttribute('fill', dark ? C.navy : C.cream);
    const wa = measure(CH[i][0], 28, F.sans), wb = measure(CH[i][1], 28, F.sans);
    chipB.setAttribute('x', 76 + wa + 16); chipBg.setAttribute('width', wa + wb + 48);
    dateBg.setAttribute('stroke', ink); dateT.setAttribute('fill', ink); op(rec, Math.floor(t * 2) % 2 ? .25 : 1);
  };
  // ---------------- dot wipe at every cut ----------------
  const dotsG = el('g', {}, wipeL), dots = [];
  for (let y = 0; y <= H + 80; y += 80) for (let x = 0; x <= W + 80; x += 80) dots.push({ el: el('circle', { cx: x, cy: y, r: 0 }, dotsG), x, y });
  const WC = [C.yellow, C.blue, C.pink, C.night, C.yellow, C.blue, C.pink, C.yellow];
  scenes.slice(1).forEach((s, i) => CUTS.splice(i, 0, [s.t0, WC[i % WC.length]]));
  CUTS.forEach(([c]) => ev(c - .2, 'whoosh'));
  wipeUpdate = (t) => {
    const w = CUTS.find(([b]) => Math.abs(t - b) < .22); show(dotsG, !!w); if (!w) return;
    dotsG.setAttribute('fill', w[1]);
    const u = (t - w[0] + .22) / .44;
    dots.forEach(d => { const p = clamp((u - (d.x / W * .4 + d.y / H * .6) * .35) / .65); d.el.setAttribute('r', (Math.sin(p * Math.PI) * 62).toFixed(1)); });
  };
}
let hudUpdate = () => {}, wipeUpdate = () => {};

// ---------------- paper & grain (demo) ----------------
function buildPaper() {
  const cv = document.getElementById('paper'), ctx = cv.getContext('2d'), r = rng(3);
  const small = document.createElement('canvas'); small.width = 54; small.height = 96;
  const sctx = small.getContext('2d'), sim = sctx.createImageData(54, 96);
  for (let i = 0; i < sim.data.length; i += 4) { const v = 242 + r() * 13; sim.data[i] = sim.data[i + 1] = sim.data[i + 2] = v; sim.data[i + 3] = 255; }
  sctx.putImageData(sim, 0, 0); ctx.imageSmoothingEnabled = true; ctx.drawImage(small, 0, 0, W, H);
  const base = ctx.getImageData(0, 0, W, H);
  for (let i = 0; i < base.data.length; i += 4) { const n = (r() - .5) * 26; base.data[i] = clamp(base.data[i] + n, 0, 255); base.data[i + 1] = clamp(base.data[i + 1] + n, 0, 255); base.data[i + 2] = clamp(base.data[i + 2] + n - 4, 0, 255); }
  ctx.putImageData(base, 0, 0);
  const gr = ctx.createRadialGradient(W / 2, H / 2, 500, W / 2, H / 2, 1150); gr.addColorStop(0, 'rgba(255,255,255,0)'); gr.addColorStop(1, 'rgba(120,100,80,0.35)');
  ctx.fillStyle = gr; ctx.fillRect(0, 0, W, H);
  ctx.strokeStyle = 'rgba(140,120,100,0.18)'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(0, H / 2); ctx.lineTo(W, H / 2 + 2); ctx.stroke();
}
function drawFx(frame) {
  const ctx = document.getElementById('fx').getContext('2d'); ctx.clearRect(0, 0, W, H);
  const r = rng(1000 + Math.floor(frame / 2));
  ctx.fillStyle = 'rgba(255,248,235,0.75)'; for (let i = 0; i < 560; i++) { ctx.beginPath(); ctx.arc(r() * W, r() * H, .6 + r() * 1.8, 0, 7); ctx.fill(); }
  ctx.fillStyle = 'rgba(27,32,56,0.25)'; for (let i = 0; i < 100; i++) { ctx.beginPath(); ctx.arc(r() * W, r() * H, .6 + r() * 1.3, 0, 7); ctx.fill(); }
}

// ---------------- render ----------------
const boilT = document.getElementById('boilT');
function render(t) {
  boilT.setAttribute('seed', 1 + (Math.floor(t * 10) % 40));
  for (const s of scenes) { const on = t >= s.t0 && t < s.t1; show(s.g, on); if (on) s.update(t); }
  let dx = 0, dy = 0;
  for (const [t0, a, d] of SHAKES) if (t >= t0 && t < t0 + d) { const k = 1 - (t - t0) / d; dx += a * k * k * Math.sin(t * 91 + t0); dy += a * k * k * Math.cos(t * 77 + t0 * 3); }
  const pulse = 1 + .006 * Math.exp(-((t % .5) / .07));
  cam.setAttribute('transform', `translate(${(dx + W / 2 * (1 - pulse)).toFixed(2)} ${(dy + H / 2 * (1 - pulse)).toFixed(2)}) scale(${pulse.toFixed(4)})`);
  let fl = 0; for (const f of FLASHES) if (t >= f && t < f + .3) fl = Math.max(fl, .5 * Math.pow(1 - (t - f) / .3, 2));
  op(flash, fl); op(fade, seg(t, DUR - .7, DUR - .05));
  karaoke(t); hudUpdate(t); wipeUpdate(t); drawFx(Math.round(t * FPS));
}
// readcheck: headlines and the end card (each registered with its scene and the time it is fully popped in)
function TEXTS(t) {
  return TXT.filter(x => t >= x.s.t0 && t < x.s.t1 && t >= x.t0 + .7).map((x, i) => ({ id: x.c.str + '@' + x.s.t0.toFixed(1), text: x.c.str, x0: x.c.box[0], y0: x.c.box[1], x1: x.c.box[2], y1: x.c.box[3] }));
}

async function init() {
  const lj = await (await fetch('lines.json')).json();
  for (const it of lj.items) LINES.push([it.id, it.text]);
  let dj = {}; try { const r = await fetch('out/vo/dur.json'); if (r.ok) dj = await r.json(); } catch (e) { }
  for (const [id, text] of LINES) DURS[id] = dj[id] ?? +(text.length / 14).toFixed(2);   // no voice yet → reading-speed estimate
  let t = 0.9; for (const [id] of LINES) { K[id] = t; t += DURS[id] + GAP; }
  t += 1.0;                                   // last line → end card
  DUR = Math.round((t + 2.6) * 10) / 10;
  try { const r = await fetch('out/vo/words.json'); if (r.ok) buildChunks(await r.json()); } catch (e) { }
  for (const [id] of LINES) ev(K[id], 'vo', { id, d: DURS[id] });
  const fams = ['400 50px "Alfa Slab One"', '400 50px "Bagel Fat One"', '400 50px "Archivo Black"', '800 50px "JetBrains Mono"'];
  const sample = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789:·?!=.,-▼ ' + LINES.map(l => l[1]).join(' ');
  await Promise.all(fams.map(f => document.fonts.load(f, sample))); await document.fonts.ready;
  buildPaper(); buildCaption(); buildAll();
  EV.sort((a, b) => a.t - b.t);
  window.DUR = DUR; window.EV = EV; window.TEXTS = TEXTS; window.render = render;
  render(parseFloat(new URLSearchParams(location.search).get('t') || '0'));
  window.READY = true;
}
init();
