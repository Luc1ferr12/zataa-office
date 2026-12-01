// Cari jalan pegawai: grid per lantai (A*) + titik-titik tetap di tangga. Murni hitungan (tanpa three.js).
const CELL = 0.3, BODY = 0.22;

export function createNav(world, data) {
  const { LY, x0: X0, x1: X1, zb: ZB, zf: ZF, sx: SX } = data.meta;
  const SB = data.meta.sb ?? ZB;          // dinding belakang ruang tangga
  const HOLE_Z = -16, STAIR_Z = -15.1;

  function makeFloor(L) {
    const y = LY[L - 1];
    const ax = L === 1 ? -34 : X0, bx = L === 1 ? 34 : X1, az = L === 1 ? -33 : ZB, bz = L === 1 ? 33 : ZF;
    const nx = Math.floor((bx - ax) / CELL) + 1, nz = Math.floor((bz - az) / CELL) + 1;
    const open = new Uint8Array(nx * nz);
    for (let j = 0; j < nz; j++) {
      for (let i = 0; i < nx; i++) {
        const x = ax + i * CELL, z = az + j * CELL;
        if (Math.abs(x) < SX && z < HOLE_Z && z > SB) continue;          // ruang tangga dilewati lewat titik tetap
        const g = world.groundAt(x, z, y + 0.05);
        if (g < y - 0.05 || g > y + 0.45) continue;
        if (!world.blocked(x, z, g, BODY)) open[j * nx + i] = 1;
      }
    }
    const F = { L, y, ax, az, nx, nz, open };
    // pisahkan daerah tertutup: hanya daerah yang tersambung ke tangga yang dipakai
    const main = new Uint8Array(nx * nz);
    const start = nearestIn(F, open, 0, STAIR_Z, 3);
    const queue = [start];
    main[start] = 1;
    for (let h = 0; h < queue.length; h++) {
      const c = queue[h], i = c % nx, j = (c / nx) | 0;
      for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const a = i + di, b = j + dj, k = b * nx + a;
        if (a >= 0 && b >= 0 && a < nx && b < nz && open[k] && !main[k]) { main[k] = 1; queue.push(k); }
      }
    }
    F.open = main;
    return F;
  }

  function nearestIn(F, grid, x, z, reach) {
    const ci = Math.round((x - F.ax) / CELL), cj = Math.round((z - F.az) / CELL), R = Math.ceil(reach / CELL);
    let best = -1, bd = Infinity;
    for (let dj = -R; dj <= R; dj++) {
      for (let di = -R; di <= R; di++) {
        const i = ci + di, j = cj + dj;
        if (i < 0 || j < 0 || i >= F.nx || j >= F.nz || !grid[j * F.nx + i]) continue;
        const d = Math.hypot(F.ax + i * CELL - x, F.az + j * CELL - z);
        if (d < bd) { bd = d; best = j * F.nx + i; }
      }
    }
    return best;
  }

  const floors = LY.map((_, i) => makeFloor(i + 1));
  const point = (F, c) => ({ x: F.ax + (c % F.nx) * CELL, z: F.az + ((c / F.nx) | 0) * CELL });
  const isOpen = (F, x, z) => {
    const i = Math.round((x - F.ax) / CELL), j = Math.round((z - F.az) / CELL);
    return i >= 0 && j >= 0 && i < F.nx && j < F.nz && F.open[j * F.nx + i] === 1;
  };
  const clear = (F, a, b) => {
    const n = Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / 0.1);
    for (let k = 1; k < n; k++) if (!isOpen(F, a.x + ((b.x - a.x) * k) / n, a.z + ((b.z - a.z) * k) / n)) return false;
    return true;
  };

  function astar(F, s, t) {
    const { nx, nz, open } = F;
    const g = new Float32Array(nx * nz).fill(Infinity), from = new Int32Array(nx * nz).fill(-1), done = new Uint8Array(nx * nz);
    const heap = [], key = [];
    const push = (c, f) => {
      let i = heap.length;
      heap.push(c); key.push(f);
      while (i > 0) {
        const p = (i - 1) >> 1;
        if (key[p] <= f) break;
        heap[i] = heap[p]; key[i] = key[p]; i = p;
      }
      heap[i] = c; key[i] = f;
    };
    const pop = () => {
      const top = heap[0], c = heap.pop(), f = key.pop();
      if (heap.length) {
        let i = 0;
        for (;;) {
          let a = i * 2 + 1;
          if (a >= heap.length) break;
          if (a + 1 < heap.length && key[a + 1] < key[a]) a++;
          if (key[a] >= f) break;
          heap[i] = heap[a]; key[i] = key[a]; i = a;
        }
        heap[i] = c; key[i] = f;
      }
      return top;
    };
    const ti = t % nx, tj = (t / nx) | 0;
    const h = (c) => { const dx = Math.abs((c % nx) - ti), dz = Math.abs(((c / nx) | 0) - tj); return Math.max(dx, dz) + 0.414 * Math.min(dx, dz); };
    g[s] = 0;
    push(s, h(s));
    while (heap.length) {
      const c = pop();
      if (c === t) break;
      if (done[c]) continue;
      done[c] = 1;
      const i = c % nx, j = (c / nx) | 0;
      for (let dj = -1; dj <= 1; dj++) {
        for (let di = -1; di <= 1; di++) {
          if (!di && !dj) continue;
          const a = i + di, b = j + dj, k = b * nx + a;
          if (a < 0 || b < 0 || a >= nx || b >= nz || !open[k] || done[k]) continue;
          if (di && dj && (!open[j * nx + a] || !open[b * nx + i])) continue;      // jangan potong sudut
          const cost = g[c] + (di && dj ? 1.414 : 1);
          if (cost < g[k]) { g[k] = cost; from[k] = c; push(k, cost + h(k)); }
        }
      }
    }
    if (s !== t && from[t] < 0) return null;
    const cells = [t];
    for (let c = t; c !== s; ) { c = from[c]; cells.push(c); }
    return cells.reverse();
  }

  // jalur di satu lantai (titik-titik yang sudah diluruskan); null kalau tidak ketemu
  function flat(L, a, b) {
    const F = floors[L - 1];
    const s = nearestIn(F, F.open, a.x, a.z, 1.8), t = nearestIn(F, F.open, b.x, b.z, 1.8);
    if (s < 0 || t < 0) return null;
    const cells = astar(F, s, t);
    if (!cells) return null;
    const pts = cells.map((c) => point(F, c));
    const out = [pts[0]];
    for (let i = 0; i < pts.length - 1; ) {
      let j = pts.length - 1;
      while (j > i + 1 && !clear(F, pts[i], pts[j])) j--;
      out.push(pts[j]);
      i = j;
    }
    return out.map((p) => ({ x: p.x, y: F.y, z: p.z, L, kind: 'nav' }));
  }

  // naik satu lantai dari L (dibalik untuk turun). lane = geser sedikit supaya nggak numpuk di tangga
  function flight(L, lane) {
    const y = LY[L - 1], l = -1.5 + lane, r = 1.5 + lane;
    const p = (x, yy, z, level) => ({ x, y: yy, z, L: level, kind: 'stair' });
    return [p(l, y, STAIR_Z, L), p(l, y, HOLE_Z, L), p(l, y + 1.8, -21, L), p(l, y + 1.8, -22.4, L),
      p(r, y + 1.8, -22.4, L + 1), p(r, y + 1.8, -21, L + 1), p(r, y + 3.6, HOLE_Z, L + 1), p(r, y + 3.6, STAIR_Z, L + 1)];
  }

  function path(from, to, lane = 0) {
    if (from.L === to.L) return flat(from.L, from, to);
    const up = to.L > from.L, out = [];
    let at = from;
    for (let L = from.L; L !== to.L; L += up ? 1 : -1) {
      const steps = up ? flight(L, lane) : flight(L - 1, lane).reverse();
      const walk = flat(L, at, steps[0]);
      if (!walk) return null;
      out.push(...walk, ...steps);
      at = steps.at(-1);
    }
    const walk = flat(to.L, at, to);
    return walk ? [...out, ...walk] : null;
  }

  const near = (L, x, z, reach = 1.8) => {
    const F = floors[L - 1], c = nearestIn(F, F.open, x, z, reach);
    return c < 0 ? null : point(F, c);
  };
  return { path, near, floors };
}
