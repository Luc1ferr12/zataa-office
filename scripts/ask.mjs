#!/usr/bin/env node
// Owner ngobrol dengan kantor lewat Telegram (pesan bebas, bukan revisi).
//  - "lagi pada ngapain?" → dijawab tanpa AI dari jadwal + status DB (0 token)
//  - selain itu → Claude Code CLI mengerjakan sebagai tim (riset, bikin konten, posting kalau Owner bilang langsung)
//  - tugas pantau ("cek siapa yang menang") → Claude menjadwalkan followup, watcher membangunkannya lagi
//   node scripts/ask.mjs "<pesan>"     (tes manual)
//   node scripts/ask.mjs status        (cetak laporan status)
process.removeAllListeners('warning');
import { ESCALATE, haiku, OFFICE, ANSWER_ANY } from './haiku.mjs';
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadEnv, say, sayAs, NAMA, db, downloadPhotos, photoNote, SLOT } from './approval.mjs';
import { fetchMedia, readLinks, urlsOf, mediaNote, voiceText, deafNote } from './media.mjs';
import { WHO, homeOf, addressedAgent, redirectText } from './bots.mjs';
import { chat } from './chatter.mjs';
import { AGENTS, wita, activityAt, describe, approvalWaits, pairBilliard } from '../docs/js/schedule.js';
import { isTradingCommand, handleTrading } from './trading/telegram.mjs';
import { tradingBotOn } from './trading/tgbot.mjs';
import { holdReload } from './reload.mjs';
import { REDO_ENV, claimRedo, getRedo, redoResult, doneRedo, failRedo } from './redo.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const esc = (s) => String(s ?? '').replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]);
const MAX_FOLLOWUPS_PER_DAY = 16; // pengaman token: tugas pantau maksimal segini kali bangun per hari
const MAX_IDEA_ROUNDS = 3; // ide tambahan ditolak semua → ronde baru, maksimal segini ronde per hari (hemat token)

// ---------- status (0 token): sama persis dengan yang tampil di dashboard
export const isStatusQuestion = (t) => /\b(lagi\s+(pada\s+)?ngapain|pada\s+ngapain|status\s+(tim|kantor)|siapa\s+(aja\s+)?yang\s+(lagi\s+)?(kerja|santai))\b/i.test(t) || /^\/?status$/i.test(t.trim());

// divisi yang nunggu ✅ Owner (sama dengan dashboard: manajernya nunggu di depan ruang Bos)
function waitsFromDb(d, t) {
  const q = (sql, ...p) => { try { return d.prepare(sql).all(...p); } catch { return []; } };
  return approvalWaits({
    campaign: q('SELECT status FROM campaigns ORDER BY week_start DESC LIMIT 1')[0],
    contents: q("SELECT day, status, channel FROM contents WHERE status = 'pending_approval'"),
    agents: q('SELECT id, status FROM agents'),
    proposals: q("SELECT id FROM trd_proposals WHERE status = 'proposed'"),
    today: t.date,
  });
}

// aktivitas semua pegawai sekarang (index = urutan AGENTS), sama dengan dashboard (termasuk pasangan billiard)
function teamNow(d, t) {
  const real = Object.fromEntries(d.prepare('SELECT id, status, current_task FROM agents').all().map((a) => [a.id, a]));
  const waits = waitsFromDb(d, t);
  return pairBilliard(AGENTS.map((a, idx) => describe(a, activityAt(idx, a, t, real[a.id], { waitApproval: waits[a.id] }), real[a.id])), t);
}

export async function statusReport() {
  const d = await db();
  const t = wita(new Date());
  const infos = teamNow(d, t);
  const lines = AGENTS.map((a, idx) => [a, idx]).filter(([a]) => !a.boss).map(([a, idx]) => {
    const info = infos[idx];
    const mood = ['work', 'break'].includes(info.act) && info.mood?.label ? ` <i>(${esc(info.mood.label)})</i>` : '';
    return `${info.emoji} <b>${a.name}</b> · ${esc(info.label)}${mood}`;
  });
  return `🏢 <b>Kantor Zaa</b> · ${t.dayName} ${t.hh}:${t.mm} WITA\n\n${lines.join('\n')}`;
}

// ---------- siapa yang dipanggil Owner → dia yang nyaut (balasan selalu "<b>Nama</b>: ...")
const NAME_RE = new RegExp(`\\b(${Object.keys(WHO).join('|')})\\b`, 'i');
export const calledAgent = (t) => WHO[(String(t).match(NAME_RE)?.[1] ?? '').toLowerCase()] ?? null;
// cuma manggil nama ("Vania", "halo Tiara", "p dimas", "kak nabila?") → yang dipanggil langsung nyaut, tanpa AI (0 token)
const CALL_FILLER = /\b(halo+|hal+o|hai+|hi+|hey+|p+|woy+|woi+|oi+|oy+|bang|kak|mbak|mba|mas|dek|bro|sis|neng|cek|tes|test|sayang|beb)\b|[\s?!.,~👋🙋]+/giu;
export const isCall = (t) => t.length <= 40 && !!calledAgent(t) && t.replace(NAME_RE, '').replace(CALL_FILLER, '').trim() === '';
async function answerCall(msg) {
  const d = await db();
  const agent = calledAgent(msg);
  const idx = AGENTS.findIndex((a) => a.id === agent);
  let doing = '';
  if (idx >= 0) {
    const info = teamNow(d, wita(new Date()))[idx];
    if (info?.label) doing = ` Lagi ${info.label.charAt(0).toLowerCase()}${info.label.slice(1)} nih.`;
  }
  const pool = ['Iya Bos? 🙋', 'Hadir Bos! 👋', 'Dalem Bos? 😄', 'Siap Bos, ada apa? 🫡'];
  const text = `${pool[Math.floor(Math.random() * pool.length)]}${doing} Ada yang bisa aku bantu?`;
  chat(d, 'owner', agent, msg, 'bos');
  chat(d, agent, 'owner', text, 'santai');
  await sayAs(agent, esc(text));
  return { kind: 'call', agent };
}

