# SOP Shorts (4 divisi, kode sama, beda `--brand`)

Satu SOP untuk **Zaa History · Zaa Story · Marvel Talk · Cowo Bingung** (disatukan 2 Des 2026; dulu tiap divisi nulis ulang alur yang sama).
Isi khusus tiap divisi (niche, pilar, kuota, akun, aturan khusus) ada di SOP brand-nya: `office/youtube.md` (History), `office/story.md`, `office/marvel.md`, `office/cowo.md`.
Cara bikin film: `office/film.md`. Playbook tiap orang (`office/roles/<id>.md`) cuma berisi hal khusus orang itu + skill-nya; cara kerja per peran ada di §4 di bawah.

| | History | Story | Marvel | Cowo Bingung |
|---|---|---|---|---|
| `--brand=` / DB `channel` | `history` / `youtube` | `story` / `story` | `marvel` / `marvel` | `cowo` / `cowo` |
| Tim (dir→riset→naskah→visual→video→publish) | Bagas → Nadhira → Laras → Galih → Yoga → Kirana | Raditya → Sekar → Dinda → Arga → Bima → Nayla | Reza → Citra → Fajar → Intan → Kevin → Putri | Aurel → Keisha → Naura → Zahra → Celine → Alya |
| Kuota | 7/minggu, ≥2 `hidden_history` | 7/minggu, ≥3 `horor_sejarah` | 7/minggu, ≥3 `lore_teori` | 7/minggu, ≥3 `kenapa_gitu` |
| Suara | VoxCPM2 (laptop) | ElevenLabs Naya | ElevenLabs Indah | ElevenLabs Depa |
| 3 gaya film | woodcut · dark-documentary · stained-glass | shadow-puppet · archive-lighttable · newsreel | pop-art · halftone-dossier · cel-anime-80s | brick-toy · isometric-picture-book · colored-pencil |
| Bot ✅ | @zataashortbot | @zataastorybot | bot Marvel Talk | @cowobingungbot |
| Tayang | YouTube + TikTok @zaa.history | YouTube + TikTok @zataa.story | YouTube + TikTok | YouTube + TikTok cowo.bingung65 |
| Briefing | 08:00 Meeting YouTube | 08:30 Meeting YouTube | 08:00 Meeting Kreator | 09:00 Meeting Kreator |

## 1. Alur satu video (riset → upload)
Sesi pagi 07:00 WITA (`office/daily.md` §3Y). Urutan kalau waktu mepet: Cowo Bingung → Story → Marvel → History. Jangan tinggalin film setengah jadi.
1. **Manajer**: `node scripts/office.mjs brief <dir>` (baca `owner_feedback`, `usulan`, blok `belajar`) → `shorts-bot.mjs list --brand=…` (lanjutin yang revisi/gagal dulu, jangan dobel hari ini) → `shorts-topics.mjs week --brand=…` (kuota) → `shorts-topics.mjs next --brand=…` (topik hari ini, status `approved`).
2. **Riset**: ≤5 pencarian web/hari per divisi, ≥2 sumber per klaim, label tiap klaim. Isi/lengkapi bank topik (§2).
3. **Naskah** `films/<slug>/lines.json` (format di `office/film.md` §3): 8–11 baris, ≤1.100 karakter (55–65 dtk; Zaa Story 6–8 baris ≤560 karakter ±40 dtk), L1 = hook, baris terakhir = pertanyaan komentar.
4. **Visual**: `node scripts/film.mjs new <slug> --brand=… --pillar=<pilar topik>`. `--pillar` **wajib**, karena gaya dipilih dari pilar. Lanjut: salin film contoh yang dicetak (`example`), baca STYLE.md gaya itu, ubah `film.js`, lalu `node scripts/film.mjs check films/<slug>` sampai `ok:true`.
5. **Publisher**: judul ≤60 karakter, caption (baris 1 = pertanyaan yang sama dengan penutup video), hashtags, sources, jam tayang (WIB).
6. **Masuk antrean**: tulis `tmp/<slug>.json` lalu `node scripts/shorts-bot.mjs new tmp/<slug>.json --brand=…`:
   `{ "topic_id", "title", "caption", "hashtags", "sources", "jam": "HH:MM", "spec": { "film": "films/<slug>" }, "usulan"?: <id> }`.
   Ditolak kalau: topik belum `approved`, kuota pilar inti belum aman, `film.mjs check` gagal, atau **gaya film nggak cocok pilar topik**. Gaya beda yang sengaja (Owner minta, atau usulan `gaya` yang di-✅) → tulis `"style_reason": "<alasan>"` di `films/<slug>/film.json`.
