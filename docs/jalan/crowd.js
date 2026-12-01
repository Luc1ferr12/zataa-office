// Pegawai yang bergerak di gedung. Murni logika. Dua cara:
// - biasa (halaman /jalan/): kerja di meja → jalan ke suatu tempat → melakukan sesuatu → balik, acak (suasana saja)
// - driven (di dashboard): tujuan tiap orang dikirim dari status kerja asli lewat send() (titiknya dari place.js)

const rand = (rng, a, b) => a + (b - a) * rng();
const DURATION = {                     // detik
  pantry: [14, 30], kopi: [8, 16], cafe: [22, 45], santai: [20, 45], billiard: [30, 55], bioskop: [35, 70], gazebo: [22, 40], kolam: [20, 40],
  taman: [15, 30], arcade: [15, 30], pingpong: [25, 45], baca: [12, 25], masak: [14, 26], wudhu: [7, 10], sholat: [28, 40], lapor: [14, 28],
  lapor_bos: [16, 30], tamu: [18, 35], tunggu_bos: [10, 20], visit: [10, 20], sapu: [8, 16], meeting: [40, 55], pimpin: [40, 55],
  studio: [25, 50], server: [12, 25],
};
const WEIGHTS = {
  staf: { pantry: 3, kopi: 2, cafe: 2.2, santai: 1.6, wudhu: 1.4, billiard: 1.2, bioskop: 0.25, gazebo: 0.8, kolam: 0.5, taman: 0.5, arcade: 0.7,
    pingpong: 0.6, baca: 0.3, masak: 0.2, visit: 2.2, lapor: 0.8, studio: 0.8, server: 0.3 },
  manajer: { visit: 3, kopi: 2, pantry: 1, cafe: 1.4, wudhu: 1, lapor_bos: 1.2, tunggu_bos: 0.4, billiard: 0.5, gazebo: 0.5 },
  bos: { visit: 3, tamu: 2, kopi: 1, cafe: 1, wudhu: 1, gazebo: 0.6, kolam: 0.3 },
  sekretaris: { lapor_bos: 3, kopi: 2, pantry: 1, cafe: 1, wudhu: 1, visit: 1 },
  ob: { sapu: 1 },
};

