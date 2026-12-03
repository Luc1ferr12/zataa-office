// Tab ⚡ Ringkasan, bagian "kontrol" (3 Des 2026): Alarm · Target & laju · Video 7 hari · Biaya & kuota.
// Sumber: state.json (week_contents + control dari scripts/control.mjs), socials.json + trend.json (laju subs/views),
// health.json (layanan), progress.json (antrean render), costs.json (ElevenLabs + limit Claude, scripts/control.mjs).
// controlModel() = hitungan murni; *Html() = tampilan.
import { change } from './trend.js';

const H = 3600_000, DAY = 24 * H;
export const DIVS = [ // key, nama, warna (sama dengan KPI_DIV main.js), akun YouTube, channel konten, kuota/minggu
  ['esports', 'About Esports', '#3f8ce0', 'esports_youtube', '', null],
  ['history', 'Zaa History', '#d9682c', 'youtube', 'youtube', 7],
  ['story', 'Zaa Story', '#2fa87a', 'story_youtube', 'story', 7],
  ['marvel', 'Marvel Talk', '#c8900e', 'marvel_youtube', 'marvel', 7],
  ['cowo', 'Cowo Bingung', '#9a83ec', 'cowo_youtube', 'cowo', 7],
];
export const SUB_GOAL = 500;
const witaDay = (t) => new Date(t + 8 * H).toISOString().slice(0, 10);
const utc = (ts) => (ts ? Date.parse(/[zZ]|[+-]\d\d:?\d\d$/.test(ts) ? ts : `${ts.replace(' ', 'T')}Z`) : null);
const RANK = { posted: 6, uploaded: 6, uploading: 5, approved: 4, scheduled: 4, pending_approval: 3, revision: 2, draft: 1 };

// status konten hari ini satu divisi → { cls, text }
function todayOf(items) {
  if (!items.length) return { cls: 'bad', text: 'Belum ada' };
  const best = [...items].sort((a, b) => (RANK[b.status] ?? 0) - (RANK[a.status] ?? 0))[0];
  const n = items.filter((c) => ['posted', 'uploaded'].includes(c.status)).length;
  switch (best.status) {
    case 'posted': case 'uploaded': return { cls: 'ok', text: n > 1 ? `${n} tayang` : 'Tayang' };
    case 'uploading': return { cls: 'ok', text: 'Lagi upload' };
    case 'approved': case 'scheduled': return { cls: 'ok', text: 'Di-✅, nunggu jam tayang' };
    case 'pending_approval': return { cls: 'warn', text: 'Nunggu ✅ Bos' };
    case 'revision': return { cls: 'warn', text: 'Revisi' };
    case 'upload_failed': case 'publish_failed': case 'failed': return { cls: 'bad', text: 'Upload gagal' };
    default: return { cls: 'warn', text: 'Lagi dikerjain' };
  }
}

