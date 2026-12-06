// Panel approval di web (docs/js/approve.js) → server kecil di dalam watcher VPS. Owner bisa ✅/✏️/❌ dari web selain Telegram.
// Keputusan masuk jalur yang sama dengan tombol Telegram:
//   About Esports (konten, plan mingguan, ide briefing) → antrean office-bot.mjs (webDecision) → approval.mjs poll()
//   Zaa Clips (campaign usulan Hendra + clip jadi) → file tmp/web-inbox/clips/*.json → diambil bot clipper.mjs (webInbox)
//   Shorts History/Story/Marvel → file tmp/web-inbox/<brand>/*.json → diambil bot brand itu (shorts-bot.mjs webInbox)
// Aman: wajib header Authorization: Bearer <WEB_APPROVAL_TOKEN> (.env VPS, acak ≥32 karakter), salah 8× per IP / 10 menit = diblok.
// App keuangan Owner (docs/uang/): /api/fin/* → finance.mjs (Google Sheet) + chat Nabila (finance-bot.mjs handleFinance).
//   Kunci FINANCE_WEB_TOKEN (min 8 karakter, pilihan Owner; kosong = pakai WEB_APPROVAL_TOKEN). Data keuangan cuma lewat sini, nggak pernah ditulis ke docs/ atau DB.
// Satu-satunya yang tanpa kunci: GET /api/ping & GET /api/progress (tab Progress, cuma baca, scripts/progress.mjs).
// HTTPS lewat Cloudflare quick tunnel (scripts/vps/zataa-tunnel.service, gratis tanpa domain); alamatnya berubah tiap tunnel restart,
// jadi watcher cek /quicktunnel tiap menit & tulis docs/data/api.json (ikut push GitHub Pages). Punya domain sendiri → isi WEB_API_URL.
//   .env: WEB_APPROVAL_TOKEN=<rahasia>  [WEB_API_PORT=8790] [WEB_API_URL=https://…] [WEB_ORIGIN=https://luc1ferr12.github.io]
//   tes lokal: node scripts/web-api.mjs serve   (pakai .env laptop: keputusan beneran masuk antrean, hati-hati)
import { createServer } from 'node:http';
import { createReadStream, existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join, dirname, extname, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { timingSafeEqual, createHash } from 'node:crypto';
import { db, loadEnv } from './approval.mjs';
import { webDecision } from './office-bot.mjs';
import { buildProgress } from './progress.mjs';
import { BRANDS } from './brand.mjs';
import { DIVISIONS, getCtl, setPause, setQuota, retryRedo } from './owner-ctl.mjs';
import * as fin from './finance.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const env = () => ({ ...loadEnv(), ...process.env });
const SHORTS = { youtube: 'history', story: 'story', marvel: 'marvel', cowo: 'cowo' };   // channel DB → brand bot
const BRAND = { '': 'About Esports', youtube: 'Zaa History', story: 'Zaa Story', marvel: 'Marvel Talk', cowo: 'Cowo Bingung' };
const API_JSON = join(ROOT, 'docs', 'data', 'api.json');
const TUNNEL_METRICS = 'http://127.0.0.1:20241/quicktunnel';

// tab 📶 Progress: publik & cuma baca (isinya sama dengan yang sudah tampil di state.json), di-cache 5 dtk
let prog = { at: 0, data: null };
const progress = () => {
  if (Date.now() - prog.at > 5000) prog = { at: Date.now(), data: buildProgress() };
  return prog.data;
};

// ---------- keamanan
const hash = (s) => createHash('sha256').update(String(s)).digest();
function authed(req, tok = env().WEB_APPROVAL_TOKEN ?? '', min = 24) {
  const got = String(req.headers.authorization ?? '').replace(/^Bearer\s+/i, '');
  return tok.length >= min && got.length > 0 && timingSafeEqual(hash(tok), hash(got));
}
const fails = new Map();   // ip → [timestamp gagal]
const ipOf = (req) => String(req.headers['cf-connecting-ip'] ?? req.socket.remoteAddress ?? '?');
const blocked = (ip) => (fails.get(ip) ?? []).filter((t) => Date.now() - t < 600_000).length >= 8;
const fail = (ip) => fails.set(ip, [...(fails.get(ip) ?? []).filter((t) => Date.now() - t < 600_000), Date.now()]);

function cors(req, res) {
  const o = req.headers.origin;   // web GitHub Pages + preview lokal (scripts/serve.mjs)
  if (o && (o === (env().WEB_ORIGIN || 'https://luc1ferr12.github.io') || /^http:\/\/(localhost|127\.0\.0\.1):\d+$/.test(o))) { res.setHeader('Access-Control-Allow-Origin', o); res.setHeader('Vary', 'Origin'); }
  res.setHeader('Access-Control-Allow-Headers', 'authorization, content-type');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Max-Age', '600');
}
const json = (res, code, body) => { res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }); res.end(JSON.stringify(body)); };
async function body(req, max = 20_000) {
  let s = '';
  for await (const c of req) { s += c; if (s.length > max) throw new Error('kebesaran'); }
  return s ? JSON.parse(s) : {};
}

