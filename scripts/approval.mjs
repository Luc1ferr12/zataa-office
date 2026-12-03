#!/usr/bin/env node
// Approval konten lewat Telegram. Kirim langsung ke Bot API (file lokal), keputusan Owner ditampung n8n lalu ditarik ke sini.
//   node scripts/approval.mjs setup         cek bot + isi TELEGRAM_CHAT_ID otomatis (kirim /start ke bot dulu, sebelum workflow n8n aktif)
//   node scripts/approval.mjs submit <id>   kirim konten (media + caption + tombol) → status pending_approval
//   node scripts/approval.mjs poll          tarik keputusan dari n8n → approved / rejected / revision
//   node scripts/approval.mjs say "<teks>"  kirim pesan biasa ke Owner
process.removeAllListeners('warning');
import './net.mjs';   // timeout koneksi 2,5 dtk (Telegram dari VPS), lihat net.mjs
import { homeOf, botReady, sayVia } from './bots.mjs';
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { join, dirname, basename } from 'node:path';
import { fileURLToPath } from 'node:url';
import { openDb } from './db.mjs';
import { addRedo, countRedo, markRedo } from './redo.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const ENV_PATH = join(ROOT, '.env');
const out = (o) => console.log(typeof o === 'string' ? o : JSON.stringify(o));

