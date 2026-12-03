#!/usr/bin/env node
// Divisi Shorts, dua brand dengan kode yang sama (scripts/brand.mjs, pilih --brand=history|story, default history):
//   Zaa History: bot @zataashortbot, DB channel 'youtube', tim Bagas dkk · Zaa Story: bot @zataastorybot, DB channel 'story', tim Raditya dkk (+ TikTok).
// Bot History jalan di dalam watcher, bot Story = proses anak watcher (shorts-bot.mjs bot --brand=story); cuma nerima pesan & tombol dari SHORTS_OWNER_ID.
// Alur: new (sesi harian) → antre render laptop (_laptop 1, scripts/shorts-laptop.mjs, OmniVoice) → submit (Kirana kirim video + ✅/✏️/❌)
//       → ✅ → tunggu jam tayang (_jam) → upload YouTube Publik lewat Zernio (scripts/zernio.mjs) → 'posted'. Sejak 21 Nov 2026 YouTube CUMA lewat Zernio (tanpa OAuth Google); key Zernio brand kosong = upload gagal. Status lama 'uploaded' → Owner tekan
//       "Sudah Publik" → 'posted'. Shorts belum dianggap tayang sebelum Owner konfirmasi.
//   node scripts/shorts-bot.mjs new <file.json>       {topic_id (bank topik, approved), title, caption, hashtags, sources?, day?, jam? (HH:MM WIB), test?, synthetic?, tags?, spec:{voice, mood, scenes[]}}  (adegan = {img, vo, sub} ATAU gaya klip {vo, hl?, clips:[{find, note, n?} | {src, ss, x?}]}, lihat shorts-clip.mjs)
//   node scripts/shorts-bot.mjs get <id> | set <id> <json|file> (+ jam) | list [tgl_senin]
//   node scripts/shorts-bot.mjs queue <id>            antre render ulang di laptop
//   node scripts/shorts-bot.mjs submit <id>           kirim ke Owner (dipanggil laptop setelah render)
//   node scripts/shorts-bot.mjs upload <id>           upload manual sekarang (Owner sudah ✅; normalnya otomatis di jam tayang)
//   ❌ Tolak → Claude CLI bikin Shorts pengganti (topik lain, hari & jam sama); antrean di tabel redo, tahan restart
//   node scripts/shorts-bot.mjs ganti <id>            minta (ulang) pengganti untuk Shorts yang ditolak
//   node scripts/shorts-bot.mjs say <agent> "<teks>"  pesan dari pegawai YouTube
//   node scripts/shorts-bot.mjs usul <file.json>      manajer kirim 3 usulan pertumbuhan ke Owner (✅/❌, scripts/growth.mjs)
//   node scripts/shorts-bot.mjs tiktok <id>           cross-post ke TikTok brand ini sekarang (Story: otomatis setelah tayang YouTube)
//   node scripts/shorts-bot.mjs bot                   jalankan bot Telegram brand ini (dipakai watcher untuk --brand=story)
//   Semua perintah: tambah --brand=story untuk Zaa Story.
//   node scripts/shorts-bot.mjs report [--dry]        laporan harian sekarang (otomatis tiap 19:00 WITA; --dry = cetak saja, tidak dikirim)
//   node scripts/shorts-bot.mjs weekly [--dry]        laporan mingguan sekarang (otomatis Minggu 19:30 WITA)
//   .env: SHORTS_OWNER_ID + per brand: History SHORTS_BOT_TOKEN / ZERNIO_HISTORY_API_KEY · Story STORY_BOT_TOKEN / ZERNIO_STORY_API_KEY
process.removeAllListeners('warning');
import './net.mjs';   // timeout koneksi 2,5 dtk (Telegram dari VPS), lihat net.mjs
import { join, dirname, basename } from 'node:path';
import { fileURLToPath } from 'node:url';
import { openDb } from './db.mjs';
import { readFileSync, writeFileSync, existsSync, mkdirSync, unlinkSync, statSync, readdirSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { execFile } from 'node:child_process';
import ffmpegPath from 'ffmpeg-static';
import { loadEnv, NAMA, lesson } from './approval.mjs';
import { zernioOn, tiktokOn, tiktokEnv, youtubeUpload, tiktokPost, api as zernioApi } from './zernio.mjs';
import { tdb, getTopic, checkQuota, syncTopic, weekStats, WEEK_TOTAL, CORE, CORE_MIN, PILLARS } from './shorts-topics.mjs';
import { B, cliArgs } from './brand.mjs';
import { claude, formatReply, ESCALATE, isStatusQuestion } from './ask.mjs';
import { haiku, OFFICE, ANSWER_ANY } from './haiku.mjs';
import { annotate } from './learn-core.mjs';
import * as growth from './growth.mjs';
import { check as filmCheck, filmHash, styleFor } from './film.mjs';
import { addressedAgent, redirectText } from './bots.mjs';
import { digest } from './media.mjs';
import { wita } from '../docs/js/schedule.js';
import { isPaused } from './owner-ctl.mjs';
import { REDO_ENV, addRedo, getRedo, dueRedo, claimRedo, markRedo, redoResult, doneRedo, failRedo } from './redo.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const STATE = join(ROOT, B.state);
const CH = B.channel, T = B.team;           // channel DB & id pegawai brand ini
const BR = `--brand=${B.key}`;              // ikut diteruskan ke perintah anak (prompt Claude)
const OWN = Object.keys(PILLARS).filter((k) => PILLARS[k].brand === B.key).map((k) => `'${k}'`).join(', ');
const DAYS = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];
const SLOT_WIB = '18:00'; // default; jam tayang per Shorts (hasil riset harian Kirana) di data_json._jam
const jamOf = (c) => { try { return JSON.parse(c.data_json ?? '{}')._jam ?? SLOT_WIB; } catch { return SLOT_WIB; } };
// visibilitas pilihan Owner (data_json._privacy). Sebelum project API lolos audit YouTube semua upload tetap terkunci Private;
// setelah lolos, set YT_AUDITED=1 di .env → default Publik.
const PRIV = { public: 'Publik', unlisted: 'Unlisted', private: 'Private' };
const privOf = (c) => { try { const p = JSON.parse(c.data_json ?? '{}')._privacy; if (PRIV[p]) return p; } catch { /* default */ } return loadEnv().YT_AUDITED === '1' ? 'public' : 'private'; };
const JAM = /^([01]\d|2[0-3]):[0-5]\d$/;
const esc = (s) => String(s ?? '').replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]);
const out = (o) => console.log(typeof o === 'string' ? o : JSON.stringify(o));
const state = () => { try { return JSON.parse(readFileSync(STATE, 'utf8')); } catch { return {}; } };
const saveState = (s) => { mkdirSync(dirname(STATE), { recursive: true }); writeFileSync(STATE, JSON.stringify(s)); };
const patchState = (fn) => { const s = state(); fn(s); saveState(s); };

export async function db() {
  const d = openDb();
  for (const col of ['channel TEXT', 'youtube_id TEXT', 'revisions INTEGER NOT NULL DEFAULT 0']) {
    try { d.exec(`ALTER TABLE contents ADD COLUMN ${col}`); } catch { /* sudah ada */ }
  }
  return d;
}
const act = (d, agent, msg) => { try { d.prepare('INSERT INTO activity (agent_id, message) VALUES (?, ?)').run(agent, msg); } catch { /* pegawai belum ada di DB lama */ } };
const getShort = (d, id) => d.prepare(`SELECT * FROM contents WHERE id = ? AND channel = '${CH}'`).get(id);
const dataOf = (c) => { try { return JSON.parse(c.data_json ?? '{}'); } catch { return {}; } };

// ---------- Telegram (bot brand ini: B.bot)
async function api(method, params = {}, files = {}) {
  const token = loadEnv()[B.tokenEnv];
  if (!token) throw new Error(`${B.tokenEnv} kosong di .env`);
  let body, headers = {};
  if (Object.keys(files).length) {
    body = new FormData();
    for (const [k, v] of Object.entries(params)) body.append(k, typeof v === 'object' ? JSON.stringify(v) : String(v));
    for (const [k, p] of Object.entries(files)) body.append(k, new Blob([await readFile(p)]), basename(p));
  } else {
    body = JSON.stringify(params);
    headers = { 'Content-Type': 'application/json' };
  }
  const r = await fetch(`https://api.telegram.org/bot${token}/${method}`, { method: 'POST', body, headers });
  const j = await r.json();
  if (!j.ok) throw new Error(`Telegram ${method}: ${j.description}`);
  return j.result;
}
const owner = () => loadEnv().SHORTS_OWNER_ID;
const send = (text, extra = {}) => api('sendMessage', { chat_id: owner(), text, parse_mode: 'HTML', disable_web_page_preview: true, ...extra });
// nama pegawai YouTube selalu di depan: "<b>Kirana</b>: ..."
export const sayAs = (agent, text, extra) => send(`<b>${NAMA[agent] ?? agent}</b>: ${text}`, extra);

// ---------- konten Shorts
const head = (c) => {
  const hari = DAYS[new Date(`${c.day}T00:00:00Z`).getUTCDay()];
  return `🎬 <b>Shorts #${c.id}</b> · ${hari} ${c.day.slice(8)}/${c.day.slice(5, 7)} · ${jamOf(c)} WIB${c.revisions ? ` · revisi ke-${c.revisions}` : ''}`;
};
const description = (c) => [c.caption, c.hashtags].filter(Boolean).join('\n\n');

