#!/bin/sh
# Renders both frame sets. Two chains at once: more would fill the memory of a 4 GB graphics card.
cd "$(dirname "$0")/.."
world() { for s in wide tall; do node render/export.mjs $s world || exit 1; done; }
studio() { for s in wide tall; do for q in mascot product grove; do node render/export.mjs $s $q || exit 1; done; done; }
world & A=$!
studio & B=$!
wait $A; a=$?; wait $B; b=$?
[ $a = 0 ] && [ $b = 0 ] && node render/pack.mjs
