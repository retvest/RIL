"""Console script entry point for `ril` command."""
from __future__ import annotations

import os
import sys

from .bootstrap import ensure_ril_binary


def main() -> None:
    """Execute the native `ril` binary, passing through all arguments."""
    try:
        bin_path = ensure_ril_binary()
    except Exception as exc:
        print(f"ril: {exc}", file=sys.stderr)
        sys.exit(1)

    # On Unix: use execv to replace the Python process with the native binary
    # On Windows: use subprocess since execv doesn't work reliably
    if os.name == "nt":
        import subprocess
        sys.exit(subprocess.call([bin_path, *sys.argv[1:]]))
    else:
        os.execv(bin_path, [bin_path, *sys.argv[1:]])


if __name__ == "__main__":
    main()