export async function newShort(p) {
  if (!p.test && isPaused(await db(), B.key)) throw new Error(`${B.name} lagi DIJEDA Owner (tombol di web). Jangan bikin Shorts baru sampai dilanjut (node scripts/owner-ctl.mjs paused)`);
  // 23 Nov 2026: video = film lemo-opuscar → spec { film: "films/<slug>" } (proyek dicek film.mjs check; adegan untuk loop belajar diambil dari lines.json)
  if (p.spec?.film) {
    const c = filmCheck(p.spec.film);
    if (!c.ok) throw new Error(`film belum lengkap: ${c.errors.join('; ')}`);
    const lines = JSON.parse(readFileSync(join(ROOT, p.spec.film, 'lines.json'), 'utf8')).items;
    p.spec = { ...p.spec, scenes: lines.map((it) => ({ vo: it.text })) };
  }
  // pagar (Owner 23 Nov 2026): semua divisi wajib film lemo-opuscar; format lama hanya lewat "legacy":true (antrean/revisi lama)
  if (!p.spec?.film && !p.legacy) throw new Error('video wajib film lemo-opuscar: pakai "spec":{"film":"films/<slug>"} (node scripts/film.mjs new <slug> --brand=... --pillar=..., SOP office/film.md). Format lama hanya untuk antrean lama dengan "legacy":true');
  if (!p.title || !p.spec?.scenes?.length) throw new Error('butuh title + spec.scenes (atau spec.film)');
  if (p.jam && !JAM.test(p.jam)) throw new Error('jam harus HH:MM (WIB)');
  // dua gaya adegan: gambar (img + vo + sub) atau klip film (clips[{src, ss, x?}] + vo, gaya Marvel Talk → shorts-clip.mjs); tidak boleh campur
  const isClip = (s) => Array.isArray(s.clips);
  if (new Set(p.spec.scenes.map(isClip)).size > 1) throw new Error('adegan gambar dan adegan klip tidak boleh dicampur dalam satu video');
  for (const s of p.spec.film ? [] : p.spec.scenes) {
    if (!s.vo) throw new Error('tiap adegan butuh vo');
    if (isClip(s) ? !s.clips.length || s.clips.some((c) => !((c.src && typeof c.ss === 'number') || c.find || c.yt)) : !s.img || !s.sub) throw new Error(isClip(s) ? 'tiap klip butuh find (kata cari) + note, atau yt (id video), atau src + ss' : 'tiap adegan butuh img, vo, sub');
  }
  const missing = p.spec.film ? [] : p.spec.scenes.flatMap((s) => (isClip(s) ? s.clips.map((c) => c.src).filter(Boolean) : [s.img])).filter((f) => !existsSync(join(ROOT, f)));
  if (missing.length) throw new Error(`file tidak ada (path relatif dari root repo): ${missing.join(', ')}`);
  const d = await db();
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Makassar' }).format(new Date());
  const day = p.day ?? today;
  // tiap Shorts wajib dari bank topik (status approved) + lolos kuota mingguan brand (B.week, ≥B.coreMin pilar inti)
  let topic = null;
  if (!p.test) {
    if (!p.topic_id) throw new Error('butuh topic_id dari bank topik (node scripts/shorts-topics.mjs next)');
    topic = getTopic(await tdb(), p.topic_id);
    if (!topic) throw new Error(`topik ${p.topic_id} tidak ada di bank`);
    if (topic.status !== 'approved') throw new Error(`topik ${p.topic_id} statusnya ${topic.status}, harus approved dulu`);
    checkQuota(d, day, topic.pillar);
    // 2 Des 2026: gaya film wajib cocok sama pilar topik (Owner 23 Nov: 3 gaya per divisi sesuai tema). Sebelumnya sesi lupa --pillar →
    // History cuma woodcut, Marvel cuma pop-art, Cowo cuma brick-toy. Sengaja beda (Owner minta / tema lebih cocok) → film.json "style_reason".
    if (p.spec?.film) {
      const meta = JSON.parse(readFileSync(join(ROOT, p.spec.film, 'film.json'), 'utf8'));
      const want = styleFor(B.key, topic.pillar);
      if (want && meta.style !== want && !meta.style_reason) throw new Error(`gaya film "${meta.style}" nggak cocok pilar ${topic.pillar} (harusnya "${want}", office/film.md). Bikin ulang pakai node scripts/film.mjs new <slug> ${BR} --pillar=${topic.pillar}, atau kalau memang sengaja isi "style_reason": "<alasan>" di ${p.spec.film}/film.json`);
    }
  }
  const usulan = p.usulan != null && !p.test ? growth.checkTag(d, B.key, p.usulan) : null; // video yang menjalankan usulan manajer (growth.mjs)
  // Fase 1/2/4 (learn-core.mjs): eksperimen mingguan memasang varian (suara/kecepatan/mood/jam), gerak visual diacak, atribut video dicatat buat dianalisis
  const ann = annotate(d, B.key, p, day);
  const data = { tag: B.tag, ...ann.spec, ...(p.tags ? { tags: p.tags } : {}), ...(p.synthetic ? { synthetic: true } : {}), ...(p.test ? { _test: 1 } : {}), ...(ann.jam ? { _jam: ann.jam } : {}), ...(topic ? { _topic: topic.topic_id } : {}), ...(usulan ? { _usulan: usulan } : {}), ...ann.meta, _laptop: 1 };
  const r = d.prepare("INSERT INTO contents (channel, day, slot, format, game, pillar, title, data_json, caption, hashtags, sources, template) VALUES (?, ?, 'shorts', 'shorts', 'sejarah', ?, ?, ?, ?, ?, ?, 'shorts')")
    .run(CH, day, topic?.pillar ?? 'misteri', String(p.title).slice(0, 100), JSON.stringify(data), p.caption ?? '', p.hashtags ?? B.hashtags, p.sources ?? null);
  const id = Number(r.lastInsertRowid);
  if (topic) syncTopic(d, topic.topic_id, 'production', { contentId: id });
  markRedo(d, 'content', id);
  act(d, T.video, `Shorts #${id} "${p.title}" masuk antrean render laptop (${p.spec.film ? `film lemo-opuscar ${p.spec.film}` : 'OmniVoice'})`);
  return { ok: true, id, topic_id: topic?.topic_id ?? null, queued: 'laptop', ...(ann.meta._exp ? { eksperimen: ann.meta._exp } : {}), ...(ann.notes.length ? { catatan: ann.notes } : {}) };
}

export async function queue(id) {
  const d = await db();
  const c = getShort(d, id);
  if (!c) throw new Error(`Shorts #${id} tidak ada`);
  d.prepare("UPDATE contents SET data_json = json_remove(json_set(data_json, '$._laptop', 1), '$._err'), asset_path = NULL, updated_at = datetime('now') WHERE id = ?").run(id);
  patchState((s) => { delete (s.notified ??= {})[`wait${id}`]; delete s.notified[`err${id}`]; });
  return { ok: true, id, queued: 'laptop' };
}

// Bot API maks 50 MB → video lebih besar dikirim versi preview terkompres (upload YouTube tetap pakai file asli)
const TG_MAX = 49 * 1024 * 1024;
function tgVideo(id, video) {
  if (statSync(video).size <= TG_MAX) return Promise.resolve(video);
  const prev = join(ROOT, 'tmp', `shorts-preview-${id}.mp4`);
  mkdirSync(dirname(prev), { recursive: true });
  return new Promise((ok, no) => execFile(ffmpegPath, ['-v', 'error', '-y', '-i', video, '-c:v', 'libx264', '-preset', 'medium', '-crf', '24', '-maxrate', '6M', '-bufsize', '12M', '-pix_fmt', 'yuv420p', '-c:a', 'copy', '-movflags', '+faststart', prev],
    { timeout: 10 * 60_000 }, (e, so, se) => (e ? no(new Error(`kompres preview gagal: ${se || e.message}`)) : ok(prev))));
}
const BUTTONS = (id) => ({ inline_keyboard: [[{ text: '✅ Approve', callback_data: `yok:${id}` }, { text: '✏️ Revisi', callback_data: `yrev:${id}` }, { text: '❌ Tolak', callback_data: `yno:${id}` }]] });
export async function submit(id, { note = '' } = {}) {
  const d = await db();
  const c = getShort(d, id);
  if (!c) throw new Error(`Shorts #${id} tidak ada`);
  if (!c.asset_path) throw new Error(`Shorts #${id} belum dirender (antre laptop)`);
  const A = JSON.parse(c.asset_path);
  const data = dataOf(c);
  await api('sendVideo', { chat_id: owner(), caption: head(c), parse_mode: 'HTML', supports_streaming: true, width: 1080, height: 1920, ...(data.duration ? { duration: Math.round(data.duration) } : {}) },
    { video: await tgVideo(c.id, join(ROOT, A.video)), ...(A.cover && existsSync(join(ROOT, A.cover)) ? { thumbnail: join(ROOT, A.cover) } : {}) });
  let text = [
    `<b>${NAMA[T.publish]}</b>: Bos, Shorts ini siap upload ke <b>${B.name}</b>${B.tiktok ? ' (+ TikTok)' : ''} 👇`, '', head(c),
    data.duration ? `⏱️ ${Math.round(data.duration)} dtk · mood ${esc(data.mood ?? 'misteri')}${data._test ? ' · <i>uji coba</i>' : ''}` : '',
    note ? `🔁 <i>${esc(note)}</i>` : '', '',
    `👁️ Visibilitas: <b>${PRIV[privOf(c)]}</b> (ganti: ketik "publik #${c.id}" / "unlisted #${c.id}" / "private #${c.id}")`,
    `<b>Judul:</b> ${esc(c.title)}`, '', `<b>Deskripsi:</b>\n${esc(description(c) || '-')}`,
    c.sources ? `\n<b>Sumber:</b> ${esc(c.sources)}` : '', '',
    `✅ = di-upload otomatis pas jam tayang (${jamOf(c)} WIB, masuk <b>Private</b> dulu, nanti aku ingetin ubah ke Publik). ✏️ Revisi lalu ketik catatannya (boleh reply pesan ini). ❌ = tim bikin konten pengganti.`,
  ].filter((l, i, a) => l !== '' || a[i - 1] !== '').join('\n');
  if (text.length > 4000) text = `${text.slice(0, 3990)}…`;
  const m = await send(text, { reply_markup: BUTTONS(c.id) });
  patchState((s) => { (s.msgs ??= {})[m.message_id] = c.id; s.msgs = Object.fromEntries(Object.entries(s.msgs).slice(-40)); });
  d.prepare("UPDATE contents SET status = 'pending_approval', updated_at = datetime('now') WHERE id = ?").run(c.id);
  act(d, T.publish, `Kirim Shorts #${c.id} ke Owner buat approval`);
  return { ok: true, id: c.id, status: 'pending_approval' };
}

const remindText = (c) => `🔒 Shorts <b>#${c.id}</b> "${esc(c.title)}" masih <b>Private</b> di ${B.name}.
🔗 https://youtube.com/shorts/${c.youtube_id}
Bos, tolong ubah jadi <b>Publik</b> sendiri ya (jadwal tayang ${jamOf(c)} WIB): YouTube Studio → Konten → video ini → Visibilitas → Publik.
✏️ Studio: https://studio.youtube.com/video/${c.youtube_id}/edit
Kalau udah publik, tekan tombol di bawah biar tim catat udah tayang.`;
const PUB_BTN = (id) => ({ inline_keyboard: [[{ text: '✅ Sudah Publik', callback_data: `ypub:${id}` }]] });

const run = (args, minutes = 20) => new Promise((ok) => execFile(process.execPath, args, { cwd: ROOT, timeout: minutes * 60_000, maxBuffer: 1 << 22 }, (e, so, se) => ok({ ok: !e, out: String(so).trim(), err: String(se || e?.message || '').trim() })));