export function controlModel({ state, socials, trend, health, progress, costs, ctl: live = null }, now = Date.now()) {
  const ctl = live ?? state?.control?.ctl ?? null; // setelan Owner (owner-ctl.mjs): jeda + kuota
  const today = state?.today ?? witaDay(now);
  const contents = state?.week_contents ?? [];
  const weekDay = state?.week_start ? Math.min(7, Math.max(1, Math.round((Date.parse(today) - Date.parse(state.week_start)) / DAY) + 1)) : null;

  // ---------- 1. target & laju per divisi
  const targets = DIVS.map(([key, name, color, acct, channel, quota0]) => {
    const quota = quota0 && (ctl?.quota?.[key] ?? quota0);
    const paused = !!ctl?.pause?.[key];
    const mine = contents.filter((c) => (c.channel ?? '') === channel && (channel || c.format !== 'shorts'));
    const posted = mine.filter((c) => ['posted', 'uploaded'].includes(c.status)).length;
    const p = socials?.[acct];
    const subs = p && !p.error ? p.subscribers ?? null : null;
    const sd = change(trend, socials, [acct], 'a'), vd = change(trend, socials, [acct], 'v');
    const perDay = sd && sd.days ? sd.diff / sd.days : null;
    const left = subs == null ? null : SUB_GOAL - subs;
    const eta = left == null ? null : left <= 0 ? 0 : perDay > 0 ? Math.ceil(left / perDay) : Infinity;
    return {
      key, name, color, quota, quotaDefault: ctl?.quotaDefault?.[key] ?? quota0, posted, weekDay, paused, canCtl: !!ctl,
      // telat kuota = tayang < (hari ke-N − 1); hari ini belum tentu sudah jam tayang
      // target berjalan = kuota dibagi rata ke 7 hari; ketinggalan >1 video = kuning, >2 = merah
      quotaCls: !quota || !weekDay || paused ? '' : posted >= Math.floor((quota * weekDay) / 7) - 1 ? 'ok' : posted >= Math.floor((quota * weekDay) / 7) - 2 ? 'warn' : 'bad',
      today: todayOf(mine.filter((c) => c.day === today)),
      subs, perDay, eta, etaDate: eta && Number.isFinite(eta) ? witaDay(now + eta * DAY) : null,
      // sub per 1.000 views 7 hari (views < 300 = belum bermakna)
      per1k: sd && vd && vd.diff >= 300 ? (sd.diff / vd.diff) * 1000 : null, viewsWeek: vd ? Math.round((vd.diff * 7) / vd.days) : null,
    };
  });

  // ---------- 2. video 7 hari terakhir
  const videos = [...(state?.control?.videos ?? [])].sort((a, b) => Date.parse(b.posted_at) - Date.parse(a.posted_at))
    .map((v) => ({ ...v, ageH: Math.max(0, Math.round((now - Date.parse(v.posted_at)) / H)) }));

  // ---------- 3. alarm (paling parah di atas)
  const alarms = [...(state?.control?.alarms ?? [])];
  const ago = (t) => { const m = Math.round((now - t) / 60000); return m < 60 ? `${m} menit` : m < 2880 ? `${Math.round(m / 60)} jam` : `${Math.round(m / 1440)} hari`; };
  const stAt = Date.parse(state?.generated_at ?? '');
  if (stAt && now - stAt > 40 * 60000) alarms.push({ level: 'bad', text: `Data kantor belum update ${ago(stAt)} (VPS/watcher mati?)` });
  const soAt = Date.parse(socials?.generated_at ?? '');
  if (soAt && now - soAt > 6 * H) alarms.push({ level: 'warn', text: `Angka sosmed terakhir ketarik ${ago(soAt)} lalu` });
  for (const [k, s] of Object.entries(socials ?? {})) if (s && typeof s === 'object' && s.error && DIVS.some((d) => k.startsWith(d[0]) || k === d[3])) alarms.push({ level: 'warn', text: `Akun ${k} gagal ditarik: ${String(s.error).slice(0, 80)}` });
  for (const s of Object.values(health?.services ?? {})) if (s.state === 'error') alarms.push({ level: 'bad', text: `${s.name}: ${s.msg || 'error'}` });
  const qGagal = (progress?.queue ?? []).filter((q) => q.state === 'gagal').length;
  if (qGagal && !alarms.some((a) => /render gagal/.test(a.text))) alarms.push({ level: 'bad', text: `${qGagal} video render gagal di laptop` });
  const late = (progress?.queue ?? []).filter((q) => q.state === 'render' && q.late);
  if (late.length) alarms.push({ level: 'warn', text: `Render lewat perkiraan: ${late.map((q) => q.title).join(', ').slice(0, 90)}` });
  for (const t of targets) if (t.paused) alarms.push({ level: 'info', key: t.key, text: `${t.name} lagi dijeda (nggak bikin konten baru)`, resume: t.key });
  for (const t of targets) if (t.quotaCls === 'bad') alarms.push({ level: 'warn', key: t.key, text: `${t.name}: baru ${t.posted}/${t.quota} tayang di hari ke-${t.weekDay}` });
  const el = costs?.eleven;
  if (el && !el.error && el.pct_left < 15) alarms.push({ level: el.pct_left < 5 ? 'bad' : 'warn', text: `ElevenLabs sisa ${el.pct_left}% (${el.left.toLocaleString('id-ID')} karakter), reset ${el.reset}` });
  for (const c of Array.isArray(costs?.claude) ? costs.claude : []) if (c.pct >= 85) alarms.push({ level: c.pct >= 95 ? 'bad' : 'warn', text: `Claude ${c.label.toLowerCase()} ${c.pct}%` });
  const LV = { bad: 0, warn: 1, info: 2 };
  alarms.sort((a, b) => (LV[a.level] ?? 1) - (LV[b.level] ?? 1));

  // ---------- 4. biaya & kuota
  let eleven = null;
  if (el && !el.error) {
    // perkiraan habis: laju pakai sejak reset terakhir (±30 hari sebelum tanggal reset)
    const resetAt = Date.parse(`${el.reset}T00:00:00Z`), startAt = resetAt - 30 * DAY;
    const days = Math.max(1, (now - startAt) / DAY), rate = el.used / days;
    const runOut = rate > 0 ? now + (el.left / rate) * DAY : null;
    eleven = { ...el, rate: Math.round(rate), runOut: runOut && runOut < resetAt ? witaDay(runOut) : null };
  }
  const q = progress?.queue ?? [];
  const render = { antre: q.filter((x) => x.state === 'antre').length, jalan: q.find((x) => x.state === 'render') ?? null, gagal: qGagal, lastEta: q.filter((x) => x.etaAt).map((x) => x.etaAt).sort().at(-1) ?? null };
  return { today, targets, videos, alarms, costs: { at: costs?.at ?? null, eleven, elevenError: el?.error ?? null, claude: Array.isArray(costs?.claude) ? costs.claude : null, render } };
}