7. **Laptop** (otomatis, render mulai ≥09:45 WITA): `laptop-worker.mjs` → `shorts-laptop.mjs` → `film.mjs build` (suara → caption per kata whisper → render 1080×1920 → −14 LUFS) → kirim ke Owner. ElevenLabs ±20–30 menit/film, VoxCPM ±40–50 menit. Kalau kirim dari laptop gagal, VPS kirim ulang sendiri (maks 3×, `laptop-fallback.mjs`). **Jangan render, kirim, atau upload manual dari sesi.**
8. **Owner** ✅ / ✏️ / ❌ di bot brand atau tab ✅ Approval web. "Langsung post" = ✅.
   - ✅ → di jam tayang upload **YouTube Publik lewat Zernio** akun brand, lalu TikTok otomatis. TikTok gagal → `shorts-bot.mjs tiktok <id> --brand=…`. History: tiap 10:00 WIB juga upload ulang 1 video lama ke TikTok.
   - ✏️ → bot jalanin Claude buat ubah `films/<slug>/` → render ulang otomatis. Cuma judul/caption yang diubah → dikirim ulang tanpa render.
   - ❌ → topik balik `backlog`, tim **wajib** bikin pengganti topik lain (otomatis, tabel `redo`). Manual: `shorts-bot.mjs ganti <id> --brand=…`.

Status: `draft` (antre/render) → `pending_approval` → `approved` (nunggu jam) → `uploading` → `posted` · `revision` · `rejected` · `upload_failed` (tombol coba lagi). `uploaded` (Private) cuma dipakai konten lama.
CLI: `shorts-bot.mjs list | get <id> | set <id> <json> | queue <id> | submit <id> | upload <id> | tiktok <id> | ganti <id> | usul <file> | report | weekly [--dry] --brand=…`. Jangan pakai `render.mjs`/`approval.mjs` untuk Shorts.

## 2. Bank topik (`scripts/shorts-topics.mjs --brand=…`)
Tiap video wajib dari bank. Field: `pillar, subject, core_question, angle, hook, sources (≥2 URL), evergreen_score (1–5)`; `topic_id` & `published_url` otomatis.
Status: `backlog` → `research` → `approved` (manajer, data lengkap) → `production` (otomatis saat `new`) → `published` (otomatis saat tayang).
CLI: `pillars | add <json> | list [status] [pillar] | get <id> | set <id> <json> | week [tgl] | next [tgl]`. Riset nambah 1–2 ide/hari. Stok minimum ada di SOP brand.
Gilir pilar: jangan pilar sama 2 hari berturut-turut (kecuali seri Part 1/2). Judul & naskah selalu bahasa Indonesia.

## 3. Belajar, laporan, target
- **Loop belajar** (`learn-core.mjs`): blok `belajar` di brief = video TERBAIK vs TERBURUK + pola + **satu variabel eksperimen per minggu per brand** (hook · jam · suara · panjang · kecepatan · mood). Varian suara/kecepatan/mood/jam dipasang otomatis oleh `shorts-bot.mjs new`. Varian hook (pertanyaan/klaim) dan panjang (pendek ≤110 kata / panjang ≥111 kata) dipenuhi penulis. Jangan ubah variabel lain di luar eksperimen, dan jangan ulang pola TERBURUK.
- **Laporan otomatis** di bot brand (0 token, sumber Zernio): harian 19:00 WITA, mingguan Minggu 19:30, laporan belajar Minggu 19:45. Angka evaluasi ambil dari sini, jangan ngarang.
- **Retensi**: bertahan ≥70% (gagal = hook/frame pertama), ditonton ≥90% (gagal = tengah kepanjangan). Kurva per detik cuma bisa dicek manual di YouTube Studio (OAuth Google dipensiunkan 21 Nov 2026).
- **Pertumbuhan** (`office/daily.md` §3U): manajer kirim 3 usulan (seri/gaya/tren) kalau `growth.mjs status` bilang perlu. Target monetisasi: `office/kpi.md`. Video panjang 5–10 menit baru mulai setelah ±500 subscriber, dan Shorts tetap jalan.

## 4. Cara kerja per peran (berlaku di 4 divisi)
Skill ada di `.claude/skills/` (MIT). Suara channel ada di `office/youtube/voice-<brand>.md`. Aturan Owner menang kalau bentrok dengan skill.

