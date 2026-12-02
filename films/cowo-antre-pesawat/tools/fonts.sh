#!/bin/sh
# Newsreader variable (SIL OFL 1.1, fonts/OFL-Newsreader.txt), not kept in git. film.mjs build runs this first; FORCE=1 fetches again.
set -e
D=$(cd "$(dirname "$0")/.." && pwd)/fonts; mkdir -p "$D"
OUT="$D/Newsreader-VF.ttf"
if [ ! -s "$OUT" ] || [ -n "$FORCE" ]; then
  curl -fsSL -g --retry 2 -o "$OUT.part" "https://github.com/google/fonts/raw/main/ofl/newsreader/Newsreader%5Bopsz,wght%5D.ttf" ||
    { rm -f "$OUT.part"; echo "✗ could not fetch Newsreader (offline?)" >&2; exit 1; }
  mv "$OUT.part" "$OUT"; echo "fonts/Newsreader-VF.ttf"
fi