// ---------- tampilan
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const num = (n, d = 0) => (n == null ? '—' : Number(n).toLocaleString('id-ID', { maximumFractionDigits: d }));
const compact = (n) => (n == null ? '—' : n >= 10000 ? new Intl.NumberFormat('id-ID', { notation: 'compact', maximumFractionDigits: 1 }).format(n) : num(n));
const BULAN = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
const tgl = (d) => (d ? `${+d.slice(8, 10)} ${BULAN[+d.slice(5, 7) - 1]}` : '—');
const jam = (iso) => (iso ? new Date(iso).toLocaleTimeString('id-ID', { timeZone: 'Asia/Makassar', hour: '2-digit', minute: '2-digit' }) : '—');
const umur = (h) => (h < 1 ? 'baru' : h < 48 ? `${h} jam` : `${Math.round(h / 24)} hari`);
const NAME = Object.fromEntries(DIVS.map(([k, n, c]) => [k, { n, c }]));

export function alarmsHtml(m) {
  if (!m) return '';
  const real = m.alarms.filter((a) => a.level !== 'info');
  if (!m.alarms.length) return '<div class="ctl-calm"><b>✓ Aman</b> Nggak ada yang macet, telat, atau gagal.</div>';
  const bad = real.filter((a) => a.level === 'bad').length;
  return `<div class="ctl-alarms${bad ? ' bad' : ''}${real.length ? '' : ' info'}" role="status">
    <h2>${bad ? '⛔' : real.length ? '⚠️' : '⏸️'} ${real.length ? `${real.length} hal butuh perhatian` : 'Ada divisi yang dijeda'}</h2>
    <ul>${m.alarms.map((a) => `<li class="${a.level}">${a.key && NAME[a.key] ? `<i style="background:${NAME[a.key].c}"></i>` : '<i></i>'}<span>${esc(a.text)}</span>${a.link ? ` <a href="${a.link}">buka →</a>` : ''}${a.retry ? ` <button type="button" class="ctl-btn" data-ctl="retry" data-id="${a.retry}">🔄 Coba lagi</button>` : ''}${a.resume ? ` <button type="button" class="ctl-btn" data-ctl="resume" data-key="${a.resume}">▶ Lanjutkan</button>` : ''}</li>`).join('')}</ul>
  </div>`;
}

