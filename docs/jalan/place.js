// Status kerja asli (js/schedule.js) → titik di gedung (office.json). Dipakai tampilan 3D & tampak atas, jadi
// posisi orangnya pasti sama. Murni hitungan, bisa dites di node: blender/polygon/test_place.mjs.

// nama ruang lama di jadwal Mbak Sari → ruang di gedung
const CLEAN_ROOM = {
  cafe: 'cafe', santai: 'santai', mkt: 'mkt', trd: 'trd', yt: 'yt', st: 'st', mv: 'mv', cb: 'cb', clip: 'clip', billiard: 'billiard', bioskop: 'bioskop',
  mushola: 'musola', wudhu: 'wudhu', boss: 'bos', teras: 'lobby', meetM: 'meet_mkt', meetT: 'meet_trd', meetY: 'meet_yt', meetK: 'meet_mv',
  dirRoom: 'mgr_mkt', tdirRoom: 'mgr_trd', cdirRoom: 'mgr_clip', ydirRoom: 'meet_yt', sdirRoom: 'meet_st', vdirRoom: 'meet_mv', bdirRoom: 'meet_cb',
};
const WATER = -0.12;   // tinggi permukaan kolam (build.py)

export function createPlacer(data, nav) {
  const { LY, pool: [px0, px1, pz0, pz1] } = data.meta;
  const rooms = new Map(data.rooms.map((r) => [r.id, r]));
  const kinds = {};
  for (const a of data.acts) (kinds[a.kind] ??= []).push(a);
  const of = (kind, filter) => (filter ? (kinds[kind] ?? []).filter(filter) : kinds[kind] ?? []);

  const homes = new Map(data.people.map((p) => {
    const h = p.home;
    return [p.id, { kind: 'home', L: h.L, p: h.p, a: [h.a[0], h.a[2]], via: [], ry: h.ry, pose: h.seated ? 'type' : 'idle', hip: 0.56 }];
  }));

  // tempat tambahan yang nggak ada di data gedung: imam (depan saf) & jalur renang
  const saf = of('sholat', (s) => s.gender === 'm');
  const frontZ = Math.min(...saf.map((s) => s.p[2]));
  const midX = saf.reduce((n, s) => n + s.p[0], 0) / saf.length;
  const at = nav.near(1, midX, frontZ - 1.1, 2.5);
  const imam = { kind: 'imam', L: 1, p: [at.x, 0, at.z], a: [at.x, at.z], via: [], ry: 0, pose: 'idle', hip: null };
  const lanes = [0, 1].flatMap((half) => [0, 1, 2, 3].map((k) => {
    const z = pz0 + ((k + 0.5) * (pz1 - pz0)) / 4 + (half ? 0.45 : -0.45);
    const x = px0 + (px1 - px0) * (half ? 0.68 : 0.34);
    return { kind: 'renang', L: 1, p: [x, WATER, z], a: [px0 - 0.9, z], via: [[px0 - 0.35, 0, z], [px0 + 0.6, WATER, z]], ry: Math.PI / 2, pose: 'swim', hip: null };
  }));

  // urutan pegawai dalam kelompoknya (buat pilih kursi yang tetap)
  const nth = new Map();
  const count = {};
  for (const p of data.people) {
    const k = (key) => { count[key] = (count[key] ?? -1) + 1; return count[key]; };
    nth.set(p.id, { team: /dir$/.test(p.id) ? 0 : k(`t:${p.team}`), gender: k(`g:${p.gender}`), all: k('all') });
  }

  const nearFloor = (list, L) => [...list].sort((a, b) => Math.abs(a.L - L) - Math.abs(b.L - L));
  const billiard = [...of('billiard')].sort((a, b) => a.group.localeCompare(b.group));   // slot 0-1 semeja, 2-3 semeja, …

  // daftar pilihan berurutan: [[titik-titik, mulai dari], …]; semua penuh → balik ke meja sendiri
  function options(p, info) {
    const L = p.home.L, n = nth.get(p.id), slot = info.slot ?? n.all;
    const cafe = [of('cafe'), slot], pantry = [nearFloor(of('pantry'), L), 0];
    const loc = String(info.loc);
    if (loc.startsWith('clean:')) {
      const key = loc.slice(6);
      const floor = /^selasar(\d)/.exec(key)?.[1];
      if (floor) return [[of('sapu', (s) => s.L === +floor && s.label.includes('koridor')), n.all]];
      if (key === 'kolam') return [[of('taman'), 0]];
      const r = rooms.get(CLEAN_ROOM[key] ?? 'cafe');
      return [[of('sapu', (s) => s.L === r.L && s.p[0] >= r.x0 && s.p[0] <= r.x1 && s.p[2] >= r.z0 && s.p[2] <= r.z1), 0], [of('sapu', (s) => s.L === r.L), 0]];
    }
    if (loc.startsWith('meeting')) {
      const team = p.team ?? 'mkt';
      if (/dir$/.test(p.id)) return [[of('pimpin', (s) => s.group === team), 0]];   // tanpa kursi pimpin = mejanya sudah di kepala meja rapat
      return [[of('meeting', (s) => s.group === team), p.team ? n.team : 7]];
    }
    switch (loc) {
      case 'bossSofa': return [[of('tamu'), slot]];
      case 'musholla': return p.id === 'owner' ? [[[imam], 0]] : [[of('sholat', (s) => s.gender === p.gender), n.gender]];
      case 'mimbar': return [[[imam], 0]];
      case 'wudhu': return [[of('wudhu'), slot], [of('wudhu'), 0]];
      case 'cafe': return [cafe, pantry];
      case 'counter': return [[nearFloor(of('kopi'), L), 0], pantry];
      case 'kitchen': return [[of('masak'), 0]];
      case 'lounge': case 'game': return [[of('santai'), slot], cafe, pantry];
      case 'arcade': {
        const a = [of('arcade'), slot], b = [of('pingpong'), slot];
        return [...(/pingpong/i.test(info.label ?? '') ? [b, a] : [a, b]), [of('santai'), 0], cafe, pantry];
      }
      case 'billiard': return [[billiard, slot], [of('santai'), slot], pantry];
      case 'cinema': return [[of('bioskop'), slot]];
      case 'garden': return [[[...of('gazebo'), ...of('taman')], slot], [of('kolam'), 0], cafe, pantry];
      case 'lounger': return [[of('kolam'), slot], [of('taman'), 0], cafe, pantry];
      case 'pool': return [[lanes, slot], [of('kolam'), 0], [of('taman'), 0]];
      case 'waitBoss': return [[of('tunggu_bos'), slot], [of('tamu'), slot]];
      default: return [];                       // meja sendiri (desk, boss, secDesk, *Desk, *Sofa manajer, gudang)
    }
  }

  // berdiri di samping meja rekan (oper kerjaan)
  function visitSpot(target) {
    const h = homes.get(target);
    if (!h) return null;
    for (const side of [1, -1]) {
      const p = nav.near(h.L, h.a[0] + Math.cos(h.ry) * 0.7 * side, h.a[1] - Math.sin(h.ry) * 0.7 * side, 1.2);
      if (p && Math.hypot(p.x - h.p[0], p.z - h.p[2]) <= 2.2) {
        return { kind: 'visit', L: h.L, p: [p.x, LY[h.L - 1], p.z], a: [p.x, p.z], via: [], pose: 'chat', hip: null, ry: Math.atan2(h.p[0] - p.x, h.p[2] - p.z) };
      }
    }
    return null;
  }

  function poseFor(p, info, spot) {
    if (info.loc === 'musholla' && info.phase === 'duduk') return 'duduk';
    if (info.loc === 'musholla' && spot.kind === 'imam') return 'pray';
    if (spot.kind !== 'home') return spot.pose;
    if (String(info.loc).startsWith('meeting')) return 'meet';
    if (!p.home.seated) return info.act === 'clean' ? 'sweep' : 'idle';
    return ['work', 'wait', undefined].includes(info.act) ? 'type' : 'relax';
  }

  const taken = new Map();     // titik → id pegawai
  const held = new Map();      // id → { key, spot }
  // infos: Map id → info jadwal. Hasil urut data.people; yang tujuannya nggak berubah tetap di titik yang sama
  function assign(infos) {
    const todo = data.people.filter((p) => infos.has(p.id)).map((p) => {
      const info = infos.get(p.id);
      return { p, info, key: `${info.loc}#${info.slot ?? ''}#${info.target ?? ''}` };
    });
    for (const { p, key } of todo) {
      const h = held.get(p.id);
      if (h && h.key !== key) { taken.delete(h.spot); held.delete(p.id); }
    }
    return todo.map(({ p, info, key }) => {
      let spot = held.get(p.id)?.spot;
      if (!spot) {
        if (info.loc === 'visit') spot = visitSpot(info.target);
        for (const [list, start] of spot ? [] : options(p, info)) {
          for (let k = 0; k < list.length; k++) {
            const s = list[(Math.max(0, start) + k) % list.length];
            if (!taken.has(s)) { spot = s; break; }
          }
          if (spot) break;
        }
        spot ??= homes.get(p.id);
        if (spot.kind !== 'home' && spot.kind !== 'visit') taken.set(spot, p.id);
        held.set(p.id, { key, spot });
      }
      return { id: p.id, spot, pose: poseFor(p, info, spot), label: `${info.emoji ?? ''} ${info.label ?? ''}`.trim() };
    });
  }

  return { assign, homes };
}
