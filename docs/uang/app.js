// Buku Kas — app keuangan pribadi Owner. Semua angka dari server (scripts/web-api.mjs /api/fin → finance.mjs → Google Sheet);
// app ini cuma nampilin & ngirim isian. Chat ke Nabila lewat jalur yang sama dengan bot Telegram (handleFinance).
// Kunci: localStorage 'fin-token' (atau kunci tab Approval 'ap-token'). Coba tampilan tanpa server: ?demo=1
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
const AKUN = ['Cash', 'BCA', 'BRI', 'Mandiri', 'Jago', 'SeaBank', 'Dana', 'GoPay', 'OVO', 'ShopeePay'];
const NOT_DAILY = /tagihan|utang|cicil|langgan|penyesuaian|tabungan/i;   // sama dengan finance.mjs (jatah harian)

let base = null, data = null, tab = 'hari', loading = false;
const ui = { month: witaToday().slice(0, 7), q: '', type: 'all' };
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
  $('#refresh').classList.add('spin');
  sync('memuat…');
  try {
    data = await call(`/api/fin${fresh ? '?fresh=1' : ''}`);
    render();
    sync(`diperbarui ${new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })}`);
  } catch (e) {
    if (!e.auth) { sync(''); toast(e.message); if (!data) $('#v-hari').innerHTML = `<div class="empty">${esc(e.message)}<br><button class="btn" onclick="location.reload()">Coba lagi</button></div>`; }
  } finally { loading = false; $('#refresh').classList.remove('spin'); }
}
const sync = (t) => { $('#sync').textContent = t; };
let toastT;
function toast(t, ms = 3200) {
  const el = $('#toast');
  el.textContent = t; el.hidden = false;
  clearTimeout(toastT); toastT = setTimeout(() => { el.hidden = true; }, ms);
}

// ---------- ikon & warna kategori (kotak bulat bertint ala M3)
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
};
const CAT = {
  'Makan & Minum': ['food', '#5b8def'], Belanja: ['bag', '#e35d9b'], Transport: ['car', '#26a69a'], Tagihan: ['receipt', '#e0a100'],
  'Utang & Cicilan': ['card', '#ef6c4a'], Langganan: ['repeat', '#8e63e8'], 'Pulsa & Internet': ['wifi', '#1e9fd6'], Hiburan: ['game', '#d0569a'],
  Kesehatan: ['heart', '#e5484d'], Rumah: ['home', '#9c7a4a'], Keluarga: ['users', '#4caf7a'], Sedekah: ['gift', '#3fae8c'],
  Gaji: ['wallet', '#2fa35b'], Bisnis: ['brief', '#3d7be0'], Penyesuaian: ['scale', '#8a94a8'], Tabungan: ['bank', '#3f9e9a'], Lainnya: ['dots', '#8a94a8'],
};
const BILL_IC = { langganan: CAT.Langganan, cicilan: CAT['Utang & Cicilan'], utang: CAT['Utang & Cicilan'], tagihan: CAT.Tagihan };
const SAVE_IC = { emas: ['gold', '#d4a017'], saham: ['chart', '#3d7be0'], crypto: ['coin', '#f08c2e'], reksadana: ['chart', '#26a69a'], 'pasar uang': ['bank', '#26a69a'], deposito: ['bank', '#5b8def'], tabungan: ['bank', '#3f9e9a'] };
const icon = ([k, c] = CAT.Lainnya, sm = '') => `<span class="ic ${sm}" style="--c:${c}"><svg viewBox="0 0 24 24">${P[k]}</svg></span>`;
const catIcon = (k, sm) => icon(CAT[k] ?? (/makan|minum|jajan|kopi/i.test(k) ? CAT['Makan & Minum'] : CAT.Lainnya), sm);
const txIcon = (r) => (r.tipe === 'pindah' ? icon(r.ke_akun === 'Tabungan' || r.akun === 'Tabungan' ? CAT.Tabungan : ['swap', '#6f7fa3']) : catIcon(r.kategori));

// ---------- hitungan tampilan (cuma ngelompokin data dari server)
const txs = () => data?.tx ?? [];
const spentOn = (d) => txs().filter((r) => r.tipe === 'keluar' && r.tanggal === d && !NOT_DAILY.test(r.kategori)).reduce((s, r) => s + r.nominal, 0);
function monthStats(m) {
  const sel = txs().filter((r) => r.tanggal.startsWith(m));
  const masuk = sel.filter((r) => r.tipe === 'masuk' && r.kategori !== 'Penyesuaian').reduce((s, r) => s + r.nominal, 0);
  const keluar = sel.filter((r) => r.tipe === 'keluar' && r.kategori !== 'Penyesuaian').reduce((s, r) => s + r.nominal, 0);
  const kat = {};
  for (const r of sel.filter((x) => x.tipe === 'keluar' && x.kategori !== 'Penyesuaian')) kat[r.kategori] = (kat[r.kategori] ?? 0) + r.nominal;
  return { sel, masuk, keluar, kat: Object.entries(kat).sort((a, b) => b[1] - a[1]) };
}
const billState = (b) => {
  if (!b.aktif) return { cls: 'ok', txt: 'nonaktif' };
  if (b.left == null) return { cls: 'ok', txt: '—' };
  if (b.left < 0) return { cls: 'late', txt: `telat ${-b.left} hari` };
  if (b.left === 0) return { cls: 'late', txt: 'hari ini' };
  if (b.left <= 5) return { cls: 'soon', txt: `${b.left} hari lagi` };
  return { cls: 'ok', txt: `${b.left} hari lagi` };
};
const money = (n, sign = '') => `${sign}Rp ${rpBare(n)}`;
// progress bergelombang (M3 Expressive): gelombang sepanjang yang terpakai, garis lurus sisanya
function wave(pct, over) {
  const W = 300, H = 22, mid = 11, x = Math.max(4, Math.min(W - 4, (pct / 100) * W));
  let d = `M2 ${mid}`;
  for (let i = 2; i <= x; i += 2) d += ` L${i} ${(mid + Math.sin(i / 7) * 4.5).toFixed(2)}`;
  return `<svg class="wave ${over ? 'over' : ''}" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true">
    <path class="track" d="M${Math.min(W - 2, x + 9)} ${mid} L${W - 2} ${mid}" stroke-width="5" stroke-linecap="round" fill="none"/>
    <path class="fill" d="${d}" stroke-width="5" stroke-linecap="round" stroke-linejoin="round" fill="none"/>
    <circle class="dot" cx="${W - 3}" cy="${mid}" r="3"/></svg>`;
}

