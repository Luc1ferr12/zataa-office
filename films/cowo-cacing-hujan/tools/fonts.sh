#!/bin/sh
# Font for the pencil lettering (SIL OFL 1.1, named in ../CREDITS), not kept in git: LXGW WenKai Regular v1.245.1,
# the version glyphs.json (stroke skeletons, copied from the colored-pencil demo) was made from, subset to Latin.
# film.mjs build runs this first. Files already there are kept; FORCE=1 fetches again.
set -e
D=$(cd "$(dirname "$0")/.." && pwd)/fonts; mkdir -p "$D/src"
SRC="$D/src/LXGWWenKai-Regular.ttf"
if [ ! -s "$SRC" ] || [ -n "$FORCE" ]; then
  curl -fsSL -g --retry 2 -o "$D/src/download.part" https://raw.githubusercontent.com/lxgw/LxgwWenKai/v1.245.1/fonts/TTF/LXGWWenKai-Regular.ttf ||
    { rm -f "$D/src/download.part"; echo "✗ could not fetch LXGW WenKai (offline?)" >&2; exit 1; }
  mv "$D/src/download.part" "$SRC"
fi
OUT="$D/LXGWWenKai-subset.ttf"
if [ ! -s "$OUT" ] || [ -n "$FORCE" ]; then
  PY="$LIB/.venv/bin/python"; [ -x "$PY" ] || PY="$LIB/.venv/Scripts/python.exe"
  "$PY" -m fontTools.subset "$SRC" --unicodes=U+0020-007E,U+00B7,U+00D7,U+2013,U+2014,U+2019,U+2026 --output-file="$OUT"
  echo "fonts/LXGWWenKai-subset.ttf"
fi