// upload YouTube (SELALU Private, aturan Owner) → simpan id → ingatkan Owner ubah ke Publik
export async function upload(id) {
  const d = await db();
  const c = getShort(d, id);
  if (!c) throw new Error(`Shorts #${id} tidak ada`);
  if (c.youtube_id) return { ok: true, id, youtube_id: c.youtube_id, already: true };
  if (!c.asset_path) throw new Error(`Shorts #${id} belum dirender`);
  const data = dataOf(c);
  const meta = { title: c.title, description: description(c), tags: data.tags ?? (c.hashtags ?? '').split(/\s+/).filter((t) => t.startsWith('#')).map((t) => t.slice(1)), synthetic: !!data.synthetic, privacy: privOf(c) };
  const metaPath = join(ROOT, 'tmp', `shorts-meta-${id}.json`);
  mkdirSync(dirname(metaPath), { recursive: true });
  writeFileSync(metaPath, JSON.stringify(meta));
  d.prepare("UPDATE contents SET status = 'uploading', updated_at = datetime('now') WHERE id = ?").run(id);
  const video = join(ROOT, JSON.parse(c.asset_path).video);
  let r, res = null;
  if (zernioOn()) { // lewat Zernio: app sudah diaudit → langsung Publik (keputusan Owner 18 Okt)
    try { res = await youtubeUpload(video, meta, B.key === 'history' ? `yt-${id}` : `yt-${B.key}-${id}`); r = { ok: true }; } catch (e) { r = { ok: false, out: '', err: e.message }; }
  } else r = { ok: false, out: '', err: `${B.zernioEnv} kosong di .env (YouTube cuma lewat Zernio)` };
  try { unlinkSync(metaPath); } catch { /* abaikan */ }
  if (!r.ok || !res?.id) {
    // alasan gagal disimpan di data_json._err → kelihatan di "status" bot, laporan harian, dan `shorts-bot get`
    const err = (r.err || r.out || 'Zernio tidak mengembalikan id video').split('\n').pop().slice(0, 300);
    d.prepare("UPDATE contents SET status = 'upload_failed', data_json = json_set(data_json, '$._err', ?), updated_at = datetime('now') WHERE id = ?").run(err, id);
    act(d, T.publish, `Upload Shorts #${id} gagal: ${err.slice(0, 120)}`);
    throw new Error(err);
  }
  d.prepare("UPDATE contents SET status = 'uploaded', youtube_id = ?, asset_url = ?, data_json = json_remove(data_json, '$._err'), updated_at = datetime('now') WHERE id = ?").run(res.id, res.url, id);
  act(d, T.publish, res.privacy === 'public' ? `Upload Shorts #${id} ke ${B.name} (Publik via Zernio)` : `Upload Shorts #${id} ke ${B.name} (Private), nunggu Owner ubah ke Publik`);
  return { ok: true, id, youtube_id: res.id, url: res.url, privacy: res.privacy };
}

// cross-post TikTok: video yang sama ke TikTok brand ini → peluang viral dobel tanpa produksi tambahan.
// Brand dengan B.tiktok: Story (Zernio akun 2), Marvel (akun 3), History (ZERNIO_HISTORY_API_KEY, sejak 16 Nov 2026).
export async function crossTikTok(id) {
  if (!B.tiktok || !tiktokOn()) return { ok: false, skip: `${B.name} nggak pakai TikTok / ${tiktokEnv()} kosong` };
  const d = await db();
  const c = getShort(d, id);
  if (!c?.asset_path) throw new Error(`Shorts #${id} belum dirender`);
  if (c.tiktok_id) return { ok: true, id, tiktok_id: c.tiktok_id, already: true };
  const tags = [...new Set([...(c.hashtags ?? '').split(/\s+/).filter((t) => t.startsWith('#') && t.toLowerCase() !== '#shorts'), ...(B.ttTags ?? ['#fyp'])])].slice(0, 6);
  const caption = [c.title, String(c.caption ?? '').split('\n')[0], tags.join(' ')].filter(Boolean).join('\n\n');
  const r = await tiktokPost(join(ROOT, JSON.parse(c.asset_path).video), caption, `tt-${B.key}-${id}`);
  d.prepare("UPDATE contents SET tiktok_id = ?, updated_at = datetime('now') WHERE id = ?").run(String(r.id ?? ''), id);
  act(d, T.publish, `Cross-post Shorts #${id} ke TikTok ${B.name}`);
  return { ok: true, id, tiktok_id: r.id, url: r.url };
}
async function doTikTok(id, log) {
  if (!B.tiktok) return;
  try {
    const r = await crossTikTok(id);
    if (r.ok && !r.already) await sayAs(T.publish, `🎵 Shorts #${id} juga udah tayang di TikTok ${B.name}${r.url ? `\n🔗 ${r.url}` : ''}`);
  } catch (e) {
    log(`shorts #${id} tiktok gagal: ${e.message}`);
    await sayAs(T.publish, `⚠️ Cross-post TikTok Shorts #${id} gagal: ${esc(e.message.slice(0, 200))}. YouTube aman. Coba lagi: <code>shorts-bot.mjs tiktok ${id}</code>`).catch(() => {});
  }
}

// TikTok konten lama: ambil Shorts terlama yang sudah tayang di YouTube tapi belum di TikTok (bukan yang hari ini; itu ikut jadwal sore)
async function backfillTikTok(d, t, log) {
  const rows = d.prepare(`SELECT id, title, asset_path FROM contents WHERE channel = '${CH}' AND status = 'posted' AND youtube_id IS NOT NULL AND (tiktok_id IS NULL OR tiktok_id = '') AND day < ? AND asset_path IS NOT NULL ORDER BY day, id`).all(t.date);
  const c = rows.find((r) => { try { return existsSync(join(ROOT, JSON.parse(r.asset_path).video)); } catch { return false; } });
  patchState((s) => { s.ttBackfillDate = t.date; });
  if (!c) return log(`shorts ${B.key}: nggak ada konten lama buat TikTok hari ini`);
  try {
    const r = await crossTikTok(c.id);
    if (r.ok && !r.already) await sayAs(T.publish, `🎵 Konten lama Shorts #${c.id} "${esc(c.title)}" aku upload ulang ke TikTok ${B.name} (jatah pagi)${r.url ? `
🔗 ${r.url}` : ''}`);
  } catch (e) {
    log(`shorts #${c.id} tiktok backfill gagal: ${e.message}`);
    await sayAs(T.publish, `⚠️ Upload ulang Shorts #${c.id} ke TikTok gagal: ${esc(e.message.slice(0, 200))}`).catch(() => {});
  }
}

// jam tayang (WIB) Shorts dalam ms; upload otomatis begitu lewat jam ini
const slotAt = (c) => new Date(`${c.day}T${jamOf(c)}:00+07:00`).getTime();

// ✅ Owner → status 'approved', upload otomatis di jam tayang (runJobs). Sudah lewat jam / "langsung upload" → upload sekarang.
async function approve(id, log, { now = false } = {}) {
  const d = await db();
  const c = getShort(d, id);
  if (!c) return sayAs(T.publish, `Shorts #${id} nggak ketemu, Bos 🤔`);
  if (c.youtube_id) return sayAs(T.publish, `Shorts #${id} udah ke-upload kok: https://youtube.com/shorts/${c.youtube_id}`, { reply_markup: PUB_BTN(id) });
  if (!['pending_approval', 'upload_failed', 'approved'].includes(c.status)) return sayAs(T.publish, `Shorts #${id} statusnya "${esc(c.status)}", belum bisa di-approve.`);
  d.prepare("UPDATE contents SET status = 'approved', updated_at = datetime('now') WHERE id = ?").run(id);
  act(d, 'owner', `Approve Shorts #${id} ✅`);
  if (now || c.status === 'upload_failed' || Date.now() >= slotAt(c)) return doUpload(id, log);
  const hari = DAYS[new Date(`${c.day}T00:00:00Z`).getUTCDay()];
  return sayAs(T.publish, `Siap Bos! ✅ Shorts #${id} dijadwalkan upload <b>${hari} ${c.day.slice(8)}/${c.day.slice(5, 7)} jam ${jamOf(c)} WIB</b>. Begitu ke-upload aku kabarin + ingetin ubah ke Publik.`);
}

const uploading = new Set();
async function doUpload(id, log) {
  if (uploading.has(id)) return;
  uploading.add(id);
  const d = await db();
  await sayAs(T.publish, `⏫ Shorts #${id} lagi aku upload ke ${B.name}…`).catch(() => {});
  try {
    const r = await upload(id);
    log(`shorts #${id} ke-upload: ${r.url}`);
    if (r.privacy === 'public') { // lolos audit: langsung tayang, nggak perlu diingetin
      d.prepare("UPDATE contents SET status = 'posted', posted_at = datetime('now'), updated_at = datetime('now') WHERE id = ?").run(id);
      syncTopic(d, dataOf(getShort(d, id))._topic, 'published', { url: r.url });
      await sayAs(T.publish, `🎉 Shorts #${id} udah tayang Publik di YouTube ${B.name}!\n🔗 ${r.url}`);
      await doTikTok(id, log);
    } else if (r.privacy === 'unlisted' || (r.privacy === 'private' && privOf(getShort(d, id)) === 'private' && loadEnv().YT_AUDITED === '1')) {
      await sayAs(T.publish, `✅ Shorts #${id} ke-upload sebagai <b>${PRIV[r.privacy]}</b> sesuai pilihan Bos.\n🔗 ${r.url}`);
    } else {
      await sayAs(T.publish, `✅ Udah ke-upload!\n${remindText(getShort(d, id))}`, { reply_markup: PUB_BTN(id) });
      patchState((s) => { (s.remind ??= {})[id] = { n: 0, at: Date.now() }; });
    }
  } catch (e) {
    log(`shorts #${id} upload gagal: ${e.message}`);
    await sayAs(T.publish, `⚠️ Upload Shorts #${id} gagal: ${esc(e.message)}`, { reply_markup: { inline_keyboard: [[{ text: '🔁 Coba upload lagi', callback_data: `yok:${id}` }]] } });
  } finally { uploading.delete(id); }
}

async function markPublic(id) {
  const d = await db();
  const c = getShort(d, id);
  if (!c?.youtube_id) return sayAs(T.publish, `Shorts #${id} belum di-upload, Bos.`);
  if (c.status !== 'posted') {
    d.prepare("UPDATE contents SET status = 'posted', posted_at = datetime('now'), updated_at = datetime('now') WHERE id = ?").run(id);
    syncTopic(d, dataOf(c)._topic, 'published', { url: `https://youtube.com/shorts/${c.youtube_id}` });
    act(d, T.publish, `Shorts #${id} udah Publik di ${B.name} 🎉`);
  }
  patchState((s) => { delete (s.remind ??= {})[id]; });
  return sayAs(T.publish, `Mantap Bos, Shorts #${id} dicatat udah tayang 🎉 Nanti aku pantau views-nya.\n🔗 https://youtube.com/shorts/${c.youtube_id}`);
}