// ---------- tampilan: Ringkasan
function renderHari() {
  const d = data, t = d.today;
  const spent = spentOn(t);
  const j = d.jatah;
  const ms = monthStats(t.slice(0, 7));
  const maxKat = ms.kat[0]?.[1] || 1;
  const accts = Object.entries(d.saldo).sort((a, b) => b[1] - a[1]);
  const dueNow = d.bills.filter((b) => b.aktif && b.due && b.due <= d.end).sort((a, b) => a.left - b.left);
  const days = Array.from({ length: 14 }, (_, i) => addDays(t, i - 13));
  const vals = days.map(spentOn);
  const vmax = Math.max(...vals, 1);
  const pct = j ? Math.min(100, (spent / Math.max(j.total, 1)) * 100) : 0;

  $('#v-hari').innerHTML = `
    <div class="hero">
      <div class="label">Uang siap pakai${DEMO ? '<span class="demo-flag">DEMO</span>' : ''}</div>
      <div class="big"><small>Rp</small>${d.cash < 0 ? '−' : ''}${rpBare(d.cash)}</div>
      <div class="accts">${accts.map(([k, v]) => `<div class="acct ${v < 0 ? 'neg' : ''}">${esc(k)}<b>${v < 0 ? '−' : ''}${rpBare(v)}</b></div>`).join('') || '<div class="acct">Belum ada akun</div>'}</div>
    </div>

    <div class="duo">
      <div><span>Pengeluaran ${BULAN[+t.slice(5, 7) - 1].slice(0, 3)}</span><b class="out">${money(ms.keluar)}</b></div>
      <div><span>Pemasukan ${BULAN[+t.slice(5, 7) - 1].slice(0, 3)}</span><b class="in">${money(ms.masuk)}</b></div>
    </div>

    <div class="grid2">
    <div class="block">
      <div class="row-head"><h2 class="h-label">Jatah hari ini</h2><span class="chip-pill">sisa ${d.days} hari</span></div>
      ${j ? `
      <div class="card jatah">
        <div class="jatah-top">
          <div><div class="lbl">Maks dipakai</div><div class="lg num">${money(j.total)}</div></div>
          <div class="side">sudah keluar<span class="num ${spent > j.total ? 'out' : ''}">${money(spent)}</span></div>
        </div>
        ${wave(pct, spent > j.total)}
        <div class="meter-cap"><span>${spent > j.total ? `lewat ${money(spent - j.total)}` : `sisa ${money(j.total - spent)}`}</span><span>${d.spentYesterday ? `kemarin ${money(d.spentYesterday)}` : 'kemarin belum ada catatan'}</span></div>
        <div class="split">
          <div>${icon(CAT['Makan & Minum'], 'sm')}<div><span>Makan</span><b class="num">${short(j.makan)}</b></div></div>
          <div>${icon(CAT.Transport, 'sm')}<div><span>Bensin</span><b class="num">${short(j.bensin)}</b></div></div>
          <div>${icon(CAT.Lainnya, 'sm')}<div><span>Lain</span><b class="num">${short(j.lain)}</b></div></div>
        </div>
      </div>` : `<div class="alert"><b>Uang siap pakai nggak cukup</b> buat nutup tagihan bulan ini. Kurang ${money(d.kurang)}.</div>`}
    </div>

    <div class="block">
      <div class="row-head"><h2 class="h-label">Tagihan bulan ini</h2><button class="link" data-go="tagihan">Lihat semua</button></div>
      ${dueNow.length ? `<div class="list"><div class="reserve"><span class="muted">Perlu disisihkan</span><b class="num">${money(d.reserve)}</b></div>${dueNow.slice(0, 3).map((b) => billRow(b, true)).join('')}</div>`
        : '<div class="card pad muted">Nggak ada tagihan yang belum dibayar bulan ini.</div>'}
    </div>
    </div>

    ${ms.kat.length ? `<div class="block">
      <div class="row-head"><h2 class="h-label">Keluar per kategori</h2><span class="chip-pill">${BULAN[+t.slice(5, 7) - 1]}</span></div>
      <div class="card"><div class="cats">${ms.kat.slice(0, 6).map(([k, v]) => `
        <div class="cat" style="--c:${(CAT[k] ?? CAT.Lainnya)[1]}">${catIcon(k, 'sm')}<span class="name">${esc(k)}<span class="pct">${Math.round((v / ms.keluar) * 100)}%</span></span><span class="num">${rpBare(v)}</span>
        <div class="bar"><i style="width:${(v / maxKat) * 100}%"></i></div></div>`).join('')}</div></div>
    </div>` : ''}

    <div class="block">
      <div class="row-head"><h2 class="h-label">Pengeluaran harian</h2><span class="chip-pill">14 hari</span></div>
      <div class="card">
        <div class="spark">${vals.map((v, i) => `<div class="${days[i] === t ? 'today' : ''} ${v ? '' : 'zero'}" title="${dayName(days[i])}: ${rp(v)}"><i style="height:${Math.max(6, (v / vmax) * 100)}%"></i></div>`).join('')}</div>
        <div class="spark-x">${days.map((x, i) => `<span>${i % 2 === 1 || x === t ? +x.slice(8) : ''}</span>`).join('')}</div>
      </div>
    </div>
    ${IN_APP ? '' : '<p class="apk-link">Pakai Android? <a class="link" href="BukuKas.apk" download>Pasang app Buku Kas (.apk)</a></p>'}`;
}
const IN_APP = /BukuKasApp/.test(navigator.userAgent);

