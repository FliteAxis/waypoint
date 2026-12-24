"""Build a desktop application on the target operating system."""

import argparse
import hashlib
import json
import os
import platform
import plistlib
import shutil
import subprocess
import sys
import sysconfig
import tempfile
import tkinter
from importlib.metadata import distribution
from pathlib import Path

import rasterio
from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parents[1]
BUILD = ROOT / "build" / "desktop"
OUTPUT = ROOT / "dist"
NAME = "Waypoint GNS Trainer"
VERSION = json.loads((ROOT / "package.json").read_text())["version"]
ARCH = platform.machine().lower()
TARGET = f"Waypoint-{VERSION}-{'macOS' if sys.platform == 'darwin' else platform.system()}-{ARCH}"


def notices():
    target = BUILD / "THIRD-PARTY.txt"
    with target.open("w", encoding="utf-8") as out:

        def include(file):
            print(
                file.name,
                file.read_text(encoding="utf-8", errors="replace"),
                sep="\n",
                file=out,
            )

        print("Python", platform.python_version(), file=out)
        py_license = Path(sysconfig.get_path("stdlib")) / "LICENSE.txt"
        include(
            py_license
            if py_license.is_file()
            else Path(sys.base_prefix) / "LICENSE.txt"
        )
        print("Tcl/Tk", tkinter.TkVersion, file=out)
        for folder in ("tcl", "tk"):
            path = (
                Path(sys.base_prefix)
                / "lib"
                / f"{folder}{tkinter.TkVersion}"
                / "license.terms"
            )
            if not path.is_file():
                path = Path(__file__).parent / (folder + ".terms")
            include(path)
        for line in (ROOT / "requirements.txt").read_text().splitlines():
            dist = distribution(line.split("==")[0])
            print("\n", dist.name, dist.version, file=out)
            for file in dist.files or []:
                if "license" in str(file).lower() or file.name.startswith("COPYING"):
                    include(Path(dist.locate_file(file)))
    return target


def icon():
    # Render the same two polygons as the trainer header at native icon sizes.
    ext = "icns" if sys.platform == "darwin" else "ico"
    target = BUILD / ("Waypoint." + ext)
    img = Image.new("RGBA", (1024, 1024))
    pen = ImageDraw.Draw(img)
    pen.rounded_rectangle((68, 68, 956, 956), radius=204, fill="#101b27")
    pen.polygon([(512, 157), (860, 855), (512, 681), (164, 855)], fill="#64dcd4")
    pen.polygon([(512, 374), (642, 657), (512, 592), (382, 657)], fill="#12303a")
    img.save(target)
    return target


def freeze(identity=None):
    args = [
        sys.executable,
        "-m",
        "PyInstaller",
        "--noconfirm",
        "--clean",
        "--name",
        NAME,
        "--windowed",
        "--onedir",
        "--noupx",
        "--specpath",
        str(BUILD),
        "--workpath",
        str(BUILD / "work"),
        "--distpath",
        str(BUILD / "bundle"),
        "--collect-submodules",
        "rasterio",
    ]
    if sys.platform in ("darwin", "win32"):
        args += ["--icon", str(icon())]
    if sys.platform == "darwin":
        args += ["--osx-bundle-identifier", "org.waypoint.gns-trainer"]
        if identity:
            args += ["--codesign-identity", identity]
    if sys.platform == "win32":
        # Recent wheels keep GDAL's native dependencies beside rasterio.
        dlls = Path(rasterio.__file__).parents[1] / "rasterio.libs"
        if dlls.is_dir():
            args += ["--add-binary", f"{dlls}/*.dll:rasterio.libs"]
    # Include only program assets. Never pick up FAA downloads, user files or keys.
    for pattern in (
        "*.js",
        "*.mjs",
        "*.css",
        "*.html",
        "mark.svg",
        "land.json",
        "water.json",
    ):
        for file in sorted((ROOT / "public").glob(pattern)):
            args += ["--add-data", f"{file}:public"]
    for name in ("proj_data", "gdal_data"):
        folder = Path(rasterio.__file__).parent / name
        args += ["--add-data", f"{folder}:rasterio/{name}"]
    for file in [ROOT / "NOTICES.md", notices(), ROOT / "LICENSE"]:
        args += ["--add-data", f"{file}:."]
    subprocess.run([*args, str(ROOT / "server.py")], check=True, cwd=ROOT)


