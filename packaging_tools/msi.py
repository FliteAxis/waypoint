"""Turn the Windows x64 PyInstaller folder into a per-user MSI with wixl."""

import hashlib
import json
import subprocess
from pathlib import Path
from uuid import UUID, uuid5
from xml.etree import ElementTree as ET

ROOT = Path(__file__).resolve().parents[1]
NAME = "Waypoint GNS Trainer"
VERSION = json.loads((ROOT / "package.json").read_text())["version"]
BUILD = ROOT / "build" / "desktop"
APP = BUILD / "bundle" / NAME
UPGRADE = UUID("1f9b643e-3ae6-413d-9eaa-7406b67ae5a6")


def add(parent, tag, **attributes):
    return ET.SubElement(parent, tag, attributes)


def identifier(path):
    return uuid5(UPGRADE, path.casefold()).hex


def component(parent, feature, key):
    # A registry key path allows per-user repair without administrator rights.
    code = identifier(key)
    item = add(parent, "Component", Id="C" + code, Guid=str(UUID(code)), Win64="yes")
    add(
        item,
        "RegistryValue",
        Root="HKCU",
        Key=r"Software\Waypoint GNS Trainer\Components",
        Name=code,
        Type="integer",
        Value="1",
        KeyPath="yes",
    )
    add(feature, "ComponentRef", Id="C" + code)
    return item


def manifest():
    root = ET.Element("Wix", xmlns="http://schemas.microsoft.com/wix/2006/wi")
    product = add(
        root,
        "Product",
        Id="*",
        Name=NAME,
        Language="1033",
        Version=VERSION,
        Manufacturer="Waypoint GNS Trainer contributors",
        UpgradeCode=str(UPGRADE),
    )
    add(
        product,
        "Package",
        InstallerVersion="500",
        Compressed="yes",
        InstallScope="perUser",
    )
    add(
        product,
        "MajorUpgrade",
        DowngradeErrorMessage="A newer Waypoint version is already installed.",
    )
    add(product, "Media", Id="1", Cabinet="waypoint.cab", EmbedCab="yes")
    add(product, "Icon", Id="Waypoint.ico", SourceFile="Waypoint.ico")
    add(product, "Property", Id="ARPPRODUCTICON", Value="Waypoint.ico")
    target = add(product, "Directory", Id="TARGETDIR", Name="SourceDir")
    local = add(target, "Directory", Id="LocalAppDataFolder")
    programs = add(local, "Directory", Id="Programs", Name="Programs")
    install = add(programs, "Directory", Id="INSTALLDIR", Name=NAME)
    menu = add(target, "Directory", Id="ProgramMenuFolder")
    feature = add(product, "Feature", Id="Trainer", Title=NAME, Level="1")
    entries = {APP: install}
    for path in sorted(APP.rglob("*")):
        if path.is_symlink():
            raise ValueError(f"Unexpected link in Windows payload: {path}")
        rel = path.relative_to(APP).as_posix()
        parent = entries[path.parent]
        key = identifier(rel)
        if path.is_dir():
            entries[path] = add(parent, "Directory", Id="D" + key, Name=path.name)
            continue
        item = component(parent, feature, rel)
        add(
            item,
            "File",
            Id="F" + key,
            Name=path.name,
            Source=path.relative_to(BUILD).as_posix(),
        )
    item = component(menu, feature, "start-menu")
    add(
        item,
        "Shortcut",
        Id="StartTrainer",
        Name=NAME,
        WorkingDirectory="INSTALLDIR",
        Target=f"[INSTALLDIR]{NAME}.exe",
        Icon="Waypoint.ico",
    )
    return ET.ElementTree(root)


def main():
    for path in [
        APP / (NAME + ".exe"),
        APP / "_internal" / "LICENSE",
        APP / "_internal" / "public" / "index.html",
        BUILD / "Waypoint.ico",
    ]:
        if not path.is_file():
            raise SystemExit(f"Missing {path}. Run the Windows freeze step first.")
    build = manifest()
    build.write(BUILD / "installer.wxs", encoding="utf-8", xml_declaration=True)
    out = ROOT / "dist" / f"Waypoint-{VERSION}-Windows-x64.msi"
    out.parent.mkdir(exist_ok=True)
    subprocess.run(
        ["wixl", "-a", "x64", "-o", out, "installer.wxs"], cwd=BUILD, check=True
    )
    with out.open("rb") as stream:
        digest = hashlib.file_digest(stream, "sha256").hexdigest()
    out.with_suffix(".msi.sha256").write_text(f"{digest}  {out.name}\n")
    print(out)


if __name__ == "__main__":
    main()