// ---------- basa-basi (makasih, mantap, oke…) → dibalas pegawai yang disebut, tanpa AI (0 token)
const THANKS = /\b(makasih|maksih|terima ?kasih|trims|thanks?|thank you|thx|tq|ty)\b/i;
const PRAISE = /\b(mantap|mantul|mantep|keren|nice|good ?job|gj|gg|bagus|top|joss?|sip+|oke?|okay|ok+|siap|noted|wkwk+|haha+|hehe+)\b|[👍🙏🔥👌💯😂🤣]/iu;
const TASKY = /\b(bikin|buat|buatin|cek|pantau|post|upload|revisi|ganti|ubah|tolong|coba|kenapa|gimana|apa|kapan|berapa|kirim|hapus|tambah|jadwal|harga)\b|\?/i;
export const isSmallTalk = (t) => t.length <= 80 && (THANKS.test(t) || PRAISE.test(t)) && !TASKY.test(t);
const REPLY = {
  thanks: ['Sama-sama Bos! 🙌', 'Siap, sama-sama Bos! Lanjut kerja lagi 💪', 'Makasih balik Bos, seneng bisa bantu 😄'],
  praise: ['Siap Bos! 🫡', 'Hehe makasih Bos, jadi semangat nih 😆', 'Gas terus Bos! 🔥'],
};
export async function smallTalk(msg) {
  const d = await db();
  const low = msg.toLowerCase();
  const c0 = calledAgent(low);
  const agent = c0 && homeOf(c0) === 'office' ? c0 : 'dir';
  const pool = THANKS.test(msg) ? REPLY.thanks : REPLY.praise;
  const text = pool[Math.floor(Math.random() * pool.length)];
  chat(d, 'owner', agent, msg, 'bos');
  chat(d, agent, 'owner', text, 'santai');
  await sayAs(agent, esc(text));
  return { kind: 'smalltalk', agent };
}

// ---------- Claude Code CLI
// model kosong = model default CLI (kerja berat: konten, riset, harga); obrolan ringan pakai CHAT_MODEL (default haiku)
const FULL_TOOLS = ['Bash(node:*)', 'Read', 'Edit', 'Write', 'Glob', 'Grep', 'WebSearch', 'WebFetch', 'Skill'];
// 23 Nov 2026: film lemo-opuscar (office/film.md) — library di luar repo boleh dibaca Claude (revisi/pengganti Shorts)
const LEMO_DIR = loadEnv().LEMO_LIB || join(process.env.HOME || process.env.USERPROFILE || '', 'lemo-opuscar');
export function claude(prompt, minutes = 20, { model, tools = FULL_TOOLS, env } = {}) {
  const bin = loadEnv().CLAUDE_BIN || 'claude';
  const args = ['-p', '--permission-mode', 'acceptEdits', ...(model ? ['--model', model] : []), ...(tools === FULL_TOOLS && existsSync(LEMO_DIR) ? ['--add-dir', LEMO_DIR] : []), '--allowedTools', ...tools];
  const release = holdReload(minutes);
  return new Promise((done) => {
    const resolve = (r) => { release(); done(r); };
    const p = spawn(bin, args, { cwd: ROOT, shell: process.platform === 'win32', windowsHide: true, env: env ? { ...process.env, ...env } : process.env });
    let o = '', e = '';
    const timer = setTimeout(() => { p.kill(); e += `\n(dihentikan: lewat ${minutes} menit)`; }, minutes * 60_000);
    p.stdout.on('data', (b) => { o += b; });
    p.stderr.on('data', (b) => { e += b; });
    p.on('error', (err) => { clearTimeout(timer); resolve({ ok: false, text: err.message }); });
    p.on('close', (code) => { clearTimeout(timer); resolve({ ok: code === 0, text: (code === 0 ? o : e || o).trim() }); });
    p.stdin.end(prompt);
  });
}

