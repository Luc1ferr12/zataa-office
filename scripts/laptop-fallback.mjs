// Pengawas antrean render laptop (video bersuara OmniVoice, data_json._laptop). Aturan Owner (25 Okt): TIDAK ada
// fallback suara Gadis — kalau laptop mati, video nunggu sampai laptop nyala. Dipanggil watcher tiap menit.
// _laptop = 1 antre · 2 sedang dirender laptop · 3 render laptop gagal (_err = sebabnya). Batas: slot − 2 jam (min. 20 mnt
// sejak antre); kilat 30 mnt. Lewat batas & laptop belum ambil → kabari Owner sekali (_warned). Klaim laptop (2) yang
// macet >30 mnt dianggap laptop mati → antre ulang (1). Gagal (3) → kabari Owner sekali, Dimas antre ulang di sesi berikutnya.
// Antrean (1) baru dihitung telat sejak jendela render buka (≥09:45 WITA, laptop sengaja menahan sebelum itu).
// Status "Render laptop" di web: merah selama ada render gagal/telat/macet yang belum diambil lagi, selain itu hijau.
// Kirim ulang (2 Des 2026): video sudah jadi (asset_path ada) tapi kirim ke Owner dari laptop gagal (SSH/Telegram putus,
// #251 & #267 nyangkut di draft) → VPS kirim ulang sendiri, maks 3×; tetap gagal → kabari Owner sekali.
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFile } from 'node:child_process';
import { openDb } from './db.mjs';
import { SLOT, sayAs, submit } from './approval.mjs';
import { brandOfChannel } from './brand.mjs';
import { beat } from './health.mjs';

const MIN = 60_000;
const REPORT = join(dirname(fileURLToPath(import.meta.url)), '..', 'tmp', 'render-progress.json');
const queuedAt = (c) => new Date(`${c.updated_at.replace(' ', 'T')}Z`).getTime();
// jam buka render hari ini (WITA): ikut laporan laptop (.env laptop RENDER_FROM), belum ada laporan → 09:45
function renderOpen(now) {
  let from;
  try { from = JSON.parse(readFileSync(REPORT, 'utf8')).renderFrom; } catch { /* belum ada laporan laptop */ }
  const [h, m] = String(from || process.env.RENDER_FROM || '09:45').split(':').map(Number);
  const midnight = Date.parse(`${new Date(now + 480 * MIN).toISOString().slice(0, 10)}T00:00:00+08:00`);
  return midnight + (h * 60 + (m || 0)) * MIN;
}
function deadline(c, open) {
  if (c.st === 3) return 0;
  if (c.st === 2) return queuedAt(c) + (c.film ? 80 : 30) * MIN;   // film lemo-opuscar ±20–40 menit render → jangan dianggap macet
  const start = Math.max(queuedAt(c), open);
  if (c.slot === 'kilat' || !SLOT[c.slot]) return start + (c.film ? 60 : 30) * MIN;
  const air = new Date(`${c.day}T${SLOT[c.slot]}:00+07:00`).getTime();
  return Math.max(air - 120 * MIN, start + 20 * MIN);
}
const esc = (s) => String(s ?? '').replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]);

// ---- video jadi tapi belum terkirim ke Owner
// Tanda: status masih draft, asset_path ada, tidak di antrean laptop (_laptop kosong), 10 menit–12 jam sejak render.
// Cuma 'draft' (bukan 'revision': selama revisi asset_path lama memang masih ada). Lebih tua dari 12 jam = berita basi → tidak disentuh.
const SEND_TRIES = 3;
const shortsSubmit = (key, id) => new Promise((ok, no) => execFile(process.execPath, [join(dirname(fileURLToPath(import.meta.url)), 'shorts-bot.mjs'), 'submit', String(id), `--brand=${key}`],
  { cwd: join(dirname(fileURLToPath(import.meta.url)), '..'), timeout: 5 * MIN }, (e, out) => (e ? no(new Error(String(out || e.message).trim().split('\n').pop())) : ok(out))));