function billRow(b, compact = false) {
  const s = billState(b);
  const pay = b.aktif ? `<button class="btn sm ${b.left != null && b.left <= 5 ? 'primary' : 'tonal'}" data-pay="${b.id}">Bayar${b.period ? ` ${BULAN[+b.period.slice(5) - 1].slice(0, 3)}` : ''}</button>` : '';
  return `<div class="bill">
    <div class="top-line">${icon(BILL_IC[b.jenis] ?? CAT.Tagihan)}
      <div class="body" style="flex:1;min-width:0"><div class="what" style="font-weight:600">${esc(b.nama)}</div>
        <div class="meta muted" style="font-size:12.5px">tgl ${b.tgl}${b.every > 1 ? ` · tiap ${b.every} bln` : ''}${b.akun ? ` · <span class="akun">${esc(b.akun)}</span>` : ''}${b.sisa !== '' ? ` · sisa ${b.sisa}×` : ''}</div></div>
      <div class="end" style="text-align:right"><div class="num" style="font-weight:700">${money(b.nominal)}</div><span class="stamp ${s.cls}">${s.txt}</span></div>
    </div>
    ${compact ? '' : `<div class="acts">${pay}<button class="btn sm" data-editbill="${b.id}">Ubah</button></div>`}
  </div>`;
}

// ---------- tampilan: Aktivitas
function renderCatatan() {
  const t = data.today;
  const months = [...new Set(txs().map((r) => r.tanggal.slice(0, 7)))].sort();
  if (!months.includes(t.slice(0, 7))) months.push(t.slice(0, 7));
  const i = months.indexOf(ui.month);
  const ms = monthStats(ui.month);
  const q = ui.q.trim().toLowerCase();
  const rows = ms.sel
    .filter((r) => ui.type === 'all' || r.tipe === ui.type)
    .filter((r) => !q || `${r.ket} ${r.kategori} ${r.akun} ${r.ke_akun} ${r.nominal}`.toLowerCase().includes(q))
    .sort((a, b) => (b.tanggal.localeCompare(a.tanggal)) || (b.id - a.id));
  const byDay = new Map();
  for (const r of rows) byDay.set(r.tanggal, [...(byDay.get(r.tanggal) ?? []), r]);

  $('#v-catatan').innerHTML = `
    <div class="toolbar">
      <input class="search" type="search" placeholder="Cari bakso, GoPay, 25000…" value="${esc(ui.q)}" id="q">
      <div class="month-sw">
        <button data-mon="-1" ${i <= 0 ? 'disabled' : ''} aria-label="Bulan sebelumnya">‹</button>
        <strong>${BULAN[+ui.month.slice(5) - 1].slice(0, 3)} ${ui.month.slice(0, 4)}</strong>
        <button data-mon="1" ${i >= months.length - 1 ? 'disabled' : ''} aria-label="Bulan berikutnya">›</button>
      </div>
    </div>
    <div class="duo">
      <div><span>Pengeluaran</span><b class="out">${money(ms.keluar)}</b></div>
      <div><span>Pemasukan</span><b class="in">${money(ms.masuk)}</b></div>
    </div>
    <div class="seg" id="tfilter">${[['all', `Semua · ${ms.sel.length}`], ['keluar', 'Keluar'], ['masuk', 'Masuk'], ['pindah', 'Pindah']].map(([v, l]) => `<button data-v="${v}" class="${ui.type === v ? 'on' : ''}">${l}</button>`).join('')}</div>
    ${rows.length ? [...byDay].map(([d, list]) => {
      const net = list.reduce((s, r) => s + (r.tipe === 'masuk' ? r.nominal : r.tipe === 'keluar' ? -r.nominal : 0), 0);
      return `<div class="day"><div class="day-h"><strong>${dayName(d)}</strong>${net ? `<span class="num ${net > 0 ? 'in' : ''}">${net > 0 ? '+' : '−'} Rp ${rpBare(net)}</span>` : ''}</div>
        <div class="list">${list.map(txRow).join('')}</div></div>`;
    }).join('') : `<div class="empty">${q || ui.type !== 'all' ? 'Nggak ada yang cocok.' : 'Belum ada catatan bulan ini.'}<br><button class="btn primary" data-new>Catat sekarang</button></div>`}`;
}
function txRow(r) {
  const sign = r.tipe === 'masuk' ? '+ ' : r.tipe === 'keluar' ? '− ' : '';
  const cls = r.tipe === 'masuk' ? 'in' : r.tipe === 'keluar' ? 'out' : 'mv';
  const what = r.ket || r.kategori;
  const meta = r.tipe === 'pindah' ? `<span class="akun">${esc(r.akun)}</span>→<span class="akun">${esc(r.ke_akun)}</span>` : `<span class="akun">${esc(r.akun)}</span>${esc(r.kategori)}`;
  return `<button class="row" data-tx="${r.id}">${txIcon(r)}<div class="body"><div class="what">${esc(what)}</div><div class="meta">${meta}</div></div><div class="end"><div class="amt ${cls}">${sign}Rp ${rpBare(r.nominal)}</div></div></button>`;
}

