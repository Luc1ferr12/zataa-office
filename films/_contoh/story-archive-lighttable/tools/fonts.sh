#!/bin/sh
# Fonts (SIL Open Font License 1.1, see ../CREDITS) are not kept in git: this fetches them into fonts/ from google/fonts pinned
# to one commit. Files already there are kept; FORCE=1 fetches again. film.mjs build runs it.
set -e
D=$(cd "$(dirname "$0")/.." && pwd)/fonts; mkdir -p "$D"
GF=https://raw.githubusercontent.com/google/fonts/86aced91de05cd4f96a06838124cca45be337b2b/ofl
get() {
  [ -s "$D/$1" ] && [ -z "$FORCE" ] && return 0
  curl -fsSL -g --retry 2 -o "$D/download.part" "$2" ||
    { rm -f "$D/download.part"; echo "✗ could not fetch fonts/$1 from $2" >&2; exit 1; }
  mv "$D/download.part" "$D/$1"; echo "fonts/$1"
}
get IBMPlexMono-Regular.ttf "$GF/ibmplexmono/IBMPlexMono-Regular.ttf"
get IBMPlexMono-Medium.ttf "$GF/ibmplexmono/IBMPlexMono-Medium.ttf"
get IBMPlexSans.ttf "$GF/ibmplexsans/IBMPlexSans%5Bwdth,wght%5D.ttf"
get IBMPlexSerif-Medium.ttf "$GF/ibmplexserif/IBMPlexSerif-Medium.ttf"
get IBMPlexSerif-MediumItalic.ttf "$GF/ibmplexserif/IBMPlexSerif-MediumItalic.ttf"