**Manajer** (Bagas, Raditya, Reza, Aurel). Skill: `/yt-plan`, `/yt-audit`.
- Pikir portofolio: kuota pilar inti dulu, sisanya digilir, topik terkuat di Sabtu–Minggu, 1 eksperimen format per minggu. Tiap topik harus punya sudut cerita 1 kalimat. Kalau nggak bisa diringkas, topiknya belum siap.
- Approve bank topik cuma kalau datanya lengkap. Pilih topik yang bisa **diperagakan visual** di salah satu dari 3 gaya divisi.
- Revisi maksimal 2 putaran. Laptop mati → kabari lewat video producer, jangan dobel render.
- Senin: rencana minggu ala `/yt-plan` (1 anchor di hari paling ramai menurut data, 1 topik dari komentar terbanyak, sisanya pilar wajib). Kuota Owner menang atas saran skill.
- Minggu: evaluasi dari laporan mingguan → 1 keputusan minggu depan, simpan `office.mjs memory <dir> "…"`. Minggu terakhir tiap bulan `/yt-audit`: 10 judul terakhir (`python3 .claude/skills/yt-package/title.py judul.txt`), hook 3 video terbaru (`hookscore.py`), jam tayang, retensi → 1 perbaikan + 3 hal yang sudah jalan, kirim ke Owner. Isi `{{…}}` di `voice-<brand>.md` dari data asli.

**Riset** (Nadhira, Sekar, Citra, Keisha). Skill: `/yt-viral`.
- Hierarki sumber: primer/jurnal/resmi > ulasan ahli > portal populer > Wikipedia (cuma pintu masuk) > forum/medsos (sinyal tren, bukan fakta). Klaim yang semua sumbernya balik ke 1 asal dihitung 1 sumber. Sumber beda pendapat → laporkan dua-duanya.
- Output per topik: ringkasan 3 kalimat, ≥2 URL, label tiap klaim, 1 kalimat kenapa nendang di 3 detik pertama. Bagian tanpa sumber → tulis "belum ada sumber" ke penulis.
- Cek `owner_feedback` + `shorts-topics.mjs list` biar nggak dobel subject.
- Bulanan kalau manajer minta, `/yt-viral`: 6–10 channel Shorts sejenis (Indonesia + 2–3 luar) → `yt-dlp --flat-playlist -J <url>/shorts` → `python3 .claude/skills/yt-viral/swipe.py data.json --min 2.0` → ringkas ke `office/youtube/swipe-<brand>.md`. Tiru formulanya, bukan videonya. Ini dihitung ke jatah pencarian.

**Naskah** (Laras, Dinda, Fajar, Naura). Skill: `/yt-script` (+ `/yt-shorts` untuk video panjang nanti).
- Format `lines.json` di `office/film.md` §3. Tiap baris = 1 ide visual yang bisa digambar (sebut benda/tokoh/tempat konkret).
- Struktur: hook di L1 (≤10 kata, tanpa salam/intro/"tahukah kamu") → konteks cepat → 2–4 beat dengan twist kecil tiap 2–3 baris → bayaran → pertanyaan komentar yang gampang dijawab. Kalimat terakhir boleh nyambung ke hook (loop).
- Hook: tulis 5 calon beda formula (`.claude/skills/yt-script/hooks.json`) → `hooks.txt` → `python3 .claude/skills/yt-script/hookscore.py hooks.txt`, pilih skor ≥7, catat formulanya biar seminggu nggak dobel. Bagian lemah yang disebut tool (SPECIFICITY/STAKES) yang dibenerin.
- Cek fakta: ≥2 sumber atau 1 sumber primer per klaim, angka beda-beda → "sekitar" + rentang, teori → "menurut sebagian peneliti…", mitos → "konon…". Keyakinan naskah nggak boleh lebih tinggi dari sumber terlemah. Klaim tanpa sumber dihapus.
- Ikuti eksperimen minggu ini (hook/panjang) dari blok `belajar`.
- **Hook History (3 Des 2026, Owner, kejar % ditonton; dicek `film.mjs check`)**: L1 ≤10 kata, kata pertama sudah keanehannya (benda/kejadian aneh), JANGAN buka pakai tahun/angka/"pada…"/"dahulu"/salam/"tahukah": tahun & konteks pindah ke L2. Contoh lolos: "Tulang kecil ini mungkin kalkulator tertua di dunia." Contoh ditolak: "Tahun 1739, Inggris dan Spanyol perang gara-gara satu kuping." → "Inggris dan Spanyol pernah perang gara-gara satu kuping." Adegan 1 film langsung visual keanehan itu (tanpa judul/logo pembuka).
- **Panjang Zaa Story (3 Des 2026, Owner, kejar % ditonton; dicek `film.mjs check`)**: 6–8 baris, ≤560 karakter `text` (±40 dtk). Dulu ±53 dtk tapi cuma 34% ditonton: satu cerita, satu lokasi, langsung ke kejadian ganjilnya, buang konteks panjang.