// ---------- tampilan: Tagihan
function renderTagihan() {
  const on = data.bills.filter((b) => b.aktif).sort((a, b) => (a.left ?? 999) - (b.left ?? 999));
  const off = data.bills.filter((b) => !b.aktif);
  const perBulan = on.reduce((s, b) => s + b.nominal / (b.every || 1), 0);
  $('#v-tagihan').innerHTML = `
    <div class="duo">
      <div><span>Disisihkan bulan ini</span><b>${money(data.reserve)}</b></div>
      <div><span>${on.length} aktif · per bulan</span><b>${money(Math.round(perBulan))}</b></div>
    </div>
    <div class="row-head"><h2 class="h-label">Tagihan rutin</h2><button class="btn sm tonal" data-newbill>+ Tagihan</button></div>
    ${on.length ? `<div class="list block">${on.map((b) => billRow(b)).join('')}</div>` : '<div class="empty">Belum ada tagihan rutin.<br>Catat cicilan, langganan, atau utang biar diingetin H-5 & H-3.</div>'}
    ${off.length ? `<div class="row-head"><h2 class="h-label">Nonaktif / lunas</h2></div><div class="list">${off.map((b) => billRow(b)).join('')}</div>` : ''}`;
}

// ---------- tampilan: Tabungan
function renderTabungan() {
  const p = data.portfolio ?? { list: [], total: 0, modal: 0 };
  const g = p.total - p.modal;
  $('#v-tabungan').innerHTML = `
    <div class="hero alt">
      <div class="label">Tabungan & investasi</div>
      <div class="big"><small>Rp</small>${rpBare(p.total)}</div>
      <div class="accts"><div class="acct">Modal<b>${rpBare(p.modal)}</b></div>${p.modal && g ? `<div class="acct">${g > 0 ? 'Untung' : 'Rugi'}<b class="${g > 0 ? 'in' : 'out'}">${g > 0 ? '+' : '−'}${rpBare(Math.abs(g))} · ${((g / p.modal) * 100).toFixed(1)}%</b></div>` : ''}<div class="acct">Di luar<b>uang siap pakai</b></div></div>
    </div>
    <div class="row-head"><h2 class="h-label">Aset</h2><button class="btn sm tonal" data-newsave>+ Setor / nilai</button></div>
    ${p.list.length ? `<div class="list">${p.list.map((a) => {
      const v = a.nilai ?? a.modal, gg = a.nilai != null ? a.nilai - a.modal : 0;
      return `<div class="row">${icon(SAVE_IC[String(a.jenis).toLowerCase()] ?? CAT.Tabungan)}<div class="body"><div class="what">${esc(a.aset)}</div><div class="meta">${esc(a.jenis)}${a.nilaiTgl ? ` · nilai per ${+a.nilaiTgl.slice(8)} ${BULAN[+a.nilaiTgl.slice(5, 7) - 1].slice(0, 3)}` : ' · nilai = modal'}</div></div>
        <div class="end"><div class="amt">${money(v)}</div>${gg ? `<div class="gain ${gg > 0 ? 'in' : 'out'}">${gg > 0 ? '+' : '−'}${rpBare(Math.abs(gg))}</div>` : `<div class="gain muted">modal ${short(a.modal)}</div>`}</div></div>`;
    }).join('')}</div>` : '<div class="empty">Belum ada tabungan / investasi yang dicatat.</div>'}`;
}

function render() {
  if (!data) return;
  const t = data.today;
  $('#today-label').textContent = `${HARI[dow(t)]}, ${+t.slice(8)} ${BULAN[+t.slice(5, 7) - 1]} ${t.slice(0, 4)}`;
  renderHari(); renderCatatan(); renderTagihan(); renderTabungan();
}