export function loadEnv() {
  if (!existsSync(ENV_PATH)) return {};
  return Object.fromEntries(readFileSync(ENV_PATH, 'utf8').split(/\r?\n/).filter((l) => /^\s*[A-Z0-9_]+\s*=/.test(l))
    .map((l) => [l.slice(0, l.indexOf('=')).trim(), l.slice(l.indexOf('=') + 1).trim().replace(/^["']|["']$/g, '')]));
}
function setEnv(key, value) {
  let s = existsSync(ENV_PATH) ? readFileSync(ENV_PATH, 'utf8') : '';
  const re = new RegExp(`^${key}=.*$`, 'm');
  s = re.test(s) ? s.replace(re, `${key}=${value}`) : `${s.replace(/\s*$/, '\n')}${key}=${value}\n`;
  writeFileSync(ENV_PATH, s);
}
const env = { ...loadEnv(), ...process.env };
export { setEnv };

export async function db() {
  const d = openDb();
  try { d.exec('ALTER TABLE contents ADD COLUMN revisions INTEGER NOT NULL DEFAULT 0'); } catch { /* sudah ada */ }
  try { d.exec('ALTER TABLE contents ADD COLUMN tiktok_at TEXT'); } catch { /* sudah ada; jam tayang TikTok asli (socials.mjs) */ }
  d.exec(`CREATE TABLE IF NOT EXISTS boosts (
    id INTEGER PRIMARY KEY AUTOINCREMENT, content_id INTEGER NOT NULL, month TEXT NOT NULL, amount INTEGER NOT NULL, days INTEGER NOT NULL,
    score REAL, status TEXT NOT NULL DEFAULT 'proposed', -- proposed | approved | skipped | active | failed
    campaign_id TEXT, adset_id TEXT, ad_id TEXT, error TEXT,
    created_at TEXT DEFAULT (datetime('now')), updated_at TEXT DEFAULT (datetime('now')))`);
  // usulan lama yang content_id-nya keisi id media IG (bug dulu) → bikin "Value is too large" tiap baca
  d.exec('DELETE FROM boosts WHERE content_id > 9007199254740991');
  return d;
}

// ❌/✏️ Owner → pelajaran 1 baris di memori pegawai yang kena (muncul lagi di `office.mjs brief` besoknya)
export function lesson(d, agents, text) {
  const note = `[Owner] ${String(text).replace(/\s+/g, ' ').trim()}`.slice(0, 220);
  for (const a of agents) {
    d.prepare('INSERT INTO memories (agent_id, note) VALUES (?, ?)').run(a, note);
    d.prepare('DELETE FROM memories WHERE agent_id = ? AND id NOT IN (SELECT id FROM memories WHERE agent_id = ? ORDER BY id DESC LIMIT 30)').run(a, a);
  }
}
const contentLesson = (d, id, kind, note = '') => {
  const c = d.prepare('SELECT title, format, pillar, game FROM contents WHERE id = ?').get(id);
  if (!c) return;
  const what = `${c.format ?? 'konten'}${c.pillar ? `/${c.pillar}` : ''}${c.game ? `/${c.game}` : ''} "${String(c.title ?? '').slice(0, 60)}"`;
  if (kind === 'revision') lesson(d, ['copywriter', c.format === 'video' ? 'video' : 'designer', 'publisher'], `✏️ revisi ${what}: ${note}`);
  else lesson(d, ['dir', 'researcher'], `❌ ditolak ${what} — hindari angle/topik serupa`);
};

// ---------- Telegram Bot API
export async function tg(method, params = {}, files = {}) {
  if (!env.TELEGRAM_BOT_TOKEN) throw new Error('TELEGRAM_BOT_TOKEN belum diisi di .env');
  let body, headers = {};
  if (Object.keys(files).length) {
    body = new FormData();
    for (const [k, v] of Object.entries(params)) body.append(k, typeof v === 'object' ? JSON.stringify(v) : String(v));
    for (const [k, p] of Object.entries(files)) body.append(k, new Blob([await readFile(p)]), basename(p));
  } else {
    body = JSON.stringify(params);
    headers = { 'Content-Type': 'application/json' };
  }
  const r = await fetch(`https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/${method}`, { method: 'POST', body, headers });
  const j = await r.json();
  if (!j.ok) throw new Error(`Telegram ${method}: ${j.description}`);
  return j.result;
}
const esc = (s) => String(s ?? '').replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]);
// foto dari Owner (contoh desain) → simpan lokal di tmp/telegram/ supaya bisa dibaca Claude (Read bisa buka gambar)
export async function downloadPhotos(ids = []) {
  const { mkdir, writeFile } = await import('node:fs/promises');
  const dir = join(ROOT, 'tmp', 'telegram');
  await mkdir(dir, { recursive: true });
  const paths = [];
  for (const id of ids.slice(0, 4)) {
    try {
      const f = await tg('getFile', { file_id: id });
      const r = await fetch(`https://api.telegram.org/file/bot${env.TELEGRAM_BOT_TOKEN}/${f.file_path}`);
      if (!r.ok) continue;
      const name = `${Date.now()}-${basename(f.file_path)}`;
      await writeFile(join(dir, name), Buffer.from(await r.arrayBuffer()));
      paths.push(`tmp/telegram/${name}`);
    } catch { /* foto kedaluwarsa / gagal unduh → lewati */ }
  }
  return paths;
}
// teks tambahan untuk prompt Claude kalau Owner kirim gambar
export const photoNote = (paths) => (paths.length
  ? `
Owner juga kirim ${paths.length} gambar contoh/referensi: ${paths.join(', ')}. WAJIB buka tiap gambar dengan Read dan ikuti gaya/isi yang dimaksud Owner (warna, layout, tipografi, elemen), tetap pakai template & aturan konten.`
  : '');

export const say = (text) => tg('sendMessage', { chat_id: env.TELEGRAM_CHAT_ID, text, parse_mode: 'HTML', disable_web_page_preview: true });
// nama pegawai yang ngomong selalu di depan pesan, biar Owner tahu siapa yang bales: "<b>Vania</b>: ..."
export const NAMA = { dir: 'Andre', sec: 'Nabila', researcher: 'Salsa', copywriter: 'Tiara', designer: 'Vania', video: 'Dimas', publisher: 'Fikri', ads: 'Fahriah', analyst: 'Raka', price: 'Budi', ob: 'Mbak Sari',
  tdir: 'Mahendra', tresearch: 'Davina', ttech: 'Keira', trisk: 'Aryaputra', texec: 'Wiratama', teval: 'Jihan', treport: 'Selena',
  ydir: 'Bagas', yresearch: 'Nadhira', yscript: 'Laras', yvisual: 'Galih', yvideo: 'Yoga', ypublish: 'Kirana',
  sdir: 'Raditya', sresearch: 'Sekar', sscript: 'Dinda', svisual: 'Arga', svideo: 'Bima', spublish: 'Nayla',
  vdir: 'Reza', vresearch: 'Citra', vscript: 'Fajar', vvisual: 'Intan', vvideo: 'Kevin', vpublish: 'Putri',
  cdir: 'Hendra', cbrief: 'Maya', cedit: 'Rizky', ccopy: 'Wulan', cpublish: 'Tasya',
  bdir: 'Aurel', bresearch: 'Keisha', bscript: 'Naura', bvisual: 'Zahra', bvideo: 'Celine', bpublish: 'Alya' };
// tiap pegawai ngomong di bot kamarnya sendiri (scripts/bots.mjs): Nabila → bot keuangan, Bagas → bot Zaa History, dst. Bot kamarnya belum diisi di .env → jatuh ke bot kantor.
export const sayAs = async (agent, text) => {
  const html = `<b>${NAMA[agent] ?? agent}</b>: ${text}`;
  const home = homeOf(agent);
  if (home !== 'office' && botReady(home)) return sayVia(home, html);
  return say(html);
};

export const SLOT = { pagi: '10:00', siang: '12:00', sore: '16:00', malam: '19:00', petang: '21:00', kilat: 'langsung' }; // WIB; plan: siang (feed) & malam (video); ide briefing: pagi & petang (feed), sore (video)
const slotLabel = (c) => (c.slot === 'kilat' ? 'langsung tayang' : `${SLOT[c.slot] ?? '?'} WIB`);
// tujuan posting per format: video → IG Reels (+ TikTok private kalau sudah login), feed/carousel → IG Feed
const tiktokOn = () => !!loadEnv().TIKTOK_REFRESH_TOKEN;
// TikTok default manual: setelah IG tayang Fikri kirim file video + caption ke Telegram (publish.mjs sendTikTokManual); TIKTOK_MODE=auto = auto-post private
// ZERNIO_ESPORTS_API_KEY ada → TikTok otomatis Publik lewat Zernio (scripts/zernio.mjs), mengalahkan mode manual/private
const ttZernio = () => !!loadEnv().ZERNIO_ESPORTS_API_KEY;
const tiktokAuto = () => ttZernio() || (tiktokOn() && loadEnv().TIKTOK_MODE === 'auto');
// About Esports: video juga naik ke YouTube (Shorts) lewat login Zernio yang sama dengan TikTok-nya
// 23 Nov 2026 (Owner): IG About Esports nggak dipakai lagi → fokus TikTok + YouTube. Nyalain lagi: .env IG_ON=1
export const igOn = () => loadEnv().IG_ON === '1';
export const targets = (c) => (c.format === 'video'
  ? [...(igOn() ? ['ig'] : []), ...(tiktokAuto() ? ['tiktok'] : []), ...(ttZernio() ? ['youtube'] : [])]
  : igOn() ? ['ig'] : []);
export const targetLabel = (c) => {
  const t = targets(c);
  if (!t.length) return c.format === 'video' ? 'belum ada tujuan (isi ZERNIO_ESPORTS_API_KEY)' : 'TIDAK tayang (IG dimatikan, About Esports cuma video)';
  return t.map((x) => ({ ig: c.format === 'video' ? 'IG Reels' : 'IG Feed', tiktok: ttZernio() ? 'TikTok' : 'TikTok (private)', youtube: 'YouTube' }[x])).join(' + ') + (ttZernio() ? ' (publik)' : '');
};
const DAYS = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];

export async function submit(id, { note = '', strict = false } = {}) {
  const d = await db();
  const c = d.prepare('SELECT * FROM contents WHERE id = ?').get(id);
  if (!c) throw new Error(`konten ${id} tidak ada`);
  if (!c.asset_path) throw new Error(`konten ${id} belum dirender (node scripts/render.mjs ${id})`);
  // QA otomatis Fikri (scripts/qa.mjs): dari CLI sesi kerja = wajib lolos (kecuali --force); kiriman otomatis watcher tetap jalan, temuannya ditampilkan ke Owner
  const { qa } = await import('./qa.mjs');
  const check = ['youtube', 'story', 'marvel', 'cowo'].includes(c.channel) ? { errors: [], warnings: [] } : await qa(c);
  if (strict && check.errors.length) throw new Error(`QA Fikri belum lolos #${id}: ${check.errors.join(' · ')} (benerin dulu, atau --force kalau Owner yang minta)`);
  const qaNote = [...check.errors, ...check.warnings];
  // konten dari sesi riset yang sudah di-ACC Owner (contents.auto): QA bersih → langsung 'approved' (tayang otomatis), Owner cuma dikabari. QA bermasalah → tetap minta ✅ Owner.
  const auto = !!c.auto && !check.errors.length; // kolom contents.auto diisi `office.mjs content new '{...,"auto":1}'`
  const A = JSON.parse(c.asset_path);
  const abs = (p) => join(ROOT, p);
  const rev = c.revisions ? ` · revisi ke-${c.revisions}` : '';
  const hari = DAYS[new Date(`${c.day}T00:00:00Z`).getUTCDay()];
  const head = `<b>#${c.id}</b> · ${hari} ${c.day.slice(8)}/${c.day.slice(5, 7)} · ${c.slot} (${slotLabel(c)}) · ${c.format}${rev}`;
  const chat = env.TELEGRAM_CHAT_ID;
  if (!chat) throw new Error('TELEGRAM_CHAT_ID belum diisi (jalankan: node scripts/approval.mjs setup)');

  // 1) media: versi IG (4:5) atau video
  if (A.video) {
    await tg('sendVideo', { chat_id: chat, caption: head, parse_mode: 'HTML', supports_streaming: true, width: 1080, height: 1920 }, { video: abs(A.video), ...(A.cover ? { thumbnail: abs(A.cover) } : {}) });
  } else if ((A.feed ?? []).length > 1) {
    const files = Object.fromEntries(A.feed.slice(0, 10).map((p, i) => [`f${i}`, abs(p)]));
    const media = A.feed.slice(0, 10).map((_, i) => ({ type: 'photo', media: `attach://f${i}`, ...(i === 0 ? { caption: head, parse_mode: 'HTML' } : {}) }));
    await tg('sendMediaGroup', { chat_id: chat, media }, files);
  } else {
    await tg('sendPhoto', { chat_id: chat, caption: head, parse_mode: 'HTML' }, { photo: abs(A.feed[0]) });
  }
  // 2) detail + tombol
  const lines = [
    head, `<b>${esc(c.title)}</b>`, auto ? `🚀 <b>Langsung tayang</b> di ${targetLabel(c)} (riset sudah di-ACC Bos, QA Fikri lolos)` : `📍 Tayang di: ${targetLabel(c)} · ${slotLabel(c)} (otomatis setelah Approve)`, '',
    note ? `🔁 <i>${esc(note)}</i>\n` : '',
    qaNote.length ? `🔎 <b>QA Fikri:</b> ${esc(qaNote.join(' · '))}\n` : '',
    // permintaan Owner: app TikTok sendiri belum diaudit → akun harus Private dulu sebelum Approve (tidak perlu kalau lewat Zernio)
    targets(c).includes('tiktok') && !ttZernio() ? '⚠️ <b>Ingat Bos:</b> set akun TikTok ke <b>Private</b> dulu sebelum Approve (Pengaturan → Privasi → Akun privat), kalau nggak upload TikTok-nya gagal.\n' : '',
    `<b>Caption:</b>\n${esc(c.caption ?? '-')}`,
    c.hashtags ? `\n${esc(c.hashtags)}` : '',
    c.sources ? `\n<b>Sumber:</b> ${esc(c.sources)}` : '',
    '', auto ? 'Kalau ada yang salah, kabari di chat ini — nanti dibenerin / dihapus manual.' : 'Balas pesan ini atau tekan ✏️ Revisi lalu ketik catatannya.',
  ].filter((l) => l !== '');
  let text = lines.join('\n');
  if (text.length > 4000) text = `${text.slice(0, 3990)}…`;
  await tg('sendMessage', {
    chat_id: chat, text, parse_mode: 'HTML', disable_web_page_preview: true,
    ...(auto ? {} : { reply_markup: { inline_keyboard: [[{ text: '✅ Approve', callback_data: `ok:${c.id}` }, { text: '✏️ Revisi', callback_data: `rev:${c.id}` }, { text: '❌ Tolak', callback_data: `no:${c.id}` }]] } }),
  });
  const st = auto ? 'approved' : 'pending_approval';
  d.prepare("UPDATE contents SET status = ?, updated_at = datetime('now') WHERE id = ?").run(st, c.id);
  d.prepare('INSERT INTO activity (agent_id, message) VALUES (?, ?)').run('publisher', auto ? `#${c.id} lolos QA & langsung dijadwalkan tayang (riset di-ACC Owner)` : `Kirim #${c.id} ke Owner buat approval${rev}`);
  return { ok: true, id: c.id, status: st };
}

// ---------- plan mingguan (Senin) → ✅ / ✏️ Owner
const DAY_SHORT = ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'];
export async function submitPlan() {
  const d = await db();
  const c = d.prepare('SELECT * FROM campaigns ORDER BY week_start DESC LIMIT 1').get();
  if (!c) throw new Error('belum ada campaign minggu ini');
  const rows = d.prepare("SELECT day, slot, format, game, pillar, title FROM contents WHERE campaign_id = ? ORDER BY day, CASE slot WHEN 'pagi' THEN 0 WHEN 'siang' THEN 1 WHEN 'sore' THEN 2 WHEN 'malam' THEN 3 ELSE 4 END").all(c.id);
  const byDay = {};
  for (const r of rows) (byDay[r.day] ??= []).push(r);
  const lines = Object.entries(byDay).map(([day, items]) => `<b>${DAY_SHORT[new Date(`${day}T00:00:00Z`).getUTCDay()]} ${day.slice(8)}/${day.slice(5, 7)}</b>\n${items
    .map((r) => `• ${r.slot} · ${r.format === 'video' ? '🎬' : '🖼️'} ${esc(r.game ?? '')} ${esc(r.pillar ?? '')}: ${esc(r.title)}`).join('\n')}`);
  let text = [`🗓️ <b>PLAN MINGGU ${c.week_start}</b> (Plan C${c.id}) dari Andre`, `Tema: <b>${esc(c.theme)}</b>`, c.goals ? `Target: ${esc(c.goals)}` : '', '', ...lines, '',
    'Tekan ✅ buat mulai produksi, atau ✏️ Revisi lalu ketik catatannya (boleh reply pesan ini).'].filter((l) => l !== '').join('\n');
  if (text.length > 4000) text = `${text.slice(0, 3990)}…`;
  await tg('sendMessage', {
    chat_id: env.TELEGRAM_CHAT_ID, text, parse_mode: 'HTML',
    reply_markup: { inline_keyboard: [[{ text: '✅ Approve plan', callback_data: `plan:${c.id}` }, { text: '✏️ Revisi plan', callback_data: `planrev:${c.id}` }]] },
  });
  d.prepare("UPDATE campaigns SET status = 'pending' WHERE id = ?").run(c.id);
  d.prepare('INSERT INTO activity (agent_id, message) VALUES (?, ?)').run('dir', `Kirim plan minggu ${c.week_start} ke Owner (${rows.length} konten)`);
  return { ok: true, campaign: c.id, contents: rows.length };
}

// ---------- ide briefing pagi (Selasa–Minggu): 3 ide pilihan Andre (2 feed + 1 video) → Owner ✅ sebagian/semua atau ❌ semua (→ ronde ide baru)
// slot ide: feed pertama pagi 10:00, video sore 16:00, feed kedua petang 21:00 WIB (konten plan: feed siang 12:00, video malam 19:00)
export const ideaSlots = (ideas) => { let f = 0; return ideas.map((x) => (x.sesi ? 'kilat' : x.format === 'video' ? 'sore' : f++ === 0 ? 'pagi' : 'petang')); }; // ide dari sesi riset (22 Nov 2026) = langsung tayang begitu jadi
const SESI = { pagi: '🌅 pagi', siang: '☀️ siang', sore: '🌇 sore', malam: '🌙 malam' };
export async function submitIdeas() {
  const d = await db();
  const { isPaused } = await import('./owner-ctl.mjs');
  if (isPaused(d, 'esports')) throw new Error('About Esports lagi DIJEDA Owner (tombol di web): jangan kirim ide baru sampai dilanjut');
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Makassar' }).format(new Date());
  // ronde terbaru saja: ide ronde sebelumnya yang ditolak sudah berstatus skipped
  const ideas = d.prepare("SELECT * FROM ideas WHERE day = ? AND chosen = 1 AND status = 'pitched' ORDER BY format = 'video', id LIMIT 3").all(today);
  if (!ideas.length) throw new Error('belum ada ide yang dipilih ronde ini (office.mjs idea pick <id1> <id2> <id3>)');
  const round = Math.ceil(d.prepare('SELECT COUNT(*) n FROM ideas WHERE day = ? AND chosen = 1').get(today).n / 3); // tiap ronde Andre pilih 3
  const slots = ideaSlots(ideas);
  const sesi = ideas.every((x) => x.sesi) ? ideas[0].sesi : null; // sesi riset About Esports: berita hangat → ✅ → dibuat → LANGSUNG tayang (tanpa approval kedua)
  const text = sesi
    ? [`🔎 <b>Riset sesi ${SESI[sesi] ?? sesi}</b> · berita hangat dari Salsa, dipilih Andre`, '',
      ...ideas.map((x, i) => `<b>${i + 1}.</b> ${x.format === 'video' ? '🎬 video' : '🖼️ feed'} · ${esc(x.game ?? '')}\n<b>${esc(x.title)}</b>\n${esc(x.concept ?? '')}${x.sources ? `\n🔗 ${esc(String(x.sources).split(/\s+/).slice(0, 3).join(' '))}` : ''}`), '',
      'Tekan ✅ yang mau dibikin → tim langsung bikin & <b>otomatis tayang</b> begitu jadi (QA Fikri tetap jalan, kalau ada temuan masalah balik ke Bos dulu). ❌ Tolak semua = tunggu sesi riset berikutnya.'].join('\n')
    : [`💡 <b>Ide konten tambahan hari ini</b>${round > 1 ? ` (ronde ${round}, ide baru)` : ''} · dipilih Andre`, '',
    ...ideas.map((x, i) => `<b>Ide ${i + 1}</b> · ${x.format === 'video' ? '🎬 video' : '🖼️ feed'} · dari ${NAMA[x.agent_id] ?? x.agent_id} · tayang ${SLOT[slots[i]]} WIB\n<b>${esc(x.title)}</b>\n${esc(x.concept ?? '')}`), '',
    'Pilih yang mau dibikin (boleh 1, 2, atau semua). ❌ Tolak semua = tim cari ide baru & Andre kirim lagi.'].join('\n');
  const ids = ideas.map((x) => x.id);
  const n = (i) => i + 1;
  const kb = [ids.map((id, i) => ({ text: `✅ Ide ${n(i)}`, callback_data: `idea:${id}` }))];
  if (ids.length === 3) kb.push([[0, 1], [0, 2], [1, 2]].map(([a, b]) => ({ text: `✅ ${n(a)}+${n(b)}`, callback_data: `ideas:${ids[a]}-${ids[b]}` })));
  kb.push([...(ids.length > 1 ? [{ text: '✅ Semua', callback_data: `ideas:${ids.join('-')}` }] : []), { text: '❌ Tolak semua', callback_data: `ideaskip:${ids[0]}` }]);
  await tg('sendMessage', { chat_id: env.TELEGRAM_CHAT_ID, text, parse_mode: 'HTML', reply_markup: { inline_keyboard: kb } });
  ideas.forEach((x, i) => d.prepare("UPDATE ideas SET status = 'proposed', slot = ? WHERE id = ?").run(slots[i], x.id));
  markRedo(d, 'ideas', ids[0]);
  d.prepare('INSERT INTO activity (agent_id, message) VALUES (?, ?)').run('dir', `Kirim ${ideas.length} ide briefing ke Owner${round > 1 ? ` (ronde ${round})` : ''}`);
  return { ok: true, ideas: ids, round };
}

// tarik keputusan Owner (antrian dengan nomor urut; ack = nomor terakhir yang sudah diproses)
// sejak 16 Nov 2026: langsung dari bot kantor di watcher (scripts/office-bot.mjs, OFFICE_BOT_DIRECT=1); n8n cuma cadangan lama
export async function poll() {
  const ob = await import('./office-bot.mjs');
  const direct = ob.directOn();
  if (!direct && !env.N8N_DECISIONS_URL) throw new Error('N8N_DECISIONS_URL belum diisi di .env');
  const ack = direct ? 0 : +(loadEnv().N8N_ACK ?? 0);
  const fresh = direct ? ob.pending() : await pollN8n(ack);
  if (!fresh.length) return [];
  return applyDecisions(fresh, (seq) => (direct ? ob.ackTo(seq) : setEnv('N8N_ACK', seq)));
}
async function pollN8n(ack) {
  const r = await fetch(`${env.N8N_DECISIONS_URL}?ack=${ack}`, { headers: { 'x-zataa-key': env.N8N_KEY ?? '' } });
  // n8n di balik Cloudflare: kalau down balasannya halaman HTML utuh → cukup judulnya, jangan banjiri log
  if (!r.ok) {
    const t = await r.text();
    const why = t.match(/<title>([^<]*)<\/title>/i)?.[1] ?? t.replace(/<[^>]+>/g, ' ');
    throw new Error(`n8n ${r.status} ${why.replace(/\s+/g, ' ').trim().slice(0, 100)}`);
  }
  const { decisions = [] } = await r.json();
  return decisions.filter((x) => x.seq > ack);
}
const MAX_IDEA_REDO = 2; // per sesi riset: berita pertama + 2 ronde pengganti
const witaDay = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Makassar' }).format(new Date());
async function applyDecisions(fresh, setAck) {
  const d = await db();
  const log = (m) => d.prepare('INSERT INTO activity (agent_id, message) VALUES (?, ?)').run('owner', m);
  for (const x of fresh) {
    // tombol usulan boost dari Fahriah (id = nomor boost, bukan konten) → dieksekusi scripts/boost.mjs
    if (x.action === 'chat') { log(`Chat: ${x.note}`); continue; } // dikerjakan watcher (scripts/ask.mjs)
    if (x.action === 'plan_approve') { d.prepare("UPDATE campaigns SET status = 'approved' WHERE id = ?").run(x.id); log(`Approve plan mingguan ✅`); continue; }
    if (x.action === 'plan_revision') { d.prepare("UPDATE campaigns SET status = 'revision' WHERE id = ?").run(x.id); log(`Minta revisi plan: ${x.note}`); lesson(d, ['dir'], `✏️ revisi plan mingguan: ${x.note}`); continue; }
    if (x.action === 'idea_approve') {
      const ids = String(x.note || x.id).split(',').map(Number).filter(Boolean);
      for (const id of ids) d.prepare("UPDATE ideas SET status = 'approved' WHERE id = ?").run(id);
      d.prepare(`UPDATE ideas SET status = 'skipped' WHERE status = 'proposed' AND day = (SELECT day FROM ideas WHERE id = ?) AND COALESCE(sesi, '') = COALESCE((SELECT sesi FROM ideas WHERE id = ?), '')`).run(ids[0] ?? 0, ids[0] ?? 0);
      log(`Approve ${ids.length} ide konten tambahan 💡`); continue;
    }
    if (x.action === 'idea_skip') {
      const no = d.prepare("SELECT title FROM ideas WHERE status = 'proposed' AND day = (SELECT day FROM ideas WHERE id = ?) AND COALESCE(sesi, '') = COALESCE((SELECT sesi FROM ideas WHERE id = ?), '')").all(x.id, x.id).map((r) => r.title);
      d.prepare("UPDATE ideas SET status = 'skipped' WHERE status = 'proposed' AND day = (SELECT day FROM ideas WHERE id = ?) AND COALESCE(sesi, '') = COALESCE((SELECT sesi FROM ideas WHERE id = ?), '')").run(x.id, x.id);
      if (no.length) lesson(d, ['dir'], `❌ semua ide ditolak: ${no.join(' | ')}`);
      const s = d.prepare('SELECT day, sesi FROM ideas WHERE id = ?').get(x.id);
      // sesi riset HARI INI ditolak → cari berita lain, maks MAX_IDEA_REDO kali per sesi
      if (s?.sesi && s.day === witaDay() && countRedo(d, 'ideas', `${s.day}:${s.sesi}`) < MAX_IDEA_REDO) addRedo(d, 'ideas', x.id, 'esports', `${s.day}:${s.sesi}`);
      log('Skip ide tambahan hari ini'); continue;
    }
    if (x.action === 'price_promo') { log('Minta konten promo dari perubahan harga 💰'); continue; }
    if (x.action === 'boost' || x.action === 'boost_skip') {
      const st = x.action === 'boost' ? 'approved' : 'skipped';
      d.prepare("UPDATE boosts SET status = ?, updated_at = datetime('now') WHERE id = ? AND status = 'proposed'").run(st, x.id);
      log(x.action === 'boost' ? `Setujui boost B${x.id} 💸` : `Lewati boost B${x.id}`);
      continue;
    }
    if (x.action === 'approve') { d.prepare("UPDATE contents SET status = 'approved', updated_at = datetime('now') WHERE id = ?").run(x.id); log(`Approve konten #${x.id} ✅`); }
    else if (x.action === 'reject') {
      const was = d.prepare('SELECT status FROM contents WHERE id = ?').get(x.id)?.status;
      d.prepare("UPDATE contents SET status = 'rejected', updated_at = datetime('now') WHERE id = ?").run(x.id); log(`Tolak konten #${x.id}`); contentLesson(d, x.id, 'reject');
      // tombol ❌ di pesan lama (sudah ditolak / tayang) nggak boleh memicu pengganti
      if (['draft', 'revision', 'pending_approval', 'approved', 'scheduled', 'publish_failed'].includes(was)) addRedo(d, 'content', x.id, 'esports');
    }
    else if (x.action === 'revision') {
      d.prepare("UPDATE contents SET status = 'revision', owner_note = ?, revisions = revisions + 1, updated_at = datetime('now') WHERE id = ?").run(x.note, x.id);
      log(`Minta revisi #${x.id}: ${x.note}`);
      contentLesson(d, x.id, 'revision', x.note);
    }
  }
  setAck(Math.max(...fresh.map((x) => x.seq)));
  return fresh;
}

// cek token, ambil chat id dari pesan /start terakhir
async function setup() {
  const me = await tg('getMe');
  out(`bot: @${me.username}`);
  if (!env.N8N_KEY) { setEnv('N8N_KEY', [...crypto.getRandomValues(new Uint8Array(24))].map((b) => b.toString(16).padStart(2, '0')).join('')); out('N8N_KEY dibuat di .env'); }
  try {
    const ups = await tg('getUpdates', { timeout: 0 });
    const m = [...ups].reverse().find((u) => u.message?.chat?.type === 'private')?.message;
    if (m) { setEnv('TELEGRAM_CHAT_ID', m.chat.id); out(`chat id ${m.chat.id} (${m.chat.first_name ?? ''}) disimpan ke .env`); env.TELEGRAM_CHAT_ID = String(m.chat.id); await say('🟣 Bot Zaa Office tersambung. Konten yang siap bakal dikirim ke sini buat di-approve.'); }
    else out(`belum ada pesan. Buka t.me/${me.username}, kirim /start, lalu jalankan setup lagi.`);
  } catch (e) { out(`getUpdates gagal (${e.message}). Kalau workflow n8n sudah aktif, kirim pesan apa saja ke bot: bot membalas dengan chat id kamu.`); }
}

const isMain = process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1];
// CLI di async IIFE (bukan top-level await): submit → import qa.mjs/price.mjs yang balik import modul ini; kalau modul ini masih nunggu TLA, siklusnya deadlock
if (isMain) (async () => {
  const [cmd, a] = process.argv.slice(2);
  try {
    if (cmd === 'setup') await setup();
    else if (cmd === 'submit') out(await submit(+a, { strict: !process.argv.includes('--force') }));
    else if (cmd === 'plan') out(await submitPlan());
    else if (cmd === 'ideas') out(await submitIdeas());
    else if (cmd === 'poll') out({ decisions: await poll() });
    else if (cmd === 'say') { await say(esc(a)); out('ok'); }
    else out('pakai: approval.mjs setup | submit <id> | plan | ideas | poll | say "<teks>"');
  } catch (e) { out(`gagal: ${e.message}`); process.exit(1); }
})();