export function createCrowd(data, nav, rng = Math.random, { driven = false } = {}) {
  const spots = data.acts.map((a, i) => ({ ...a, i, owner: null }));
  const byKind = {};
  for (const s of spots) (byKind[s.kind] ??= []).push(s);

  const agents = data.people.map((def) => {
    const h = def.home;
    const role = def.boss ? 'bos' : def.sec ? 'sekretaris' : def.ob ? 'ob' : /^(dir|[a-z]dir)$/.test(def.id) ? 'manajer' : 'staf';
    return {
      def, id: def.id, role, x: h.p[0], y: h.p[1], z: h.p[2], L: h.L, ry: h.ry, mode: 'home', pose: h.seated ? 'type' : 'idle', hip: 0.56,
      label: 'Lagi kerja', timer: rand(rng, 2, role === 'ob' ? 8 : 170), route: [], spot: null, queue: [], speed: rand(rng, 1.15, 1.55),
      lane: rand(rng, -0.45, 0.45), phase: rng() * 6, wait: 0, meeting: false,
    };
  });
  const stats = { gagal: 0, jalan: 0, kegiatan: {} };
  const events = { meeting: rand(rng, 25, 60), cinema: rand(rng, 70, 140) };

  const pt = (a, kind, L) => ({ x: a[0], y: a[1], z: a[2], L, kind });
  const homeApproach = (g) => pt(g.def.home.a, 'nav', g.def.home.L);

  function release(g) {
    if (g.spot?.owner === g) g.spot.owner = null;
    g.spot = null;
  }

  // jalur dari tempat sekarang (kursi/meja) ke tujuan; leave = langkah keluar dari kursi
  function routeTo(g, goal, enter) {
    const leave = [];
    let from;
    if (g.mode === 'free') {                       // berdiri bebas (habis dikendalikan pemain): mulai dari posisinya sekarang
      from = { x: g.x, y: data.meta.LY[g.L - 1], z: g.z, L: g.L };
    } else if (g.mode === 'home') {
      from = homeApproach(g);
      leave.push({ ...from, y: g.def.home.p[1], kind: 'seat' });
    } else {
      const s = g.spot;
      const back = [...s.via].reverse().map((v) => pt(v, 'seat', s.L));
      from = { x: s.a[0], y: data.meta.LY[s.L - 1], z: s.a[1], L: s.L };
      leave.push(...back, { ...from, kind: 'seat' });
    }
    const walk = nav.path(from, goal, g.lane);
    if (!walk) return null;
    return [...leave, ...walk, ...enter];
  }

  function go(g, spot, label) {
    const y = data.meta.LY[spot.L - 1];
    const goal = { x: spot.a[0], y, z: spot.a[1], L: spot.L };
    const enter = [{ ...goal, kind: 'seat' }, ...spot.via.map((v) => pt(v, 'seat', spot.L)), pt(spot.p, 'seat', spot.L)];
    const route = routeTo(g, goal, enter);
    if (!route) { stats.gagal++; return false; }
    release(g);
    spot.owner = g;
    Object.assign(g, { spot, route, mode: 'walk', pose: 'walk', label: label ?? `Menuju: ${spot.label}` });
    stats.jalan++;
    return true;
  }

  function goHome(g) {
    const h = g.def.home;
    const route = routeTo(g, homeApproach(g), [{ ...homeApproach(g), kind: 'seat' }, pt(h.p, 'seat', h.L)]);
    if (!route) { stats.gagal++; return false; }
    release(g);
    Object.assign(g, { route, mode: 'walk', pose: 'walk', label: g.role === 'ob' ? 'Balik ke gudang' : 'Balik ke meja', queue: [], meeting: false });
    return true;
  }

  const free = (kind, filter = () => true) => (byKind[kind] ?? []).filter((s) => !s.owner && filter(s));
  const pick = (list) => list[Math.floor(rng() * list.length)];

  // titik berdiri di samping meja rekan
  function visitSpot(g) {
    const others = agents.filter((o) => o !== g && o.mode === 'home' && o.def.home.seated
      && (g.role === 'bos' || g.role === 'sekretaris' || o.def.team === g.def.team));
    if (!others.length) return null;
    const o = pick(others), h = o.def.home, side = rng() < 0.5 ? -1 : 1;
    const want = [h.a[0] + Math.cos(h.ry) * 0.7 * side, h.a[2] - Math.sin(h.ry) * 0.7 * side];
    const p = nav.near(h.L, want[0], want[1], 1.2);
    if (!p || Math.hypot(p.x - h.p[0], p.z - h.p[2]) > 2.2) return null;
    return { kind: 'visit', label: `Ngobrol sama ${o.def.name}`, L: h.L, p: [p.x, h.p[1], p.z], a: [p.x, p.z], via: [], pose: 'chat', hip: null,
      ry: Math.atan2(h.p[0] - p.x, h.p[2] - p.z), owner: null };
  }

  function choose(g) {
    const table = Object.entries(WEIGHTS[g.role]);
    for (let tries = 0; tries < 6; tries++) {
      let r = rng() * table.reduce((s, [, w]) => s + w, 0);
      const kind = table.find(([, w]) => (r -= w) <= 0)?.[0] ?? table[0][0];
      if (kind === 'visit') { const v = visitSpot(g); if (v) return { spot: v }; continue; }
      let list = free(kind);
      if (kind === 'lapor') list = list.filter((s) => s.group === g.def.team);
      if (kind === 'sholat') list = list.filter((s) => s.gender === g.def.gender);
      if (kind === 'wudhu' && !free('sholat', (s) => s.gender === g.def.gender).length) continue;
      if (kind === 'pantry' || kind === 'kopi') {          // pilih pantry di lantai sendiri dulu
        const same = list.filter((s) => s.L === g.L);
        if (same.length) list = same;
      }
      if (!list.length) continue;
      return { spot: pick(list), then: kind === 'wudhu' ? ['sholat'] : [] };
    }
    return null;
  }

  function callGroup(list, spotFor) {
    let n = 0;
    for (const g of list) {
      const s = spotFor(g);
      if (s && go(g, s)) { g.meeting = true; g.queue = []; n++; }
    }
    return n;
  }

  function runEvents(dt) {
    if ((events.meeting -= dt) <= 0) {
      events.meeting = rand(rng, 110, 190);
      const teams = [...new Set(agents.map((g) => g.def.team).filter(Boolean))];
      const team = pick(teams);
      const members = agents.filter((g) => g.def.team === team && g.mode === 'home' && (g.role === 'staf' || g.role === 'manajer'));
      if (members.length > 1) {
        callGroup(members, (g) => (g.role === 'manajer'
          ? free('pimpin', (s) => s.group === team)[0] ?? null        // manajer yang mejanya di ruang meeting tetap di tempat
          : free('meeting', (s) => s.group === team)[0] ?? null));
      }
    }
    if ((events.cinema -= dt) <= 0) {
      events.cinema = rand(rng, 280, 420);
      const idle = agents.filter((g) => g.mode === 'home' && g.role === 'staf').sort(() => rng() - 0.5).slice(0, Math.floor(rand(rng, 5, 9)));
      callGroup(idle, () => pick(free('bioskop')));
    }
  }

  // ---------- mode driven
  function settle(g) {
    const s = g.goal;
    const home = s.kind === 'home';
    g.spot = home ? null : s;
    Object.assign(g, { mode: home ? 'home' : 'do', pose: g.goalPose, hip: s.hip ?? 0.56, ry: s.ry, x: s.p[0], y: s.p[1], z: s.p[2], L: s.L, route: [], boost: 1 });
  }

  // how: 'init' (langsung di tempat) · 'walk' · 'rush' (jalan 4×, waktu simulasi lompat)
  function send(id, spot, pose, label, how = 'walk') {
    const g = agents.find((a) => a.id === id);
    if (!g) return;
    g.label = label;
    if (g.held) { g.pending = { spot, pose, label }; return; }      // lagi dikendalikan pemain: tujuan disimpan dulu
    if (how !== 'init' && g.mode === 'walk') {          // masih di jalan: selesaikan dulu, baru ke tujuan baru
      g.next = spot === g.goal ? null : { spot, pose, label };
      if (spot === g.goal) g.goalPose = pose;
      if (how === 'rush') g.boost = 4;
      return;
    }
    if (how !== 'init' && spot === g.goal) { g.goalPose = pose; g.pose = pose; return; }
    const goal = { x: spot.a[0], y: data.meta.LY[spot.L - 1], z: spot.a[1], L: spot.L };
    const route = how === 'init' || !g.goal ? null
      : routeTo(g, goal, [{ ...goal, kind: 'seat' }, ...spot.via.map((v) => pt(v, 'seat', spot.L)), pt(spot.p, 'seat', spot.L)]);
    Object.assign(g, { goal: spot, goalPose: pose, next: null });
    if (!route) { if (how !== 'init') stats.gagal++; settle(g); return; }
    stats.jalan++;
    Object.assign(g, { spot, route, mode: 'walk', pose: 'walk', boost: how === 'rush' ? 4 : 1 });
  }

  // Owner dikendalikan pemain di tampilan 3D: jadwalnya ditahan & posisinya diisi dari luar (kamera = matanya).
  // Dilepas → jalan dari tempat pemain berdiri ke tujuan jadwal terakhir (nggak teleport)
  function hold(id, on) {
    const g = agents.find((a) => a.id === id);
    if (!g || !!g.held === on) return g ?? null;
    if (on) {
      g.held = true;
      g.pending = g.next ?? (g.goal ? { spot: g.goal, pose: g.goalPose, label: g.label } : null);
      g.next = null;
      return g;
    }
    g.held = false;
    Object.assign(g, { mode: 'free', route: [], pose: 'idle', boost: 1 });
    const want = g.pending;
    g.pending = null;
    if (want) {
      g.goal = { free: true };
      send(id, want.spot, want.pose, want.label, 'walk');
    }
    return g;
  }

  function arrive(g) {
    if (driven) {
      const next = g.next;
      settle(g);
      if (next) send(g.id, next.spot, next.pose, next.label);
      return;
    }
    if (g.spot) {
      const s = g.spot;
      Object.assign(g, { mode: 'do', pose: s.pose, hip: s.hip ?? 0.56, label: s.label, ry: s.ry, x: s.p[0], y: s.p[1], z: s.p[2], L: s.L });
      g.timer = rand(rng, ...(DURATION[s.kind] ?? [10, 20]));
      stats.kegiatan[s.kind] = (stats.kegiatan[s.kind] ?? 0) + 1;
      // ajak lawan main kalau meja/lapangan masih kosong sebelahnya
      if ((s.kind === 'billiard' || s.kind === 'pingpong') && !g.invited) {
        const rival = free(s.kind, (o) => o.group === s.group)[0];
        const mate = rival && pick(agents.filter((o) => o.mode === 'home' && o.role === 'staf'));
        if (mate && go(mate, rival)) mate.invited = true;
      }
    } else {
      const h = g.def.home;
      Object.assign(g, { mode: 'home', pose: h.seated ? 'type' : 'idle', hip: 0.56, label: g.role === 'ob' ? 'Siap-siap di gudang' : 'Lagi kerja',
        ry: h.ry, x: h.p[0], y: h.p[1], z: h.p[2], L: h.L, invited: false });
      g.timer = g.role === 'ob' ? rand(rng, 5, 15) : g.role === 'bos' ? rand(rng, 60, 160) : rand(rng, 90, 300);
    }
  }

  function walk(g, dt, player) {
    // beri jalan kalau Owner (pemain) berdiri tepat di depan — paling lama 3 detik
    if (player && Math.abs(player.y - g.y) < 1 && g.wait < 3) {
      const dx = player.x - g.x, dz = player.z - g.z, d = Math.hypot(dx, dz);
      if (d < 0.8 && dx * Math.sin(g.ry) + dz * Math.cos(g.ry) > d * 0.4) { g.wait += dt; g.pose = 'idle'; return; }
    }
    if (!player || Math.hypot(player.x - g.x, player.z - g.z) > 1.2) g.wait = 0;
    g.pose = 'walk';
    let left = g.speed * dt * (g.boost ?? 1);
    while (left > 0 && g.route.length) {
      const t = g.route[0], dx = t.x - g.x, dy = t.y - g.y, dz = t.z - g.z, d = Math.hypot(dx, dy, dz);
      g.seg = t.kind;
      if (Math.hypot(dx, dz) > 0.05) {
        const want = Math.atan2(dx, dz);
        let turn = ((want - g.ry + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
        g.ry += turn * Math.min(1, dt * 12);
      }
      if (d <= left) { g.x = t.x; g.y = t.y; g.z = t.z; g.L = t.L; g.route.shift(); left -= d; continue; }
      g.x += (dx / d) * left; g.y += (dy / d) * left; g.z += (dz / d) * left;
      g.phase += left * 4.6;
      left = 0;
    }
    if (!g.route.length) arrive(g);
  }

  function update(dt, player = null) {
    if (!driven) runEvents(dt);
    for (const g of agents) {
      if (g.held) continue;
      if (g.mode === 'walk') { walk(g, dt, player); continue; }
      if (driven || (g.timer -= dt) > 0) continue;
      if (g.mode === 'home') {
        const c = choose(g);
        if (c && go(g, c.spot)) g.queue = c.then ?? [];
        else g.timer = rand(rng, 5, 15);
      } else {
        const next = g.queue.shift();
        if (next) {
          const list = free(next, (s) => next !== 'sholat' || s.gender === g.def.gender);
          if (list.length && go(g, pick(list))) continue;
        }
        if (g.role === 'ob' && rng() < 0.8) {
          const c = choose(g);
          if (c && go(g, c.spot)) continue;
        }
        if (!goHome(g)) g.timer = 5;
      }
    }
  }

  return { agents, spots, update, send, hold, stats };
}