const RULES = `Aturan kerja:
1. Baca CLAUDE.md seperlunya, lalu HANYA playbook pegawai yang kepakai (office/roles/<id>.md). Skema template: templates/README.md. Hemat token.
2. Kerjakan berurutan sesuai alur: Salsa (researcher) riset → Tiara (copywriter) teks → Vania (designer) / Dimas (video) render → Fikri (publisher) QA & kirim.
   Tiap pegawai: node scripts/office.mjs agent <id> working "<tugas singkat>" → selesai: node scripts/office.mjs agent <id> done "<tugas singkat>" (otomatis muncul obrolan oper kerjaan di web).
   Boleh tambah 1–2 obrolan santai/curhat singkat yang natural: node scripts/office.mjs chat <dari> <ke|all> santai "<pesan>".
3. Konten baru = VIDEO film lemo-opuscar (IG dimatikan Owner 23 Nov 2026, tayang TikTok + YouTube; SOP office/film.md), gaya sesuai tema: caption-news (berita/hasil/transfer), telestrator (analisis draft/strategi/tips), game-show (kuis/polling/prediksi/ranking): node scripts/film.mjs new <slug> --brand=esports --pillar=<pilar> → lines.json + film.js → node scripts/film.mjs check films/<slug>. Lalu node scripts/office.mjs content new '{"format":"video","game":"mlbb","pillar":"esport","title":"..."}' → id, content set <id> <file.json> (data_json {"film":"films/<slug>"}, caption, hashtags, sources), lalu node scripts/render.mjs <id> (antre render laptop otomatis).
4. Kalau Owner bilang langsung post / upload / tayang: itu sudah approval → node scripts/office.mjs content set <id> '{"status":"approved"}' lalu node scripts/publish.mjs now <id>.
   Kalau tidak bilang begitu: node scripts/approval.mjs submit <id> (Owner approve di Telegram).
5. Kalau informasinya belum ada (mis. pertandingan belum selesai): kerjakan yang bisa, lalu jadwalkan cek ulang: node scripts/office.mjs followup <menit> "<apa yang dicek + konteks lengkap>" (20–60 menit; sesuaikan jadwal match, mis. BO3 ±2–3 jam), lalu berhenti. Jangan nunggu/sleep.
   Tugas Owner dikerjakan sampai tuntas walau sudah lewat jam kantor (lembur) — status pegawai yang lembur tetap working sampai selesai.
6. Divisi ini About Esports: web top up zataa.my.id lagi MATI → nol promo/top up/harga/zataa.my.id di konten, CTA = follow/komen/simpan. Berita wajib ≥2 sumber, rumor ditulis rumor. Konten tim/pemain WAJIB pakai logo tim terkait + foto tim/pemain kalau ada (aturan Owner 12 Okt; node scripts/roster.mjs find <tim|pemain>, salin ke folder film).
7. Pertanyaan biasa cukup dijawab, tidak perlu bikin konten. Kalau pesannya cuma basa-basi (makasih, pujian, oke), JANGAN kerjakan apa pun — langsung BALASAN singkat dari pegawai yang disebut.
8. Jangan ubah konten lain dan jangan kirim pesan Telegram sendiri (approval.mjs say) kecuali submit konten.
9. Bot ini khusus divisi About Esports (eks Marketing). Urusan YouTube Shorts (Bagas/Kirana dkk: approval, upload, laporan) → bot @zataashortbot; trading XAU (Mahendra dkk) → bot Zaa Office Trading; catat keuangan pribadi (Nabila) → @zataaaccountingbot. Jangan dikerjakan di sini, cukup arahkan Owner ke bot itu.
Akhiri jawaban dengan baris "BALASAN:" lalu 1–3 baris pesan untuk Owner. TIAP baris WAJIB diawali nama pegawai yang ngomong, format "Nama: pesan"
(contoh: "Vania: Desain hasil match-nya udah jadi Bos, cek di atas ya!"). Santai ala tim, yang ngerjain yang lapor hasilnya. Kalau Owner manggil nama pegawai, pegawai itu yang jawab duluan.`;

