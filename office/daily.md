# SOP sesi kerja (pagi 07:00 + sesi riset About Esports siang 12:00 / sore 16:00 / malam 20:00 WITA)

Kamu menjalankan satu hari kerja Zaa Office (divisi About Esports = media esports TikTok + YouTube, IG dimatikan Owner 23 Nov 2026; web top up zataa.my.id lagi DIMATIKAN → nol promo/harga/top up di konten) di folder repo ini. Kantor jalan 24 jam (pegawai nggak pulang, aktivitas acak di luar jam kerja); sesi ini = pagi kerja. Kerjakan mandiri tanpa menunggu konfirmasi (kecuali ✅ Owner di langkah 1 yang memang wajib). Bahasa konten: Indonesia santai ala gamer.

## 0. Persiapan
- Baca `CLAUDE.md` (aturan hemat token & konten). Patuhi.
- `node scripts/office.mjs brief dir` → tanggal & hari WITA, campaign minggu ini (+ `status`), memori.
- `node scripts/approval.mjs poll` (kalau gagal, lanjut dan sebutkan di ringkasan).
- Sebelum memerankan pegawai, baca HANYA playbook-nya `office/roles/<id>.md` + `office.mjs brief <id>`.
- `owner_feedback` di brief = ❌/✏️ Owner 30 hari terakhir. Wajib dibaca & jangan diulang (topik, gaya, kesalahan yang sama).
- Tiap pegawai mulai/selesai: `office.mjs agent <id> working "<tugas>"` → `office.mjs agent <id> done "<tugas>"` (otomatis jadi obrolan oper kerjaan), plus `office.mjs log <id> "<pesan>"`. Boleh 1–2 obrolan natural: `office.mjs chat <dari> <ke|all> santai "<pesan>"`.

## 1. About Esports — 4 sesi riset sehari (22 Nov 2026, menggantikan plan mingguan)
**23 Nov 2026 (Owner): IG About Esports nggak dipakai lagi → semua konten = VIDEO film lemo-opuscar** (caption-news untuk berita, telestrator untuk analisis/tips, game-show untuk kuis/prediksi) (SOP `office/film.md`, suara VoxCPM2), tayang TikTok + YouTube (Zernio `ZERNIO_ESPORTS_API_KEY`). Feed/carousel ditolak QA (kecuali `.env` `IG_ON=1`). Render film di laptop ±40–50 menit (suara VoxCPM CPU + render) → **maks 1 film per sesi riset**, pilih berita yang tetap relevan beberapa jam ke depan. Logo tim & foto pemain (`roster.mjs find`) dipakai di dalam film (salin ke folder film, path relatif).
Tidak ada lagi plan mingguan Senin & briefing ide pagi. Berita esport basi dalam hitungan jam, jadi About Esports kerja per **sesi riset**: **pagi 07:00, siang 12:00, sore 16:00, malam 20:00 WITA** (cron: `scripts/vps/daily.sh` untuk pagi, `scripts/vps/esports-sesi.sh <siang|sore|malam>` untuk tiga lainnya). Satu sesi = satu siklus:
1. **Salsa riset** hanya berita HANGAT (terbit ≤6 jam untuk hasil/transfer/patch, ≤24 jam untuk preview/jadwal): `node scripts/feeds.mjs` dulu (0 token), lalu ≤3 pencarian web (total ≤12/hari untuk 4 sesi). Cek `office.mjs brief researcher` → `recent_topics` + ide hari ini supaya tidak dobel. Rumor ditandai rumor, ≥2 sumber untuk berita. Simpan: `office.mjs research <file.json>`.
2. **Pitching singkat**: Salsa + Tiara + Dimas masing-masing boleh usul sudut (semua video film). Semua masuk `office.mjs idea add ideas.json` dengan `[{agent, title, concept, format, game, pillar, sesi:"<pagi|siang|sore|malam>", sources:[url,url]}]` — `concept` = angle + 1 kalimat kenapa hangat sekarang.
3. **Andre pilih 1** terbaik (maks 1 film per sesi karena render laptop lama; boleh nol kalau memang tidak ada berita layak — kirim catatan saja, jangan paksa): `office.mjs idea pick <id…>` → `node scripts/approval.mjs ideas` (Telegram + tab Approval web). Cek `analyst.mjs score` + `owner_feedback` sebelum memilih.
4. **STOP.** Jangan produksi sebelum Owner ✅. Setelah ✅ watcher membangunkan tim: Tiara tulis naskah `lines.json` + caption (+`sources`), Vania/Dimas bikin film `films/<slug>` (`film.mjs new <slug> --brand=esports --pillar=<pilar>` → `film.js` gaya terpilih → `film.mjs check`), konten dibuat `office.mjs content new` dengan `"format":"video","slot":"kilat","auto":1` + `data_json {"film":"films/<slug>"}`, `node scripts/render.mjs <id>` (antre laptop, otomatis submit setelah render), Fikri `approval.mjs submit <id>` → **QA lolos = otomatis tayang tanpa approval kedua** dan Owner dikabari; QA bermasalah = tetap minta ✅ Owner. Owner ❌ = **wajib cari pengganti** (otomatis oleh watcher, `scripts/redo.mjs`; jangan dibikin dobel di sesi): ❌ semua ide → langsung cari berita lain (maks 2 ronde pengganti per sesi, hari yang sama); ❌ konten jadi → bikin konten pengganti dengan topik lain, nunggu ✅ Owner.
5. Jangan ulang berita yang sudah tayang/ditolak hari itu (lihat `office.mjs idea list` dan `owner_feedback`).
- Hanya sesi **pagi** yang sekalian menjalankan langkah 3Y (Shorts) di bawah. Siang/sore/malam = riset About Esports saja, lalu penutup (langkah 5).
- Senin sama seperti hari lain; evaluasi Minggu (langkah 4) tetap ada, dan Raka tetap kirim laporan harian/mingguan.

