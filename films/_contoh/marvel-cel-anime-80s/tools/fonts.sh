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
get DelaGothicOne-Regular.ttf "$GF/delagothicone/DelaGothicOne-Regular.ttf"
get Kanit-BlackItalic.ttf "$GF/kanit/Kanit-BlackItalic.ttf"
get Kanit-ExtraBoldItalic.ttf "$GF/kanit/Kanit-ExtraBoldItalic.ttf"
get Kanit-SemiBoldItalic.ttf "$GF/kanit/Kanit-SemiBoldItalic.ttf"
get BarlowSemiCondensed-Medium.ttf "$GF/barlowsemicondensed/BarlowSemiCondensed-Medium.ttf"
get BarlowSemiCondensed-SemiBold.ttf "$GF/barlowsemicondensed/BarlowSemiCondensed-SemiBold.ttf"
get BarlowSemiCondensed-Bold.ttf "$GF/barlowsemicondensed/BarlowSemiCondensed-Bold.ttf"
