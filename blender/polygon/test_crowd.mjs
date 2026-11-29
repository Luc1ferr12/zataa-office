// Tes simulasi pegawai: 30 menit waktu kantor. Pastikan nggak ada yang gagal cari jalan, nyangkut, nembus tembok, atau melayang.
//   node blender/polygon/test_crowd.mjs
import { readFileSync } from 'node:fs';
import { createWorld } from '../../docs/jalan/world.js';
import { createNav } from '../../docs/jalan/nav.js';
import { createCrowd } from '../../docs/jalan/crowd.js';

const data = JSON.parse(readFileSync(new URL('../../docs/jalan/data/office.json', import.meta.url), 'utf8'));
const world = createWorld(data);
let t0 = performance.now();
const nav = createNav(world, data);
console.log(`grid navigasi ${Math.round(performance.now() - t0)} ms`);
let bad = 0;
const fail = (msg) => { bad++; console.log('GAGAL', msg); };

// 1) setiap titik kegiatan & meja bisa dicapai
const reach = (L, x, z) => { const p = nav.near(L, x, z, 3); return p ? Math.hypot(p.x - x, p.z - z) : Infinity; };
const farActs = data.acts.map((a) => ({ a, d: reach(a.L, a.a[0], a.a[1]) })).filter((o) => o.d > 0.75);
for (const { a, d } of farActs.slice(0, 15)) fail(`titik ${a.kind} Lt.${a.L} (${a.a}) jauh ${d.toFixed(2)} m dari lantai yang bisa dilewati`);
if (farActs.length > 15) fail(`… dan ${farActs.length - 15} titik lain`);
for (const p of data.people) { const d = reach(p.home.L, p.home.a[0], p.home.a[2]); if (d > 0.75) fail(`meja ${p.id} jauh ${d.toFixed(2)} m`); }

// 2) simulasi
let seed = 7;
const rng = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
const crowd = createCrowd(data, nav, rng);
const DT = 0.1, walkFor = new Map(), left = new Set(), floorsSeen = new Set();
let wall = 0, float = 0, maxWalk = 0, awaySum = 0, ticks = 0, double = 0;
const examples = [];
t0 = performance.now();
for (let t = 0; t < 1800; t += DT) {
  crowd.update(DT);
  ticks++;
  for (const g of crowd.agents) {
    if (g.mode !== 'home') { left.add(g.id); awaySum++; }
    floorsSeen.add(`${g.id}:${g.L}`);
    if (g.mode !== 'walk') { walkFor.delete(g.id); continue; }
    const w = (walkFor.get(g.id) ?? 0) + DT;
    walkFor.set(g.id, w);
    maxWalk = Math.max(maxWalk, w);
    if (g.seg === 'nav' && world.blocked(g.x, g.z, g.y, 0.08)) { wall++; if (examples.length < 6) examples.push(`${g.id} Lt.${g.L} ${g.x.toFixed(1)},${g.z.toFixed(1)} ${g.label}`); }
    if (g.seg === 'stair' && Math.abs(world.groundAt(g.x, g.z, g.y + 0.1) - g.y) > 0.35) float++;
  }
  const used = crowd.agents.filter((g) => g.spot && g.spot.i !== undefined).map((g) => g.spot.i);
  if (new Set(used).size !== used.length) double++;
}
const kinds = Object.keys(crowd.stats.kegiatan).length;
console.log(`simulasi 30 menit selesai dalam ${Math.round(performance.now() - t0)} ms`);
console.log(`perjalanan ${crowd.stats.jalan} · gagal cari jalan ${crowd.stats.gagal} · nembus penghalang ${wall} · melayang di tangga ${float}`);
console.log(`pernah beranjak ${left.size}/${data.people.length} · rata-rata sedang tidak di meja ${Math.round((awaySum / ticks / data.people.length) * 100)}% · jalan terlama ${maxWalk.toFixed(0)} dtk · kursi dobel ${double}`);
console.log('kegiatan', JSON.stringify(crowd.stats.kegiatan));
for (const e of examples) console.log('  contoh nembus:', e);
if (crowd.stats.gagal) fail('ada gagal cari jalan');
if (wall > ticks * 0.002) fail('terlalu sering nembus penghalang');
if (float) fail('melayang di tangga');
if (left.size < data.people.length) fail('ada pegawai yang nggak pernah beranjak');
if (maxWalk > 200) fail('ada yang nyangkut');
if (double) fail('dua orang di satu kursi');
if (kinds < 14) fail(`cuma ${kinds} jenis kegiatan terpakai`);
console.log(bad ? `${bad} masalah` : 'SEMUA LOLOS');
process.exit(bad ? 1 : 0);