// revisi: Claude CLI (tim YouTube) ubah naskah/visual/judul → render ulang di laptop (atau langsung kirim kalau cuma judul/deskripsi)
const NO_RENDER = '[[TANPA_RENDER]]';
async function revise(id, note, log, extra = '', resume = false) {
  const d = await db();
  const c = getShort(d, id);
  if (!c) return;
  if (resume) {
    d.prepare("UPDATE contents SET updated_at = datetime('now') WHERE id = ?").run(id);
    await sayAs(T.script, `🛠️ Revisi Shorts #${id} sempat kepotong (server restart), dilanjutin lagi ya Bos…`).catch(() => {});
  } else {
    d.prepare("UPDATE contents SET status = 'revision', owner_note = ?, revisions = revisions + 1, updated_at = datetime('now') WHERE id = ?").run(note, id);
    act(d, 'owner', `Minta revisi Shorts #${id}: ${note}`);
    lesson(d, [T.script, T.visual, T.publish], `✏️ revisi Shorts "${String(c.title).slice(0, 60)}": ${note}`);
    await sayAs(T.script, `🛠️ Siap Bos, revisi Shorts #${id} lagi dikerjain…`).catch(() => {});
  }
  const specOf = () => { try { const j = JSON.parse(getShort(d, id).data_json); return JSON.stringify(j.film ? [j.film, filmHash(j.film)] : [j.scenes, j.voice, j.speed]); } catch { return ''; } };
  const film = (() => { try { return JSON.parse(c.data_json).film ?? null; } catch { return null; } })();
  const before = specOf();
  const r = await claude(`Kamu tim Shorts ${B.name} (${B.niche}, pilar di ${B.sop}) di folder ini. Owner minta REVISI Shorts #${id}:
BRAND: tambahkan ${BR} di SETIAP perintah scripts/shorts-bot.mjs & scripts/shorts-topics.mjs.
"${note}"${extra}

Langkah:
1. Baca ${B.sop}, lalu playbook yang kepakai: office/roles/${T.script}.md (naskah), office/roles/${T.visual}.md (visual/adegan film), office/roles/${T.publish}.md (judul/deskripsi).
2. node scripts/shorts-bot.mjs get ${id}
${film ? `3. Video ini FILM lemo-opuscar di folder ${film}/ (skill lemo-opuscar, gaya di film.json; gaya divisi: ${B.films.join(' / ')}). Naskah = ${film}/lines.json (text bersih + el dengan tag ekspresi ElevenLabs), adegan = ${film}/film.js. Ubah file di folder itu sesuai catatan Owner (gaya boleh diganti ke salah satu gaya divisi kalau Owner minta; kontrak tetap: timeline dari out/vo/dur.json, caption per kata dari out/vo/words.json), lalu: node scripts/film.mjs check ${film}. Judul/caption/hashtag/sumber: node scripts/shorts-bot.mjs set ${id} <file.json> (JANGAN ubah data_json).
` : `3. Ubah seperlunya (tulis JSON ke file sementara di tmp/ lalu: node scripts/shorts-bot.mjs set ${id} <file.json>; kunci: title, caption, hashtags, sources, data_json = spec render lengkap { voice, speed, tag, mood, scenes[{img, vo, sub, place?, credit?, move?}] }).
`}   ${film ? `Naskah film ${B.script?.maxChars ? `${B.script.lines} baris, ≤${B.script.maxChars} karakter (${B.script.sec})` : '±8–11 baris, ≤1.100 karakter (55–65 dtk)'}, kalimat terakhir ajak komen.${B.script?.hook ? ' L1 hook ≤10 kata, langsung keanehannya, jangan buka pakai tahun/angka.' : ''}` : 'Path img relatif dari root repo (mis. assets/shorts/<topik>/s1.jpg). Format lama (legacy): durasi 30–40 dtk (5–6 adegan, 55–70 kata narasi, spec.hook wajib).'} Aturan fakta/teori/mitos & kredit visual tetap berlaku.${B.key === 'marvel' && !film ? `
   KHUSUS MARVEL: adegan BUKAN pakai img, tapi { vo, hl:[kata], clips:[{find:"query klip film yang PERSIS menampilkan hal yang diomongin", note:"apa yang harus terlihat", n?}] }. Kalau Owner komplain isi/visual, ubah vo DAN find tiap adegan supaya klipnya relevan (bukan klip generik Avengers/Thanos); naskah & klip yang berubah WAJIB dirender ulang.` : ''}
4. JANGAN render (render jalan otomatis di laptop), jangan kirim Telegram, jangan ubah konten lain.
Kalau yang diubah cuma judul/deskripsi/hashtag (naskah & gambar tetap), tulis persis ${NO_RENDER} di baris terakhir sebelum ringkasan.
Akhiri dengan SATU kalimat ringkas (santai) tentang apa yang diubah.`, film ? 45 : 20);
  if (!r.ok) {
    log(`revisi shorts #${id} gagal: ${r.text.slice(0, 200)}`);
    return sayAs(T.script, `⚠️ Revisi Shorts #${id} belum bisa dikerjain otomatis (${esc(r.text.slice(0, 150))}). Dilanjut di sesi harian.`).catch(() => {});
  }
  const summary = r.text.split('\n').filter((l) => l.trim() && !l.includes(NO_RENDER)).pop() ?? '';
  act(d, T.script, `Revisi Shorts #${id} kelar: ${summary.slice(0, 120)}`);
  // render ulang ditentukan dari perubahan spec (bukan omongan model): scenes/voice/speed berubah → wajib render
  if (r.text.includes(NO_RENDER) && specOf() === before && getShort(d, id).asset_path) {
    await submit(id, { note: `Hasil revisi: ${summary}` }).catch((e) => sayAs(T.publish, `⚠️ Gagal kirim ulang #${id}: ${esc(e.message)}`));
  } else {
    await queue(id);
    await sayAs(T.video, `🎙️ Revisi #${id} kelar (${esc(summary.slice(0, 200))}). Videonya dirender ulang di laptop, nanti ${NAMA[T.publish]} kirim lagi ke sini.`).catch(() => {});
  }
  log(`revisi shorts #${id} beres`);
}

// ---------- usulan pertumbuhan manajer (growth.mjs, office/daily.md §3U): kirim 3 usulan, Owner ✅/❌ per usulan
const PROP_BTN = (id) => ({ inline_keyboard: [[{ text: '✅ Jalankan', callback_data: `uok:${id}` }, { text: '❌ Tolak', callback_data: `uno:${id}` }]] });
export async function propose(items, { say = sayAs } = {}) {
  const d = await db();
  const rows = growth.add(d, B.key, items);
  try {
    for (const p of rows) await say(T.dir, `usulan minggu ini buat ${B.name}, Bos 👇\n\n${growth.messageText(p)}`, { reply_markup: PROP_BTN(p.id) });
  } catch (e) { // nggak sampai ke Owner → jangan dianggap sudah diajukan, sesi bisa kirim ulang
    growth.remove(d, rows.map((p) => p.id));
    throw e;
  }
  act(d, T.dir, `Ajukan 3 usulan pertumbuhan ${B.name} ke Owner`);
  return { ok: true, usulan: rows.map((p) => ({ id: p.id, jenis: p.kind, judul: p.title })) };
}

export async function decideProposal(id, ok, { say = sayAs } = {}) {
  const d = await db();
  const p = growth.decide(d, B.key, id, ok);
  if (!p) return say(T.dir, `Usulan #${id} udah nggak bisa diputus, Bos (sudah dijawab atau minggunya lewat).`);
  act(d, 'owner', `${ok ? 'Setujui' : 'Tolak'} usulan #${id} ${B.name}`);
  if (ok) return say(T.dir, `Siap Bos! ✅ Usulan #${id} "${esc(p.title)}" jalan mulai sesi produksi berikutnya. Hasilnya aku laporin setelah videonya terukur.`);
  lesson(d, [T.dir, T.research], `❌ ditolak usulan ${p.kind} "${p.title.slice(0, 60)}" — jangan ajukan ide serupa`);
  const s = growth.status(d, B.key);
  return say(T.dir, `Oke Bos, usulan #${id} dicoret.${s.perlu_usulan ? ' Semua ditolak, jadi aku bawa usulan pengganti di sesi pagi berikutnya.' : ''}`);
}

// ❌ Owner → tolak + tim bikin Shorts pengganti (topik lain) untuk hari & jam tayang yang sama
async function reject(id, log) {
  const d = await db();
  const c = getShort(d, id);
  if (!c) return sayAs(T.publish, `Shorts #${id} nggak ketemu, Bos 🤔`).catch(() => {});
  // tombol ❌ di pesan lama (udah ditolak / diganti / tayang / lagi direvisi) → jangan bikin pengganti lagi
  if (c.youtube_id || !['pending_approval', 'upload_failed', 'approved'].includes(c.status)) {
    return sayAs(T.publish, `Shorts #${id} statusnya "${esc(c.status)}"${c.youtube_id ? ' (udah ke-upload)' : ''}, jadi ❌ ini nggak diproses. Nggak ada konten pengganti yang dibikin.`).catch(() => {});
  }
  d.prepare(`UPDATE contents SET status = 'rejected', updated_at = datetime('now') WHERE id = ? AND channel = '${CH}'`).run(id);
  syncTopic(d, dataOf(c)._topic, 'backlog', { note: `[ditolak Owner di Shorts #${id}]` });
  act(d, 'owner', `Tolak Shorts #${id}`);
  addRedo(d, 'content', id, CH); // dicatat dulu: pengganti tetap dikerjakan walau proses ini direstart
  lesson(d, [T.dir, T.research], `❌ ditolak Shorts "${String(c.title).slice(0, 60)}" — hindari angle/topik serupa`);
  await sayAs(T.dir, `Oke Bos, Shorts #${id} "${esc(c.title)}" nggak dipakai. Tim langsung bikin konten pengganti dengan topik lain 🔄`).catch(() => {});
  kickRedo(log);
}

// antrean pengganti (tabel redo, scripts/redo.mjs): tahan restart watcher, gagal → dicoba lagi otomatis
let redoQueued = false;
const kickRedo = (log) => {
  if (redoQueued) return;
  redoQueued = true;
  later(() => replaceNext(log).finally(() => { redoQueued = false; }), log);
};

export async function replaceNext(log = console.log) {
  const d = await db();
  if (isPaused(d, B.key)) return null; // dijeda Owner: pengganti nunggu sampai dilanjut
  const job = claimRedo(d, CH);
  if (!job) return null;
  const old = getShort(d, job.ref);
  if (job.result || old?.status !== 'rejected') { doneRedo(d, job.id); return { id: job.id, ok: true }; }
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Makassar' }).format(new Date());
  const day = old.day > today ? old.day : today;
  log(`cari pengganti shorts #${old.id} (percobaan ${job.tries + 1})`);
  const r = await claude(`Kamu tim Shorts ${B.name} (${B.niche}, pilar di ${B.sop}) di folder ini.
BRAND: tambahkan ${BR} di SETIAP perintah scripts/shorts-bot.mjs & scripts/shorts-topics.mjs.
Owner MENOLAK Shorts #${old.id} "${old.title}". Bikin Shorts PENGGANTI dengan topik lain.

Langkah:
1. Baca ${B.sop} lalu playbook office/roles/${Object.values(T).join('.md, office/roles/')}.md.
2. node scripts/shorts-bot.mjs list lalu node scripts/shorts-topics.mjs next ${day} → pilih topik approved dari bank (patuhi pilar wajib yang dicetak), JANGAN sama/mirip "${old.title}" atau Shorts 14 hari terakhir. Bank kosong untuk pilar itu → tambah topik lengkap (shorts-topics.mjs add) lalu set status approved.
3. Riset (≤5 pencarian web, ≥2 sumber, label fakta/teori/mitos). Video = FILM lemo-opuscar (pakai skill lemo-opuscar), gaya = 1 dari ${B.films.join(' / ')} yang paling cocok dengan tema (otomatis dari pilar): node scripts/film.mjs new <slug> ${BR} --pillar=<pilar topik>, salin film contoh yang dicetak, ganti cerita/adegan & lines.json (${B.script?.maxChars ? `${B.script.lines} baris, ≤${B.script.maxChars} karakter` : '±8–11 baris, ≤1.100 karakter'}, kalimat terakhir ajak komen${B.script?.hook ? '; L1 hook ≤10 kata, langsung keanehannya, tanpa tahun di depan' : ''}), lalu node scripts/film.mjs check films/<slug>.
4. Tulis JSON ke tmp/ lalu: node scripts/shorts-bot.mjs new <file.json> dengan "topic_id", "day": "${day}", "jam": "${jamOf(old)}" dan "spec": {"film": "films/<slug>"}. Cek node scripts/growth.mjs status ${BR}: kalau videonya menjalankan usulan aktif, tambahkan "usulan": <id>.
5. JANGAN render (otomatis di laptop), jangan kirim Telegram, jangan ubah konten lain.
${job.tries ? 'Percobaan sebelumnya gagal: kalau sudah ada film setengah jadi di films/ buat pengganti ini, lanjutkan itu. ' : ''}Akhiri dengan SATU kalimat ringkas (santai): topik penggantinya apa.`, 60, { env: { [REDO_ENV.content]: String(old.id) } });
  const made = redoResult(d, job.id); // diisi newShort; konten sudah ada = beres walau Claude-nya sempat error
  if (!made) {
    const f = failRedo(d, job.id);
    log(`pengganti shorts #${old.id} gagal (percobaan ${f.tries}): ${r.text.slice(0, 200)}`);
    await sayAs(T.dir, `⚠️ Konten pengganti #${old.id} belum jadi (${esc(r.text.slice(0, 150))}). ${f.wait ? `Aku coba lagi ${f.wait} menit lagi.` : `Udah gagal ${f.tries}×, perlu dicek manual: <code>shorts-bot.mjs ganti ${old.id} ${BR}</code>`}`).catch(() => {});
    return { id: job.id, ok: false };
  }
  doneRedo(d, job.id);
  const summary = r.ok ? r.text.split('\n').filter((l) => l.trim()).pop() ?? '' : `Shorts #${made}`;
  act(d, T.dir, `Pengganti Shorts #${old.id}: ${summary.slice(0, 120)}`);
  await sayAs(T.dir, `🎬 Pengganti #${old.id} siap: ${esc(summary.slice(0, 200))}\nLagi dirender di laptop, nanti ${NAMA[T.publish]} kirim ke sini buat di-✅.`).catch(() => {});
  log(`pengganti shorts #${old.id} beres (#${made})`);
  return { id: job.id, ok: true, content: made };
}

