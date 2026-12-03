#!/usr/bin/env node
// Raka (Data Analyst About Esports, 0 token): angka TikTok + YouTube per konten sudah ditarik tiap jam oleh socials.mjs
// (Zernio ESPORTS) ke tabel metrics; Raka yang ngolah: skor buat Andre, laporan harian 19:00 & mingguan Minggu 19:30 WITA.
// IG About Esports dimatikan Owner 23 Nov 2026 → angka IG cuma ditarik & dipakai kalau .env IG_ON=1.
//   node scripts/analyst.mjs collect          tarik metrik IG sekarang (cuma kalau IG_ON=1) + cache GA4
//   node scripts/analyst.mjs daily [--dry]    laporan harian sekarang (--dry = cetak saja, tidak dikirim)
//   node scripts/analyst.mjs weekly [--dry]   laporan mingguan sekarang
//   node scripts/analyst.mjs slots            performa per jam tayang 28 hari per platform + jam terbaik
//   node scripts/analyst.mjs score            skor performa per pilar/game/format 28 hari, TikTok + YouTube (Andre pakai buat milih ide)
process.removeAllListeners('warning');
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { loadEnv, db, say, igOn } from './approval.mjs';
import { chat } from './chatter.mjs';
import { clickStats, SOURCES } from './golink.mjs';
import { ga4Ready, ga4Stats } from './ga4.mjs';
import { storeOn } from './price.mjs'; // web top up mati (15 Nov 2026) → baris toko & harga disembunyikan

const env = () => ({ ...loadEnv(), ...process.env });
const esc = (s) => String(s ?? '').replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]);
const wita = () => new Date(Date.now() + 8 * 3600_000); // dibaca pakai getUTC*
const setRaka = (d, status, task = null) => d.prepare("UPDATE agents SET status = ?, current_task = ?, updated_at = datetime('now') WHERE id = 'analyst'").run(status, task);
const flag = (d, key, value) => {
  d.exec('CREATE TABLE IF NOT EXISTS flags (key TEXT PRIMARY KEY, value TEXT)');
  if (value === undefined) return d.prepare('SELECT value FROM flags WHERE key = ?').get(key)?.value;
  d.prepare('INSERT INTO flags (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').run(key, String(value));
};

async function graph(path, params) {
  const e = env();
  const r = await fetch(`https://graph.facebook.com/${e.GRAPH_VERSION || 'v23.0'}/${path}?${new URLSearchParams({ ...params, access_token: e.IG_ACCESS_TOKEN ?? '' })}`);
  return r.json();
}

export async function collect() {
  const d = await db();
  await cacheGa4(d);
  if (!igOn() || !env().IG_ACCESS_TOKEN) return { collected: 0, ig: 'mati (IG_ON≠1)' }; // TikTok + YouTube ditarik socials.mjs
  const posts = d.prepare("SELECT id, title, ig_media_id FROM contents WHERE ig_media_id IS NOT NULL AND COALESCE(channel, '') NOT IN ('youtube', 'story', 'marvel', 'cowo') AND posted_at >= datetime('now', '-14 days')").all();
  if (!posts.length) return { collected: 0 };
  setRaka(d, 'working', `Narik data insight ${posts.length} post IG`);
  let n = 0;
  for (const p of posts) {
    const m = await graph(p.ig_media_id, { fields: 'like_count,comments_count' });
    if (m.error) continue;
    // reach/saved/shares butuh izin instagram_manage_insights; kalau belum ada, cukup like & komentar
    const ins = await graph(`${p.ig_media_id}/insights`, { metric: 'reach,saved,shares,views' });
    const v = Object.fromEntries((ins.data ?? []).map((x) => [x.name, x.values?.[0]?.value ?? x.total_value?.value ?? 0]));
    d.prepare('INSERT INTO metrics (content_id, platform, views, likes, comments, shares, saves) VALUES (?, ?, ?, ?, ?, ?, ?)')
      .run(p.id, 'instagram', v.views ?? v.reach ?? 0, m.like_count ?? 0, m.comments_count ?? 0, v.shares ?? 0, v.saved ?? 0);
    n++;
  }
  setRaka(d, 'done');
  d.prepare("INSERT INTO activity (agent_id, message) VALUES ('analyst', ?)").run(`Update data ${n} post IG 📈`);
  return { collected: n };
}

