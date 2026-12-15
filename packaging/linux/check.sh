#!/bin/bash
set -euo pipefail
shopt -s nullglob
release="$(realpath "${1:?Pass the directory containing the downloads}")"
stage="$(mktemp -d)"
trap 'rm -rf "$stage"' EXIT
case "$(uname -m)" in
  x86_64) arch=x64 ;;
  aarch64) arch=arm64 ;;
  *) exit 1 ;;
esac
for ext in deb rpm pkg.tar.zst tar.gz; do
  files=("$release"/Campus-*-Linux-"$arch.$ext")
  test "${#files[@]}" = 1
  file="${files[0]}"
  folder="$stage/Check Campus $ext"
  mkdir "$folder"
  launcher="$folder/usr/bin/campus"
  if [ "$ext" = deb ]; then
    dpkg-deb --info "$file"
    dpkg-deb --extract "$file" "$folder"
  else
    if [ "$ext" = rpm ]; then
      name=${file##*/}
      version=${name#Campus-}
      version=${version%-Linux-*}
      expected="campus ${version/-rc./\~rc.}-1 $(uname -m)"
      test "$(rpm -qp --queryformat '%{NAME} %{VERSION}-%{RELEASE} %{ARCH}' "$file")" = "$expected"
      rpm -qpl "$file" > "$stage/owned.txt"
      grep -Fxq /opt/campus "$stage/owned.txt"
      grep -Fxq /usr/share/licenses/campus "$stage/owned.txt"
    fi
    bsdtar --no-same-owner -xf "$file" -C "$folder"
    if [ "$ext" = tar.gz ]; then launcher="$folder/Campus/Campus"; fi
  fi
  "$launcher" --self-test
  "$launcher" --help > "$stage/help.txt"
  grep -q Campus "$stage/help.txt"
done