// minta pengganti secara manual (atau ulang yang sudah menyerah) buat Shorts yang ditolak
export async function askReplacement(id) {
  const d = await db();
  const c = getShort(d, id);
  if (c?.status !== 'rejected') throw new Error(`Shorts #${id} ${c ? `statusnya ${c.status}, bukan rejected` : 'tidak ada'}`);
  if (!addRedo(d, 'content', id, CH)) {
    if (getRedo(d, 'content', id).status !== 'failed') return { ok: true, id, already: getRedo(d, 'content', id).status };
    d.prepare("UPDATE redo SET status = 'open', tries = 0, next_at = datetime('now') WHERE kind = 'content' AND ref = ?").run(id);
  }
  return { ok: true, id, queued: 'pengganti' };
}

// alasan gagal (upload Zernio / render laptop) di belakang status, dipendekkan biar rekap tetap ringkas
const errNote = (c) => (c.err && (c.status === 'upload_failed' || c.lap === 3) ? `: <i>${esc(String(c.err).slice(0, 140))}</i>` : '');

async function statusText() {
  const d = await db();
  const rows = d.prepare(`SELECT id, day, title, status, youtube_id, json_extract(data_json, '$._laptop') lap, json_extract(data_json, '$._err') err FROM contents WHERE channel = '${CH}' AND day >= date('now', '-7 days') ORDER BY day, id`).all();
  const ST = { draft: 'draft', revision: 'revisi', pending_approval: 'nunggu ✅ Bos', approved: '✅, nunggu jam tayang', uploading: 'lagi upload', uploaded: 'Private, nunggu Bos ubah Publik', upload_failed: 'upload gagal', posted: 'tayang', rejected: 'ditolak' };
  const lap = { 1: '⏳ antre render laptop', 2: '🎙️ lagi dirender di laptop', 3: '⚠️ render gagal' };
  if (!rows.length) return `<b>${NAMA[T.dir]}</b>: Belum ada Shorts ${B.name} minggu ini, Bos. Kuota ${B.week} Shorts/minggu, maks 1 per hari.`;
  return `<b>${NAMA[T.dir]}</b>: Rekap Shorts ${B.name} 7 hari terakhir:\n${rows.map((r) => `• #${r.id} ${r.day.slice(8)}/${r.day.slice(5, 7)} ${esc(r.title)} — ${lap[r.lap] ?? ST[r.status] ?? r.status}${errNote(r)}`).join('\n')}`;
}

// ---------- laporan Kirana di bot ini (0 token): harian 19:00 WITA, mingguan Minggu 19:30 WITA
const REPORT_MIN = 19 * 60, WEEKLY_MIN = 19 * 60 + 30;
const LONGFORM_SUBS = 500; // target Owner: mulai video panjang 5–10 menit (office/youtube.md)
const num = (n) => (n == null ? '?' : Number(n).toLocaleString('id-ID'));
const plus = (n) => (n == null ? '' : ` (${n >= 0 ? '+' : ''}${num(n)})`);
const dm = (date) => `${date.slice(8)}/${date.slice(5, 7)}`;
const addDays = (date, n) => new Date(Date.parse(`${date}T00:00:00Z`) + n * 86400_000).toISOString().slice(0, 10);
const PROD = { draft: '📝 naskah/visual', revision: '✏️ revisi', pending_approval: '⏳ nunggu ✅ Bos', approved: '✅ nunggu jam tayang', uploading: '⏫ lagi upload', uploaded: '🔒 Private, nunggu Publik', upload_failed: '⚠️ upload gagal', posted: '📢 tayang' };
const LAP = { 1: '⏳ antre render laptop', 2: '🎙️ dirender di laptop', 3: '⚠️ render gagal' };
const prodLine = (c) => `#${c.id} ${esc(c.title.slice(0, 45))} — ${LAP[c.lap] ?? PROD[c.status] ?? esc(c.status)}${errNote(c)}`;
async function ytStats() {
  return ytStatsRaw().catch((e) => ({ st: { list: [], subscribers: null, likes: null, err: e.message }, views: null }));
}
const ytOff = (st) => [`⚠️ YouTube belum bisa dibaca: ${esc(st.err.slice(0, 150))}${/belum diisi di \.env/.test(st.err) ? ` (isi ${B.zernioEnv} di .env VPS)` : ''}`];
// error proses anak: ambil baris "Error: …" (baris terakhir stderr node cuma versi Node)
const errLine = (t) => { const l = String(t).split('\n'); return (l.find((x) => /Error:/.test(x)) ?? l.pop()).replace(/^.*?Error: /, '').slice(0, 200); };
// statistik YouTube lewat Zernio /analytics (akun YouTube brand ini; tanpa OAuth Google). Subscriber = followersCount Zernio (update berkala, bisa telat)
async function ytStatsZernio() {
  const from = new Date(Date.now() - 365 * 864e5).toISOString().slice(0, 10);
  const list = [];
  let acc = null, page = 1, pages = 1;
  do {
    const j = await zernioApi(`/analytics?platform=youtube&fromDate=${from}&limit=100&page=${page}`);
    acc ??= j.accounts?.find((a) => a.platform === 'youtube');
    for (const p of j.posts ?? []) {
      if (p.status !== 'published') continue;
      const pl = p.platforms?.find((x) => x.platform === 'youtube') ?? {};
      const id = pl.platformPostId ?? (pl.platformPostUrl ?? '').split('v=')[1];
      if (!id) continue;
      list.push({ id, title: String(p.content ?? '').split('\n')[0], published: p.publishedAt ?? '', privacy: 'public',
        views: p.analytics?.views ?? 0, likes: p.analytics?.likes ?? 0, comments: p.analytics?.comments ?? 0 });
    }
    pages = j.pagination?.pages ?? 1;
  } while (++page <= pages);
  if (!acc) throw new Error('akun YouTube belum tersambung di Zernio');
  return { title: acc.displayName, handle: acc.username, subscribers: acc.followersCount ?? null, views: list.reduce((a, v) => a + v.views, 0),
    videos: list.length, likes: list.reduce((a, v) => a + v.likes, 0), list };
}
async function ytStatsRaw() {
  const st = await ytStatsZernio(); // cuma Zernio (tanpa OAuth Google, 21 Nov 2026)
  return { st, views: st.views };
}

// retensi per video dari YouTube Analytics (telat ±2 hari). Target: bertahan (engaged/views) ≥70%, ditonton ≥90% (>100% = diulang)
const STAY_MIN = 70, APV_MIN = 90;
// TikTok brand ini (Zernio /analytics akun brand): followers + views/likes/komentar per post
async function ttStats() {
  if (!B.tiktok || !tiktokOn()) return null;
  try {
    const from = new Date(Date.now() - 365 * 864e5).toISOString().slice(0, 10);
    const j = await zernioApi(`/analytics?platform=tiktok&fromDate=${from}&limit=100`, { keyEnv: tiktokEnv() });
    const acc = j.accounts?.find((a) => a.platform === 'tiktok');
    const posts = (j.posts ?? []).filter((p) => p.status === 'published').map((p) => ({ title: String(p.content ?? '').split('\n')[0], views: p.analytics?.views ?? 0, likes: p.analytics?.likes ?? 0, comments: p.analytics?.comments ?? 0 }));
    return { handle: acc?.username, followers: acc?.followersCount ?? null, posts, views: posts.reduce((a, p) => a + p.views, 0), likes: posts.reduce((a, p) => a + p.likes, 0) };
  } catch (e) { return { error: e.message.slice(0, 150) }; }
}
function tiktokLines(tt) {
  if (!tt) return [];
  if (tt.error) return ['', '<b>TikTok</b>', `⚠️ data TikTok gagal diambil: ${esc(tt.error)}`];
  return ['', `<b>TikTok @${esc(tt.handle ?? '')}</b>`, `👥 Followers: <b>${num(tt.followers)}</b> · 🎬 ${tt.posts.length} video · 👁️ ${num(tt.views)} views · 👍 ${num(tt.likes)}`,
    ...[...tt.posts].sort((a, b) => b.views - a.views).slice(0, 3).map((p, i) => `${i + 1}. ${esc(p.title.slice(0, 45))} · 👁️ ${num(p.views)} · 👍 ${num(p.likes)} · 💬 ${num(p.comments)}`)];
}
// retensi lewat Zernio /analytics/youtube/daily-views per video (data YouTube Analytics, telat 2–3 hari, kuota harian dibagi Zernio).
// Field dibaca longgar: averageViewPercentage / averageViewDuration / subscribersGained per hari, dirata-rata berbobot views. engagedViews nggak ada → 'bertahan' kosong.
async function ytRetention(list = []) {
  const { accounts = [] } = await zernioApi('/accounts');
  const acc = accounts.find((a) => a.platform === 'youtube' && a.isActive !== false)?._id;
  if (!acc) return { _off: 'akun YouTube belum tersambung di Zernio' };
  const out = {};
  for (const v of [...list].sort((a, b) => String(b.published).localeCompare(String(a.published))).slice(0, 7)) {
    let j;
    try { j = await zernioApi(`/analytics/youtube/daily-views?videoId=${v.id}&accountId=${acc}`); } catch (e) {
      if (/429|quota/i.test(e.message)) return Object.keys(out).length ? out : { _off: 'kuota YouTube Analytics di Zernio habis hari ini, coba lagi besok' };
      continue;
    }
    const rows = [j.dailyViews, j.data, j.days, j.rows, j.views].find(Array.isArray) ?? [];
    let n = 0, apv = 0, avd = 0, subs = 0, w = 0;
    for (const r of rows) {
      const vv = +(r.views ?? 0); n += vv; subs += +(r.subscribersGained ?? 0);
      if (r.averageViewPercentage != null) { apv += r.averageViewPercentage * (vv || 1); avd += +(r.averageViewDuration ?? 0) * (vv || 1); w += vv || 1; }
    }
    if (rows.length) out[v.id] = { views: n, engaged: null, stay: null, apv: w ? Math.round(apv / w) : null, avd: w ? Math.round(avd / w) : null, subs, comments: null, shares: null };
  }
  if (!Object.values(out).some((x) => x.apv != null)) return { _off: 'persen ditonton (retensi) belum tersedia dari Zernio; views/likes/subs tetap jalan' };
  return out;
}
const mark = (v, min) => (v == null ? '' : v >= min ? ' ✅' : ' ⚠️');
function retentionLines(ret, list, n = 7) {
  if (!ret) return [];
  if (ret._off) return ['', '<b>Retensi</b>', `⚠️ ${ret._off}`];
  const vids = [...list].filter((v) => v.privacy === 'public' && ret[v.id]).sort((a, b) => b.published.localeCompare(a.published)).slice(0, n);
  if (!vids.length) return ['', '<b>Retensi</b>', 'Belum ada data (YouTube Analytics telat ±2 hari).'];
  const avg = (k) => { const xs = vids.map((v) => ret[v.id][k]).filter((x) => x != null); return xs.length ? Math.round(xs.reduce((a, b) => a + b, 0) / xs.length) : null; };
  const stay = avg('stay'), apv = avg('apv');
  const tip = stay != null && stay < STAY_MIN ? 'Banyak yang langsung swipe → perbaiki 3 detik pertama (visual + teks hook).'
    : apv != null && apv < APV_MIN ? 'Hook oke, tapi penonton keluar di tengah → padatkan naskah / pendekkan durasi.'
    : 'Retensi sesuai target → saatnya tambah volume / seri.';
  return ['', `<b>Retensi ${vids.length} video terakhir</b> <i>(data YouTube, telat ±2 hari)</i>`,
    ...vids.map((v) => { const x = ret[v.id]; return `• ${esc(v.title.slice(0, 32))} · bertahan ${x.stay ?? '–'}%${mark(x.stay, STAY_MIN)} · ditonton ${x.apv ?? '–'}%${mark(x.apv, APV_MIN)} · +${x.subs ?? 0} subs`; }),
    `Rata-rata: bertahan <b>${stay ?? '–'}%</b> (target ≥${STAY_MIN}%) · ditonton <b>${apv ?? '–'}%</b> (target ≥${APV_MIN}%)`, `💡 ${tip}`];
}

