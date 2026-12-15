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
lipo -verify_arch x86_64 arm64 "$contents/Resources/runtime/node"
test "$("$contents/Resources/runtime/node" -p process.arch)" = "$(case "$(uname -m)" in arm64) echo arm64;; x86_64) echo x64;; esac)"
"$contents/MacOS/Campus" --self-test
