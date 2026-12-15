// Buku Kas — app keuangan pribadi Owner. Semua angka dari server (scripts/web-api.mjs /api/fin → finance.mjs → Google Sheet);
// app ini cuma nampilin & ngirim isian. Chat ke Nabila lewat jalur yang sama dengan bot Telegram (handleFinance).
// Kunci: localStorage 'fin-token' (atau kunci tab Approval 'ap-token'). Coba tampilan tanpa server: ?demo=1
// Tampilan ngikutin contoh Owner (Threads): Beranda · Dompet (kartu bank bertumpuk, bisa diklik) · Aktivitas · Statistik + tombol + + Nabila dari atas.
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const store = {
  get: (k) => { try { return localStorage.getItem(k); } catch { return null; } },
  set: (k, v) => { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch { /* diblokir */ } },
};
const Q = new URLSearchParams(location.search);
const LOCAL = ['localhost', '127.0.0.1'].includes(location.hostname) || location.protocol === 'file:';
const DEMO = Q.has('demo') || store.get('fin-demo') === '1';
const IN_APP = /BukuKasApp/.test(navigator.userAgent);
const WIDE = () => matchMedia('(min-width: 900px)').matches;
if (LOCAL && Q.get('api')) store.set('fin-api', Q.get('api'));

// ---------- format
const rp = (n) => `Rp${Math.round(n || 0).toLocaleString('id-ID')}`;
const rpBare = (n) => Math.round(Math.abs(n || 0)).toLocaleString('id-ID');
const short = (n) => {
  const a = Math.abs(n);
  if (a >= 1e9) return `${(n / 1e9).toLocaleString('id-ID', { maximumFractionDigits: 1 })} M`;
  if (a >= 1e6) return `${(n / 1e6).toLocaleString('id-ID', { maximumFractionDigits: 1 })} jt`;
  if (a >= 1e3) return `${Math.round(n / 1e3).toLocaleString('id-ID')} rb`;
  return String(Math.round(n));
};
const witaToday = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Makassar' }).format(new Date());
const addDays = (d, n) => new Date(Date.parse(`${d}T00:00:00Z`) + n * 864e5).toISOString().slice(0, 10);
const HARI = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];
const BULAN = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
const dow = (d) => new Date(`${d}T00:00:00Z`).getUTCDay();
const dayName = (d) => {
  const t = witaToday();
  if (d === t) return 'Hari ini';
  if (d === addDays(t, -1)) return 'Kemarin';
  return `${HARI[dow(d)]}, ${+d.slice(8)} ${BULAN[+d.slice(5, 7) - 1].slice(0, 3)}`;
};
const monthName = (m) => `${BULAN[+m.slice(5, 7) - 1]} ${m.slice(0, 4)}`;
const dShort = (d) => `${+d.slice(8)} ${BULAN[+d.slice(5, 7) - 1].slice(0, 3)}`;

// "25rb" "1,5jt" "50k" "gocap" "25.000" → angka (sama dengan aturan playbook Nabila)
export function parseAmount(s) {
  let t = String(s ?? '').toLowerCase().replace(/\s|rp/g, '');
  if (!t) return 0;
  const words = { gocap: 50000, cepek: 100000, gopek: 500000, seceng: 1000, goceng: 5000, ceban: 10000, sejuta: 1e6 };
  if (words[t]) return words[t];
  const m = t.match(/^([\d.,]+)(rb|ribu|k|jt|juta|m|miliar)?$/);
  if (!m) return 0;
  let n = m[1];
  const mult = { rb: 1e3, ribu: 1e3, k: 1e3, jt: 1e6, juta: 1e6, m: 1e9, miliar: 1e9 }[m[2]] ?? 1;
  if (mult > 1) n = n.replace(',', '.'); // 1,5jt
  else n = n.replace(/[.,](?=\d{3}(\D|$))/g, '').replace(',', '.'); // 25.000 / 25,000
  const v = parseFloat(n);
  return Number.isFinite(v) ? Math.round(v * mult) : 0;
}

// ---------- data
const KAT_OUT = ['Makan & Minum', 'Belanja', 'Transport', 'Tagihan', 'Utang & Cicilan', 'Langganan', 'Pulsa & Internet', 'Hiburan', 'Kesehatan', 'Rumah', 'Keluarga', 'Sedekah', 'Bisnis', 'Penyesuaian', 'Lainnya'];
const KAT_IN = ['Gaji', 'Bisnis', 'Keluarga', 'Penyesuaian', 'Lainnya'];
const AKUN = ['Cash', 'BCA', 'BRI', 'Mandiri', 'BNI', 'Jago', 'SeaBank', 'Dana', 'GoPay', 'OVO', 'ShopeePay'];
const NOT_DAILY = /tagihan|utang|cicil|langgan|penyesuaian|tabungan/i;   // sama dengan finance.mjs (jatah harian)

let base = null, data = null, tab = 'beranda', loading = false, synced = '';
const ui = { period: witaToday().slice(0, 7), q: '', type: 'all', search: false, hide: store.get('fin-hide') === '1' };
const token = () => store.get('fin-token') || store.get('ap-token');

