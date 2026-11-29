// Tampak atas ("2D" di dashboard): adegan 3D yang sama dipotong per lantai dan dilihat dari atas, 4 lantai berjejer.
// Denah & posisi orang otomatis persis sama dengan tampilan 3D. Geser buat pindah, scroll / pinch / tombol buat zoom.
import * as THREE from 'three';

const CUT = 2.25;        // dinding & perabot dipotong di atas tinggi ini (plafon & lantai atasnya hilang)
const GAP = 3;           // jarak antar panel (meter)
const BODY = 1.35;       // badan sedikit dibesarkan supaya kelihatan dari atas
// urutan geser papan nama (satuan lebar/tinggi papan), dari yang paling dekat
const NUDGE = [-3, -2, -1, 0, 1, 2, 3].flatMap((dx) => [-5, -4, -3, -2, -1, 0, 1, 2, 3, 4, 5].map((dy) => [dx, dy]))
  .sort((a, b) => Math.hypot(a[0] * 2.4, a[1]) - Math.hypot(b[0] * 2.4, b[1]) || a[1] - b[1]);

export function createTopView({ renderer, scene, groups, data, canvas, avatars, crowd, onSelect }) {
  const { LY, x0: X0, x1: X1, zb: ZB, zf: ZF } = data.meta;
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 60);
  camera.up.set(0, 0, -1);
  // isi tiap panel (meter): Lt.1 sekalian halamannya
  const panels = [4, 3, 2, 1].map((L) => ({ L, x0: X0 - 0.6, x1: X1 + 0.6, z0: ZB - 0.6, z1: L === 1 ? 29.5 : ZF + 0.6, wx: 0, wz: 0 }));

  const el = (tag, cls, parent, text) => {
    const e = document.createElement(tag);
    e.className = cls;
    if (text) e.textContent = text;
    parent?.append(e);
    return e;
  };
  const layer = el('div', 'toplayer', document.body);
  for (const p of panels) {
    p.chip = el('div', 'topfloor', layer, `Lantai ${p.L}`);
    p.rooms = data.rooms.filter((r) => r.L === p.L).map((r) => ({ r, el: el('div', 'toproom', layer, r.name) }));
  }
  const tags = crowd.agents.map((g) => {
    const t = el('button', 'toptag', layer);
    t.type = 'button';
    t.style.borderColor = g.def.color;
    el('b', '', t, g.def.name);
    t.append(el('span', ''));
    t.addEventListener('click', () => onSelect(g.id));
    return t;
  });
  const ctl = el('div', 'topctl', document.body);
  for (const [label, aria, fn] of [['+', 'Perbesar', () => zoomAt(innerWidth / 2, innerHeight / 2, 1.4)], ['−', 'Perkecil', () => zoomAt(innerWidth / 2, innerHeight / 2, 1 / 1.4)], ['⤢', 'Lihat semua', () => fit()]]) {
    const b = el('button', '', ctl, label);
    b.type = 'button'; b.setAttribute('aria-label', aria); b.addEventListener('click', fn);
  }

  let scale = 10, ox = 0, oy = 0, minScale = 3, size = { w: 1, h: 1 }, selected = null, moved = false;
  // ruang yang nggak ketutup menu dashboard
  const safe = () => (innerWidth <= 900 ? { l: 6, r: 6, t: 128, b: 134 } : { l: 104, r: 56, t: 92, b: 76 });
  const sx = (x) => ox + x * scale, sy = (z) => oy + z * scale;

  // susun panel jadi kolom-kolom; pilih susunan yang paling besar di layar ini (HP: satu kolom, digeser ke bawah)
  function arrange(cols) {
    const of = (L) => panels.find((q) => q.L === L), tallOf = (L) => of(L).z1 - of(L).z0 + 2.6;   // +2,6 m = tempat judul lantai
    const heights = cols.map((col) => col.reduce((n, L) => n + tallOf(L) + GAP, -GAP)), h = Math.max(...heights);
    let x = 0;
    cols.forEach((col, i) => {
      let z = (h - heights[i]) / 2;                  // kolom pendek ditaruh di tengah
      for (const L of col) {
        const p = of(L);
        p.wx = x - p.x0; p.wz = z + 2.6 - p.z0;
        z += tallOf(L) + GAP;
      }
      x += panels[0].x1 - panels[0].x0 + GAP;
    });
    return { w: x - GAP, h };
  }
  function fit() {
    const s = safe(), W = Math.max(100, innerWidth - s.l - s.r), H = Math.max(100, innerHeight - s.t - s.b);
    const tall = W / H < 0.85;
    const options = tall ? [[[4, 3, 2, 1]]] : [[[4, 3], [2, 1]], [[4, 3], [2], [1]], [[4], [3], [2], [1]]];
    let best = null;
    for (const cols of options) {
      const box = arrange(cols), k = tall ? W / box.w : Math.min(W / box.w, H / box.h);
      if (!best || k > best.k) best = { cols, k };
    }
    size = arrange(best.cols);
    scale = best.k;
    minScale = Math.min(W / size.w, H / size.h) * 0.8;
    ox = s.l + (W - size.w * scale) / 2;
    oy = tall ? s.t : s.t + (H - size.h * scale) / 2;
  }
  function clamp() {   // minimal sepotong kantor tetap kelihatan
    const m = 120;
    ox = Math.min(innerWidth - m, Math.max(m - size.w * scale, ox));
    oy = Math.min(innerHeight - m, Math.max(m - size.h * scale, oy));
  }
  function zoomAt(px, py, f) {
    const k = Math.min(60, Math.max(minScale, scale * f));
    ox = px - ((px - ox) * k) / scale;
    oy = py - ((py - oy) * k) / scale;
    scale = k;
    clamp();
  }
  function focus(id) {
    const g = crowd.agents.find((a) => a.id === id);
    if (!g) return false;
    const p = panels.find((q) => q.L === g.L);
    scale = Math.max(scale, innerWidth <= 900 ? 16 : 22);
    ox = innerWidth / 2 - (p.wx + g.x) * scale;
    oy = innerHeight / 2 - (p.wz + g.z) * scale;
    selected = id;
    return true;
  }

  // ---------- geser & zoom
  const pts = new Map();
  let pinch = 0;
  const mine = () => document.body.classList.contains('top');
  addEventListener('pointerdown', (e) => {
    if (!mine() || (e.target !== canvas && !e.target.closest('.toptag'))) return;
    pts.set(e.pointerId, [e.clientX, e.clientY]);
    moved = false;
    if (pts.size === 2) { const [a, b] = [...pts.values()]; pinch = Math.hypot(a[0] - b[0], a[1] - b[1]); }
  });
  addEventListener('pointermove', (e) => {
    const was = pts.get(e.pointerId);
    if (!mine() || !was) return;
    const now = [e.clientX, e.clientY];
    if (Math.hypot(now[0] - was[0], now[1] - was[1]) < 1) return;
    pts.set(e.pointerId, now);
    moved = true;
    if (pts.size === 2) {
      const [a, b] = [...pts.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]);
      if (pinch) zoomAt((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, d / pinch);
      pinch = d;
      return;
    }
    ox += now[0] - was[0]; oy += now[1] - was[1];
    clamp();
  });
  for (const ev of ['pointerup', 'pointercancel']) addEventListener(ev, (e) => { pts.delete(e.pointerId); pinch = 0; });
  layer.addEventListener('click', (e) => { if (moved) e.stopImmediatePropagation(); }, true);   // habis digeser jangan dianggap klik
  addEventListener('wheel', (e) => { if (mine()) { e.preventDefault(); zoomAt(e.clientX, e.clientY, Math.exp(-e.deltaY * 0.0015)); } }, { passive: false });

  // ---------- gambar
  function place(e, x, y, show) {
    e.hidden = !show;
    if (show) e.style.transform = `translate(-50%, -50%) translate(${x}px, ${y}px)`;
  }
  function labels() {
    const onScreen = (x, y) => x > -60 && x < innerWidth + 60 && y > -30 && y < innerHeight + 30;
    for (const p of panels) {
      const cx = sx(p.wx + p.x0), cy = sy(p.wz + p.z0);
      p.chip.hidden = false;
      p.chip.style.transform = `translate(0, -100%) translate(${cx}px, ${cy - 3}px)`;
      for (const { r, el: e } of p.rooms) {
        const x = sx(p.wx + (r.x0 + r.x1) / 2), y = sy(p.wz + r.z0) + 9, w = (r.x1 - r.x0) * scale;
        e.style.maxWidth = `${Math.max(0, w - 4)}px`;
        place(e, x, y, w > 52 && onScreen(x, y));
      }
    }
    const detail = scale > 19, used = [];
    const list = crowd.agents.map((g, i) => {
      const p = panels.find((q) => q.L === g.L);
      return { g, i, x: sx(p.wx + g.x), y: sy(p.wz + g.z) - 0.55 * scale - 7 };
    }).sort((a, b) => (b.g.id === selected) - (a.g.id === selected) || b.y - a.y);   // yang dipilih dapat tempat duluan
    for (const { g, i, x, y } of list) {
      const t = tags[i], on = g.id === selected;
      t.classList.toggle('on', on);
      t.lastChild.textContent = detail || on ? g.label : '';
      const w = Math.max(30, g.def.name.length * 6.2 + 10), h = detail || on ? 27 : 15;
      // nama yang tabrakan digeser ke tempat kosong terdekat TANPA keluar dari ruangannya (biar nggak salah baca
      // posisi). Ruangan terlalu padat → namanya disembunyikan dulu, muncul begitu diperbesar
      const p = panels.find((q) => q.L === g.L);
      const r = p.rooms.find(({ r: q }) => g.x >= q.x0 && g.x <= q.x1 && g.z >= q.z0 && g.z <= q.z1)?.r ?? p;
      const left = sx(p.wx + r.x0) - 6, right = sx(p.wx + r.x1) + 6, upper = sy(p.wz + r.z0) - 12, lower = sy(p.wz + r.z1) + 6;
      let at = null;
      for (const [dx, dy] of NUDGE) {
        const c = { x: x + dx * (w + 1), y: y + dy * (h + 1) };
        if ((dx || dy) && (c.x - w / 2 < left || c.x + w / 2 > right || c.y < upper || c.y > lower)) continue;
        if (!used.some((u) => Math.abs(u.x - c.x) < (u.w + w) / 2 && Math.abs(u.y - c.y) < (u.h + h) / 2)) { at = c; break; }
      }
      if (!at && on) at = { x, y };
      if (!at) { t.hidden = true; continue; }
      used.push({ ...at, w, h });
      place(t, at.x, at.y, onScreen(at.x, at.y));
      t.style.zIndex = on ? '3' : '2';
    }
  }

  function render(clock, dt) {
    avatars.update(crowd.agents, clock, dt, null, () => true, BODY);
    renderer.setScissorTest(false);
    renderer.setViewport(0, 0, innerWidth, innerHeight);
    renderer.clear();
    renderer.setScissorTest(true);
    for (const p of panels) {
      // potongan panel yang kena layar
      const a = Math.max(0, sx(p.wx + p.x0)), b = Math.min(innerWidth, sx(p.wx + p.x1));
      const c = Math.max(0, sy(p.wz + p.z0)), d = Math.min(innerHeight, sy(p.wz + p.z1));
      if (b - a < 1 || d - c < 1) continue;
      const wx = (a + b) / 2, wy = (c + d) / 2, cx = (wx - ox) / scale - p.wx, cz = (wy - oy) / scale - p.wz;
      const w = (b - a) / scale, h = (d - c) / scale, y = LY[p.L - 1];
      Object.assign(camera, { left: -w / 2, right: w / 2, top: h / 2, bottom: -h / 2, near: 30 - CUT, far: 30 + (p.L === 1 ? 1.7 : 0.45) });
      camera.position.set(cx, y + 30, cz);
      camera.lookAt(cx, y, cz);
      camera.updateProjectionMatrix();
      for (const [name, g] of Object.entries(groups)) g.visible = name === 'luar' || name === `f${p.L}`;
      renderer.setViewport(a, innerHeight - d, b - a, d - c);
      renderer.setScissor(a, innerHeight - d, b - a, d - c);
      renderer.render(scene, camera);
    }
    labels();
  }

  return { fit, focus, render, select: (id) => { selected = id; } };
}
