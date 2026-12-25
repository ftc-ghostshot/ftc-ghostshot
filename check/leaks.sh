#!/usr/bin/env bash
# Fails (exit 1) if private-looking strings appear in the files given (default: the whole repo except .git, shots, node_modules).
# Generic patterns are below. Names of teams and people are NOT listed here: put one regex per line in a private
# file and pass its path as LEAK_EXTRA. Patterns use [x] brackets so this file does not match itself.
cd "$(dirname "$0")/.." || exit 2
generic='[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+\.[A-Za-z]{2,}|/ro[o]t/|/hom[e]/[a-z]|\.herme[s]|\b10\.[0-9]+\.[0-9]+\.[0-9]+\b|\b192\.168\.|[l]ocalhost:[0-9]|api[_-]?key|secre[t]|passwor[d]|BEGIN [A-Z ]*PRIVATE'
extra=""
if [ -n "$LEAK_EXTRA" ] && [ -f "$LEAK_EXTRA" ]; then extra=$(grep -v '^\s*$' "$LEAK_EXTRA" | paste -sd'|' -); fi
pat="$generic"; [ -n "$extra" ] && pat="$pat|$extra"
targets=("$@"); [ ${#targets[@]} -eq 0 ] && targets=(.)
if grep -rInEi --exclude-dir=.git --exclude-dir=shots --exclude-dir=node_modules --exclude=leaks.sh "$pat" "${targets[@]}"; then
  echo "LEAK: private-looking content found"; exit 1
fi
echo "leaks: clean ($( [ -n "$extra" ] && echo 'generic + private patterns' || echo 'generic patterns only; set LEAK_EXTRA for names' ))"
