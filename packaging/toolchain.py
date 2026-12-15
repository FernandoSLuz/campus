"""Pinned cross-build tools, unpacked in temporary storage without root."""

import hashlib
import json
import shutil
import subprocess
import tarfile
import tempfile
import zipfile
from pathlib import Path

TOOLS = json.loads(Path(__file__).with_name("toolchain.json").read_text())


def sha256(path):
    with path.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


class Chain:
    def __init__(self, cache, temporary, offline=False):
        self.cache = cache.resolve()
        self.root = temporary / "build-tools"
        self.offline = offline
        self.cache.mkdir(exist_ok=True, parents=True)
        self.root.mkdir()
        self.installed = set()

    def archive(self, key):
        entry = TOOLS[key]
        url = entry["url"]
        basename = {"nfpm": "nfpm.tgz", "bomutils": "bomutils.tar.gz"}.get(
            key, url.rsplit("/", 1)[1]
        )
        path = self.cache / basename
        if not path.exists():
            if self.offline:
                raise FileNotFoundError(f"Missing cached archive for {key}")
            print(f"Fetching {key}", flush=True)
            with tempfile.NamedTemporaryFile(dir=self.cache) as download:
                subprocess.run(
                    [
                        "curl",
                        "--fail",
                        "--silent",
                        "--show-error",
                        "--location",
                        "--proto",
                        "=https",
                        "--retry",
                        "3",
                        "--max-time",
                        "300",
                        "--output",
                        download.name,
                        url,
                    ],
                    check=True,
                )
                if sha256(Path(download.name)) != entry["sha256"]:
                    raise ValueError(f"SHA-256 mismatch for {key}")
                path.hardlink_to(Path(download.name))
        if path.is_symlink() or sha256(path) != entry["sha256"]:
            raise ValueError(f"Bad cache entry {path}. Remove it before retrying.")
        return path

    def debs(self, *keys):
        for key in keys:
            if key in self.installed:
                continue
            archive = self.archive(key)
            members = subprocess.check_output(
                ["ar", "t", archive], text=True
            ).splitlines()
            (data,) = [part for part in members if part.startswith("data.tar.")]
            with tempfile.TemporaryFile() as tar:
                subprocess.run(["ar", "p", archive, data], stdout=tar, check=True)
                tar.seek(0)
                subprocess.run(
                    ["bsdtar", "--no-same-owner", "-xf", "-", "-C", self.root],
                    stdin=tar,
                    check=True,
                )
            self.installed.add(key)
        return self.root / "usr"

    def sevenzip(self):
        with tarfile.open(self.archive("7zip")) as archive:
            binary = archive.getmember("7zz")
            if not binary.isfile():
                raise ValueError("Expected a regular 7zz executable")
            archive.extract(binary, self.root, filter="data")
        path = self.root / "7zz"
        path.chmod(0o755)
        return path

    def nfpm(self):
        with tarfile.open(self.archive("nfpm")) as archive:
            archive.extract("nfpm", self.root, filter="data")
        return self.root / "nfpm"

    def bom(self):
        with tarfile.open(self.archive("bomutils")) as archive:
            archive.extractall(self.root, filter="data")
        (source,) = self.root.glob("bomutils-*")
        subprocess.run(["make", "-s", "-j2"], cwd=source, check=True)
        return source / "build/bin"

    def runtime(self, system, arch, dest):
        archive = self.archive(f"node-{system}-{arch}")
        dest.mkdir(parents=True, exist_ok=True)
        windows = system == "win"
        name = "node.exe" if windows else "node"
        prefix = archive.name.removesuffix(".zip").removesuffix(".tar.xz") + "/"
        expected = {
            prefix + ("node.exe" if windows else "bin/node"): dest / name,
            prefix + "LICENSE": dest / "LICENSE.txt",
        }
        if windows:
            with zipfile.ZipFile(archive) as z:
                for key, out in expected.items():
                    with z.open(key) as src, out.open("wb") as output:
                        shutil.copyfileobj(src, output)
        else:
            with tarfile.open(archive, "r|xz") as tar:
                for member in tar:
                    if member.name in expected and member.isfile():
                        with (
                            tar.extractfile(member) as src,
                            expected[member.name].open("wb") as output,
                        ):
                            shutil.copyfileobj(src, output)
        if any(
            not out.is_file() or not out.stat().st_size for out in expected.values()
        ):
            raise ValueError(f"Incomplete Node runtime for {system} {arch}")
        (dest / name).chmod(0o755)
        return dest / name