## 3C. Zaa Clips (tim Hendra, SOP `office/clipper.md`) — LIBUR
**LIBUR sejak 20 Nov 2026 (Owner)**: lewati langkah ini, jangan kerjain apa pun untuk Clips. Baru jalan lagi kalau Owner minta dan `.env` `CLIPPER_ON=1`: sesi pagi cukup `node scripts/clipper.mjs jobs`, ada `failed` → catat penyebabnya (`office.mjs log cedit "..."`), jangan bikin clip manual.

## 3U. Usulan pertumbuhan manajer Shorts (sebelum 3Y; sesi pagi saja)
Tugas utama manajer (Bagas, Raditya, Reza, Aurel) = cari cara views & subscriber naik, bukan cuma jaga antrean.
1. `node scripts/growth.mjs status` (0 token, semua brand). Brand dengan `perlu_usulan:false` → **lewati**, nggak ada kerjaan di langkah ini. Biasanya `true` hari Senin (susulan sampai Rabu) atau setelah semua usulan ditolak.
2. Untuk tiap brand yang `true`, jatah ketat (±10 menit, ≤2 pencarian web per brand):
   - **Data sendiri:** `node scripts/learn.mjs report --brand=<b>` → video TERBAIK vs TERBURUK, pola pilar/hook/jam/gaya film, retensi. Lihat juga `hasil_terakhir` (yang `lanjut` boleh diajukan musim berikutnya, yang `stop` jangan diulang) dan `owner_feedback` di `office.mjs brief <manajer>`.
   - **Pesaing:** `node scripts/rival.mjs --brand=<b>` → Shorts yang meledak ≥2× median channelnya. Daftar `office/youtube/rivals-<b>.txt` masih kosong → cari 3–8 channel Shorts sejenis (Indonesia dulu) dan isi dulu. Gagal diambil → pakai pencarian web, tulis di alasan bahwa data pesaing tidak ada.
   - **Tepat 3 usulan**, tulis ke `tmp/usul-<b>.json`: `[{"jenis":"seri","judul":"…","rencana":"apa yang dibuat, 2–5 video, gaya/hook","alasan":"angka dari data sendiri/pesaing","video":3,"target":1.2}, {"jenis":"gaya",…}, {"jenis":"tren",…}]`. `seri` = rangkaian berjudul sama biar orang subscribe; `gaya` = gaya film/format yang diuji (salah satu dari 3 gaya divisi); `tren` = topik/format yang lagi ramai. `target` = kali median views channel (1.0–3.0). Tiru formula pesaing, bukan videonya; aturan fakta & kuota pilar tetap berlaku.
   - Kirim: `node scripts/shorts-bot.mjs usul tmp/usul-<b>.json --brand=<b>` → Owner ✅/❌ per usulan di bot brand. **Jangan menunggu jawaban**, lanjut produksi.