export async function dailyReport({ dry = false } = {}) {
  const { st, views } = await ytStats();
  const ret = st.err ? null : await ytRetention(st.list).catch(() => null);
  const tt = await ttStats();
  const d = await db();
  const prev = state().snap;
  const t = wita(new Date());
  const hari = DAYS[new Date(`${t.date}T00:00:00Z`).getUTCDay()];
  const vPrev = prev?.videos ?? {};
  const rows = st.list.filter((v) => v.privacy !== 'private' || v.views > 0)
    .map((v) => ({ ...v, dv: vPrev[v.id] ? v.views - vPrev[v.id].v : null }))
    .sort((a, b) => (b.dv ?? b.views) - (a.dv ?? a.views));
  const prodOf = (day) => d.prepare(`SELECT id, title, status, json_extract(data_json, '$._laptop') lap, json_extract(data_json, '$._err') err FROM contents
    WHERE channel = '${CH}' AND day = ? AND status != 'rejected' AND COALESCE(json_extract(data_json, '$._test'), 0) = 0 ORDER BY id`).all(day);
  const today = prodOf(t.date), tomorrow = prodOf(addDays(t.date, 1));
  const wk = weekStats(d, t.date);
  const ready = d.prepare(`SELECT COUNT(*) n FROM shorts_topics WHERE status = 'approved' AND pillar IN (${OWN})`).get().n;
  const lines = [
    `📊 <b>Laporan harian ${B.name}</b> · ${hari} ${dm(t.date)}`, '',
    `<b>YouTube ${esc(st.title ?? B.name)}</b>`,
    ...(st.err ? ytOff(st) : [
    `👥 Subscriber: <b>${num(st.subscribers)}</b>${prev?.subs != null ? plus(st.subscribers - prev.subs) : ''}`,
    `👁️ Views: <b>${num(views)}</b>${prev?.views != null ? plus(views - prev.views) : ''}`,
    `👍 Likes: <b>${num(st.likes)}</b>${prev?.likes != null ? plus(st.likes - prev.likes) : ''}`,
    `🎬 Video tayang: ${st.list.filter((v) => v.privacy === 'public').length}`]),
    ...rows.slice(0, 5).map((v, i) => `${i + 1}. ${esc(v.title.slice(0, 45))} · 👁️ ${num(v.views)}${plus(v.dv)} · 👍 ${num(v.likes)}${v.privacy !== 'public' ? ` · <i>${v.privacy}</i>` : ''}`),
    ...retentionLines(ret, st.list, 5),
    ...tiktokLines(tt), '',
    '<b>Produksi</b>',
    `Hari ini: ${today.length ? today.map(prodLine).join('; ') : '⚠️ belum ada Shorts'}`,
    `Besok: ${tomorrow.length ? tomorrow.map(prodLine).join('; ') : 'belum disiapkan (dikerjain sesi pagi)'}`,
    `Kuota minggu ini: ${wk.rows.length}/${wk.total} Shorts · ${wk.quota ? `${PILLARS[CORE].label} ${wk.core}/${CORE_MIN}` : 'kuota baru mulai 26 Okt'} · bank topik siap: ${ready}`,
    ...(st.subscribers >= LONGFORM_SUBS && !state().longform ? [`\n🎉 <b>Tembus ${num(LONGFORM_SUBS)} subscriber!</b> Sesuai rencana Bos, waktunya nambah video panjang 5–10 menit (Shorts tetap jalan seperti biasa). ${NAMA[T.dir]} siapin rencananya ya.`] : []),
    prev ? `\n<i>(angka dalam kurung = kenaikan sejak laporan ${dm(prev.date)})</i>` : '\n<i>Laporan pertama, kenaikan harian mulai muncul besok.</i>',
  ];
  if (dry) return lines.join('\n');
  await sayAs(T.publish, lines.join('\n'));
  if (!st.err) patchState((s) => { s.snap = { date: t.date, subs: st.subscribers, views, likes: st.likes, videos: Object.fromEntries(st.list.map((v) => [v.id, { v: v.views, l: v.likes }])) }; s.reportDate = t.date; if (st.subscribers >= LONGFORM_SUBS) s.longform = s.longform ?? t.date; });
  else patchState((s) => { s.reportDate = t.date; }); // tanpa angka YouTube tetap ditandai terkirim (biar nggak dikirim ulang tiap menit)
  return { ok: true, subscribers: st.subscribers, views, likes: st.likes };
}

// rekap mingguan (Senin–Minggu): target kuota brand (B.week, ≥B.coreMin pilar inti), top video, pilar paling ditonton → bahan evaluasi Bagas
export async function weeklyReport({ dry = false } = {}) {
  const { st, views } = await ytStats();
  const ret = st.err ? null : await ytRetention(st.list).catch(() => null);
  const tt = await ttStats();
  const d = await db();
  const t = wita(new Date());
  const wk = weekStats(d, t.date);
  const prev = state().weekSnap;
  const byId = Object.fromEntries(st.list.map((v) => [v.id, v]));
  const ids = wk.rows.map((r) => r.id);
  const info = ids.length ? Object.fromEntries(d.prepare(`SELECT id, status, youtube_id, revisions FROM contents WHERE id IN (${ids.join(',')})`).all().map((c) => [c.id, c])) : {};
  const rows = wk.rows.map((r) => ({ ...r, ...info[r.id], v: byId[info[r.id]?.youtube_id] }));
  const live = rows.filter((r) => r.v);
  const rejected = d.prepare(`SELECT COUNT(*) n FROM contents WHERE channel = '${CH}' AND status = 'rejected' AND day BETWEEN ? AND ?`).get(wk.mon, wk.sun).n;
  const pil = {};
  for (const r of live) if (r.pillar) (pil[r.pillar] ??= []).push(r.v.views); // Shorts lama (sebelum bank topik) tanpa pilar → nggak dihitung
  const tagged = rows.some((r) => r.pillar);
  const avg = Object.entries(pil).map(([k, v]) => [k, v.reduce((a, b) => a + b, 0) / v.length]).sort((a, b) => b[1] - a[1]);
  const label = (k) => PILLARS[k]?.label ?? k;
  const ready = d.prepare(`SELECT COUNT(*) n FROM shorts_topics WHERE status = 'approved' AND pillar IN (${OWN})`).get().n;
  const lines = [
    `🗓️ <b>Laporan mingguan ${B.name}</b> · ${dm(wk.mon)}–${dm(wk.sun)}`, '',
    `<b>YouTube ${esc(st.title ?? B.name)}</b>`,
    ...(st.err ? ytOff(st) : [`👥 Subscriber: <b>${num(st.subscribers)}</b>${prev?.subs != null ? plus(st.subscribers - prev.subs) : ''} · target video panjang ${num(LONGFORM_SUBS)}`,
    `👁️ Views: <b>${num(views)}</b>${prev?.views != null ? plus(views - prev.views) : ''}`]), '',
    '<b>Produksi</b>',
    `🎬 ${rows.length}/${wk.total} Shorts · 📢 tayang ${live.length} · ${PILLARS[CORE].label} ${!wk.quota ? '– (kuota baru mulai 26 Okt)' : tagged ? `${wk.core}/${CORE_MIN}${wk.core >= CORE_MIN ? ' ✅' : ' ⚠️'}` : '– (belum lewat bank topik)'} · ❌ ditolak ${rejected} · ✏️ revisi ${rows.reduce((a, r) => a + (r.revisions ?? 0), 0)}×`,
    ...(live.length ? ['', '<b>Top video minggu ini</b>', ...[...live].sort((a, b) => b.v.views - a.v.views).slice(0, 3).map((r, i) => `${i + 1}. #${r.id} ${esc(r.title.slice(0, 45))} · 👁️ ${num(r.v.views)} · 👍 ${num(r.v.likes)}`)] : []),
    ...retentionLines(ret, st.list, 7),
    ...tiktokLines(tt),
    ...(avg.length ? ['', '<b>Pilar paling ditonton</b>', ...avg.map(([k, v]) => `• ${esc(label(k))}: rata-rata ${num(Math.round(v))} views`)] : []), '',
    `📚 Bank topik siap produksi: ${ready}${ready < wk.total ? ` (kurang buat seminggu, ${NAMA[T.research]} tambah riset)` : ''}`,
    avg.length ? `Saran: perbanyak <b>${esc(label(avg[0][0]))}</b> di slot bebas minggu depan. ${NAMA[T.dir]} pakai ini buat antrean topik.` : '',
    prev ? `<i>(angka dalam kurung = kenaikan sejak laporan ${dm(prev.date)})</i>` : '',
  ].filter((l, i, a) => l !== '' || a[i - 1] !== '');
  if (dry) return lines.join('\n').trim();
  await sayAs(T.publish, lines.join('\n').trim());
  patchState((s) => { if (!st.err) s.weekSnap = { date: t.date, subs: st.subscribers, views }; s.weeklyDate = t.date; });
  return { ok: true, shorts: rows.length, core: wk.core };
}

