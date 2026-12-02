# Kenapa Cacing Naik Habis Hujan — treatment versi Colored Pencil (film contoh pilar `tubuh_alam`)

9:16, 1080×1920, 24 fps (garis pensil "boil" 12 gambar/dtk, hujan 12 gambar/dtk), ±55 dtk, 11 baris narasi.
Gaya: ilustrasi sains pensil warna. Dunia 3D (three.js) digambar ulang sebagai arsiran pensil berlapis di atas kertas; tiap benda
"diwarnai" saat cerita butuh (tanah diwarnai lapis demi lapis waktu kamera turun). Engine diambil dari demo gaya ini, cerita & kamera baru.

## Struktur: coba-gagal (dua tebakan salah → dua teori → jujur "belum pasti")

| Bagian | Isi | Kamera |
|---|---|---|
| L1 hook | Satu cacing tergeletak di tanah becek, hujan pensil biru | Dari atas (pitch −0.62), mundur pelan |
| L2 tebakan 1 | Tag "TEBAKAN 1: TAKUT TENGGELAM"; padang hujan, tepi potongan tanah mulai diwarnai | Samping (pitch −0.06), padang + langit |
| L3 | Coret merah ✕; kamera turun, lapisan atas tanah diarsir biru (kebanjiran), cacing di tanah, tag "NAPAS LEWAT KULIT" | Crane turun sedikit |
| L4 tebakan 2 | Tag "TEBAKAN 2: MINUM AIR" + ✕ | Tetap |
| L5–L6 | Turun ke bawah tanah, lapisan diwarnai berurutan, lorong-lorong cacing, tag "LORONG CACING" | Crane turun penuh |
| L7 teori 1 | Lingkaran kaca pembesar → zoom ke tikus tanah & cacing; garis getaran turun dari atas, busur getaran dari moncong tikus (bentuk sama = "mirip") | Kaca pembesar (inset) |
| L8 teori 2 | Cacing utama merayap naik lorongnya, keluar ke permukaan; kaca pembesar menutup; jalur putus-putus oranye "JALAN TOL" di tanah basah | Ikut cacing, lalu shot tengah (pitch −0.26) |
| L9–L10 | Banyak cacing di permukaan, tanda tanya pensil, "DUA-DUANYA MASIH TEORI", "BUKAN TAKUT TENGGELAM" | Shot penutup dari atas-depan (pitch −0.30), mundur pelan |
| L11 + ekor | Judul "CACING & HUJAN" + "cowo bingung" ditulis pensil di langit, hujan reda | Tetap |

Caption per kata: potongan ≤3 kata di slip kertas bawah (y≈1585), kata yang diucapkan pensil merah.

## Cara pakai sebagai titik awal
- Di `film.js`: cerita/timing `GAP` & `timeline()` (semua waktu dari `out/vo/dur.json`), dunia di `buildWorld()`,
  kamera di `camInit()`/`views()`, label di `buildLabels()`. Engine pensil (shader, `addTag`, `textDraw`, `pline`) jangan diubah.
- Satu shot = satu orientasi kamera (cuma geser) supaya arsiran nempel di benda; ganti sudut = potong shot atau lewat kaca pembesar.
- Teks di layar (tag, judul) cuma huruf ASCII (glyphs.json + subset font Latin).
