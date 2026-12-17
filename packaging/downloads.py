"""The release contract shared by the builder, verifier and draft checks."""

import hashlib
import json
import re
import stat
import subprocess
import tarfile
import zipfile
from pathlib import Path

from toolchain import sha256

ROOT = Path(__file__).resolve().parents[1]
PACKAGE = json.loads((ROOT / "package.json").read_text(encoding="utf-8"))
VERSION = PACKAGE["version"]
if not re.fullmatch(r"[0-9]+\.[0-9]+\.[0-9]+(-rc\.[0-9]+)?", VERSION):
    raise ValueError("Expected a stable or release candidate version")
PREFIX = "Campus-" + VERSION
TARGETS = ("web", "windows", "linux", "macos")
ARCHES = ("x64", "arm64")
KITS = {"embed": "campus", "example": "campus-example"}


def downloads(targets):
    items = {}
    if "web" in targets:
        for suffix, kind in (
            (".html", "offline"),
            ("-Web.zip", "web"),
            ("-Embed.zip", "embed"),
            ("-Embed-Example.zip", "example"),
            ("-SDK.tgz", "sdk"),
        ):
            items[PREFIX + suffix] = kind, None
    for arch in ARCHES:
        if "windows" in targets:
            items[f"{PREFIX}-Windows-{arch}.exe"] = "windows", arch
        if "linux" in targets:
            for suffix in ("tar.gz", "deb", "rpm", "pkg.tar.zst"):
                items[f"{PREFIX}-Linux-{arch}.{suffix}"] = "linux", arch
    if "macos" in targets:
        items[PREFIX + "-macOS-universal.pkg"] = "macos", None
    if not items:
        raise ValueError("No release targets")
    return items


def manifest(folder, items, *, verify):
    required = set(items)
    if verify:
        required.add("SHA256SUMS")
    actual = {path.name for path in folder.iterdir()}
    if required != actual:
        raise ValueError(f"Incomplete or mixed release: {sorted(required ^ actual)}")
    for name in required:
        path = folder / name
        if path.is_symlink() or not path.is_file() or not path.stat().st_size:
            raise ValueError(f"Expected a regular, nonempty download: {name}")
    data = "".join(f"{sha256(folder / name)}  {name}\n" for name in sorted(items))
    record = folder / "SHA256SUMS"
    if verify:
        if record.read_bytes() != data.encode("ascii"):
            raise ValueError("Incorrect SHA-256 file")
    else:
        record.write_bytes(data.encode("ascii"))


def build_site(temp):
    """Build solely from this checkout. Ignore all previous browser output."""
    installed = json.loads((ROOT / "node_modules/three/package.json").read_text(encoding="utf-8"))["version"]
    lock = json.loads((ROOT / "package-lock.json").read_text(encoding="utf-8"))
    if installed != PACKAGE["dependencies"]["three"] or installed != lock["packages"]["node_modules/three"]["version"]:
        raise ValueError("Run npm ci before building")
    if VERSION != lock["version"] or VERSION != lock["packages"][""]["version"]:
        raise ValueError("Release version and lockfile disagree")
    site = temp / "site"
    subprocess.run(["node", ROOT / "scripts/montar-site.mjs", site], cwd=ROOT, check=True)
    return site


def browser_tree(kind, temp, site):
    if kind == "web":
        return site
    output = temp / KITS[kind]
    command = ["node", ROOT / "bin/campus.mjs", "build-embed", output]
    if kind == "example":
        command.append("--example")
    subprocess.run(command, cwd=ROOT, check=True)
    return output


def browser_files(kind, folder):
    result = {}
    for path in sorted(folder.rglob("*")):
        if path.is_symlink():
            raise ValueError(f"Unexpected link {path}")
        if path.is_dir():
            continue
        relative = path.relative_to(folder).as_posix()
        if not path.is_file() or relative.startswith(("servidor/", "desktop/", "interno/", "adaptadores/t3/")):
            raise ValueError(f"Unexpected browser file {path}")
        name = f"{KITS[kind]}/{relative}" if kind in KITS else relative
        result[name] = path
    if not result:
        raise ValueError("Empty browser archive")
    return result


def write_zip(output, files):
    # Fix member order, permissions and timestamps across independent builds.
    with zipfile.ZipFile(output, "x") as archive:
        for name, source in sorted(files.items()):
            meta = zipfile.ZipInfo(name)
            meta.create_system = 3
            meta.external_attr = (stat.S_IFREG | 0o644) << 16
            archive.writestr(meta, source.read_bytes(), zipfile.ZIP_DEFLATED, 9)


def check_zip(path, files):
    # Compare in place. An unexpected entry never becomes a local file.
    with zipfile.ZipFile(path) as archive:
        if sorted(archive.namelist()) != sorted(files):
            raise ValueError("Unexpected or missing browser files")
        for entry in archive.infolist():
            source = files[entry.filename]
            if ((entry.external_attr >> 16) != (stat.S_IFREG | 0o644)
                    or entry.file_size != source.stat().st_size
                    or archive.read(entry) != source.read_bytes()):
                raise ValueError(f"Unexpected browser file {entry.filename}")


def check_sdk(path):
    expected = {"package/" + name: ROOT / name for name in [*PACKAGE["files"], "package.json"]}
    with tarfile.open(path, "r:gz") as archive:
        if sorted(archive.getnames()) != sorted(expected):
            raise ValueError("Unexpected or missing SDK files")
        for item in archive:
            source = expected[item.name]
            mode = 0o755 if item.name.startswith("package/bin/") or source.stat().st_mode & 0o111 else 0o644
            if (not item.isfile() or item.mode != mode or source.is_symlink() or source.resolve() != source
                    or not source.is_relative_to(ROOT) or item.size != source.stat().st_size
                    or sha256(source) != hashlib.file_digest(archive.extractfile(item), "sha256").hexdigest()):
                raise ValueError(f"Unexpected SDK file {item.name}")

if __name__ == "__main__":
    print(len(downloads(TARGETS)))
