#!/bin/zsh
# Opens the style picker on this Mac, with a list of the fonts installed on this Mac.
# The font list differs per Mac, so it is built into ~/Library/Caches, not into the project.
set -e
HERE="${0:A:h}"
OUT="$HOME/Library/Caches/DinnerSpinnerPicker"
mkdir -p "$OUT"
/usr/bin/python3 "$HERE/make_font_list.py" "$OUT/fonts.js"
cp "$HERE/index.html" "$OUT/index.html"
open "$OUT/index.html"