// ---------- laporan divisi Marketing ke bot kantor (0 token): harian 19:00 WITA, mingguan Minggu 19:30 WITA
// Shorts YouTube dilaporkan Kirana di @zataashortbot, trading oleh Selena di bot trading → di sini cuma konten marketing.
const MK = (p = '') => `COALESCE(${p}channel, '') NOT IN ('youtube', 'story', 'marvel', 'cowo') AND COALESCE(json_extract(${p}data_json, '$._test'), 0) = 0`;
const ST = { draft: '📝 draft', pending_approval: '⏳ nunggu ✅ Bos', revision: '✏️ revisi', approved: '✅ terjadwal', scheduled: '✅ terjadwal', posted: '📢 tayang', failed: '⚠️ gagal post' };
const DAYS = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];
const num = (n) => Number(n ?? 0).toLocaleString('id-ID');
const rp = (n) => `Rp${num(n)}`;
const plus = (n) => ` (${n >= 0 ? '+' : ''}${num(n)})`;
const utcOf = (date) => new Date(Date.parse(`${date}T00:00:00+08:00`)).toISOString().slice(0, 19).replace('T', ' '); // 00:00 WITA → UTC (format DB)
const addDays = (date, n) => new Date(Date.parse(`${date}T00:00:00Z`) + n * 86400_000).toISOString().slice(0, 10);
const dm = (date) => `${date.slice(8)}/${date.slice(5, 7)}`;
function socials() { // angka akun IG/TikTok dari socials.mjs (ditarik tiap jam)
  try { return JSON.parse(readFileSync(new URL('../docs/data/socials.json', import.meta.url), 'utf8')); } catch { return {}; }
}
// platform About Esports yang dianalisis: TikTok + YouTube; IG ikut cuma kalau IG_ON=1 (kunci = metrics.platform)
const PLATS = () => [...(igOn() ? ['instagram'] : []), 'tiktok', 'youtube'];
const PF = {
  instagram: { label: '📸 Instagram', icon: '📸', acc: 'instagram', id: null, at: 'c.posted_at' },
  tiktok: { label: '🎵 TikTok', icon: '🎵', acc: 'tiktok', id: 'tiktok_id', at: 'COALESCE(c.tiktok_at, c.posted_at)' },   // tiktok_at = jam tayang TikTok asli (socials.mjs)
  youtube: { label: '▶️ YouTube', icon: '▶️', acc: 'esports_youtube', id: 'youtube_id', at: 'c.posted_at' },
};
const followersOf = (a) => a.followers ?? a.subscribers ?? 0;   // YouTube: subscriber
const accLine = (k, label, s, prev) => {
  const a = s[k];
  if (!a || a.error) return `${label}: <i>data belum ada</i>`;
  const p = prev?.[k];
  return `${label} ${esc(a.handle)}: 👥 ${num(followersOf(a))}${p ? plus(followersOf(a) - p.f) : ''} · 👀 ${num(a.views)}${p ? plus(a.views - p.v) : ''} · ❤️ ${num(a.likes)}${p ? plus(a.likes - p.l) : ''}`;
};
const accLines = (s, prev) => PLATS().map((p) => accLine(PF[p].acc, PF[p].label, s, prev));
const snapOf = (s) => JSON.stringify(Object.fromEntries(PLATS().map((p) => PF[p].acc).filter((k) => s[k] && !s[k].error).map((k) => [k, { f: followersOf(s[k]), v: s[k].views ?? 0, l: s[k].likes ?? 0 }])));
// angka terakhir tiap konten per platform (metrics diisi tiap jam → baris terbaru = total terkini)
const LAST = (p = 'c.') => `m.id = (SELECT MAX(id) FROM metrics WHERE content_id = ${p}id AND platform = m.platform)`;
const snap = (d, key) => { try { return JSON.parse(flag(d, key) ?? 'null'); } catch { return null; } };
// kunjungan toko: GA4 zataa.my.id (scripts/ga4.mjs, sumber = utm_source dari golink.mjs url) — satu-satunya sinyal "konten → toko".
// GA4 belum disetel → pakai data server go-link (tabel clicks) kalau ada.
const SRC_NAME = { ...SOURCES, '(direct)': 'langsung', google: 'Google' };
const visitLine = async (d, from, startDate, endDate) => {
  const fmtTop = (top) => top.length ? `
   konten: ${top.map((r) => {
    const t = r.title ?? d.prepare('SELECT title FROM contents WHERE id = ?').get(r.id)?.title;
    return `#${r.id}${t ? ` ${esc(t.slice(0, 30))}` : ''} (${r.n})`;
  }).join('; ')}` : '';
  try {
    if (ga4Ready()) {
      const g = await ga4Stats(startDate, endDate);
      if (!g.sessions) return '🛒 Kunjungan zataa.my.id (GA4): belum ada';
      const src = g.by_src.map((r) => `${esc(SRC_NAME[r.src] ?? r.src)} ${num(r.n)}`).join(' · ');
      return `🛒 Kunjungan zataa.my.id (GA4): <b>${num(g.sessions)}</b> (${num(g.users)} orang) — ${src}${fmtTop(g.top)}`;
    }
    const k = clickStats(d, from);
    if (!k.clicks) return '🛒 Kunjungan zataa.my.id: GA4 belum tersambung ke Raka';
    const src = k.by_src.map((r) => `${SOURCES[r.src] ?? esc(r.src)} ${r.n}`).join(' · ');
    return `🔗 Klik ke zataa.my.id: <b>${num(k.clicks)}</b> (${num(k.visitors)} orang) — ${src}${fmtTop(k.top)}`;
  } catch (e) { return `🛒 Kunjungan zataa.my.id: data belum kebaca (${esc(String(e.message).slice(0, 60))})`; }
};
// GA4 minggu ini & minggu lalu → flags 'ga4_week:<senin>' buat kartu web (office.mjs export sinkron, nggak bisa fetch)
async function cacheGa4(d) {
  if (!ga4Ready()) return;
  const date = wita().toISOString().slice(0, 10);
  const monday = addDays(date, -((wita().getUTCDay() + 6) % 7));
  for (const [from, to] of [[monday, date], [addDays(monday, -7), addDays(monday, -1)]]) {
    try { flag(d, `ga4_week:${from}`, JSON.stringify(await ga4Stats(from, to))); } catch (e) { console.error('[raka] GA4:', e.message); }
  }
}
const priceChanges = (d, from) => { try { return d.prepare('SELECT COUNT(*) n FROM price_snapshots WHERE diff IS NOT NULL AND ts >= ?').get(from).n; } catch { return 0; } };

export async function dailyReport({ dry = false } = {}) {
  const d = await db();
  const w = wita();
  const date = w.toISOString().slice(0, 10);
  const from = utcOf(date);
  const made = d.prepare(`SELECT id, slot, format, title, status FROM contents WHERE ${MK()} AND day = ? AND status != 'rejected' ORDER BY id`).all(date);
  const posted = d.prepare(`SELECT c.id, c.title, c.ig_media_id, c.tiktok_id, c.youtube_id FROM contents c
    WHERE ${MK('c.')} AND c.posted_at >= ? ORDER BY c.posted_at`).all(from);
  const lastOf = d.prepare('SELECT views, likes, comments FROM metrics WHERE content_id = ? AND platform = ? ORDER BY id DESC LIMIT 1');
  const postedLine = (c) => PLATS().filter((p) => (p === 'instagram' ? c.ig_media_id : c[PF[p].id])).map((p) => {
    const m = lastOf.get(c.id, p);
    return `${PF[p].icon} ${m ? `👀 ${num(m.views)} · ❤️ ${num(m.likes)} · 💬 ${num(m.comments)}` : 'data belum masuk'}`;
  }).join(' | ') || 'belum ada link TikTok/YouTube';
  const waiting = d.prepare(`SELECT COUNT(*) n FROM contents WHERE ${MK()} AND status IN ('pending_approval','revision')`).get().n;
  const tomorrow = d.prepare(`SELECT COUNT(*) n FROM contents WHERE ${MK()} AND day = ? AND status != 'rejected'`).get(addDays(date, 1)).n;
  const boosts = d.prepare("SELECT b.status, b.amount, c.title FROM boosts b JOIN contents c ON c.id = b.content_id WHERE b.created_at >= ? OR b.status = 'active'").all(from);
  const ideas = d.prepare('SELECT COUNT(*) n, COALESCE(SUM(chosen), 0) c FROM ideas WHERE day = ?').get(date);
  const visits = await visitLine(d, from, date, date);
  const prices = priceChanges(d, from);
  const s = socials();
  const prev = snap(d, 'mk_daily_snap');
  const text = [
    `<b>Raka</b>: 📊 <b>Laporan harian About Esports</b> · ${DAYS[w.getUTCDay()]} ${dm(date)}`, '',
    '<b>Akun</b>', ...accLines(s, prev), '',
    `<b>Produksi hari ini</b> (${made.length} konten)`,
    ...(made.length ? made.map((c) => `• #${c.id} ${esc(c.title.slice(0, 50))} · ${c.format} ${c.slot} — ${ST[c.status] ?? esc(c.status)}`) : ['• belum ada konten hari ini']),
    ...(ideas.n ? [`💡 Ide tambahan briefing: ${ideas.n} (dipilih Andre ${ideas.c})`] : []), '',
    `<b>Tayang hari ini</b> (${posted.length})`,
    ...(posted.length ? posted.map((c) => `• #${c.id} ${esc(c.title.slice(0, 50))}
   ${postedLine(c)}`) : ['• belum ada yang tayang']), '',
    ...(storeOn() ? [visits, `💰 Budi: harga zataa.my.id ${prices ? `berubah ${prices}× hari ini` : 'stabil hari ini'}`] : []),
    ...(boosts.length ? [`🚀 Fahriah: ${boosts.map((b) => `${esc(b.title.slice(0, 30))} (${b.status}, ${rp(b.amount)})`).join('; ')}`] : []),   // Fahriah libur → baris disembunyikan kalau tak ada boost
    `⏳ Nunggu ✅/revisi Bos: ${waiting} · 📅 Besok terjadwal: ${tomorrow} konten`,
    prev ? '\n<i>(angka dalam kurung = kenaikan sejak laporan kemarin)</i>' : '',
  ].join('\n').trim();
  if (dry) return text;
  await say(text);
  flag(d, 'mk_daily_snap', snapOf(s));
  chat(d, 'analyst', 'dir', `Laporan harian marketing udah aku kirim ke Bos, ${posted.length} konten tayang hari ini 📊`, 'oper');
  return { made: made.length, posted: posted.length };
}

