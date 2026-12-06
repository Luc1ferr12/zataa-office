// Bagian "EA MT5 akun real" di laporan Selena (harian 19:00 & Sabtu 07:00 WITA).
// Data: EA ZaaMonitor di MT5 laptop Owner → ea-sync → VPS tmp/ea-live.json (sama dengan tab Trading → ⚙️ EA MT5 di web).
// Cuma baca, nggak nyentuh order.
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { EAS } from '../../docs/js/trading-ea.js';

const esc = (s) => String(s ?? '').replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]);
const usd = (v, sign = true) => `${sign ? (v >= 0 ? '+' : '−') : v < 0 ? '−' : ''}$${Math.abs(v).toFixed(2)}`;
const rp = (v) => `${v < 0 ? '−' : ''}Rp${Math.round(Math.abs(v)).toLocaleString('id-ID')}`;
const nameOf = (magic) => EAS.find((e) => e.magic === magic)?.name ?? (magic ? `Magic ${magic}` : 'Manual');
const ORDER = (magic) => { const i = EAS.findIndex((e) => e.magic === magic); return i < 0 ? 99 : i; };
const hmW = (sec) => new Date(sec * 1000).toLocaleString('id-ID', { timeZone: 'Asia/Makassar', weekday: 'short', hour: '2-digit', minute: '2-digit' });
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const LOT = 0.01;   // lot yang dipakai Owner di semua EA (Des 2026)

export function eaData(file = join(ROOT, 'tmp', 'ea-live.json')) {
  try { return JSON.parse(readFileSync(file, 'utf8')); } catch { return null; }
}

// baris-baris laporan (HTML Telegram). days = 1 (harian) / 7 (mingguan)
export function eaSection(days = 1, d = eaData(), rate = 16500) {
  const head = '🤖 <b>EA MT5 akun real</b>';
  if (!d) return [head, 'Data belum masuk (EA ZaaMonitor belum kirim ke kantor).'];
  const now = Date.now() / 1000, from = now - days * 86400;
  const umur = Math.round((now - d.at) / 60);
  const closed = (d.deals ?? []).filter((x) => x.kind === 'trade' && x.t >= from);
  const cash = (d.deals ?? []).filter((x) => x.kind === 'balance' && x.t >= from);
  const net = closed.reduce((s, x) => s + x.profit, 0), win = closed.filter((x) => x.profit > 0).length;
  const lines = [
    `${head} · ${esc(d.server)}${d.real === false ? ' (DEMO)' : ''}`,
    `Saldo <b>$${d.balance.toFixed(2)}</b> ≈ ${rp(d.balance * rate)} · Ekuitas $${d.equity.toFixed(2)}`,
  ];
  if (umur > 30) lines.push(`⚠️ Data terakhir ${umur < 1440 ? `${Math.round(umur / 60) || 1} jam` : `${Math.round(umur / 1440)} hari`} lalu: laptop/MT5 mati atau ZaaMonitor lepas?`);
  if (d.algo === false) lines.push('⚠️ Tombol <b>Algo Trading</b> MT5 mati: EA nggak bakal buka posisi.');

  lines.push(`Trade ditutup ${days === 1 ? '24 jam' : `${days} hari`}: ${closed.length}${closed.length ? ` (menang ${win}, kalah ${closed.length - win})` : ''} · bersih <b>${usd(net)}</b> ≈ ${rp(net * rate)}`);
  // per EA
  const per = new Map();
  for (const x of closed) { const p = per.get(x.magic) ?? { n: 0, net: 0 }; p.n++; p.net += x.profit; per.set(x.magic, p); }
  const magics = days === 1 ? [...per.keys()] : [...new Set([...EAS.map((e) => e.magic), ...per.keys()])];
  for (const m of magics.sort((a, b) => ORDER(a) - ORDER(b))) {
    const p = per.get(m);
    lines.push(`  • ${esc(nameOf(m))}: ${p ? `${p.n} trade ${usd(p.net)}` : 'nggak ada trade'}`);
  }
  if (days === 1) for (const x of closed.slice(-6)) {
    lines.push(`    ${hmW(x.t)} ${esc(nameOf(x.magic))} ${x.type} ${x.lot} ${x.open} → ${x.close} · ${usd(x.profit)}`);
  }
  for (const c of cash) lines.push(`  💵 ${c.profit >= 0 ? 'Setoran' : 'Tarikan'} ${usd(c.profit)} (${hmW(c.t)})`);

  const pos = d.positions ?? [];
  lines.push(`Posisi kebuka: ${pos.length ? '' : 'nggak ada'}`);
  for (const p of pos) lines.push(`  • ${esc(nameOf(p.magic))} ${p.type} ${p.lot} @ ${p.open}${p.sl ? ` (SL ${p.sl})` : ''} · ${usd(p.profit)}`);

  // lot nyasar (Owner pakai 0,01 di semua EA)
  const odd = [...closed, ...pos].filter((x) => Math.abs(x.lot - LOT) > 1e-9 && x.magic);
  if (odd.length) lines.push(`⚠️ Lot bukan ${LOT}: ${[...new Set(odd.map((x) => `${nameOf(x.magic)} ${x.lot}`))].map(esc).join(', ')}. Cek setelan EA-nya.`);
  return lines;
}