// pesan bebas Owner → Haiku duluan (jawab apa aja); butuh kerja Shorts beneran → model utama
async function talk(msg, log, extra = '') {
  const quick = await haiku(`Kamu tim Shorts "${B.name}" (${B.niche}), ngobrol dengan Owner (Bos Zamiir) lewat bot Telegram ${B.bot}.
Pesan Owner: "${msg}"${extra}
${OFFICE}
${ANSWER_ANY}
Kalau pesannya minta BIKIN/UBAH sesuatu (Shorts baru, ganti topik, revisi, upload): JANGAN dikerjakan, tulis persis ${ESCALATE} lalu berhenti.
Akhiri dengan baris "BALASAN:" lalu 1–3 baris, TIAP baris diawali nama pegawai tim Shorts: "Nama: pesan". Santai, sopan.`);
  if (quick.ok && !quick.escalate) return send(formatReply(quick.text, T.dir));
  if (!quick.ok) log(`bot shorts: haiku gagal, pakai model utama: ${quick.text.slice(0, 200)}`);
  const r = await claude(`Kamu tim Shorts "${B.name}" (${B.niche}) di folder ini, ngobrol dengan Owner (Bos Zamiir) lewat bot Telegram ${B.bot}.
BRAND: tambahkan ${BR} di SETIAP perintah scripts/shorts-bot.mjs & scripts/shorts-topics.mjs.
Pesan Owner: "${msg}"${extra}
Tim: ${NAMA[T.dir]} (${T.dir}, manajer), ${NAMA[T.research]} (${T.research}, riset), ${NAMA[T.script]} (${T.script}, naskah + cek fakta), ${NAMA[T.visual]} (${T.visual}, visual berlisensi), ${NAMA[T.video]} (${T.video}, render + VO), ${NAMA[T.publish]} (${T.publish}, upload & SEO${B.tiktok ? ', YouTube + TikTok' : ''}).
SOP & cara kerja: ${B.sop} (baca kalau perlu). Data Shorts: node scripts/shorts-bot.mjs list ${BR}. Jangan ngarang angka views.
Tugas (mis. bikin Shorts baru / ganti topik): kerjakan sesuai ${B.sop} (new → render otomatis di laptop → ${NAMA[T.publish]} kirim ke sini). Jangan kirim Telegram sendiri.
Perintah KERJA buat divisi lain (bikin konten IG, perintah trading, catat keuangan) → tulis persis ${ESCALATE} lalu berhenti. Pertanyaan soal divisi lain tetap dijawab.
Akhiri dengan baris "BALASAN:" lalu 1–3 baris, TIAP baris diawali nama pegawai: "Nama: pesan". Santai, sopan.`, 25);
  if (r.ok && r.text.includes(ESCALATE)) return sayAs(T.dir, 'Kalau mau nyuruh kerja divisi lain, kirim di botnya ya Bos 🙏 Konten IG ke bot About Esports, trading ke bot Zaa Office Trading, keuangan ke @zataaaccountingbot. Kalau cuma nanya, tanya di sini aja juga bisa.');
  if (!r.ok) { log(`bot shorts: claude gagal ${r.text.slice(0, 200)}`); return sayAs(T.dir, '⚠️ Maaf Bos, lagi error. Coba lagi bentar ya.'); }
  return send(formatReply(r.text, T.dir));
}

// ---------- jadwal (0 token, tiap menit): pengingat Publik + jaga antrean laptop
async function runJobs(log) {
  const d = await db();
  const s = state();
  const notified = (s.notified ??= {});
  const remind = (s.remind ??= {});
  const t = wita(new Date());
  // klaim laptop macet >60 mnt (laptop mati di tengah render) → antre lagi
  d.prepare(`UPDATE contents SET data_json = json_set(data_json, '$._laptop', 1) WHERE channel = '${CH}' AND json_extract(data_json, '$._laptop') = 2 AND updated_at < datetime('now', '-60 minutes')`).run();
  for (const c of d.prepare(`SELECT id, title, updated_at, status, owner_note, json_extract(data_json, '$._laptop') lap, json_extract(data_json, '$._err') err FROM contents WHERE channel = '${CH}' AND status IN ('draft', 'revision') AND json_extract(data_json, '$._laptop') IN (1, 3)`).all()) {
    if (c.lap === 3 && !notified[`err${c.id}`]) {
      notified[`err${c.id}`] = 1;
      await sayAs(T.video, `⚠️ Render Shorts #${c.id} "${esc(c.title)}" di laptop gagal: ${esc(String(c.err ?? '').slice(0, 300))}\nNanti dibenerin tim di sesi berikutnya, atau balas di sini kalau mau ubah sesuatu.`).catch(() => {});
      log(`shorts #${c.id}: render laptop gagal, Owner dikabari`);
    }
    // render gagal karena klip/gambar → tim benerin spec sendiri (maks 2×, tercatat di state biar aman dari restart)
    if (c.lap === 3 && c.status === 'revision' && c.owner_note) {
      const af = (state().autofix ?? {})[c.id] ?? 0;
      if (af < 2 && !revising.has(c.id)) {
        patchState((st) => { (st.autofix ??= {})[c.id] = af + 1; });
        revising.add(c.id);
        log(`shorts #${c.id}: render gagal, auto-perbaiki spec (${af + 1}/2)`);
        later(() => revise(c.id, c.owner_note, log, `
RENDER OTOMATIS GAGAL: ${String(c.err ?? '').slice(0, 400)}
Perbaiki spec: ganti query find yang gagal dengan query lebih umum & pasti ada di YouTube (mis. "<judul film> official trailer", "<karakter> <film> scene"); jangan ubah isi naskah yang tidak perlu.`, true).finally(() => revising.delete(c.id)), log);
      }
    }
    if (c.lap === 1 && !notified[`wait${c.id}`] && new Date(`${c.updated_at.replace(' ', 'T')}Z`) < Date.now() - 3 * 3600e3) {
      notified[`wait${c.id}`] = 1;
      await sayAs(T.video, `💻 Shorts #${c.id} "${esc(c.title)}" udah 3 jam nunggu laptop nyala buat render suara OmniVoice, Bos. Begitu laptop on, otomatis aku render & kirim ke sini.`).catch(() => {});
    }
  }
  if (dueRedo(d, CH) && !isPaused(d, B.key)) kickRedo(log); // pengganti yang belum jadi (kepotong restart / gagal)
  // sudah di-✅ Owner → upload begitu masuk jam tayang
  for (const c of d.prepare(`SELECT * FROM contents WHERE channel = '${CH}' AND status = 'approved' AND youtube_id IS NULL`).all()) {
    if (Date.now() >= slotAt(c) && !uploading.has(c.id)) { uploading.add(c.id); later(() => { uploading.delete(c.id); return doUpload(c.id, log); }, log); }
  }
  // Private → Publik: ingatkan lagi di jam tayang (_jam, default 18:00 WIB) lalu tiap pagi 09:00 WITA, maks 3×
  for (const c of d.prepare(`SELECT * FROM contents WHERE channel = '${CH}' AND status = 'uploaded' AND youtube_id IS NOT NULL`).all()) {
    const r = (remind[c.id] ??= { n: 0 });
    const slotDue = r.n === 0 && Date.now() >= Math.max(new Date(`${c.day}T${jamOf(c)}:00+07:00`).getTime(), (r.at ?? 0) + 2 * 3600e3);
    const morningDue = r.n > 0 && r.n < 3 && r.last !== t.date && t.minutes >= 9 * 60 && t.minutes < 12 * 60;
    if (!slotDue && !morningDue) continue;
    r.n += 1; r.last = t.date;
    await sayAs(T.publish, `⏰ Pengingat ${r.n}/3\n${remindText(c)}`, { reply_markup: PUB_BTN(c.id) }).catch(() => {});
    log(`shorts #${c.id}: pengingat Publik ${r.n}/3`);
  }
  saveState({ ...state(), notified, remind });
  // TikTok: konten lama dari YouTube diunggah ulang tiap pagi (B.ttBackfill, WIB) buat ngejar views; konten baru langsung ikut YouTube di jam tayang (doTikTok)
  if (B.ttBackfill && tiktokOn() && t.date >= B.ttStart && state().ttBackfillDate !== t.date && t.minutes >= +B.ttBackfill.slice(0, 2) * 60 + +B.ttBackfill.slice(3) + 60 && // WIB → WITA (t pakai WITA)
     !uploading.has('ttb')) {
    uploading.add('ttb');
    later(async () => { try { await backfillTikTok(d, t, log); } finally { uploading.delete('ttb'); } }, log);
  }
  // laporan harian 19:00 & mingguan Minggu 19:30 WITA (sekali per hari; jalan di antrean biar nggak dobel)
  if (t.minutes >= REPORT_MIN && state().reportDate !== t.date && !reporting) {
    reporting = true;
    later(() => dailyReport().then(() => log('shorts: laporan harian terkirim')).catch((e) => { log(`shorts: laporan harian gagal ${e.message}`); patchState((s) => { s.reportDate = t.date; }); }).finally(() => { reporting = false; }), log);
  } else if (t.minutes >= WEEKLY_MIN && new Date(`${t.date}T00:00:00Z`).getUTCDay() === 0 && state().reportDate === t.date && state().weeklyDate !== t.date && !reporting) {
    reporting = true;
    later(() => weeklyReport().then(() => log('shorts: laporan mingguan terkirim')).catch((e) => { log(`shorts: laporan mingguan gagal ${e.message}`); patchState((s) => { s.weeklyDate = t.date; }); }).finally(() => { reporting = false; }), log);
  }
}
let reporting = false;

// antrean kerja panjang (upload/revisi/obrolan Claude) satu per satu, polling tetap jalan
const revising = new Set();
let chain = Promise.resolve();
const later = (fn, log) => { chain = chain.then(fn).catch((e) => log(`bot shorts: ${e.message}`)); };

