"""Standalone bootstrap: auto-download and verify the `ril` binary with fail-closed SHA-256 checks."""
from __future__ import annotations

import hashlib
import hmac
import os
import platform
import shutil
import sys
import tarfile
import tempfile
import zipfile
from pathlib import Path
from urllib.request import urlopen


class RilBootstrapError(RuntimeError):
    """Failed to bootstrap the ril binary."""


RIL_DEFAULT_VERSION = "0.4.2"
RIL_DEFAULT_REPO = "retvest/RIL"


def detect_target() -> str:
    """Map (os, arch) to a release target triple."""
    sys_platform = sys.platform.lower()
    machine = platform.machine().lower()

    # Normalize architecture names
    if machine in ("arm64", "aarch64"):
        arch = "aarch64"
    elif machine in ("x86_64", "amd64"):
        arch = "x86_64"
    else:
        raise RilBootstrapError(f"unsupported architecture: {machine}")

    # Map OS to target triple
    if sys_platform == "darwin":
        return f"{arch}-apple-darwin"
    elif sys_platform.startswith("linux"):
        return f"{arch}-unknown-linux-gnu"
    elif sys_platform.startswith("win"):
        return f"{arch}-pc-windows-gnu"
    else:
        raise RilBootstrapError(f"unsupported platform: {sys_platform}")


def _is_python_wrapper_script(path: str) -> bool:
    """Check if a file is a Python script wrapper (to avoid infinite recursion)."""
    try:
        with open(path, "rb") as f:
            first_line = f.readline()
            # Check for shebang with python
            if first_line.startswith(b"#!") and b"python" in first_line:
                return True
    except (OSError, IOError):
        pass
    return False