// ---------- data yang nunggu keputusan Owner
const safe = (fn) => { try { return fn(); } catch { return []; } };
const clipsOn = () => env().CLIPPER_ON === '1';   // bot clipper.mjs cuma jalan kalau ini nyala (watch.mjs)
const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Makassar' }).format(new Date());
const mediaOf = (c) => {
  let A = {};
  try { A = JSON.parse(c.asset_path ?? '{}') ?? {}; } catch { /* belum dirender */ }
  const files = [...(A.video ? [{ kind: 'video', path: A.video }] : []), ...(A.cover ? [{ kind: 'cover', path: A.cover }] : []), ...(A.feed ?? []).map((p) => ({ kind: 'image', path: p }))];
  return files.filter((f) => existsSync(join(ROOT, f.path)));
};
export async function pendingItems() {
  const d = await db();
  const contents = d.prepare("SELECT * FROM contents WHERE status = 'pending_approval' ORDER BY day, id").all()
    .filter((c) => Object.hasOwn(BRAND, c.channel ?? ''))
    .map((c) => ({
      id: c.id, channel: c.channel ?? '', brand: BRAND[c.channel ?? ''], day: c.day, slot: c.slot, format: c.format, title: c.title,
      caption: c.caption, hashtags: c.hashtags, sources: c.sources, revisions: c.revisions ?? 0, updated_at: c.updated_at,
      media: mediaOf(c).map(({ kind }, i) => ({ kind, i })),
    }));
  const plan = d.prepare("SELECT id, week_start, theme, goals FROM campaigns WHERE status = 'pending' ORDER BY week_start DESC LIMIT 1").get() ?? null;
  if (plan) plan.items = d.prepare("SELECT day, slot, format, game, pillar, title FROM contents WHERE campaign_id = ? ORDER BY day, id").all(plan.id);
  const ideas = d.prepare("SELECT id, agent_id, format, title, concept, slot FROM ideas WHERE day = ? AND status = 'proposed' ORDER BY format = 'video', id").all(today());
  // Zaa Clips (tabel dibikin clipper.mjs; belum pernah jalan = kosong). LIBUR sejak 20 Nov 2026 → nggak tampil kecuali .env CLIPPER_ON=1
  if (!clipsOn()) return { contents, plan, ideas, clipCampaigns: [], clips: [], at: new Date().toISOString() };
  const clipCampaigns = safe(() => d.prepare("SELECT id, title, creator, rate, platforms, budget, min_views, brief, proposed_at FROM clip_campaigns WHERE status = 'proposed' ORDER BY score DESC").all()
    .map((c) => ({ ...c, brief: String(c.brief ?? '').split('\n').filter(Boolean).slice(0, 8).join('\n').slice(0, 700), url: `https://app.clippo.id/campaigns/${c.id}` })));
  const clips = safe(() => d.prepare("SELECT j.id, j.day, j.hook, j.caption, j.file, c.title ctitle FROM clip_jobs j JOIN clip_campaigns c ON c.id = j.campaign_id WHERE j.status = 'review' ORDER BY j.id").all()
    .map(({ file, ...j }) => ({ ...j, video: !!file && existsSync(join(ROOT, file)) })));
  return { contents, plan, ideas, clipCampaigns, clips, at: new Date().toISOString() };
}