// ---------- navigasi
function go(name) {
  if (name === 'nabila' && matchMedia('(min-width: 900px)').matches) { $('#nb-text').focus(); return; }
  tab = name;
  $('#page-title').textContent = { hari: 'Ringkasan', catatan: 'Aktivitas', tagihan: 'Tagihan', tabungan: 'Tabungan', nabila: 'Nabila' }[name];
  document.body.classList.toggle('tab-nabila', name === 'nabila');
  $$('[data-tab]').forEach((b) => b.classList.toggle('on', b.dataset.tab === name));
  $$('.view').forEach((v) => { v.hidden = v.id !== `v-${name}`; });
  if (name === 'nabila') { $('#nb-dot').hidden = true; scrollLog(); }
  else { $('#main').scrollTop = 0; window.scrollTo(0, 0); }
  store.set('fin-tab', name === 'nabila' ? null : name);
}
document.addEventListener('click', (e) => {
  const el = e.target.closest('[data-tab],[data-go],[data-tx],[data-pay],[data-editbill],[data-newbill],[data-newsave],[data-new],[data-mon],#tfilter button,[data-close]');
  if (!el) return;
  if (el.dataset.tab) return go(el.dataset.tab);
  if (el.dataset.go) return go(el.dataset.go);
  if (el.dataset.tx) return openTx(txs().find((r) => String(r.id) === el.dataset.tx));
  if (el.dataset.pay) return openPay(data.bills.find((b) => String(b.id) === el.dataset.pay));
  if (el.dataset.editbill) return openBill(data.bills.find((b) => String(b.id) === el.dataset.editbill));
  if (el.hasAttribute('data-newbill')) return openBill();
  if (el.hasAttribute('data-newsave')) return openTx(null, 'tabungan');
  if (el.hasAttribute('data-new')) return openTx();
  if (el.dataset.mon) {
    const months = [...new Set([...txs().map((r) => r.tanggal.slice(0, 7)), data.today.slice(0, 7)])].sort();
    ui.month = months[Math.max(0, Math.min(months.length - 1, months.indexOf(ui.month) + +el.dataset.mon))];
    return renderCatatan();
  }
  if (el.closest('#tfilter')) { ui.type = el.dataset.v; return renderCatatan(); }
  if (el.hasAttribute('data-close')) return closeSheet();
});
document.addEventListener('input', (e) => {
  if (e.target.id === 'q') {
    ui.q = e.target.value;
    const pos = e.target.selectionStart;
    renderCatatan();
    const q = $('#q'); q.focus(); q.setSelectionRange(pos, pos);
  }
});
$('#fab').addEventListener('click', () => openTx());
$('#refresh').addEventListener('click', () => load(true));

// ---------- lembar isian
const sheetEl = $('#sheet');
let sheetSubmit = null;
function openSheet(html, onSubmit) {
  sheetEl.innerHTML = html;
  sheetSubmit = onSubmit;
  $('#sheet-wrap').hidden = false;
  document.body.style.overflow = 'hidden';
}
function closeSheet() { $('#sheet-wrap').hidden = true; document.body.style.overflow = ''; sheetSubmit = null; }
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !$('#sheet-wrap').hidden) closeSheet(); });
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
    if (r.data) { data = r.data; render(); }
    closeSheet();
    toast(r.text?.split('\n')[0] ?? 'Tersimpan');
  } catch (x) { err.textContent = x.message; btn.disabled = false; btn.textContent = label; }
});
const chips = (name, list, val, extra = true) => `<div class="chips" data-chips="${name}">${list.map((v) => `<button type="button" data-v="${esc(v)}" class="${v === val ? 'on' : ''}">${name === 'kategori' ? catIcon(v, 'sm') : ''}${esc(v)}</button>`).join('')}${extra ? `<input type="text" placeholder="lainnya…" value="${val && !list.includes(val) ? esc(val) : ''}" data-free="${name}">` : ''}</div>`;
sheetEl.addEventListener('click', (e) => {
  const b = e.target.closest('[data-chips] button');
  if (b) {
    const box = b.parentElement;
    $$('button', box).forEach((x) => x.classList.toggle('on', x === b));
    const free = $('input', box); if (free) free.value = '';
    return;
  }
  const t = e.target.closest('.type-seg button');
  if (t) { e.preventDefault(); txForm.type = t.dataset.v; txForm.draw(); }
  if (e.target.closest('[data-del]')) delTx(+e.target.closest('[data-del]').dataset.del);
  if (e.target.closest('[data-delbill]')) delBill(+e.target.closest('[data-delbill]').dataset.delbill);
});
sheetEl.addEventListener('input', (e) => {
  if (e.target.dataset.free) $$(`[data-chips="${e.target.dataset.free}"] button`, sheetEl).forEach((x) => x.classList.remove('on'));
  if (e.target.name === 'nominal') { const n = parseAmount(e.target.value); $('.amount-hint', sheetEl).textContent = n ? rp(n) : e.target.value ? 'format nggak kebaca (contoh 25rb, 1,5jt, 25000)' : ''; }
});
const chipVal = (name) => $(`[data-chips="${name}"] button.on`, sheetEl)?.dataset.v || $(`[data-free="${name}"]`, sheetEl)?.value.trim() || '';
const val = (name) => sheetEl.elements[name]?.value.trim() ?? '';
const knownAkun = () => [...new Set([...Object.keys(data?.saldo ?? {}).sort((a, b) => (data.saldo[b] ?? 0) - (data.saldo[a] ?? 0)), ...AKUN])].filter((a) => a !== 'Tabungan');
const amountField = (v) => `<div class="field"><span>Nominal</span><div class="amount"><b>Rp</b><input name="nominal" inputmode="decimal" enterkeyhint="done" placeholder="0" value="${v ? rpBare(v) : ''}" autofocus></div><div class="amount-hint">${v ? rp(v) : ''}</div></div>`;