async function apiBase() {
  if (LOCAL && store.get('fin-api')) return store.get('fin-api');
  const r = await fetch(`../data/api.json?t=${Date.now()}`, { cache: 'no-store' }).catch(() => null);
  return r?.ok ? (await r.json()).url ?? null : null;
}
async function call(path, body) {
  if (DEMO) return demo.call(path, body);
  base ??= await apiBase();
  if (!base) throw new Error('Server kantor belum nyala (tunnel VPS mati). Coba lagi nanti ya Bos.');
  const r = await fetch(`${base}${path}`, {
    method: body ? 'POST' : 'GET',
    headers: { Authorization: `Bearer ${token()}`, ...(body ? { 'Content-Type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  }).catch(() => { base = null; throw new Error('Server nggak kejangkau, cek sinyal / coba lagi.'); });
  if (r.status === 401) { store.set('fin-token', null); gate(true, 'Kunci salah.'); throw Object.assign(new Error('Kunci salah'), { auth: true }); }
  const j = r.headers.get('content-type')?.includes('json') ? await r.json() : null;
  if (r.status === 404 && path.startsWith('/api/fin')) throw new Error('Server kantor belum ke-update (kode Buku Kas belum ada di VPS). Coba lagi ±10 menit.');
  if (!r.ok) throw new Error(j?.error ?? `server ${r.status}`);
  return j;
}

async function load(fresh = false) {
  if (loading) return;
  if (!DEMO && !token()) return gate(true);
  loading = true;
  $$('[data-act=settings]').forEach((b) => b.classList.add('spin'));
  try {
    data = await call(`/api/fin${fresh ? '?fresh=1' : ''}`);
    synced = new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });
    render();
  } catch (e) {
    if (!e.auth) { toast(e.message); if (!data) $('#v-beranda').innerHTML = `<div class="empty" style="padding-top:30vh">${esc(e.message)}<br><br><button class="btn" onclick="location.reload()">Coba lagi</button></div>`; }
  } finally { loading = false; $$('[data-act=settings]').forEach((b) => b.classList.remove('spin')); }
}
let toastT;
function toast(t, ms = 3200) {
  const el = $('#toast');
  el.textContent = t; el.hidden = false;
  clearTimeout(toastT); toastT = setTimeout(() => { el.hidden = true; }, ms);
}

// ---------- ikon & warna kategori
const P = {
  food: '<path d="M7 3v8a2 2 0 0 0 2 2v8M11 3v6a2 2 0 0 1-2 2M7 3v6"/><path d="M16 21V3c2.2 1.2 3.5 3.6 3.5 7v3H16"/>',
  bag: '<path d="M5 8h14l-1 12H6z"/><path d="M9 8V6a3 3 0 0 1 6 0v2"/>',
  car: '<path d="M5 16V11l2-5h10l2 5v5"/><path d="M3 16h18v3H3z"/><circle cx="7.5" cy="13" r=".6"/><circle cx="16.5" cy="13" r=".6"/>',
  receipt: '<path d="M6 3h12v18l-3-2-3 2-3-2-3 2z"/><path d="M9 8h6M9 12h6"/>',
  card: '<rect x="3" y="5.5" width="18" height="13" rx="2.5"/><path d="M3 10h18M7 15h4"/>',
  repeat: '<path d="M17 2l3 3-3 3"/><path d="M4 11V9a4 4 0 0 1 4-4h12M7 22l-3-3 3-3"/><path d="M20 13v2a4 4 0 0 1-4 4H4"/>',
  wifi: '<path d="M5 12.5a10 10 0 0 1 14 0M8.5 16a5 5 0 0 1 7 0M2 9a14.5 14.5 0 0 1 20 0"/><circle cx="12" cy="19.5" r=".8"/>',
  game: '<rect x="2.5" y="7" width="19" height="11" rx="5.5"/><path d="M7 10.5v4M5 12.5h4M15.5 12h.01M18 14h.01"/>',
  heart: '<path d="M12 20s-7.5-4.6-7.5-10A4.5 4.5 0 0 1 12 7a4.5 4.5 0 0 1 7.5 3c0 5.4-7.5 10-7.5 10z"/>',
  home: '<path d="M4 11.5 12 5l8 6.5V20H4z"/><path d="M10 20v-5h4v5"/>',
  users: '<circle cx="9" cy="8.5" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0M16 5.5a3.3 3.3 0 0 1 0 6.4M18 14.5a5.5 5.5 0 0 1 3.5 5.5"/>',
  gift: '<path d="M4 10h16v10H4zM3 7h18v3H3zM12 7v13"/><path d="M12 7C10 3 7 4 7.5 6S12 7 12 7s4-1 4.5-1S14 3 12 7"/>',
  brief: '<rect x="3" y="7" width="18" height="13" rx="2.5"/><path d="M9 7V5h6v2M3 12.5h18"/>',
  scale: '<path d="M12 4v16M7 20h10M5 8h14M5 8l-2.5 6a3 3 0 0 0 5 0zM19 8l-2.5 6a3 3 0 0 0 5 0z"/>',
  dots: '<circle cx="6" cy="12" r="1.2"/><circle cx="12" cy="12" r="1.2"/><circle cx="18" cy="12" r="1.2"/>',
  wallet: '<path d="M4 7.5A2.5 2.5 0 0 1 6.5 5H18v3"/><rect x="4" y="8" width="17" height="12" rx="2.5"/><path d="M16.5 14h.01"/>',
  swap: '<path d="M4 8h14l-3-3M20 16H6l3 3"/>',
  gold: '<path d="M3 19l3-7h6l3 7zM9 12l3-7h6l3 7"/>',
  chart: '<path d="M4 19h16M5 15l4-5 4 3 6-7"/>',
  coin: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5v9M14.5 9.5c-.5-1-1.4-1.5-2.5-1.5-1.5 0-2.5.8-2.5 2s1 1.6 2.5 2 2.5.8 2.5 2-1 2-2.5 2c-1.2 0-2.2-.6-2.6-1.6"/>',
  bank: '<path d="M3 9.5 12 4l9 5.5M5 10v8M9.5 10v8M14.5 10v8M19 10v8M3 20h18"/>',
  pig: '<path d="M5 11a6 5 0 0 1 11-2.5h2l1 2.5h1.5v3H19a6 5 0 0 1-3 2.5V19h-2.5v-1.5h-4V19H7v-2.6A5 5 0 0 1 5 11z"/><circle cx="15.5" cy="11" r=".7"/>',
  pen: '<path d="M4 20h4L19 9l-4-4L4 16z"/><path d="M13.5 6.5l4 4"/>',
  cal: '<rect x="4" y="5" width="16" height="15" rx="3"/><path d="M4 10h16M9 3v4M15 3v4"/>',
};
const CAT = {
  'Makan & Minum': ['food', '#5b8def'], Belanja: ['bag', '#e35d9b'], Transport: ['car', '#ef8a3a'], Tagihan: ['receipt', '#e0a100'],
  'Utang & Cicilan': ['card', '#ef6c4a'], Langganan: ['repeat', '#8e63e8'], 'Pulsa & Internet': ['wifi', '#1e9fd6'], Hiburan: ['game', '#d0569a'],
  Kesehatan: ['heart', '#e5484d'], Rumah: ['home', '#b48a52'], Keluarga: ['users', '#4caf7a'], Sedekah: ['gift', '#3fae8c'],
  Gaji: ['wallet', '#2fb36b'], Bisnis: ['brief', '#3d7be0'], Penyesuaian: ['scale', '#8a94a8'], Tabungan: ['bank', '#3f9e9a'], Lainnya: ['dots', '#8a94a8'],
};
const BILL_IC = { langganan: CAT.Langganan, cicilan: CAT['Utang & Cicilan'], utang: CAT['Utang & Cicilan'], tagihan: CAT.Tagihan };
const icon = ([k, c] = CAT.Lainnya, sz = '') => `<span class="ic ${sz}" style="--c:${c}"><svg viewBox="0 0 24 24">${P[k]}</svg></span>`;
const catOf = (k) => CAT[k] ?? (/makan|minum|jajan|kopi/i.test(k) ? CAT['Makan & Minum'] : CAT.Lainnya);
const catIcon = (k, sz) => icon(catOf(k), sz);
const txIcon = (r) => (r.tipe === 'pindah' ? icon(r.ke_akun === 'Tabungan' || r.akun === 'Tabungan' ? CAT.Tabungan : ['swap', '#6f8fd8']) : catIcon(r.kategori));

// ---------- kartu bank / e-wallet (warna & tulisan sendiri, bukan logo resmi)
const STRIPES = 'repeating-linear-gradient(120deg, rgba(255,255,255,.07) 0 14px, transparent 14px 34px)';
const BLOOM = 'radial-gradient(circle at 85% 70%, rgba(255,255,255,.18) 0 22%, transparent 23%), radial-gradient(circle at 70% 115%, rgba(255,255,255,.12) 0 30%, transparent 31%)';
const WAVE = 'radial-gradient(120% 60% at 100% 100%, rgba(255,255,255,.22) 0 40%, transparent 41%)';
const BANKS = [
  [/^bca\b/i, 'BCA', 'bank', 'linear-gradient(135deg,#2a6ae0,#0b3a9c)', BLOOM, '#fff', '#1b56c9', 'i'],
  [/^bri\b|brizzi/i, 'BRI', 'bank', 'linear-gradient(135deg,#1155c0,#062f6e)', STRIPES, '#fff', '#0f4fae'],
  [/^bni\b/i, 'BNI', 'bank', 'linear-gradient(135deg,#0f8a8f,#07585c)', 'radial-gradient(circle at 90% 20%, #f26a21 0 16%, transparent 17%)', '#fff', '#0b7177'],
  [/mandiri|e-?money/i, 'mandiri', 'bank', 'linear-gradient(135deg,#ffb11b,#f0641d)', WAVE, '#0b2559', '#f08a1d', 'i'],
  [/jago/i, 'Jago', 'bank', 'linear-gradient(135deg,#ffd23f,#f4b400)', WAVE, '#1b1b1b', '#e0a800'],
  [/seabank/i, 'SeaBank', 'bank', 'linear-gradient(135deg,#ffffff,#e6eefc)', 'radial-gradient(120% 55% at 50% 120%, #ff7a2f 0 40%, transparent 41%)', '#1a1a1a', '#ff6a1a'],
  [/^blu\b/i, 'blu', 'bank', 'linear-gradient(135deg,#3cc4f5,#1688d8)', WAVE, '#fff', '#1aa0e6'],
  [/jenius/i, 'jenius', 'bank', 'linear-gradient(135deg,#2d6cf0,#0a2c8a)', STRIPES, '#fff', '#1f58d6'],
  [/^bsi\b/i, 'BSI', 'bank', 'linear-gradient(135deg,#17a597,#08756b)', WAVE, '#fff', '#0f9184'],
  [/cimb/i, 'CIMB NIAGA', 'bank', 'linear-gradient(135deg,#c8161f,#7b0b11)', STRIPES, '#fff', '#b3131b'],
  [/permata/i, 'Permata', 'bank', 'linear-gradient(135deg,#2f9e44,#14532d)', WAVE, '#fff', '#2b8a3e'],
  [/ocbc/i, 'OCBC', 'bank', 'linear-gradient(135deg,#e03131,#8f1d1d)', BLOOM, '#fff', '#d02a2a'],
  [/gopay/i, 'gopay', 'ewallet', 'linear-gradient(135deg,#21c4ef,#0089c9)', WAVE, '#fff', '#00a5d9'],
  [/ovo/i, 'OVO', 'ewallet', 'linear-gradient(135deg,#5a33a0,#2e1860)', BLOOM, '#fff', '#4c2a86'],
  [/dana/i, 'DANA', 'ewallet', 'linear-gradient(135deg,#1e9bf0,#0a62c2)', WAVE, '#fff', '#118eea'],
  [/shopee/i, 'ShopeePay', 'ewallet', 'linear-gradient(135deg,#ff6a3d,#e8431f)', 'radial-gradient(circle at 80% 85%, rgba(255,255,255,.16) 0 26%, transparent 27%)', '#fff', '#ee4d2d'],
  [/linkaja/i, 'LinkAja', 'ewallet', 'linear-gradient(135deg,#ef3b3f,#b4161b)', WAVE, '#fff', '#e82529'],
  [/cash|tunai/i, 'Tunai', 'cash', 'linear-gradient(135deg,#f6ecd0,#e6d29e)', 'repeating-linear-gradient(45deg, rgba(160,120,40,.08) 0 2px, transparent 2px 9px)', '#1e5b3a', '#2f8f5b'],
  [/bibit/i, 'Bibit', 'invest', 'linear-gradient(135deg,#2fb36b,#147a43)', WAVE, '#fff', '#22a05a'],
];
function bankStyle(name) {
  const hit = BANKS.find(([re]) => re.test(name));
  if (hit) {
    const [, label, kind, bg, pat, fg, b, it] = hit;
    // nama persis bank → tulisan merek; nama custom ("BCA Bisnis") tetap ditulis apa adanya
    const plain = name.trim().toLowerCase() === label.toLowerCase() || /^(cash|tunai)$/i.test(name.trim()) || /^shopee ?pay$/i.test(name.trim());
    return { label: plain ? label : name, kind, bg, pat, fg, b, it: plain && it };
  }
  let h = 0; for (const c of name) h = (h * 31 + c.charCodeAt(0)) % 360;
  return { label: name, kind: 'bank', bg: `linear-gradient(135deg,hsl(${h} 45% 42%),hsl(${(h + 30) % 360} 50% 24%))`, pat: BLOOM, fg: '#fff', b: `hsl(${h} 45% 40%)` };
}
const KIND = { bank: 'Rekening', ewallet: 'E-Wallet', cash: 'Uang tunai', invest: 'Investasi' };
const abbr = (name) => { const l = bankStyle(name).label; return (l.length <= 5 ? l : l.replace(/\s.*/, '').slice(0, 5)); };
const badge = (name) => `<span class="badge" style="--b:${bankStyle(name).b}">${esc(abbr(name))}</span>`;
const badgeLg = (name) => `<span class="badge-lg" style="--b:${bankStyle(name).b}">${esc(abbr(name))}</span>`;
const money = (n, sign = '') => `${sign}Rp ${rpBare(n)}`;
const mask = (n) => (ui.hide ? 'Rp ••••••' : `${n < 0 ? '−' : ''}Rp ${rpBare(n)}`);
function bankCard(name, bal, { full = false, attr = '' } = {}) {
  const s = bankStyle(name);
  return `<button type="button" class="bank ${full ? 'full' : ''}" ${attr} style="--bg-card:${s.bg};--pat:${s.pat};--fg:${s.fg}">
    <span class="brand">${s.it ? `<i>${esc(s.label)}</i>` : esc(s.label)}</span>
    <span class="bal ${bal < 0 ? 'neg' : ''}">${mask(bal)}</span><span class="chip"></span>
    <span class="kind">${KIND[s.kind] ?? 'Rekening'}</span></button>`;
}
const ASSET = {
  emas: ['linear-gradient(135deg,#f1cf6b,#b8862b)', '#2a1d00'], saham: ['linear-gradient(135deg,#3d7be0,#1a3f8f)', '#fff'], crypto: ['linear-gradient(135deg,#ffa53b,#d9661a)', '#fff'],
  reksadana: ['linear-gradient(135deg,#26b39a,#0f6e5f)', '#fff'], 'pasar uang': ['linear-gradient(135deg,#2fb36b,#147a43)', '#fff'], deposito: ['linear-gradient(135deg,#6a5ae0,#33268f)', '#fff'],
  tabungan: ['linear-gradient(135deg,#3f9e9a,#1d5c59)', '#fff'],
};
function assetCard(a, i) {
  const [bg, fg] = ASSET[String(a.jenis).toLowerCase()] ?? ['linear-gradient(135deg,#59606e,#2a2e37)', '#fff'];
  const v = a.nilai ?? a.modal, g = a.nilai != null ? a.nilai - a.modal : 0;
  return `<button type="button" class="bank asset" data-asset="${i}" style="--bg-card:${bg};--pat:${BLOOM};--fg:${fg}">
    <span class="brand">${esc(a.aset)}</span><span class="bal">${mask(v)}</span>
    ${g && !ui.hide ? `<span class="gain">${g > 0 ? '+' : '−'}${rpBare(g)}</span>` : ''}<span class="kind">${esc(a.jenis)}</span></button>`;
}
const SUBS = [[/netflix/i, '#b20710'], [/youtube/i, '#c4302b'], [/spotify/i, '#1aa34a'], [/disney/i, '#113ccf'], [/vidio/i, '#d7263d'], [/prime/i, '#1f6fd1'], [/icloud|apple/i, '#5b6472'], [/google/i, '#3b78e7'], [/chatgpt|openai|claude/i, '#10a37f']];
const subColor = (b) => SUBS.find(([re]) => re.test(b.nama))?.[1] ?? ({ cicilan: '#c2410c', utang: '#6d3fd1', tagihan: '#b7791f', langganan: '#4c5fd5' })[b.jenis] ?? '#4c5fd5';

// ---------- hitungan tampilan (cuma ngelompokin data dari server)
const txs = () => data?.tx ?? [];
const spentOn = (d) => txs().filter((r) => r.tipe === 'keluar' && r.tanggal === d && !NOT_DAILY.test(r.kategori)).reduce((s, r) => s + r.nominal, 0);
const inPeriod = (r) => ui.period === 'all' || r.tanggal.startsWith(ui.period);
function stats(rows) {
  const real = rows.filter((r) => r.kategori !== 'Penyesuaian');
  const masuk = real.filter((r) => r.tipe === 'masuk').reduce((s, r) => s + r.nominal, 0);
  const keluar = real.filter((r) => r.tipe === 'keluar').reduce((s, r) => s + r.nominal, 0);
  const kat = {};
  for (const r of real.filter((x) => x.tipe === 'keluar')) kat[r.kategori] = (kat[r.kategori] ?? 0) + r.nominal;
  return { masuk, keluar, kat: Object.entries(kat).sort((a, b) => b[1] - a[1]) };
}
const accounts = () => Object.entries(data?.saldo ?? {}).filter(([k]) => k !== 'Tabungan').sort((a, b) => b[1] - a[1]);
const knownAkun = () => [...new Set([...accounts().map(([k]) => k), ...AKUN])];
const billState = (b) => {
  if (!b.aktif) return { cls: 'ok', txt: 'nonaktif' };
  if (b.left == null) return { cls: 'ok', txt: '—' };
  if (b.left < 0) return { cls: 'late', txt: `telat ${-b.left} hari` };
  if (b.left === 0) return { cls: 'late', txt: 'hari ini' };
  if (b.left <= 5) return { cls: 'soon', txt: `${b.left} hari lagi` };
  return { cls: 'ok', txt: `${b.left} hari lagi` };
};
const periodLabel = () => (ui.period === 'all' ? 'Semua Periode' : monthName(ui.period));
const chev = '<svg viewBox="0 0 24 24"><path d="M7 10l5 5 5-5"/></svg>';
const chevR = '<svg viewBox="0 0 24 24"><path d="M10 7l5 5-5 5"/></svg>';
const TYPE_LBL = { all: 'Semua', keluar: 'Keluar', masuk: 'Masuk', pindah: 'Transfer' };

function txRow(r, acct = null) {
  let dir = r.tipe;
  if (acct && r.tipe === 'pindah') dir = r.akun === acct ? 'keluar' : 'masuk';
  const sign = dir === 'masuk' ? '+ ' : dir === 'keluar' ? '- ' : '';
  const cls = dir === 'masuk' ? 'in' : dir === 'keluar' ? 'out' : 'mv';
  const meta = r.tipe === 'pindah' ? `${badge(r.akun)}→ ${badge(r.ke_akun)}` : `${badge(r.akun)}${esc(r.kategori)}`;
  return `<button class="row" data-tx="${r.id}">${txIcon(r)}<div class="body"><div class="what">${esc(r.ket || r.kategori)}</div><div class="meta">${meta}</div></div><div class="end"><div class="amt ${cls}">${sign}Rp ${rpBare(r.nominal)}</div></div></button>`;
}
function dayGroups(rows, acct = null) {
  const byDay = new Map();
  for (const r of rows) byDay.set(r.tanggal, [...(byDay.get(r.tanggal) ?? []), r]);
  return [...byDay].map(([d, list]) => {
    const net = list.reduce((s, r) => {
      if (r.tipe === 'masuk') return s + r.nominal;
      if (r.tipe === 'keluar') return s - r.nominal;
      if (acct) return s + (r.akun === acct ? -r.nominal : r.nominal);
      return s;
    }, 0);
    return `<div class="day"><div class="day-h"><span>${dayName(d)}</span>${net ? `<span class="num ${net > 0 ? 'in' : ''}">${net > 0 ? '+' : '-'} Rp ${rpBare(net)}</span>` : ''}</div>
      <div class="list">${list.map((r) => txRow(r, acct)).join('')}</div></div>`;
  }).join('');
}
const sortTx = (a, b) => b.tanggal.localeCompare(a.tanggal) || b.id - a.id;
const emptyBox = (t, s, k = 'receipt') => `<div class="empty">${icon([k, '#8a94a8'], 'lg')}<b>${t}</b>${s}</div>`;

// ---------- Beranda
function renderBeranda() {
  const d = data;
  const rows = txs().filter(inPeriod).filter((r) => ui.type === 'all' || r.tipe === ui.type).sort(sortTx);
  const s = stats(txs().filter(inPeriod));
  $('#v-beranda').innerHTML = `
    <div class="bar center">
      <button class="circle" data-act="settings" aria-label="Pengaturan"><svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/></svg></button>
      <button class="pill" data-act="period">${periodLabel()}${chev}</button>
      <button class="orb" data-act="ai" aria-label="Tanya Nabila"><img src="../assets/office/faces/sec.webp" alt=""></button>
    </div>
    <button class="saldo" data-act="hide" style="display:block;width:100%">
      <span class="lbl">Total Saldo${DEMO ? '<span class="demo-flag">DEMO</span>' : ''}</span>
      <span class="big">${mask(d.cash)}</span>
      <span class="sub">${synced ? `diperbarui ${synced}` : ''}</span>
    </button>
    <div class="sec-h"><h2>Keuangan Anda</h2><button class="pill sm" data-tab="statistik">Detail ${chevR}</button></div>
    <div class="duo">
      <button class="money-card" data-tab="statistik">${icon(['pig', '#3fcf7f'])}<span>Pemasukan</span><b>${ui.hide ? 'Rp ••••••' : money(s.masuk)}</b></button>
      <button class="money-card" data-tab="statistik">${icon(['receipt', '#ff7d6b'])}<span>Pengeluaran</span><b>${ui.hide ? 'Rp ••••••' : money(s.keluar)}</b></button>
    </div>
    <div class="sheet-sec">
      <div class="sec-h"><h2>Transaksi</h2><button class="pill sm" data-act="type">${TYPE_LBL[ui.type]}${chev}</button></div>
      ${rows.length ? dayGroups(rows.slice(0, 40)) + (rows.length > 40 ? '<button class="btn sm more" data-tab="aktivitas">Lihat semua</button>' : '')
        : emptyBox('Belum ada transaksi', `di ${periodLabel()}.`)}
      ${IN_APP ? '' : '<p class="foot">Pakai Android? <a href="BukuKas.apk" download>Pasang app Buku Kas (.apk)</a></p>'}
    </div>`;
}

// Dompet: langganan (Netflix, Spotify…) dipisah dari tagihan/cicilan/utang
const isSub = (b) => b.jenis === 'langganan';
const perMonth = (list) => list.reduce((s, b) => s + b.nominal / (b.every || 1), 0);
function billSection(title, list, kind) {
  const plus = '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>';
  return `<div class="sec-h"><h2>${title}</h2><button class="pill sm" data-act="bills" data-kind2="${kind}">${ui.hide ? 'Rp ••••' : `Rp ${short(perMonth(list))}`}/bln ${chevR}</button></div>
    <div class="subs">${list.map((b) => { const s = billState(b); return `<button class="sub-card ${kind === 'debt' ? 'tall' : ''}" data-bill="${b.id}" style="--sc:${subColor(b)}">
        <span class="nm">${esc(b.nama)}</span><span><span class="v">${mask(b.nominal)}</span><span class="d">${b.due ? dShort(b.due) : `tgl ${b.tgl}`} · ${s.txt}</span>${kind === 'debt' && b.sisa !== '' && b.sisa != null ? `<span class="d">sisa ${b.sisa}× cicilan</span>` : ''}</span>${s.cls !== 'ok' ? `<i class="st ${s.cls}"></i>` : ''}</button>`; }).join('')}
      <button class="sub-card add" data-newbill="${kind === 'sub' ? 'langganan' : 'cicilan'}">${plus}${kind === 'sub' ? 'Langganan' : 'Tagihan'}</button></div>`;
}

// ---------- Dompet
function renderDompet() {
  const d = data, acc = accounts();
  const on = d.bills.filter((b) => b.aktif).sort((a, b) => (a.left ?? 999) - (b.left ?? 999));
  const p = d.portfolio ?? { list: [], total: 0 };
  $('#v-dompet').innerHTML = `
    <div class="wallet-top">
      <div><div class="lbl">Total Saldo${DEMO ? '<span class="demo-flag">DEMO</span>' : ''}</div><div class="big">${mask(d.cash)}</div></div>
      <div class="tools glass">
        <button data-act="hide" aria-label="${ui.hide ? 'Tampilkan' : 'Sembunyikan'} saldo">${ui.hide ? '<svg viewBox="0 0 24 24"><path d="M2.5 12s3.5-6.5 9.5-6.5 9.5 6.5 9.5 6.5-3.5 6.5-9.5 6.5S2.5 12 2.5 12z"/><circle cx="12" cy="12" r="3"/></svg>' : '<svg viewBox="0 0 24 24"><path d="M3 3l18 18M10.6 5.6A10 10 0 0 1 12 5.5c6 0 9.5 6.5 9.5 6.5a17 17 0 0 1-3.2 4M6.6 6.6C4 8.3 2.5 12 2.5 12s3.5 6.5 9.5 6.5a9 9 0 0 0 4.4-1.1M9.9 9.9a3 3 0 0 0 4.2 4.2"/></svg>'}</button>
        <button data-act="transfer" aria-label="Transfer antar akun"><svg viewBox="0 0 24 24"><path d="M4 8h14l-3-3M20 16H6l3 3"/></svg></button>
        <button data-act="newacct" aria-label="Tambah akun"><svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg></button>
      </div>
    </div>
    ${billSection('Langganan', on.filter(isSub), 'sub')}
    ${billSection('Tagihan & Utang', on.filter((b) => !isSub(b)), 'debt')}
    <div class="sec-h"><h2>Kartu</h2></div>
    ${acc.length ? `<div class="stack">${acc.map(([k, v]) => bankCard(k, v, { attr: `data-acct="${esc(k)}"` })).join('')}</div>` : emptyBox('Belum ada akun', 'Tambah akun pakai tombol + di atas.', 'card')}
    <div class="sec-h"><h2>Tabungan & Investasi</h2><button class="pill sm" data-newsave>+ Setor</button></div>
    ${p.list.length ? `<div class="stack">${p.list.map(assetCard).join('')}</div><p class="foot">Total ${mask(p.total)} · di luar Total Saldo</p>` : emptyBox('Belum ada tabungan', 'Catat emas, reksadana, saham, dll.', 'pig')}`;
}

// ---------- Aktivitas
function renderAktivitas() {
  const q = ui.q.trim().toLowerCase();
  const all = txs().filter(inPeriod);
  const rows = all.filter((r) => ui.type === 'all' || r.tipe === ui.type)
    .filter((r) => !q || `${r.ket} ${r.kategori} ${r.akun} ${r.ke_akun} ${r.nominal}`.toLowerCase().includes(q)).sort(sortTx);
  const s = stats(all);
  $('#v-aktivitas').innerHTML = `
    <div class="bar"><h1>Aktivitas</h1>
      <button class="circle" data-act="search" aria-label="Cari"><svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="6.5"/><path d="M20 20l-4.2-4.2"/></svg></button>
      <button class="pill" data-act="period">${ui.period === 'all' ? 'Semua Periode' : `${BULAN[+ui.period.slice(5) - 1].slice(0, 3)} ${ui.period.slice(0, 4)}`}${chev}</button></div>
    ${ui.search || q ? `<div class="wrap" style="margin-bottom:12px"><div class="nb-form" style="margin:0"><input id="q" type="search" value="${esc(ui.q)}" placeholder="Cari bakso, GoPay, 25000…" style="flex:1;border:0;outline:0;background:transparent;height:44px;padding:0 12px;font-size:16px"></div></div>` : ''}
    <div class="duo">
      <div class="money-card flat"><span>Pengeluaran</span><b class="out">${money(s.keluar)}</b></div>
      <div class="money-card flat"><span>Pemasukan</span><b class="in">${money(s.masuk)}</b></div>
    </div>
    <div class="sec-h"><h2 style="font-size:16px">${rows.length} transaksi</h2><button class="pill sm" data-act="type">${TYPE_LBL[ui.type]}${chev}</button></div>
    ${rows.length ? dayGroups(rows) : emptyBox(q || ui.type !== 'all' ? 'Nggak ada yang cocok' : 'Belum ada transaksi', q || ui.type !== 'all' ? 'Coba kata lain / ganti filter.' : `di ${periodLabel()}.`)}`;
}

// ---------- Statistik
function wave(pct, over) {
  const W = 300, mid = 11, x = Math.max(4, Math.min(W - 4, (pct / 100) * W));
  let d = `M2 ${mid}`;
  for (let i = 2; i <= x; i += 2) d += ` L${i} ${(mid + Math.sin(i / 7) * 4.5).toFixed(2)}`;
  return `<svg class="wave ${over ? 'over' : ''}" viewBox="0 0 ${W} 22" preserveAspectRatio="none" aria-hidden="true">
    <path class="track" d="M${Math.min(W - 2, x + 9)} ${mid} L${W - 2} ${mid}" stroke-width="5" stroke-linecap="round" fill="none"/>
    <path class="fill" d="${d}" stroke-width="5" stroke-linecap="round" stroke-linejoin="round" fill="none"/><circle class="dot" cx="${W - 3}" cy="${mid}" r="3"/></svg>`;
}
function donut(list, total) {
  const R = 52, C = 2 * Math.PI * R;
  let off = 0;
  const segs = list.map(([k, v]) => {
    const len = (v / total) * C, gap = list.length > 1 ? Math.min(4, len * 0.3) : 0;
    const s = `<circle cx="66" cy="66" r="${R}" fill="none" stroke="${catOf(k)[1]}" stroke-width="16" stroke-dasharray="${Math.max(0, len - gap)} ${C}" stroke-dashoffset="${-off}" stroke-linecap="round" transform="rotate(-90 66 66)"/>`;
    off += len; return s;
  }).join('');
  return `<svg class="donut" viewBox="0 0 132 132"><circle cx="66" cy="66" r="${R}" fill="none" stroke="var(--surface-2)" stroke-width="16"/>${segs}
    <text x="66" y="66" text-anchor="middle">${short(total).replace(' ', '')}</text><text class="t2" x="66" y="82" text-anchor="middle">keluar</text></svg>`;
}
function renderStatistik() {
  const d = data, t = d.today, j = d.jatah, spent = spentOn(t);
  const s = stats(txs().filter(inPeriod));
  const pct = j ? Math.min(100, (spent / Math.max(j.total, 1)) * 100) : 0;
  const days = Array.from({ length: 14 }, (_, i) => addDays(t, i - 13));
  const vals = days.map(spentOn), vmax = Math.max(...vals, 1);
  const top = s.kat.slice(0, 5), rest = s.kat.slice(5).reduce((a, [, v]) => a + v, 0);
  const list = rest ? [...top, ['Lainnya', rest]] : top;
  $('#v-statistik').innerHTML = `
    <div class="bar"><h1>Statistik</h1><button class="pill" data-act="period">${periodLabel()}${chev}</button></div>
    <div class="block">
      <div class="block-h">Jatah hari ini <span class="muted">sisa ${d.days} hari bulan ini</span></div>
      ${j ? `<div class="card pad">
        <div class="jatah-top"><div><div class="lbl">Maks dipakai</div><div class="lg num">${money(j.total)}</div></div>
          <div class="side">sudah keluar<span class="num ${spent > j.total ? 'out' : ''}">${money(spent)}</span></div></div>
        ${wave(pct, spent > j.total)}
        <div class="meter-cap"><span>${spent > j.total ? `lewat ${money(spent - j.total)}` : `sisa ${money(j.total - spent)}`}</span><span>${d.spentYesterday ? `kemarin ${money(d.spentYesterday)}` : 'kemarin kosong'}</span></div>
        <div class="split">
          <div>${icon(CAT['Makan & Minum'], 'sm')}<div><span>Makan</span><b class="num">${short(j.makan)}</b></div></div>
          <div>${icon(CAT.Transport, 'sm')}<div><span>Bensin</span><b class="num">${short(j.bensin)}</b></div></div>
          <div>${icon(CAT.Lainnya, 'sm')}<div><span>Lain</span><b class="num">${short(j.lain)}</b></div></div>
        </div></div>` : `<div class="alert"><b>Uang siap pakai nggak cukup</b> buat nutup tagihan bulan ini. Kurang ${money(d.kurang)}.</div>`}
    </div>
    <div class="duo">
      <div class="money-card flat"><span>Pemasukan</span><b class="in">${money(s.masuk)}</b></div>
      <div class="money-card flat"><span>Pengeluaran</span><b class="out">${money(s.keluar)}</b></div>
    </div>
    <div class="block">
      <div class="block-h">Pengeluaran per Kategori</div>
      <div class="card pad">${list.length ? `<div class="donut-wrap">${donut(list, s.keluar)}<div class="legend">${list.map(([k, v]) => `<div style="--c:${catOf(k)[1]}"><i></i><span>${esc(k)}</span><b>${Math.round((v / s.keluar) * 100)}%</b></div>`).join('')}</div></div>` : '<div class="muted" style="text-align:center">Belum ada pengeluaran.</div>'}</div>
    </div>
    <div class="block">
      <div class="block-h">Pengeluaran harian <span class="muted">14 hari</span></div>
      <div class="card">
        <div class="spark">${vals.map((v, i) => `<div class="${days[i] === t ? 'today' : ''} ${v ? '' : 'zero'}" title="${dayName(days[i])}: ${rp(v)}"><i style="height:${Math.max(6, (v / vmax) * 100)}%"></i></div>`).join('')}</div>
        <div class="spark-x">${days.map((x, i) => `<span>${i % 2 === 1 || x === t ? +x.slice(8) : ''}</span>`).join('')}</div>
      </div>
    </div>
    <div class="block">
      <div class="block-h">Selisih ${periodLabel()}</div>
      <div class="card pad" style="display:flex;justify-content:space-between;align-items:center"><span class="muted">Masuk − keluar</span><b class="num ${s.masuk - s.keluar >= 0 ? 'in' : 'out'}" style="font-size:18px">${s.masuk - s.keluar < 0 ? '−' : '+'} Rp ${rpBare(s.masuk - s.keluar)}</b></div>
    </div>`;
}

function render() {
  if (!data) return;
  renderBeranda(); renderDompet(); renderAktivitas(); renderStatistik();
  pageRefresh?.();
}

// ---------- navigasi
function go(name) {
  tab = name;
  $$('[data-tab]').forEach((b) => b.classList.toggle('on', b.dataset.tab === name));
  $$('.view').forEach((v) => { v.hidden = v.id !== `v-${name}`; });
  $('#main').scrollTop = 0; window.scrollTo(0, 0);
  store.set('fin-tab', name);
}
function dial(open) {
  $('#dial').hidden = !open; $('#dial-bg').hidden = !open;
  $('#fab').setAttribute('aria-expanded', String(open));
}

// ---------- halaman tumpuk
const pageEl = $('#page');
let pageRefresh = null;
function openPage(html, refresh = null) {
  pageEl.innerHTML = `<div class="page-in">${html}</div>`;
  pageEl.hidden = false; pageRefresh = refresh;
  document.body.style.overflow = 'hidden';
  pageEl.scrollTop = 0;
}
function closePage() { pageEl.hidden = true; pageEl.innerHTML = ''; pageRefresh = null; if ($('#sheet-wrap').hidden) document.body.style.overflow = ''; }
const backBtn = '<button type="button" class="circle" data-act="back" aria-label="Kembali"><svg viewBox="0 0 24 24"><path d="M19 12H5M11 6l-6 6 6 6"/></svg></button>';

// detail kartu: geser kiri-kanan ganti akun
function openAcct(name) {
  const acc = accounts();
  let cur = Math.max(0, acc.findIndex(([k]) => k === name));
  const step = () => ($('#acct-car .bank')?.offsetWidth ?? 0) + 12;
  const list = () => {
    const [k] = acc[cur] ?? [];
    const rows = txs().filter((r) => r.akun === k || r.ke_akun === k).sort(sortTx);
    $('#acct-dots').innerHTML = acc.map((_, i) => `<i class="${i === cur ? 'on' : ''}"></i>`).join('');
    $('#acct-acts').innerHTML = `<button class="btn tonal" data-act="transfer" data-from="${esc(k)}"><svg viewBox="0 0 24 24"><path d="M4 8h14l-3-3M20 16H6l3 3"/></svg>Transfer</button><button class="btn" data-act="adjust" data-acct2="${esc(k)}"><svg viewBox="0 0 24 24">${P.pen}</svg>Ubah saldo</button>`;
    $('#acct-list').innerHTML = rows.length ? dayGroups(rows.slice(0, 80), k) : emptyBox('Belum ada transaksi', 'Transaksi rekening ini akan muncul di sini.');
  };
  openPage(`<div class="pbar">${backBtn}<h1></h1><button class="circle" data-act="hide" aria-label="Sembunyikan saldo"><svg viewBox="0 0 24 24"><path d="M2.5 12s3.5-6.5 9.5-6.5 9.5 6.5 9.5 6.5-3.5 6.5-9.5 6.5S2.5 12 2.5 12z"/><circle cx="12" cy="12" r="3"/></svg></button></div>
    <div class="carousel" id="acct-car">${acc.map(([k, v]) => bankCard(k, v, { full: true })).join('')}</div>
    <div class="dots" id="acct-dots"></div><div class="acts2" id="acct-acts"></div><div id="acct-list"></div>`,
  () => { // data berubah → gambar ulang kartu & daftar
    const keep = acc[cur]?.[0];
    acc.splice(0, acc.length, ...accounts());
    cur = Math.max(0, acc.findIndex(([k]) => k === keep));
    $('#acct-car').innerHTML = acc.map(([k, v]) => bankCard(k, v, { full: true })).join('');
    $('#acct-car').scrollLeft = cur * step();
    list();
  });
  const car = $('#acct-car');
  requestAnimationFrame(() => { car.scrollLeft = cur * step(); });
  let t;
  car.addEventListener('scroll', () => {
    clearTimeout(t);
    t = setTimeout(() => {
      const i = Math.round(car.scrollLeft / step());
      if (i !== cur && acc[i]) { cur = i; list(); }
    }, 90);
  });
  list();
}

// catat / ubah transaksi (masuk/keluar) & transfer — halaman penuh ala contoh
const tf = {};
function amountInput(n, cls) {
  return `<input name="nominal" class="${cls}" inputmode="numeric" enterkeyhint="done" autocomplete="off" placeholder="Rp 0" value="${n ? `Rp ${rpBare(n)}` : ''}">`;
}
function openTx(row = null, type = null) {
  if (row?.tipe === 'pindah' || type === 'pindah') return openTransfer(row?.akun ?? null, row);
  Object.assign(tf, { row, form: 'tx', type: type ?? row?.tipe ?? 'keluar', akun: row?.akun ?? accounts()[0]?.[0] ?? 'Cash', kategori: row?.kategori ?? null, n: undefined, ket: undefined, tgl: undefined });
  const draw = () => {
    const T = tf.type, r = tf.row;
    tf.kategori ??= T === 'masuk' ? 'Gaji' : 'Makan & Minum';
    openPage(`<form id="pform" autocomplete="off">
      <div class="pbar">${backBtn}<h1>${r ? 'Ubah Transaksi' : 'Catat Transaksi'}</h1></div>
      <div class="seg2">${[['keluar', 'Pengeluaran'], ['masuk', 'Pemasukan']].map(([v, l]) => `<button type="button" data-ttype="${v}" class="${T === v ? 'on' : ''}">${l}</button>`).join('')}</div>
      <div class="big-amt"><label>Nominal ${T === 'masuk' ? 'pemasukan' : 'pengeluaran'}</label>${amountInput(tf.n ?? r?.nominal, T === 'masuk' ? 'in' : 'out')}<div class="hint"></div></div>
      <div class="quick">${[1e4, 2e4, 5e4, 1e5].map((v) => `<button type="button" data-plus="${v}">+${short(v).replace(' ', '')}</button>`).join('')}</div>
      <div class="tiles" id="tiles"></div>
      <div class="tiles">
        <label class="tile wide">${icon(['pen', '#8a94a8'], 'sm')}<input name="ket" value="${esc(tf.ket ?? r?.ket ?? '')}" placeholder="Catatan (${T === 'masuk' ? 'gaji Desember' : 'nasi padang'})"></label>
        <label class="tile wide">${icon(['cal', '#8a94a8'], 'sm')}<input type="date" name="tanggal" value="${tf.tgl ?? r?.tanggal ?? witaToday()}" max="${addDays(witaToday(), 1)}"></label>
      </div>
      <p class="err-line"></p>
      <div class="page-acts">${r ? `<button type="button" class="btn danger" data-del="${r.id}">Hapus</button>` : ''}<button type="submit" class="btn primary"><svg viewBox="0 0 24 24"><path d="M5 12l5 5 9-10"/></svg>Simpan</button></div>
    </form>`);
    drawTiles();
    if (!r) setTimeout(() => $('#pform [name=nominal]')?.focus(), 80);
  };
  tf.draw = draw;
  draw();
}
function drawTiles() {
  const n = amt(), box = $('#tiles'); if (!box) return;
  const sal = (k) => data?.saldo?.[k] ?? 0;
  const dn = '<svg class="chev" viewBox="0 0 24 24"><path d="M7 10l5 5 5-5"/></svg>';
  if (tf.form === 'tx') {
    const undo = tf.row && tf.row.akun === tf.akun ? (tf.row.tipe === 'masuk' ? -tf.row.nominal : tf.row.nominal) : 0;
    const after = sal(tf.akun) + undo + (tf.type === 'masuk' ? n : -n);
    box.innerHTML = `<button type="button" class="tile" data-pick="akun">${badgeLg(tf.akun)}${dn}<b>${esc(tf.akun)}</b><span class="${n && after < 0 ? 'warn' : ''}">${n ? `Jadi ${mask(after)}` : mask(sal(tf.akun))}</span></button>
      <button type="button" class="tile" data-pick="kategori">${catIcon(tf.kategori)}${dn}<b>${esc(tf.kategori)}</b><span>Kategori</span></button>`;
  } else {
    box.innerHTML = `<button type="button" class="tile" data-pick="akun">${badgeLg(tf.akun)}${dn}<b>${esc(tf.akun)}</b><span>Dari · ${n ? `jadi ${mask(sal(tf.akun) - n)}` : mask(sal(tf.akun))}</span></button>
      <button type="button" class="tile" data-pick="ke_akun">${tf.ke_akun ? badgeLg(tf.ke_akun) : icon(['swap', '#8a94a8'])}${dn}<b>${esc(tf.ke_akun || 'Pilih tujuan')}</b><span>Ke${tf.ke_akun && n ? ` · jadi ${mask(sal(tf.ke_akun) + n)}` : ''}</span></button>`;
  }
}
function openTransfer(from = null, row = null) {
  Object.assign(tf, { row, form: 'pindah', type: 'pindah', akun: row?.akun ?? from ?? accounts()[0]?.[0] ?? 'BCA', ke_akun: row?.ke_akun ?? '' });
  openPage(`<form id="pform" autocomplete="off">
    <div class="pbar">${backBtn}<h1>${row ? 'Ubah Transfer' : 'Transfer'}</h1></div>
    <div class="big-amt"><label>Nominal transfer</label>${amountInput(row?.nominal, '')}<div class="hint"></div></div>
    <div class="quick">${[5e4, 1e5, 5e5, 1e6].map((v) => `<button type="button" data-plus="${v}">+${short(v).replace(' ', '')}</button>`).join('')}</div>
    <div class="tiles" id="tiles"></div>
    <div class="tiles">
      <label class="tile wide">${icon(['pen', '#8a94a8'], 'sm')}<input name="ket" value="${esc(row?.ket ?? '')}" placeholder="Catatan (tarik tunai, top up…)"></label>
      <label class="tile wide">${icon(['cal', '#8a94a8'], 'sm')}<input type="date" name="tanggal" value="${row?.tanggal ?? witaToday()}" max="${addDays(witaToday(), 1)}"></label>
    </div>
    <p class="err-line"></p>
    <div class="page-acts">${row ? `<button type="button" class="btn danger" data-del="${row.id}">Hapus</button>` : ''}<button type="submit" class="btn primary"><svg viewBox="0 0 24 24"><path d="M5 12l5 5 9-10"/></svg>Simpan</button></div>
  </form>`);
  drawTiles();
  if (!row) setTimeout(() => $('#pform [name=nominal]')?.focus(), 80);
}
const amt = () => { const v = $('#pform [name=nominal]')?.value ?? ''; return /[a-z,]/i.test(v.replace(/^rp\s?/i, '')) ? parseAmount(v) : +v.replace(/\D/g, '') || 0; };
pageEl.addEventListener('input', (e) => {
  if (e.target.name === 'nominal' && e.target.closest('#pform')) {
    const raw = e.target.value, typed = /[a-z,]/i.test(raw.replace(/^rp\s?/i, ''));
    if (!typed) { const n = +raw.replace(/\D/g, ''); e.target.value = n ? `Rp ${n.toLocaleString('id-ID')}` : ''; }
    const h = $('.big-amt .hint', pageEl); if (h) h.textContent = typed ? (parseAmount(raw) ? rp(parseAmount(raw)) : 'contoh: 25rb, 1,5jt') : '';
    drawTiles();
  }
  if (e.target.name === 'acct-name' || e.target.name === 'saldo-awal') newAcctPreview();
});
pageEl.addEventListener('click', (e) => {
  const tt = e.target.closest('[data-ttype]');
  if (tt) { tf.n = amt(); tf.ket = $('#pform [name=ket]').value; tf.tgl = $('#pform [name=tanggal]').value; tf.type = tt.dataset.ttype; tf.kategori = null; return tf.draw(); }
  const pl = e.target.closest('[data-plus]');
  if (pl) { const inp = $('#pform [name=nominal]'); const n = amt() + +pl.dataset.plus; inp.value = `Rp ${n.toLocaleString('id-ID')}`; $('.big-amt .hint', pageEl).textContent = ''; drawTiles(); return; }
  const pk = e.target.closest('[data-pick]');
  if (pk) return pick(pk.dataset.pick);
  const kd = e.target.closest('[data-kind]');
  if (kd) { na.kind = kd.dataset.kind; na.name = NEW_ACCT[na.kind][0]; return drawNewAcct(); }
  const pv = e.target.closest('[data-prov]');
  if (pv) { na.name = pv.dataset.prov; $('#pform [name=acct-name]').value = ''; return drawNewAcct(); }
  if (e.target.closest('[data-del]')) delTx(+e.target.closest('[data-del]').dataset.del);
});
pageEl.addEventListener('submit', async (e) => {
  e.preventDefault();
  const f = e.target, err = $('.err-line', f), btn = $('button[type=submit]', f);
  err.textContent = '';
  let body;
  try {
    const n = amt(), tanggal = f.elements.tanggal?.value || witaToday(), ket = f.elements.ket?.value.trim() ?? '';
    if (tf.form === 'newacct') {
      const name = f.elements['acct-name'].value.trim() || na.name, s = parseAmount(f.elements['saldo-awal'].value);
      if (!name) throw new Error('Nama akun belum diisi');
      if (accounts().some(([k]) => k.toLowerCase() === name.toLowerCase())) throw new Error(`Akun ${name} udah ada`);
      if (!(s > 0)) throw new Error('Isi saldo awal (akun muncul begitu ada catatan)');
      body = { op: 'tx.add', rows: [{ tanggal: witaToday(), tipe: 'masuk', nominal: s, kategori: 'Penyesuaian', ket: 'saldo awal', akun: name, ke_akun: '' }] };
    } else {
      if (!(n > 0)) throw new Error('Isi nominal dulu');
      const row = { tanggal, tipe: tf.type, nominal: n, kategori: tf.form === 'pindah' ? 'Lainnya' : tf.kategori || 'Lainnya', ket, akun: tf.akun || 'Cash', ke_akun: tf.form === 'pindah' ? tf.ke_akun : '' };
      if (tf.form === 'pindah' && !row.ke_akun) throw new Error('Pilih akun tujuan');
      if (tf.form === 'pindah' && row.ke_akun === row.akun) throw new Error('Akun asal & tujuan sama');
      body = tf.row ? { op: 'tx.edit', id: tf.row.id, set: row } : { op: 'tx.add', rows: [row] };
    }
  } catch (x) { err.textContent = x.message; return; }
  btn.disabled = true;
  try {
    const r = await call('/api/fin', body);
    closePage();
    if (r.data) { data = r.data; render(); }
    toast(tf.form === 'newacct' ? 'Akun ditambah' : tf.row ? 'Perubahan disimpan' : 'Transaksi tersimpan');
  } catch (x) { err.textContent = x.message; btn.disabled = false; }
});

// pilih akun / kategori (lembar bawah)
let sheetPick = null;
function pick(what) {
  const cur = tf[what];
  if (what === 'kategori') {
    const list = tf.type === 'masuk' ? KAT_IN : KAT_OUT;
    openSheet(`<h3>Kategori</h3><div class="pick">${list.map((k) => `<button type="button" data-pickv="${esc(k)}" class="${k === cur ? 'on' : ''}">${catIcon(k)}<span>${esc(k)}</span></button>`).join('')}</div>
      <div class="pick-free"><input placeholder="Kategori lain… (Enter)" data-free enterkeyhint="done"></div>`, null);
  } else {
    const list = knownAkun().filter((k) => !(what === 'ke_akun' && k === tf.akun));
    openSheet(`<h3>${what === 'ke_akun' ? 'Ke akun' : 'Akun'}</h3><div class="pick">${list.map((k) => `<button type="button" data-pickv="${esc(k)}" class="${k === cur ? 'on' : ''}">${badgeLg(k)}<span>${esc(k)}</span><small>${data?.saldo?.[k] != null ? mask(data.saldo[k]) : 'baru'}</small></button>`).join('')}</div>
      <div class="pick-free"><input placeholder="Akun lain… (Enter)" data-free enterkeyhint="done"></div>`, null);
  }
  sheetPick = (v) => { tf[what] = v; closeSheet(); drawTiles(); };
}

// tambah akun (= catat saldo awal, kategori Penyesuaian)
const NEW_ACCT = { bank: ['BCA', 'BRI', 'Mandiri', 'BNI', 'Jago', 'SeaBank', 'BSI', 'blu', 'Jenius', 'CIMB'], ewallet: ['GoPay', 'OVO', 'Dana', 'ShopeePay', 'LinkAja'], cash: ['Cash'] };
const na = { kind: 'bank', name: 'BCA' };
function openNewAcct() {
  Object.assign(na, { kind: 'bank', name: 'BCA' }); tf.form = 'newacct'; tf.row = null;
  openPage(`<form id="pform" autocomplete="off">
    <div class="pbar">${backBtn}<h1>Tambah Akun Baru</h1></div>
    <div class="wrap" id="na-card" style="margin-bottom:16px"></div>
    <div class="seg2 sm" id="na-kind"></div>
    <div class="wrap" style="margin-bottom:12px"><div class="chips" id="na-prov"></div></div>
    <div class="form-list">
      <label class="frow">${icon(['pen', '#8a94a8'], 'sm')}<input name="acct-name" placeholder="Nama lain (opsional, mis. BCA Bisnis)"></label>
      <label class="frow">${icon(['coin', '#8a94a8'], 'sm')}<input name="saldo-awal" inputmode="decimal" placeholder="Saldo awal (mis. 1,5jt)"></label>
    </div>
    <p class="foot" style="text-align:left;margin:10px 20px 0">Dicatat sebagai pemasukan "saldo awal" kategori Penyesuaian (nggak ikut hitungan pemasukan).</p>
    <p class="err-line"></p>
    <div class="page-acts"><button type="submit" class="btn primary"><svg viewBox="0 0 24 24"><path d="M5 12l5 5 9-10"/></svg>Simpan</button></div>
  </form>`);
  drawNewAcct();
}
function drawNewAcct() {
  $('#na-kind').innerHTML = [['bank', 'Bank'], ['ewallet', 'E-Wallet'], ['cash', 'Tunai']].map(([v, l]) => `<button type="button" data-kind="${v}" class="${na.kind === v ? 'on' : ''}">${l}</button>`).join('');
  $('#na-prov').innerHTML = NEW_ACCT[na.kind].map((p) => `<button type="button" data-prov="${p}" class="${na.name === p ? 'on' : ''}">${p}</button>`).join('');
  newAcctPreview();
}
function newAcctPreview() {
  const f = $('#pform'); if (!f || tf.form !== 'newacct') return;
  const name = f.elements['acct-name'].value.trim() || na.name;
  $('#na-card').innerHTML = bankCard(name, parseAmount(f.elements['saldo-awal'].value), { full: true }).replace('<button type="button"', '<div').replace(/<\/button>$/, '</div>');
}

// ubah saldo akun (selisih dicatat sebagai Penyesuaian)
function openAdjust(name) {
  const now = data.saldo[name] ?? 0;
  openSheet(`<h3>Ubah saldo ${esc(name)}<small>sekarang di catatan: ${rp(now)}</small></h3>
    <div class="field"><span>Saldo sebenarnya sekarang</span><div class="amount"><b>Rp</b><input name="nominal" inputmode="decimal" placeholder="0"></div><div class="amount-hint"></div></div>
    <p class="muted" style="font-size:13px;margin:0 4px">Selisihnya dicatat otomatis sebagai Penyesuaian (nggak ikut hitungan pemasukan/pengeluaran).</p>
    <p class="err-line"></p>
    <div class="sheet-acts"><button type="button" class="btn" data-close>Batal</button><button type="submit" class="btn primary">Sesuaikan</button></div>`,
  () => {
    if (!val('nominal')) throw new Error('Isi saldo sebenarnya');
    const diff = parseAmount(val('nominal')) - now;
    if (!diff) throw new Error('Saldonya udah sama');
    return { op: 'tx.add', rows: [{ tanggal: witaToday(), tipe: diff > 0 ? 'masuk' : 'keluar', nominal: Math.abs(diff), kategori: 'Penyesuaian', ket: `penyesuaian saldo ${name}`, akun: name, ke_akun: '' }] };
  });
}

// tagihan: halaman daftar + aksi per tagihan
function billRow(b) {
  const s = billState(b);
  return `<div class="bill">
    <div class="top-line">${icon(BILL_IC[b.jenis] ?? CAT.Tagihan)}
      <div style="flex:1;min-width:0"><div style="font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(b.nama)}</div>
        <div class="muted" style="font-size:12.5px;display:flex;gap:6px;align-items:center;flex-wrap:wrap">tgl ${b.tgl}${b.every > 1 ? ` · tiap ${b.every} bln` : ''}${b.akun ? ` · ${badge(b.akun)}` : ''}${b.sisa !== '' ? ` · sisa ${b.sisa}×` : ''}</div></div>
      <div style="text-align:right"><div class="num" style="font-weight:600">${money(b.nominal)}</div><span class="stamp ${s.cls}">${s.txt}</span></div>
    </div>
    <div class="acts">${b.aktif ? `<button class="btn sm ${b.left != null && b.left <= 5 ? 'primary' : ''}" data-pay="${b.id}">Bayar${b.period ? ` ${BULAN[+b.period.slice(5) - 1].slice(0, 3)}` : ''}</button>` : ''}<button class="btn sm" data-editbill="${b.id}">Ubah</button></div>
  </div>`;
}
function openBills(kind = null) {
  const mine = (b) => !kind || (kind === 'sub' ? isSub(b) : !isSub(b));
  const draw = () => {
    const on = data.bills.filter((b) => b.aktif && mine(b)).sort((a, b) => (a.left ?? 999) - (b.left ?? 999)), off = data.bills.filter((b) => !b.aktif && mine(b));
    const perBulan = on.reduce((s, b) => s + b.nominal / (b.every || 1), 0);
    $('#bills-body').innerHTML = `
      <div class="duo"><div class="money-card flat"><span>Disisihkan bulan ini</span><b>${money(data.reserve)}</b></div><div class="money-card flat"><span>${on.length} aktif · per bulan</span><b>${money(Math.round(perBulan))}</b></div></div>
      ${on.length ? `<div class="list" style="margin:0 16px 20px">${on.map(billRow).join('')}</div>` : emptyBox('Belum ada tagihan rutin', 'Catat cicilan, langganan, atau utang biar diingetin H-5 & H-3.')}
      ${off.length ? `<div class="sec-h"><h2 style="font-size:16px">Nonaktif / lunas</h2></div><div class="list" style="margin:0 16px">${off.map(billRow).join('')}</div>` : ''}`;
  };
  openPage(`<div class="pbar">${backBtn}<h1>${kind === 'sub' ? 'Langganan' : kind ? 'Tagihan & Utang' : 'Langganan & Tagihan'}</h1><button class="btn sm tonal" data-newbill="${kind === 'sub' ? 'langganan' : kind ? 'cicilan' : ''}">+ ${kind === 'sub' ? 'Langganan' : 'Tagihan'}</button></div><div id="bills-body"></div>`, draw);
  draw();
}
function openBillCard(b) {
  const s = billState(b);
  openSheet(`<h3>${esc(b.nama)}<small>${esc(b.jenis)} · jatuh tempo tgl ${b.tgl}${b.every > 1 ? ` · tiap ${b.every} bulan` : ''}</small></h3>
    <div class="sub-card" style="--sc:${subColor(b)};width:100%;height:120px;margin-bottom:16px"><span class="nm" style="font-size:16px">${esc(b.nama)}</span><span><span class="v" style="font-size:20px">${money(b.nominal)}</span><span class="d" style="display:block">${b.due ? dShort(b.due) : ''} · ${s.txt}${b.akun ? ` · ${esc(b.akun)}` : ''}</span></span></div>
    <div class="sheet-acts"><button type="button" class="btn" data-editbill="${b.id}">Ubah</button>${b.aktif ? `<button type="button" class="btn primary" data-pay="${b.id}">Bayar${b.period ? ` ${BULAN[+b.period.slice(5) - 1].slice(0, 3)}` : ''}</button>` : ''}</div>`, null);
}

// tabungan: kartu aset → setor / tarik / update nilai
function openAsset(i) {
  const a = data.portfolio.list[i], g = a.nilai != null ? a.nilai - a.modal : 0;
  openSheet(`<h3>${esc(a.aset)}<small>${esc(a.jenis)}${a.nilaiTgl ? ` · nilai per ${dShort(a.nilaiTgl)}` : ' · nilai = modal'}</small></h3>
    <div class="duo" style="padding:0;margin-bottom:16px"><div class="money-card flat"><span>Nilai sekarang</span><b>${money(a.nilai ?? a.modal)}</b></div><div class="money-card flat"><span>Modal</span><b>${money(a.modal)}</b>${g ? `<span class="${g > 0 ? 'in' : 'out'}" style="font-weight:600">${g > 0 ? '+' : '−'}${rpBare(g)} (${((g / a.modal) * 100).toFixed(1)}%)</span>` : ''}</div></div>
    <div class="sheet-acts"><button type="button" class="btn" data-save="tarik" data-i="${i}">Tarik</button><button type="button" class="btn" data-save="nilai" data-i="${i}">Update nilai</button><button type="button" class="btn primary" data-save="setor" data-i="${i}">Setor</button></div>`, null);
}
function openSave(aksi = 'setor', a = null) {
  openSheet(`<h3>${a ? esc(a.aset) : 'Tabungan & investasi'}<small>setor · tarik · update nilai</small></h3>
    <div class="field"><span>Aksi</span>${chips('aksi', ['setor', 'tarik', 'nilai'], aksi, false)}</div>
    ${amountField(0)}
    <div class="two"><label class="field"><span>Jenis</span><select name="jenis">${['emas', 'reksadana', 'pasar uang', 'saham', 'crypto', 'deposito', 'tabungan', 'lainnya'].map((x) => `<option ${a?.jenis === x ? 'selected' : ''}>${x}</option>`).join('')}</select></label>
    <label class="field"><span>Aset</span><input type="text" name="aset" value="${esc(a?.aset ?? '')}" placeholder="Antam, BBCA, …"></label></div>
    <label class="field"><span>Unit (opsional)</span><input type="text" name="unit" placeholder="2 gram · 100 lembar · 0.002 BTC"></label>
    <div class="field"><span>Uangnya dari / ke akun (kosongin kalau cuma update nilai)</span>${chips('akun', knownAkun(), '', true)}</div>
    <label class="field"><span>Tanggal</span><input type="date" name="tanggal" value="${witaToday()}"></label>
    <p class="err-line"></p>
    <div class="sheet-acts"><button type="button" class="btn" data-close>Batal</button><button type="submit" class="btn primary">Simpan</button></div>`,
  () => {
    const n = parseAmount(val('nominal')), aksiV = chipVal('aksi') || 'setor';
    if (!(n > 0)) throw new Error('Nominal belum diisi / nggak kebaca');
    return { op: 'save.add', rows: [{ aksi: aksiV, jenis: val('jenis'), aset: val('aset') || val('jenis'), unit: val('unit'), nominal: n, akun: aksiV === 'nilai' ? '' : chipVal('akun'), tanggal: val('tanggal') }] };
  });
}

// periode, filter, pengaturan
function openPeriod() {
  const months = [...new Set([...txs().map((r) => r.tanggal.slice(0, 7)), data.today.slice(0, 7)])].sort().reverse();
  openSheet(`<h3>Periode</h3><div class="menu-list">${['all', ...months].map((m) => `<button type="button" data-period="${m}" class="${ui.period === m ? 'on' : ''}">${m === 'all' ? 'Semua Periode' : monthName(m)}</button>`).join('')}</div>`, null);
}
function openType() {
  openSheet(`<h3>Tampilkan</h3><div class="menu-list">${Object.entries(TYPE_LBL).map(([v, l]) => `<button type="button" data-ftype="${v}" class="${ui.type === v ? 'on' : ''}">${l === 'Semua' ? 'Semua transaksi' : l}</button>`).join('')}</div>`, null);
}
function openSettings() {
  openSheet(`<h3>Buku Kas<small>${synced ? `data diperbarui ${synced}` : ''}${DEMO ? ' · mode demo' : ''}</small></h3><div class="menu-list">
    <button type="button" data-set="reload">Muat ulang data dari sheet</button>
    <button type="button" data-set="hide">${ui.hide ? 'Tampilkan' : 'Sembunyikan'} saldo</button>
    ${DEMO ? '' : '<button type="button" data-set="key">Ganti kunci</button>'}
    ${IN_APP ? '' : '<button type="button" data-set="apk">Pasang app Android (.apk)</button>'}</div>`, null);
}

// ---------- klik di mana-mana
document.addEventListener('click', (e) => {
  const el = e.target.closest('[data-tab],[data-act],[data-tx],[data-acct],[data-bill],[data-asset],[data-pay],[data-editbill],[data-newbill],[data-newsave],[data-close],[data-dial],[data-period],[data-ftype],[data-set],[data-pickv],[data-save]');
  if (!el) return;
  const ds = el.dataset;
  if (ds.tab) { dial(false); return go(ds.tab); }
  if (ds.dial) {
    dial(false);
    if (ds.dial === 'ai') return openAI();
    if (ds.dial === 'foto') return $('#nb-file').click();
    return openTx();
  }
  if (ds.pickv) return sheetPick?.(ds.pickv);
  if (ds.period) { ui.period = ds.period; closeSheet(); return render(); }
  if (ds.ftype) { ui.type = ds.ftype; closeSheet(); return render(); }
  if (ds.set) {
    closeSheet();
    if (ds.set === 'reload') return load(true);
    if (ds.set === 'hide') return toggleHide();
    if (ds.set === 'key') { store.set('fin-token', null); return gate(true); }
    if (ds.set === 'apk') location.href = 'BukuKas.apk';
    return;
  }
  if (ds.save) { const a = data.portfolio.list[+ds.i]; return openSave(ds.save, a); }
  if (ds.act) {
    const a = ds.act;
    if (a === 'back') return closePage();
    if (a === 'hide') return toggleHide();
    if (a === 'ai') return openAI();
    if (a === 'period') return openPeriod();
    if (a === 'type') return openType();
    if (a === 'settings') return openSettings();
    if (a === 'search') { ui.search = !ui.search; if (!ui.search) ui.q = ''; renderAktivitas(); return $('#q')?.focus(); }
    if (a === 'bills') return openBills(ds.kind2 ?? null);
    if (a === 'transfer') { closeSheet(); return openTransfer(ds.from ?? null); }
    if (a === 'adjust') return openAdjust(ds.acct2);
    if (a === 'newacct') return openNewAcct();
    return;
  }
  if (ds.tx) return openTx(txs().find((r) => String(r.id) === ds.tx));
  if (ds.acct) return openAcct(ds.acct);
  if (ds.bill) return openBillCard(data.bills.find((b) => String(b.id) === ds.bill));
  if (ds.asset) return openAsset(+ds.asset);
  if (ds.pay) return openPay(data.bills.find((b) => String(b.id) === ds.pay));
  if (ds.editbill) return openBill(data.bills.find((b) => String(b.id) === ds.editbill));
  if (el.hasAttribute('data-newbill')) return openBill(null, el.dataset.newbill || 'langganan');
  if (el.hasAttribute('data-newsave')) return openSave();
  if (el.hasAttribute('data-close')) return closeSheet();
});
function toggleHide() { ui.hide = !ui.hide; store.set('fin-hide', ui.hide ? '1' : null); render(); }
document.addEventListener('input', (e) => {
  if (e.target.id === 'q') {
    ui.q = e.target.value;
    const pos = e.target.selectionStart;
    renderAktivitas();
    const q = $('#q'); q.focus(); q.setSelectionRange(pos, pos);
  }
});
$('#fab').addEventListener('click', () => dial($('#dial').hidden));
$('#dial-bg').addEventListener('click', () => dial(false));

// ---------- lembar bawah
const sheetEl = $('#sheet');
let sheetSubmit = null;
function openSheet(html, onSubmit) {
  sheetEl.innerHTML = html;
  sheetSubmit = onSubmit; sheetPick = null;
  $('#sheet-wrap').hidden = false;
  document.body.style.overflow = 'hidden';
}
function closeSheet() { $('#sheet-wrap').hidden = true; sheetSubmit = null; sheetPick = null; if (pageEl.hidden) document.body.style.overflow = ''; }
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') window.__appBack(); });
sheetEl.addEventListener('submit', async (e) => {
  e.preventDefault();
  if (!sheetSubmit) return;
  const btn = $('button[type=submit]', sheetEl), err = $('.err-line', sheetEl);
  err.textContent = '';
  let payload;
  try { payload = sheetSubmit(); } catch (x) { err.textContent = x.message; return; }
  btn.disabled = true; const label = btn.textContent; btn.textContent = 'Menyimpan…';
  try {
    const r = await call('/api/fin', payload);
    closeSheet();
    if (r.data) { data = r.data; render(); }
    toast(r.text?.split('\n')[0] ?? 'Tersimpan');
  } catch (x) { err.textContent = x.message; btn.disabled = false; btn.textContent = label; }
});
const chips = (name, list, v, extra = true) => `<div class="chips" data-chips="${name}">${list.map((x) => `<button type="button" data-v="${esc(x)}" class="${x === v ? 'on' : ''}">${esc(x)}</button>`).join('')}${extra ? `<input type="text" placeholder="lainnya…" value="${v && !list.includes(v) ? esc(v) : ''}" data-free="${name}">` : ''}</div>`;
sheetEl.addEventListener('click', (e) => {
  const b = e.target.closest('[data-chips] button');
  if (b) {
    const box = b.parentElement;
    $$('button', box).forEach((x) => x.classList.toggle('on', x === b));
    const free = $('input', box); if (free) free.value = '';
    return;
  }
  if (e.target.closest('[data-delbill]')) delBill(+e.target.closest('[data-delbill]').dataset.delbill);
});
sheetEl.addEventListener('input', (e) => {
  if (e.target.dataset.free) $$(`[data-chips="${e.target.dataset.free}"] button`, sheetEl).forEach((x) => x.classList.remove('on'));
  if (e.target.name === 'nominal') { const n = parseAmount(e.target.value); const h = $('.amount-hint', sheetEl); if (h) h.textContent = n ? rp(n) : e.target.value ? 'format nggak kebaca (contoh 25rb, 1,5jt, 25000)' : ''; }
});
sheetEl.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && e.target.hasAttribute('data-free') && sheetPick) { e.preventDefault(); const v = e.target.value.trim(); if (v) sheetPick(v); }
});
const chipVal = (name) => $(`[data-chips="${name}"] button.on`, sheetEl)?.dataset.v || $(`[data-free="${name}"]`, sheetEl)?.value.trim() || '';
const val = (name) => sheetEl.elements[name]?.value.trim() ?? '';
const amountField = (v) => `<div class="field"><span>Nominal</span><div class="amount"><b>Rp</b><input name="nominal" inputmode="decimal" enterkeyhint="done" placeholder="0" value="${v ? rpBare(v) : ''}"></div><div class="amount-hint">${v ? rp(v) : ''}</div></div>`;

