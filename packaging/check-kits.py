#!/usr/bin/env python3
"""Exercise the exact release archives in an empty host outside the repository."""

import argparse
import json
import subprocess
import tempfile
import zipfile
from pathlib import Path

from downloads import (
    PACKAGE, ROOT, TARGETS, browser_files, check_sdk, check_zip, downloads, manifest,
)


def check_kits(directory, web_only):
    items = downloads(["web"] if web_only else TARGETS)
    manifest(directory, items, verify=True)
    files = {kind: directory / name for name, (kind, arch) in items.items() if arch is None}
    check_sdk(files["sdk"])
    with tempfile.TemporaryDirectory(prefix="Campus host ") as temporary:
        host = Path(temporary)

        def run(*args):
            subprocess.run(args, cwd=host, check=True)

        # Start with exactly the dependency and resolved integrity from npm ci.
        # This also works with a fresh CI cache containing no registry metadata.
        app = {"name": "sample-host", "private": True, "dependencies": PACKAGE["dependencies"]}
        lock = json.loads((ROOT / "package-lock.json").read_text())
        lock["name"] = app["name"]
        lock["packages"][""] = app
        (host / "package.json").write_text(json.dumps(app))
        (host / "package-lock.json").write_text(json.dumps(lock))
        flags = ["--offline", "--ignore-scripts", "--no-audit", "--no-fund"]
        run("npm", "ci", *flags)
        run("npm", "install", *flags, files["sdk"])
        run("node", "--input-type=module", "-e", """
            import assert from "node:assert/strict";
            import { validateSnapshot, startCampus } from "campus/api";
            import { mountCampus } from "campus/embed";
            import snapshot from "./node_modules/campus/examples/snapshot/workspace.json" with {type:"json"};
            assert.equal(typeof mountCampus, "function");
            assert.deepEqual(validateSnapshot(snapshot), snapshot);
            const host = await startCampus(snapshot);
            try {
              const get = async () => (await fetch(new URL("/mundo", host.url))).json();
              assert.equal((await get()).sourceName, snapshot.name);
              host.update({ ...snapshot, name: "A fresh host" });
              assert.equal((await get()).sourceName, "A fresh host");
              assert.equal((await fetch(new URL("/prompt", host.url), {method:"POST"})).status, 405);
            } finally { await host.close(); }
        """)
        cli = host / "node_modules/.bin/campus"
        package = host / "node_modules/campus"
        run(cli, "snapshot", package / "examples/snapshot/workspace.json", "--check")
        for kind, arg in (("embed", []), ("example", ["--example"])):
            tree = host / kind
            run(cli, "build-embed", tree, *arg)
            check_zip(files[kind], browser_files(kind, tree))
        # Extract only after checking every name, type, size and byte.
        web = host / "web"
        run("node", ROOT / "scripts/montar-site.mjs", web)
        check_zip(files["web"], browser_files("web", web))
        published = host / "published"
        for kind in ("embed", "example", "web"):
            with zipfile.ZipFile(files[kind]) as archive:
                archive.extractall(published / "web" if kind == "web" else published)
        run("node", ROOT / "provas/app/embed.mjs", published / "campus-example", published / "campus", package)
        run("node", ROOT / "provas/site/provar.mjs", published / "web")
        run("node", ROOT / "provas/app/offline.mjs", files["offline"])
    print("Verified the installed SDK and both embed archives")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("directory", type=Path, nargs="?", default=ROOT / "dist/release")
    parser.add_argument("--web-only", action="store_true")
    args = parser.parse_args()
    check_kits(args.directory.resolve(), args.web_only)
