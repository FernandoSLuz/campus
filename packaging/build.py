#!/usr/bin/env python3
"""Build Campus from an explicit file manifest. No local profile is copied."""

import argparse
import os
import platform
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

from downloads import (
    ARCHES, PACKAGE, ROOT, TARGETS, VERSION,
    browser_files, browser_tree, build_site, check_sdk, downloads, manifest, write_zip,
)
from toolchain import Chain

DIST = ROOT / "dist"


def stage(destination, site):
    for name in [*PACKAGE["files"], "package.json"]:
        source = ROOT / name
        if (
            not source.is_file()
            or not source.resolve().is_relative_to(ROOT)
            or source.resolve() != source
        ):
            raise ValueError(f"Expected a regular package file {name!r}")
        target = destination / name
        target.parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(source, target)
        if name in PACKAGE["bin"].values() or name.startswith("bin/"):
            target.chmod(0o755)
    # Ship the same Three.js modules as the static build, plus its license.
    three = destination / "node_modules/three"
    shutil.copytree(site / "three", three)
    for name in ["package.json", "LICENSE"]:
        shutil.copyfile(ROOT / "node_modules/three" / name, three / name)


def web(out, site):
    with tempfile.TemporaryDirectory(dir=out.parent) as tmp:
        scratch = Path(tmp)
        for name, (kind, _) in downloads(["web"]).items():
            target = out / name
            if kind == "offline":
                subprocess.run([sys.executable, ROOT / "packaging/offline.py", target, site], check=True)
            elif kind == "sdk":
                subprocess.run(
                    [shutil.which("npm") or "npm", "pack", "--ignore-scripts", "--offline", "--pack-destination", scratch, "--silent"],
                    cwd=ROOT, check=True,
                )
                (package,) = scratch.glob("*.tgz")
                check_sdk(package)
                package.rename(target)
            else:
                tree = browser_tree(kind, scratch, site)
                write_zip(target, browser_files(kind, tree))


def check_host(targets):
    if targets != ["web"] and (platform.system(), platform.machine()) != (
        "Linux",
        "x86_64",
    ):
        raise RuntimeError("Use Linux x86-64 to build or inspect native packages.")


def build(args):
    os.chdir(ROOT)
    os.umask(0o022)
    DIST.mkdir(exist_ok=True)
    targets = TARGETS if args.target == "all" else [args.target]
    check_host(targets)
    with tempfile.TemporaryDirectory(dir=DIST, prefix="campus-") as tmp:
        temp = Path(tmp)
        site = build_site(temp)
        # Test the allowlisted runtime, not the checkout, before generating
        # any archive. Relative imports must also resolve inside the package.
        app = temp / "app"
        stage(app, site)
        subprocess.run(["node", "desktop/start.mjs", "--self-test"], cwd=app, check=True, timeout=60)
        outputs = temp / "output"
        outputs.mkdir()
        if "web" in targets:
            web(outputs, site)
        if targets != ["web"]:
            chain = Chain(args.cache, temp, args.offline)
            from platforms import linux, macos, windows

            for key, package in (
                ("windows", windows),
                ("linux", linux),
                ("macos", macos),
            ):
                if key in targets:
                    print("Building", key, flush=True)
                    work = temp / key
                    work.mkdir()
                    package(chain, app, work, outputs, VERSION, ARCHES)
        names = sorted(outputs.iterdir())
        manifest(outputs, downloads(targets), verify=False)
        destination = (
            args.out or DIST / ("release" if args.target == "all" else args.target)
        ).resolve()
        destination.mkdir(exist_ok=True, parents=True)
        # A mixed version directory must never be uploaded as a release.
        stale = {p.name for p in destination.iterdir()} - {
            p.name for p in outputs.iterdir()
        }
        if stale:
            raise ValueError(
                f"Use an empty --out directory. Unexpected files: {sorted(stale)}"
            )
        for file in destination.iterdir():
            if file.is_symlink() or not file.is_file():
                raise ValueError(f"Cannot replace a link or directory: {file.name}")
        for file in [*names, outputs / "SHA256SUMS"]:
            shutil.move(file, destination / file.name)
        print(f"Created {len(names)} downloads and SHA256SUMS in {destination}")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--target", choices=(*TARGETS, "all"), default="all")
    parser.add_argument("--cache", type=Path, default=DIST / "toolchain")
    parser.add_argument("--out", type=Path)
    parser.add_argument(
        "--offline",
        action="store_true",
        help="Use previously downloaded, verified archives only",
    )
    build(parser.parse_args())