async function delTx(id) {
  const r = txs().find((x) => x.id === id);
  if (!confirm(`Hapus catatan #${id}${r ? ` (${r.ket || r.kategori} ${rp(r.nominal)})` : ''}? Nggak bisa dibalikin.`)) return;
  try { const j = await call('/api/fin', { op: 'tx.del', id }); closePage(); data = j.data; render(); toast(j.text); } catch (e) { toast(e.message); }
}

// bayar tagihan
function openPay(b) {
  openSheet(`<h3>Bayar ${esc(b.nama)}<small>${b.period ?? ''}</small></h3>
    ${amountField(b.nominal)}
    <div class="field"><span>Dibayar dari</span>${chips('akun', knownAkun(), b.akun || 'Cash')}</div>
    <label class="field"><span>Tanggal bayar</span><input type="date" name="tanggal" value="${witaToday()}"></label>
    <p class="muted" style="font-size:13px;margin:0 4px">Dicatat jadi uang keluar & periode ${b.period ?? 'ini'} ditandai lunas${b.sisa !== '' ? ` (sisa jadi ${Math.max(0, b.sisa - 1)}×)` : ''}.</p>
    <p class="err-line"></p>
    <div class="sheet-acts"><button type="button" class="btn" data-close>Batal</button><button type="submit" class="btn primary">Tandai lunas</button></div>`,
  () => {
    const n = parseAmount(val('nominal'));
    if (!(n > 0)) throw new Error('Nominal belum diisi');
    return { op: 'bill.pay', id: b.id, nominal: n, akun: chipVal('akun') || b.akun || 'Cash', tanggal: val('tanggal') };
  });
}

