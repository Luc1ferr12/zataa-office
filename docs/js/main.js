import { AGENTS, wita, activityAt, describe, officeStatus, approvalWaits, pairBilliard } from './schedule.js';
import { chatFeed } from './chatter.js';
import { BIRTHDAYS, birthdaysOn, relationsOn, STAGE_LABEL, dateOf } from './social.js';
import { change } from './trend.js';
import { PERIODS, gain, chartDays, daily, sinceLabel } from './period.js';
import { kpiModel, kpiHtml } from './kpi.js';
import { controlModel, alarmsHtml, targetsHtml, videosHtml, costsHtml, ctlCall, confirmText } from './control.js';
import { skillsHtml, skillGuideHtml } from './skills.js';
import { renderEa } from './trading-ea.js';

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
// sub menu Trading: EA MT5 (akun real) / Tim XAU (simulasi); pilihan diingat di browser
{
  const pick = (sub) => {
    for (const b of document.querySelectorAll('#trd-sub button')) b.setAttribute('aria-pressed', String(b.dataset.sub === sub));
    $('trd-ea').hidden = sub !== 'ea'; $('trd-team').hidden = sub !== 'team'; $('trd-mode').hidden = sub !== 'team';
    try { localStorage.setItem('trdSub', sub); } catch { /* mode privat */ }
  };
  document.getElementById('trd-sub')?.addEventListener('click', (e) => { const b = e.target.closest('button[data-sub]'); if (b) pick(b.dataset.sub); });
  let saved = 'ea'; try { saved = localStorage.getItem('trdSub') || 'ea'; } catch { /* mode privat */ }
  pick(saved);
}
const GAME = { mlbb: 'ML', valorant: 'Valorant', freefire: 'Free Fire', other: 'Gaming' };
const STATUS = {
  draft: 'Draft', pending_approval: 'Nunggu approval', revision: 'Revisi', approved: 'Approved',
  rejected: 'Ditolak', scheduled: 'Terjadwal', posted: 'Terposting', failed: 'Gagal',
  uploading: 'Lagi upload', uploaded: 'Private, nunggu Owner ubah Publik', upload_failed: 'Upload gagal',
};
const SHORTS_4WEEK_FROM = '2026-10-26'; // Zaa History sempat 4/minggu (hari kosong = libur, bukan telat)
const SHORTS_4WEEK_TO = '2026-10-30';   // mulai tanggal ini History balik tiap hari (7/minggu)
const SHORTS_DAILY_FROM = '2026-10-19'; // mulai tanggal ini Shorts tiap hari (dulu Senin–Selasa libur)
const NAMES = Object.fromEntries([['owner', 'Zamiir'], ...AGENTS.map((a) => [a.id, a.name])]);

let state = null;
let socials = null;
let trend = null; // docs/data/trend.json
let kpi = null; // docs/data/kpi.json (target per divisi)
let health = null; // docs/data/health.json
let costs = null; // docs/data/costs.json (ElevenLabs + limit Claude, scripts/control.mjs)
let progressData = null; // docs/data/progress.json (antrean render)
let selected = null;
let synced = false;   // posisi pegawai di kantor sudah disamakan dengan data asli?
let lastSim = null;

// ---------- waktu: live atau simulasi ----------
function now() {
  if (!$('sim-toggle').checked) return wita(new Date());
  const m = +$('sim-time').value;
  const dow = +$('sim-day').value;
  return { dow, minutes: m, dayName: $('sim-day').selectedOptions[0].text, hh: String(Math.floor(m / 60)).padStart(2, '0'), mm: String(m % 60).padStart(2, '0') };
}

async function loadState() {
  try {
    const r = await fetch(`data/state.json?t=${Date.now()}`, { cache: 'no-store' });
    if (r.ok) state = await r.json();
  } catch { /* offline: tetap jalan dengan data terakhir */ }
  try {
    const r = await fetch(`data/socials.json?t=${Date.now()}`, { cache: 'no-store' });
    if (r.ok) socials = await r.json();
  } catch { /* belum ada data analytics */ }
  try {
    const r = await fetch(`data/trend.json?t=${Date.now()}`, { cache: 'no-store' });
    if (r.ok) trend = await r.json();
  } catch { /* belum ada riwayat: dashboard tampil tanpa angka perubahan */ }
  try {
    const r = await fetch(`data/kpi.json?t=${Date.now()}`, { cache: 'no-store' });
    if (r.ok) kpi = await r.json();
  } catch { /* target belum ada: tab KPI kasih tahu */ }
  try {
    const r = await fetch(`data/health.json?t=${Date.now()}`, { cache: 'no-store' });
    if (r.ok) health = await r.json();
  } catch { /* belum ada data kesehatan */ }
  for (const [f, set] of [['costs', (j) => { costs = j; }], ['progress', (j) => { progressData = j; }]]) {
    try {
      const r = await fetch(`data/${f}.json?t=${Date.now()}`, { cache: 'no-store' });
      if (r.ok) set(await r.json());
    } catch { /* belum ada: panel kontrol tampil tanpa bagian ini */ }
  }
  renderDashboard();
  renderSocials();
  renderHealth();
}

// ---------- kesehatan kantor (docs/data/health.json dari scripts/health.mjs, di-push watcher tiap 10 menit)
const ago = (t) => {
  const m = Math.round((Date.now() - t) / 60000);
  return m < 1 ? 'barusan' : m < 60 ? `${m} mnt lalu` : m < 1440 ? `${Math.round(m / 60)} jam lalu` : `${Math.round(m / 1440)} hari lalu`;
};
function renderHealth() {
  const box = $('health-grid');
  if (!box) return;
  const items = Object.entries(health?.services ?? {}).map(([key, s]) => {
    const fails = s.fails?.length ?? 0;
    let cls = s.state === 'paused' ? 'off' : s.state === 'error' ? 'bad' : fails ? 'warn' : 'ok';
    let msg = s.state === 'paused' ? s.msg : s.state === 'error' ? s.msg : fails ? `${fails}× gagal 24 jam · terakhir oke ${s.okAt ? ago(s.okAt) : '-'}` : `oke · ${ago(s.at)}`;
    // watcher berhenti lapor >30 menit (push tiap 10 menit) = kantor VPS mati
    if (key === 'watcher' && Date.now() - s.at > 30 * 60000) { cls = 'bad'; msg = `nggak ada kabar sejak ${ago(s.at)} (VPS/watcher mati?)`; }
    return { name: s.name ?? key, cls, msg };
  });
  // tim trading: sinyal tiap candle M15 (service zataa-trading); pasar emas tutup Sabtu–Minggu
  const last = state?.trading?.last?.ts;
  if (last) {
    const t = Date.parse(`${last.replace(' ', 'T')}Z`);
    const weekend = [0, 6].includes(new Date(Date.now() + 8 * 3600_000).getUTCDay());
    const stale = Date.now() - t > 45 * 60000;
    items.push({ name: 'Tim Trading (M15)', cls: stale ? (weekend ? 'off' : 'bad') : 'ok', msg: stale ? (weekend ? `pasar tutup · sinyal terakhir ${ago(t)}` : `sinyal terakhir ${ago(t)}, service mati?`) : `jalan · ${state.trading.mode ?? 'paper'} · ${ago(t)}` });
  }
  const order = { bad: 0, warn: 1, ok: 2, off: 3 };
  items.sort((a, b) => order[a.cls] - order[b.cls]);
  box.innerHTML = items.length ? items.map((i) => `<li class="${i.cls}"><b>${esc(i.name)}</b><small>${esc(i.msg)}</small></li>`).join('') : '<li class="muted">Belum ada laporan dari watcher.</li>';
  $('health-updated').textContent = health?.at ? `update ${ago(health.at)}` : '';
}

