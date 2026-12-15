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

    def test_native_verification_needs_the_linux_x64_builder(self):
        with patch("build.platform.machine", return_value="aarch64"):
            verify.check_host(["web"])
            with self.assertRaisesRegex(RuntimeError, "Linux x86-64"):
                verify.check_host(["windows"])

    def test_extractor_member_must_be_a_regular_file(self):
        chain = toolchain.Chain(self.root / "cache", self.root, offline=True)
        path = chain.cache / "bad.tar.xz"
        with tarfile.open(path, "w:xz") as archive:
            member = tarfile.TarInfo("7zz")
            member.type = tarfile.SYMTYPE
            member.linkname = "another"
            archive.addfile(member)
        with patch.object(chain, "archive", return_value=path):
            with self.assertRaisesRegex(ValueError, "regular 7zz"):
                chain.sevenzip()

    def test_missing_uninstaller_and_unexpected_files_fail_closed(self):
        plugins = self.root / "$PLUGINSDIR"
        payload = plugins / "payload"
        (payload / "app").mkdir(parents=True)
        (payload / "runtime").mkdir()
        shutil.copyfile(Path(__file__).with_name("windows") / "upgrade.cjs", plugins / "upgrade.cjs")
        for name in ("modern-wizard.bmp", "nsDialogs.dll", "System.dll", "nsExec.dll"):
            (plugins / name).touch()
        executable = b"MZ" + bytes(58) + (64).to_bytes(4, "little") + b"PE\0\0"
        (payload / "Campus.exe").write_bytes(executable)
        extractor = self.root / "build-tools/7zz"

        def check():
            verify.check_windows(self.root / "installer.exe", self.root, {}, {}, extractor)

        with patch.object(verify.subprocess, "run") as run:
            with self.assertRaisesRegex(ValueError, "missing .*Uninstall.exe"):
                check()
            self.assertEqual(run.call_args.args[0][0], extractor)
            uninstaller = payload / "Uninstall.exe"
            uninstaller.write_bytes(b"MZ")
            with self.assertRaisesRegex(ValueError, "Invalid executable"):
                check()
            uninstaller.write_bytes(executable[:-4] + b"oops")
            with self.assertRaisesRegex(ValueError, "Invalid PE header"):
                check()
            uninstaller.unlink()
            uninstaller.symlink_to(payload / "Campus.exe")
            with self.assertRaisesRegex(ValueError, "regular executable"):
                check()
            uninstaller.unlink()
            uninstaller.write_bytes(executable)
            check()
            (plugins / "extra.dll").touch()
            with self.assertRaisesRegex(ValueError, "plugin inventory"):
                check()
            (plugins / "extra.dll").unlink()
            with patch.object(verify, "sha256", side_effect=["changed", "expected"]):
                with self.assertRaises(AssertionError):
                    check()
            (payload / "unexpected.exe").touch()
            with self.assertRaisesRegex(ValueError, "extra .*unexpected.exe"):
                check()