// klik dobel / dua tab kebuka → keputusan kedua ditolak (antrean diproses watcher tiap 60 dtk, status DB belum berubah)
const recent = new Map();
const dupe = (key) => { const t = recent.get(key); if (t && Date.now() - t < 180_000) return true; recent.set(key, Date.now()); return false; };

export async function decide(x) {
  const action = String(x.action ?? ''), note = String(x.note ?? '').trim().slice(0, 1500);
  const d = await db();
  if (x.kind === 'content') {
    if (!['approve', 'reject', 'revision'].includes(action)) throw Object.assign(new Error('aksi nggak dikenal'), { code: 400 });
    if (action === 'revision' && !note) throw Object.assign(new Error('catatan revisi kosong'), { code: 400 });
    const c = d.prepare('SELECT id, channel, status FROM contents WHERE id = ?').get(+x.id);
    if (!c || !Object.hasOwn(BRAND, c.channel ?? '')) throw Object.assign(new Error(`konten #${x.id} nggak ada`), { code: 404 });
    if (c.status !== 'pending_approval') throw Object.assign(new Error(`#${c.id} udah nggak nunggu approval (status ${c.status})`), { code: 409 });
    if (dupe(`c${c.id}`)) throw Object.assign(new Error(`#${c.id} barusan udah diputusin`), { code: 409 });
    const brand = SHORTS[c.channel ?? ''];
    if (!brand) return { ok: true, text: webDecision(c.id, action, note) };
    const dir = join(ROOT, 'tmp', 'web-inbox', brand);
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, `${Date.now()}-${c.id}.json`), JSON.stringify({ id: c.id, action, note, ts: new Date().toISOString() }));
    return { ok: true, text: `Diteruskan ke bot ${BRAND[c.channel]} (±5 dtk)` };
  }
  if (x.kind === 'plan') {
    if (!['plan_approve', 'plan_revision'].includes(action)) throw Object.assign(new Error('aksi nggak dikenal'), { code: 400 });
    if (action === 'plan_revision' && !note) throw Object.assign(new Error('catatan revisi kosong'), { code: 400 });
    const p = d.prepare('SELECT id, status FROM campaigns WHERE id = ?').get(+x.id);
    if (!p || p.status !== 'pending') throw Object.assign(new Error('plan ini udah nggak nunggu approval'), { code: 409 });
    if (dupe(`p${p.id}`)) throw Object.assign(new Error('plan barusan udah diputusin'), { code: 409 });
    return { ok: true, text: webDecision(p.id, action, note) };
  }
  if (x.kind === 'ideas') {
    const open = d.prepare("SELECT id FROM ideas WHERE day = ? AND status = 'proposed'").all(today()).map((r) => r.id);
    if (!open.length) throw Object.assign(new Error('nggak ada ide yang nunggu'), { code: 409 });
    if (dupe(`i${open.join('-')}`)) throw Object.assign(new Error('ide barusan udah diputusin'), { code: 409 });
    if (action === 'idea_skip') return { ok: true, text: webDecision(open[0], 'idea_skip') };
    const ids = (Array.isArray(x.ids) ? x.ids : []).map(Number).filter((id) => open.includes(id));
    if (action !== 'idea_approve' || !ids.length) { recent.delete(`i${open.join('-')}`); throw Object.assign(new Error('pilih minimal 1 ide'), { code: 400 }); }
    return { ok: true, text: webDecision(ids[0], 'idea_approve', ids.join(',')) };
  }
  if (x.kind === 'clip_campaign' || x.kind === 'clip') {
    if (!clipsOn()) throw Object.assign(new Error('Zaa Clips lagi libur (CLIPPER_ON mati)'), { code: 409 });
    if (!['ok', 'no'].includes(action)) throw Object.assign(new Error('aksi nggak dikenal'), { code: 400 });
    const row = x.kind === 'clip'
      ? safe(() => [d.prepare("SELECT id, status FROM clip_jobs WHERE id = ?").get(+x.id)])[0]
      : safe(() => [d.prepare("SELECT id, status, title FROM clip_campaigns WHERE id = ?").get(String(x.id))])[0];
    if (!row) throw Object.assign(new Error('nggak ketemu'), { code: 404 });
    if (row.status !== (x.kind === 'clip' ? 'review' : 'proposed')) throw Object.assign(new Error(`udah nggak nunggu approval (status ${row.status})`), { code: 409 });
    if (dupe(`${x.kind}${row.id}`)) throw Object.assign(new Error('barusan udah diputusin'), { code: 409 });
    const dir = join(ROOT, 'tmp', 'web-inbox', 'clips');
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, `${Date.now()}-${String(row.id).replace(/[^\w-]/g, '')}.json`), JSON.stringify({ kind: x.kind === 'clip' ? 'clip' : 'campaign', id: row.id, action, ts: new Date().toISOString() }));
    const what = x.kind === 'clip' ? `clip #${row.id}` : `campaign "${row.title}"`;
    return { ok: true, text: `${action === 'ok' ? '✅' : '❌'} ${what} diteruskan ke bot Zaa Clips (±5 dtk)` };
  }
  throw Object.assign(new Error('jenis keputusan nggak dikenal'), { code: 400 });
}