**Visual / film** (Galih, Arga, Intan, Zahra). Skill: lemo-opuscar (cuma STYLE.md gaya terpilih, `office/film.md` §2), `/yt-package` (frame pertama).
- `film.mjs new … --pillar=…` → salin film contoh → ganti adegan. Satu baris naskah = satu ide visual. Adegan pertama = gambar paling kuat (frame pertama = thumbnail di feed: kecilin ±20%, subjek masih kebaca, kata di layar beda dari judul).
- Kontrak wajib: timeline dari `out/vo/dur.json`, caption per kata dari `out/vo/words.json` (`karaoke()`), 9:16, zona aman 10% atas & 20% bawah.
- Tokoh = figur orisinal. Tanpa merek/logo/karakter bermerek (lemo-opuscar melarang). Pengecualian About Esports: logo tim asli wajib (CLAUDE.md).
- Jangan desain atau engine ulang dari nol, jangan baca seluruh library.

**Video producer** (Yoga, Bima, Kevin, Celine). Skill: `/yt-edit` & `/yt-chapters` (video panjang nanti).
- Render otomatis di laptop. Tugasnya **mengecek hasil**: suara jelas & nggak salah ucap, caption pas ucapan, nggak ada frame hitam, musik ±12 dB di bawah suara, −14 LUFS (puncak ≤−1 dBFS), 55–65 dtk (>70 dtk kepanjangan; Zaa Story ±40 dtk, >45 dtk kepanjangan).
- Satu kata salah ucap (ElevenLabs) → ganti baris itu saja (`office/film.md` "Satu kata salah ucap"), jangan bikin ulang seluruh take.
- Kredit ElevenLabs (`node scripts/eleven.mjs quota`) <15% → kabari manajer & Owner, naskah dipendekkan. Habis → `film.mjs` otomatis pakai VoxCPM.
- Render gagal / laptop mati >3 jam → kabari Owner di bot brand.

**Publisher** (Kirana, Nayla, Putri, Alya). Skill: `/yt-package`, `/yt-seo`, `/yt-retention`, `/yt-comment`.
- Judul `/yt-package`: 10 calon → `python3 .claude/skills/yt-package/title.py judul.txt --thumb "<teks layar>"` → ambil 3, pilih 1. ≤60 karakter, subjek di 40 karakter pertama, ada angka/nama/tahun, maks 2 kata kapital, jujur.
- Deskripsi `/yt-seo`: tulis 3 kueri yang mestinya dimenangin → kata-katanya ada di judul + 2 baris pertama. Baris 1 = pertanyaan penutup video, lalu ringkasan, sumber, kredit. Tag maks 15 (ejaan alternatif saja). Hashtag: `#Shorts` + hashtag brand + 1–2 topik.
- Jam tayang: data channel sendiri > hasil Shorts kita per jam > maks 2 pencarian web. Tulis di `jam` (default 18:00 WIB) + alasan 1 kalimat `office.mjs log <id> "…"`. Kalau eksperimen minggu ini `jam`, ikuti varian yang dipasang.
- Retensi `/yt-retention`: pakai angka di laporan. Di bawah target → kasih tahu manajer & penulis bagian mana yang bocor.
- Komentar `/yt-comment`: pilah Pertanyaan / Koreksi / Pujian / Pancingan (pancingan nggak dibales). Balas <30 kata, jawab di kalimat pertama, akui koreksi yang benar. Pertanyaan berulang → jadi ide bank topik.

## 5. Aturan umum (semua divisi)
- Label klaim wajib (fakta/teori/mitos; Marvel: FAKTA/TEORI/RUMOR), ≥2 sumber, sumber & kredit masuk deskripsi.
- Variasi hook, struktur & gaya antar video (YouTube bisa nolak monetisasi konten massal yang berulang). Gaya film ikut pilar, jangan satu gaya terus.
- Visual realistis hasil rekonstruksi → centang label konten sintetis.
- Hemat token: baca brief + playbook sendiri + SOP brand, jangan baca file besar/riwayat.
