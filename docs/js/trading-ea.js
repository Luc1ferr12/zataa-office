// Tab Trading → sub menu "EA MT5": akun real Exness yang jalan di laptop Owner.
// Data: EA ZaaMonitor (MT5 laptop) → Common\Files\zaa_ea_live.json → trading/ea-sync/ea-sync.mjs (Task Scheduler tiap 5 menit)
//       → VPS tmp/ea-live.json → office.mjs export → state.json.trading_ea
const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

// magic → EA (sama dengan input Magic di trading/mql5/*.mq5)
export const EAS = [
  { magic: 20261207, name: 'USDJPY malam', sym: 'USDJPY', files: ['ZaaUsdJpyMalam'], rule: 'BUY Sen–Jum 23:00 → 04:55 WIB (Mar–Nov 22:00 → 03:55), tanpa SL' },
  { magic: 20261204, name: 'EURUSD sore', sym: 'EURUSD', files: ['ZaaEurUsdSore'], rule: 'SELL Rab–Jum 17:00 → 20:00 WIB, tanpa SL' },
  { magic: 20261212, name: 'USDCAD breakout', sym: 'USDCAD', files: ['ZaaUsdCadOrb'], rule: 'Range 21:30–22:00 WIB, tembus = masuk (SL seberang), tutup 04:00 WIB' },
  { magic: 20261210, name: 'GBPJPY Senin', sym: 'GBPJPY', files: ['ZaaGbpJpy'], rule: 'BUY Senin 16:00 → Selasa 04:00 WIB, tanpa SL' },
  { magic: 20261211, name: 'GBPJPY malam', sym: 'GBPJPY', files: ['ZaaGbpJpy'], rule: 'BUY Sen–Jum 22:00 → 04:00 WIB, tanpa SL' },
  { magic: 20261214, name: 'XAU Donchian', sym: 'XAUUSD', files: ['ZaaXauDonchian', 'ZaaXauGabung'], rule: 'M30: tembus high/low 45 candle, SL 2,5×ATR, trailing 10 candle' },
  { magic: 20261215, name: 'XAU Asia', sym: 'XAUUSD', files: ['ZaaXauGabung'], rule: 'BUY 16:00 New York (04:00 WIB) → tutup 14:00 WIB, tanpa SL' },
  { magic: 20261216, name: 'EURJPY London', sym: 'EURJPY', files: ['ZaaEurJpyLondon'], rule: 'Kotak 07:00–13:00 WIB, close M5 tembus 14:00–17:00 → BUY/SELL, SL 35 / TP 70 pip, tutup 04:55 WIB' },
];
const eaOf = (magic) => EAS.find((e) => e.magic === magic) ?? { name: magic ? `Magic ${magic}` : 'Manual', sym: '' };

