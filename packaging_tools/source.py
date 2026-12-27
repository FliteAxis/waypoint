"""Make a source archive from an explicit file list, even outside a Git checkout."""

import hashlib
import json
import re
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
VERSION = json.loads((ROOT / "package.json").read_text())["version"]
PREFIX = f"Waypoint-{VERSION}"
FILES = [
    ".gitignore",
    ".gitattributes",
    ".github/workflows/checks.yml",
    ".github/workflows/windows.yml",
    ".github/workflows/pages.yml",
    "LICENSE",
    "CONTRIBUTING.md",
    "SECURITY.md",
    ".dockerignore",
    "Dockerfile",
    "compose.yaml",
    "requirements.txt",
    "requirements-build.txt",
    "package.json",
    "package-lock.json",
    "README.md",
    "DISTRIBUTION.md",
    "COVERAGE.md",
    "MANUAL.md",
    "VIDEO.md",
    "XPLANE.md",
    "NOTICES.md",
    "cifp.py",
    "facilities.py",
    "geography.py",
    "launcher.py",
    "paths.py",
    "relief.py",
    "server.py",
    "traffic.py",
    "update.py",
    "test_traffic.py",
    "test_distribution.py",
    "manual-index.mjs",
    "test.mjs",
    "*-test.mjs",
    "public/*.js",
    "public/*.mjs",
    "public/*.css",
    "public/*.html",
    "public/mark.svg",
    "public/robots.txt",
    "public/land.json",
    "public/water.json",
    "packaging_tools/desktop.py",
    "packaging_tools/msi.py",
    "packaging_tools/pages.py",
    "packaging_tools/test-windows.ps1",
    "packaging_tools/windows.iss",
    "packaging_tools/source.py",
    "packaging_tools/tcl.terms",
    "packaging_tools/tk.terms",
    "screenshots/receiver/*.md",
    "screenshots/receiver/*.png",
    "screenshots/receiver/messages/*.png",
    "screenshots/receiver/systems/*.png",
]


def build():
    files = set()
    for pattern in FILES:
        matches = list(ROOT.glob(pattern))
        if not matches:
            raise FileNotFoundError(pattern)
        files.update(matches)
    for doc in files:
        if doc.suffix != ".md":
            continue
        for link in re.findall(r"\]\(([^)]+)\)", doc.read_text(encoding="utf-8")):
            path = link.split("#")[0]
            if (
                path
                and "://" not in path
                and (doc.parent / path).resolve() not in files
            ):
                raise ValueError(f"Missing local link in {doc.name}: {link}")
    archive = ROOT / "dist" / (PREFIX + "-source.zip")
    archive.parent.mkdir(exist_ok=True)
    with zipfile.ZipFile(archive, "w", compression=zipfile.ZIP_DEFLATED) as out:
        for file in sorted(files):
            if not file.is_file() or file.resolve() != file:
                raise ValueError(f"Unexpected source file {file}")
            out.write(file, PREFIX + "/" + file.relative_to(ROOT).as_posix())
    with archive.open("rb") as stream:
        digest = hashlib.file_digest(stream, "sha256").hexdigest()
    archive.with_suffix(".zip.sha256").write_text(f"{digest}  {archive.name}\n")
    print(archive, len(files), "files")


if __name__ == "__main__":
    build()