export function targetsHtml(m) {
  if (!m) return '';
  const rows = m.targets.map((t) => {
    const step = (d, label) => `<button type="button" class="ctl-step" data-ctl="quota" data-key="${t.key}" data-value="${t.quota + d}" aria-label="${label} kuota ${esc(t.name)}"${t.quota + d < 1 || t.quota + d > 7 ? ' disabled' : ''}>${d < 0 ? '−' : '+'}</button>`;
    const quota = t.quota ? `<span class="ctl-q">${t.canCtl ? step(-1, 'Kurangi') : ''}<b class="${t.quotaCls}">${t.posted}/${t.quota}</b>${t.canCtl ? step(1, 'Tambah') : ''}</span><small>hari ke-${t.weekDay ?? '—'}${t.quota !== t.quotaDefault ? ` · default ${t.quotaDefault}` : ''}</small>` : `<b>${t.posted}</b><small>tayang, tanpa kuota</small>`;
    const ctlBtn = t.paused ? `<button type="button" class="ctl-btn on" data-ctl="resume" data-key="${t.key}">▶ Lanjutkan</button>` : `<button type="button" class="ctl-btn" data-ctl="pause" data-key="${t.key}">⏸ Jeda</button>`;
    const eta = t.key === 'esports' ? '<small>bukan target Shorts</small>'
      : t.subs == null ? '—'
      : t.eta === 0 ? '<b class="ok">Tercapai</b>'
      : t.eta === Infinity ? `<b class="bad">Mandek</b><small>subs 7 hari ±0</small>`
      : `<b class="${t.eta > 365 ? 'bad' : t.eta > 90 ? 'warn' : 'ok'}">±${num(t.eta)} hari</b><small>${tgl(t.etaDate)}${t.etaDate.slice(0, 4) !== m.today.slice(0, 4) ? ` ${t.etaDate.slice(0, 4)}` : ''} · ${num(t.perDay, 1)}/hari</small>`;
    const p1k = t.per1k == null ? '<b>—</b><small>views 7 hari kurang</small>' : `<b class="${t.per1k >= 1 ? 'ok' : t.per1k >= 0.5 ? 'warn' : 'bad'}">${num(t.per1k, 2)}</b><small>${compact(t.viewsWeek)} views/minggu</small>`;
    return `<tr><th scope="row"><i style="background:${t.color}"></i>${esc(t.name)}</th>
      <td>${quota}</td><td>${t.paused ? '<span class="ctl-pill">⏸ Dijeda</span>' : `<span class="ctl-pill ${t.today.cls}">${esc(t.today.text)}</span>`}</td>
      <td><b>${num(t.subs)}</b><small>/${SUB_GOAL}</small></td><td>${eta}</td><td>${p1k}</td><td>${ctlBtn}</td></tr>`;
  }).join('');
  return `<div class="card ctl-target">
    <div class="card-head"><h2>Target &amp; laju</h2><span class="muted">minggu ini · laju = rata-rata 7 hari</span></div>
    <div class="ctl-scroll"><table class="ctl-table">
      <thead><tr><th scope="col">Divisi</th><th scope="col">Tayang minggu ini</th><th scope="col">Hari ini</th><th scope="col">Subs YouTube</th><th scope="col">Sampai ${SUB_GOAL} subs</th><th scope="col">Subs per 1.000 views</th><th scope="col">Kontrol</th></tr></thead>
      <tbody>${rows}</tbody>
    </table></div>
    <p class="muted ctl-note">Subs per 1.000 views: ≥1 sehat, &lt;0,5 = ditonton tapi nggak di-follow (cek CTA, judul, identitas channel). ⏸ Jeda = tim nggak bikin konten/ide baru (yang udah di-✅ tetap tayang). − / + = kuota Shorts per minggu (1–7, maks 1/hari). Tombol butuh kunci yang sama dengan tab ✅ Approval.</p>
  </div>`;
}

