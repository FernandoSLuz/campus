"""Exercise cache and mirror behavior without external requests."""

import hashlib
import subprocess
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

import toolchain


class DownloadTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        root = Path(temp.name)
        self.chain = toolchain.Chain(root / "cache", root)
        self.path = self.chain.cache / "build.deb"
        self.pin = {
            "url": "https://example.org/build.deb",
            "mirror": "https://example.org/archived.deb",
            "sha256": hashlib.sha256(b"verified").hexdigest(),
        }
        self.enterContext(patch.dict(toolchain.TOOLS, {"fixture": self.pin}))
        self.transfer = self.enterContext(patch.object(toolchain.subprocess, "run"))

    def test_failed_transfer_can_use_an_identical_mirror(self):
        def fetch(command, check):
            self.assertTrue(check)
            target = Path(command[command.index("--output") + 1])
            if command[-1] == self.pin["url"]:
                target.write_bytes(b"partial")
                raise subprocess.CalledProcessError(22, command)
            self.assertEqual(command[-1], self.pin["mirror"])
            target.write_bytes(b"verified")

        self.transfer.side_effect = fetch
        self.assertEqual(self.chain.archive("fixture"), self.path)
        self.chain.offline = True
        self.assertEqual(self.chain.archive("fixture").read_bytes(), b"verified")
        self.assertEqual(self.transfer.call_count, 2)

    def test_hash_mismatch_never_tries_a_different_source(self):
        def changed(command, check):
            Path(command[command.index("--output") + 1]).write_bytes(b"changed")

        self.transfer.side_effect = changed
        with self.assertRaisesRegex(ValueError, "SHA-256 mismatch"):
            self.chain.archive("fixture")
        self.transfer.assert_called_once()
        self.assertFalse(self.path.exists())

    def test_broken_cache_link_never_triggers_a_download(self):
        self.path.symlink_to("missing")
        with self.assertRaisesRegex(ValueError, "Bad cache entry"):
            self.chain.archive("fixture")
        self.transfer.assert_not_called()

    def test_simultaneous_downloads_recheck_the_winning_file(self):
        def concurrent(command, check):
            Path(command[command.index("--output") + 1]).write_bytes(b"verified")
            self.path.write_bytes(b"other build")

        self.transfer.side_effect = concurrent
        with self.assertRaisesRegex(ValueError, "Bad cache entry"):
            self.chain.archive("fixture")
        self.assertEqual(self.path.read_bytes(), b"other build")