// performa per JAM TAYANG ASLI (WIB) 28 hari terakhir, per platform & per format (video vs feed; feed cuma ada kalau IG nyala).
// Konten sesi riset tayang begitu lolos QA (slot kilat), jadi jam tayang ikut sesi riset (07/12/16/20 WITA) + lama render:
// bahan Andre milih berita sesi mana yang dikebut. TikTok pakai tiktok_at (jam tayang TikTok asli, socials.mjs).
const SLOT_DAYS = 28, SLOT_MIN = 4; // jam baru dinilai kalau sudah ada ≥4 post
const hh = (h) => `${String(h).padStart(2, '0')}:00`;
export async function slotStats(platform = 'tiktok') {
  const d = await db();
  const at = PF[platform].at;
  const rows = d.prepare(`SELECT CAST(strftime('%H', ${at}, '+7 hours') AS INTEGER) hour, CASE WHEN c.format = 'video' THEN 'video' ELSE 'feed' END kind,
      COUNT(*) n, AVG(m.views) views, AVG(m.likes + 3 * m.comments + 2 * COALESCE(m.saves, 0)) score
    FROM contents c JOIN metrics m ON m.content_id = c.id AND m.platform = ? AND ${LAST()}
    WHERE ${MK('c.')} AND ${at} IS NOT NULL AND ${at} >= datetime('now', ?) GROUP BY hour, kind`).all(platform, `-${SLOT_DAYS} days`);
  const out = {};
  for (const kind of ['video', 'feed']) {
    const list = rows.filter((r) => r.kind === kind).sort((a, b) => b.views - a.views);
    if (kind === 'feed' && !list.length) continue; // feed cuma ada di IG
    const enough = list.filter((r) => r.n >= SLOT_MIN);
    const best = enough[0];
    const hint = best && list.find((r) => r.n < SLOT_MIN && r.views > best.views * 1.3); // jam lain kelihatan lebih tinggi tapi datanya masih dikit
    const advice = !best ? `data belum cukup (butuh ≥${SLOT_MIN} post per jam)`
      : `paling ditonton jam <b>${hh(best.hour)} WIB</b> (rata-rata 👀 ${num(Math.round(best.views))}, ${best.n} post)${enough[1] ? `, lalu ${hh(enough[1].hour)}` : ''}`
        + (hint ? `; jam ${hh(hint.hour)} kelihatan lebih tinggi tapi baru ${hint.n} post` : '');
    out[kind] = { list, advice };
  }
  return out;
}
const hourLines = (st) => Object.entries(st).flatMap(([kind, v]) => [
  `${kind === 'video' ? '🎬 Video' : '🖼️ Feed'}: ${v.list.length ? v.list.map((r) => `${hh(r.hour)} 👀${num(Math.round(r.views))} ❤️${r.score.toFixed(1)} (${r.n})`).join(' · ') : 'belum ada data'}`,
  `   → ${v.advice}`]);