const WITA = 'Asia/Makassar';
const dayW = (sec) => new Date(sec * 1000).toLocaleDateString('sv-SE', { timeZone: WITA });   // yyyy-mm-dd
const tsW = (sec) => new Date(sec * 1000).toLocaleString('id-ID', { timeZone: WITA, weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
const ago = (sec) => { const m = Math.max(0, Math.round((Date.now() / 1000 - sec) / 60)); return m < 60 ? `${m} menit lalu` : m < 1440 ? `${Math.round(m / 60)} jam lalu` : `${Math.round(m / 1440)} hari lalu`; };
const tone = (v) => (v > 0 ? 'up' : v < 0 ? 'down' : '');
const kv = (k, v, cls = '') => `<div class="kv"><span>${k}</span><b class="${cls}">${v}</b></div>`;

function spark(pts) {
  if (pts.length < 2) return '<div class="muted spark-empty">Grafik saldo muncul setelah ada trade tertutup.</div>';
  const w = 240, h = 46, lo = Math.min(...pts), hi = Math.max(...pts), span = hi - lo || 1;
  const xy = pts.map((v, i) => `${(i / (pts.length - 1) * w).toFixed(1)},${(h - 3 - (v - lo) / span * (h - 6)).toFixed(1)}`).join(' ');
  return `<svg class="spark" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" aria-label="Kurva saldo"><polyline points="${xy}" fill="none" stroke="${pts.at(-1) >= pts[0] ? 'var(--ok)' : '#f87171'}" stroke-width="2" vector-effect="non-scaling-stroke"/></svg>`;
}

export function renderEa(d, kurs = 16500) {
  const box = $('trd-ea');
  if (!box) return;
  if (!d) {
    box.innerHTML = `<div class="verdict out">Data EA belum masuk<small>Pasang EA <b>ZaaMonitor</b> di satu chart kosong di MT5 laptop (Navigator → Expert Advisors → Zaa), terus Task Scheduler "Zaa EA Sync" ngirim datanya ke kantor tiap 5 menit.</small></div>`;
    return;
  }
  const cur = d.currency ?? 'USD';
  const money = (v, sign = false) => {
    if (v == null) return '–';
    const s = sign ? (v >= 0 ? '+' : '−') : v < 0 ? '−' : '', a = Math.abs(v).toLocaleString('id-ID', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    return cur === 'USC' ? `${s}${a} USC` : `${s}$${a}`;
  };
  const rp = (v) => `≈ Rp${Math.round((cur === 'USC' ? v / 100 : v) * kurs).toLocaleString('id-ID')}`;
  const now = Date.now() / 1000, age = now - d.at, fresh = age < 15 * 60;
  const trades = (d.deals ?? []).filter((x) => x.kind === 'trade'), cash = (d.deals ?? []).filter((x) => x.kind === 'balance');
  const pos = d.positions ?? [], charts = d.charts ?? [];
  const sum = (a) => a.reduce((t, x) => t + (x.profit ?? 0), 0);
  const today = dayW(now), month = today.slice(0, 7), weekAgo = now - 7 * 86400;
  const floating = sum(pos);

  // status laptop / MT5
  const st = !fresh
    ? `<div class="verdict out">🔴 Data terakhir ${ago(d.at)} (${tsW(d.at)} WITA)<small>Laptop atau MT5 kemungkinan mati / nggak nyambung. EA cuma jalan kalau MT5 di laptop nyala.</small></div>`
    : !d.algo
      ? `<div class="verdict out">⚠️ Tombol Algo Trading MATI di MT5<small>EA nggak bakal buka/tutup posisi. Nyalain tombol "Algo Trading" di toolbar MT5. Data ${ago(d.at)}.</small></div>`
      : `<div class="verdict in">🟢 MT5 laptop nyala · Algo Trading ON<small>Akun ${d.real ? 'REAL' : 'DEMO'} ${esc(d.server)} #${d.login} · leverage 1:${d.leverage} · data ${ago(d.at)}</small></div>`;

  const tile = (k, v, sub = '', cls = '') => `<div><span class="muted">${k}</span><b class="${cls}">${v}</b>${sub ? `<small class="muted">${sub}</small>` : ''}</div>`;
  const tToday = trades.filter((x) => dayW(x.t) === today), tWeek = trades.filter((x) => x.t >= weekAgo), tMonth = trades.filter((x) => dayW(x.t).startsWith(month));
  const deposit = sum(cash.filter((x) => x.profit > 0)), withdraw = -sum(cash.filter((x) => x.profit < 0));
  const kpi = [
    tile('Saldo', money(d.balance), rp(d.balance)),
    tile('Ekuitas', money(d.equity), `floating ${money(floating, true)}`, tone(floating)),
    tile('Hari ini', money(sum(tToday), true), `${tToday.length} trade · ${rp(sum(tToday))}`, tone(sum(tToday))),
    tile('7 hari', money(sum(tWeek), true), `${tWeek.length} trade`, tone(sum(tWeek))),
    tile('Bulan ini', money(sum(tMonth), true), `${tMonth.length} trade · ${rp(sum(tMonth))}`, tone(sum(tMonth))),
    tile('Total tercatat', money(sum(trades), true), deposit ? `setor ${money(deposit)}${withdraw ? ` · tarik ${money(withdraw)}` : ''}` : `${trades.length} trade`, tone(sum(trades))),
  ].join('');

  // per EA
  const rows = EAS.map((e) => {
    const tr = trades.filter((x) => x.magic === e.magic), op = pos.filter((x) => x.magic === e.magic);
    const on = charts.filter((c) => e.files.some((f) => (c.ea ?? '').startsWith(f)));
    const mo = tr.filter((x) => dayW(x.t).startsWith(month)), win = tr.filter((x) => x.profit > 0).length;
    const fl = sum(op);
    const status = op.length ? `<b class="${tone(fl)}">${op.map((o) => `${o.type} ${o.lot}`).join(', ')} · ${money(fl, true)}</b>` : on.length ? '<span class="muted">nunggu jadwal</span>' : '<span class="down">EA belum dipasang</span>';
    return `<tr><td><b>${e.name}</b><small class="muted">${esc(e.rule)}</small></td><td>${on.length ? `🟢 ${esc(on[0].symbol)}` : '⚪ –'}</td><td>${status}</td>
      <td class="num">${tr.length}</td><td class="num">${tr.length ? Math.round(win / tr.length * 100) + '%' : '–'}</td>
      <td class="num ${tone(sum(mo))}">${mo.length ? money(sum(mo), true) : '–'}</td><td class="num ${tone(sum(tr))}">${tr.length ? money(sum(tr), true) : '–'}</td></tr>`;
  });
  const other = trades.filter((x) => !EAS.some((e) => e.magic === x.magic));
  if (other.length) rows.push(`<tr><td><b>Manual / lainnya</b><small class="muted">posisi yang dibuka tangan atau EA lain</small></td><td>–</td><td>${pos.filter((x) => !EAS.some((e) => e.magic === x.magic)).length || '–'}</td><td class="num">${other.length}</td><td class="num">${Math.round(other.filter((x) => x.profit > 0).length / other.length * 100)}%</td><td class="num">–</td><td class="num ${tone(sum(other))}">${money(sum(other), true)}</td></tr>`);

  // kurva saldo: mundur dari saldo sekarang lewat semua deal (trade + setoran)
  const ev = [...d.deals ?? []].sort((a, b) => a.t - b.t);
  let bal = d.balance - sum(ev);
  const curve = [bal, ...ev.map((x) => (bal += x.profit))];
  const firstT = ev[0]?.t;

  box.innerHTML = `
    ${st}
    <div class="trd-kpi">${kpi}</div>
    <section class="trd-box"><h3>Per EA <small class="muted" style="text-transform:none">(${firstT ? `sejak ${new Date(firstT * 1000).toLocaleDateString('id-ID', { timeZone: WITA, day: 'numeric', month: 'short', year: 'numeric' })}` : 'riwayat 120 hari'})</small></h3>
      <div class="ea-scroll"><table class="ea-table"><thead><tr><th>EA</th><th>Chart</th><th>Sekarang</th><th class="num">Trade</th><th class="num">Menang</th><th class="num">Bulan ini</th><th class="num">Total</th></tr></thead>
      <tbody>${rows.join('')}</tbody></table></div></section>
    <div class="trd-cols two">
      <section class="trd-box"><h3>Posisi kebuka</h3><ol class="activity-list">${pos.length
        ? pos.map((o) => `<li><b>${esc(eaOf(o.magic).name)}</b> ${o.type} ${o.lot} ${esc(o.symbol)} @ ${o.open} → ${o.price}${+o.sl ? ` · SL ${o.sl}` : ''} · <b class="${tone(o.profit)}">${money(o.profit, true)}</b><small class="muted"> sejak ${tsW(o.t)}</small></li>`).join('')
        : '<li class="muted">Nggak ada posisi kebuka.</li>'}</ol>
        ${kv('Margin terpakai', `${money(d.margin)}${d.margin_level ? ` · level ${Math.round(d.margin_level).toLocaleString('id-ID')}%` : ''}`)}
        ${kv('Chart kebuka di MT5', charts.map((c) => `${esc(c.symbol)}${c.ea ? ` (${esc(c.ea)})` : ''}`).join(', ') || '–')}
        ${spark(curve)}</section>
      <section class="trd-box"><h3>Riwayat trade</h3><ol class="activity-list">${trades.length
        ? [...trades].reverse().slice(0, 30).map((x) => `<li><time>${tsW(x.t)}</time><b>${esc(eaOf(x.magic).name)}</b> ${x.type} ${x.lot} ${x.open} → ${x.close} <b class="${tone(x.profit)}">${money(x.profit, true)}</b></li>`).join('')
        : '<li class="muted">Belum ada trade tertutup.</li>'}</ol></section>
    </div>`;
}