// ---------- tombol kontrol tab ⚡ Ringkasan (scripts/owner-ctl.mjs): jeda/lanjut divisi, kuota Shorts, coba lagi pengganti
const MANAGER = { esports: 'dir', ...Object.fromEntries(Object.entries(BRANDS).map(([k, b]) => [k, b.team.dir])) };
export async function control(x) {
  const d = await db();
  const action = String(x.action ?? ''), key = String(x.key ?? '');
  if (!['pause', 'resume', 'quota', 'retry'].includes(action)) throw Object.assign(new Error('aksi nggak dikenal'), { code: 400 });
  // jeda/lanjut/kuota aman diulang; coba-lagi jangan dobel
  if (action === 'retry' && dupe(`ctl:retry:${x.id}`)) throw Object.assign(new Error('barusan udah diproses'), { code: 409 });
  const text = action === 'retry' ? retryRedo(d, x.id) : action === 'quota' ? setQuota(d, key, x.value) : setPause(d, key, action === 'pause');
  d.prepare('INSERT INTO activity (agent_id, message) VALUES (?, ?)').run('owner', `Kontrol dari web: ${text}`);
  // kabari manajer divisinya di bot kamar (Telegram), biar tim & Owner sama-sama tahu
  const who = MANAGER[key] ?? 'dir';
  if (action !== 'retry' && DIVISIONS[key]) {
    const say = { pause: `⏸️ Siap Bos, ${DIVISIONS[key]} dijeda dari web. Tim nggak bikin konten/ide baru dulu; yang udah di-✅ tetap tayang sesuai jadwal.`,
      resume: `▶️ Siap Bos, ${DIVISIONS[key]} jalan lagi mulai sesi berikutnya.`, quota: `🎯 Siap Bos, ${text.toLowerCase()} (berlaku mulai sekarang, maks 1/hari).` }[action];
    try { const { sayAs } = await import('./approval.mjs'); await sayAs(who, `🌐 Dari web: ${say}`); } catch { /* Telegram gagal: setelan tetap tersimpan */ }
  }
  return { ok: true, text, ctl: getCtl(d) };
}

// file media konten (cuma file dari asset_path konten yang lagi nunggu approval, path dikunci di dalam repo)
const TYPES = { '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp', '.mp4': 'video/mp4' };
async function media(req, res, url) {
  const d = await db();
  let path = null;
  if (url.searchParams.has('clip')) { // video clip Zaa Clips yang lagi nunggu ✅
    const j = safe(() => [d.prepare("SELECT file, status FROM clip_jobs WHERE id = ?").get(+url.searchParams.get('clip'))])[0];
    path = j?.status === 'review' ? j.file : null;
  } else {
    const c = d.prepare("SELECT asset_path, status FROM contents WHERE id = ?").get(+url.searchParams.get('id'));
    if (c?.status === 'pending_approval') path = mediaOf(c)[+url.searchParams.get('i')]?.path ?? null;
  }
  const abs = path && resolve(ROOT, path);
  if (!abs || !existsSync(abs) || !abs.startsWith(resolve(ROOT) + sep) || !TYPES[extname(abs).toLowerCase()]) return json(res, 404, { error: 'nggak ada' });
  const size = statSync(abs).size;
  res.writeHead(200, { 'Content-Type': TYPES[extname(abs).toLowerCase()], 'Content-Length': size, 'Cache-Control': 'private, max-age=300' });
  createReadStream(abs).pipe(res);
}

