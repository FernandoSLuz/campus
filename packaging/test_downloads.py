"""Run with python3 -m unittest discover -s packaging."""

import io
import tarfile
import tempfile
import unittest
import warnings
import zipfile
from pathlib import Path
from unittest.mock import patch

import downloads as release


class ReleaseTests(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name).resolve()
        self.out = self.root / "release"
        self.out.mkdir()

    def test_contract(self):
        all_files = release.downloads(release.TARGETS)
        self.assertEqual(len(all_files), 16)
        self.assertEqual(
            {kind for kind, _ in release.downloads(["web"]).values()},
            {"web", "embed", "example", "offline", "sdk"},
        )
        for target in release.TARGETS:
            self.assertLess(release.downloads([target]).items(), all_files.items())

    def test_mixed_missing_changed_and_untrusted_downloads(self):
        items = release.downloads(["web"])
        for name in items:
            (self.out / name).write_bytes(b"original")
        release.manifest(self.out, items, verify=False)
        release.manifest(self.out, items, verify=True)

        def reject():
            with self.assertRaises(ValueError):
                release.manifest(self.out, items, verify=True)

        extra = self.out / ".hidden"
        extra.write_bytes(b"not part of the release")
        reject()
        extra.unlink()
        entry = self.out / next(iter(items))
        entry.unlink()
        reject()
        entry.mkdir()
        reject()
        entry.rmdir()
        (self.root / "untrusted").write_bytes(b"original")
        entry.symlink_to(self.root / "untrusted")
        reject()
        entry.unlink()
        entry.touch()
        reject()
        entry.write_bytes(b"modified")
        reject()
        entry.write_bytes(b"original")
        release.manifest(self.out, items, verify=True)
        record = self.out / "SHA256SUMS"
        record.write_bytes(record.read_bytes().splitlines(keepends=True)[0] + record.read_bytes())
        reject()

    def test_archive_members(self):
        source = self.root / "index.html"
        source.write_bytes(b"production")
        expected = {"campus/index.html": source}
        path = self.out / "bundle.zip"
        release.write_zip(path, expected)
        release.check_zip(path, expected)
        source.write_bytes(b"corruption")
        with self.assertRaises(ValueError):
            release.check_zip(path, expected)
        source.write_bytes(b"production")
        path.unlink()
        with zipfile.ZipFile(path, "w") as archive:
            entry = zipfile.ZipInfo("campus/index.html")
            entry.external_attr = 0o100777 << 16
            archive.writestr(entry, source.read_bytes())
        with self.assertRaises(ValueError):
            release.check_zip(path, expected)
        for name in ("campus/index.html", "../outside", "/absolute", "extra"):
            with self.subTest(name=name), warnings.catch_warnings():
                warnings.simplefilter("ignore", UserWarning)
                path.unlink()
                release.write_zip(path, expected)
                with zipfile.ZipFile(path, "a") as bundle:
                    bundle.writestr(name, b"production")
                with self.assertRaises(ValueError):
                    release.check_zip(path, expected)

    def test_sdk_members(self):
        path = self.out / "sdk.tgz"
        (self.root / "package.json").write_bytes(b"{}")
        with patch.object(release, "ROOT", self.root), patch.object(release, "PACKAGE", {"files": []}):
            for name, data, kind in (
                ("package/package.json", b"{}", tarfile.REGTYPE),
                ("package/package.json", b"[]", tarfile.REGTYPE),
                ("../outside", b"{}", tarfile.REGTYPE),
                ("package/package.json", b"", tarfile.SYMTYPE),
            ):
                with self.subTest(name=name, data=data), tarfile.open(path, "w:gz") as archive:
                    entry = tarfile.TarInfo(name)
                    entry.type = kind
                    entry.size = len(data)
                    archive.addfile(entry, io.BytesIO(data))
                if name == "package/package.json" and data == b"{}":
                    release.check_sdk(path)
                else:
                    with self.assertRaises(ValueError):
                        release.check_sdk(path)
