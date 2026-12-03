#!/usr/bin/env node
// Watcher approval (tanpa AI, 0 token saat diam): tiap 60 dtk proses keputusan Owner dari bot kantor (scripts/office-bot.mjs; dulu n8n).
// Revisi → jalankan Claude Code CLI untuk memperbaiki + render ulang → kirim lagi ke Telegram.
// Approved → auto-post ke IG/TikTok saat jam slot (scripts/publish.mjs). Pesan bebas Owner → scripts/ask.mjs.
// Bot terpisah: Nabila keuangan (finance-bot.mjs), chit-chat Owner ↔ pegawai (chitchat-bot.mjs) & YouTube Shorts @zataashortbot (shorts-bot.mjs).
//   node scripts/watch.mjs          (biarkan jalan; di VPS = service systemd scripts/vps/zataa-watcher.service)
//   node scripts/watch.mjs --once   (sekali cek, untuk tes)
process.removeAllListeners('warning');
import { spawn, execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { poll, submit, sayAs, loadEnv, downloadPhotos, photoNote } from './approval.mjs';
import { publishDue, tiktokExport, isTiktokCommand, tiktokCommand } from './publish.mjs';
import { revisionText } from './chatter.mjs';
import { adsReady, propose, runApproved } from './boost.mjs';
import { handleOwnerMessage, handleDecision, runFollowups, runRedo, syncMonitor } from './ask.mjs';
import { startFinanceBot } from './finance-bot.mjs';
import { startOfficeBot } from './office-bot.mjs';
import { startChitchatBot } from './chitchat-bot.mjs';
import { startWebApi } from './web-api.mjs';
import { startShortsBot } from './shorts-bot.mjs';

// Bot divisi lain = proses anak watcher (modul beda), mati → hidup lagi 30 dtk:
//   Zaa Story & Marvel Talk pakai shorts-bot.mjs yang sama (--brand=…), Zaa Clips pakai clipper.mjs bot.
// Token bot belum diisi di .env → dicek ulang tiap 10 menit (isi token = langsung nyala tanpa restart).
function startChild(tag, args, tokenEnv = null) {
  if (tokenEnv && !loadEnv()[tokenEnv]) return void setTimeout(() => startChild(tag, args, tokenEnv), 600_000);
  const p = spawn(process.execPath, [join(ROOT, 'scripts', args[0]), ...args.slice(1)], { cwd: ROOT, windowsHide: true });
  const pipe = (b) => String(b).split(/\n/).filter((l) => l.trim()).forEach((l) => log(`[${tag}] ${l}`));
  p.stdout.on('data', pipe); p.stderr.on('data', pipe);
  p.on('exit', (code) => { log(`[${tag}] bot berhenti (kode ${code}), nyala lagi 30 dtk`); setTimeout(() => startChild(tag, args, tokenEnv), 30_000); });
}
import { fetchMedia, readLinks, urlsOf, mediaNote } from './media.mjs';
import { analystTick } from './analyst.mjs';
import { rosterTick } from './roster.mjs';
import { engageTick } from './engage.mjs';
import { remindTick } from './approval-remind.mjs';
import { socialsTick } from './socials.mjs';
import { learnTick } from './learn.mjs';
import { priceTick, storeOn } from './price.mjs';
import { limitsTick } from './limits.mjs';
import { costsTick } from './control.mjs';
import { laptopFallback } from './laptop-fallback.mjs';
import { beat } from './health.mjs';
import { markCode, holdReload } from './reload.mjs';

markCode(); // versi kode proses ini, buat auto-reload (reload.mjs)

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const EVERY = 60_000;
// tanggal + jam WITA: watcher.log nyambung berhari-hari, tanpa tanggal error lama kebaca seperti baru
const stamp = () => new Date().toLocaleString('sv-SE', { timeZone: 'Asia/Makassar' }).slice(5, 16);
const log = (m) => console.log(`[${stamp()}] ${m}`);
const busy = new Set();

const office = (...a) => { try { return execFileSync(process.execPath, ['scripts/office.mjs', ...a], { cwd: ROOT, encoding: 'utf8' }); } catch { return ''; } };
const exportState = () => office('export');
// status pegawai di dashboard: yang ngerjain revisi balik ke meja (status 'working'), kelar → 'done'
const crew = (id) => {
  let c = {};
  try { c = JSON.parse(office('content', 'get', String(id))) ?? {}; } catch { /* abaikan */ }
  return { maker: c.format === 'video' ? 'video' : 'designer', title: c.title ?? `konten #${id}` };
};
const setAgent = (agent, status, task) => office('agent', agent, status, task);
const note = (agent, msg) => office('log', agent, msg);

function claude(prompt) {
  const bin = loadEnv().CLAUDE_BIN || 'claude';
  const release = holdReload(45);
  return new Promise((done) => {
    const resolve = (r) => { release(); done(r); };
    const lemo = loadEnv().LEMO_LIB || join(process.env.HOME || process.env.USERPROFILE || '', 'lemo-opuscar');   // film lemo-opuscar (office/film.md)
    const args = ['-p', '--permission-mode', 'acceptEdits', ...(existsSync(lemo) ? ['--add-dir', lemo] : []), '--allowedTools', 'Bash(node:*)', 'Read', 'Edit', 'Write', 'Glob', 'Grep', 'Skill'];
    const p = spawn(bin, args, { cwd: ROOT, shell: process.platform === 'win32', windowsHide: true });
    let outText = '', errText = '';
    p.stdout.on('data', (b) => { outText += b; });
    p.stderr.on('data', (b) => { errText += b; });
    p.on('error', (e) => resolve({ ok: false, text: e.message }));
    p.on('close', (code) => resolve({ ok: code === 0, text: (code === 0 ? outText : errText || outText).trim() }));
    p.stdin.end(prompt);
  });
}

async function revise(x) {
  busy.add(x.id);
  log(`revisi #${x.id}: ${x.note}`);
  const { maker, title } = crew(x.id);
  const task = `Revisi #${x.id}: ${title}`;
  setAgent('copywriter', 'working', task);
  setAgent(maker, 'working', task);
  note(maker, `Balik ke komputer, ngerjain revisi #${x.id}`);
  office('chat', maker, 'all', 'curhat', revisionText());
  exportState();
  await sayAs('copywriter', `🛠️ Revisi #${x.id} lagi dikerjain…${x.photos?.length ? ` (📷 ${x.photos.length} contoh desain ikut dibaca)` : ''}`).catch(() => {});
  // lampiran revisi (foto/video/dokumen) + link di catatan → scripts/media.mjs
  const files = (x.photos ?? []).length ? await fetchMedia(loadEnv().TELEGRAM_BOT_TOKEN, x.photos.map((id) => ({ id, kind: 'doc' })), 'kantor') : [];
  const links = urlsOf(x.note).length ? await readLinks(urlsOf(x.note), 'kantor') : [];
  const prompt = `Kamu tim About Esports (eks Marketing, media esports; web top up zataa.my.id lagi mati → nol promo) di Zaa Office, folder ini. Owner minta REVISI konten #${x.id}:
"${x.note || '(tanpa teks — ikuti lampiran contoh)'}"${mediaNote(files, links)}

Langkah:
1. Baca CLAUDE.md seperlunya, lalu office/roles/copywriter.md dan office/roles/designer.md (atau office/roles/video.md kalau formatnya video). Skema template: templates/README.md.
2. node scripts/office.mjs content get ${x.id}
3. Kalau data_json punya "film" (film lemo-opuscar, office/film.md): ubah file di folder film itu (lines.json naskah, film.js adegan) lalu node scripts/film.mjs check <folder>. Kalau tidak: ubah data_json / template. Caption/hashtags/sumber lewat file JSON sementara: node scripts/office.mjs content set ${x.id} <file.json>. Patuhi aturan konten di CLAUDE.md (nol promo/harga/top up, CTA follow/komen).
4. node scripts/render.mjs ${x.id} (film/video suara laptop → otomatis antre render laptop, jangan tunggu). Konten non-film: buka 1 gambar hasil & pastikan rapi.
5. JANGAN kirim ke Telegram dan jangan ubah konten lain.
Akhiri jawaban dengan SATU kalimat ringkas (bahasa santai) tentang apa yang diubah.`;
  const r = await claude(prompt);
  setAgent('copywriter', 'done', task);
  if (!r.ok) {
    log(`claude gagal: ${r.text.slice(0, 300)}`);
    setAgent(maker, 'done', task);
    note(maker, `Revisi #${x.id} ketunda, lanjut di sesi harian`);
    await sayAs('copywriter', `⚠️ Revisi #${x.id} belum bisa dikerjain otomatis (Claude Code CLI: ${r.text.slice(0, 150)}). Dikerjain di sesi harian berikutnya.`).catch(() => {});
  } else {
    const summary = r.text.split('\n').filter(Boolean).pop() ?? '';
    setAgent(maker, 'done', task);
    note(maker, `Revisi #${x.id} kelar: ${summary.slice(0, 120)}`);
    let queued = false; // video suara OmniVoice → laptop yang render & kirim (laptop mati = nunggu)
    try { queued = JSON.parse(JSON.parse(office('content', 'get', String(x.id))).data_json ?? '{}')._laptop != null; } catch { /* abaikan */ }
    if (queued) await sayAs('video', `🎙️ Revisi #${x.id} kelar, videonya dirender di laptop (suara natural) lalu dikirim otomatis.`).catch(() => {});
    else {
    setAgent('publisher', 'working', `QA & kirim ulang #${x.id}`);
    exportState();
    try { await submit(x.id, { note: `Hasil revisi: ${summary}` }); log(`#${x.id} dikirim ulang`); setAgent('publisher', 'waiting', `#${x.id} ${title}`); }
    catch (e) { log(`submit gagal: ${e.message}`); setAgent('publisher', 'done'); await sayAs('publisher', `⚠️ Revisi #${x.id} selesai tapi gagal dikirim: ${e.message}`).catch(() => {}); }
    }
  }
  exportState();
  busy.delete(x.id);
}

// auto-post konten approved begitu jam slot (WIB) lewat; aktif kalau IG + GitHub Pages sudah lengkap di .env
let posting = false;
async function autopost() {
  const e = loadEnv();
  if (posting || !e.IG_ACCESS_TOKEN || !e.IG_USER_ID || !e.PUBLIC_BASE_URL || e.AUTOPOST === 'off') return;
  posting = true;
  try {
    for (const r of await publishDue()) {
      log(r.ok ? `#${r.id} tayang: ${r.posted.join(' + ')}` : `#${r.id} gagal posting: ${r.errors.join(' | ')}`);
      beat('publish', r.ok, r.ok ? `#${r.id} tayang` : `#${r.id}: ${r.errors.join(' | ')}`);
    }
  } catch (e) { log(`auto-post gagal: ${e.message}`); beat('publish', false, e.message); }
  posting = false;
  exportState();
}

// Fahriah: usul boost sekali sehari + pasang iklan yang sudah di-✅ Owner (aktif kalau setelan iklan lengkap di .env)
let boosting = false;
async function ads() {
  if (boosting) return;
  if (!adsReady()) return beat('ads', null, loadEnv().ADS_PAUSE !== '0' ? 'libur (iklan Meta belum bisa)' : 'setelan iklan belum lengkap', 'paused');
  boosting = true;
  try {
    for (const r of await runApproved()) log(r.ok ? `boost B${r.id} jalan` : `boost B${r.id} gagal: ${r.error}`);
    const p = await propose();
    if (p.proposed) log(`usul boost B${p.proposed} (#${p.content})`);
  } catch (e) { log(`boost gagal: ${e.message}`); }
  boosting = false;
  exportState();
}

// pesan bebas Owner di Telegram (tanya status / kasih tugas) + tugas pantau terjadwal — dikerjakan satu per satu
const inbox = [];
let talking = false;
async function talk() {
  if (talking) return;
  talking = true;
  try {
    while (inbox.length) {
      const item = inbox.shift();
      if (item.decision) {
        log(`keputusan owner: ${item.decision.action} #${item.decision.id}`);
        await handleDecision(item.decision, log);
        exportState();
        continue;
      }
      const { msg, photos } = item;
      log(`pesan owner: ${msg.slice(0, 80)}${photos.length ? ` (+${photos.length} foto)` : ''}`);
      const r = await handleOwnerMessage(msg, log, photos);
      log(`pesan owner beres (${r.kind}${r.ok === false ? ', gagal' : ''})`);
      exportState();
    }
    const g = await runRedo(log);
    if (g) exportState();
    const f = await runFollowups(log);
    await syncMonitor();
    if (f) exportState();
  } catch (e) { log(`chat gagal: ${e.message}`); }
  talking = false;
}

// GitHub Pages: push state.json tiap 10 menit kalau ada perubahan (status pegawai, aktivitas, chit-chat). 0 token.
const SYNC_EVERY = 10 * 60_000;
const PAGES_DATA = () => ['docs/data/state.json', 'docs/data/tiktok.json', 'docs/data/socials.json', 'docs/data/trend.json', 'docs/data/health.json', 'docs/data/api.json', 'docs/data/progress.json', 'docs/data/costs.json'].filter((f) => existsSync(join(ROOT, f)));
async function syncPages() {
  if (posting) return; // publish.mjs juga lagi push media, jangan tabrakan
  const git = (...a) => execFileSync('git', a, { cwd: ROOT, encoding: 'utf8', windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
  try {
    exportState();
    if (loadEnv().TIKTOK_REFRESH_TOKEN) await tiktokExport().catch((e) => log(`studio tiktok.json gagal: ${e.message}`));
    if (!git('status', '--porcelain', '--', ...PAGES_DATA()).trim()) return;
    git('add', '--', ...PAGES_DATA());
    git('commit', '-m', 'state: update dashboard', '--', ...PAGES_DATA());
    git('pull', '--rebase', '--autostash', '-q'); // repo juga di-push dari laptop → hindari non-fast-forward
    git('push');
    log('state.json ke-push ke GitHub Pages');
  } catch (e) { log(`push state gagal: ${String(e.stderr || e.message).trim().split('\n').pop()}`); }
}

// Raka (data IG tiap 3 jam + laporan Minggu) & Budi (cek harga tiap 2 jam) — tanpa AI
let crunching = false;
async function staff() {
  if (crunching) return;
  crunching = true;
  try {
    const a = await analystTick();
    if (a) { log(`raka: ${JSON.stringify(a)}`); beat('analyst', true, JSON.stringify(a)); }
    const p = await priceTick();
    if (!storeOn()) beat('price', null, 'libur (web top up mati, STORE_ON=1 buat nyalain)', 'paused');
    if (p) {
      log(`budi: ${JSON.stringify(p).slice(0, 200)}`);
      const bad = p.filter((x) => x.error);
      beat('price', !bad.length, bad.length ? bad.map((x) => `${x.url.split('/').pop()}: ${x.error}`).join(' · ') : `${p.length} halaman kebaca`);
    }
    const l = await limitsTick().catch((e) => log(`cek limit gagal: ${e.message}`));
    if (l) log(`limit claude: ${JSON.stringify(l)}`);
    const co = await costsTick().catch((e) => log(`biaya & kuota gagal: ${e.message}`)); // docs/data/costs.json, 1×/jam
    if (co) log(`biaya: ${JSON.stringify(co)}`);
    const so = await socialsTick().catch((e) => { log(`analytics sosmed gagal: ${e.message}`); beat('socials', false, e.message); });
    if (so) { log(`analytics sosmed: ${JSON.stringify(so)}`); beat('socials', true, 'data akun ketarik'); }
    const lr = await learnTick(log).catch((e) => log(`loop belajar gagal: ${e.message}`)); // views per video → eksperimen → laporan belajar Minggu
    if (lr) log(`belajar: ${JSON.stringify(lr).slice(0, 300)}`);
    if (a || p) exportState();
  } catch (e) { log(`raka/budi gagal: ${e.message}`); beat('analyst', false, e.message); }
  crunching = false;
}

// Salsa: update database logo tim & foto pemain tiap tanggal 1 (Liquipedia, ±30 menit, 0 token) → jalan sendiri
let rostering = false;
async function roster() {
  if (rostering) return;
  rostering = true;
  try {
    const r = await rosterTick();
    if (r) log(`salsa roster: ${JSON.stringify(r)}`);
  } catch (e) { log(`salsa roster gagal: ${e.message}`); }
  rostering = false;
}

// Fikri: draf IG Story harian + balasan komen buat Owner posting manual (Haiku, bisa ±3 menit → jalan sendiri)
let engaging = false;
async function engage() {
  if (engaging) return;
  engaging = true;
  try {
    const r = await engageTick();
    if (r) { log(`fikri engage: ${JSON.stringify(r)}`); exportState(); }
  } catch (e) { log(`fikri engage gagal: ${e.message}`); }
  engaging = false;
}

async function tick() {
  autopost();
  ads();
  talk();
  staff();
  engage();
  remindTick(log).catch((e) => log(`pengingat approval gagal: ${e.message}`));
  roster();
  beat('watcher', true, 'jalan');
  laptopFallback(log).catch((e) => log(`fallback laptop gagal: ${e.message}`));
  try {
    const got = await poll().then((r) => { beat('n8n', true, 'nyambung'); return r; }, (e) => { beat('n8n', false, e.message); throw e; });
    if (!got.length) return;
    log(`${got.length} keputusan baru`);
    // Owner udah mutusin → Fikri nggak nunggu approval lagi
    if (got.some((g) => ['approve', 'reject'].includes(g.action))) setAgent('publisher', 'done');
    if (got.some((g) => g.action === 'boost_skip')) setAgent('ads', 'done');
    // tombol Zataa Studio (TIKTOK LOGIN / TIKTOK POST) → langsung dikerjakan Fikri, tanpa AI
    for (const g of got.filter((x) => x.action === 'chat' && isTiktokCommand(x.note ?? ''))) {
      log(`perintah studio: ${g.note.split('\n')[0].slice(0, 80)}`);
      tiktokCommand(g.note).then((r) => log(`studio beres: ${JSON.stringify(r)}`), (e) => log(`studio gagal: ${e.message}`)).finally(syncPages);
    }
    for (const g of got.filter((x) => x.action === 'chat' && !isTiktokCommand(x.note ?? '') && (x.note || x.photos?.length))) inbox.push({ msg: g.note ?? '', photos: g.photos ?? [] });
    for (const g of got.filter((x) => ['plan_approve', 'plan_revision', 'idea_approve', 'idea_skip', 'price_promo'].includes(x.action))) inbox.push({ decision: g });
    if (inbox.length) talk();
    exportState();
    // revisi terakhir per konten saja (kalau Owner kirim beberapa catatan, gabungkan)
    const notes = new Map();
    for (const x of got.filter((g) => g.action === 'revision')) {
      const n = notes.get(x.id) ?? { note: '', photos: [] };
      notes.set(x.id, { note: [n.note, x.note].filter(Boolean).join('; '), photos: [...n.photos, ...(x.photos ?? [])] });
    }
    for (const [id, n] of notes) if (!busy.has(id)) await revise({ id, ...n });
  } catch (e) { log(`cek gagal: ${e.message}`); }
}

log('watcher approval jalan (cek tiap 60 dtk)');
await tick();
if (!process.argv.includes('--once')) {
  setInterval(tick, EVERY);
  syncPages();
  setInterval(syncPages, SYNC_EVERY);
  startOfficeBot(log).catch((e) => log(`bot kantor berhenti: ${e.message}`)); // bot About Esports langsung (pengganti n8n)
  startWebApi(log, () => setTimeout(syncPages, 5_000)); // panel approval web (alamat tunnel baru → langsung push api.json)
  startFinanceBot(log); // bot Telegram Nabila (keuangan Owner), long polling terpisah
  startChitchatBot(log, exportState); // bot chit-chat: obrolan santai pegawai ↔ Owner nimbrung
  startShortsBot(log); // bot @zataashortbot Zaa History (approval → upload Private → ingatkan Publik)
  startChild('story', ['shorts-bot.mjs', 'bot', '--brand=story']); // bot @zataastorybot Zaa Story
  startChild('marvel', ['shorts-bot.mjs', 'bot', '--brand=marvel'], 'MARVEL_BOT_TOKEN'); // bot Marvel Talk (16 Nov 2026)
  startChild('cowo', ['shorts-bot.mjs', 'bot', '--brand=cowo'], 'COWO_BOT_TOKEN'); // bot Cowo Bingung @cowobingungbot (23 Nov 2026)
  if (process.env.CLIPPER_ON === '1') startChild('clipper', ['clipper.mjs', 'bot'], 'CLIPPER_BOT_TOKEN'); // bot Zaa Clips: campaign Clippo → ✅ Owner → clip → TikTok+IG → ajukan
}