3. Usulan `aktif` (sudah ✅) wajib dijalankan: manajer masukkan ke pilihan topik minggu itu, video terkait diberi `"usulan": <id>` di JSON `shorts-bot.mjs new`. Penilaian otomatis mulai Senin berikutnya begitu semua video rencananya terukur (lewat 14 hari: cukup 2) vs target → `lanjut` / `stop`. Usulan yang tidak dijawab Owner hangus saat ganti minggu.

## 3Y. Shorts — empat divisi, kode sama, bedanya `--brand` (sesi pagi saja)
> **Catatan sementara (Owner 2 Des 2026, hapus setelah 4 Des):** Kamis 3 Des **3Y dilewati untuk semua divisi**: Shorts hari itu = film contoh yang sudah dirender (#273 Cowo, #275 History, #277 Marvel, #278 Story; tinggal ✅ Owner). Jumat 4 Des Cowo (#274) & History (#276) juga sudah ada → **cuma Marvel & Story yang produksi baru**. Sabtu normal lagi. Film contoh Marvel halftone-dossier (Kang → Doom) sengaja ditunda, jangan diajukan.
Alur lengkap riset → upload + cara kerja per peran: **`office/shorts.md`** (§1 alur, §4 peran). Isi khusus divisi: `office/youtube.md` (History), `office/story.md`, `office/marvel.md`, `office/cowo.md`. Film: `office/film.md`.
- Tiap divisi **1 Shorts hari ini** (7/minggu). Urutan kalau waktu mepet: **Cowo Bingung → Story → Marvel → History** (sisanya lanjut sesi berikut, jangan tinggalin film setengah jadi).
- Per divisi, ringkasnya: `shorts-bot.mjs list` (lanjutin revisi/gagal dulu) → `shorts-topics.mjs week` + `next` → riset → `lines.json` → `film.mjs new <slug> --brand=… --pillar=<pilar topik>` (**`--pillar` wajib**, gaya ikut pilar) → `film.mjs check` → `shorts-bot.mjs new <file.json> --brand=…` dengan `"spec":{"film":"films/<slug>"}`.
- Stok approved di bawah minimum SOP brand → riset isi bank dulu (≤5 pencarian), manajer `set` approved. Tiap hari riset tetap nambah 1–2 ide baru.
- Baca blok `belajar` di brief sebelum nulis hook (eksperimen minggu ini, jangan ulang pola TERBURUK).
- JANGAN render/kirim/upload manual di sesi ini: laptop render (≥09:45 WITA) lalu kirim ke Owner di bot brand.

## 4. Minggu tambahan — evaluasi (setelah langkah 3)
- Andre evaluasi pakai laporan Raka + `office.mjs stats`, simpan ≤3 pelajaran `office.mjs memory dir "..."`, ide tema minggu depan di ringkasan.

## 5. Penutup
- Pelajaran penting (1 kalimat) via `office.mjs memory <agent> "..."`.
- Set pegawai ke `done`, lalu `node scripts/office.mjs export`.
- Jangan commit/push manual: watcher push dashboard tiap 10 menit.
- Ringkasan singkat untuk Owner: konten hari ini (slot, format, judul, terkirim/belum), ide briefing yang dikirim, topik riset utama, masalah/keputusan yang dibutuhkan.

Kalau ada langkah gagal (Chrome/ffmpeg error, web mati), lanjut sebisanya dan laporkan errornya.