def ensure_ril_binary(explicit_bin: str | None = None, *, auto_download: bool = True) -> str:
    """
    Resolve the `ril` binary path with auto-download and SHA-256 verification.

    Resolution order:
    1. If `explicit_bin` is provided or `RIL_BIN` env var is set: return it directly (no auto-download)
    2. Check cached binary at <cache_dir>/ril/v<version>/<target>/ril
    3. Check `shutil.which("ril")` (skipping Python wrapper scripts to avoid recursion)
    4. If `auto_download` is True and `RIL_NO_AUTO_DOWNLOAD != "1"`: download, verify SHA-256, extract, cache

    Raises:
        RilBootstrapError: if binary cannot be found or verification fails
    """
    # 1. Explicit path takes precedence (do NOT auto-download when user explicitly chose a path)
    explicit = explicit_bin or os.environ.get("RIL_BIN")
    if explicit:
        return explicit

    version = os.environ.get("RIL_VERSION", RIL_DEFAULT_VERSION)
    target = detect_target()

    # Determine cache directory
    cache_base = os.environ.get("RIL_CACHE_DIR")
    if not cache_base:
        cache_base = os.environ.get("XDG_CACHE_HOME")
    if not cache_base:
        cache_base = os.path.expanduser("~/.cache")

    cache_dir = Path(cache_base) / "ril" / f"v{version}" / target
    cached_bin = cache_dir / ("ril.exe" if sys.platform.startswith("win") else "ril")

    # 2. Check cache
    if cached_bin.exists() and cached_bin.is_file():
        return str(cached_bin)

    # 3. Check PATH (but skip Python wrapper scripts to avoid infinite recursion)
    which_bin = shutil.which("ril")
    if which_bin:
        real_path = os.path.realpath(which_bin)
        if not _is_python_wrapper_script(real_path):
            return which_bin

    # 4. Auto-download if enabled
    if not auto_download or os.environ.get("RIL_NO_AUTO_DOWNLOAD") == "1":
        raise RilBootstrapError(
            f"ril binary not found (version {version}, target {target}). "
            "Set RIL_BIN, install manually, or enable auto-download."
        )

    # Download and verify
    repo = os.environ.get("RIL_REPO", RIL_DEFAULT_REPO)
    base_url = os.environ.get(
        "RIL_DOWNLOAD_BASE_URL",
        f"https://github.com/{repo}/releases/download/v{version}"
    )

    is_windows = sys.platform.startswith("win")
    archive_ext = "zip" if is_windows else "tar.gz"
    archive_name = f"ril-{version}-{target}.{archive_ext}"
    archive_url = f"{base_url}/{archive_name}"
    checksums_url = f"{base_url}/SHA256SUMS.txt"

    try:
        # Download SHA256SUMS.txt
        with urlopen(checksums_url) as resp:
            checksums_text = resp.read().decode("utf-8")

        # Parse checksums (format: "<hex>  <filename>")
        checksums = {}
        for line in checksums_text.strip().split("\n"):
            if not line.strip():
                continue
            parts = line.split(None, 1)
            if len(parts) == 2:
                hex_digest, filename = parts
                checksums[filename] = hex_digest.lower()

        if archive_name not in checksums:
            raise RilBootstrapError(f"no SHA-256 entry for {archive_name} in SHA256SUMS.txt")

        expected_digest = checksums[archive_name]

        # Download archive to temp file
        with tempfile.NamedTemporaryFile(delete=False, suffix=f".{archive_ext}") as tmp_archive:
            tmp_archive_path = tmp_archive.name
            try:
                with urlopen(archive_url) as resp:
                    archive_data = resp.read()
                tmp_archive.write(archive_data)
                tmp_archive.flush()

                # Verify SHA-256 (fail-closed: timing-safe comparison)
                actual_digest = hashlib.sha256(archive_data).hexdigest().lower()
                if not hmac.compare_digest(actual_digest, expected_digest):
                    raise RilBootstrapError(
                        f"SHA-256 mismatch for {archive_name}: expected {expected_digest}, got {actual_digest}"
                    )

                # Extract safely
                cache_dir.mkdir(parents=True, exist_ok=True)
                bin_name = "ril.exe" if is_windows else "ril"

                with tempfile.TemporaryDirectory(prefix="ril-extract-") as extract_dir:
                    if is_windows:
                        with zipfile.ZipFile(tmp_archive_path, "r") as zf:
                            # Security: reject path traversal and absolute paths
                            for member in zf.namelist():
                                if ".." in member or os.path.isabs(member):
                                    raise RilBootstrapError(f"unsafe archive member: {member}")
                            zf.extract(bin_name, extract_dir)
                    else:
                        with tarfile.open(tmp_archive_path, "r:gz") as tf:
                            # Security: reject path traversal, absolute paths, and symlinks
                            for member in tf.getmembers():
                                if ".." in member.name or os.path.isabs(member.name) or member.issym() or member.islnk():
                                    raise RilBootstrapError(f"unsafe archive member: {member.name}")
                            # Use filter='data' on Python 3.12+, otherwise manual extraction
                            try:
                                tf.extract(bin_name, extract_dir, filter="data")
                            except TypeError:
                                # Python < 3.12 doesn't support filter parameter
                                tf.extract(bin_name, extract_dir)

                    extracted_bin = Path(extract_dir) / bin_name
                    if not extracted_bin.exists():
                        raise RilBootstrapError(f"{bin_name} not found in archive")

                    # Make executable and move to cache atomically
                    extracted_bin.chmod(0o755)

                    # Atomic move with temporary intermediate to handle cross-device moves
                    with tempfile.NamedTemporaryFile(dir=cache_dir, delete=False, prefix=".ril-tmp-") as tmp_bin:
                        tmp_bin_path = Path(tmp_bin.name)

                    shutil.move(str(extracted_bin), tmp_bin_path)
                    tmp_bin_path.chmod(0o755)
                    tmp_bin_path.replace(cached_bin)

                return str(cached_bin)

            finally:
                try:
                    os.unlink(tmp_archive_path)
                except OSError:
                    pass

    except RilBootstrapError:
        raise
    except Exception as exc:
        raise RilBootstrapError(f"failed to download ril binary: {exc}") from exc