export async function startShortsBot(log = console.log) {
  const env = loadEnv();
  if (!env[B.tokenEnv] || !env.SHORTS_OWNER_ID) return log(`bot shorts ${B.key}: ${B.tokenEnv}/SHORTS_OWNER_ID kosong, dilewati`);
  await db(); // pastikan kolom channel/youtube_id ada
  let offset = 0, fails = 0;
  log(`bot Shorts ${B.name} (${B.bot}) jalan`);
  // revisi yang kepotong restart watcher (deploy) → status 'revision' tanpa render antre = yatim; lanjutin
  try {
    const d = await db();
    for (const c of d.prepare(`SELECT id, owner_note FROM contents WHERE channel = '${CH}' AND status = 'revision' AND json_extract(data_json, '$._laptop') IS NULL AND owner_note IS NOT NULL`).all()) {
      log(`revisi shorts #${c.id} yatim, dilanjutin`);
      later(() => revise(c.id, c.owner_note, log, '', true), log);
    }
  } catch (e) { log(`recovery revisi: ${e.message}`); }
  setInterval(() => runJobs(log).catch((e) => log(`bot shorts jobs: ${e.message}`)), 60_000);
  setInterval(() => webInbox(log).catch((e) => log(`bot shorts web: ${e.message}`)), 5_000);
  for (;;) {
    let ups = [];
    try { ups = await api('getUpdates', { offset, timeout: 50, allowed_updates: ['message', 'callback_query'] }); fails = 0; } catch (e) {
      if (++fails >= 3) log(`bot shorts: ${e.message}${e.cause ? ` (${e.cause.code ?? e.cause.message})` : ''} ×${fails}`);
      await new Promise((r) => setTimeout(r, fails < 3 ? 2_000 : 15_000));
      continue;
    }
    for (const u of ups) {
      offset = u.update_id + 1;
      try { await handle(u, log); } catch (e) { log(`bot shorts gagal: ${e.message}`); }
    }
  }
}

// keputusan dari panel approval web (scripts/web-api.mjs): 1 file per keputusan di tmp/web-inbox/<brand>/, diambil tiap 5 dtk.
// Lewat file karena bot Story/Marvel proses anak watcher (beda proses dengan server web).
export const inboxDir = (brand = B.key) => join(ROOT, 'tmp', 'web-inbox', brand);
export async function webInbox(log) {
  const dir = inboxDir();
  if (!existsSync(dir)) return;
  for (const f of readdirSync(dir).filter((x) => x.endsWith('.json')).sort()) {
    let x;
    try { x = JSON.parse(readFileSync(join(dir, f), 'utf8')); } catch { x = null; }
    try { unlinkSync(join(dir, f)); } catch { continue; } // sudah diambil proses lain
    if (!x?.id) continue;
    const c = getShort(await db(), +x.id);
    if (!c || c.status !== 'pending_approval') { log(`web: Shorts #${x.id} statusnya ${c?.status ?? 'nggak ada'}, keputusan ${x.action} dilewati`); continue; }
    log(`web: ${x.action} Shorts #${x.id}`);
    await send(`🌐 Dari web: ${x.action === 'approve' ? '✅ Approve' : x.action === 'reject' ? '❌ Tolak' : '✏️ Revisi'} Shorts #${x.id}${x.note ? `\n«${esc(x.note)}»` : ''}`).catch(() => {});
    if (x.action === 'approve') later(() => approve(+x.id, log), log);
    else if (x.action === 'reject') await reject(+x.id, log);
    else if (x.action === 'revision' && x.note) later(() => revise(+x.id, String(x.note), log), log);
  }
}

async function handle(u, log) {
  const me = String(owner());
  if (u.callback_query) {
    const q = u.callback_query;
    if (String(q.from.id) !== me) return;
    const [kind, sid] = String(q.data).split(':');
    const id = +sid;
    await api('answerCallbackQuery', { callback_query_id: q.id }).catch(() => {});
    const clear = () => api('editMessageReplyMarkup', { chat_id: q.message.chat.id, message_id: q.message.message_id, reply_markup: { inline_keyboard: [] } }).catch(() => {});
    if (kind === 'yok') { await clear(); later(() => approve(id, log), log); }
    else if (kind === 'yno') { await clear(); await reject(id, log); }
    else if (kind === 'ypub') { await clear(); await markPublic(id); }
    else if (kind === 'uok' || kind === 'uno') { await clear(); await decideProposal(id, kind === 'uok'); }
    else if (kind === 'yrev') {
      patchState((s) => { s.awaitRev = id; });
      await sayAs(T.script, `✏️ Ketik catatan revisi buat Shorts #${id} ya, Bos (naskah, gambar, judul, apa aja).`, { reply_markup: { force_reply: true } });
    }
    return;
  }
  const m = u.message;
  if (!m || String(m.chat.id) !== me) return; // selain Owner: abaikan
  const dg = await digest(m, loadEnv()[B.tokenEnv], B.key); // foto / video / link dari Owner → bisa dibaca tim
  const text = dg.text;
  if (!text) return;
  const s = state();
  const replyId = s.msgs?.[m.reply_to_message?.message_id];
  if (/^\/start\b/.test(text)) return sayAs(T.dir, `Halo Bos 👋 Ini bot tim Shorts <b>${B.name}</b> (${B.niche}). ${NAMA[T.publish]} kirim Shorts ke sini buat di-✅ (${B.week}/minggu${B.tiktok ? ', tayang YouTube + TikTok' : ''}). Tombolnya ✅ Approve / ✏️ Revisi / ❌ Tolak. Setelah ✅, video di-upload otomatis pas jam tayang, langsung Publik. ❌ = tim bikin konten pengganti. Ketik "status" buat rekap.`);
  if (s.awaitRev || replyId) {
    const id = s.awaitRev ?? replyId;
    patchState((x) => { delete x.awaitRev; });
    return later(() => revise(id, text, log, dg.note), log);
  }
  const wrong = redirectText(B.key, addressedAgent(text)); // Owner manggil pegawai divisi lain di bot ini → arahkan ke kamar yang benar
  if (wrong) return sayAs(T.dir, wrong);
  if (isStatusQuestion(text) || /^\/?(status|rekap)$/i.test(text)) return send(await statusText());
  const d = await db();
  if (/\blangsung\s+(post|posting|upload|tayang)/i.test(text)) { // "langsung post" = approval
    const p = d.prepare(`SELECT id FROM contents WHERE channel = '${CH}' AND status IN ('pending_approval', 'upload_failed') ORDER BY id DESC`).all();
    const pick = (text.match(/#?(\d+)/)?.[1] && p.find((r) => r.id === +text.match(/#?(\d+)/)[1])) || (p.length === 1 ? p[0] : null);
    if (pick) return later(() => approve(pick.id, log, { now: true }), log);
  }
  const vis = text.match(/^(publik|public|unlisted|private|privat)\s*#?(\d+)?$/i);
  if (vis) { // pilih visibilitas Shorts (default: yang lagi nunggu ✅ / jam tayang)
    const p = { publik: 'public', public: 'public', unlisted: 'unlisted', private: 'private', privat: 'private' }[vis[1].toLowerCase()];
    const c = vis[2] ? getShort(d, +vis[2]) : d.prepare(`SELECT * FROM contents WHERE channel = '${CH}' AND status IN ('pending_approval', 'approved') ORDER BY day, id LIMIT 1`).get();
    if (!c || c.youtube_id) return sayAs(T.publish, c ? `Shorts #${c.id} udah ke-upload, ubah visibilitasnya di YouTube Studio ya Bos.` : 'Nggak ada Shorts yang nunggu upload, Bos.');
    d.prepare("UPDATE contents SET data_json = json_set(data_json, '$._privacy', ?), updated_at = datetime('now') WHERE id = ?").run(p, c.id);
    return sayAs(T.publish, `Siap, Shorts #${c.id} nanti di-upload sebagai <b>${PRIV[p]}</b>.${loadEnv().YT_AUDITED === '1' ? '' : ' (Selama project API belum lolos audit YouTube, hasil upload tetap terkunci Private.)'}`);
  }
  if (/\b(udah|sudah|dah)\b.*\bpubli[ck]/i.test(text)) {
    const p = d.prepare(`SELECT id FROM contents WHERE channel = '${CH}' AND status = 'uploaded' ORDER BY id`).all();
    const pick = (text.match(/#(\d+)/)?.[1] && p.find((r) => r.id === +text.match(/#(\d+)/)[1])) || (p.length === 1 ? p[0] : null);
    if (pick) return markPublic(pick.id);
  }
  await api('sendChatAction', { chat_id: me, action: 'typing' }).catch(() => {});
  later(() => talk(text, log, dg.note), log);
}

// ---------- CLI
const isMain = process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1];
if (isMain) {
  const [cmd, a, b] = cliArgs();
  const json = (x) => JSON.parse(existsSync(x) ? readFileSync(x, 'utf8') : x);
  try {
    if (cmd === 'new') out(await newShort(json(a)));
    else if (cmd === 'get') out((await db()).prepare(`SELECT * FROM contents WHERE id = ? AND channel = '${CH}'`).get(+a) ?? null);
    else if (cmd === 'set') {
      const d = await db();
      if (!getShort(d, +a)) throw new Error(`Shorts #${a} tidak ada`);
      // data_json baru = spec render; tanda internal (_test, _laptop, durasi) dibawa dari yang lama
      const keep = Object.fromEntries(Object.entries(dataOf(getShort(d, +a))).filter(([k]) => k.startsWith('_') || k === 'duration'));
      for (const [k, v] of Object.entries(json(b))) {
        if (k === 'jam') {
          if (!JAM.test(v)) throw new Error('jam harus HH:MM (WIB)');
          d.prepare("UPDATE contents SET data_json = json_set(data_json, '$._jam', ?), updated_at = datetime('now') WHERE id = ?").run(v, +a);
          continue;
        }
        if (!['title', 'caption', 'hashtags', 'sources', 'data_json', 'day', 'status'].includes(k)) continue;
        const val = k === 'data_json' ? JSON.stringify({ ...(typeof v === 'string' ? JSON.parse(v) : v), ...keep }) : v;
        d.prepare(`UPDATE contents SET ${k} = ?, updated_at = datetime('now') WHERE id = ?`).run(val, +a);
      }
      out('ok');
    } else if (cmd === 'list') {
      out((await db()).prepare(`SELECT id, day, title, status, youtube_id, json_extract(data_json, '$._laptop') laptop, json_extract(data_json, '$._jam') jam FROM contents WHERE channel = '${CH}' AND day >= ? ORDER BY day, id`).all(a ?? new Date(Date.now() - 14 * 864e5).toISOString().slice(0, 10)));
    } else if (cmd === 'queue') out(await queue(+a));
    else if (cmd === 'submit') out(await submit(+a));
    else if (cmd === 'upload') {
      const r = await upload(+a);
      const c = getShort(await db(), +a);
      if (!r.already) { await sayAs(T.publish, `✅ Udah ke-upload!\n${remindText(c)}`, { reply_markup: PUB_BTN(+a) }); patchState((s) => { (s.remind ??= {})[+a] = { n: 0, at: Date.now() }; }); }
      out(r);
    } else if (cmd === 'say') { await sayAs(a, esc(b)); out('ok'); }
    else if (cmd === 'tiktok') out(await crossTikTok(+a));
    else if (cmd === 'ganti') out(await askReplacement(+a));
    else if (cmd === 'usul') out(await propose(json(a)));
    else if (cmd === 'bot') await startShortsBot();
    else if (cmd === 'report') out(await dailyReport({ dry: a === '--dry' }));
    else if (cmd === 'weekly') out(await weeklyReport({ dry: a === '--dry' }));
    else out('pakai: shorts-bot.mjs new <file.json> | get <id> | set <id> <json|file> | list [dari] | queue <id> | submit <id> | upload <id> | say <agent> "<teks>"');
  } catch (e) { out(`gagal: ${e.message}`); process.exit(1); }
}
