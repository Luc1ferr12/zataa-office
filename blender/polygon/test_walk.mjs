// Tes jalur & denah: dari gerbang, apakah semua ruangan dan keempat lantai bisa dicapai jalan kaki (tanpa teleport)?
//   node blender/polygon/test_walk.mjs
import { readFileSync } from 'node:fs';
import { createWorld } from '../../docs/jalan/world.js';

const data = JSON.parse(readFileSync(new URL('../../docs/jalan/data/office.json', import.meta.url), 'utf8'));
const W = createWorld(data);
const G = 0.2, DT = 1 / 60;
const key = (p) => `${Math.round(p.x / G)},${Math.round(p.z / G)},${Math.round(p.y * 2)}`;
const settle = (p) => { for (let i = 0; i < 90 && p.y > W.groundAt(p.x, p.z, p.y) + 1e-3; i++) W.step(p, 0, 0, DT); return p; };
const seen = new Map([[key(W.spawn), W.spawn]]);
const queue = [{ ...W.spawn }];
for (let head = 0; head < queue.length; head++) {
  for (const [dx, dz] of [[G, 0], [-G, 0], [0, G], [0, -G]]) {
    const p = settle(W.step({ ...queue[head] }, dx, dz, DT));
    const k = key(p);
    if (!seen.has(k)) { seen.set(k, p); queue.push(p); }
  }
}
const nodes = [...seen.values()];
let bad = 0;
for (const r of data.rooms) {
  const y = data.meta.LY[r.L - 1];
  const n = nodes.filter((p) => p.x > r.x0 && p.x < r.x1 && p.z > r.z0 + 0.4 && p.z < r.z1 - 0.4 && Math.abs(p.y - y) < 0.9).length;
  const s = W.spot(r), t = settle(W.step({ ...s }, 0, 0, DT)), drift = Math.hypot(t.x - s.x, t.z - s.z);
  const ok = n > 60 && drift < 0.4 && Math.abs(t.y - y) < 0.05;
  if (!ok) bad++;
  console.log(`${ok ? 'OK   ' : 'GAGAL'} Lt.${r.L} ${r.name.padEnd(26)} titik ${String(n).padStart(5)}${drift >= 0.4 ? '  (titik teleport kedorong)' : ''}`);
}
// pegawai bisa didekati
const far = data.people.filter((q) => !nodes.some((p) => Math.hypot(p.x - q.home.a[0], p.z - q.home.a[2]) < 1.2 && Math.abs(q.home.a[1] - p.y) < 0.6));
const sunk = nodes.filter((p) => p.y < -0.05).length;
console.log(`total ${nodes.length} titik · di bawah tanah ${sunk} · pegawai tak terdekati ${far.map((p) => p.id).join(',') || '0'} · ruangan bermasalah ${bad}`);
process.exit(bad || sunk || far.length ? 1 : 0);
