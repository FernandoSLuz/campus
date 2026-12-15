#!/usr/bin/env bash
# Download an immutable test fixture. Only the exact published bytes qualify.
set -euo pipefail
case "$RUNNER_ARCH" in
  X64) arch=x64 ;;
  ARM64) arch=arm64 ;;
  *) exit 1 ;;
esac
case "$RUNNER_OS" in
  Windows) suffix="Windows-$arch.exe" ;;
  macOS) suffix="macOS-universal.pkg" ;;
  Linux) suffix="Linux-$arch.deb" ;;
  *) exit 1 ;;
esac
file="Campus-0.1.0-rc.2-$suffix"
origin="https://github.com/FernandoSLuz/campus"
expected="$(awk -v name="$file" '$2 == name {print $1}' packaging/previous.sha256)"
test "${#expected}" -eq 64
mkdir -p dist
mkdir dist/previous
cd dist/previous
curl -q --fail --silent --show-error --location --proto '=https' --proto-redir '=https' \
  --connect-timeout 15 --retry 3 --retry-all-errors --retry-max-time 90 --max-time 150 \
  "$origin/releases/download/v0.1.0-rc.2/$file" -o "$file"
if [[ "$RUNNER_OS" == macOS ]]; then
  printf '%s  %s\n' "$expected" "$file" | shasum -a 256 -c -
else
  printf '%s  %s\n' "$expected" "$file" | sha256sum -c -
fi
