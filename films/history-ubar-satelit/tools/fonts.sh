#!/bin/sh
# IBM Plex Sans + JetBrains Mono (SIL OFL 1.1, licence texts kept in fonts/), not kept in git. film.mjs build runs this first; FORCE=1 fetches again.
set -e
F=$(cd "$(dirname "$0")/.." && pwd)/fonts; mkdir -p "$F"
B=https://raw.githubusercontent.com/google/fonts/main/ofl
get() { [ -s "$F/$1" ] && [ -z "$FORCE" ] && return 0; curl -fsSL -g --retry 2 -o "$F/$1.part" "$2" || { rm -f "$F/$1.part"; echo "✗ could not fetch $1 (offline?)" >&2; exit 1; }; mv "$F/$1.part" "$F/$1"; echo "fonts/$1"; }
get IBMPlexSans.ttf "$B/ibmplexsans/IBMPlexSans%5Bwdth,wght%5D.ttf"
get JetBrainsMono.ttf "$B/jetbrainsmono/JetBrainsMono%5Bwght%5D.ttf"