def package(identity=None, profile=None):
    app = BUILD / "bundle" / NAME
    if sys.platform == "darwin":
        app = app.with_suffix(".app")
        output = OUTPUT / (TARGET + ".dmg")
        # The PyInstaller CLI emits a placeholder version in Info.plist.
        plist = app / "Contents" / "Info.plist"
        info = plistlib.loads(plist.read_bytes())
        info.update(CFBundleShortVersionString=VERSION, CFBundleVersion=VERSION)
        plist.write_bytes(plistlib.dumps(info))
        signing = ["codesign", "--force", "--sign", identity or "-"]
        if identity:
            signing += ["--timestamp", "--options", "runtime"]
        subprocess.run([*signing, app], check=True)
        subprocess.run(["codesign", "--verify", "--deep", "--strict", app], check=True)
        with tempfile.TemporaryDirectory(dir=BUILD) as folder:
            stage = Path(folder)
            subprocess.run(["ditto", app, stage / app.name], check=True)
            (stage / "Applications").symlink_to("/Applications")
            subprocess.run(
                [
                    "hdiutil",
                    "create",
                    "-ov",
                    "-srcfolder",
                    stage,
                    "-volname",
                    NAME,
                    "-format",
                    "UDZO",
                    "-fs",
                    "HFS+",
                    output,
                ],
                check=True,
            )
        if identity:
            subprocess.run(
                ["codesign", "--force", "--timestamp", "--sign", identity, output],
                check=True,
            )
        if profile:
            subprocess.run(
                [
                    "xcrun",
                    "notarytool",
                    "submit",
                    output,
                    "--keychain-profile",
                    profile,
                    "--wait",
                ],
                check=True,
            )
            subprocess.run(["xcrun", "stapler", "staple", output], check=True)
            subprocess.run(["xcrun", "stapler", "validate", output], check=True)
    elif sys.platform == "win32":
        compiler = shutil.which("ISCC") or os.getenv("ISCC")
        if not compiler:
            raise RuntimeError(
                "Install Inno Setup 6 and set ISCC to the path to ISCC.exe"
            )
        subprocess.run(
            [
                compiler,
                "/O" + str(OUTPUT),
                "/F" + TARGET,
                "/DVersion=" + VERSION,
                str(ROOT / "packaging_tools" / "windows.iss"),
            ],
            check=True,
        )
        output = OUTPUT / (TARGET + ".exe")
    else:
        output = Path(
            shutil.make_archive(str(OUTPUT / TARGET), "gztar", app.parent, app.name)
        )
    with output.open("rb") as f:
        digest = hashlib.file_digest(f, "sha256").hexdigest()
    output.with_name(output.name + ".sha256").write_text(
        digest + "  " + output.name + "\n"
    )
    print(output)


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument(
        "--freeze-only",
        action="store_true",
        help="Build the app folder for separate packaging",
    )
    cli.add_argument(
        "--identity", help="Full Developer ID Application identity from Keychain"
    )
    cli.add_argument(
        "--notary-profile",
        help="Submit the signed DMG to Apple using this Keychain profile",
    )
    options = cli.parse_args()
    if options.identity and (
        sys.platform != "darwin"
        or not options.identity.startswith("Developer ID Application: ")
    ):
        cli.error("Use a Developer ID Application certificate on macOS")
    if options.notary_profile and (not options.identity or options.freeze_only):
        cli.error("Notarization requires a signed DMG build")
    BUILD.mkdir(exist_ok=True, parents=True)
    OUTPUT.mkdir(exist_ok=True)
    freeze(options.identity)
    if not options.freeze_only:
        package(options.identity, options.notary_profile)
