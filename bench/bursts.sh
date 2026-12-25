#!/usr/bin/env bash
# What if the robot drives in short bursts instead of steadily? Shots at random moments of stop-and-go driving, under the same firing rule.
#   bench/bursts.sh          prints the table the README quotes
#   bench/bursts.sh --json   prints the numbers the landing page quotes
# Needs a JDK (11 or newer); no other dependency. Fixed seeds: the same output every time.
set -euo pipefail
cd "$(dirname "$0")/.."
OUT="$(mktemp -d)"
trap 'rm -rf "$OUT"' EXIT
javac --release 8 -d "$OUT" src/main/java/ghostshot/GhostShot.java bench/ghostshot/Bench.java bench/ghostshot/BenchHive.java bench/ghostshot/BenchHeat.java bench/ghostshot/BenchBursts.java
java -cp "$OUT" ghostshot.BenchBursts "$@"
