#!/bin/sh
# Renders both frame sets. Two chains at once: more would fill the memory of a 4 GB graphics card.
cd "$(dirname "$0")/.."
world() { for s in wide tall; do node render/export.mjs $s world || exit 1; done; }
grove() { for s in wide tall; do node render/export.mjs $s grove || exit 1; done; }
studio() { for s in wide tall; do for q in mascot product; do node render/export.mjs $s $q || exit 1; done; done; }
world & A=$!
grove & B=$!
wait $A; a=$?; wait $B; b=$?
# These two open on pictures of the other scenes, so they come last
[ $a = 0 ] && [ $b = 0 ] && studio; b=$?
[ $a = 0 ] && [ $b = 0 ] && node render/pack.mjs
