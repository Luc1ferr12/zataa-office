// Fisika jalan kaki di gedung Zaa Office: lantai bertumpuk, tangga balik (bidang miring), penghalang kotak & lingkaran.
// Semua datanya dari blender/polygon/build.py (office.json). Murni hitungan, bisa dites di node: test_walk.mjs.
export const RADIUS = 0.26, HEIGHT = 1.65, STEP = 0.42;
const CELL = 4;

export function createWorld(data) {
  const { meta, rooms } = data;
  const { LY, x0: X0, x1: X1, zb: ZB, zf: ZF, cb: CB, cf: CF, sx: SX } = meta;

  const grid = new Map();
  const add = (c, ax, bx, az, bz) => {
    for (let i = Math.floor((ax - RADIUS) / CELL); i <= Math.floor((bx + RADIUS) / CELL); i++) {
      for (let j = Math.floor((az - RADIUS) / CELL); j <= Math.floor((bz + RADIUS) / CELL); j++) {
        const k = `${i},${j}`;
        if (!grid.has(k)) grid.set(k, []);
        grid.get(k).push(c);
      }
    }
  };
  for (const [x, z, w, d, ry, y0, y1] of data.boxes) {
    const c = { box: true, x, z, hw: w / 2, hd: d / 2, cos: Math.cos(ry), sin: Math.sin(ry), y0, y1 };
    const ex = Math.abs(c.cos) * c.hw + Math.abs(c.sin) * c.hd, ez = Math.abs(c.sin) * c.hw + Math.abs(c.cos) * c.hd;
    add(c, x - ex, x + ex, z - ez, z + ez);
  }
  for (const [x, z, r, y0, y1] of data.circles) add({ box: false, x, z, r, y0, y1 }, x - r, x + r, z - r, z + r);
  const BOUND = { x0: -34, x1: 34, z0: -36, z1: 34 };
  const near = (x, z) => grid.get(`${Math.floor(x / CELL)},${Math.floor(z / CELL)}`) ?? [];

  // permukaan tertinggi yang bisa dipijak di (x,z) dari ketinggian kaki `feet` (tanpa melompat)
  function groundAt(x, z, feet) {
    const lim = feet + STEP;
    let g = -Infinity;
    for (const [ax, bx, az, bz, y] of data.surfaces) if (y <= lim && y > g && x >= ax && x <= bx && z >= az && z <= bz) g = y;
    for (const [ax, bx, za, ya, zb, yb] of data.ramps) {
      if (x < ax || x > bx || z < Math.min(za, zb) || z > Math.max(za, zb)) continue;
      const y = ya + (yb - ya) * ((z - za) / (zb - za));
      if (y <= lim && y > g) g = y;
    }
    return g === -Infinity ? 0 : g;
  }

  function pushOut(p) {
    for (let it = 0; it < 3; it++) {
      let moved = false;
      for (const c of near(p.x, p.z)) {
        if (c.y1 <= p.y + STEP || c.y0 >= p.y + HEIGHT) continue;   // bisa diinjak / di atas kepala
        const dx = p.x - c.x, dz = p.z - c.z;
        if (!c.box) {
          const d = Math.hypot(dx, dz), min = c.r + RADIUS;
          if (d < min - 1e-4) {
            p.x = d > 1e-5 ? c.x + dx * (min / d) : c.x + min;
            p.z = d > 1e-5 ? c.z + dz * (min / d) : c.z;
            moved = true;
          }
          continue;
        }
        const lx = dx * c.cos - dz * c.sin, lz = dx * c.sin + dz * c.cos;
        const qx = Math.max(-c.hw, Math.min(c.hw, lx)), qz = Math.max(-c.hd, Math.min(c.hd, lz));
        const ox = lx - qx, oz = lz - qz, d = Math.hypot(ox, oz);
        if (d >= RADIUS - 1e-4) continue;
        let nx = lx, nz = lz;
        if (d > 1e-5) { nx = qx + (ox / d) * RADIUS; nz = qz + (oz / d) * RADIUS; }
        else if (c.hw - Math.abs(lx) < c.hd - Math.abs(lz)) nx = Math.sign(lx || 1) * (c.hw + RADIUS);
        else nz = Math.sign(lz || 1) * (c.hd + RADIUS);
        p.x = c.x + nx * c.cos + nz * c.sin;
        p.z = c.z - nx * c.sin + nz * c.cos;
        moved = true;
      }
      if (!moved) break;
    }
  }

  // apakah badan beradius r di (x,z) dengan kaki di `feet` menabrak sesuatu (dipakai navigasi pegawai)
  function blocked(x, z, feet, r = RADIUS) {
    for (const c of near(x, z)) {
      if (c.y1 <= feet + STEP || c.y0 >= feet + HEIGHT) continue;
      const dx = x - c.x, dz = z - c.z;
      if (!c.box) { if (Math.hypot(dx, dz) < c.r + r) return true; continue; }
      const lx = dx * c.cos - dz * c.sin, lz = dx * c.sin + dz * c.cos;
      if (Math.hypot(Math.max(0, Math.abs(lx) - c.hw), Math.max(0, Math.abs(lz) - c.hd)) < r) return true;
    }
    return false;
  }

  // geser pemain {x,y,z,vy} sejauh (dx,dz) selama dt detik; y = tinggi telapak kaki
  function step(p, dx, dz, dt) {
    const n = Math.max(1, Math.ceil(Math.hypot(dx, dz) / 0.08));
    for (let i = 0; i < n; i++) {
      p.x = Math.max(BOUND.x0, Math.min(BOUND.x1, p.x + dx / n));
      p.z = Math.max(BOUND.z0, Math.min(BOUND.z1, p.z + dz / n));
      pushOut(p);
      const g = groundAt(p.x, p.z, p.y);
      if (g >= p.y - STEP) { p.y = g; p.vy = 0; }
    }
    const g = groundAt(p.x, p.z, p.y);
    if (p.y > g + 1e-3) {           // jatuh
      p.vy = (p.vy ?? 0) - 14 * dt;
      p.y = Math.max(g, p.y + p.vy * dt);
      if (p.y === g) p.vy = 0;
    }
    return p;
  }

  // tapak gedung per lantai = gabungan kotak (gedungnya nggak kotak polos); lobi kaca setengah lingkaran ikut Lt.1
  const FOOT = meta.foot ?? LY.map(() => [[X0, X1, ZB, ZF]]);
  function indoor(L, x, z) {
    if (L === 1 && meta.bay && z > 0 && x * x + z * z < meta.bay * meta.bay) return true;
    return (FOOT[L - 1] ?? []).some(([a, b, c, d]) => x > a && x < b && z > c && z < d);
  }

  // {L, inside, room, corridor, stairs} dari posisi pemain
  function where(p) {
    let L = 1;
    for (let t = 2; t <= LY.length; t++) if (p.y > LY[t - 1] - 1.2) L = t;
    const inside = indoor(L, p.x, p.z);
    const room = inside ? rooms.find((r) => r.L === L && p.x >= r.x0 && p.x <= r.x1 && p.z >= r.z0 && p.z <= r.z1) ?? null : null;
    const corridor = inside && p.z >= CB && p.z <= CF;
    const stairs = inside && Math.abs(p.x) <= SX && p.z < CB;
    return { L, inside, room, corridor, stairs };
  }

  // titik teleport sebuah ruang: selangkah di dalam pintunya, menghadap ke dalam
  const spot = (r) => {
    const y = LY[r.L - 1];
    if (r.kind === 'lobby') return { x: 0, y, z: r.z1 - 1.6, vy: 0, heading: 0 };
    return r.band === 'B' ? { x: r.door, y, z: r.z1 - 0.65, vy: 0, heading: 0 } : { x: r.door, y, z: r.z0 + 0.65, vy: 0, heading: Math.PI };
  };

  return { step, groundAt, blocked, where, spot, indoor, rooms, meta, spawn: { x: 0, y: 0, z: 28.5, vy: 0, heading: 0 } };
}
