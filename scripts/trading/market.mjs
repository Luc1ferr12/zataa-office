// Data harga XAUUSD: utama dari EA MT5 (dikirim lewat bridge), cadangan dari Yahoo Finance (GC=F, emas berjangka COMEX).
// Candle disimpan di trd_bars: { t (detik UTC, awal candle), o, h, l, c, v }.
import { all, run, db, kv, setKv as setKvLocal } from './store.mjs';

export const TF_SEC = { M10: 600, M15: 900, M30: 1800, H1: 3600, H4: 14400, D1: 86400 };

export function saveBars(tf, rows, src) {
  const st = db.prepare('INSERT INTO trd_bars (tf, t, o, h, l, c, v, src) VALUES (?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(tf, t) DO UPDATE SET o=excluded.o, h=excluded.h, l=excluded.l, c=excluded.c, v=excluded.v, src=excluded.src');
  db.exec('BEGIN');
  try { for (const b of rows) if ([b.o, b.h, b.l, b.c].every(Number.isFinite)) st.run(tf, b.t, b.o, b.h, b.l, b.c, b.v ?? 0, src); db.exec('COMMIT'); } catch (e) { db.exec('ROLLBACK'); throw e; }
}

// candle terakhir (urut lama → baru): EA kalau tersambung; kalau tidak, candle spot (dirakit dari harga gold-api)
// disambung riwayat Yahoo (emas berjangka) yang digeser ke level spot (selisih basis)
export function bars(tf, n = 400) {
  const q = (src, lim = n) => all('SELECT t, o, h, l, c, v FROM trd_bars WHERE tf = ? AND src = ? ORDER BY t DESC LIMIT ?', tf, src, lim).reverse();
  if (eaFresh()) { const ea = q('ea'); if (ea.length >= 50) return ea; }
  // candle spot saat pasar tutup (akhir pekan, jeda harian) = garis datar dari harga beku → dibuang, biar ATR/BB/Stokastik nggak rusak
  const spot = q('spot', n * 3).filter((b) => openBar(b.t, tf)).slice(-n), yh = q('yahoo');
  if (!spot.length) return yh;
  if (!yh.length) return spot;
  const sp = kv('spot', null), basis = sp && spotFresh() ? sp.price - (yh.at(-1)?.c ?? sp.price) : 0;
  const t0 = spot[0].t;
  const hist = (kv('spotBasis', null) != null ? yh.map((b) => shift(b, kv('spotBasis'))) : yh.map((b) => shift(b, basis))).filter((b) => b.t < t0);
  return [...hist, ...spot].slice(-n);
}
// candle dianggap "pasar buka" kalau pasar buka di salah satu titik dalam rentang candle-nya
const openBar = (t, tf) => { const sec = TF_SEC[tf] ?? 900; for (let k = 0; k < sec; k += 900) if (marketOpen(new Date((t + k + 60) * 1000))) return true; return false; };
const shift = (b, d) => ({ ...b, o: b.o + d, h: b.h + d, l: b.l + d, c: b.c + d });
export const eaFresh = () => (Date.now() / 1000 - (kv('ea', {})?.at ?? 0)) < 180;
export const spotFresh = () => (Date.now() / 1000 - (kv('spot', {})?.at ?? 0)) < 300;

// harga spot XAU (gratis, tanpa key) → candle M10/M15/M30/H1/H4 sumber 'spot'
export async function tickSpot() {
  const r = await fetch('https://api.gold-api.com/price/XAU', { headers: { 'User-Agent': 'Mozilla/5.0' }, signal: AbortSignal.timeout(15000) });
  if (!r.ok) throw new Error(`gold-api ${r.status}`);
  const j = await r.json();
  const price = +j.price, now = Math.floor(Date.now() / 1000);
  if (!Number.isFinite(price) || price <= 0) throw new Error('gold-api: harga kosong');
  // selisih futures→spot dikunci saat candle spot pertama dibuat (riwayat Yahoo nggak update lagi di VPS)
  if (kv('spotBasis', null) == null) {
    const yl = all("SELECT c FROM trd_bars WHERE tf = 'M15' AND src = 'yahoo' ORDER BY t DESC LIMIT 1")[0];
    if (yl) setKvLocal('spotBasis', +(price - yl.c).toFixed(2));
  }
  setKvLocal('spot', { price, at: now });
  for (const [tf, sec] of Object.entries(TF_SEC)) {
    if (tf === 'D1') continue;
    const t = Math.floor(now / sec) * sec;
    run(`INSERT INTO trd_bars (tf, t, o, h, l, c, v, src) VALUES (?, ?, ?, ?, ?, ?, 0, 'spot')
      ON CONFLICT(tf, t) DO UPDATE SET h = MAX(h, excluded.c), l = MIN(l, excluded.c), c = excluded.c, src = 'spot'`, tf, t, price, price, price, price);
  }
  return price;
}