// blok laporan per platform: total, top 3, pilar, jam tayang terbaik
async function platformBlock(d, platform, from) {
  const rows = d.prepare(`SELECT c.id, c.title, c.pillar, c.format, m.views, m.likes, m.comments, COALESCE(m.saves, 0) saves
    FROM contents c JOIN metrics m ON m.content_id = c.id AND m.platform = ? AND ${LAST()}
    WHERE ${MK('c.')} AND COALESCE(${PF[platform].at}, c.posted_at) >= ?`).all(platform, from);
  const score = (r) => r.likes + 3 * r.comments + 2 * r.saves;
  const top = [...rows].sort((a, b) => b.views - a.views || score(b) - score(a)).slice(0, 3);
  const pillars = {};
  for (const r of rows) (pillars[r.pillar ?? 'lain'] ??= []).push(r.views);
  const avg = Object.entries(pillars).map(([k, v]) => [k, v.reduce((a, b) => a + b, 0) / v.length]).sort((a, b) => b[1] - a[1]);
  const total = rows.reduce((a, r) => ({ likes: a.likes + r.likes, comments: a.comments + r.comments, views: a.views + r.views }), { likes: 0, comments: 0, views: 0 });
  const lines = ['', `<b>${PF[platform].label}</b> (${rows.length} post tayang minggu ini)`];
  if (rows.length) lines.push(
    `👀 ${num(total.views)} · ❤️ ${num(total.likes)} · 💬 ${num(total.comments)}`,
    'Top 3:', ...top.map((r, i) => `${i + 1}. #${r.id} ${esc(r.title.slice(0, 50))} (👀 ${num(r.views)} · ❤️ ${r.likes} · 💬 ${r.comments})`),
    `Pilar paling ditonton: ${avg.map(([k, v]) => `${esc(k)} ${num(Math.round(v))}`).join(' · ')}`);
  lines.push(`<b>Jam tayang terbaik</b> (${SLOT_DAYS} hari, rata-rata per post, jam WIB):`, ...hourLines(await slotStats(platform)));
  return { lines, rows, best: avg[0]?.[0] };
}