export const replyOf = (text) => {
  const i = text.lastIndexOf('BALASAN:');
  return (i >= 0 ? text.slice(i + 8) : text.split('\n').filter(Boolean).pop() ?? '').trim().slice(0, 1500);
};
// ---------- konteks obrolan Telegram (tabel chats): biar balasan nyambung, bukan mulai dari nol tiap pesan
const TASK_RE = /\b(bikin|bikinin|buat|buatin|buatkan|desain|design|render|post|posting|upload|tayang|revisi|ganti|ubah|edit|hapus|kirim|cariin|carikan|riset|pantau|pantauin|cek|cekin|jadwal|jadwalin|promo|konten|caption|video|feed|carousel|boost|tolong)\b/i;
export const isTask = (t) => TASK_RE.test(t);
export { ESCALATE };
const lastSpeaker = (d) => {
  const r = d.prepare("SELECT agent_id FROM chats WHERE to_id = 'owner' AND ts >= datetime('now', '-20 minutes') ORDER BY id DESC LIMIT 1").get();
  return r?.agent_id && NAMA[r.agent_id] ? r.agent_id : null;
};
function recentTalk(d) {
  const rows = d.prepare("SELECT agent_id, message FROM chats WHERE (agent_id = 'owner' OR to_id = 'owner') AND ts >= datetime('now', '-3 hours') ORDER BY id DESC LIMIT 10").all().reverse();
  if (!rows.length) return '';
  return `\nObrolan Telegram terakhir (lama → baru):\n${rows.map((r) => `- ${r.agent_id === 'owner' ? 'Owner' : NAMA[r.agent_id] ?? r.agent_id}: ${r.message.replace(/\s+/g, ' ').slice(0, 200)}`).join('\n')}\n`;
}
// simpan balasan yang dikirim ke Owner (per pembicara) ke obrolan
function remember(d, html) {
  const byName = Object.fromEntries(Object.entries(NAMA).map(([id, n]) => [n, id]));
  for (const line of html.split('\n')) {
    const m = line.match(/^<b>(.+?)<\/b>: (.*)$/);
    if (m && byName[m[1]]) chat(d, byName[m[1]], 'owner', m[2].replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&'), 'santai');
  }
}

// "Vania: udah jadi" → "<b>Vania</b>: udah jadi"; baris tanpa nama → diucapkan `fallback`
const SPEAKER_RE = new RegExp(`^[*_\\s]*(mbak sari|${[...Object.keys(WHO), ...Object.values(NAMA)].join('|')})[*_\\s]*[:：]\\s*`, 'i');
const nameOf = (n) => { const k = n.toLowerCase().replace('mbak ', ''); return NAMA[WHO[k]] ?? n; };
export function formatReply(text, fallback = 'dir') {
  const lines = replyOf(text).split('\n').map((l) => l.trim()).filter(Boolean);
  let who = NAMA[fallback] ?? 'Andre';
  return lines.map((l) => {
    const m = l.match(SPEAKER_RE);
    if (m) { // pembicara dari divisi lain (mis. Nabila di bot kantor) nggak boleh ikut ngomong di kamar ini → tetap yang bicara sekarang
      const id = WHO[m[1].toLowerCase().replace('mbak ', '')] ?? Object.entries(NAMA).find(([, n]) => n.toLowerCase() === m[1].toLowerCase())?.[0];
      if (!id || homeOf(id) === homeOf(fallback)) who = nameOf(m[1]);
      l = l.slice(m[0].length);
    }
    return `<b>${who}</b>: ${esc(l)}`;
  }).join('\n');
}

export async function handleOwnerMessage(msg, log = console.log, photos = []) {
  // lampiran diunduh SEKALI di awal: voice note / audio → transkrip jadi teks pesan (scripts/media.mjs), sisanya (gambar/video/dokumen) dipakai di bawah
  let pre = [];
  if (photos.length) {
    pre = await fetchMedia(loadEnv().TELEGRAM_BOT_TOKEN, photos.map((id) => ({ id, kind: 'doc' })), 'kantor');
    const spoken = voiceText(pre);
    if (spoken) msg = [msg, spoken].filter(Boolean).join('\n');
  }
  const deaf = deafNote(pre); // voice note yang belum bisa ditranskrip (mesin belum terpasang) → jujur ke Owner
  const isAudio = (f) => f.kind === 'audio';
  photos = photos.filter((_, i) => !isAudio(pre[i] ?? {}));
  pre = pre.filter((f) => !isAudio(f));
  if (deaf && !msg.trim() && !pre.length) { await sayAs('dir', esc(deaf)).catch(() => {}); return { kind: 'voice-unavailable' }; }
  // penjaga kamar: Owner manggil pegawai divisi lain di bot ini → arahkan ke bot yang benar, jangan dijawab orang asing
  const wrong = redirectText('office', addressedAgent(msg));
  if (wrong) { await sayAs('dir', wrong).catch(() => {}); return { kind: 'redirect' }; }
  if (!photos.length && isTradingCommand(msg)) {
    // bot trading sudah aktif → balasan trading cuma di sana, jangan dobel lewat bot marketing
    if (tradingBotOn()) { await sayAs('dir', 'Perintah trading sekarang lewat bot <b>Zaa Office Trading</b> ya Bos, kirim ulang di sana 🙏'); return { kind: 'trading-redirect' }; }
    await handleTrading(msg); return { kind: 'trading' };
  }
  const ttDone = !photos.length && msg.match(/\b(udah|sudah|dah)\b.*\btik\s?tok\b.*?#?(\d+)/i);
  if (ttDone) { // Owner sudah upload manual ke TikTok (videonya dikirim Fikri lewat publish.mjs sendTikTokManual)
    const d = await db();
    const c = d.prepare('SELECT id, title FROM contents WHERE id = ?').get(+ttDone[2]);
    if (!c) { await sayAs('publisher', `Konten #${ttDone[2]} nggak ketemu, Bos 🤔`); return { kind: 'tiktok' }; }
    d.prepare("UPDATE contents SET tiktok_id = COALESCE(tiktok_id, 'manual'), updated_at = datetime('now') WHERE id = ?").run(c.id);
    d.prepare('INSERT INTO activity (agent_id, message) VALUES (?, ?)').run('publisher', `#${c.id} udah diupload Owner ke TikTok 🎵`);
    await sayAs('publisher', `Mantap Bos, #${c.id} "${esc(c.title)}" dicatat udah tayang di TikTok 🎵`);
    return { kind: 'tiktok' };
  }
  if (!photos.length && isStatusQuestion(msg)) {
    await say(await statusReport());
    return { kind: 'status' };
  }
  if (!photos.length && isCall(msg)) return answerCall(msg);
  if (!photos.length && isSmallTalk(msg)) return smallTalk(msg);
  const d = await db();
  // yang jawab: yang dipanggil namanya → kalau nggak ada, yang barusan ngobrol sama Owner (≤20 menit) → Andre
  const mine = (a) => (a && homeOf(a) === 'office' ? a : null);
  const lead = mine(calledAgent(msg)) ?? mine(lastSpeaker(d)) ?? 'dir';
  const task = photos.length > 0 || isTask(msg);
  const history = recentTalk(d);
  chat(d, 'owner', lead, msg || '📷 (kirim gambar contoh)', 'bos');
  if (task) { // tugas produksi: kasih kabar dulu karena bisa makan beberapa menit; obrolan biasa langsung dibalas
    d.prepare("UPDATE agents SET status = 'working', current_task = ?, updated_at = datetime('now') WHERE id = 'dir'").run(`Bagi tugas: ${msg.slice(0, 60)}`);
    chat(d, 'dir', null, 'Oke tim, ada titah dari Bos. Aku bagi tugasnya ya 👇', 'oper');
    await sayAs(lead, lead === 'dir' ? 'Siap Bos! 👌 Aku bagi tugas ke tim dulu, nanti hasilnya aku kabarin di sini.' : 'Siap Bos, aku kerjain! 👌 Nanti aku kabarin hasilnya di sini.').catch(() => {});
  }
  // lampiran dari bot kantor (file_id foto/video/dokumen) + link di pesan → bisa dilihat tim (scripts/media.mjs)
  const files = pre;
  const links = urlsOf(msg).length ? await readLinks(urlsOf(msg), 'kantor') : [];
  const note = mediaNote(files, links) + (deaf ? `
(${deaf})` : ''), refs = files.filter((f) => !f.err);
  // semua pesan non-tugas → Haiku duluan (murah), boleh jawab pertanyaan apa aja; butuh kerja beneran → dioper ke model utama
  if (!task && !refs.length) {
    const chatModel = loadEnv().CHAT_MODEL || 'haiku';
    const light = await haiku(`Kamu tim About Esports (eks Marketing) di Zaa Office, lagi ngobrol dengan Owner (Bos Zamiir) lewat bot Telegram kantor.${history}
Pesan BARU Owner:
"${msg}"${note}
${lead !== 'dir' ? `Yang diajak ngomong: ${NAMA[lead]} (${lead}) — dia yang jawab duluan.
` : ''}Bales natural & singkat, bahasa Indonesia santai ala gamer, sebagai pegawai kantor (pertanyaan soal divisi lain boleh dijawab pegawai marketing yang paling nyambung).
${OFFICE}
${ANSWER_ANY}
Kalau pesannya minta BIKIN/UBAH sesuatu (konten, jadwal, riset berita panjang, tugas pantau) atau butuh lebih dari 2 pencarian web: JANGAN dikerjakan, cukup tulis persis ${ESCALATE} lalu berhenti.
Akhiri dengan baris "BALASAN:" lalu 1–3 baris, TIAP baris diawali nama pegawai: "Nama: pesan".`);
    if (light.ok && !light.text.includes(ESCALATE)) {
      const reply = formatReply(light.text, lead);
      await say(reply).catch(() => {});
      remember(d, reply);
      return { kind: 'talk', ok: true, model: chatModel };
    }
    log(light.ok ? 'obrolan dioper ke model utama (eskalasi)' : `model chat gagal, pakai model utama: ${light.text.slice(0, 200)}`);
  }
  const r = await claude(`Kamu tim About Esports (eks Marketing, media esports; web top up zataa.my.id lagi mati → nol promo) di Zaa Office, folder ini.${history}
Pesan BARU Owner (Bos Zamiir) lewat Telegram:\n"${msg || '(cuma kirim lampiran)'}"${note}
${lead !== 'dir' ? `Yang diajak ngomong / pegang: ${NAMA[lead]} (${lead}) — dia yang jawab duluan di BALASAN.\n` : ''}Baca pesan ini SESUAI KONTEKS obrolan di atas. Kalau cuma ngobrol, nyambung obrolan, atau ngasih info (bukan nyuruh bikin sesuatu): JANGAN bagi tugas / bikin konten, cukup bales natural sebagai pegawai itu (boleh catat infonya kalau relevan, mis. update skor ke followup yang ada).

${RULES}`);
  if (task) d.prepare("UPDATE agents SET status = 'done', updated_at = datetime('now') WHERE id = 'dir'").run();
  await syncMonitor();
  if (!r.ok) {
    log(`tugas owner gagal: ${r.text.slice(0, 300)}`);
    await sayAs(lead, `⚠️ Maaf Bos, belum bisa ngerjain itu otomatis (${esc(r.text.slice(0, 150))}).`).catch(() => {});
    return { kind: 'task', ok: false };
  }
  const reply = formatReply(r.text, lead);
  await say(reply).catch(() => {});
  remember(d, reply);
  return { kind: task ? 'task' : 'talk', ok: true };
}

// selama masih ada tugas pantau, Salsa tetap di laptop (lewat jam kantor = lembur); beres → santai lagi
const FOLLOWUP_SQL = `CREATE TABLE IF NOT EXISTS followups (id INTEGER PRIMARY KEY AUTOINCREMENT, note TEXT NOT NULL, due_at TEXT NOT NULL,
    done INTEGER NOT NULL DEFAULT 0, created_at TEXT DEFAULT (datetime('now')))`;
export async function syncMonitor() {
  const d = await db();
  d.exec(FOLLOWUP_SQL);
  const open = d.prepare('SELECT note, due_at FROM followups WHERE done = 0 ORDER BY due_at LIMIT 1').get();
  const cur = d.prepare("SELECT status, current_task FROM agents WHERE id = 'researcher'").get();
  if (open) {
    const next = new Date(`${open.due_at.replace(' ', 'T')}Z`).toLocaleTimeString('id-ID', { timeZone: 'Asia/Makassar', hour: '2-digit', minute: '2-digit' });
    const task = `Mantau: ${open.note.split(/[.\n]/)[0].slice(0, 50)} (cek lagi ${next})`;
    if (cur?.current_task !== task) d.prepare("UPDATE agents SET status = 'working', current_task = ?, updated_at = datetime('now') WHERE id = 'researcher'").run(task);
  } else if (cur?.status === 'working' && cur.current_task?.startsWith('Mantau')) {
    d.prepare("UPDATE agents SET status = 'done', current_task = 'Pantauan beres', updated_at = datetime('now') WHERE id = 'researcher'").run();
    chat(d, 'researcher', null, 'Pantauan kelar! Akhirnya bisa istirahat 😮‍💨', 'santai');
  }
}

// ---------- keputusan Owner dari tombol Telegram yang butuh kerja tim (plan, ide briefing, promo harga)
async function team(intro, task, log, lead = 'dir', { env, minutes, quiet = false } = {}) {
  const r = await claude(`Kamu tim About Esports (eks Marketing, media esports; web top up zataa.my.id lagi mati → nol promo) di Zaa Office, folder ini. ${intro}\n\n${task}\n\n${RULES}`, minutes, { env });
  if (!r.ok) {
    log(`tugas tim gagal: ${r.text.slice(0, 300)}`);
    if (!quiet) await sayAs(lead, `⚠️ Tim belum bisa ngerjain otomatis (${esc(r.text.slice(0, 150))}). Dilanjut di sesi harian.`).catch(() => {});
    return false;
  }
  const reply = formatReply(r.text, lead);
  await say(reply).catch(() => {});
  remember(await db(), reply);
  return true;
}

export async function handleDecision(x, log = console.log) {
  const d = await db();
  if (x.action === 'plan_approve') {
    chat(d, 'dir', null, 'Plan minggu ini udah di-ACC Bos! Gas produksi konten hari ini 🔥', 'oper');
    return team('Owner baru saja APPROVE plan mingguan.', `Produksi konten HARI INI sesuai plan (node scripts/office.mjs content list): Tiara isi teks, Vania/Dimas render, Fikri QA lalu node scripts/approval.mjs submit <id> untuk tiap konten. Jangan bikin plan baru.`, log);
  }
  if (x.action === 'plan_revision') {
    const refs = await downloadPhotos(x.photos ?? []);
    chat(d, 'dir', null, 'Plan-nya diminta revisi sama Bos, aku benerin dulu ya 📝', 'oper');
    return team(`Owner minta REVISI plan mingguan (campaign id ${x.id}): "${x.note}"${photoNote(refs)}`,
      'Andre revisi plan sesuai catatan (baca office/roles/dir.md), simpan lagi dengan node scripts/office.mjs campaign <plan.json> (slot lama yang belum dikerjakan otomatis diganti), lalu kirim ulang: node scripts/approval.mjs plan. Jangan produksi konten sebelum plan di-approve.', log);
  }
  if (x.action === 'idea_approve') {
    const ids = String(x.note || x.id).split(',').map(Number).filter(Boolean);
    const rows = ids.map((id) => d.prepare('SELECT * FROM ideas WHERE id = ?').get(id)).filter(Boolean);
    if (!rows.length) return false;
    chat(d, 'dir', null, `Bos ACC ${rows.length} ide tambahan! ${rows.map((r) => `"${r.title}"`).join(' & ')} 🎉`, 'oper');
    await sayAs('dir', `Siap Bos, ${rows.length} ide di-ACC: ${rows.map((r) => `${r.format === 'video' ? '🎬' : '🖼️'} ${esc(r.title)} (${SLOT[r.slot] ?? '?'} WIB)`).join(', ')}. Tim langsung produksi 🔥`).catch(() => {});
    const list = rows.map((r) => `- idea id ${r.id}: ${r.format === 'video' ? 'VIDEO' : 'FEED'} "${r.title}" — ${r.concept ?? ''} (dari ${r.agent_id}${r.game ? `, game ${r.game}` : ''}${r.pillar ? `, pilar ${r.pillar}` : ''}) → format "${r.format === 'video' ? 'video' : 'feed'}", slot "${r.slot ?? (r.format === 'video' ? 'sore' : 'pagi')}"`).join('\n');
    if (rows.every((r) => r.sesi)) { // dari sesi riset (22 Nov 2026): dibuat → QA → TAYANG LANGSUNG, tanpa approval kedua
      return team(`Owner APPROVE berita hangat hasil sesi riset ${rows[0].sesi}:\n` + rows.map((r) => `- idea id ${r.id}: ${r.format === 'video' ? 'VIDEO' : 'FEED'} "${r.title}" — ${r.concept ?? ''} (game ${r.game ?? '-'}, sumber: ${r.sources ?? '-'})`).join('\n'),
        'Untuk tiap ide, SEKARANG juga (berita cepat basi), IG dimatikan Owner → SEMUA jadi VIDEO film lemo-opuscar (office/film.md, tayang TikTok + YouTube), gaya sesuai tema: caption-news (berita/hasil), telestrator (analisis/tips), game-show (kuis/prediksi): node scripts/film.mjs new <slug> --brand=esports --pillar=<pilar>, salin film contoh gaya itu yang dicetak film.mjs new ("example", film esports yang sudah tayang; kontrak lines.json + dur.json + karaoke caption) dan ganti cerita/adegan (baca ~/lemo-opuscar/styles/<gaya>/STYLE.md; logo tim/foto pemain dari roster.mjs disalin ke folder film), node scripts/film.mjs check films/<slug>. Lalu node scripts/office.mjs content new \'{"format":"video","slot":"kilat","auto":1,"game":"...","pillar":"news","title":"..."}\' (auto:1 WAJIB = tayang otomatis setelah QA lolos), content set <id> dengan data_json {"film":"films/<slug>"} + caption + sources (>=2 sumber, rumor ditulis rumor; nol promo/harga/top up), lalu node scripts/render.mjs <id> (antre render laptop; laptop otomatis submit → QA lolos = tayang & Owner dikabari). Catat: node scripts/office.mjs idea done <idea_id> <content_id>. Jangan tunggu approval kedua.', log);
    }
    return team('Owner APPROVE ide konten tambahan hasil briefing pagi:\n' + list,
      'Untuk tiap ide: buat konten baru (node scripts/office.mjs content new \'{"format":"<format>","slot":"<slot>","game":"...","pillar":"...","title":"..."}\'), Tiara isi teks, Vania render feed / Dimas render video (node scripts/render.mjs <id>), Fikri QA lalu node scripts/approval.mjs submit <id> (video bersuara OmniVoice otomatis dirender & dikirim laptop), dan catat: node scripts/office.mjs idea done <idea_id> <content_id>.', log);
  }
  if (x.action === 'idea_skip') { // Owner ❌ semua ide → ronde baru: semua pegawai marketing cari ide lagi, Andre pilih 3, kirim ulang
    const day = d.prepare('SELECT day FROM ideas WHERE id = ?').get(x.id)?.day;
    if (!day) return false;
    const sesiRow = d.prepare('SELECT sesi FROM ideas WHERE id = ?').get(x.id);
    if (sesiRow?.sesi) { // sesi riset ditolak semua → cari berita lain sekarang (antre di tabel redo, dikerjakan runRedo)
      d.prepare("UPDATE ideas SET status = 'skipped' WHERE day = ? AND sesi = ? AND status IN ('pitched', 'proposed')").run(day, sesiRow.sesi);
      await sayAs('dir', getRedo(d, 'ideas', x.id)
        ? `Siap Bos, riset sesi ${sesiRow.sesi} ditolak semua. Tim langsung cari berita lain, nanti aku kirim lagi ke sini 🔄`
        : `Siap Bos, riset sesi ${sesiRow.sesi} ditolak semua. Pencarian penggantinya udah mentok, lanjut di sesi riset berikutnya 🙏`).catch(() => {});
      return true;
    }
    const old =d.prepare("SELECT title, format FROM ideas WHERE day = ? ORDER BY id").all(day);
    d.prepare("UPDATE ideas SET status = 'skipped' WHERE day = ? AND status = 'pitched'").run(day); // ide ronde lama yang nggak kepilih nggak boleh diajukan lagi
    const round = Math.ceil(d.prepare('SELECT COUNT(*) n FROM ideas WHERE day = ? AND chosen = 1').get(day).n / 3);
    if (round >= MAX_IDEA_ROUNDS) {
      await sayAs('dir', `Oke Bos, ide tambahan ronde ${round} juga ditolak. Hari ini udah ${round} ronde, ide tambahan aku stop dulu ya biar tim fokus konten plan. Kalau ada arahan tema, kabarin aja 🙏`).catch(() => {});
      return true;
    }
    chat(d, 'dir', null, 'Ide tambahan ditolak semua sama Bos. Tim, cari ide baru ya, kumpulin ke aku 💡', 'oper');
    await sayAs('dir', `Siap Bos, ide ronde ${round} ditolak semua. Tim langsung cari ide baru, nanti aku pilih 3 (2 feed + 1 video) terus kirim lagi ke sini 💡`).catch(() => {});
    return team(`Owner MENOLAK SEMUA ide konten tambahan hari ini (ronde ${round}). Ide yang sudah pernah diajukan hari ini (JANGAN diulang / dimirip-miripin):\n${old.map((o) => `- [${o.format}] ${o.title}`).join('\n')}`,
      `Ronde ${round + 1}: tiap pegawai marketing (Salsa, Tiara, Vania, Dimas, Fikri, Fahriah, Raka, Budi) pitching 1 ide BARU yang beda sudut pandang (baca office/roles/dir.md bagian briefing), minimal 2 ide berformat video. Simpan: node scripts/office.mjs idea add ideas.json ([{agent, title, concept, format: "feed"|"video", game, pillar}]). Andre pilih 3 (2 feed + 1 video): node scripts/office.mjs idea pick <id1> <id2> <id3>, lalu kirim: node scripts/approval.mjs ideas. JANGAN produksi kontennya sebelum Owner ✅. Riset web maks 2 pencarian.`, log);
  }
  if (x.action === 'price_promo') {
    const snap = d.prepare('SELECT * FROM price_snapshots WHERE id = ?').get(x.id);
    chat(d, 'price', 'copywriter', 'Tiara, harga di web berubah nih, Bos minta dibikinin konten promo! 💰', 'oper');
    return team(`Budi (Price Watcher) nemu perubahan harga di zataa.my.id dan Owner minta dibikinin konten promo. Perubahan:\n${snap?.diff ?? '(cek ulang web)'}`,
      'Cek ulang harga langsung di zataa.my.id (WebFetch), lalu bikin 1 konten feed promo slot "kilat" (content new), Tiara isi teks, Vania render, Fikri QA lalu node scripts/approval.mjs submit <id>. Angka harga WAJIB sesuai web hari ini.', log, 'price');
  }
  return false;
}

// ---------- ❌ Owner di bot kantor → cari konten / berita pengganti (antrean tabel redo, tahan restart; dipanggil watcher tiap menit)
export async function runRedo(log = console.log) {
  const d = await db();
  if ((await import('./owner-ctl.mjs')).isPaused(d, 'esports')) return null; // dijeda Owner: pengganti nunggu sampai dilanjut
  const job = claimRedo(d, 'esports');
  if (!job) return null;
  if (job.result) { doneRedo(d, job.id); return { id: job.id, ok: true }; } // keburu dibuat sebelum prosesnya mati
  const resume = job.tries ? '\nPercobaan sebelumnya gagal: kalau sudah ada film setengah jadi di films/ buat pengganti ini, lanjutkan itu.' : '';
  const env = { [REDO_ENV[job.kind]]: String(job.ref) };
  let ok = false, empty = false;
  try {
    if (job.kind === 'content') {
      const c = d.prepare('SELECT * FROM contents WHERE id = ?').get(job.ref);
      if (c?.status !== 'rejected') { doneRedo(d, job.id); return { id: job.id, ok: true }; }
      log(`cari pengganti konten #${c.id}`);
      await team(`Owner MENOLAK konten #${c.id} "${c.title}". Bikin konten PENGGANTI dengan berita / topik LAIN (jangan angle yang sama).${resume}`,
        `Salsa cari berita hangat lain (node scripts/feeds.mjs dulu, lalu maks 3 pencarian web, >=2 sumber; cek office.mjs brief researcher biar nggak dobel). Andre pilih 1. Bikin VIDEO film lemo-opuscar (office/film.md): node scripts/film.mjs new <slug> --brand=esports --pillar=<pilar> → lines.json + film.js → node scripts/film.mjs check films/<slug> → node scripts/office.mjs content new '{"format":"video","slot":"kilat","game":"...","pillar":"...","title":"..."}' (TANPA auto: pengganti tetap nunggu ✅ Owner) → content set <id> dengan data_json {"film":"films/<slug>"} + caption + sources → node scripts/render.mjs <id> (laptop render lalu kirim ke Owner).`,
        log, 'dir', { env, minutes: 60, quiet: true });
      ok = !!redoResult(d, job.id);
    } else {
      const first = d.prepare('SELECT day, sesi FROM ideas WHERE id = ?').get(job.ref);
      const today = wita(new Date()).date;
      if (!first || first.day !== today) { doneRedo(d, job.id); return { id: job.id, ok: true }; } // berita kemarin sudah basi
      const old = d.prepare('SELECT title FROM ideas WHERE day = ?').all(today).map((r) => `- ${r.title}`).join('\n');
      log(`cari berita pengganti sesi ${first.sesi}`);
      ok = await team(`Owner MENOLAK SEMUA berita sesi riset ${first.sesi}. Cari berita LAIN sekarang. Yang sudah diajukan hari ini (JANGAN diulang / dimirip-miripkan):\n${old}${resume}`,
        `Ikuti office/daily.md §1 langkah 1–3 untuk sesi "${first.sesi}": Salsa riset (node scripts/feeds.mjs dulu, maks 3 pencarian web, >=2 sumber) → node scripts/office.mjs idea add ideas.json (sesi:"${first.sesi}" + sources) → Andre pilih 1 (idea pick) → node scripts/approval.mjs ideas. JANGAN produksi sebelum Owner ✅. Kalau memang nggak ada berita lain yang layak: jangan kirim apa-apa, bilang jujur di BALASAN.`,
        log, 'dir', { env, minutes: 30, quiet: true });
      empty = ok && !redoResult(d, job.id); // sudah dicari tapi nggak ada berita layak → selesai, jangan buang token
    }
  } catch (e) { log(`pengganti gagal: ${e.message}`); }
  if (ok) {
    doneRedo(d, job.id);
    log(`pengganti ${job.kind} #${job.ref} beres${empty ? ' (nggak ada berita baru)' : ''}`);
  } else {
    const f = failRedo(d, job.id);
    log(`pengganti ${job.kind} #${job.ref} gagal (percobaan ${f.tries})`);
    await sayAs('dir', f.wait ? `⚠️ Pengganti buat yang Bos tolak belum jadi, aku coba lagi ${f.wait} menit lagi.` : `⚠️ Pengganti buat yang Bos tolak gagal ${f.tries}×. Perlu dicek manual, Bos.`).catch(() => {});
  }
  return { id: job.id, ok };
}

// ---------- tugas pantau yang dijadwalkan Claude (office.mjs followup)
export async function runFollowups(log = console.log) {
  const d = await db();
  d.exec(FOLLOWUP_SQL);
  const due = d.prepare("SELECT * FROM followups WHERE done = 0 AND due_at <= datetime('now') ORDER BY id LIMIT 1").get();
  if (!due) return null;
  d.prepare('UPDATE followups SET done = 1 WHERE id = ?').run(due.id);
  const used = d.prepare("SELECT COUNT(*) n FROM followups WHERE done = 1 AND date(due_at, '+8 hours') = date('now', '+8 hours')").get().n;
  if (used > MAX_FOLLOWUPS_PER_DAY) {
    await sayAs('researcher', `⏸️ Pantauan dihentikan dulu (batas ${MAX_FOLLOWUPS_PER_DAY}×/hari biar hemat). Catatan terakhir: ${esc(due.note.slice(0, 200))}`).catch(() => {});
    return { id: due.id, skipped: true };
  }
  log(`followup #${due.id}: ${due.note.slice(0, 80)}`);
  const r = await claude(`Kamu tim About Esports (eks Marketing, media esports; web top up zataa.my.id lagi mati → nol promo) di Zaa Office, folder ini. Ini LANJUTAN tugas pantau dari Owner yang kamu jadwalkan sendiri:\n"${due.note}"\nCek lagi sekarang. Kalau sudah ada hasil: kerjakan sesuai permintaan awal. Kalau belum: jadwalkan followup lagi (maks sampai acaranya selesai). Kalau tidak ada yang baru, jangan kirim apa-apa dan tulis "BALASAN: -".\n\n${RULES}`);
  await syncMonitor();
  const reply = r.ok ? replyOf(r.text) : '';
  if (reply && reply !== '-') { const out = formatReply(r.text, 'researcher'); await say(out).catch(() => {}); remember(d, out); }
  return { id: due.id, ok: r.ok };
}

const isMain = process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1];
if (isMain) {
  const msg = process.argv.slice(2).join(' ');
  if (msg === 'status') console.log((await statusReport()).replace(/<[^>]+>/g, ''));
  else if (msg) console.log(await handleOwnerMessage(msg));
  else console.log('pakai: ask.mjs "<pesan>" | status');
}
