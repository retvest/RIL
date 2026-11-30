#!/usr/bin/env sh
# RIL installer: downloads the release binary and refuses it unless SHA256SUMS.txt matches.
set -eu

VERSION="${RIL_VERSION:-latest}"
INSTALL_DIR="${RIL_INSTALL_DIR:-$HOME/.local/bin}"
RIL_REPO="${RIL_REPO:-retvest/RIL}"

while [ $# -gt 0 ]; do
  case "$1" in
    --version) VERSION="$2"; shift 2 ;;
    --dir) INSTALL_DIR="$2"; shift 2 ;;
    *) echo "usage: install.sh [--version X.Y.Z] [--dir PATH]" >&2; exit 2 ;;
  esac
done

case "$(uname -s):$(uname -m)" in
  Darwin:arm64)                TARGET="aarch64-apple-darwin" ;;
  Linux:x86_64)                TARGET="x86_64-unknown-linux-gnu" ;;
  Linux:aarch64 | Linux:arm64) TARGET="aarch64-unknown-linux-gnu" ;;
  *) echo "ril install: no release binary for $(uname -s)/$(uname -m) (Windows: install.ps1)" >&2; exit 1 ;;
esac

if [ "$VERSION" = "latest" ]; then
  TAG_URL=$(curl -fsSLI -o /dev/null -w '%{url_effective}' "https://github.com/${RIL_REPO}/releases/latest")
  VERSION="${TAG_URL##*/v}"
fi
VERSION="${VERSION#v}"

ASSET="ril-${VERSION}-${TARGET}.tar.gz"
BASE="https://github.com/${RIL_REPO}/releases/download/v${VERSION}"
TMP=$(mktemp -d)
trap 'rm -rf "$TMP"' EXIT

curl -fsSL "${BASE}/${ASSET}" -o "$TMP/${ASSET}"
curl -fsSL "${BASE}/SHA256SUMS.txt" -o "$TMP/SHA256SUMS.txt"

EXPECTED=$(awk -v f="$ASSET" '$2 == f || $2 == "*" f {print $1}' "$TMP/SHA256SUMS.txt")
if command -v sha256sum >/dev/null 2>&1; then
  ACTUAL=$(sha256sum "$TMP/${ASSET}" | awk '{print $1}')
else
  ACTUAL=$(shasum -a 256 "$TMP/${ASSET}" | awk '{print $1}')
fi
if [ -z "$EXPECTED" ] || [ "$EXPECTED" != "$ACTUAL" ]; then
  echo "ril install: checksum mismatch for $ASSET (expected '${EXPECTED}', got $ACTUAL)" >&2
  exit 1
fi

mkdir -p "$INSTALL_DIR"
tar -xzf "$TMP/${ASSET}" -C "$TMP"
install -m 755 "$TMP/ril" "$INSTALL_DIR/ril"
echo "Installed ril v${VERSION} to ${INSTALL_DIR}/ril"
case ":$PATH:" in *":$INSTALL_DIR:"*) ;; *) echo "Add ${INSTALL_DIR} to your PATH." ;; esac
echo "Next: cd your-project && ril seatbelt install --agent claude-code"
