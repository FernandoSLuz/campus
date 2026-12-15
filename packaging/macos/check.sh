#!/bin/bash
# Only expand the package on a disposable macOS runner. No elevated install.
set -euo pipefail
pkg="${1:?Pass the universal Campus pkg}"
stage="$(mktemp -d)"
trap 'rm -rf "$stage"' EXIT
pkgutil --expand-full "$pkg" "$stage/Campus"
contents="$stage/Campus/Payload/Campus.app/Contents"
test -x "$contents/MacOS/Campus"
plutil -lint "$contents/Info.plist"
lipo "$contents/Resources/runtime/node" -verify_arch x86_64 arm64
# Keep the case statement outside command substitution for macOS Bash 3.2.
case "$(uname -m)" in
  arm64) expected=arm64 ;;
  x86_64) expected=x64 ;;
  *) echo "Unsupported macOS runner architecture" >&2; exit 1 ;;
esac
actual=$("$contents/Resources/runtime/node" -p process.arch)
if [ "$actual" != "$expected" ]; then
  echo "Expected Node $expected, got $actual" >&2
  exit 1
fi
"$contents/MacOS/Campus" --self-test
