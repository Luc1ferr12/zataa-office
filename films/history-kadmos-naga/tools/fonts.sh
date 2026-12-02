#!/bin/sh
# Fonts (SIL Open Font License 1.1, see ../CREDITS) are not kept in git: this fetches them into fonts/ from google/fonts pinned
# to one commit (the same files the library demo uses). Files already there are kept; FORCE=1 fetches again. film.mjs build runs it.
set -e
D=$(cd "$(dirname "$0")/.." && pwd)/fonts; mkdir -p "$D"
GF=https://raw.githubusercontent.com/google/fonts/86aced91de05cd4f96a06838124cca45be337b2b
get() {
  [ -s "$D/$1" ] && [ -z "$FORCE" ] && return 0
  curl -fsSL -g --retry 2 -o "$D/download.part" "$2" ||
    { rm -f "$D/download.part"; echo "✗ could not fetch fonts/$1 from $2" >&2; exit 1; }
  mv "$D/download.part" "$D/$1"; echo "fonts/$1"
}
get Cinzel-VF.ttf "$GF/ofl/cinzel/Cinzel[wght].ttf"
get IMFellEnglish-Regular.ttf "$GF/ofl/imfellenglish/IMFeENrm28P.ttf"
