#!/usr/bin/env python3
"""Verify exactly the candidate we built, including the copies inside installers."""

import argparse
import os
import plistlib
import shutil
import struct
import subprocess
import sys
import tempfile
from pathlib import Path
from xml.etree import ElementTree as xml

from build import DIST, check_host, stage
from downloads import (
    ARCHES, TARGETS, VERSION, browser_files, browser_tree, build_site, check_sdk, check_zip,
    downloads, manifest,
)
from platforms import numeric
from toolchain import Chain, sha256

if not __debug__:
    raise RuntimeError("Do not optimize away the release checks")


def contents(root):
    files = {}
    for f in root.rglob("*"):
        if f.is_symlink():
            raise ValueError(f"Unexpected link {f}")
        if f.is_file():
            files[f.relative_to(root).as_posix()] = sha256(f)
    return files


def compare(root, expected):
    actual = contents(root)
    differences = sorted(
        key
        for key in set(actual) | set(expected)
        if actual.get(key) != expected.get(key)
    )
    if differences:
        raise ValueError(
            f"Changed or unexpected files under {root.name}: {differences[:6]}"
        )


def check_offline(path, out, site):
    offline = out / "Campus.html"
    subprocess.run(
        [sys.executable, Path(__file__).with_name("offline.py"), offline, site],
        check=True,
    )
    if sha256(offline) != sha256(path):
        raise ValueError("Changed offline demo")


def unpack(archive, directory):
    subprocess.run(
        ["bsdtar", "--no-same-owner", "-xf", archive, "-C", directory], check=True
    )


def check_linux(path, arch, out, expected, runtime, arm_root):
    if path.suffix == ".deb":
        names = subprocess.check_output(["ar", "t", path], text=True).splitlines()
        (payload,) = [name for name in names if name.startswith("data.tar.")]
        (header,) = [name for name in names if name.startswith("control.tar.")]
        ctl = subprocess.check_output(
            ["bsdtar", "-xOf", "-", "./control"],
            input=subprocess.check_output(["ar", "p", path, header]),
        ).decode()
        assert (
            "Package: campus\n" in ctl
            and "Version: " + VERSION.replace("-rc.", "~rc.") + "-1\n" in ctl
            and "Architecture: " + ("amd64" if arch == "x64" else "arm64") + "\n" in ctl
        )
        with tempfile.NamedTemporaryFile(dir=out.parent) as f:
            subprocess.run(["ar", "p", path, payload], stdout=f, check=True)
            unpack(f.name, out)
    else:
        unpack(path, out)
    if path.suffix == ".rpm":
        # Extraction creates missing parents. Only explicit entries are removed
        # by RPM on uninstall, so inspect the archive before accepting it.
        names = subprocess.check_output(["bsdtar", "-tf", path], text=True)
        entries = {name.removeprefix("./").rstrip("/") for name in names.splitlines()}
        for folder in ("opt/campus", "usr/share/licenses/campus"):
            assert folder in entries and (out / folder).is_dir(), (
                f"RPM does not own /{folder}"
            )
    if path.suffix == ".zst":
        info = (out / ".PKGINFO").read_text()
        assert (
            "pkgname = campus\n" in info
            and "pkgver = " + VERSION.replace("-rc.", "rc") + "-1\n" in info
            and "arch = " + ("x86_64" if arch == "x64" else "aarch64") + "\n" in info
        )
    if path.suffix == ".gz":
        root = out / "Campus"
        launcher = root / "Campus"
    else:
        root = out / "opt/campus"
        launcher = out / "usr/bin/campus"
        subprocess.run(
            ["desktop-file-validate", out / "usr/share/applications/campus.desktop"],
            check=True,
        )
        assert (out / "usr/share/icons/hicolor/scalable/apps/campus.svg").is_file()
    compare(root / "app", expected)
    compare(root / "runtime", runtime)
    assert os.access(launcher, os.X_OK) and os.access(root / "runtime/node", os.X_OK)
    with (root / "runtime/node").open("rb") as binary:
        header = binary.read(20)
    assert (
        header[:4] == b"\x7fELF"
        and int.from_bytes(header[18:20], "little") == {"x64": 62, "arm64": 183}[arch]
    )
    if arch == "x64" or arm_root:
        env = {**os.environ}
        if arch == "arm64":
            env["QEMU_LD_PREFIX"] = str(arm_root.resolve())
        subprocess.run(
            [launcher, "--self-test"], cwd=out, check=True, env=env, timeout=90
        )
        assert b"Campus" in subprocess.check_output(
            [launcher, "--help"], cwd=out, env=env, timeout=90
        )