export async function weeklyReport({ dry = false } = {}) {
  const d = await db();
  const w = wita();
  const date = w.toISOString().slice(0, 10);
  const monday = addDays(date, -((w.getUTCDay() + 6) % 7));
  const from = utcOf(monday);
  const prod = d.prepare(`SELECT COUNT(*) total, COALESCE(SUM(status = 'posted'), 0) posted, COALESCE(SUM(status = 'rejected'), 0) rejected,
    COALESCE(SUM(status IN ('pending_approval','revision')), 0) waiting, COALESCE(SUM(revisions), 0) revs, COALESCE(SUM(format = 'video'), 0) video
    FROM contents WHERE ${MK()} AND day BETWEEN ? AND ?`).get(monday, date);
  const boost = d.prepare("SELECT COUNT(*) n, COALESCE(SUM(amount), 0) s FROM boosts WHERE created_at >= ? AND status IN ('approved','active')").get(from);
  const visits = await visitLine(d, from, monday, date);
  const prices = priceChanges(d, from);
  const s = socials();
  const prev = snap(d, 'mk_weekly_snap');
  const blocks = [];
  for (const p of PLATS()) blocks.push([p, await platformBlock(d, p, from)]);
  const bests = blocks.filter(([, b]) => b.best).map(([p, b]) => `${PF[p].label.split(' ').pop()} <b>${esc(b.best)}</b>`);
  const text = [
    `<b>Raka</b>: 🗓️ <b>Laporan mingguan About Esports</b> · ${dm(monday)}–${dm(date)}`, '',
    '<b>Akun</b>', ...accLines(s, prev), '',
    '<b>Produksi</b>',
    `${prod.total} konten (video ${prod.video}) · 📢 tayang ${prod.posted} · ❌ ditolak ${prod.rejected} · ✏️ revisi ${prod.revs}× · ⏳ masih nunggu ${prod.waiting}`,
    ...blocks.flatMap(([, b]) => b.lines), '',
    ...(storeOn() ? [visits] : []),
    ...(boost.n ? [`🚀 Boost minggu ini: ${boost.n}× · ${rp(boost.s)}`] : []),   // Fahriah libur → baris disembunyikan kalau tak ada boost
    ...(storeOn() ? [`💰 Perubahan harga zataa.my.id: ${prices}×`] : []), '',
    bests.length ? `Saran: pilar paling ditonton ${bests.join(', ')}. Andre pakai ini (+ <code>analyst.mjs score</code>) buat milih berita tiap sesi riset.` : 'Minggu ini belum ada data yang cukup buat dianalisis.',
    prev ? '<i>(angka dalam kurung = kenaikan sejak laporan minggu lalu)</i>' : '',
  ].join('\n').trim();
  if (dry) return text;
  await say(text);
  flag(d, 'mk_weekly_snap', snapOf(s));
  chat(d, 'analyst', 'dir', `Kak, laporan minggu ini udah aku kirim ke Bos. Angkanya dari TikTok + YouTube, jam tayang per platform udah aku pisah ya 📈`, 'oper');
  return Object.fromEntries(blocks.map(([p, b]) => [p, b.rows.length]));
}

