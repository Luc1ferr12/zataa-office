# Film contoh per divisi (lemo-opuscar)

Titik awal film Shorts tiap divisi. **Jangan desain dari nol**: salin satu folder ke `films/<slug>/` (atau `node scripts/film.mjs new <slug> --brand=…` lalu salin file dari sini), ganti cerita, adegan & `lines.json`, cek dengan `node scripts/film.mjs check films/<slug>`.

| Folder | Divisi | Gaya | Catatan |
|---|---|---|---|
| `cowo-brick-toy/` | Cowo Bingung | `brick-toy` | **Kontrak lengkap**: timeline dari `out/vo/dur.json`, caption per kata `karaoke()` dari `out/vo/words.json`, `lines.json` dengan `el` (tag ekspresi ElevenLabs). Contoh paling lengkap, tiru pola kodenya. |
| `story-shadow-puppet/` | Zaa Story | `shadow-puppet` | Timeline dari `dur.json`; caption per kata belum ada → tambahkan pola `karaoke()` dari film Cowo Bingung. |
| `history-woodcut/` | Zaa History | `woodcut` | Timeline masih detik tetap → ganti ke `dur.json` + tambah `karaoke()` saat dipakai. |
| `cowo-colored-pencil/` | Cowo Bingung | `colored-pencil` | Kontrak lengkap; sudah build tes suara asli (53 dtk, −14 LUFS). |
| `cowo-isometric-picture-book/` | Cowo Bingung | `isometric-picture-book` | Kontrak lengkap; dicek still + readcheck + mix sintetis. |
| `history-dark-documentary/` | Zaa History | `dark-documentary` | three.js; kontrak lengkap; dicek still + mix sintetis. |
| `history-stained-glass/` | Zaa History | `stained-glass` | Jam demo direntang ke awal baris (`TA` + event `warp`); dicek still + mix sintetis. |
| `marvel-halftone-dossier/` | Marvel Talk | `halftone-dossier` | SVG, 1 kartu per baris; figur orisinal; dicek still + mix sintetis. |
| `story-archive-lighttable/` | Zaa Story | `archive-lighttable` | Lawang Sewu dari 5 foto asli KITLV (CC BY 4.0, `scans/` ikut git, kredit di `CREDITS` wajib masuk deskripsi); loupe per baris, 2× masuk foto, lampu meja redup 1942–1945; dicek still + readcheck + mix sintetis. |
| `marvel-cel-anime-80s/` | Marvel Talk | `cel-anime-80s` | Modul demo disalin + ditambal (helm api orisinal), adegan motor di-crop 9:16 + adegan potret sendiri; cut di bar musik 116 BPM, score demo dipotong per bar; dicek still + mix sintetis. |

Pop-art & gaya About Esports pakai film tayang di VPS (`EXAMPLE`): film pertama dibuat dari `~/lemo-opuscar/styles/<gaya>/STYLE.md` + `DIRECTOR.md`, lalu setelah di-✅ Owner disimpan di sini.
Font tidak disimpan di git: `tools/fonts.sh` (kalau ada) mengunduhnya saat build.