def check_windows(path, out, expected, runtime, extractor):
    subprocess.run(
        [extractor, "x", "-y", "-o" + str(out), path],
        check=True,
        stdout=subprocess.DEVNULL,
    )
    plugins = out / "$PLUGINSDIR"
    extras = {"modern-wizard.bmp", "nsDialogs.dll", "System.dll", "nsExec.dll", "upgrade.cjs"}
    if list(out.iterdir()) != [plugins] or plugins.is_symlink() or not plugins.is_dir():
        raise ValueError("Unexpected installer root")
    if {f.name for f in plugins.iterdir()} != extras | {"payload"}:
        raise ValueError("Unexpected installer plugin inventory")
    for name in extras:
        entry = plugins / name
        if entry.is_symlink() or not entry.is_file():
            raise ValueError(f"Expected a regular installer file: {name}")
    assert sha256(plugins / "upgrade.cjs") == sha256(Path(__file__).with_name("windows") / "upgrade.cjs")
    payload = plugins / "payload"
    if payload.is_symlink() or not payload.is_dir():
        raise ValueError("Invalid payload directory")
    names = {f.name for f in payload.iterdir()}
    required = {"app", "runtime", "Campus.exe", "Uninstall.exe"}
    if names != required:
        raise ValueError(
            f"Unexpected Windows payload in {path.name}: "
            f"missing {sorted(required - names)}, extra {sorted(names - required)}"
        )
    for name, matches in (("app", expected), ("runtime", runtime)):
        directory = payload / name
        if directory.is_symlink() or not directory.is_dir():
            raise ValueError(f"Invalid payload directory: {name}")
        compare(directory, matches)
    for name in ("Campus.exe", "Uninstall.exe"):
        program = payload / name
        if program.is_symlink() or not program.is_file():
            raise ValueError(f"Expected a regular executable: {name}")
        with program.open("rb") as binary:
            header = binary.read(64)
            if len(header) != 64 or header[:2] != b"MZ":
                raise ValueError(f"Invalid executable: {name}")
            binary.seek(int.from_bytes(header[60:64], "little"))
            if binary.read(4) != b"PE\0\0":
                raise ValueError(f"Invalid PE header: {name}")


def check_mac(path, out, expected, chain):
    unpack(path, out)
    assert {f.name for f in out.iterdir()} == {"Payload", "PackageInfo", "Bom"}
    package = xml.parse(out / "PackageInfo").getroot()
    assert package.get("install-location") == "/Applications" and package.get(
        "version"
    ) == numeric(VERSION)
    payload = out / "payload"
    payload.mkdir()
    unpack(out / "Payload", payload)
    entries = {".", *("./" + str(f.relative_to(payload)) for f in payload.rglob("*"))}
    assert int(package.find("payload").get("numberOfFiles")) == len(entries)
    assert entries == bom_paths((out / "Bom").read_bytes())
    bundle = payload / "Campus.app/Contents"
    plist = plistlib.loads((bundle / "Info.plist").read_bytes())
    assert plist["CFBundleName"] == "Campus" and plist["CFBundleExecutable"] == "Campus"
    assert package.get("overwrite-permissions") == "false"
    declaration = package.find("bundle")
    assert declaration.get("path") == "./Campus.app"
    for key, field in (("id", "CFBundleIdentifier"), ("CFBundleVersion", "CFBundleVersion")):
        assert declaration.get(key) == plist[field]
    for policy in ("bundle-version", "upgrade-bundle", "strict-identifier"):
        assert package.find(policy + "/bundle").get("id") == plist["CFBundleIdentifier"]
    assert os.access(bundle / "MacOS/Campus", os.X_OK)
    compare(bundle / "Resources/app", expected)
    node = bundle / "Resources/runtime/node"
    assert os.access(node, os.X_OK)
    # Check both Mach-O slices against the original signed Node binaries.
    with node.open("rb") as binary:
        assert struct.unpack(">II", binary.read(8)) == (0xCAFEBABE, 2)
        headers = [struct.unpack(">IIIII", binary.read(20)) for _ in ARCHES]
        assert {h[0] for h in headers} == {0x1000007, 0x100000C}
        for cpu, _, offset, size, align in headers:
            assert offset % (1 << align) == 0
            arch = "x64" if cpu == 0x1000007 else "arm64"
            original = chain.runtime("darwin", arch, out / arch)
            assert sha256(original.parent / "LICENSE.txt") == sha256(
                node.parent / "LICENSE.txt"
            )
            assert original.stat().st_size == size
            binary.seek(offset)
            with original.open("rb") as source:
                while chunk := source.read(1 << 20):
                    assert binary.read(len(chunk)) == chunk