// dipanggil watcher tiap menit: koleksi IG (kalau IG_ON=1) / cache GA4 tiap 3 jam, laporan harian 19:00 WITA, mingguan Minggu 19:30 WITA
export async function analystTick() {
  const d = await db();
  const w = wita();
  const day = w.toISOString().slice(0, 10);
  const min = w.getUTCHours() * 60 + w.getUTCMinutes();
  if ((igOn() && env().IG_ACCESS_TOKEN) || ga4Ready()) {
    const hourKey = `${day}-${Math.floor(w.getUTCHours() / 3)}`;
    if (flag(d, 'analyst_collect') !== hourKey) { flag(d, 'analyst_collect', hourKey); return { collect: await collect() }; }
  }
  if (min >= 19 * 60 && flag(d, 'mk_daily') !== day) { flag(d, 'mk_daily', day); return { daily: await dailyReport() }; }
  if (w.getUTCDay() === 0 && min >= 19 * 60 + 30 && flag(d, 'mk_weekly') !== day) { flag(d, 'mk_weekly', day); return { weekly: await weeklyReport() }; }
  return null;
}

// ---------- skor buat Andre milih ide (0 token): performa 28 hari per pilar / game / format, TikTok + YouTube (+ IG kalau IG_ON=1),
// + ide yang di-✅/❌ Owner. Per konten: views & eng dijumlah dari semua platform (angka terakhir tiap platform),
// eng = like + 3×komen (+ 2×share + 2×save, cuma IG yang punya). Urut views dulu (TikTok/YouTube = sinyal utama), lalu eng.
// Dipanggil sebelum `office.mjs idea pick`.
export async function scoreStats() {
  const d = await db();
  const plats = PLATS();
  const raw = d.prepare(`SELECT c.id, c.format, c.pillar, c.game, json_extract(c.data_json, '$.film') film, m.platform, m.views, m.likes, m.comments, COALESCE(m.shares, 0) shares, COALESCE(m.saves, 0) saves
    FROM contents c JOIN metrics m ON m.content_id = c.id AND ${LAST()}
    WHERE ${MK('c.')} AND c.posted_at >= datetime('now', '-28 days') AND m.platform IN (${plats.map(() => '?').join(', ')})`).all(...plats);
  const eng = (r) => r.likes + 3 * r.comments + 2 * r.shares + 2 * r.saves;
  const GAME = { ff: 'freefire', ml: 'mlbb' };   // kode game lama/singkat di DB → satu nama, biar angkanya nggak kebelah
  // gaya film (caption-news / telestrator / game-show) dari films/<slug>/film.json — di About Esports gaya nggak ikut pilar, jadi dinilai sendiri
  const styleOf = (film) => { try { return film && existsSync(new URL(`../${film}/film.json`, import.meta.url)) ? JSON.parse(readFileSync(new URL(`../${film}/film.json`, import.meta.url), 'utf8')).style ?? null : null; } catch { return null; } };
  const by = new Map();   // satu baris per konten, platform dijumlah
  for (const r of raw) {
    const c = by.get(r.id) ?? { format: r.format, pillar: r.pillar, game: GAME[r.game] ?? r.game, style: styleOf(r.film), views: 0, eng: 0, pv: {} };
    c.views += r.views ?? 0; c.eng += eng(r); c.pv[r.platform] = r.views ?? 0;
    by.set(r.id, c);
  }
  const rows = [...by.values()];
  const group = (key) => Object.entries(rows.reduce((a, r) => {
    const k = r[key] || '-';
    const g = (a[k] ??= { n: 0, eng: 0, views: 0, pv: {} });
    g.n++; g.eng += r.eng; g.views += r.views;
    for (const [p, v] of Object.entries(r.pv)) (g.pv[p] ??= []).push(v);
    return a;
  }, {})).map(([k, v]) => ({ [key]: k, posts: v.n, views: Math.round(v.views / v.n), eng: Math.round(v.eng / v.n),
    ...Object.fromEntries(Object.entries(v.pv).map(([p, l]) => [`views_${p}`, Math.round(l.reduce((a, b) => a + b, 0) / l.length)])) }))
    .sort((a, b) => b.views - a.views || b.eng - a.eng);
  let ideas = [];
  try {
    ideas = d.prepare(`SELECT COALESCE(pillar, '-') pillar, COALESCE(format, 'feed') format,
      SUM(status IN ('approved', 'made')) ok, SUM(status = 'skipped') no FROM ideas
      WHERE status IN ('approved', 'made', 'skipped') AND day >= date('now', '-28 days') GROUP BY 1, 2 ORDER BY ok DESC`).all();
  } catch { /* tabel ideas belum ada */ }
  const multiFormat = new Set(rows.map((r) => r.format)).size > 1;   // IG mati → semuanya video, grup format nggak ada gunanya
  return {
    posts: rows.length, platform: plats,
    rumus: `views = jumlah views ${plats.join(' + ')} per konten (rata-rata per post, views_<platform> = per platform); eng = like + 3×komen${igOn() ? ' + 2×share + 2×save (share/save cuma IG)' : ''}; urut views lalu eng`,
    pillar: group('pillar'), gaya: group('style').map(({ style, ...v }) => ({ gaya: style, ...v })), game: group('game'), ...(multiFormat ? { format: group('format') } : {}), owner_ide: ideas,
    catatan: rows.length < 8 ? 'data masih dikit (<8 post), pakai sebagai petunjuk aja' : undefined,
  };
}

const isMain = process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1];
if (isMain) {
  const [cmd] = process.argv.slice(2);
  const dry = process.argv.includes('--dry');
  const show = (r) => console.log(typeof r === 'string' ? r : JSON.stringify(r));
  if (cmd === 'collect') show(await collect());
  else if (cmd === 'daily') show(await dailyReport({ dry }));
  else if (cmd === 'weekly' || cmd === 'report') show(await weeklyReport({ dry }));
  else if (cmd === 'slots') { const o = {}; for (const p of PLATS()) o[p] = await slotStats(p); show(o); }
  else if (cmd === 'score') show(await scoreStats());
  else console.log('pakai: analyst.mjs collect | daily [--dry] | weekly [--dry] | slots | score');
}
