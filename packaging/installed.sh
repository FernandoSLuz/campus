#!/bin/bash
# System registration is exercised only on a clean, ephemeral hosted runner.
set -euo pipefail
shopt -s nullglob
test "${GITHUB_ACTIONS:-}" = true
test "${RUNNER_ENVIRONMENT:-}" = github-hosted
profile=$(mktemp -d)
trap 'rm -rf -- "$profile"' EXIT
phase=seed
case "$RUNNER_OS" in
  macOS)
    app=/Applications/Campus.app
    test ! -e "$app" && test ! -L "$app" || exit 1
    old=(dist/previous/*.pkg)
    new=(dist/release/*.pkg)
    test "${#old[@]}" = 1 && test "${#new[@]}" = 1 || exit 1
    for pkg in "${old[@]}" "${new[@]}"; do
      if [[ "$pkg" == dist/release/* ]]; then
        # Check the actual replacement, including files absent in the new app.
        sudo -n touch "$app/Contents/Resources/previous-only"
        before=$(stat -f '%u:%g:%Lp' /Applications)
      fi
      sudo -n installer -pkg "$pkg" -target /
      test ! -e "$app/Contents/Resources/previous-only"
      if [[ "$pkg" == dist/release/* ]]; then
        test "$before" = "$(stat -f '%u:%g:%Lp' /Applications)"
      fi
      "$app/Contents/MacOS/Campus" --self-test
      "$app/Contents/Resources/runtime/node" packaging/check-state.mjs "$profile" "$phase"
      phase=check
      version=$("$app/Contents/Resources/runtime/node" -p "require('$app/Contents/Resources/app/package.json').version")
      test "$(basename "$pkg")" = "Campus-$version-macOS-universal.pkg"
    done
    identifier=$(/usr/libexec/PlistBuddy -c 'Print :CFBundleIdentifier' "$app/Contents/Info.plist")
    pkgutil --pkg-info "$identifier.pkg"
    sudo -n mv "$app" "$RUNNER_TEMP/Campus-tested.app"
    sudo -n pkgutil --forget "$identifier.pkg"
    test ! -e "$app"
    ;;
  Linux)
    test ! -e /opt/campus && test ! -L /opt/campus || exit 1
    test ! -e /usr/bin/campus && test ! -L /usr/bin/campus || exit 1
    case "$(dpkg --print-architecture)" in
      amd64) arch=x64 ;;
      arm64) arch=arm64 ;;
      *) exit 1 ;;
    esac
    old=(dist/previous/*-"$arch".deb)
    new=(dist/release/*-"$arch".deb)
    test "${#old[@]}" = 1 && test "${#new[@]}" = 1 || exit 1
    for pkg in "${old[@]}" "${new[@]}"; do
      sudo -n apt-get install -y --no-install-recommends "./$pkg"
      campus --self-test
      /opt/campus/runtime/node packaging/check-state.mjs "$profile" "$phase"
      phase=check
      if [[ "$pkg" == dist/previous/* ]]; then printf "user note" | sudo -n tee /opt/campus/note.txt >/dev/null; fi
      test "$(cat /opt/campus/note.txt)" = "user note"
      version=$(/opt/campus/runtime/node -p "require('/opt/campus/app/package.json').version")
      test "$(basename "$pkg")" = "Campus-$version-Linux-$arch.deb"
      test -z "$(dpkg -V campus)"
    done
    sudo -n apt-get remove -y campus
    test ! -e /usr/bin/campus && test ! -e /opt/campus/app || exit 1
    test "$(cat /opt/campus/note.txt)" = "user note"
    sudo -n rm /opt/campus/note.txt
    sudo -n rmdir /opt/campus
    # A fresh installation with no personal files should leave no program tree.
    sudo -n apt-get install -y --no-install-recommends "./${new[0]}"
    campus --self-test
    sudo -n apt-get remove -y campus
    test ! -e /opt/campus && test ! -e /usr/bin/campus || exit 1
    ;;
  *) exit 1 ;;
esac
test -s "$profile/campus/livro.json"
echo "PASS native install, upgrade, relaunch and removal"
