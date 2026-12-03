// Filter periode tab Ringkasan (Hari ini · Kemarin · 7 hari · 30 hari · Semua) + deret harian buat grafik.
// Sumber: docs/data/trend.json (1 catatan per hari WITA per akun = tarikan terakhir hari itu, scripts/trend.mjs)
// dan socials.json (angka terbaru = "sekarang"). field: 'v' views · 'a' subscriber/follower.
// Nilai akun di hari D = catatan terakhir ≤ D (hari bolong = angka kemarinnya). Akun yang lebih baru dari awal
// periode dihitung dari catatan pertamanya (hari pertamanya +0, bukan seluruh angka lamanya).
const DAY = 86400_000;
export const witaDay = (iso) => new Date(Date.parse(iso) + 8 * 3600_000).toISOString().slice(0, 10);
export const shift = (day, n) => new Date(Date.parse(`${day}T00:00:00Z`) + n * DAY).toISOString().slice(0, 10);

export const PERIODS = [
  { id: 'today', label: 'Hari ini', span: 'hari ini' },
  { id: 'yesterday', label: 'Kemarin', span: 'kemarin' },
  { id: '7d', label: '7 hari terakhir', span: 'dalam 7 hari' },
  { id: '30d', label: '30 hari terakhir', span: 'dalam 30 hari' },
  { id: 'all', label: 'Semua', span: 'sejak awal' },
];

const now = (socials, key, field) => {
  const p = socials?.[key];
  if (!p || p.error) return null;
  return (field === 'v' ? p.views : p.subscribers ?? p.followers) ?? null;
};

// nilai akun di akhir hari `day`: hari ini = angka terbaru socials.json, selain itu catatan terakhir ≤ day
function at(trend, socials, key, field, day, today) {
  if (day >= today) { const v = now(socials, key, field); if (v != null) return v; }
  let best = null;
  for (const d in trend.days) if (d <= day && trend.days[d][key]?.[field] != null && (!best || d > best)) best = d;
  return best ? trend.days[best][key][field] : null;
}
const first = (trend, key, field) => Object.keys(trend.days).sort().find((d) => trend.days[d][key]?.[field] != null) ?? null;

// rentang periode: kenaikan = nilai(to) − nilai(from); from null = sejak catatan pertama
export function range(period, today) {
  switch (period) {
    case 'today': return { from: shift(today, -1), to: today };
    case 'yesterday': return { from: shift(today, -2), to: shift(today, -1) };
    case '7d': return { from: shift(today, -7), to: today };
    case '30d': return { from: shift(today, -30), to: today };
    default: return { from: null, to: today };
  }
}

// kenaikan beberapa akun dalam periode → angka, atau null kalau belum ada data sama sekali
export function gain(trend, socials, keys, field, period) {
  if (!trend?.days || !socials?.generated_at) return null;
  const today = witaDay(socials.generated_at);
  const { from, to } = range(period, today);
  let sum = 0, any = false;
  for (const key of keys) {
    const end = at(trend, socials, key, field, to, today);
    if (end == null) continue;
    const f0 = first(trend, key, field);
    let start = from ? at(trend, socials, key, field, from, today) : null;
    if (start == null) { if (!f0 || f0 > to) continue; start = trend.days[f0][key][field]; } // akun lebih baru dari awal periode
    sum += end - start; any = true;
  }
  return any ? sum : null;
}

// hari-hari yang digambar grafik: Hari ini/Kemarin = 14 hari terakhir (hari terpilih disorot), Semua = seluruh riwayat
export function chartDays(trend, socials, period) {
  if (!trend?.days || !socials?.generated_at) return { days: [], focus: [] };
  const today = witaDay(socials.generated_at);
  const firstDay = Object.keys(trend.days).sort()[0] ?? today;
  const n = { today: 14, yesterday: 14, '7d': 7, '30d': 30 }[period];
  const start = n ? shift(today, -(n - 1)) : firstDay;
  const days = [];
  for (let d = start < firstDay ? firstDay : start; d <= today; d = shift(d, 1)) days.push(d);
  const focus = period === 'today' ? [today] : period === 'yesterday' ? [shift(today, -1)] : days;
  return { days, focus };
}

// kenaikan harian per akun (hari pertama akun = 0); null = akun belum ada di hari itu
export function daily(trend, socials, keys, field, days) {
  const today = witaDay(socials.generated_at);
  return days.map((day) => {
    let sum = 0, any = false;
    for (const key of keys) {
      const end = at(trend, socials, key, field, day, today);
      if (end == null) continue;
      const prev = at(trend, socials, key, field, shift(day, -1), today);
      sum += prev == null ? 0 : end - prev; any = true;
    }
    return any ? sum : null;
  });
}

export const sinceLabel = (trend) => {
  const d = trend?.days && Object.keys(trend.days).sort()[0];
  return d ? `sejak ${new Date(`${d}T00:00:00Z`).toLocaleDateString('id-ID', { day: 'numeric', month: 'short', timeZone: 'UTC' })}` : 'sejak awal';
};
