"""Comprehensive tests for bootstrap.py: auto-download with fail-closed SHA-256 verification."""
import hashlib
import http.server
import os
import shutil
import sys
import tarfile
import tempfile
import threading
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from ril_sdk import RilBootstrapError, RilClient, RilError, ensure_ril_binary  # noqa: E402


class TestBootstrap(unittest.TestCase):
    """Test bootstrap auto-download with SHA-256 verification using a local HTTP server."""

    @classmethod
    def setUpClass(cls):
        """Create a local HTTP server serving a test .tar.gz with SHA256SUMS.txt."""
        cls.server_dir = tempfile.mkdtemp(prefix="ril-test-server-")

        # Create a minimal test executable (shell script that outputs its path)
        test_bin_content = b"#!/bin/sh\necho 'test-ril-binary'\n"
        test_bin_path = Path(cls.server_dir) / "ril"
        test_bin_path.write_bytes(test_bin_content)
        test_bin_path.chmod(0o755)

        # Create tar.gz containing the test binary
        archive_name = "ril-0.4.0-x86_64-unknown-linux-gnu.tar.gz"
        archive_path = Path(cls.server_dir) / archive_name
        with tarfile.open(archive_path, "w:gz") as tar:
            tar.add(test_bin_path, arcname="ril")

        # Compute SHA-256
        archive_data = archive_path.read_bytes()
        cls.correct_sha256 = hashlib.sha256(archive_data).hexdigest()

        # Create SHA256SUMS.txt
        checksums_path = Path(cls.server_dir) / "SHA256SUMS.txt"
        checksums_path.write_text(f"{cls.correct_sha256}  {archive_name}\n")

        # Also create a tampered SHA256SUMS.txt for testing checksum failures
        tampered_sha256 = cls.correct_sha256[:-1] + ("0" if cls.correct_sha256[-1] != "0" else "1")
        cls.tampered_checksums_path = Path(cls.server_dir) / "SHA256SUMS-tampered.txt"
        cls.tampered_checksums_path.write_text(f"{tampered_sha256}  {archive_name}\n")

        # Create a tar.gz with a path traversal attempt
        evil_archive_name = "ril-0.4.0-evil.tar.gz"
        evil_archive_path = Path(cls.server_dir) / evil_archive_name
        evil_bin_path = Path(cls.server_dir) / "evil"
        evil_bin_path.write_bytes(b"#!/bin/sh\necho 'evil'\n")
        evil_bin_path.chmod(0o755)
        with tarfile.open(evil_archive_path, "w:gz") as tar:
            tar.add(evil_bin_path, arcname="../evil")

        # Start HTTP server
        os.chdir(cls.server_dir)
        cls.server = http.server.ThreadingHTTPServer(
            ("127.0.0.1", 0),
            http.server.SimpleHTTPRequestHandler
        )
        cls.server_port = cls.server.server_address[1]
        cls.server_url = f"http://127.0.0.1:{cls.server_port}"

        cls.server_thread = threading.Thread(target=cls.server.serve_forever, daemon=True)
        cls.server_thread.start()

    @classmethod
    def tearDownClass(cls):
        """Shutdown the HTTP server and clean up."""
        cls.server.shutdown()
        cls.server.server_close()
        shutil.rmtree(cls.server_dir, ignore_errors=True)

    def setUp(self):
        """Create a fresh temp cache directory for each test."""
        self.cache_dir = tempfile.mkdtemp(prefix="ril-test-cache-")
        self.addCleanup(lambda: shutil.rmtree(self.cache_dir, ignore_errors=True))

        # Clear relevant env vars AND PATH to prevent finding ril in system PATH
        self.old_env = {}
        for key in ["RIL_BIN", "RIL_CACHE_DIR", "RIL_VERSION", "RIL_DOWNLOAD_BASE_URL",
                    "RIL_NO_AUTO_DOWNLOAD", "RIL_REPO", "PATH"]:
            self.old_env[key] = os.environ.pop(key, None)

        # Set empty PATH to prevent finding ril in system locations
        os.environ["PATH"] = ""

        self.addCleanup(self._restore_env)

    def _restore_env(self):
        """Restore environment variables."""
        for key, value in self.old_env.items():
            if value is not None:
                os.environ[key] = value
            else:
                os.environ.pop(key, None)

    def test_happy_path_download_and_cache(self):
        """Happy path: download, verify SHA-256, extract to cache, second call hits cache."""
        os.environ["RIL_CACHE_DIR"] = self.cache_dir
        os.environ["RIL_VERSION"] = "0.4.0"
        os.environ["RIL_DOWNLOAD_BASE_URL"] = self.server_url

        # Temporarily override detect_target to match our test archive
        import ril_sdk.bootstrap as bootstrap_module
        original_detect = bootstrap_module.detect_target
        bootstrap_module.detect_target = lambda: "x86_64-unknown-linux-gnu"

        try:
            # First call: download and cache
            bin_path1 = ensure_ril_binary()
            self.assertTrue(os.path.exists(bin_path1))
            self.assertTrue(os.access(bin_path1, os.X_OK))
            self.assertIn(self.cache_dir, bin_path1)

            # Verify it's the correct binary (can execute it)
            # Note: we can't actually run it in tests without proper executable, but we can check existence

            # Second call: should hit cache without downloading again
            # We can verify this by checking the modification time doesn't change
            mtime1 = os.path.getmtime(bin_path1)
            bin_path2 = ensure_ril_binary()
            mtime2 = os.path.getmtime(bin_path2)

            self.assertEqual(bin_path1, bin_path2)
            self.assertEqual(mtime1, mtime2, "Binary was re-downloaded instead of using cache")
        finally:
            bootstrap_module.detect_target = original_detect

    def test_tampered_checksum_rejected(self):
        """Tampered SHA-256: 1-byte mismatch raises RilBootstrapError, leaves no cached binary."""
        os.environ["RIL_CACHE_DIR"] = self.cache_dir
        os.environ["RIL_VERSION"] = "0.4.0"
        os.environ["RIL_DOWNLOAD_BASE_URL"] = self.server_url

        # Override detect_target
        import ril_sdk.bootstrap as bootstrap_module
        original_detect = bootstrap_module.detect_target
        bootstrap_module.detect_target = lambda: "x86_64-unknown-linux-gnu"

        # Temporarily replace SHA256SUMS.txt with tampered version
        correct_checksums = Path(self.server_dir) / "SHA256SUMS.txt"
        correct_checksums_backup = correct_checksums.read_text()
        correct_checksums.write_text(self.tampered_checksums_path.read_text())

        try:
            with self.assertRaises(RilBootstrapError) as ctx:
                ensure_ril_binary()

            self.assertIn("SHA-256 mismatch", str(ctx.exception))

            # Verify no binary was cached
            cache_path = Path(self.cache_dir) / "ril" / "v0.4.0" / "x86_64-unknown-linux-gnu" / "ril"
            self.assertFalse(cache_path.exists(), "Binary should not be cached after checksum failure")

        finally:
            # Restore correct checksums
            correct_checksums.write_text(correct_checksums_backup)
            bootstrap_module.detect_target = original_detect

    def test_missing_checksum_entry(self):
        """Missing checksum entry in SHA256SUMS.txt raises RilBootstrapError."""
        os.environ["RIL_CACHE_DIR"] = self.cache_dir
        os.environ["RIL_VERSION"] = "0.4.0"
        os.environ["RIL_DOWNLOAD_BASE_URL"] = self.server_url

        import ril_sdk.bootstrap as bootstrap_module
        original_detect = bootstrap_module.detect_target
        bootstrap_module.detect_target = lambda: "aarch64-apple-darwin"  # Different target, no checksum entry

        try:
            with self.assertRaises(RilBootstrapError) as ctx:
                ensure_ril_binary()

            self.assertIn("no SHA-256 entry", str(ctx.exception))
        finally:
            bootstrap_module.detect_target = original_detect

    def test_no_auto_download_when_disabled(self):
        """RIL_NO_AUTO_DOWNLOAD=1 refuses to download when binary is missing."""
        os.environ["RIL_CACHE_DIR"] = self.cache_dir
        os.environ["RIL_NO_AUTO_DOWNLOAD"] = "1"
        os.environ["RIL_VERSION"] = "0.4.0"

        import ril_sdk.bootstrap as bootstrap_module
        original_detect = bootstrap_module.detect_target
        bootstrap_module.detect_target = lambda: "x86_64-unknown-linux-gnu"

        try:
            with self.assertRaises(RilBootstrapError) as ctx:
                ensure_ril_binary()

            self.assertIn("not found", str(ctx.exception))
        finally:
            bootstrap_module.detect_target = original_detect

    def test_explicit_bin_path_no_auto_download(self):
        """Explicit RilClient(bin="/nonexistent/ril") still raises RilError (no auto-download)."""
        # This preserves existing test_missing_binary behavior
        with self.assertRaises(RilError) as ctx:
            client = RilClient(bin_path="/nonexistent/ril-binary-that-does-not-exist")
            client.spec()  # Try to run it

        self.assertIn("cannot run", str(ctx.exception))

    def test_explicit_ril_bin_env_var_no_auto_download(self):
        """RIL_BIN env var set to nonexistent path does not trigger auto-download."""
        os.environ["RIL_BIN"] = "/nonexistent/ril-from-env"

        with self.assertRaises(RilError) as ctx:
            client = RilClient()
            client.spec()

        self.assertIn("cannot run", str(ctx.exception))


if __name__ == "__main__":
    unittest.main()
