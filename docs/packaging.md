# Build and verify a Campus release

A source checkout can run Campus directly on the user's computer. The **release builder** runs on x86-64 Linux and produces the desktop packages, two demo downloads and three integration kits. There is no signing key, provider login, cloud build service or app store account in the build.

## Before building

Use a clean checkout, Node.js 24, npm and Python 3.12 or later. An Ubuntu 24.04 builder needs these tools in addition to the runtime.

```sh
sudo apt-get install binutils build-essential cpio curl desktop-file-utils gzip imagemagick libarchive-tools librsvg2-bin llvm
npm ci --ignore-scripts
npm run check
npm run test:browser
npm run test:tool-views
```

The browser checks need Chrome or Chromium. Set `CHROMIUM` to its executable if needed. Only fictional records are used. The static site and standalone HTML can be built independently with `npm run offline` and tested with `npm run test:offline`.

## Make the packages

```sh
npm run package
npm run verify:package -- --offline
python3 -m unittest discover -s packaging
python3 packaging/check-kits.py
(cd dist/release && sha256sum --check SHA256SUMS)
```

The first build downloads the pinned Node.js archives, nFPM, NSIS, 7-Zip, xar, its libraries and bomutils. The Windows verification step uses the pinned 7-Zip executable because older versions can skip the NSIS uninstaller during extraction. The builder verifies every archive against `packaging/toolchain.json` before use. The cache is in `dist/toolchain`. Use `--cache /path/to/cache` to reuse a verified cache and `--offline` to refuse downloads. Build tools and staging trees are temporary. Only the explicit `package.json` file list, the Three.js subset, licenses, runtime and platform launchers are packaged. Never copy a user's workspace, home directory or environment file into staging.

For a single target, use `npm run package -- --target windows`, then `npm run verify:package -- dist/windows --target windows --offline`. Other target names are `linux`, `macos` and `web`. Pick a new empty `--out` directory when changing versions. The full output contains a standalone HTML file, a static web ZIP, two Windows installers, a universal macOS package, and DEB, RPM, Arch and portable Linux packages for x64 and ARM64. The three integration kits complete the set of 16 downloads. Keep `SHA256SUMS` with them.

| Kit | What the host receives |
| --- | --- |
| `-Embed.zip` | A `campus/` directory of static files for a same-origin [embedded view](embed.md) |
| `-Embed-Example.zip` | An independent `campus-example/` directory with a working fictional editor |
| `-SDK.tgz` | The local npm package with the [Snapshot API](integration.md), browser entry point, types, schema and builder. No npm publication is needed. |

`packaging/downloads.py` defines the complete file list. Both build and verification reject unexpected files. The verifier checks names, file types and contents inside the kits. The Linux consumer test reuses the exact Three.js cache seeded by `npm ci`, then installs the SDK offline without lifecycle scripts. A first-time npm user needs registry access or that dependency in cache. The test starts the installed API and CLI, compares generated files against both embed ZIPs and loads the extracted example, production viewer, website and downloaded HTML in Chromium. To test just these five web downloads, run `python3 packaging/check-kits.py dist/web --web-only` after building and verifying the `web` target.

The verifier compares each extracted app with the source manifest and its bundled runtime with the upstream archive. It checks Linux executability and desktop entries, the macOS installer file list and both Mach-O slices. On Linux x64 it executes each Linux x64 launcher. With an existing QEMU ARM64 binfmt registration and a compatible sysroot, add `--arm-root /path/to/sysroot` for emulated ARM tests. Cross-inspection is only one part of validation. Run the matching Windows, macOS and Linux checks before distributing an installer.

## Release procedure

1. Update the version in `package.json` and its lockfile. Check the download links in the [README](../README.md) and [install guide](install.md) as well as toolchain pins and notices. Switch links to the new version only when its assets are public. Check dependency hashes against their publishers and review any change to the file allowlist.
2. Run the manual **Campus release** workflow for the reviewed commit. It builds and tests artifacts without creating a release. Check install, upgrade, relaunch and removal on each hosted architecture, including Windows registration. The previous Windows, macOS and Debian downloads are pinned in `packaging/previous.sha256`. The installed runtimes write and reopen a fictional room registry in a disposable profile. Native checks also cover removal from clean program folders, including the registered Windows command. Check the other Linux packages, offline file, monitor, archive and destinations. Verify the funding link and credits.
3. After approval, run `node -p "'v' + require('./package.json').version"` in the verified checkout. Use the printed value as the tag for the tested commit. Pushing that tag runs the full checks again. A failed job blocks creation of the draft. The native jobs and draft step compare the downloaded checksum file with the digest recorded by the package job before trusting it.
4. Inspect the GitHub draft, notes, SHA-256 file and download names. A candidate version remains marked as a prerelease. If signing or notarization is added later, perform it before calculating checksums and rerun the platform checks on the final bytes.
5. Publish only after explicit review. Never reuse a public version tag or silently replace its archives. Fixes get a new version. Keep source, release downloads and the public website in separate review steps.

The Windows and macOS previews are unsigned. This workflow does not publish npm packages, create repositories, deploy the site or change host credentials.