def bom_paths(data):
    """Read the Paths tree independently from the BOM writer."""

    def read(fmt, at):
        return struct.unpack_from(">" + fmt, data, at)

    magic, version, _, index, _, variables, _ = read("8s6I", 0)
    assert magic == b"BOMStore" and version == 1

    def block(key):
        address, length = read("II", index + 4 + key * 8)
        assert address + length <= len(data)
        return address

    (count,) = read("I", variables)
    var = variables + 4
    for _ in range(count):
        key, size = read("IB", var)
        if data[var + 5 : var + 5 + size] == b"Paths":
            break
        var += 5 + size
    else:
        raise ValueError("Missing BOM Paths")
    tree, _, child, _, length = read("4s4I", block(key))
    assert tree == b"tree"
    paths = {}
    visited = set()
    while child:
        assert child not in visited
        visited.add(child)
        start = block(child)
        leaf, items, following, _ = read("HHII", start)
        if not leaf:
            (child,) = read("I", start + 12)
            continue
        for i in range(items):
            label, record = read("II", start + 12 + i * 8)
            identifier, info = read("II", block(label))
            _, _, _, _, owner, group = read("BBHHII", block(info))
            assert (owner, group) == (0, 80)
            name = block(record)
            (parent,) = read("I", name)
            basename = data[name + 4 : data.index(0, name + 4)].decode()
            paths[identifier] = (paths[parent] + "/" if parent else "") + basename
        child = following
    assert len(paths) == length
    return set(paths.values())


def verify(args):
    folder = args.directory.resolve()
    targets = TARGETS if args.target == "all" else [args.target]
    check_host(targets)
    checks = downloads(targets)
    manifest(folder, checks, verify=True)
    DIST.mkdir(exist_ok=True)
    with tempfile.TemporaryDirectory(dir=DIST, prefix="verify-") as where:
        root = Path(where)
        chain = Chain(args.cache, root, args.offline)
        site = build_site(root)
        stage(root / "app", site)
        expected = contents(root / "app")
        extractor = chain.sevenzip() if "windows" in targets else None
        runtimes = {}
        for name, (system, arch) in checks.items():
            path = folder / name
            print("Verifying", name, flush=True)
            if arch is not None and (system, arch) not in runtimes:
                original = chain.runtime(
                    "win" if system == "windows" else system,
                    arch,
                    root / (system + arch),
                )
                runtimes[system, arch] = contents(original.parent)
                shutil.rmtree(original.parent)
            with tempfile.TemporaryDirectory(
                dir=root, prefix="Installed Campus "
            ) as install:
                dest = Path(install)
                if system == "offline":
                    check_offline(path, dest, site)
                elif system == "sdk":
                    check_sdk(path)
                elif system in {"web", "embed", "example"}:
                    check_zip(path, browser_files(system, browser_tree(system, dest, site)))
                elif system == "linux":
                    check_linux(
                        path,
                        arch,
                        dest,
                        expected,
                        runtimes[system, arch],
                        args.arm_root,
                    )
                elif system == "windows":
                    check_windows(path, dest, expected, runtimes[system, arch], extractor)
                else:
                    check_mac(path, dest, expected, chain)
    print("Verified all", len(checks), "downloads")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("directory", type=Path, nargs="?", default=DIST / "release")
    parser.add_argument("--target", choices=(*TARGETS, "all"), default="all")
    parser.add_argument("--cache", type=Path, default=DIST / "toolchain")
    parser.add_argument("--offline", action="store_true")
    parser.add_argument(
        "--arm-root",
        type=Path,
        help="Optional ARM64 sysroot for a host with QEMU binfmt enabled",
    )
    verify(parser.parse_args())