// tagihan baru / ubah
function openBill(b = null, jenis = 'langganan') {
  const per = b ? b.every : 1;
  openSheet(`<h3>${b ? `Ubah tagihan<small>#${b.id}</small>` : (jenis === 'langganan' ? 'Langganan baru' : 'Tagihan / utang baru')}</h3>
    <label class="field"><span>Nama</span><input type="text" name="nama" value="${esc(b?.nama ?? '')}" placeholder="Netflix, cicilan motor, …" required></label>
    <div class="field"><span>Jenis</span>${chips('jenis', ['langganan', 'cicilan', 'utang', 'tagihan'], b?.jenis ?? jenis, false)}</div>
    ${amountField(b?.nominal ?? 0)}
    <div class="two">
      <label class="field"><span>Jatuh tempo tgl</span><input type="number" name="tgl" min="1" max="31" inputmode="numeric" value="${b?.tgl ?? ''}" placeholder="1–31" required></label>
      <label class="field"><span>Tiap … bulan</span><input type="number" name="every" min="1" max="12" inputmode="numeric" value="${per}"></label>
    </div>
    <div class="two">
      <label class="field"><span>Sisa kali (cicilan)</span><input type="number" name="sisa" min="0" inputmode="numeric" value="${b?.sisa ?? ''}" placeholder="kosong = terus"></label>
      <label class="field"><span>Lunas s/d periode</span><input type="month" name="lunas" value="${b?.lunas ?? ''}"></label>
    </div>
    <div class="field"><span>Bayar pakai</span>${chips('akun', knownAkun(), b?.akun ?? '')}</div>
    ${b ? `<label class="check"><input type="checkbox" name="aktif" ${b.aktif ? 'checked' : ''}> Masih aktif (diingetin H-5 & H-3)</label>` : ''}
    <p class="err-line"></p>
    <div class="sheet-acts">${b ? `<button type="button" class="btn danger" data-delbill="${b.id}">Hapus</button>` : '<button type="button" class="btn" data-close>Batal</button>'}<button type="submit" class="btn primary">Simpan</button></div>`,
  () => {
    const n = parseAmount(val('nominal')), tgl = +val('tgl'), ev = Math.max(1, +val('every') || 1);
    if (!val('nama')) throw new Error('Nama belum diisi');
    if (!(n > 0)) throw new Error('Nominal belum diisi');
    if (!(tgl >= 1 && tgl <= 31)) throw new Error('Tanggal jatuh tempo 1–31');
    // "tiap N bulan" disimpan di Catatan (aturan finance.mjs every())
    const oldNote = String(b?.catatan ?? '').replace(/(?:tiap|per|setiap)\s*\d+\s*bulan/i, '').trim();
    const catatan = [ev > 1 ? `tiap ${ev} bulan` : '', oldNote].filter(Boolean).join(' · ');
    const x = { nama: val('nama'), jenis: chipVal('jenis') || 'tagihan', nominal: n, tgl, akun: chipVal('akun'), sisa: val('sisa') === '' ? '' : +val('sisa'), lunas: val('lunas'), catatan };
    if (b) return { op: 'bill.edit', id: b.id, set: { ...x, aktif: sheetEl.elements.aktif?.checked ? 'ya' : 'tidak' } };
    return { op: 'bill.add', bill: x };
  });
}
async function delBill(id) {
  const b = data.bills.find((x) => x.id === id);
  if (!confirm(`Hapus tagihan ${b?.nama ?? `#${id}`}? Riwayat pembayarannya tetap ada di Catatan.`)) return;
  try { const j = await call('/api/fin', { op: 'bill.del', id }); closeSheet(); data = j.data; render(); toast(j.text); } catch (e) { toast(e.message); }
}

// ---------- Nabila (panel turun dari atas, pill "lagi mikir" waktu nunggu jawaban)
const aiEl = $('#ai'), log = $('#nb-log');
let chat = [], pic = null, sending = false;
function aiState(s) {
  aiEl.dataset.state = s;
  $('#ai-bg').hidden = s !== 'open' || WIDE();
  document.body.style.overflow = s === 'open' && !WIDE() ? 'hidden' : (pageEl.hidden && $('#sheet-wrap').hidden ? '' : 'hidden');
}
function openAI() { if (WIDE()) { $('#nb-text').focus(); return; } aiState('open'); drawChat(); }
function closeAI() { if (aiEl.dataset.state === 'open') aiState(sending ? 'thinking' : 'closed'); }
$('#ai-bg').addEventListener('click', closeAI);
$('#ai-close').addEventListener('click', closeAI);
$('#ai-pill').addEventListener('click', () => aiState('open'));
const fmtTime = (t) => new Date(t).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });
const fmtReply = (s) => esc(s).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/&lt;b&gt;(.+?)&lt;\/b&gt;/g, '<b>$1</b>');
function drawChat() {
  if (!chat.length) {
    log.innerHTML = `<div class="nb-empty"><div class="hi">Halo Bos,<br>mau catat apa?</div><p>Ketik pengeluaran, pemasukan, tagihan, atau kirim foto struk. Bisa juga tanya "jatah hari ini berapa".</p><code>bensin 30rb, makan 25rb cash</code></div>`;
    $('#nb-quick').hidden = false;
    return;
  }
  $('#nb-quick').hidden = chat.length > 2;
  const lastMe = chat.map((m) => m.who).lastIndexOf('me');
  log.innerHTML = chat.slice(-14).map((m) => {
    const old = chat.indexOf(m) < lastMe ? 'old' : '';
    if (m.who === 'me') return `<div class="msg me ${old}">${m.img ? `<img src="${m.img}" alt="foto">` : ''}${esc(m.text)}</div>`;
    if (m.cls === 'typing') return `<div class="msg her"><span class="typing-dots"><i></i><i></i><i></i><span>${esc(m.text)}</span></span></div>`;
    return `<div class="msg her ${m.cls ?? ''} ${old}">${fmtReply(m.text)}<time>${fmtTime(m.t)}</time></div>`;
  }).join('');
  requestAnimationFrame(() => { log.scrollTop = log.scrollHeight; });
}
async function loadChat() {
  try {
    const { history } = await call('/api/fin/chat');
    chat = history.flatMap((h) => [{ who: 'me', text: h.owner, t: h.t }, { who: 'her', text: h.reply, t: h.t + 1 }]);
  } catch { /* kosong aja */ }
  drawChat();
}
const ta = $('#nb-text');
const fit = () => { ta.style.height = 'auto'; ta.style.height = `${Math.min(110, ta.scrollHeight)}px`; };
ta.addEventListener('input', fit);
ta.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey && matchMedia('(hover: hover)').matches) { e.preventDefault(); $('#nb-form').requestSubmit(); } });
$('#nb-quick').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) send(b.textContent); });
$('#nb-file').addEventListener('change', async (e) => {
  const f = e.target.files[0]; e.target.value = '';
  if (!f) return;
  pic = await shrink(f).catch(() => null);
  if (!pic) return toast('Fotonya nggak kebaca');
  $('#nb-attach').hidden = false; $('#nb-attach img').src = pic;
  if (aiEl.dataset.state !== 'open') openAI();
  ta.placeholder = 'Tambah keterangan (opsional)…';
});
$('#nb-attach button').addEventListener('click', () => { pic = null; $('#nb-attach').hidden = true; ta.placeholder = 'Ketik ke Nabila…'; });
$('#nb-form').addEventListener('submit', (e) => { e.preventDefault(); send(ta.value); });
async function shrink(file, max = 1600) {
  const img = await createImageBitmap(file);
  const k = Math.min(1, max / Math.max(img.width, img.height));
  const c = Object.assign(document.createElement('canvas'), { width: Math.round(img.width * k), height: Math.round(img.height * k) });
  c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
  return c.toDataURL('image/jpeg', 0.85);
}
async function send(text) {
  text = String(text ?? '').trim();
  if ((!text && !pic) || sending) return;
  sending = true;
  const image = pic;
  chat.push({ who: 'me', text: text || '(foto)', img: image, t: Date.now() });
  ta.value = ''; fit(); pic = null; $('#nb-attach').hidden = true; ta.placeholder = 'Ketik ke Nabila…'; ta.blur();
  const started = Date.now();
  const typing = { who: 'her', cls: 'typing', text: 'lagi ngecek…', t: Date.now() };
  chat.push(typing); drawChat();
  aiEl.classList.add('busy');
  if (!WIDE()) aiState('thinking');
  $('#nb-state').textContent = 'lagi mikir…'; $('#nb-state').classList.add('busy');
  $('.nb-send').disabled = true;
  const tick = setInterval(() => {
    const s = Math.round((Date.now() - started) / 1000);
    typing.text = s < 8 ? 'lagi ngecek…' : s < 25 ? `lagi buka sheet… ${s} dtk` : `masih dikerjain… ${s} dtk`;
    $('#ai-pill-text').textContent = s < 8 ? 'Nabila lagi mikir…' : `Nabila lagi mikir… ${s} dtk`;
    const el = $('.typing-dots span', log); if (el) el.textContent = typing.text;
  }, 1000);
  try {
    const r = await call('/api/fin/chat', { msg: text, image });
    chat.splice(chat.indexOf(typing), 1, { who: 'her', text: r.reply, t: Date.now() });
    if (r.data) { data = r.data; render(); }
  } catch (e) {
    chat.splice(chat.indexOf(typing), 1, { who: 'her', cls: 'err', text: `Gagal kirim: ${e.message}`, t: Date.now() });
  } finally {
    clearInterval(tick); sending = false; aiEl.classList.remove('busy');
    $('#ai-pill-text').textContent = 'Nabila lagi mikir…';
    $('#nb-state').textContent = 'nyatet ke Google Sheet'; $('#nb-state').classList.remove('busy');
    $('.nb-send').disabled = false;
    drawChat();
    if (!WIDE()) aiState('open');
  }
}

// ---------- kunci
function gate(show, msg = '') {
  $('#gate').hidden = !show;
  $('#gate-err').textContent = msg;
  if (show) setTimeout(() => $('#gate-key').focus(), 50);
}
$('#gate-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  store.set('fin-token', $('#gate-key').value.trim());
  $('#gate-err').textContent = 'Ngecek…';
  try { await call('/api/fin'); gate(false); $('#gate-key').value = ''; load(); loadChat(); } catch (x) { if (!x.auth) $('#gate-err').textContent = x.message; }
});

// ---------- mode demo (tanpa server, data karangan — cuma buat lihat tampilan)
const demo = {
  db: null,
  seed() {
    const t = witaToday(), tx = [];
    let id = 1;
    const add = (d, tipe, nominal, kategori, ket, akun = 'Cash', ke_akun = '') => tx.push({ id: id++, tanggal: addDays(t, -d), tipe, nominal, kategori, ket, akun, ke_akun });
    add(35, 'masuk', 9500000, 'Gaji', 'gaji November', 'BCA'); add(30, 'pindah', 1500000, 'Lainnya', 'tarik tunai', 'BCA', 'Cash');
    add(30, 'masuk', 400000, 'Penyesuaian', 'saldo awal', 'GoPay'); add(30, 'masuk', 2300000, 'Penyesuaian', 'saldo awal', 'BRI');
    add(30, 'masuk', 850000, 'Penyesuaian', 'saldo awal', 'Mandiri'); add(30, 'masuk', 150000, 'Penyesuaian', 'saldo awal', 'ShopeePay');
    const food = ['nasi padang', 'kopi susu', 'mie ayam', 'ayam geprek', 'bakso', 'soto', 'nasi campur', 'martabak'];
    for (let d = 28; d >= 0; d--) {
      add(d, 'keluar', 18000 + ((d * 7919) % 9) * 4000, 'Makan & Minum', food[d % food.length], d % 3 ? 'Cash' : 'GoPay');
      if (d % 3 === 0) add(d, 'keluar', 30000, 'Transport', 'pertalite', 'Cash');
      if (d % 6 === 2) add(d, 'keluar', 85000 + (d % 5) * 21000, 'Belanja', ['indomaret', 'sabun & sampo', 'kaos'][d % 3], 'BCA');
    }
    add(12, 'keluar', 54000, 'Langganan', 'Bayar Netflix (2026-11)', 'BCA'); add(9, 'keluar', 100000, 'Pulsa & Internet', 'paket data', 'Dana');
    add(5, 'keluar', 250000, 'Hiburan', 'nonton + makan', 'BCA'); add(3, 'keluar', 50000, 'Sedekah', 'masjid', 'Cash');
    add(1, 'masuk', 1200000, 'Bisnis', 'fee desain', 'BRI');
    return { tx, bills: [
      { id: 1, nama: 'Cicilan motor', jenis: 'cicilan', nominal: 1250000, tgl: 10, akun: 'BCA', sisa: 14, lunas: '', aktif: true, catatan: '' },
      { id: 2, nama: 'Netflix', jenis: 'langganan', nominal: 54000, tgl: 15, akun: 'BCA', sisa: '', lunas: '', aktif: true, catatan: '' },
      { id: 3, nama: 'YouTube Premium', jenis: 'langganan', nominal: 59000, tgl: 18, akun: 'GoPay', sisa: '', lunas: '', aktif: true, catatan: '' },
      { id: 4, nama: 'Spotify', jenis: 'langganan', nominal: 55000, tgl: 24, akun: 'BCA', sisa: '', lunas: '', aktif: true, catatan: '' },
      { id: 5, nama: 'Listrik token', jenis: 'tagihan', nominal: 200000, tgl: +t.slice(8) <= 28 ? +t.slice(8) + 2 : 1, akun: 'Dana', sisa: '', lunas: '', aktif: true, catatan: '' },
      { id: 6, nama: 'Hosting', jenis: 'langganan', nominal: 150000, tgl: 22, akun: 'Jago', sisa: '', lunas: '', aktif: true, catatan: 'tiap 3 bulan' },
      { id: 7, nama: 'Utang ke Raka', jenis: 'utang', nominal: 300000, tgl: 1, akun: '', sisa: 0, lunas: '', aktif: false, catatan: '' },
    ], saves: [{ jenis: 'emas', aset: 'Antam', modal: 5200000, nilai: 5650000, nilaiTgl: addDays(t, -4) }, { jenis: 'pasar uang', aset: 'RDPU Bibit', modal: 3000000, nilai: null, nilaiTgl: '' }] };
  },
  view() {
    const t = witaToday(), { tx, bills, saves } = this.db;
    const saldo = {};
    for (const r of tx) {
      if (r.tipe === 'masuk') saldo[r.akun] = (saldo[r.akun] ?? 0) + r.nominal;
      if (r.tipe === 'keluar') saldo[r.akun] = (saldo[r.akun] ?? 0) - r.nominal;
      if (r.tipe === 'pindah') { saldo[r.akun] = (saldo[r.akun] ?? 0) - r.nominal; saldo[r.ke_akun] = (saldo[r.ke_akun] ?? 0) + r.nominal; }
    }
    delete saldo.Tabungan;
    const cash = Object.values(saldo).reduce((s, v) => s + v, 0);
    const [y, m, d] = t.split('-').map(Number), last = new Date(Date.UTC(y, m, 0)).getUTCDate();
    const end = `${t.slice(0, 8)}${last}`;
    const bl = bills.map((b) => {
      let due = `${t.slice(0, 8)}${String(Math.min(b.tgl, last)).padStart(2, '0')}`, period = t.slice(0, 7);
      if (b.lunas >= period) { const nm = m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, '0')}`; period = nm; due = `${nm}-${String(b.tgl).padStart(2, '0')}`; }
      return { ...b, every: /tiap\s*(\d+)/.exec(b.catatan)?.[1] * 1 || 1, due, period, left: Math.round((Date.parse(due) - Date.parse(t)) / 864e5) };
    });
    const reserve = bl.filter((b) => b.aktif && b.due <= end).reduce((s, b) => s + b.nominal, 0);
    const days = last - d + 1, daily = Math.max(0, (cash - reserve) / days), r1k = (n) => Math.floor(n / 1000) * 1000;
    const list = saves, total = list.reduce((s, p) => s + (p.nilai ?? p.modal), 0);
    return { today: t, saldo, cash, reserve, days, end, spentYesterday: spentOnRaw(tx, addDays(t, -1)),
      jatah: cash > reserve ? { total: r1k(daily), makan: r1k(daily * 0.52), bensin: r1k(daily * 0.2), lain: r1k(daily * 0.28) } : null, kurang: Math.max(0, reserve - cash),
      bills: bl, portfolio: { list, total, modal: list.reduce((s, p) => s + p.modal, 0) }, tx: [...tx] };
  },
  async call(path, body) {
    this.db ??= this.seed();
    await new Promise((r) => setTimeout(r, 250));
    if (path.startsWith('/api/fin/chat')) {
      if (!body) return { history: [] };
      await new Promise((r) => setTimeout(r, 1800));
      const n = parseAmount((body.msg.match(/[\d.,]+\s*(rb|k|jt)?/i) ?? [''])[0]);
      if (n) {
        this.db.tx.push({ id: this.db.tx.length + 1, tanggal: witaToday(), tipe: 'keluar', nominal: n, kategori: /bensin|pertalite|parkir|ojol/i.test(body.msg) ? 'Transport' : 'Makan & Minum', ket: body.msg.replace(/[\d.,]+\s*(rb|k|jt)?/i, '').trim().slice(0, 40) || 'catatan', akun: /gopay/i.test(body.msg) ? 'GoPay' : 'Cash', ke_akun: '' });
        return { reply: `(demo) Siap Bos, udah saya catet: keluar **${rp(n)}** #${this.db.tx.length}.`, data: this.view() };
      }
      return { reply: '(demo) Ini mode contoh Bos, saya belum nyambung ke sheet. Coba ketik "kopi 25rb".', data: this.view() };
    }
    if (!body) return this.view();
    const { tx, bills } = this.db;
    if (body.op === 'tx.add') for (const r of body.rows) tx.push({ ...r, id: Math.max(0, ...tx.map((x) => x.id)) + 1 });
    if (body.op === 'tx.edit') Object.assign(tx.find((x) => x.id === body.id), body.set);
    if (body.op === 'tx.del') this.db.tx = tx.filter((x) => x.id !== body.id);
    if (body.op === 'bill.add') bills.push({ ...body.bill, id: bills.length + 1, aktif: true });
    if (body.op === 'bill.edit') Object.assign(bills.find((x) => x.id === body.id), body.set, { aktif: body.set.aktif !== 'tidak' });
    if (body.op === 'bill.del') this.db.bills = bills.filter((x) => x.id !== body.id);
    if (body.op === 'bill.pay') { const b = bills.find((x) => x.id === body.id); b.lunas = witaToday().slice(0, 7); tx.push({ id: tx.length + 100, tanggal: body.tanggal, tipe: 'keluar', nominal: body.nominal, kategori: 'Tagihan', ket: `Bayar ${b.nama}`, akun: body.akun, ke_akun: '' }); }
    if (body.op === 'save.add') { const s = body.rows[0]; const p = this.db.saves.find((x) => x.aset === s.aset) ?? (this.db.saves.push({ jenis: s.jenis, aset: s.aset, modal: 0, nilai: null, nilaiTgl: '' }), this.db.saves.at(-1)); if (s.aksi === 'nilai') { p.nilai = s.nominal; p.nilaiTgl = s.tanggal; } else p.modal += s.aksi === 'setor' ? s.nominal : -s.nominal; }
    return { ok: true, text: '(demo) tersimpan', data: this.view() };
  },
};
const spentOnRaw = (tx, d) => tx.filter((r) => r.tipe === 'keluar' && r.tanggal === d && !NOT_DAILY.test(r.kategori)).reduce((s, r) => s + r.nominal, 0);

