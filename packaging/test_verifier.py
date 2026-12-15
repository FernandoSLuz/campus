"""Check the Windows inspection path without running a native installer."""

import io
import shutil
import tarfile
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

import toolchain
import verify


class WindowsVerificationTests(unittest.TestCase):
    def setUp(self):
        temporary = tempfile.TemporaryDirectory()
        self.addCleanup(temporary.cleanup)
        self.root = Path(temporary.name)

    def test_offline_extractor_is_pinned_and_cache_is_rechecked(self):
        chain = toolchain.Chain(self.root / "cache", self.root, offline=True)
        with self.assertRaisesRegex(FileNotFoundError, "7zip"):
            chain.sevenzip()

        path = chain.cache / "extractor.tar.xz"
        with tarfile.open(path, "w:xz") as archive:
            for name in ("7zz", "unused"):
                member = tarfile.TarInfo(name)
                member.size = 4
                archive.addfile(member, io.BytesIO(b"test"))
        pin = {"url": "https://example.org/" + path.name, "sha256": toolchain.sha256(path)}
        with patch.dict(toolchain.TOOLS, {"7zip": pin}):
            binary = chain.sevenzip()
            self.assertEqual(binary.read_bytes(), b"test")
            self.assertEqual(binary.stat().st_mode & 0o777, 0o755)
            self.assertFalse((chain.root / "unused").exists())
            path.write_bytes(b"changed")
            with self.assertRaisesRegex(ValueError, "Bad cache entry"):
                chain.sevenzip()

    def test_missing_uninstaller_and_unexpected_files_fail_closed(self):
        plugins = self.root / "$PLUGINSDIR"
        payload = plugins / "payload"
        (payload / "app").mkdir(parents=True)
        (payload / "runtime").mkdir()
        shutil.copyfile(Path(__file__).with_name("windows") / "upgrade.cjs", plugins / "upgrade.cjs")
        (payload / "Campus.exe").write_bytes(b"MZ")
        extractor = self.root / "build-tools/7zz"

        def check():
            verify.check_windows(self.root / "installer.exe", self.root, {}, {}, extractor)

        with patch.object(verify.subprocess, "run") as run:
            with self.assertRaisesRegex(ValueError, "missing .*Uninstall.exe"):
                check()
            self.assertEqual(run.call_args.args[0][0], extractor)
            (payload / "Uninstall.exe").write_bytes(b"MZ")
            check()
            (payload / "unexpected.exe").touch()
            with self.assertRaisesRegex(ValueError, "extra .*unexpected.exe"):
                check()
