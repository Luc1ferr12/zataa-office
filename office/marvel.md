# SOP Divisi Marvel Talk (lore, teori, fakta & berita MCU · YouTube + TikTok)

Alur, bank topik, laporan & cara kerja per peran: **`office/shorts.md`**. Cara bikin film: `office/film.md`. File ini cuma isi khusus Marvel. **Semua perintah pakai `--brand=marvel`**. Suara channel: `office/youtube/voice-marvel.md`.

## Channel & akun
- Sejak 16 Nov 2026: YouTube **Marvel Talk** + TikTok Marvel Talk. Ngobrolin Marvel (MCU, komik, serial) dalam bahasa Indonesia santai: lore, teori fans, fakta/easter egg, profil karakter, ranking/versus, berita & rumor MCU.
- Bot Marvel Talk (`MARVEL_BOT_TOKEN`, proses anak watcher) · Zernio `ZERNIO_MARVEL_API_KEY` (akun 3; kunci id akun kalau perlu `ZERNIO_MARVEL_YOUTUBE_ACCOUNT` / `ZERNIO_MARVEL_TIKTOK_ACCOUNT`). Key akun lain jangan dipakai. DB `channel 'marvel'`.
- **Video = film lemo-opuscar** (sejak 23 Nov 2026): `pop-art` / `halftone-dossier` / `cel-anime-80s` sesuai pilar (manga-panels & text-flash-cuts diganti 2 Des 2026 karena butuh generator gambar AI) (`office/film.md`), suara **ElevenLabs Indah**.
- **Gaya klip film asli (15–23 Nov) DIPENSIUNKAN.** Jangan bikin spec `clips`/`find`, jangan pakai `clip-scout.mjs`/`shorts-clip.mjs` untuk video baru. Video lama bergaya klip punya risiko "reused content" saat daftar monetisasi (`office/kpi.md` §6).

## Ritme & kuota
- **7 Shorts/minggu**, 1/hari, **≥3 Lore & Teori** per minggu (dicek otomatis). Stok bank ≥8 approved, ≥3 Lore & Teori.
- Briefing 08:00 di Meeting Kreator. Berita besar (trailer, casting, jadwal rilis) dalam 24 jam terakhir boleh nyelip sebagai video hari itu (pilar `berita_mcu`), tetap ≥2 sumber.

## Pilar (kode `pillar` → gaya film)
| pillar | kode | isi | gaya |
|---|---|---|---|
| `lore_teori` | LT | asal-usul, timeline, multiverse, teori fans (**wajib ≥3/minggu**) | halftone-dossier |
| `fakta_marvel` | FM | fakta jarang diketahui, easter egg, komik vs film | pop-art |
| `berita_mcu` | BM | casting, rilis, trailer, box office (rumor ditulis "rumor") | halftone-dossier |
| `karakter` | KR | profil, kekuatan/kelemahan, versi terkuat | cel-anime-80s |
| `ranking` | RK | top 5, versus, siapa menang (ajak debat di komen) | cel-anime-80s |

## Aturan khusus (hak cipta & fakta)
- **Karakter = figur/siluet orisinal.** DILARANG kostum persis, logo, poster, cuplikan film/komik, atau musik/soundtrack Marvel. Nama karakter disebut di narasi.
- Label wajib: **FAKTA** (sumber resmi/komik), **TEORI** (fans/kreator, sebut siapa), **RUMOR** (belum dikonfirmasi, sebut sumbernya). Berita ≥2 sumber (marvel.com, Variety, Deadline, THR, IGN; ScreenRant/scooper = rumor).
- Spoiler film/serial yang tayang <2 minggu → tulis "SPOILER" di kalimat pertama & judul.
- Judul & caption bahasa Indonesia, nama karakter/film pakai nama resmi Inggris. Penutup = pertanyaan debat + ajakan follow buat part berikutnya.
