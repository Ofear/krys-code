#!/bin/bash
# Fetches DeskDive 0.4.2 from its own releases and keeps only the two programs whose fingerprints are known.
set -e; cd "$(dirname "$0")/../pc"; mkdir -p /tmp/dd bin/win bin/linux; T=$(mktemp -d)
gh release download v0.4.2 -R lymvista/DeskDive -D "$T"; ls "$T"; cd "$T"
for f in *; do mkdir -p "x-$f"; case "$f" in *.zip) 7z x -y -o"x-$f" "$f" >/dev/null;; *.tar.gz|*.tgz) tar xzf "$f" -C "x-$f";; *.tar.xz) tar xJf "$f" -C "x-$f";; esac; done
cd - >/dev/null
find "$T" -type f -size +1M | while read -r f; do case "$(sha256sum "$f" | tr -d '\\' | cut -c1-64)" in
 6f9f7020538253a05368073ffdc0c824f06a67348df6f9bbb1ab80fb03f1879e) cp "$f" bin/win/deskdive.exe;; 19376c98ae20434009ace6f8dd309f3dc05a83836edfd9341a1708f2d77495d1) cp "$f" bin/linux/deskdive; chmod +x bin/linux/deskdive;; esac; done
ls -la bin/win bin/linux; [ -f bin/win/deskdive.exe ] && [ -f bin/linux/deskdive ]