// tombol back HP di APK (android/bukukas): tutup lembar → halaman → Nabila → menu + → balik ke Beranda → baru keluar app
window.__appBack = () => {
  if (!$('#sheet-wrap').hidden) { closeSheet(); return true; }
  if (!pageEl.hidden) { closePage(); return true; }
  if (aiEl.dataset.state === 'open' && !WIDE()) { closeAI(); return true; }
  if (!$('#dial').hidden) { dial(false); return true; }
  if (tab !== 'beranda') { go('beranda'); return true; }
  return false;
};

// ---------- tarik ke bawah buat refresh (di semua tab & halaman tumpuk; HP pakai scroll window, tablet pakai #main)
const ptr = Object.assign(document.createElement('div'), { className: 'ptr', innerHTML: '<svg viewBox="0 0 24 24"><path d="M20 11a8 8 0 1 0-2.3 5.7"/><path d="M20 4v7h-7"/></svg>' });
document.body.append(ptr);
const PULL = 72;
let pull = null;
const scroller = (t) => (t.closest('#page') ? pageEl : WIDE() ? $('#main') : document.scrollingElement);
function ptrShow(dy, spin = false) {
  ptr.style.transform = `translate(-50%, ${Math.min(dy, PULL + 24) - 56}px) rotate(${spin ? 0 : dy * 3}deg)`;
  ptr.style.opacity = String(Math.min(1, dy / PULL));
  ptr.classList.toggle('ready', dy >= PULL); ptr.classList.toggle('spin', spin);
}
function ptrHide() { ptr.classList.add('back'); ptrShow(0); setTimeout(() => ptr.classList.remove('back'), 260); }
document.addEventListener('touchstart', (e) => {
  const t = e.target;
  if (e.touches.length !== 1 || loading || !data || !$('#sheet-wrap').hidden || !$('#dial').hidden || !$('#gate').hidden) return;
  if (t.closest('.ai, .carousel, .subs, input, textarea, select') || (aiEl.dataset.state === 'open' && !WIDE())) return;
  if (!t.closest('#main, #page')) return;
  const sc = scroller(t);
  if (sc.scrollTop > 0) return;
  pull = { y: e.touches[0].clientY, x: e.touches[0].clientX, sc, dy: 0, on: false };
}, { passive: true });
document.addEventListener('touchmove', (e) => {
  if (!pull) return;
  const dy = e.touches[0].clientY - pull.y, dx = Math.abs(e.touches[0].clientX - pull.x);
  if (!pull.on) {
    if (dy < 8 || dx > dy || pull.sc.scrollTop > 0) { if (dy < 0 || dx > dy) pull = null; return; }
    pull.on = true; ptr.classList.remove('back');
  }
  e.preventDefault();
  pull.dy = Math.max(0, (dy - 8) * 0.5);
  ptrShow(pull.dy);
}, { passive: false });
document.addEventListener('touchend', async () => {
  if (!pull) return;
  const go = pull.on && pull.dy >= PULL; pull = null;
  if (!go) return ptrHide();
  ptrShow(PULL, true);
  if (navigator.vibrate) navigator.vibrate(8);
  await Promise.all([load(true), loadChat(), new Promise((r) => setTimeout(r, 500))]);
  ptrHide();
  toast(`Data diperbarui ${synced}`, 1800);
});
document.addEventListener('touchcancel', () => { if (pull) { pull = null; ptrHide(); } });

// ---------- mulai
go(['beranda', 'dompet', 'aktivitas', 'statistik'].includes(store.get('fin-tab')) ? store.get('fin-tab') : 'beranda');
if (DEMO || token()) { load(); loadChat(); } else gate(true);
document.addEventListener('visibilitychange', () => { if (!document.hidden && data && (DEMO || token())) load(); });