// catat / ubah transaksi (+ tabungan)
const txForm = { type: 'keluar', row: null, draw: null };
function openTx(row = null, type) {
  txForm.row = row;
  txForm.type = type ?? row?.tipe ?? 'keluar';
  txForm.draw = () => {
    const r = txForm.row, T = txForm.type;
    const keep = sheetEl.elements?.nominal ? { n: parseAmount(val('nominal')), ket: val('ket'), tgl: val('tanggal') } : null;
    const n = keep?.n || r?.nominal || 0;
    const tgl = keep?.tgl || r?.tanggal || witaToday();
    const ket = keep?.ket ?? r?.ket ?? '';
    const akun = knownAkun();
    const head = r ? `<h3>Ubah catatan <small>#${r.id}</small></h3>` : '<h3>Catat manual</h3>';
    const seg = `<div class="type-seg">${(r ? ['keluar', 'masuk', 'pindah'] : ['keluar', 'masuk', 'pindah', 'tabungan']).map((v) => `<button type="button" data-v="${v}" class="${T === v ? 'on' : ''}">${v[0].toUpperCase() + v.slice(1)}</button>`).join('')}</div>`;
    let body;
    if (T === 'tabungan') {
      body = `${amountField(n)}
        <div class="field"><span>Aksi</span>${chips('aksi', ['setor', 'tarik', 'nilai'], 'setor', false)}</div>
        <div class="two"><label class="field"><span>Jenis</span><select name="jenis">${['emas', 'reksadana', 'pasar uang', 'saham', 'crypto', 'deposito', 'tabungan', 'lainnya'].map((x) => `<option>${x}</option>`).join('')}</select></label>
        <label class="field"><span>Aset</span><input type="text" name="aset" placeholder="Antam, BBCA, …"></label></div>
        <label class="field"><span>Unit (opsional)</span><input type="text" name="unit" placeholder="2 gram · 100 lembar · 0.002 BTC"></label>
        <div class="field"><span>Uangnya dari / ke akun (kosongin kalau aset lama / cuma update nilai)</span>${chips('akun', ['', ...akun].slice(1), '', true)}</div>
        <label class="field"><span>Tanggal</span><input type="date" name="tanggal" value="${tgl}"></label>`;
    } else {
      const kat = T === 'masuk' ? KAT_IN : KAT_OUT;
      body = `${amountField(n)}
        ${T !== 'pindah' ? `<div class="field"><span>Kategori</span>${chips('kategori', kat, r?.kategori ?? (T === 'masuk' ? 'Gaji' : 'Makan & Minum'))}</div>` : ''}
        <div class="field"><span>${T === 'pindah' ? 'Dari akun' : 'Akun'}</span>${chips('akun', akun, r?.akun ?? 'Cash')}</div>
        ${T === 'pindah' ? `<div class="field"><span>Ke akun</span>${chips('ke_akun', akun, r?.ke_akun ?? '')}</div>` : ''}
        <div class="two">
          <label class="field"><span>Keterangan</span><input type="text" name="ket" value="${esc(ket)}" placeholder="${T === 'masuk' ? 'gaji Desember' : T === 'pindah' ? 'tarik tunai' : 'nasi padang'}"></label>
          <label class="field"><span>Tanggal</span><input type="date" name="tanggal" value="${tgl}" max="${addDays(witaToday(), 1)}"></label>
        </div>`;
    }
    sheetEl.innerHTML = `${head}${seg}${body}<p class="err-line"></p>
      <div class="sheet-acts">${r ? `<button type="button" class="btn danger" data-del="${r.id}">Hapus</button>` : '<button type="button" class="btn" data-close>Batal</button>'}<button type="submit" class="btn primary">${r ? 'Simpan perubahan' : 'Simpan'}</button></div>`;
    setTimeout(() => { if (!r) sheetEl.elements.nominal?.focus(); }, 60);
  };
  openSheet('', () => {
    const T = txForm.type, n = parseAmount(val('nominal'));
    if (!(n > 0)) throw new Error('Nominal belum diisi / nggak kebaca');
    if (T === 'tabungan') {
      const aksi = chipVal('aksi') || 'setor';
      return { op: 'save.add', rows: [{ aksi, jenis: val('jenis'), aset: val('aset') || val('jenis'), unit: val('unit'), nominal: n, akun: aksi === 'nilai' ? '' : chipVal('akun'), tanggal: val('tanggal') }] };
    }
    const row = { tanggal: val('tanggal'), tipe: T, nominal: n, kategori: T === 'pindah' ? 'Lainnya' : chipVal('kategori') || 'Lainnya', ket: val('ket'), akun: chipVal('akun') || 'Cash', ke_akun: T === 'pindah' ? chipVal('ke_akun') : '' };
    if (T === 'pindah' && !row.ke_akun) throw new Error('Pilih akun tujuan');
    if (T === 'pindah' && row.ke_akun === row.akun) throw new Error('Akun asal & tujuan sama');
    return txForm.row ? { op: 'tx.edit', id: txForm.row.id, set: row } : { op: 'tx.add', rows: [row] };
  });
  txForm.draw();
}
async function delTx(id) {
  const r = txs().find((x) => x.id === id);
  if (!confirm(`Hapus catatan #${id}${r ? ` (${r.ket || r.kategori} ${rp(r.nominal)})` : ''}? Nggak bisa dibalikin.`)) return;
  try { const j = await call('/api/fin', { op: 'tx.del', id }); data = j.data; render(); closeSheet(); toast(j.text); } catch (e) { toast(e.message); }
}

