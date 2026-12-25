#!/usr/bin/env bash
# Rerunnable benchmark: prints the tables the README quotes. Needs a JDK (11 or newer); no other dependency.
#   bench/run.sh
# First the original benchmark (a generic goal), then the HIVE scenario (a goal built from the published HIVE dimensions).
set -euo pipefail
cd "$(dirname "$0")/.."
OUT="$(mktemp -d)"
javac --release 8 -d "$OUT" src/main/java/ghostshot/GhostShot.java src/main/java/ghostshot/GhostFit.java bench/ghostshot/Bench.java bench/ghostshot/BenchHive.java
java -cp "$OUT" ghostshot.Bench
java -cp "$OUT" ghostshot.BenchHive
