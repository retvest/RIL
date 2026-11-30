#!/usr/bin/env sh
# Zero-friction RIL installer with mandatory SHA-256 verification.
set -eu

VERSION="${RIL_VERSION:-0.3.0}"
INSTALL_DIR="${RIL_INSTALL_DIR:-$HOME/.local/bin}"
RIL_REPO="${RIL_REPO:-retvest/RIL}"

while [ $# -gt 0 ]; do
  case "$1" in
    --version) VERSION="$2"; shift 2 ;;
    --dir) INSTALL_DIR="$2"; shift 2 ;;
    *) echo "usage: install.sh [--version X.Y.Z] [--dir PATH]" >&2; exit 2 ;;
  esac
done

OS=$(uname -s)
ARCH=$(uname -m)
case "$OS:$ARCH" in
  Darwin:arm64)   TARGET="aarch64-apple-darwin" ;;
  Darwin:x86_64)  TARGET="x86_64-apple-darwin" ;;
  Linux:x86_64)   TARGET="x86_64-unknown-linux-gnu" ;;
  Linux:aarch64)  TARGET="aarch64-unknown-linux-gnu" ;;
  *) echo "ril install: unsupported platform $OS/$ARCH" >&2; exit 1 ;;
esac

BASE="https://github.com/${RIL_REPO}/releases/download/v${VERSION}"
TMP=$(mktemp -d)
trap 'rm -rf "$TMP"' EXIT

curl -fsSL "${BASE}/ril-${TARGET}.tar.gz" -o "$TMP/ril.tar.gz"
curl -fsSL "${BASE}/ril-${TARGET}.tar.gz.sha256" -o "$TMP/ril.tar.gz.sha256"

EXPECTED=$(awk '{print $1}' "$TMP/ril.tar.gz.sha256")
if command -v sha256sum >/dev/null 2>&1; then
  ACTUAL=$(sha256sum "$TMP/ril.tar.gz" | awk '{print $1}')
else
  ACTUAL=$(shasum -a 256 "$TMP/ril.tar.gz" | awk '{print $1}')
fi

if [ "$EXPECTED" != "$ACTUAL" ]; then
  echo "ril install: checksum mismatch (expected $EXPECTED, got $ACTUAL)" >&2
  exit 1
fi

mkdir -p "$INSTALL_DIR"
tar -xzf "$TMP/ril.tar.gz" -C "$INSTALL_DIR" ril
chmod 755 "$INSTALL_DIR/ril"
echo "Installed ril v${VERSION} to ${INSTALL_DIR}/ril"
