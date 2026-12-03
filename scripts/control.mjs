// Ringkasan "kontrol" di dashboard (0 token):
//   controlState(d)  → masuk state.json lewat `office.mjs export`: performa per video 7 hari + alarm dari DB
//   costsTick()      → docs/data/costs.json tiap jam (watcher): sisa karakter ElevenLabs + limit Claude
// Tampilan: docs/js/control.js (tab ⚡ Ringkasan).
import { writeFileSync, mkdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { BRANDS } from './brand.mjs';
import { getCtl, isPaused } from './owner-ctl.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const COSTS = join(ROOT, 'docs', 'data', 'costs.json');
const H = 3600_000;
const utc = (ts) => (ts ? Date.parse(`${String(ts).replace(' ', 'T')}${/[zZ]|[+-]\d\d:?\d\d$/.test(ts) ? '' : 'Z'}`) : null);
const json = (s) => { try { return JSON.parse(s ?? '{}') ?? {}; } catch { return {}; } };
const wibAt = (day, hhmm) => Date.parse(`${day}T${hhmm}:00+07:00`);
const median = (xs) => { const s = [...xs].sort((a, b) => a - b); return s.length ? (s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2) : null; };
const has = (d, table) => !!d.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?").get(table);
const cols = (d, table) => new Set(d.prepare(`PRAGMA table_info(${table})`).all().map((c) => c.name));

// brand Shorts → key dashboard ('youtube' = Zaa History); About Esports = channel kosong
const KEY = Object.fromEntries(Object.entries(BRANDS).map(([k, b]) => [b.channel, k]));
const keyOf = (channel) => (channel ? KEY[channel] ?? channel : 'esports');

// angka satu video: total views semua platform (terbaru) + views saat umur ±1 hari (pembanding adil antar video)
function statsOf(d, c, src) {
  const out = { yt: null, tt: null, likes: 0, apv: null, v24: null };
  if (src.vs && c.channel) {
    const rows = d.prepare('SELECT platform, age_days, views, likes, apv FROM video_stats WHERE content_id = ? ORDER BY day').all(c.id);
    const last = {}, first1 = {};
    for (const r of rows) { last[r.platform] = r; if (r.age_days >= 1 && !first1[r.platform]) first1[r.platform] = r; }
    if (last.youtube) { out.yt = last.youtube.views; out.apv = [...rows].reverse().find((r) => r.platform === 'youtube' && r.apv != null)?.apv ?? null; }
    if (last.tiktok) out.tt = last.tiktok.views;
    out.likes = (last.youtube?.likes ?? 0) + (last.tiktok?.likes ?? 0);
    if (first1.youtube || first1.tiktok) out.v24 = (first1.youtube?.views ?? 0) + (first1.tiktok?.views ?? 0);
  }
  if (src.m && !c.channel) {
    const rows = d.prepare("SELECT platform, views, likes, captured_at FROM metrics WHERE content_id = ? AND platform IN ('youtube', 'tiktok') ORDER BY id").all(c.id);
    const posted = utc(c.posted_at);
    const last = {}, first1 = {};
    for (const r of rows) { last[r.platform] = r; if (posted && utc(r.captured_at) >= posted + 24 * H && !first1[r.platform]) first1[r.platform] = r; }
    if (last.youtube) out.yt = last.youtube.views;
    if (last.tiktok) out.tt = last.tiktok.views;
    out.likes = (last.youtube?.likes ?? 0) + (last.tiktok?.likes ?? 0);
    if (first1.youtube || first1.tiktok) out.v24 = (first1.youtube?.views ?? 0) + (first1.tiktok?.views ?? 0);
  }
  return out;
}

export function controlState(d, now = Date.now()) {
  const src = { vs: has(d, 'video_stats'), m: has(d, 'metrics') };
  const cc = cols(d, 'contents');
  const pick = ['id', 'day', 'slot', 'title', 'status', 'channel', 'data_json', 'posted_at', 'updated_at', 'scheduled_at']
    .concat(['youtube_id', 'tiktok_id'].filter((c) => cc.has(c))).join(', ');
  const since30 = new Date(now - 30 * 86400_000).toISOString().slice(0, 19).replace('T', ' ');
  const posted = d.prepare(`SELECT ${pick} FROM contents WHERE status IN ('posted', 'uploaded') AND posted_at >= ? ORDER BY posted_at DESC`).all(since30)
    .filter((c) => !json(c.data_json)._test);

  // ---------- performa per video: 7 hari terakhir, dibanding median views-umur-1-hari brand-nya (30 hari)
  const withStats = posted.map((c) => ({ c, s: statsOf(d, c, src) }));
  const base = {};
  for (const { c, s } of withStats) if (s.v24 != null) (base[keyOf(c.channel)] ??= []).push(s.v24);
  const videos = withStats.filter(({ c }) => utc(c.posted_at) >= now - 7 * 86400_000).map(({ c, s }) => {
    const key = keyOf(c.channel), arr = base[key] ?? [];
    const med = arr.length >= 3 ? median(arr) : null;
    const total = s.yt == null && s.tt == null ? null : (s.yt ?? 0) + (s.tt ?? 0);
    const ratio = med && s.v24 != null ? s.v24 / med : null;
    return {
      id: c.id, key, title: c.title, posted_at: new Date(utc(c.posted_at)).toISOString(),
      yt: s.yt, tt: s.tt, total, likeRate: total ? +(100 * s.likes / total).toFixed(1) : null, apv: s.apv,
      v24: s.v24, median: med, flag: ratio == null ? null : ratio >= 1.5 ? 'hot' : ratio <= 0.5 ? 'flop' : null,
      url: c.youtube_id ? `https://youtube.com/shorts/${c.youtube_id}` : null,
    };
  });

  // ---------- alarm dari DB (alarm data basi & layanan mati ditambah di browser dari health.json)
  const alarms = [];
  const name = (c) => (c.channel ? BRANDS[keyOf(c.channel)]?.name ?? c.channel : 'About Esports');
  const short = (t) => (t && t.length > 60 ? `${t.slice(0, 57)}…` : t ?? '');
  const since3 = new Date(now - 3 * 86400_000).toISOString().slice(0, 10);
  const open = d.prepare(`SELECT ${pick} FROM contents WHERE day >= ? AND status NOT IN ('posted', 'uploaded', 'rejected', 'skipped') ORDER BY day, id`).all(since3)
    .filter((c) => !json(c.data_json)._test);
  for (const c of open) {
    const x = json(c.data_json), who = name(c), age = now - utc(c.updated_at);
    if (['upload_failed', 'publish_failed', 'failed'].includes(c.status)) alarms.push({ level: 'bad', key: keyOf(c.channel), text: `${who}: upload gagal — #${c.id} ${short(c.title)}` });
    else if (x._laptop === 3) alarms.push({ level: 'bad', key: keyOf(c.channel), text: `${who}: render gagal di laptop — #${c.id} ${short(c.title)}` });
    else if (c.status === 'pending_approval' && age > 3 * H) alarms.push({ level: 'warn', key: keyOf(c.channel), text: `${who}: nunggu ✅ Bos ${Math.floor(age / H)} jam — #${c.id} ${short(c.title)}`, link: '#approval' });
    else if (['approved', 'scheduled'].includes(c.status)) {
      const air = c.channel ? wibAt(c.day, x._jam ?? '18:00') : utc(c.updated_at);
      if (air && now - air > H) alarms.push({ level: 'bad', key: keyOf(c.channel), text: `${who}: telat tayang ${Math.floor((now - air) / H)} jam — #${c.id} ${short(c.title)}` });
    }
  }
  if (has(d, 'redo')) {
    for (const r of d.prepare("SELECT id, kind, ref, channel FROM redo WHERE status = 'failed' AND updated_at >= datetime('now', '-2 days')").all())
      alarms.push({ level: 'bad', key: keyOf(r.channel === 'esports' ? '' : r.channel), text: `${name({ channel: r.channel === 'esports' ? '' : r.channel })}: gagal bikin pengganti ${r.kind === 'ideas' ? 'ide' : 'konten'} #${r.ref} (sudah 4× coba)`, retry: r.id });
  }
  // Shorts hari ini belum ada sama sekali padahal sesi 07:00 sudah lewat ±3 jam
  const todayWita = new Date(now + 8 * H).toISOString().slice(0, 10);
  const hourWita = new Date(now + 8 * H).getUTCHours();
  if (hourWita >= 10) {
    for (const [k, b] of Object.entries(BRANDS)) {
      if (isPaused(d, k)) continue;
      const n = d.prepare("SELECT COUNT(*) n FROM contents WHERE day = ? AND channel = ? AND status != 'rejected'").get(todayWita, b.channel).n;
      if (!n) alarms.push({ level: 'warn', key: k, text: `${b.name}: belum ada Shorts buat hari ini` });
    }
  }
  return { at: new Date(now).toISOString(), videos, alarms, ctl: getCtl(d) };
}

// ---------- biaya & kuota (dipanggil watcher; jalan maksimal 1× per jam)
export async function costsTick({ force = false } = {}) {
  let prev = null;
  try { prev = JSON.parse(readFileSync(COSTS, 'utf8')); } catch { /* belum ada */ }
  if (!force && prev?.at && Date.now() - Date.parse(prev.at) < H) return null;
  const out = { at: new Date().toISOString(), eleven: null, claude: null };
  try { const { quota } = await import('./eleven.mjs'); out.eleven = await quota(); } catch (e) { out.eleven = { error: e.message.slice(0, 120) }; }
  // rincian per divisi sejak reset terakhir (jam reset persis dikurangi 1 bulan kalender → jumlahnya = karakter terpakai)
  if (out.eleven && !out.eleven.error) {
    try {
      const { usageByBrand } = await import('./eleven.mjs');
      const r = new Date(out.eleven.resetAt ?? `${out.eleven.reset}T00:00:00Z`);
      r.setUTCMonth(r.getUTCMonth() - 1);
      out.eleven.usage = await usageByBrand(r.getTime());
    } catch (e) { out.eleven.usage = { error: e.message.slice(0, 120) }; }
  }
  try { const { usage } = await import('./limits.mjs'); const u = await usage(); out.claude = u ?? prev?.claude ?? null; } catch (e) { out.claude = prev?.claude ?? { error: e.message.slice(0, 120) }; }
  mkdirSync(dirname(COSTS), { recursive: true });
  writeFileSync(COSTS, `${JSON.stringify(out, null, 1)}\n`);
  return { eleven: out.eleven?.left ?? out.eleven?.error, claude: Array.isArray(out.claude) ? out.claude.map((x) => `${x.key}:${x.pct}%`).join(' ') : null };
}

const isMain = process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1];
if (isMain) {
  const [cmd] = process.argv.slice(2);
  if (cmd === 'costs') console.log(JSON.stringify(await costsTick({ force: true })));
  else if (cmd === 'state') { const { openDb } = await import('./db.mjs'); const d = openDb(); console.log(JSON.stringify(controlState(d), null, 1)); d.close(); }
  else console.log('pakai: control.mjs state | costs');
}