async function route(req, res) {
  cors(req, res);
  if (req.method === 'OPTIONS') { res.writeHead(204); return res.end(); }
  const url = new URL(req.url, 'http://x');
  if (url.pathname === '/api/ping') return json(res, 200, { ok: true });
  if (req.method === 'GET' && url.pathname === '/api/progress') return json(res, 200, progress());
  const ip = ipOf(req);
  if (blocked(ip)) return json(res, 429, { error: 'kebanyakan salah token, coba lagi 10 menit' });
  if (url.pathname.startsWith('/api/fin')) {
    if (!authed(req, finTok(), 8)) { fail(ip); return json(res, 401, { error: 'token salah' }); }
    if (req.method === 'GET' && url.pathname === '/api/fin') return json(res, 200, await finOverview(url.searchParams.has('fresh')));
    if (req.method === 'GET' && url.pathname === '/api/fin/chat') return json(res, 200, { history: finHistory() });
    if (req.method === 'POST' && url.pathname === '/api/fin') return json(res, 200, await finOp(await body(req)));
    if (req.method === 'POST' && url.pathname === '/api/fin/chat') return json(res, 200, await finChat(await body(req, 6_000_000)));
    return json(res, 404, { error: 'nggak ada' });
  }
  if (!authed(req)) { fail(ip); return json(res, 401, { error: 'token salah' }); }
  if (req.method === 'GET' && url.pathname === '/api/pending') return json(res, 200, await pendingItems());
  if (req.method === 'GET' && url.pathname === '/api/media') return media(req, res, url);
  if (req.method === 'GET' && url.pathname === '/api/control') return json(res, 200, getCtl(await db()));
  if (req.method === 'POST' && url.pathname === '/api/control') return json(res, 200, await control(await body(req)));
  if (req.method === 'POST' && url.pathname === '/api/decide') {
    const r = await decide(await body(req));
    (await db()).prepare('INSERT INTO activity (agent_id, message) VALUES (?, ?)').run('owner', `Keputusan dari web: ${r.text.replace(/^🌐 Dari web: /, '').split('\n')[0]}`);
    return json(res, 200, r);
  }
  json(res, 404, { error: 'nggak ada' });
}

