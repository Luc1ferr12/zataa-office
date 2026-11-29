// Tes posisi pegawai ikut jadwal (mode driven dashboard): seminggu penuh tiap 5 menit.
// Pastikan semua titik bisa dicapai, nggak ada dua orang di satu titik, dan jalan kakinya nggak gagal.
//   node blender/polygon/test_place.mjs
import { readFileSync } from 'node:fs';
import { createWorld } from '../../docs/jalan/world.js';
import { createNav } from '../../docs/jalan/nav.js';
import { createCrowd } from '../../docs/jalan/crowd.js';
import { createPlacer } from '../../docs/jalan/place.js';
import { AGENTS, activityAt, describe, pairBilliard } from '../../docs/js/schedule.js';

const data = JSON.parse(readFileSync(new URL('../../docs/jalan/data/office.json', import.meta.url), 'utf8'));
const nav = createNav(createWorld(data), data);
let bad = 0;
const fail = (msg) => { bad++; if (bad <= 25) console.log('GAGAL', msg); };
const hhmm = (m) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
const infosAt = (t) => {
  const list = pairBilliard(AGENTS.map((a, i) => describe(a, activityAt(i, a, t, undefined, {}), undefined)), t);
  return new Map(AGENTS.map((a, i) => [a.id, { ...list[i], id: a.id }]));
};
// Senin 30 Nov – Minggu 6 Des 2026
const timeAt = (day, minutes) => ({ dow: (day + 1) % 7, minutes, dayNum: 20787 + day, date: new Date(Date.UTC(2026, 10, 30 + day)).toISOString().slice(0, 10) });

// 1) tiap saat: tujuan ada, nggak dobel, dan nggak sering kehabisan tempat
const placer = createPlacer(data, nav);
const AT_HOME = /^(desk|boss|secDesk|gudang|[a-z]*dir(Desk|Sofa)|meeting[TYK]?)$/;
const spots = new Set(), overflow = {};
let checks = 0;
for (let day = 0; day < 7; day++) {
  for (let m = 0; m < 1440; m += 5) {
    const infos = infosAt(timeAt(day, m));
    const out = placer.assign(infos);
    if (out.length !== data.people.length) fail(`cuma ${out.length} orang ditempatkan`);
    const used = new Set();
    for (const o of out) {
      checks++;
      spots.add(o.spot);
      const loc = infos.get(o.id).loc;
      if (o.spot.kind === 'home' && !AT_HOME.test(loc) && loc !== 'visit') overflow[loc] = (overflow[loc] ?? 0) + 1;
      if (o.spot.kind === 'home' || o.spot.kind === 'visit') continue;
      if (used.has(o.spot)) fail(`${hhmm(m)} hari ${day}: titik ${o.spot.kind} dipakai dua orang (${o.id})`);
      used.add(o.spot);
    }
  }
}
for (const s of spots) {
  const p = nav.near(s.L, s.a[0], s.a[1], 3);
  if (!p || Math.hypot(p.x - s.a[0], p.z - s.a[1]) > 0.75) fail(`titik ${s.kind} Lt.${s.L} (${s.a}) nggak bisa dicapai`);
}
console.log(`${checks} penempatan dicek · ${spots.size} titik dipakai · balik ke meja karena penuh:`, JSON.stringify(overflow));
if (Object.values(overflow).reduce((a, b) => a + b, 0) > checks * 0.005) fail('terlalu sering kehabisan tempat');

// 2) jalan kaki antar kegiatan: Jumat 11:00–13:30 (wudhu, Jumatan, makan siang), 1 menit kantor = 20 detik simulasi
const walker = createPlacer(data, nav);
const crowd = createCrowd(data, nav, Math.random, { driven: true });
for (let m = 660, first = true; m <= 810; m++, first = false) {
  for (const o of walker.assign(infosAt(timeAt(4, m)))) crowd.send(o.id, o.spot, o.pose, o.label, first ? 'init' : 'walk');
  for (let k = 0; k < 200; k++) crowd.update(0.1);
}
for (let k = 0; k < 6000; k++) crowd.update(0.1);
const stuck = crowd.agents.filter((g) => g.mode === 'walk' || g.next);
console.log(`perjalanan ${crowd.stats.jalan} · gagal cari jalan ${crowd.stats.gagal} · belum sampai ${stuck.length}`);
if (crowd.stats.gagal) fail('ada gagal cari jalan');
if (stuck.length) fail(`nyangkut: ${stuck.map((g) => g.id).join(', ')}`);
if (crowd.stats.jalan < 100) fail('hampir nggak ada yang bergerak');
console.log(bad ? `${bad} masalah` : 'SEMUA LOLOS');
process.exit(bad ? 1 : 0);
