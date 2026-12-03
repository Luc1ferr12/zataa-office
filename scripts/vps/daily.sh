#!/usr/bin/env bash
# Sesi kerja harian kantor Zaa (cron 07:00 WITA) — pengganti scheduled task Claude Desktop di laptop.
set -u
cd "$(dirname "$0")/../.."
mkdir -p logs
export PATH="$HOME/.local/bin:$PATH" TZ=Asia/Makassar
LOG="logs/daily-$(date +%F).log"
git pull -q --rebase --autostash >>"$LOG" 2>&1

PROMPT='Kamu menjalankan sesi kerja PAGI Zaa Office di folder ini (cron 07:00 WITA).

Baca lalu ikuti PERSIS file SOP office/daily.md: (1) sesi riset About Esports "pagi" (berita hangat → idea add sesi=pagi → idea pick → approval.mjs ideas, lalu STOP sampai Owner approve; TIDAK ADA plan mingguan lagi), (3C) cek Zaa Clips, (3U) usulan pertumbuhan manajer Shorts (hanya brand yang growth.mjs status-nya perlu_usulan), (3Y) Shorts 4 divisi (Cowo Bingung, Marvel Talk, Zaa Story, Zaa History) — video WAJIB film lemo-opuscar pakai skill lemo-opuscar sesuai office/film.md (library ~/lemo-opuscar, mulai dari films/_contoh), baca blok belajar di office.mjs brief, (4) evaluasi Minggu, (5) penutup. Sesi riset siang/sore/malam dijalankan cron lain (scripts/vps/esports-sesi.sh). Patuhi CLAUDE.md (hemat token & aturan konten). Kerjakan mandiri tanpa menunggu konfirmasi, dan akhiri dengan ringkasan singkat untuk Owner.'

# Divisi yang dijeda Owner dari web (tombol ⏸ di tab Ringkasan) → dilewati sesi ini
PAUSED="$(node scripts/owner-ctl.mjs paused 2>/dev/null)"
if [ -n "$PAUSED" ]; then PROMPT="$PROMPT

DIJEDA OWNER (lewati total, jangan riset/bikin konten/ide untuk divisi ini): $PAUSED."; fi
echo "=== $(date) mulai${PAUSED:+ (dijeda: $PAUSED)}" >>"$LOG"
# 23 Nov 2026: 4 film lemo-opuscar per hari -> batas 3,5 jam; skill lemo-opuscar + library di luar repo (--add-dir)
# 27 Nov 2026: +30 menit untuk usulan manajer hari Senin (office/daily.md 3U)
timeout 240m claude -p --permission-mode acceptEdits --add-dir "$HOME/lemo-opuscar" \
  --allowedTools 'Bash(node:*)' 'Bash(git:*)' Read Edit Write Glob Grep WebSearch WebFetch Skill \
  <<<"$PROMPT" >>"$LOG" 2>&1
CODE=$?
echo "=== $(date) selesai (kode $CODE)" >>"$LOG"

# Sesi gagal = plan/konten hari itu nggak dibuat, sementara laporan otomatis tetap jalan → Owner harus tahu.
if [ "$CODE" -ne 0 ]; then
  ALERT_MSG="⚠️ Bos, sesi kerja pagi GAGAL (kode $CODE), jadi plan/konten hari ini belum dibuat. Kalau log-nya bilang OAuth expired: login ulang Claude di VPS, lalu jalankan scripts/vps/daily.sh. Log: $LOG
$(tail -n 2 "$LOG" | head -n 1 | cut -c1-200)" \
  node --input-type=module -e "
const { sayAs } = await import('./scripts/approval.mjs');
await sayAs('dir', process.env.ALERT_MSG);
process.exit(0);
" >>"$LOG" 2>&1
fi

find logs -name 'daily-*.log' -mtime +14 -delete
