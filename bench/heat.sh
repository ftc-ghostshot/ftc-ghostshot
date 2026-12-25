#!/usr/bin/env bash
# Where on the field can the made-up HIVE shooters score while driving steadily, and what does the firing rule do?
#   bench/heat.sh                    prints the table the README quotes (about a minute)
#   bench/heat.sh --json > map.json  prints the landing page's heat map, spot by spot
# Needs a JDK (11 or newer); no other dependency. Fixed seeds: the same output every time.
set -euo pipefail
cd "$(dirname "$0")/.."
OUT="$(mktemp -d)"
trap 'rm -rf "$OUT"' EXIT
javac --release 8 -d "$OUT" src/main/java/ghostshot/GhostShot.java bench/ghostshot/Bench.java bench/ghostshot/BenchHive.java bench/ghostshot/BenchHeat.java
java -cp "$OUT" ghostshot.BenchHeat "$@"
