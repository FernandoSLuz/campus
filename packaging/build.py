#!/usr/bin/env python3
"""Build Campus from an explicit file manifest. No local profile is copied."""

import argparse
import json
import os
import platform
import re
import shutil
import subprocess
import sys
import tempfile
import zipfile
from pathlib import Path

from toolchain import Chain, sha256

ROOT = Path(__file__).resolve().parents[1]
SITE = ROOT / "dist-site"
DIST = ROOT / "dist"
PACKAGE = json.loads((ROOT / "package.json").read_text())
VERSION = PACKAGE["version"]
PREFIX = "Campus-" + VERSION
TARGETS = ("web", "windows", "linux", "macos")
ARCHES = ("x64", "arm64")


def stage(destination):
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
    shutil.copytree(SITE / "three", three)
    for name in ["package.json", "LICENSE"]:
        shutil.copyfile(ROOT / "node_modules/three" / name, three / name)
    if (
        json.loads((three / "package.json").read_text())["version"]
        != PACKAGE["dependencies"]["three"]
    ):
        raise ValueError("Run npm ci before building")


def web(out):
    with zipfile.ZipFile(
        out / (PREFIX + "-Web.zip"), "w", zipfile.ZIP_DEFLATED, compresslevel=9
    ) as bundle:
        for f in sorted(SITE.rglob("*")):
            if f.is_symlink():
                raise ValueError("Unexpected symlink in static site")
            if f.is_file():
                bundle.write(f, f.relative_to(SITE))
    subprocess.run(
        [sys.executable, ROOT / "packaging/offline.py", out / (PREFIX + ".html")],
        check=True,
    )


def build(args):
    if not re.fullmatch(r"\d+\.\d+\.\d+(-rc\.\d+)?", VERSION):
        raise ValueError("Expected a stable or release candidate version")
    os.chdir(ROOT)
    os.umask(0o022)
    DIST.mkdir(exist_ok=True)
    targets = TARGETS if args.target == "all" else [args.target]
    if targets != ["web"] and (platform.system(), platform.machine()) != (
        "Linux",
        "x86_64",
    ):
        raise RuntimeError("Use the Linux x86-64 builder for native packages.")
    subprocess.run(["npm", "run", "site"], check=True)
    with tempfile.TemporaryDirectory(dir=DIST, prefix="campus-") as tmp:
        temp = Path(tmp)
        outputs = temp / "output"
        outputs.mkdir()
        if "web" in targets:
            web(outputs)
        if targets != ["web"]:
            chain = Chain(args.cache, temp, args.offline)
            app = temp / "app"
            stage(app)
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
        if not names:
            raise ValueError("Nothing to package")
        manifest = outputs / "SHA256SUMS"
        manifest.write_text("".join(f"{sha256(f)}  {f.name}\n" for f in names))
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
        for file in [*names, manifest]:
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