async function resendUnsent(db, log) {
  const rows = db.prepare(`SELECT id, channel, title, json_extract(data_json, '$._send') tries, json_extract(data_json, '$._sendWarned') warned FROM contents
    WHERE format IN ('video', 'shorts') AND status = 'draft' AND asset_path IS NOT NULL AND json_extract(data_json, '$._laptop') IS NULL
      AND updated_at <= datetime('now', '-10 minutes') AND updated_at >= datetime('now', '-12 hours')`).all();
  let bad = false;
  for (const c of rows) {
    const tries = c.tries ?? 0;
    if (tries >= SEND_TRIES) {
      bad = true;
      if (c.warned) continue;
      db.prepare("UPDATE contents SET data_json = json_set(COALESCE(data_json, '{}'), '$._sendWarned', 1) WHERE id = ?").run(c.id);
      const b = brandOfChannel(c.channel);
      await sayAs(b ? b.team.publish : 'publisher', `⚠️ Video #${c.id} "${esc(c.title)}" udah jadi tapi ${SEND_TRIES}× gagal dikirim ke sini. Cek manual: <code>${b ? `shorts-bot.mjs submit ${c.id} --brand=${b.key}` : `approval.mjs submit ${c.id}`}</code>`).catch(() => {});
      continue;
    }
    // hitung dulu (updated_at ikut maju → percobaan berikut ≥10 menit lagi), baru kirim: proses mati di tengah jalan nggak bikin loop
    db.prepare("UPDATE contents SET data_json = json_set(COALESCE(data_json, '{}'), '$._send', ?), updated_at = datetime('now') WHERE id = ?").run(tries + 1, c.id);
    try {
      const b = brandOfChannel(c.channel);
      if (b) await shortsSubmit(b.key, c.id);
      else await submit(c.id, { note: 'Kirim ulang otomatis (kiriman dari laptop sempat gagal)' });
      log(`#${c.id}: video jadi tapi belum terkirim → dikirim ulang (percobaan ${tries + 1})`);
    } catch (e) {
      bad = true;
      log(`#${c.id}: kirim ulang gagal (percobaan ${tries + 1}): ${e.message}`);
    }
  }
  return bad;
}

let running = false;
export async function laptopFallback(log) {
  if (running) return;
  running = true;
  const db = openDb();
  try {
    const rows = db.prepare("SELECT id, day, slot, updated_at, json_extract(data_json, '$._laptop') st, json_extract(data_json, '$._warned') warned, json_extract(data_json, '$._err') err, json_extract(data_json, '$.film') film, json_extract(data_json, '$._stalled') stalled, title FROM contents WHERE format = 'video' AND status IN ('draft', 'revision') AND json_extract(data_json, '$._laptop') IN (1, 2, 3)").all();
    const open = renderOpen(Date.now());
    // _stalled = updated_at saat antre ulang karena macet; masih sama = belum ada yang ambil lagi
    const stuck = (c) => c.st === 3 || (c.st === 1 && (c.stalled === c.updated_at || Date.now() >= deadline(c, open)));
    let bad = rows.some(stuck);
    for (const c of rows.filter((r) => Date.now() >= deadline(r, open))) {
      if (c.st === 2) {
        // laptop mati di tengah render → balikin ke antrean (atomik, supaya hasil laptop yang telat tetap diterima)
        if (!db.prepare("UPDATE contents SET data_json = json_set(data_json, '$._laptop', 1, '$._stalled', datetime('now')), updated_at = datetime('now') WHERE id = ? AND json_extract(data_json, '$._laptop') = 2").run(c.id).changes) continue;
        bad = true;
        log(`#${c.id}: render laptop macet (lewat batas) → antre ulang`);
        beat('laptop', false, `#${c.id}: render macet, antre ulang`);
        continue;
      }
      if (c.warned) continue;
      db.prepare("UPDATE contents SET data_json = json_set(data_json, '$._warned', 1) WHERE id = ?").run(c.id);
      const why = c.st === 3 ? `render di laptop gagal (${c.err ?? '?'})` : 'laptop belum ambil antrean (offline?)';
      log(`#${c.id}: ${why} → nunggu laptop (tanpa fallback Gadis)`);
      beat('laptop', false, `#${c.id}: ${why}`);
      await sayAs('video', c.st === 3
        ? `❌ Video #${c.id} "${esc(c.title)}" gagal dirender di laptop.\nSebab: ${esc(c.err ?? '?')}\nTim beresin di sesi berikutnya. Kalau mau cepat, suruh Dimas antre ulang #${c.id} di sini.`
        : `⏳ Video #${c.id} "${esc(c.title)}" masih nunggu laptop nyala (render video cuma bisa di laptop). Begitu laptop nyala langsung kurender & kirim, jadi tayangnya bisa telat ya Bos.`).catch(() => {});
    }
    if (await resendUnsent(db, log)) bad = true;
    if (!bad) beat('laptop', true, 'antrean render aman');
  } finally {
    db.close();
    running = false;
  }
}
