// Tombol kontrol Owner dari web (tab ⚡ Ringkasan → POST /api/control, scripts/web-api.mjs). Disimpan di tabel flags (0 token):
//   ctl_pause_<divisi> = '1'  → divisi DIJEDA: nggak bikin konten/ide baru (yang sudah di-✅ tetap tayang sesuai jadwal)
//   ctl_quota_<brand>  = 1–7  → kuota Shorts per minggu (default BRANDS[brand].week; maks 1/hari jadi maks 7)
// Pagar yang membaca ini: shorts-bot.mjs new + antrean pengganti, shorts-topics.mjs (kuota), approval.mjs ideas,
// ask.mjs runRedo (About Esports), scripts/vps/esports-sesi.sh & daily.sh (`node scripts/owner-ctl.mjs paused`).
//   node scripts/owner-ctl.mjs show | paused [divisi] | pause <divisi> | resume <divisi> | quota <brand> <n>
import { fileURLToPath } from 'node:url';
import { BRANDS } from './brand.mjs';

export const DIVISIONS = { esports: 'About Esports', ...Object.fromEntries(Object.entries(BRANDS).map(([k, b]) => [k, b.name])) };
export const QUOTA_MIN = 1, QUOTA_MAX = 7;
const ready = (d) => { d.exec('CREATE TABLE IF NOT EXISTS flags (key TEXT PRIMARY KEY, value TEXT)'); return d; };
const getFlag = (d, k) => ready(d).prepare('SELECT value FROM flags WHERE key = ?').get(k)?.value ?? null;
const setFlag = (d, k, v) => (v == null
  ? ready(d).prepare('DELETE FROM flags WHERE key = ?').run(k)
  : ready(d).prepare('INSERT INTO flags (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').run(k, String(v)));
const bad = (msg) => Object.assign(new Error(msg), { code: 400 });

export const isPaused = (d, key) => { try { return getFlag(d, `ctl_pause_${key}`) === '1'; } catch { return false; } };
export function quotaOf(d, key) {
  const def = BRANDS[key]?.week ?? null;
  try { const v = Number(getFlag(d, `ctl_quota_${key}`)); return v >= QUOTA_MIN && v <= QUOTA_MAX ? v : def; } catch { return def; }
}
export const getCtl = (d) => ({
  pause: Object.fromEntries(Object.keys(DIVISIONS).map((k) => [k, isPaused(d, k)])),
  quota: Object.fromEntries(Object.keys(BRANDS).map((k) => [k, quotaOf(d, k)])),
  quotaDefault: Object.fromEntries(Object.entries(BRANDS).map(([k, b]) => [k, b.week])),
});

export function setPause(d, key, on) {
  if (!DIVISIONS[key]) throw bad(`divisi "${key}" nggak dikenal`);
  setFlag(d, `ctl_pause_${key}`, on ? '1' : null);
  return `${DIVISIONS[key]} ${on ? '⏸️ dijeda (nggak bikin konten baru)' : '▶️ jalan lagi'}`;
}
export function setQuota(d, key, n) {
  if (!BRANDS[key]) throw bad(`kuota cuma untuk divisi Shorts (${Object.keys(BRANDS).join('/')})`);
  n = Math.round(Number(n));
  if (!(n >= QUOTA_MIN && n <= QUOTA_MAX)) throw bad(`kuota ${QUOTA_MIN}–${QUOTA_MAX} per minggu (maks 1 Shorts/hari)`);
  setFlag(d, `ctl_quota_${key}`, n === BRANDS[key].week ? null : n);
  return `Kuota ${DIVISIONS[key]} jadi ${n} Shorts/minggu`;
}

// pengganti yang sudah menyerah (redo status failed, 4× gagal) → antre lagi dari nol
export function retryRedo(d, id) {
  const r = d.prepare('SELECT id, kind, ref, channel, status FROM redo WHERE id = ?').get(+id);
  if (!r) throw Object.assign(new Error(`antrean pengganti #${id} nggak ada`), { code: 404 });
  if (r.status !== 'failed') throw Object.assign(new Error(`pengganti #${r.ref} statusnya ${r.status}, bukan gagal`), { code: 409 });
  d.prepare("UPDATE redo SET status = 'open', tries = 0, pid = NULL, next_at = datetime('now'), updated_at = datetime('now') WHERE id = ?").run(r.id);
  const div = r.channel === 'esports' ? 'esports' : Object.keys(BRANDS).find((k) => BRANDS[k].channel === r.channel);
  return `🔄 Pengganti ${r.kind === 'ideas' ? 'ide' : 'konten'} #${r.ref} (${DIVISIONS[div] ?? r.channel}) dicoba lagi${div && isPaused(d, div) ? ' (divisinya lagi dijeda, jalan begitu dilanjut)' : ''}`;
}

const isMain = process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1];
if (isMain) {
  const { openDb } = await import('./db.mjs');
  const d = openDb();
  const [cmd, a, b] = process.argv.slice(2).filter((x) => !x.startsWith('--brand='));
  try {
    // paused tanpa argumen → daftar nama divisi yang dijeda (kosong = semua jalan); dengan argumen → exit 0 kalau dijeda
    if (cmd === 'paused') {
      if (a) process.exitCode = isPaused(d, a) ? 0 : 1;
      else console.log(Object.keys(DIVISIONS).filter((k) => isPaused(d, k)).map((k) => DIVISIONS[k]).join(', '));
    } else if (cmd === 'pause' || cmd === 'resume') console.log(setPause(d, a, cmd === 'pause'));
    else if (cmd === 'quota') console.log(setQuota(d, a, b));
    else if (cmd === 'show') console.log(JSON.stringify(getCtl(d)));
    else console.log('pakai: owner-ctl.mjs show | paused [divisi] | pause <divisi> | resume <divisi> | quota <brand> <n>');
  } catch (e) { console.error(e.message); process.exitCode = 2; } finally { d.close(); }
}