export function videosHtml(m, div = 'all') {
  if (!m) return '';
  const list = m.videos.filter((v) => div === 'all' || v.key === div);
  const chips = [['all', 'Semua'], ...DIVS.map(([k, n]) => [k, n])].map(([k, n]) => `<button type="button" data-vdiv="${k}" aria-pressed="${k === div}">${esc(n)}</button>`).join('');
  const flag = (v) => (v.flag === 'hot' ? `<span class="ctl-pill ok" title="views 24 jam ${num(v.v24)} vs median ${num(v.median)}">🔥 ×${num(v.v24 / v.median, 1)}</span>`
    : v.flag === 'flop' ? `<span class="ctl-pill bad" title="views 24 jam ${num(v.v24)} vs median ${num(v.median)}">💀 ×${num(v.v24 / v.median, 1)}</span>`
    : v.median && v.v24 != null ? `<small>×${num(v.v24 / v.median, 1)}</small>` : '<small>—</small>');
  const rows = list.map((v) => `<tr>
    <th scope="row"><i style="background:${NAME[v.key]?.c ?? 'var(--muted)'}"></i>${v.url ? `<a href="${esc(v.url)}" target="_blank" rel="noopener">${esc(v.title)}</a>` : esc(v.title)}<small>${esc(NAME[v.key]?.n ?? v.key)} · ${umur(v.ageH)}</small></th>
    <td>${compact(v.yt)}</td><td>${compact(v.tt)}</td><td>${v.likeRate == null ? '—' : `${num(v.likeRate, 1)}%`}</td><td>${v.apv == null ? '—' : `${num(v.apv)}%`}</td><td>${flag(v)}</td></tr>`).join('');
  return `<div class="card ctl-videos">
    <div class="card-head"><h2>Video 7 hari terakhir</h2><div class="seg" role="group" aria-label="Filter divisi">${chips}</div></div>
    ${list.length ? `<div class="ctl-scroll"><table class="ctl-table">
      <thead><tr><th scope="col">Video</th><th scope="col">YouTube</th><th scope="col">TikTok</th><th scope="col">Like</th><th scope="col">Ditonton</th><th scope="col">vs biasanya</th></tr></thead>
      <tbody>${rows}</tbody></table></div>` : '<p class="muted">Belum ada video tayang 7 hari terakhir (atau datanya belum ketarik).</p>'}
    <p class="muted ctl-note">vs biasanya = views umur 24 jam dibanding median divisinya (30 hari). 🔥 ≥1,5× · 💀 ≤0,5×. Ditonton = rata-rata % durasi (YouTube).</p>
  </div>`;
}

export function costsHtml(m) {
  if (!m) return '';
  const c = m.costs, e = c.eleven;
  const bar = (pct, cls) => `<div class="ctl-bar"><u class="${cls}" style="width:${Math.max(0, Math.min(100, pct))}%"></u></div>`;
  const BR = { cowo: 'Cowo Bingung', story: 'Zaa Story', marvel: 'Marvel Talk' };
  const u = e?.usage && !e.usage.error ? e.usage : null;
  const parts = u ? [...Object.entries(u.byBrand).map(([k, n]) => ({ n: BR[k] ?? k, c: NAME[k]?.c ?? 'var(--muted)', v: n })), ...(u.other ? [{ n: 'Lainnya (tes)', c: 'var(--muted)', v: u.other }] : [])].sort((a, b) => b.v - a.v) : [];
  const sum = parts.reduce((a, x) => a + x.v, 0) || 1;
  const split = u ? `<div class="ctl-split" role="img" aria-label="Pemakaian ElevenLabs per divisi: ${parts.map((x) => `${x.n} ${num(x.v)}`).join(', ')}">${parts.map((x) => `<u style="width:${(x.v / sum) * 100}%;background:${x.c}"></u>`).join('')}</div>
    <ul class="ctl-split-leg">${parts.map((x) => `<li><i style="background:${x.c}"></i><span>${esc(x.n)}</span><b>${num(x.v)}</b><small>${num((x.v / sum) * 100)}%</small></li>`).join('')}</ul>
    <small>Dipakai sejak ${tgl(u.from)} per divisi · History & About Esports pakai VoxCPM (gratis)</small>`
    : e?.usage?.error ? `<small>Rincian per divisi gagal dicek: ${esc(e.usage.error)}</small>` : '';
  const eleven = e ? `<li class="wide"><b>ElevenLabs</b><span>${num(e.left)} / ${num(e.limit)} karakter sisa · reset ${tgl(e.reset)}</span>${bar(e.pct_left, e.pct_left < 15 ? 'bad' : e.pct_left < 35 ? 'warn' : 'ok')}<small>${e.runOut ? `⚠️ laju ${num(e.rate)}/hari → habis ±${tgl(e.runOut)}, sebelum reset` : `laju ${num(e.rate)}/hari, cukup sampai reset`}</small>${split}</li>`
    : `<li><b>ElevenLabs</b><span>${c.elevenError ? `gagal dicek: ${esc(c.elevenError)}` : 'belum ada data'}</span></li>`;
  const claude = c.claude?.length ? c.claude.map((x) => `<li><b>Claude · ${esc(x.label)}</b><span>${x.pct}% terpakai · reset ${x.resetsAt ? `${tgl(new Date(Date.parse(x.resetsAt) + 8 * H).toISOString().slice(0, 10))} ${jam(x.resetsAt)}` : '—'}</span>${bar(x.pct, x.pct >= 95 ? 'bad' : x.pct >= 80 ? 'warn' : 'ok')}</li>`).join('')
    : '<li><b>Claude</b><span>belum ada data (token login VPS belum kebaca)</span></li>';
  const r = c.render;
  const render = `<li><b>Render laptop</b><span>${r.jalan ? `lagi render: ${esc(r.jalan.title)} (selesai ±${jam(r.jalan.etaAt)})` : 'nggak ada yang dirender'} · ${r.antre} antre${r.gagal ? ` · <b class="bad">${r.gagal} gagal</b>` : ''}${r.lastEta ? ` · semua beres ±${jam(r.lastEta)}` : ''}</span></li>`;
  return `<div class="card ctl-costs">
    <div class="card-head"><h2>Biaya &amp; kuota</h2><span class="muted">${c.at ? `dicek ${jam(c.at)} WITA` : ''}</span></div>
    <ul class="ctl-cost">${eleven}${claude}${render}</ul>
  </div>`;
}