// ---------- app keuangan (docs/uang/): semua angka dari finance.mjs, Nabila jawab lewat jalur yang sama dengan bot Telegram
const finTok = () => ((env().FINANCE_WEB_TOKEN ?? '').length >= 8 ? env().FINANCE_WEB_TOKEN : env().WEB_APPROVAL_TOKEN ?? '');
let finCache = { at: 0, data: null };
const finOverview = async (fresh) => {
  if (fresh || !finCache.data || Date.now() - finCache.at > 15_000) finCache = { at: Date.now(), data: await fin.overview() };
  return finCache.data;
};
const bad = (m) => Object.assign(new Error(m), { code: 400 });
async function finOp(x) {
  const op = String(x.op ?? '');
  let text;
  if (op === 'tx.add') text = (await fin.addTx(x.rows ?? x.row)).join('\n');
  else if (op === 'tx.edit') text = `diubah #${await fin.editTx(+x.id, x.set ?? {})}`;
  else if (op === 'tx.del') text = `dihapus #${(await fin.delRows('Transaksi', x.ids ?? [x.id])).join(', #')}`;
  else if (op === 'bill.add') text = `tagihan #${(await fin.addBill(x.bill ?? {})).id} dicatat`;
  else if (op === 'bill.pay') text = await fin.payBill(x.id, x.nominal, x.akun, x.tanggal);
  else if (op === 'bill.edit') text = `tagihan #${await fin.editBill(+x.id, x.set ?? {})} diubah`;
  else if (op === 'bill.del') text = `tagihan #${(await fin.delRows('Tagihan', [x.id])).join(', #')} dihapus`;
  else if (op === 'save.add') text = (await fin.addSave(x.rows ?? x.row)).join('\n');
  else throw bad('op nggak dikenal');
  return { ok: true, text, data: await finOverview(true) };
}
const FIN_HIST = join(ROOT, 'tmp', 'finance-chat.json');
let finBusy = false;
async function finChat(x) {
  const msg = String(x.msg ?? '').trim().slice(0, 2000);
  const img = typeof x.image === 'string' && /^data:image\/(jpeg|png|webp);base64,/.test(x.image) ? x.image : null;
  if (!msg && !img) throw bad('pesan kosong');
  if (finBusy) throw Object.assign(new Error('Nabila masih ngerjain pesan sebelumnya, tunggu bentar ya'), { code: 409 });
  finBusy = true;
  const refs = [];
  try {
    if (img) { // foto struk/mutasi → file sementara, dihapus handleFinance setelah dibaca
      const dir = join(ROOT, 'tmp', 'finance');
      mkdirSync(dir, { recursive: true });
      const name = `web-${Date.now()}.${img.slice(11, img.indexOf(';')).replace('jpeg', 'jpg')}`;
      writeFileSync(join(dir, name), Buffer.from(img.slice(img.indexOf(',') + 1), 'base64'));
      refs.push(`tmp/finance/${name}`);
    }
    const { handleFinance } = await import('./finance-bot.mjs');
    const reply = await handleFinance(msg, refs, (m) => console.log(`[web] ${m}`), '\n(Pesan ini dari app keuangan web, bukan Telegram.)');
    return { ok: true, reply, data: await finOverview(true).catch(() => null) };
  } finally { finBusy = false; }
}
function finHistory() {
  try { return JSON.parse(readFileSync(FIN_HIST, 'utf8')).map((h) => ({ t: h.t, owner: h.owner, reply: h.reply })); } catch { return []; }
}

// ---------- alamat publik (docs/data/api.json) — dibaca web buat tahu server approval di mana
async function publicUrl() {
  if (env().WEB_API_URL) return env().WEB_API_URL.replace(/\/$/, '');
  const r = await fetch(TUNNEL_METRICS, { signal: AbortSignal.timeout(3000) }).catch(() => null);
  const h = r?.ok ? (await r.json().catch(() => ({}))).hostname : null;
  return h ? `https://${h}` : null;
}
function writeApiJson(url) {
  let old = {};
  try { old = JSON.parse(readFileSync(API_JSON, 'utf8')); } catch { /* belum ada */ }
  if (old.url === url) return false;
  writeFileSync(API_JSON, `${JSON.stringify({ url, updated_at: new Date().toISOString() }, null, 2)}\n`);
  return true;
}

export function startWebApi(log = console.log, onUrlChange = () => {}) {
  if ((env().WEB_APPROVAL_TOKEN ?? '').length < 24) return log('web approval: WEB_APPROVAL_TOKEN belum diisi (min 24 karakter), dilewati');
  const port = +(env().WEB_API_PORT || 8790);
  createServer((req, res) => route(req, res).catch((e) => { if (!res.headersSent) json(res, e.code >= 400 && e.code < 500 ? e.code : 500, { error: e.message }); else res.end(); }))
    .on('error', (e) => log(`web approval: server gagal: ${e.message}`))
    .listen(port, '127.0.0.1', () => log(`web approval: jalan di 127.0.0.1:${port}`));
  const check = async () => {
    const url = await publicUrl();
    if (url && writeApiJson(url)) { log(`web approval: alamat publik ${url}`); onUrlChange(url); }
  };
  check();
  setInterval(check, 60_000);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const [cmd] = process.argv.slice(2);
  if (cmd === 'serve') startWebApi();
  else if (cmd === 'pending') console.log(JSON.stringify(await pendingItems(), null, 2));
  else console.log('pakai: web-api.mjs serve | pending');
}