// gabung candle kecil → besar (mis. H1 → H4)
export function resample(rows, sec) {
  const out = [];
  for (const b of rows) {
    const t = Math.floor(b.t / sec) * sec;
    const last = out[out.length - 1];
    if (last && last.t === t) { last.h = Math.max(last.h, b.h); last.l = Math.min(last.l, b.l); last.c = b.c; last.v += b.v ?? 0; }
    else out.push({ t, o: b.o, h: b.h, l: b.l, c: b.c, v: b.v ?? 0 });
  }
  return out;
}

// ---------------------------------------------------------------- Yahoo (tanpa API key)
async function yahoo(interval, range) {
  const url = `https://query1.finance.yahoo.com/v8/finance/chart/GC=F?interval=${interval}&range=${range}`;
  const r = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0' }, signal: AbortSignal.timeout(20000) });
  if (!r.ok) throw new Error(`yahoo ${interval} ${r.status}`);
  const j = await r.json();
  const res = j.chart?.result?.[0];
  if (!res?.timestamp) throw new Error('yahoo: data kosong');
  const q = res.indicators.quote[0];
  const rows = res.timestamp.map((t, i) => ({ t, o: q.open[i], h: q.high[i], l: q.low[i], c: q.close[i], v: q.volume[i] ?? 0 }))
    .filter((b) => [b.o, b.h, b.l, b.c].every((v) => v != null));
  return { rows, price: res.meta?.regularMarketPrice ?? rows.at(-1)?.c };
}
export async function refreshYahoo({ long = false } = {}) {
  const m15 = await yahoo('15m', long ? '60d' : '5d');
  saveBars('M15', m15.rows, 'yahoo');
  const h1 = await yahoo('60m', long ? '730d' : '1mo');
  saveBars('H1', h1.rows, 'yahoo');
  saveBars('H4', resample(h1.rows, TF_SEC.H4), 'yahoo');
  saveBars('M30', resample(m15.rows, TF_SEC.M30), 'yahoo');
  try { saveBars('M10', resample((await yahoo('5m', '5d')).rows, TF_SEC.M10), 'yahoo'); } catch { /* M10 cukup dari spot/EA */ }
  return { price: m15.price, m15: m15.rows.length, h1: h1.rows.length };
}

// harga terkini: bid/ask dari EA kalau segar, kalau tidak dari candle M15 terakhir (spread perkiraan)
export function quote() {
  const ea = kv('ea', null);
  if (ea && eaFresh() && ea.bid) return { bid: ea.bid, ask: ea.ask, spread: +(ea.ask - ea.bid).toFixed(2), src: 'ea' };
  const sp = kv('spot', null);
  if (sp && spotFresh()) return { bid: sp.price - 0.15, ask: sp.price + 0.15, spread: 0.3, src: 'spot' };
  const last = all("SELECT c FROM trd_bars WHERE tf = 'M15' AND src = 'yahoo' ORDER BY t DESC LIMIT 1")[0];
  if (!last) return null;
  return { bid: last.c - 0.15, ask: last.c + 0.15, spread: 0.3, src: 'yahoo' };
}

// jam pasar emas ikut waktu New York (otomatis ikut daylight saving AS):
// Minggu 18:00 – Jumat 17:00 ET, jeda harian 17:00–18:00 ET
// = musim panas AS: buka Senin 06:00, jeda 05:00–06:00, tutup Sabtu 05:00 WITA; musim dingin: semua +1 jam
const NY = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', weekday: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
const DOW = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
export function marketOpen(d = new Date()) {
  const p = Object.fromEntries(NY.formatToParts(d).map((x) => [x.type, x.value]));
  const day = DOW[p.weekday], h = +p.hour + +p.minute / 60;
  if (day === 6) return false;
  if (day === 0) return h >= 18;
  if (day === 5 && h >= 17) return false;
  return !(h >= 17 && h < 18);
}