// ---------- tombol kontrol → POST /api/control (scripts/web-api.mjs). Kunci & alamat server sama dengan tab ✅ Approval (approve.js).
const ls = (k) => { try { return localStorage.getItem(k); } catch { return null; } };
async function apiBase() {
  if (['localhost', '127.0.0.1'].includes(location.hostname) && ls('ap-api')) return ls('ap-api');
  const r = await fetch(`data/api.json?t=${Date.now()}`, { cache: 'no-store' }).catch(() => null);
  return r?.ok ? (await r.json()).url ?? null : null;
}
// path + body → { ok, text, ctl } atau lempar Error berisi pesan buat Owner
export async function ctlCall(path, body) {
  const token = ls('ap-token');
  if (!token) throw new Error('Masukkan kunci dulu di tab ✅ Approval (sekali aja, tersimpan di browser ini).');
  const base = await apiBase();
  if (!base) throw new Error('Server kantor belum kejangkau (tunnel VPS mati?). Coba lagi bentar, atau lewat Telegram.');
  const r = await fetch(`${base}${path}`, { method: body ? 'POST' : 'GET', headers: { Authorization: `Bearer ${token}`, ...(body ? { 'Content-Type': 'application/json' } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) })
    .catch(() => { throw new Error('Server kantor nggak kejangkau. Coba lagi bentar.'); });
  const j = r.headers.get('content-type')?.includes('json') ? await r.json() : null;
  if (r.status === 401) throw new Error('Kunci salah. Masukkan lagi di tab ✅ Approval.');
  if (!r.ok) throw new Error(j?.error ?? `server ${r.status}`);
  return j;
}
// konfirmasi sebelum aksi yang ngubah kerja tim
export function confirmText(b, m) {
  const t = m?.targets.find((x) => x.key === b.dataset.key);
  const n = t?.name ?? b.dataset.key;
  if (b.dataset.ctl === 'pause') return `Jeda ${n}? Tim nggak bikin konten/ide baru sampai dilanjut. Yang udah di-✅ tetap tayang.`;
  if (b.dataset.ctl === 'resume') return `Lanjutkan ${n}? Tim mulai kerja lagi di sesi berikutnya.`;
  if (b.dataset.ctl === 'quota') return `Ubah kuota ${n} jadi ${b.dataset.value} Shorts/minggu?`;
  if (b.dataset.ctl === 'retry') return 'Suruh tim coba bikin pengganti ini lagi?';
  return null;
}
