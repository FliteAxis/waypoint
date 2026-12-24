"""Keep immutable program files separate from per-installation training data."""

import os
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent
STATIC = ROOT / "public"
FROZEN = getattr(sys, "frozen", False)


def data_dir():
    override = os.environ.get("WAYPOINT_DATA_DIR")
    if override:
        path = Path(override).expanduser()
        if not path.is_absolute():
            raise ValueError("WAYPOINT_DATA_DIR must be absolute")
        return path.resolve()
    if not FROZEN:
        return ROOT  # Preserve existing source installs and test fixtures.
    if sys.platform == "darwin":
        base = Path.home() / "Library" / "Application Support"
    elif sys.platform == "win32":
        base = Path(os.environ["LOCALAPPDATA"])
    else:
        base = Path(os.getenv("XDG_DATA_HOME", Path.home() / ".local/share"))
    return base / "Waypoint GNS Trainer"


DATA = data_dir()
LAYERS = DATA / "public"
TERRAIN = DATA / "terrain"


def prepare():
    for directory in (DATA, LAYERS, TERRAIN):
        directory.mkdir(mode=0o700, parents=True, exist_ok=True)


# Do not resolve curl relative to the working directory on Windows.
CURL = (
    str(Path(os.environ["SystemRoot"]) / "System32" / "curl.exe")
    if sys.platform == "win32"
    else "curl"
)
CURL_FLAGS = getattr(subprocess, "CREATE_NO_WINDOW", 0)