// ---------- analytics sosmed (docs/data/socials.json, ditarik watcher tiap 3 jam lewat scripts/socials.mjs)
const PLATFORMS = [
  // IG About Esports dijeda (susah dapat view): analytics esports sekarang YouTube + TikTok lewat Zernio
  { key: 'esports_youtube', name: 'YouTube', icon: '▶️', audience: 'subscribers', audLabel: 'Subscribers', group: 'esports', acc: '#f43f5e', optional: true },
  { key: 'tiktok', name: 'TikTok', icon: '🎵', audience: 'followers', audLabel: 'Followers', group: 'esports', acc: '#22d3ee' },
  { key: 'youtube', name: 'YouTube', icon: '▶️', audience: 'subscribers', audLabel: 'Subscribers', group: 'history', acc: '#f43f5e' },
  { key: 'history_tiktok', name: 'TikTok', icon: '🎵', audience: 'followers', audLabel: 'Followers', group: 'history', acc: '#22d3ee', optional: true },
  // divisi Zaa Story (akun sendiri: YouTube channel baru + TikTok @zataa.story)
  { key: 'story_youtube', name: 'YouTube', icon: '▶️', audience: 'subscribers', audLabel: 'Subscribers', group: 'story', acc: '#f43f5e' },
  { key: 'story_tiktok', name: 'TikTok', icon: '🎵', audience: 'followers', audLabel: 'Followers', group: 'story', acc: '#22d3ee' },
  { key: 'marvel_youtube', name: 'YouTube', icon: '▶️', audience: 'subscribers', audLabel: 'Subscribers', group: 'marvel', acc: '#f43f5e' },
  { key: 'marvel_tiktok', name: 'TikTok', icon: '🎵', audience: 'followers', audLabel: 'Followers', group: 'marvel', acc: '#22d3ee' },
  { key: 'cowo_youtube', name: 'YouTube', icon: '▶️', audience: 'subscribers', audLabel: 'Subscribers', group: 'cowo', acc: '#f43f5e' },
  { key: 'cowo_tiktok', name: 'TikTok', icon: '🎵', audience: 'followers', audLabel: 'Followers', group: 'cowo', acc: '#22d3ee' },
  { key: 'clip_tiktok', name: 'TikTok', icon: '🎵', audience: 'followers', audLabel: 'Followers', group: 'clip', acc: '#22d3ee' },
  { key: 'clip_instagram', name: 'Instagram', icon: '📸', audience: 'followers', audLabel: 'Followers', group: 'clip', acc: '#ec4899' },
];
const GROUPS = {
  esports: { logo: 'about-esports-logo.png', name: 'About Esports', sub: 'media esports YouTube & TikTok · tim Andre' },
  history: { logo: 'zaa-history-logo.png', name: 'Zaa History', sub: 'sejarah misteri kuno dunia · tim Bagas' },
  story: { logo: 'zataa-story-logo.png', name: 'Zaa Story', sub: 'misteri & horor Nusantara · tim Raditya' },
  marvel: { logo: 'marvel-talk-logo.png', name: 'Marvel Talk', sub: 'lore, teori & berita MCU · tim Reza' },
  cowo: { logo: 'cowo-bingung-logo.png', name: 'Cowo Bingung', sub: 'fakta unik & nyeleneh · tim Aurel' },
  clip: { logo: 'zaa-clips-logo.png', name: 'Zaa Clips', sub: 'campaign Clippo · tim Hendra' },
};
const num = (n) => (n == null ? '—' : Number(n).toLocaleString('id-ID'));
const compact = (n) => (n == null ? '—' : Number(n) >= 10000 ? new Intl.NumberFormat('id-ID', { notation: 'compact', maximumFractionDigits: 1 }).format(n) : num(n));
const safeUrl = (u) => (/^https:\/\//.test(u ?? '') ? u : null);
function socialCol(pf, p) {
  const head = `<h3><span>${pf.icon} ${pf.name}</span>${p?.url && safeUrl(p.url) ? `<a href="${esc(p.url)}" target="_blank" rel="noopener">${esc(p.handle ?? '')}</a>` : ''}</h3>`;
  if (!p || p.error) return `<section class="social-col" style="--pf:${pf.acc}">${head}<p class="muted">Data belum tersedia${p?.error ? `: ${esc(p.error)}` : ''}</p></section>`;
  const c = p.posts ?? {};
  const parts = [['video', '🎬'], ['foto', '🖼️'], ['carousel', '🗂️']].filter(([k]) => c[k]).map(([k, l]) => `${l} ${num(c[k])}`).join('  ');
  const top = (p.top ?? []).slice(0, 3).map((t, i) => {
    const url = safeUrl(t.url), thumb = safeUrl(t.thumb);
    const inner = `<span class="rk">${i + 1}</span>${thumb ? `<img src="${esc(thumb)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : '<span class="ph">🎬</span>'}
      <span class="t"><span>${esc(t.title || '(tanpa judul)')}</span><small>👁 ${compact(t.views)} · ❤ ${compact(t.likes)} · 💬 ${compact(t.comments)}</small></span>`;
    return `<li>${url ? `<a href="${esc(url)}" target="_blank" rel="noopener">${inner}</a>` : inner}</li>`;
  }).join('');
  return `<section class="social-col" style="--pf:${pf.acc}">${head}
    <div class="aud"><strong>${num(p[pf.audience])}</strong><span>${pf.audLabel}</span></div>
    <dl class="social-stats">
      <div><dt>Views</dt><dd>${compact(p.views)}</dd>${p.views == null ? '<small>butuh izin insights</small>' : ''}</div>
      <div><dt>Likes</dt><dd>${compact(p.likes)}</dd></div>
      <div><dt>Komentar</dt><dd>${compact(p.comments)}</dd></div>
    </dl>
    <p class="social-posts"><b>${num(c.total)}</b> postingan${parts ? `<span>${parts}</span>` : ''}</p>
    <h4>Top konten</h4>
    ${top ? `<ol class="social-top">${top}</ol>` : '<p class="muted">Belum ada postingan.</p>'}
  </section>`;
}
function renderSocials() {
  const s = socials;
  $('social-updated').textContent = s?.generated_at ? `update ${new Date(s.generated_at).toLocaleString('id-ID', { timeZone: 'Asia/Makassar', hour: '2-digit', minute: '2-digit', day: 'numeric', month: 'short' })} WITA` : '';
  if (!s) { $('social-grid').innerHTML = '<p class="muted">Belum ada data. Ditarik otomatis tiap 3 jam.</p>'; return; }
  $('social-grid').innerHTML = Object.entries(GROUPS).map(([g, meta]) => {
    const cols = PLATFORMS.filter((pf) => pf.group === g && !(pf.optional && !s[pf.key])).map((pf) => socialCol(pf, s[pf.key])).join('');
    return `<div class="social-div"><h3 class="social-group"><img src="assets/${meta.logo}" alt="" width="28" height="28">${meta.name} <small>${meta.sub}</small></h3><div class="social-row">${cols}</div></div>`;
  }).join('');
}

// ---------- KPI audiens (socials.json): total semua akun YouTube & TikTok + rincian per divisi (IG dijeda, tidak dihitung)
// + perubahan 7 hari (trend.json) + progres target subscriber. Zaa Clips libur (nggak ada clip minggu ini) = disembunyikan.
// warna = identitas divisi, urutan tetap. Palet kategorikal lolos validate_palette (skill dataviz) di permukaan
// kartu #241911: lightness/chroma, buta warna antar tetangga ΔE ≥ 9, mata normal ΔE ≥ 18, kontras ≥ 3:1 (3 Des 2026).
const KPI_DIV = [['esports', 'About Esports', '#3f8ce0'], ['history', 'Zaa History', '#d9682c'], ['story', 'Zaa Story', '#2fa87a'], ['marvel', 'Marvel Talk', '#c8900e'], ['cowo', 'Cowo Bingung', '#9a83ec'], ['clip', 'Zaa Clips', '#e2588e']];
const SUB_TARGET = 500;                                        // ±500 subscriber → divisi Shorts tambah video panjang
const SUB_TARGET_DIV = ['history', 'story', 'marvel', 'cowo'];
const YT = /youtube$/, TT = /^(.+_)?tiktok$/;
const divOf = (k) => ({ tiktok: 'esports', youtube: 'history' })[k] ?? k.split('_')[0];
const clipsOn = () => (state?.clip_jobs?.length ?? 0) > 0;
const activeDivs = () => KPI_DIV.filter(([d]) => d !== 'clip' || clipsOn());
const keysOf = (re, div) => Object.keys(socials ?? {}).filter((k) => re.test(k) && (div ? divOf(k) === div : activeDivs().some(([d]) => d === divOf(k))));
// jumlah satu angka dari beberapa akun; null = semua akunnya gagal ditarik (tampil "—", bukan 0)
const total = (keys, f) => { const ok = keys.map((k) => socials[k]).filter((p) => p && !p.error); return ok.length ? ok.reduce((a, p) => a + (+p[f] || 0), 0) : null; };
const signed = (n) => (n > 0 ? `+${compact(n)}` : n < 0 ? `−${compact(-n)}` : '±0');
const deltaEl = (c) => (c ? `<em class="${c.diff > 0 ? 'up' : c.diff < 0 ? 'down' : ''}" title="perubahan ${c.days} hari">${signed(c.diff)}</em>` : '<em></em>');
const deltaLine = (c) => (c ? `${deltaEl(c)} dalam ${c.days} hari` : '');
function donut(all, label) {
  const slices = all.filter((x) => x.v > 0);
  const total = slices.reduce((a, x) => a + x.v, 0);
  const R = 16, C = 2 * Math.PI * R, GAP = slices.length > 1 ? 1.2 : 0; // celah 2px warna latar antar irisan
  let at = 0;
  const arcs = slices.map((x) => {
    const len = (x.v / total) * C, pct = Math.round((x.v / total) * 1000) / 10;
    const seg = `<circle class="sl" cx="21" cy="21" r="${R}" fill="none" stroke="${x.c}" stroke-width="8" stroke-dasharray="${Math.max(len - GAP, 0.01)} ${C}" stroke-dashoffset="${-at}"><title>${esc(x.n)}: ${num(x.v)} (${pct.toLocaleString('id-ID')}%)</title></circle>`;
    at += len;
    return seg;
  }).join('');
  return `<svg viewBox="0 0 42 42" aria-label="${esc(label)}"><g transform="rotate(-90 21 21)">${arcs || `<circle cx="21" cy="21" r="${R}" fill="none" stroke="var(--line)" stroke-width="8"/>`}</g></svg>`;
}
// ---------- filter periode Ringkasan (period.js): kartu = kenaikan dalam periode, Semua = total ----------
const CARDS = [ // id kartu, regex akun, field socials, field trend, nama angka
  ['k-tt-views', TT, 'views', 'v', 'Views TikTok'], ['k-yt-views', YT, 'views', 'v', 'Views YouTube'],
  ['k-yt-subs', YT, 'subscribers', 'a', 'Subscribers YouTube'], ['k-tt-fol', TT, 'followers', 'a', 'Followers TikTok'],
];
// pilihan filter diingat per browser (store() di bawah; dipanggil sebelum deklarasinya, jadi baca langsung di sini)
const savedPref = (k) => { try { return localStorage.getItem(k); } catch { return null; } };
let period = PERIODS.some((p) => p.id === savedPref('ringkasan-period')) ? savedPref('ringkasan-period') : '7d';
let chartMetric = CARDS.some(([id]) => id === savedPref('ringkasan-chart')) ? savedPref('ringkasan-chart') : 'k-tt-views';
const periodOf = () => PERIODS.find((p) => p.id === period);
const signedNum = (n) => (n == null ? '—' : n > 0 ? `+${num(n)}` : n < 0 ? `−${num(-n)}` : '±0');
const gainEl = (g) => (g == null ? '<em></em>' : `<em class="${g > 0 ? 'up' : g < 0 ? 'down' : ''}" title="${esc(periodOf().label)}">${signed(g)}</em>`);

function renderPeriodBar() {
  const html = PERIODS.map((p) => `<button type="button" data-period="${p.id}" aria-pressed="${p.id === period}">${esc(p.label)}</button>`).join('');
  if ($('period-seg').innerHTML !== html) $('period-seg').innerHTML = html;
  $('period-note').textContent = !socials?.generated_at ? ''
    : period === 'all' ? `Angka besar = total sekarang (riwayat ${sinceLabel(trend)})`
    : `Angka besar = kenaikan ${periodOf().span}; total sekarang di bawahnya`;
}
document.addEventListener('click', (e) => {
  const b = e.target.closest?.('#period-seg button[data-period]');
  if (b) { period = b.dataset.period; store('ringkasan-period', period); renderPeriodBar(); renderAudienceKpis(); renderChart(); return; }
  const m = e.target.closest?.('#chart-metric button[data-metric]');
  if (m) { chartMetric = m.dataset.metric; store('ringkasan-chart', chartMetric); renderChart(); }
});

function renderAudienceKpis() {
  renderPeriodBar();
  const all = period === 'all', P = periodOf();
  const head = (id, keys, f, tf) => {
    const v = total(keys, f), g = gain(trend, socials, keys, tf, period);
    $(id).textContent = all ? (v == null ? '—' : num(v)) : signedNum(g);
    $(`${id}-delta`).innerHTML = all ? `${gainEl(g)} ${sinceLabel(trend)}` : `${esc(P.label)} · total <b>${v == null ? '—' : num(v)}</b>`;
  };
  // baris per divisi: b = total sekarang, em = kenaikan dalam periode; donut = porsi kenaikan (Semua: porsi total)
  const rows = (re, f, tf) => activeDivs().flatMap(([d, n, c]) => {
    const keys = keysOf(re, d);
    return keys.length ? [{ d, n, c, total: total(keys, f), g: gain(trend, socials, keys, tf, period) }] : [];
  });
  for (const [id, re, f, tf, name] of CARDS) {
    head(id, keysOf(re), f, tf);
    const rs = rows(re, f, tf);
    if (id === 'k-yt-subs') {
      $('k-yt-subs-leg').innerHTML = rs.length ? rs.map((x) => {
        const goal = SUB_TARGET_DIV.includes(x.d);
        const pct = goal && x.total != null ? Math.min(100, (x.total / SUB_TARGET) * 100) : 0;
        return `<li><i style="background:${x.c}"></i><span>${esc(x.n)}</span><b>${num(x.total)}${goal ? `<small>/${SUB_TARGET}</small>` : ''}</b>${gainEl(x.g)}${goal ? `<div class="goal" role="progressbar" aria-label="Target subscriber ${esc(x.n)}" aria-valuemin="0" aria-valuemax="${SUB_TARGET}" aria-valuenow="${Math.min(x.total ?? 0, SUB_TARGET)}"><u style="width:${pct}%;background:${x.c}"></u></div>` : ''}</li>`;
      }).join('') : '<li>belum ada data</li>';
      continue;
    }
    const label = `${name} per divisi${all ? '' : `, porsi kenaikan ${P.span}`}`;
    const slices = rs.map((x) => ({ n: x.n, c: x.c, v: all ? x.total : x.g }));
    $(`${id}-pie`).innerHTML = donut(slices, label);
    $(`${id}-pie`).setAttribute('aria-label', `${label}: ${slices.map((x) => `${x.n} ${num(x.v)}`).join(', ') || 'belum ada data'}`);
    $(`${id}-leg`).innerHTML = rs.length ? rs.map((x) => `<li><i style="background:${x.c}"></i><span>${esc(x.n)}</span><b>${compact(x.total)}</b>${gainEl(x.g)}</li>`).join('') : '<li>belum ada data</li>';
  }
  // kartu HUD (pojok kanan atas): total views semua akun, tetap 7 hari
  const both = [...keysOf(YT), ...keysOf(TT)];
  const v = total(both, 'views');
  $('k-views').textContent = v == null ? '—' : num(v);
  $('k-views-delta').innerHTML = deltaLine(change(trend, socials, both, 'v'));
  const plat = [['YouTube', '#c8613a', YT], ['TikTok', '#74aeb0', TT]].flatMap(([n, c, re]) => { const t = total(keysOf(re), 'views'); return t == null ? [] : [{ n, c, v: t }]; });
  $('k-views-pie').innerHTML = donut(plat, 'Total views per platform');
  $('k-views-leg').innerHTML = plat.map((x) => `<li><i style="background:${x.c}"></i><span>${esc(x.n)}</span><b>${compact(x.v)}</b></li>`).join('');
}

// ---------- kontrol Ringkasan (control.js): alarm, target & laju, video 7 hari, biaya & kuota
let videoDiv = savedPref('ringkasan-vdiv') ?? 'all';
let ctl = null;
let liveCtl = null; // setelan jeda/kuota terbaru dari server (state.json baru nyusul ±10 menit)
let retried = new Set(); // alarm pengganti yang barusan di-"coba lagi"
function renderControl() {
  ctl = controlModel({ state, socials, trend, health, progress: progressData, costs, ctl: liveCtl });
  ctl.alarms = ctl.alarms.filter((a) => !retried.has(a.retry));
  const set = (id, html) => { if ($(id) && $(id).innerHTML !== html) $(id).innerHTML = html; };
  set('ctl-alarms', alarmsHtml(ctl));
  set('ctl-target', targetsHtml(ctl));
  set('ctl-videos', videosHtml(ctl, videoDiv));
  set('ctl-costs', costsHtml(ctl));
}
document.addEventListener('click', (e) => {
  const b = e.target.closest?.('#ctl-videos button[data-vdiv]');
  if (b) { videoDiv = b.dataset.vdiv; store('ringkasan-vdiv', videoDiv); $('ctl-videos').innerHTML = videosHtml(ctl, videoDiv); return; }
  const c = e.target.closest?.('[data-panel="ringkasan"] button[data-ctl]');
  if (c && !c.disabled) ctlClick(c);
});
const ctlMsg = (text, bad = false) => { const m = $('ctl-msg'); m.hidden = !text; m.textContent = text ?? ''; m.classList.toggle('bad', bad); };
async function ctlClick(b) {
  const q = confirmText(b, ctl);
  if (q && !window.confirm(q)) return;
  const body = { action: b.dataset.ctl, key: b.dataset.key, value: b.dataset.value ? +b.dataset.value : undefined, id: b.dataset.id ? +b.dataset.id : undefined };
  const all = [...document.querySelectorAll('[data-panel="ringkasan"] button[data-ctl]')];
  all.forEach((x) => { x.disabled = true; });
  ctlMsg('Ngirim ke kantor…');
  try {
    const r = await ctlCall('/api/control', body);
    if (r.ctl) liveCtl = r.ctl;
    if (body.action === 'retry') retried.add(body.id);
    ctlMsg(`✓ ${r.text}`);
  } catch (err) { ctlMsg(err.message, true); }
  renderControl();
}

// ---------- grafik kenaikan harian per divisi (batang bertumpuk), ikut filter periode ----------
const niceStep = (span) => { const raw = span / 4, p = 10 ** Math.floor(Math.log10(raw || 1)), m = raw / p; return (m <= 1 ? 1 : m <= 2 ? 2 : m <= 5 ? 5 : 10) * p; };
const dayLabel = (d, opt) => new Date(`${d}T00:00:00Z`).toLocaleDateString('id-ID', { timeZone: 'UTC', ...opt });
const topRound = (x, y, w, h, r) => { r = Math.min(r, w / 2, h); return `M${x},${y + h}V${y + r}Q${x},${y} ${x + r},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${y + h}Z`; };
const botRound = (x, y, w, h, r) => { r = Math.min(r, w / 2, h); return `M${x},${y}H${x + w}V${y + h - r}Q${x + w},${y + h} ${x + w - r},${y + h}H${x + r}Q${x},${y + h} ${x},${y + h - r}Z`; };
let chartModel = null;

function renderChart() {
  const box = $('chart-box');
  if (!box) return;
  const metric = CARDS.find(([id]) => id === chartMetric);
  const segHtml = CARDS.map(([id, , , , name]) => `<button type="button" data-metric="${id}" aria-pressed="${id === chartMetric}">${esc(name)}</button>`).join('');
  if ($('chart-metric').innerHTML !== segHtml) $('chart-metric').innerHTML = segHtml;
  const [, re, , tf, name] = metric;
  const { days, focus } = chartDays(trend, socials, period);
  const series = activeDivs().flatMap(([d, n, c]) => { const keys = keysOf(re, d); return keys.length ? [{ n, c, vals: daily(trend, socials, keys, tf, days) }] : []; });
  const totals = days.map((_, i) => series.reduce((a, s) => a + (s.vals[i] ?? 0), 0));
  chartModel = { days, focus, series, totals, name };
  const inFocus = (i) => focus.includes(days[i]);
  const sum = (s) => s.vals.reduce((a, v, i) => a + (inFocus(i) ? v ?? 0 : 0), 0);
  $('chart-leg').innerHTML = series.map((s) => `<li><i style="background:${s.c}"></i>${esc(s.n)} <b>${signed(sum(s))}</b></li>`).join('');
  $('chart-table').innerHTML = days.length ? `<div class="compare compare-scroll"><table><thead><tr><th scope="col">Tanggal</th>${series.map((s) => `<th scope="col">${esc(s.n)}</th>`).join('')}<th scope="col">Total</th></tr></thead><tbody>${
    days.map((d, i) => `<tr${inFocus(i) && focus.length === 1 ? ' class="hl"' : ''}><th scope="row">${dayLabel(d, { day: 'numeric', month: 'short' })}</th>${series.map((s) => `<td>${s.vals[i] == null ? '—' : signedNum(s.vals[i])}</td>`).join('')}<td><b>${signedNum(totals[i])}</b></td></tr>`).reverse().join('')}</tbody></table></div>` : '';
  const W = box.clientWidth;
  if (!W) return; // panel tersembunyi: digambar ulang ResizeObserver begitu kelihatan
  if (!days.length || !series.length) { box.innerHTML = '<p class="muted">Belum ada riwayat harian. Dicatat otomatis tiap tarik data sosmed.</p>'; return; }
  const H = 220, L = 52, R = 8, T = 18, B = 26, iw = W - L - R, ih = H - T - B;
  const pos = days.map((_, i) => series.reduce((a, s) => a + Math.max(0, s.vals[i] ?? 0), 0));
  const neg = days.map((_, i) => series.reduce((a, s) => a + Math.min(0, s.vals[i] ?? 0), 0));
  const step = niceStep(Math.max(...pos, 1) - Math.min(...neg, 0));
  const yMax = Math.ceil(Math.max(...pos, 1) / step) * step, yMin = Math.min(...neg, 0) * 1.15; // sisi minus secukupnya, tanpa dibulatkan
  const y = (v) => T + ih - ((v - yMin) / (yMax - yMin)) * ih;
  const band = iw / days.length, bw = Math.max(2, Math.min(28, band * 0.68));
  const grid = [];
  for (let v = Math.ceil(yMin / step) * step || 0; v <= yMax + 1e-9; v += step) grid.push(`<line x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}" class="${v === 0 ? 'zero' : ''}"/><text x="${L - 8}" y="${y(v) + 4}" text-anchor="end">${compact(v)}</text>`);
  const every = Math.ceil(48 / band);
  let lastMonth = null; // nama bulan cuma di label pertama & tiap ganti bulan
  const bars = days.map((d, i) => {
    const x = L + band * i + (band - bw) / 2;
    const segs = [];
    let up = 0, down = 0;
    const ups = series.filter((s) => (s.vals[i] ?? 0) > 0), downs = series.filter((s) => (s.vals[i] ?? 0) < 0);
    ups.forEach((s, k) => { const y0 = y(up), y1 = y(up + s.vals[i]); up += s.vals[i]; const h = Math.max(0, y0 - y1 - (k ? 2 : 0)); if (h > 0) segs.push(k === ups.length - 1 ? `<path d="${topRound(x, y1, bw, h, 4)}" fill="${s.c}"/>` : `<rect x="${x}" y="${y1}" width="${bw}" height="${h}" fill="${s.c}"/>`); });
    downs.forEach((s, k) => { const y0 = y(down), y1 = y(down + s.vals[i]); down += s.vals[i]; const top = y0 + (k ? 2 : 0), h = Math.max(0, y1 - top); if (h > 0) segs.push(k === downs.length - 1 ? `<path d="${botRound(x, top, bw, h, 4)}" fill="${s.c}"/>` : `<rect x="${x}" y="${top}" width="${bw}" height="${h}" fill="${s.c}"/>`); });
    const shown = i % every === (days.length - 1) % every, newMonth = shown && d.slice(0, 7) !== lastMonth;
    if (shown) lastMonth = d.slice(0, 7);
    const lab = shown ? `<text class="xl" x="${L + band * (i + 0.5)}" y="${H - 8}" text-anchor="middle">${dayLabel(d, { day: 'numeric', ...(newMonth ? { month: 'short' } : {}) })}</text>` : '';
    const direct = (focus.length === 1 ? inFocus(i) : i === days.length - 1) && totals[i] ? `<text class="dl" x="${x + bw / 2}" y="${y(Math.max(0, up)) - 6}" text-anchor="middle">${signed(totals[i])}</text>` : '';
    return `<g class="col${inFocus(i) ? '' : ' dim'}" data-i="${i}">${segs.join('')}${direct}</g>${lab}`;
  }).join('');
  const hits = days.map((d, i) => `<rect class="hit" data-i="${i}" x="${L + band * i}" y="${T}" width="${band}" height="${ih}" tabindex="0" aria-label="${esc(dayLabel(d, { weekday: 'long', day: 'numeric', month: 'long' }))}: ${esc(name)} ${signedNum(totals[i])}"/>`).join('');
  box.innerHTML = `<svg width="${W}" height="${H}" role="img" aria-label="${esc(name)}: kenaikan harian per divisi, ${esc(periodOf().label)}"><g class="grid">${grid.join('')}</g><rect class="hover-band" x="0" y="${T}" width="${band}" height="${ih}" visibility="hidden"/>${bars}${hits}</svg><div class="chart-tip" hidden></div>`;
}
function chartTip(e) {
  const hit = e.target.closest?.('#chart-box .hit');
  const box = $('chart-box'), tip = box?.querySelector('.chart-tip'), hb = box?.querySelector('.hover-band');
  if (!tip) return;
  if (!hit || !chartModel) { tip.hidden = true; hb?.setAttribute('visibility', 'hidden'); return; }
  const i = +hit.dataset.i, { days, series, totals, name } = chartModel;
  hb.setAttribute('x', hit.getAttribute('x')); hb.setAttribute('width', hit.getAttribute('width')); hb.setAttribute('visibility', 'visible');
  tip.innerHTML = `<b>${dayLabel(days[i], { weekday: 'short', day: 'numeric', month: 'short' })}</b><small>${esc(name)}</small><ul>${
    series.map((s) => `<li><i style="background:${s.c}"></i><strong>${s.vals[i] == null ? '—' : signedNum(s.vals[i])}</strong><span>${esc(s.n)}</span></li>`).join('')}</ul><p><strong>${signedNum(totals[i])}</strong> total</p>`;
  tip.hidden = false;
  const bx = +hit.getAttribute('x') + +hit.getAttribute('width') / 2, tw = tip.offsetWidth;
  tip.style.left = `${Math.max(0, Math.min(box.clientWidth - tw, bx + 14 > box.clientWidth - tw ? bx - tw - 14 : bx + 14))}px`;
}
document.addEventListener('pointerover', chartTip);
document.addEventListener('focusin', chartTip);
if ('ResizeObserver' in window) {
  let lastW = 0;
  const ro = new ResizeObserver(() => { const w = $('chart-box')?.clientWidth ?? 0; if (w && w !== lastW) { lastW = w; renderChart(); } });
  if ($('chart-box')) ro.observe($('chart-box'));
}
// tabel Analytics: views per divisi + rata-rata per video (total views ÷ jumlah post sejak awal)
function renderCompare() {
  const per = (keys) => {
    const ok = keys.map((k) => socials[k]).filter((p) => p && !p.error && p.views != null);
    const n = ok.reduce((a, p) => a + (p.posts?.total ?? 0), 0);
    return n ? `<b>${num(Math.round(ok.reduce((a, p) => a + p.views, 0) / n))}</b><small>${num(n)} video</small>` : '—';
  };
  const rows = activeDivs().flatMap(([d, n, c]) => {
    const yt = keysOf(YT, d), tt = keysOf(TT, d), all = [...yt, ...tt];
    if (!all.length) return [];
    const v = total(all, 'views');
    return [`<tr><th scope="row"><i style="background:${c}"></i>${esc(n)}</th><td><b>${v == null ? '—' : compact(v)}</b></td><td>${deltaEl(change(trend, socials, all, 'v'))}</td><td>${per(yt)}</td><td>${per(tt)}</td></tr>`];
  });
  $('compare-body').innerHTML = rows.join('') || '<tr><td colspan="5">Belum ada data.</td></tr>';
  $('compare-note').textContent = `Rata-rata = total views ÷ jumlah video sejak awal.${clipsOn() ? '' : ' Zaa Clips libur: tidak dihitung di sini dan di kartu ringkasan.'}`;
}

function renderDashboard() {
  const s = state;
  const st = s?.stats?.this_week ?? {};
  const lw = s?.stats?.last_week ?? {};
  // KPI gabungan Marketing + Shorts, rincian di baris kecil (yt_* dari office.mjs weekStats)
  const split = (all, yt) => `About Esports ${(all ?? 0) - (yt ?? 0)} · Shorts ${yt ?? 0}`;
  $('k-total').textContent = st.total ?? 0;
  $('k-total-sub').textContent = split(st.total, st.yt_total);
  $('k-pending').textContent = st.pending ?? 0;
  // ajakan cek cuma muncul kalau memang ada antrean
  const pendingSub = st.pending ? `${esc(split(st.pending, st.yt_pending))} · <a href="#approval">buka Approval →</a>` : 'Nggak ada konten minggu ini yang nunggu';
  if ($('k-pending-sub').innerHTML !== pendingSub) $('k-pending-sub').innerHTML = pendingSub;
  $('k-posted').textContent = st.posted ?? 0;
  $('k-sched').textContent = `${split(st.posted, st.yt_posted)} · ${st.scheduled ?? 0} terjadwal`;
  renderAudienceKpis();
  renderChart();
  renderCompare();
  $('kpi-panel').innerHTML = kpiHtml(kpiModel(kpi, { socials, trend, state }));
  renderControl();
  // klik link pelacak (golink.mjs) → toko (scripts/golink.mjs); nama sumber sama dengan SOURCES di sana
  const SRC = { ig: 'IG bio', igs: 'IG Story', tt: 'TikTok', tg: 'Telegram', yt: 'YouTube', wa: 'WA', '(direct)': 'langsung', google: 'Google' };
  const g = st.ga4;
  // ringkas: jumlah orang + maks 3 sumber teratas ('(not set)' = GA4 nggak tahu asalnya, nggak informatif)
  const top3 = (rows) => (rows ?? []).filter((r) => r.src !== '(not set)').slice(0, 3).map((r) => `${SRC[r.src] ?? r.src} ${r.n}`).join(' · ');
  $('k-clicks').textContent = ((g ? g.sessions : st.clicks) ?? 0).toLocaleString('id-ID');
  $('k-clicks-sub').textContent = g
    ? [`${g.users} orang`, top3(g.by_src), lw.ga4 ? `minggu lalu ${lw.ga4.sessions}` : ''].filter(Boolean).join(' · ')
    : st.clicks
    ? [`${st.click_visitors} orang`, top3((st.click_src ?? []).filter((r) => SRC[r.src]))].filter(Boolean).join(' · ')
    : 'data klik ada di GA4 toko (Akuisisi → utm_source)';
  $('campaign-theme').textContent = s?.campaign?.theme ? `Tema: ${s.campaign.theme}` : 'Belum ada campaign';
  $('updated-at').textContent = s?.generated_at ? `update ${new Date(s.generated_at).toLocaleString('id-ID', { timeZone: 'Asia/Makassar', hour: '2-digit', minute: '2-digit', day: 'numeric', month: 'short' })}` : '';

  // jadwal minggu: Marketing (IG/TikTok), Zaa History (channel 'youtube', tiap hari) & Zaa Story (channel 'story', tiap hari)
  const week = s?.week_start ?? null;
  const days = ['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min'];
  const isYT = (c) => c.channel === 'youtube';
  const isShort = (c) => ['youtube', 'story', 'marvel', 'cowo'].includes(c.channel);
  $('week-grid').innerHTML = days.map((d, i) => {
    const date = week ? addDays(week, i) : null;
    const items = (s?.week_contents ?? []).filter((c) => c.day === date && !isShort(c));
    const chips = items.length
        ? items.map((c) => `<div class="chip ${c.format === 'video' ? 'video' : ''} s-${c.status}" title="${esc(STATUS[c.status] ?? c.status)}">
            <b>${esc(c.slot)} · ${c.format === 'video' ? '🎬 video' : c.format === 'carousel' ? '🖼️ carousel' : '🖼️ feed'}${c.game ? ' · ' + esc(GAME[c.game] ?? c.game) : ''}</b>${esc(c.title)}</div>`).join('')
        : '<p class="empty">—</p>';
    return `<div class="day ${date === s?.today ? 'today' : ''}"><h3>${d}<small>${date ? date.slice(8) : ''}</small></h3>${chips}</div>`;
  }).join('');
  // Shorts: 1 slot tiap hari sejak 19 Okt 2026 (sebelumnya Senin–Selasa libur; kosong = belum ada konten)
  $('week-grid-yt').innerHTML = days.map((d, i) => {
    const date = week ? addDays(week, i) : null;
    const off = i < 2 && date !== null && date < SHORTS_DAILY_FROM;
    const items = (s?.week_contents ?? []).filter((c) => c.day === date && isYT(c));
    const chips = off ? '<p class="empty">Libur</p>'
      : items.length ? items.map((c) => `<div class="chip yt s-${c.status}" title="${esc(STATUS[c.status] ?? c.status)}"><b>18:00 · 🎬 shorts + TikTok</b>${esc(c.title)}</div>`).join('')
        : date && date >= SHORTS_4WEEK_FROM && date < SHORTS_4WEEK_TO ? '<p class="empty">—</p>' : '<div class="chip slot"><b>18:00 · 🎬 shorts + TikTok</b>Belum ada konten</div>';
    return `<div class="day ${off ? 'off' : ''} ${date === s?.today ? 'today' : ''}"><h3>${d}<small>${date ? date.slice(8) : ''}</small></h3>${chips}</div>`;
  }).join('');
  // Zaa Story, Marvel Talk & Cowo Bingung: 1 Shorts tiap hari (YouTube + TikTok)
  for (const [el, channel, icon] of [['week-grid-story', 'story', '👻'], ['week-grid-marvel', 'marvel', '🦸'], ['week-grid-cowo', 'cowo', '🤔']]) {
    $(el).innerHTML = days.map((d, i) => {
      const date = week ? addDays(week, i) : null;
      const items = (s?.week_contents ?? []).filter((c) => c.day === date && c.channel === channel);
      const chips = items.length ? items.map((c) => `<div class="chip yt s-${c.status}" title="${esc(STATUS[c.status] ?? c.status)}"><b>${icon} shorts + TikTok</b>${esc(c.title)}</div>`).join('')
        : `<div class="chip slot"><b>${icon} shorts + TikTok</b>Belum ada konten</div>`;
      return `<div class="day ${date === s?.today ? 'today' : ''}"><h3>${d}<small>${date ? date.slice(8) : ''}</small></h3>${chips}</div>`;
    }).join('');
  }

  // Zaa Clips: job clip per hari (clip_jobs), status: queued → editing → ready → posted → submitted ke Clippo
  const CLIPST = { queued: 'Antre', editing: 'Diedit', ready: 'Siap tayang', posted: 'Tayang', submitted: 'Diajukan ke Clippo', failed: 'Gagal' };
  $('week-grid-clip').innerHTML = days.map((d, i) => {
    const date = week ? addDays(week, i) : null;
    const items = (s?.clip_jobs ?? []).filter((j) => j.day === date);
    const chips = items.length ? items.map((j) => `<div class="chip yt s-${j.status === 'submitted' ? 'posted' : j.status === 'ready' ? 'scheduled' : j.status}" title="${esc(CLIPST[j.status] ?? j.status)}"><b>✂️ ${esc(CLIPST[j.status] ?? j.status)}${j.views ? ` · 👁 ${num(j.views)}` : ''}</b>${esc(j.campaign ?? 'Clip')}</div>`).join('')
      : '<div class="chip slot"><b>✂️ clip</b>Belum ada clip</div>';
    return `<div class="day ${date === s?.today ? 'today' : ''}"><h3>${d}<small>${date ? date.slice(8) : ''}</small></h3>${chips}</div>`;
  }).join('');

  // aktivitas
  const acts = s?.activity ?? [];
  $('activity').innerHTML = acts.length
    ? acts.map((a) => `<li><time>${fmtTs(a.ts)}</time><b>${esc(NAMES[a.agent_id] ?? '')}</b> ${esc(a.message)}</li>`).join('')
    : '<li class="muted">Belum ada aktivitas. Kantor jalan 24 jam, kerja tiap hari mulai 07:00 WITA.</li>';

  renderTrading(s?.trading);
  renderEa(s?.trading_ea, s?.trading?.usd_idr ?? 16500);

  lastChatKey = null;
  tick(true);
}

// chit-chat: diperbarui tiap ganti menit (live) atau tiap geser waktu simulasi
const AVATAR = Object.fromEntries([['owner', '#5b1fd6'], ...AGENTS.map((a) => [a.id, a.avatar])]);
const KIND = { oper: '🔁', santai: '☕', kerja: '💻', curhat: '💭', bos: '👑', nimbrung: '🗣️', pacaran: '💕', pdkt: '💘', gosip: '👀', ultah: '🎂', event: '🏆' };
let lastChatKey = null;
function renderChat(t) {
  const sim = $('sim-toggle').checked;
  const key = `${sim}|${t.dow}|${Math.floor(t.minutes)}`;
  if (key === lastChatKey) return;
  lastChatKey = key;
  const all = chatFeed(t, state, state?.today, sim);
  const isWork = (c) => WORK_KINDS.has(c.kind);
  fillChat($('chat-work'), all.filter(isWork).slice(0, 70).reverse(), 'Belum ada obrolan kerja. Oper kerjaan & diskusi muncul pas jam kerja.');
  fillChat($('chat'), all.filter((c) => !isWork(c)).slice(0, 90).reverse(), 'Kantor masih sepi. Obrolan muncul pas ada yang nongkrong bareng.');
}
const WORK_KINDS = new Set(['oper', 'kerja', 'bos']);
function fillChat(box, feed, empty) {   // lama di atas, baru di bawah; tetap nempel bawah kalau user lagi di bawah
  const atBottom = box.scrollHeight - box.scrollTop - box.clientHeight < 40;
  box.innerHTML = feed.length
    ? feed.map((c) => `<li class="${c.kind}">
        <div class="av" style="background:${AVATAR[c.from] ?? '#555'}" title="${esc(NAMES[c.from] ?? c.from)}">${esc((NAMES[c.from] ?? '?')[0])}<img src="assets/office/faces/${esc(c.from)}.webp" alt="" loading="lazy" onerror="this.remove()"></div>
        <div class="msg"><div class="meta"><b>${esc(NAMES[c.from] ?? c.from)}</b>${c.to ? `→ ${esc(NAMES[c.to] ?? c.to)}` : ''}<span>${KIND[c.kind] ?? ''} ${c.time}</span></div>${esc(c.message)}</div>
      </li>`).join('')
    : `<li><span class="empty">${empty}</span></li>`;
  if (atBottom || !box.dataset.ready) { box.scrollTop = box.scrollHeight; box.dataset.ready = '1'; }
}

const addDays = (d, n) => { const x = new Date(d + 'T00:00:00Z'); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
const fmtTs = (ts) => new Date(ts.replace(' ', 'T') + 'Z').toLocaleString('id-ID', { timeZone: 'Asia/Makassar', weekday: 'short', hour: '2-digit', minute: '2-digit' });

const realOf = (id) => state?.agents?.find((a) => a.id === id);

// oper kerjaan asli (≤8 menit lalu) → pengirim jalan nyamperin meja penerima
const VISIT_MIN = 8;
function visitsNow() {
  if ($('sim-toggle').checked) return {};
  const v = {};
  for (const c of state?.chats ?? []) {
    if (c.kind !== 'oper' || !c.to_id || c.to_id === 'owner' || v[c.agent_id]) continue;
    const age = (Date.now() - new Date(c.ts.replace(' ', 'T') + 'Z').getTime()) / 60000;
    if (age >= 0 && age < VISIT_MIN) v[c.agent_id] = { target: c.to_id, label: `Nyamperin ${NAMES[c.to_id] ?? c.to_id}, oper kerjaan` };
  }
  return v;
}

// panel Tim: per divisi, urut sesuai alur kerja (urutan AGENTS dipakai buat kursi/kasur, jangan diubah)
const DIVISIONS = [
  { name: 'Pimpinan', color: 'boss', flow: '', ids: ['owner', 'sec'] },
  { name: 'Umum', color: 'gen', flow: '', ids: ['ob'] },
  { name: 'About Esports', color: 'mkt', flow: 'plan → riset esports → konten → publish → data', ids: ['dir', 'researcher', 'price', 'copywriter', 'designer', 'video', 'publisher', 'ads', 'analyst'] },
  { name: 'YouTube · Zaa History', color: 'yt', flow: 'riset → naskah & cek fakta → visual → video → upload · tiap hari', ids: ['ydir', 'yresearch', 'yscript', 'yvisual', 'yvideo', 'ypublish'] },
  { name: 'Zaa Story', color: 'story', flow: 'riset → naskah → visual → video → YouTube + TikTok · tiap hari', ids: ['sdir', 'sresearch', 'sscript', 'svisual', 'svideo', 'spublish'] },
  { name: 'Marvel Talk', color: 'mv', flow: 'riset → naskah & cek fakta → visual → video → YouTube + TikTok · tiap hari', ids: ['vdir', 'vresearch', 'vscript', 'vvisual', 'vvideo', 'vpublish'] },
  { name: 'Cowo Bingung', color: 'cb', flow: 'riset fakta → naskah coba-gagal-berhasil → film Brick Toy → suara Depa → YouTube + TikTok · tiap hari', ids: ['bdir', 'bresearch', 'bscript', 'bvisual', 'bvideo', 'bpublish'] },
  { name: 'Zaa Clips', color: 'clip', flow: 'campaign Clippo → ✅ Bos → clip 9:16 → TikTok + IG → ajukan', ids: ['cdir', 'cbrief', 'cedit', 'ccopy', 'cpublish'] },
  { name: 'Trading XAUUSD', color: 'trd', flow: 'siklus tiap candle M15', ids: ['tdir', 'tresearch', 'ttech', 'trisk', 'texec', 'teval', 'treport'] },
];

function tick(force = false) {
  const t = now();
  $('clock-day').textContent = t.dayName;
  $('clock-time').textContent = `${t.hh}:${t.mm}`;

  // pertama kali: taruh langsung. Waktu simulasi lompat jauh: jalan cepat (tidak pernah teleport)
  const key = t.dow * 1440 + t.minutes;
  const mode = force === 'init' ? 'init' : lastSim !== null && Math.abs(key - lastSim) > 3 ? 'rush' : 'walk';
  lastSim = key;

  const visits = visitsNow();
  // divisi yang nunggu ✅ Owner di Telegram → manajernya nunggu di depan ruang Bos
  const waits = approvalWaits({ campaign: state?.campaign, contents: state?.week_contents, agents: state?.agents, proposals: state?.trading?.proposals, today: state?.today });
  const infos = pairBilliard(AGENTS.map((a, idx) => {
    const real = realOf(a.id);
    return describe(a, activityAt(idx, a, t, real, { visit: visits[a.id], waitApproval: waits[a.id] }), real);
  }), t);   // billiard: pasangin 2 orang per meja
  const list = AGENTS.map((a, idx) => ({ a, info: infos[idx] }));
  // posisi di kantor (3D & 2D) ikut status ini; sebelum data asli masuk, semua langsung ditaruh di tempat
  const zaa = office3d();
  if (zaa) {
    zaa.apply(list.map(({ a, info }) => ({ ...info, id: a.id })), synced ? mode : 'init');
    synced = !!state;
  }

  const os = officeStatus(t, list.some((l) => l.info.overtime));
  const pill = $('office-status');
  pill.textContent = os.label;
  pill.className = `pill ${os.tone}`;

  const byId = Object.fromEntries(list.map((l) => [l.a.id, l]));
  const bdayIds = birthdaysOn(dateOf(t));
  const row = ({ a, info }) => `
    <li class="member ${selected === a.id ? 'active' : ''}" data-id="${a.id}" title="${esc(`${a.name} · ${a.title}`)}">
      <div class="bust" style="--av:${a.avatar}">${a.name[0]}<img src="assets/office/busts/${a.id}.webp" alt="" loading="lazy" onerror="this.onerror=()=>this.remove();this.src='assets/office/faces/${a.id}.webp'"></div>
      <div class="who"><strong>${a.name}${bdayIds.includes(a.id) ? ' 🎂' : ''} <small>${a.title}</small></strong><span>${info.emoji} ${esc(info.label)}</span></div>
      <i class="mood" title="${esc(info.mood?.label ?? '')}">${info.mood?.emoji ?? ''}</i>
      ${skillsHtml(a.id)}
    </li>`;
  const division = (d) => {
    const rows = d.ids.map((id) => byId[id]).filter(Boolean);
    if (!rows.length) return '';
    return `<li class="team-div ${rows.length < 3 ? 'mini' : ''}" style="--acc:var(--c-${d.color})">
      <div class="division"><span>${d.name}</span><b>${rows.length}</b>${d.flow ? `<small>${d.flow}</small>` : ''}</div>
      <ul>${rows.map(row).join('')}</ul></li>`;
  };
  $('team-list').innerHTML = DIVISIONS.map(division).join('');
  if (selected) renderInspector(selected, list.find((l) => l.a.id === selected)?.info);
  renderChat(t);
}

// ---------- card Trading XAU (data dari tradingState() di scripts/office.mjs; sesi & dampak berita dihitung live)
let CUR = 'USD';   // akun cent → USC (1 USC = $0,01)
const usd = (v, sign = false) => {
  if (v == null) return '–';
  const s = sign ? (v >= 0 ? '+' : '−') : v < 0 ? '−' : '', a = Math.abs(v).toLocaleString('id-ID', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return CUR === 'USC' ? `${s}${a} USC` : `${s}$${a}`;
};
const tone = (v) => (v > 0 ? 'up' : v < 0 ? 'down' : '');
const witaHM = (ms) => new Date(ms).toLocaleTimeString('id-ID', { timeZone: 'Asia/Makassar', hour: '2-digit', minute: '2-digit' });
const witaDay = (ms) => new Date(ms).toLocaleDateString('id-ID', { timeZone: 'Asia/Makassar', weekday: 'short' });
const kvRow = (k, v, cls = '') => `<div class="kv"><span>${k}</span><b class="${cls}">${v}</b></div>`;
// sama dengan marketOpen() di scripts/trading/market.mjs
const NY_FMT = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', weekday: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
function goldMarketOpen(d = new Date()) {
  const p = Object.fromEntries(NY_FMT.formatToParts(d).map((x) => [x.type, x.value]));
  const day = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(p.weekday), h = +p.hour + +p.minute / 60;
  if (day === 6) return false;
  if (day === 0) return h >= 18;
  if (day === 5 && h >= 17) return false;
  return !(h >= 17 && h < 18);
}
function sparkline(pts) {
  if (!pts || pts.length < 2) return '<div class="muted spark-empty">Grafik saldo muncul setelah ada trade tertutup.</div>';
  const w = 240, h = 46, lo = Math.min(...pts), hi = Math.max(...pts), span = hi - lo || 1;
  const xy = pts.map((v, i) => `${(i / (pts.length - 1) * w).toFixed(1)},${(h - 3 - (v - lo) / span * (h - 6)).toFixed(1)}`).join(' ');
  const col = pts.at(-1) >= pts[0] ? 'var(--ok)' : '#f87171';
  return `<svg class="spark" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" aria-label="Kurva saldo"><polyline points="${xy}" fill="none" stroke="${col}" stroke-width="2" vector-effect="non-scaling-stroke"/></svg>`;
}
function renderTrading(tr) {
  $('trd-mode').textContent = tr ? `mode ${tr.mode}${tr.paused ? ' · dijeda' : ''}` : 'belum jalan';
  if (!tr) {
    $('trd-kpi').innerHTML = '';
    for (const id of ['trd-now', 'trd-news', 'trd-risk']) $(id).innerHTML = '<div class="muted">–</div>';
    $('trd-trades').innerHTML = $('trd-list').innerHTML = '';
    return;
  }
  CUR = tr.currency ?? 'USD';
  const idr = (v) => `≈ Rp${Math.round((CUR === 'USC' ? v / 100 : v) * (tr.usd_idr ?? 16500)).toLocaleString('id-ID')}`;
  const st = tr.stats ?? {}, rk = tr.risk ?? {}, now = Date.now();
  const open = tr.open ?? [];

  // angka utama
  const winRate = st.n ? Math.round(st.wins / st.n * 100) : null;
  const dd = tr.peak && tr.balance != null ? Math.max(0, (tr.peak - tr.balance) / tr.peak * 100) : 0;
  const tile = (k, v, sub = '', cls = '') => `<div><span class="muted">${k}</span><b class="${cls}">${v}</b>${sub ? `<small class="muted">${sub}</small>` : ''}</div>`;
  $('trd-kpi').innerHTML = [
    tile('Harga XAUUSD', tr.price ? tr.price.toFixed(2) : '–', tr.ea?.connected ? 'dari EA MT5' : 'dari Yahoo'),
    tile('Saldo', usd(tr.balance), `${idr(tr.balance ?? 0)} · ${tr.mode === 'paper' ? 'simulasi' : tr.ea?.demo ? 'akun demo' : 'akun real'}`),
    tile('Hari ini', usd(tr.today_pnl, true), `${idr(tr.today_pnl ?? 0)} · ${st.today_n ?? 0} trade`, tone(tr.today_pnl)),
    tile('7 hari', usd(st.week_pnl, true), `total ${usd(st.pnl ?? 0, true)}`, tone(st.week_pnl)),
    tile('Win rate', winRate == null ? '–' : `${winRate}%`, `${st.wins ?? 0} menang · ${st.losses ?? 0} kalah`),
    tile('Drawdown', `${dd.toFixed(1)}%`, `puncak ${usd(tr.peak)}`, dd >= 5 ? 'down' : ''),
  ].join('');

  // arah per timeframe: dicek tiap candle tutup (M10 tiap 10 menit … M60 tiap jam)
  const TF = [['M10', 'M10', 10], ['M15', 'M15', 15], ['M30', 'M30', 30], ['H1', 'M60', 60]];
  const biasTxt = { bullish: '🟢 Bullish', bearish: '🔴 Bearish', sideways: '⚪ Sideways' };
  $('trd-tf').innerHTML = TF.map(([key, label, min]) => {
    const x = tr.tf?.[key];
    const next = x?.at ? Math.floor(x.at / (min * 60000)) * min * 60000 + min * 60000 + 40000 : null;
    return `<div class="tf ${x?.bias ?? 'none'}"><span class="muted">${label} <small>· cek tiap ${min} mnt</small></span>
      <b>${x?.bias ? biasTxt[x.bias] : '⏳ Belum ada'}</b>
      <small class="muted">${x?.bias ? `skor ${x.score > 0 ? '+' : ''}${x.score}/3 · RSI ${x.rsi}` : esc(x?.note ?? 'nunggu cek pertama')}</small>
      <small class="muted">${x?.at ? `dicek ${witaHM(x.at)} · berikutnya ${witaHM(next)}` : ''}</small></div>`;
  }).join('');

  // kondisi sekarang: masuk atau nggak, dan kenapa
  const L = tr.last, t = L?.tech ?? {};
  // sesi: Asia = aktif, London–NY = mode aman, rollover = libur (sama dengan strategy.mjs → session)
  const hUtc = new Date().getUTCHours(), mkt = goldMarketOpen();
  const inR = ([a, b]) => (a <= b ? hUtc >= a && hUtc < b : hUtc >= a || hUtc < b);
  const asia = rk.asiaUTC ?? [0, 7], off = rk.offUTC ?? [20, 24];
  const hmU = (h) => witaHM(Date.UTC(2000, 0, 1, h));
  const ses = inR(asia) ? ['🟢 Asia (aktif)', 'up'] : inR(off) ? ['😴 libur (rollover)', ''] : [`🛡️ London–NY (mode aman, risiko ×${rk.safeRiskMul ?? 0.5})`, ''];
  const sesTxt = `Asia ${hmU(asia[0])}–${hmU(asia[1])} · libur ${hmU(off[0])}–${hmU(off[1])} WITA`;
  const verdict = open.length
    ? `<div class="verdict in">📈 Lagi pegang posisi ${open[0].side.toUpperCase()} ${open[0].lot} lot<small>Entry ${open[0].entry} · SL ${open[0].sl} · TP ${open[0].tp}</small></div>`
    : !L ? '<div class="verdict">Belum ada analisa</div>'
      : L.decision !== 'NO TRADE' ? `<div class="verdict in">✅ Masuk ${L.decision} ${L.lot} lot · RR 1:${L.rr}<small>${esc(L.reason)}</small></div>`
        : `<div class="verdict out">⛔ Nggak masuk<small>${esc(L.reason)}</small></div>`;
  const biasIcon = { bullish: '🟢', bearish: '🔴', sideways: '⚪' }[t.bias] ?? '';
  $('trd-now').innerHTML = verdict
    + kvRow('Teknikal M15 (Keira)', t.bias ? (t.trigger ? `setup ${t.trigger.toUpperCase()} · konfirmasi ${t.score ?? 0}/4${t.confirm?.length ? ` (${esc(t.confirm.join('+'))})` : ''}` : `nunggu pantulan BB · H1 ${biasIcon} ${t.bias}`) : '–')
    + kvRow('Fundamental (Davina)', esc(tr.fund?.note ?? 'netral, pantau kalender'))
    + kvRow('Pasar emas', mkt ? 'buka' : 'tutup', mkt ? 'up' : 'down')
    + kvRow(`Sesi (${sesTxt})`, ses[0], ses[1])
    + kvRow('EA MT5', tr.ea?.connected ? `tersambung${tr.ea.demo ? ' (demo)' : ''}` : 'belum tersambung', tr.ea?.connected ? 'up' : '')
    + kvRow('Analisa terakhir', L ? `${fmtTs(L.ts)} WITA` : '–');

  // berita: lagi terdampak (dalam jendela larangan entry, bertingkat per berita) atau aman
  const wb = (e) => (e.wb ?? 60) * 60000, wa = (e) => (e.wa ?? 45) * 60000;
  const cal = tr.calendar ?? [];
  const hit = cal.find((e) => now >= e.at - wb(e) && now <= e.at + wa(e));
  const next = cal.find((e) => e.impact === 'High' && e.at > now);
  const banner = hit
    ? `<div class="verdict out">⚠️ Lagi terdampak berita: ${esc(hit.title)}<small>Rilis ${witaDay(hit.at)} ${witaHM(hit.at)} WITA · entry ditahan sampai ${witaHM(hit.at + wa(hit))} WITA</small></div>`
    : `<div class="verdict in">🛡️ Aman dari berita<small>${next ? `Berikutnya: ${esc(next.title)} · ${witaDay(next.at)} ${witaHM(next.at)} WITA (entry ditahan ${witaHM(next.at - wb(next))}–${witaHM(next.at + wa(next))})` : 'Nggak ada rilis USD berdampak tinggi lagi minggu ini'}</small></div>`;
  $('trd-news').innerHTML = banner + (cal.length
    ? `<ul class="news">${cal.map((e) => `<li class="${e.at < now - wa(e) ? 'past' : ''}${e === hit ? ' hit' : ''}"><time>${witaDay(e.at)} ${witaHM(e.at)}</time><i class="imp ${e.impact === 'High' ? 'hi' : 'md'}" title="${e.impact}"></i><span>${esc(e.title)}${e.forecast || e.previous ? `<small>prakiraan ${esc(e.forecast || '–')} · sebelumnya ${esc(e.previous || '–')}</small>` : ''}</span></li>`).join('')}</ul>`
    : '<div class="muted">Kalender kosong.</div>');

  // risiko & loss
  const eq = tr.balance ?? 0, lossCap = eq * (rk.dailyLossPct ?? 3) / 100;
  const lossToday = Math.max(0, -(tr.today_pnl ?? 0));
  const pct = lossCap ? Math.min(100, lossToday / lossCap * 100) : 0;
  const pf = st.gross_loss ? (st.gross_win / Math.abs(st.gross_loss)).toFixed(2) : st.gross_win ? '∞' : '–';
  $('trd-risk').innerHTML = kvRow(`Rugi hari ini (batas ${rk.dailyLossPct ?? 3}%)`, `${usd(lossToday)} / ${usd(lossCap)}`, lossToday ? 'down' : '')
    + `<div class="bar"><i style="width:${pct}%"></i></div>`
    + kvRow('Kalah beruntun hari ini', `${st.consec_loss ?? 0} / ${rk.maxConsecLoss ?? 3}`, st.consec_loss ? 'down' : '')
    + kvRow('Total loss', usd(st.gross_loss ?? 0), st.gross_loss ? 'down' : '')
    + kvRow('Loss terbesar', usd(st.max_loss ?? 0), st.max_loss ? 'down' : '')
    + kvRow('Profit factor · rata-rata', `${pf} · ${st.n ? `${st.avg_r >= 0 ? '+' : ''}${st.avg_r}R` : '–'}`)
    + kvRow('Risiko per trade', `${rk.riskPct ?? 1}% (≈${usd(eq * (rk.riskPct ?? 1) / 100)}) · RR 1:${rk.rr ?? 2}`)
    + ((tr.proposals ?? []).length ? kvRow('Usulan Jihan nunggu ACC', tr.proposals.map((x) => `#${x.id}`).join(', ')) : '')
    + sparkline(tr.curve);

  // posisi terbuka (floating dari harga terakhir, 1 lot = 100 oz) + riwayat
  const fl = (o) => (tr.price ? (tr.price - o.entry) * (o.side === 'buy' ? 1 : -1) * o.lot * 100 : null);
  const rows = [
    ...open.map((o) => `<li><b>${o.side.toUpperCase()} ${o.lot}</b> kebuka @ ${o.entry} · SL ${o.sl} · TP ${o.tp} · floating <b class="${tone(fl(o))}">${usd(fl(o), true)}</b></li>`),
    ...(tr.trades ?? []).map((x) => `<li><time>${fmtTs(x.close_ts)}</time><b>${x.side.toUpperCase()} ${x.lot}</b> ${x.entry} → ${x.exit} <b class="${tone(x.pnl)}">${usd(x.pnl, true)}</b>${x.r != null ? ` (${x.r >= 0 ? '+' : ''}${(+x.r).toFixed(1)}R)` : ''} · ${esc(x.reason_close)}</li>`),
  ];
  $('trd-trades').innerHTML = rows.length ? rows.join('') : '<li class="muted">Belum ada trade. Aryaputra baru masuk kalau semua syarat lolos.</li>';
  $('trd-list').innerHTML = (tr.signals ?? []).length
    ? tr.signals.map((x) => `<li><time>${fmtTs(x.ts)}</time><b>${esc(x.decision)}</b> ${esc(x.reason)}</li>`).join('')
    : '<li class="muted">Tim trading belum mulai analisa.</li>';
}

function renderInspector(id, info) {
  const a = AGENTS.find((x) => x.id === id);
  if (!a) { $('inspector').hidden = true; return; }
  $('inspector').hidden = false;
  $('insp-name').textContent = a.name;
  $('insp-title').textContent = a.title;
  $('insp-act').textContent = `${info?.emoji ?? ''} ${info?.label ?? ''}`;
  const BULAN = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
  const [bm, bd] = (BIRTHDAYS[id] ?? '').split('-').map(Number);
  const rel = relationsOn(dateOf(now())).filter((r) => r.a === id || r.b === id)
    .map((r) => `${STAGE_LABEL[r.stage]} sama ${AGENTS.find((x) => x.id === (r.a === id ? r.b : r.a))?.name ?? ''}`);
  $('insp-mood').innerHTML = [info?.mood ? `Mood: ${info.mood.emoji} ${esc(info.mood.label)}` : '', bm ? `🎂 Ultah ${bd} ${BULAN[bm - 1]}` : '', ...rel.map(esc)]
    .filter(Boolean).join('<br>');
  const tasks = (state?.today_tasks ?? []).filter((t) => t.agent_id === id);
  $('insp-tasks').innerHTML = tasks.length
    ? '<div class="muted">Tugas hari ini</div>' + tasks.map((t) => `<div><span>${esc(t.title)}</span><span class="muted">${t.status === 'done' ? '✅' : t.status === 'doing' ? '⚡' : '•'}</span></div>`).join('')
    : '<div class="muted">Belum ada tugas dari database hari ini.</div>';
}

const office3d = () => frame3d?.contentWindow?.zaa ?? null;   // kantor (jalan/walk.js) kalau sudah siap
function select(id) {
  selected = id;
  office3d()?.highlight(id);
  if (!id) $('inspector').hidden = true;
  tick();
}

// ---------- menu melayang + panel (tertutup = kantor kelihatan penuh; bisa dibuka langsung lewat #hash) ----------
const TABS = [...document.querySelectorAll('.tabs [data-tab]')];
function showTab(name) {
  const on = TABS.find((b) => b.dataset.tab === name);
  for (const b of TABS) b.setAttribute('aria-selected', String(b === on));
  for (const p of document.querySelectorAll('[data-panel]')) p.hidden = p.dataset.panel !== on?.dataset.tab;
  $('sheet').hidden = !on;
  document.body.classList.toggle('sheet-open', !!on);
  if (!on) return;
  $('sheet').dataset.tab = name;
  $('sheet-title').textContent = on.querySelector('span').textContent;
  $('sheet-body').scrollTop = 0;
  const bar = on.parentElement;   // HP: tab aktif digeser kelihatan
  bar.scrollLeft = on.offsetLeft - (bar.clientWidth - on.offsetWidth) / 2;
  if (name === 'aktivitas') for (const box of [$('chat'), $('chat-work')]) box.scrollTop = box.scrollHeight;
}
function openTab(name) {
  showTab(name);
  history.replaceState(null, '', name ? `#${name}` : location.pathname + location.search);
  if (!name) frame3d?.contentWindow?.focus();   // panel ditutup → WASD langsung jalan lagi
}
for (const b of TABS) b.addEventListener('click', () => openTab(b.getAttribute('aria-selected') === 'true' ? null : b.dataset.tab));
$('sheet-close').addEventListener('click', () => openTab(null));
addEventListener('hashchange', () => showTab(location.hash.slice(1)));
const closeTop = () => { if (!$('sheet').hidden) openTab(null); else if (selected) select(null); };
addEventListener('keydown', (e) => { if (e.key === 'Escape') closeTop(); });

// ---------- tampilan kantor: satu gedung (jalan/ di iframe), dilihat 3D (bisa dijalani) atau tampak atas ("2D").
// Pilihan diingat per browser
const store = (k, v) => { try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); } catch { /* storage diblokir */ } return null; };
let frame3d = null;
function setView(view) {
  document.body.dataset.view = view === '2d' ? '2d' : '3d';
  for (const b of document.querySelectorAll('button[data-view]')) b.setAttribute('aria-pressed', String(b.dataset.view === document.body.dataset.view));
  office3d()?.view(document.body.dataset.view);
}
for (const b of document.querySelectorAll('button[data-view]')) b.addEventListener('click', () => { setView(b.dataset.view); store('officeView', b.dataset.view); });
function loadOffice() {
  if (!document.createElement('canvas').getContext('webgl2')) {
    $('stage').innerHTML = '<p class="no3d">Browser ini nggak mendukung 3D (WebGL2), jadi kantornya nggak bisa digambar. Menu tetap bisa dipakai.</p>';
    return;
  }
  frame3d = document.createElement('iframe');
  frame3d.className = 'office3d';
  frame3d.title = 'Kantor Zaa';
  frame3d.src = `jalan/?embed=1&view=${document.body.dataset.view}`;
  $('stage').append(frame3d);
}
$('btn-rooms').addEventListener('click', () => { openTab(null); office3d()?.menu(); });
$('btn-full').hidden = !document.fullscreenEnabled;
$('btn-full').addEventListener('click', () => (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen()));
// kabar dari kantor (jalan/walk.js)
addEventListener('message', (e) => {
  if (e.origin !== location.origin || !frame3d || e.source !== frame3d.contentWindow) return;
  const { zaa, id } = e.data ?? {};
  if (zaa === 'ready') {
    $('btn-rooms').disabled = false;
    office3d().view(document.body.dataset.view);
    synced = false;
    tick();
    if ($('sheet').hidden) frame3d.contentWindow.focus();
  } else if (zaa === 'select') select(id);
  else if (zaa === 'esc') closeTop();
});

// ---------- event ----------
$('team-list').addEventListener('click', (e) => {
  const li = e.target.closest('.member');
  if (!li) return;
  const { id } = li.dataset;
  openTab(null);
  office3d()?.visit(id);
  select(id);
});
$('insp-close').addEventListener('click', () => select(null));
$('sim-toggle').addEventListener('change', (e) => {
  document.body.classList.toggle('simming', e.target.checked);
  $('sim-day').disabled = $('sim-time').disabled = !e.target.checked;
  $('sim-play').disabled = !e.target.checked;
  if (e.target.checked) { const t = wita(new Date()); $('sim-day').value = String(t.dow); $('sim-time').value = Math.floor(t.minutes); }
  else stopPlay();
  updateSimOut();
  tick();
});
// ▶ putar waktu simulasi: 1 detik nyata = 1 menit kantor
let playTimer = null;
const stopPlay = () => { clearInterval(playTimer); playTimer = null; $('sim-play').textContent = '▶'; };
$('sim-play').addEventListener('click', () => {
  if (playTimer) return stopPlay();
  $('sim-play').textContent = '⏸';
  playTimer = setInterval(() => {
    const r = $('sim-time');
    r.value = (+r.value + 1) % 1440;
    updateSimOut(); tick();
  }, 1000);
});
const updateSimOut = () => { const m = +$('sim-time').value; $('sim-out').textContent = `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`; };
$('sim-time').addEventListener('input', () => { updateSimOut(); tick(); });
$('sim-day').addEventListener('change', () => tick());

// ---------- start ----------
// kamus skill diisi sekali saja (daftar Tim di-render ulang tiap detik, ini jangan biar tetap kebuka)
$('skill-guide').innerHTML = skillGuideHtml(Object.fromEntries(AGENTS.map((a) => [a.id, a.name])));
setInterval(tick, 1000);
setInterval(loadState, 60_000);
loadState();

showTab(location.hash.slice(1));
setView(store('officeView') ?? '3d');
loadOffice();
tick();
