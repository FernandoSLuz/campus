# Campus product page

This is the source of the public download page. It serves four still screenshots of fictional projects, installation links and integration guidance. It does not run the Campus viewer, discover tools, connect to a service, collect analytics or send prompts. The application’s separate static build is **not** the product page.

## Check the page

Use Python 3.11 or newer, Node.js 24 or 26 and a clean checkout. From the repository root, run the following.

```sh
npm ci --ignore-scripts
node website/check.mjs
python3 -B website/build.py dist/product
```

Set `CHROMIUM` to your Chrome or Chromium executable if needed. The check loads the page at a nested path and exercises the screenshot controls, installer links, guide headings, mobile layout, platform hints and navigation with scripts disabled. It simulates repeated copy requests, denied clipboard access and out-of-order results without touching the system clipboard. The builder expects a new directory. It never deletes a previous build.

## Publish after release verification

1. Work from the approved tag. For a documentation or product page correction after release, use a reviewed commit based on that tag. Check that the package version, runtime, download inventory and assets are unchanged. The page links to the maintained guides on `main` so visitors receive corrections after a release. Merge the guides before deploying the page. Keep them accurate for the public downloads until the next release. If a correction affects published release instructions, link the release notes to the reviewed guide commit. Keep downloads, the license and third-party notices pinned to the original tag.
2. Download the published files and `SHA256SUMS` into a new directory. Compare the manifest with the verified draft before building.
3. Run `python3 -B website/build.py dist/verified-page --release path/to/verified-downloads`. The builder checks every file, the release version and the exact download list. Check the published tag and the browser page separately.
4. Review the nine generated files. Publish only the contents of `dist/verified-page/` to the root of the separate `gh-pages` branch, including `.nojekyll`. Preserve branch history. Never publish the source checkout, a developer profile, `dist-site`, a host example or a session export.
5. Verify the live site anonymously. Confirm the developer credit matches the MIT license and third-party notices open for the release tag. Check the downloaded HTML, scripts, CSS and images against the reviewed files, the release assets and each documentation link. Keep the previous site commit available for rollback.