// bayar tagihan
function openPay(b) {
  openSheet(`<h3>Bayar ${esc(b.nama)} <small>${b.period ?? ''}</small></h3>
    ${amountField(b.nominal)}
    <div class="field"><span>Dibayar dari</span>${chips('akun', knownAkun(), b.akun || 'Cash')}</div>
    <label class="field"><span>Tanggal bayar</span><input type="date" name="tanggal" value="${witaToday()}"></label>
    <p class="muted" style="font-size:13px;margin:0">Dicatat jadi uang keluar & periode ${b.period ?? 'ini'} ditandai lunas${b.sisa !== '' ? ` (sisa jadi ${Math.max(0, b.sisa - 1)}×)` : ''}.</p>
    <p class="err-line"></p>
    <div class="sheet-acts"><button type="button" class="btn" data-close>Batal</button><button type="submit" class="btn primary">Tandai lunas</button></div>`,
  () => {
    const n = parseAmount(val('nominal'));
    if (!(n > 0)) throw new Error('Nominal belum diisi');
    return { op: 'bill.pay', id: b.id, nominal: n, akun: chipVal('akun') || b.akun || 'Cash', tanggal: val('tanggal') };
  });
}

// tagihan baru / ubah
function openBill(b = null) {
  const per = b ? b.every : 1;
  openSheet(`<h3>${b ? `Ubah tagihan <small>#${b.id}</small>` : 'Tagihan rutin baru'}</h3>
    <label class="field"><span>Nama</span><input type="text" name="nama" value="${esc(b?.nama ?? '')}" placeholder="Netflix, cicilan motor, …" required></label>
    <div class="field"><span>Jenis</span>${chips('jenis', ['langganan', 'cicilan', 'utang', 'tagihan'], b?.jenis ?? 'langganan', false)}</div>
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
  try { const j = await call('/api/fin', { op: 'bill.del', id }); data = j.data; render(); closeSheet(); toast(j.text); } catch (e) { toast(e.message); }
}

// ---------- Nabila
const log = $('#nb-log');
let chat = [], pic = null, sending = false;
const fmtTime = (t) => new Date(t).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });
const fmtReply = (s) => esc(s).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/&lt;b&gt;(.+?)&lt;\/b&gt;/g, '<b>$1</b>');
function drawChat() {
  if (!chat.length) {
    log.innerHTML = `<div class="nb-empty"><img src="../assets/office/busts/sec.webp" alt="">Halo Bos. Ketik aja pengeluaran, pemasukan, tagihan, atau kirim foto struk, nanti saya catet ke sheet.<br><code>bensin 30rb, makan 25rb cash</code></div>`;
    return;
  }
  let last = '';
  log.innerHTML = chat.map((m) => {
    const d = new Date(m.t).toLocaleDateString('id-ID', { day: 'numeric', month: 'long' });
    const sep = d !== last ? `<div class="day-sep">${d}</div>` : '';
    last = d;
    if (m.who === 'me') return `${sep}<div class="msg me">${m.img ? `<img src="${m.img}" alt="foto">` : ''}${esc(m.text)}<time>${fmtTime(m.t)}</time></div>`;
    return `${sep}<div class="msg her ${m.cls ?? ''}">${m.cls === 'typing' ? esc(m.text) : fmtReply(m.text)}${m.cls === 'typing' ? '' : `<time>${fmtTime(m.t)}</time>`}</div>`;
  }).join('');
  scrollLog();
}
const scrollLog = () => requestAnimationFrame(() => { log.scrollTop = log.scrollHeight; });
async function loadChat() {
  try {
    const { history } = await call('/api/fin/chat');
    chat = history.flatMap((h) => [{ who: 'me', text: h.owner, t: h.t }, { who: 'her', text: h.reply, t: h.t + 1 }]);
  } catch { /* kosong aja */ }
  drawChat();
}
const ta = $('#nb-text');
const fit = () => { ta.style.height = 'auto'; ta.style.height = `${Math.min(120, ta.scrollHeight)}px`; };
ta.addEventListener('input', fit);
ta.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey && matchMedia('(hover: hover)').matches) { e.preventDefault(); $('#nb-form').requestSubmit(); } });
$('#nb-quick').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) send(b.textContent); });
$('#nb-file').addEventListener('change', async (e) => {
  const f = e.target.files[0]; e.target.value = '';
  if (!f) return;
  pic = await shrink(f).catch(() => null);
  if (!pic) return toast('Fotonya nggak kebaca');
  $('#nb-attach').hidden = false; $('#nb-attach img').src = pic;
});
$('#nb-attach button').addEventListener('click', () => { pic = null; $('#nb-attach').hidden = true; });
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
  chat.push({ who: 'me', text, img: image, t: Date.now() });
  ta.value = ''; fit(); pic = null; $('#nb-attach').hidden = true;
  const started = Date.now();
  const typing = { who: 'her', cls: 'typing', text: 'Nabila lagi ngecek…', t: Date.now() };
  chat.push(typing); drawChat();
  $('#nb-state').textContent = 'lagi ngetik…'; $('#nb-state').classList.add('busy');
  $('.nb-send').disabled = true;
  const tick = setInterval(() => {
    const s = Math.round((Date.now() - started) / 1000);
    typing.text = s < 8 ? 'Nabila lagi ngecek…' : s < 25 ? `Nabila lagi buka sheet… ${s} dtk` : `Masih dikerjain, bentar ya Bos… ${s} dtk`;
    const el = $('.msg.typing', log); if (el) el.textContent = typing.text;
  }, 1000);
  try {
    const r = await call('/api/fin/chat', { msg: text, image });
    chat.splice(chat.indexOf(typing), 1, { who: 'her', text: r.reply, t: Date.now() });
    if (r.data) { data = r.data; render(); }
    if (tab !== 'nabila' && !matchMedia('(min-width: 900px)').matches) $('#nb-dot').hidden = false;
  } catch (e) {
    chat.splice(chat.indexOf(typing), 1, { who: 'her', cls: 'err', text: `Gagal kirim: ${e.message}`, t: Date.now() });
  } finally {
    clearInterval(tick); sending = false;
    $('#nb-state').textContent = 'sekretaris · nyatet ke Google Sheet'; $('#nb-state').classList.remove('busy');
    $('.nb-send').disabled = false;
    drawChat();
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
    add(30, 'masuk', 400000, 'Penyesuaian', 'saldo awal', 'GoPay');
    const food = ['nasi padang', 'kopi susu', 'mie ayam', 'ayam geprek', 'bakso', 'soto', 'nasi campur', 'martabak'];
    for (let d = 28; d >= 0; d--) {
      if (d % 1 === 0) add(d, 'keluar', 18000 + ((d * 7919) % 9) * 4000, 'Makan & Minum', food[d % food.length], d % 3 ? 'Cash' : 'GoPay');
      if (d % 3 === 0) add(d, 'keluar', 30000, 'Transport', 'bensin', 'Cash');
      if (d % 6 === 2) add(d, 'keluar', 85000 + (d % 5) * 21000, 'Belanja', ['indomaret', 'sabun & sampo', 'kaos'][d % 3], 'BCA');
    }
    add(12, 'keluar', 54000, 'Langganan', 'Bayar Netflix (2026-11)', 'BCA'); add(9, 'keluar', 100000, 'Pulsa & Internet', 'paket data', 'Dana');
    add(5, 'keluar', 250000, 'Hiburan', 'nonton + makan', 'BCA'); add(3, 'keluar', 50000, 'Sedekah', 'masjid', 'Cash');
    return { tx, bills: [
      { id: 1, nama: 'Cicilan motor', jenis: 'cicilan', nominal: 1250000, tgl: 10, akun: 'BCA', sisa: 14, lunas: '', aktif: true, catatan: '' },
      { id: 2, nama: 'Netflix', jenis: 'langganan', nominal: 54000, tgl: 15, akun: 'BCA', sisa: '', lunas: '', aktif: true, catatan: '' },
      { id: 3, nama: 'Listrik token', jenis: 'tagihan', nominal: 200000, tgl: +t.slice(8) <= 28 ? +t.slice(8) + 2 : 1, akun: 'Dana', sisa: '', lunas: '', aktif: true, catatan: '' },
      { id: 4, nama: 'Hosting', jenis: 'langganan', nominal: 150000, tgl: 22, akun: 'Jago', sisa: '', lunas: '', aktif: true, catatan: 'tiap 3 bulan' },
      { id: 5, nama: 'Utang ke Raka', jenis: 'utang', nominal: 300000, tgl: 1, akun: '', sisa: 0, lunas: '', aktif: false, catatan: '' },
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
      await new Promise((r) => setTimeout(r, 1400));
      const n = parseAmount((body.msg.match(/[\d.,]+\s*(rb|k|jt)?/i) ?? [''])[0]);
      if (n) {
        this.db.tx.push({ id: this.db.tx.length + 1, tanggal: witaToday(), tipe: 'keluar', nominal: n, kategori: /bensin|parkir|ojol/i.test(body.msg) ? 'Transport' : 'Makan & Minum', ket: body.msg.replace(/[\d.,]+\s*(rb|k|jt)?/i, '').trim().slice(0, 40) || 'catatan', akun: /gopay/i.test(body.msg) ? 'GoPay' : 'Cash', ke_akun: '' });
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

// tombol back HP di APK (android/bukukas): tutup lembar isian → balik ke "Hari ini" → baru keluar app
window.__appBack = () => {
  if (!$('#sheet-wrap').hidden) { closeSheet(); return true; }
  if (tab !== 'hari') { go('hari'); return true; }
  return false;
};

// ---------- mulai
go(store.get('fin-tab') && store.get('fin-tab') !== 'nabila' ? store.get('fin-tab') : 'hari');
if (DEMO || token()) { load(); loadChat(); } else gate(true);
document.addEventListener('visibilitychange', () => { if (!document.hidden && data && (DEMO || token())) load(); });
