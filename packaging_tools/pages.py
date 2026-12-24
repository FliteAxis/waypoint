"""Export a self-contained GitHub Pages site from an isolated trainer cache."""

import gzip
import hashlib
import json
import re
import shutil
import sqlite3
import tempfile
from contextlib import closing
from datetime import datetime, timezone
from pathlib import Path

import relief
from paths import LAYERS, ROOT, STATIC
from server import PUBLIC

OUTPUT = ROOT / "dist" / "pages"
POLICY = (
    "default-src 'self'; object-src 'none'; base-uri 'none'; "
    "form-action 'none'; connect-src 'self'"
)


def regular(path):
    if not path.is_file() or path.is_symlink():
        raise ValueError(f"Missing file or unexpected link: {path.name}")
    return path


def web_html(source):
    html = re.sub(r"<!-- local:start -->.*?<!-- local:end -->", "", source, flags=re.S)
    html = html.replace("data-web-only hidden", "data-web-only")
    html = html.replace('<html lang="en">', '<html lang="en" data-hosting="pages">')
    html = html.replace(
        '<meta charset="utf-8" />',
        f'<meta charset="utf-8" />\n    <meta http-equiv="Content-Security-Policy" content="{POLICY}" />',
    )
    if (
        "local:" in html
        or 'data-hosting="pages"' not in html
        or POLICY not in html
        or 'type="password"' in html
        or 'id="trafficKey"' in html
    ):
        raise ValueError("Check static HTML markers and credential controls")
    return html


def export_app(out):
    # Pages caches each URL separately. Give the HTML's styles, scripts and
    # transitive module imports one revision, even after a CSS-only edit.
    assets = {}
    for path in STATIC.iterdir():
        if not PUBLIC.fullmatch("/" + path.name):
            continue
        regular(path)
        if path.suffix not in {".html", ".css", ".js", ".mjs", ".svg"}:
            shutil.copyfile(path, out / path.name)
            continue
        source = path.read_text(encoding="utf-8")
        assets[path.name] = web_html(source) if path.suffix == ".html" else source

    digest = hashlib.sha256()
    for name, source in sorted(assets.items()):
        digest.update(f"{name}\0{source}\0".encode())
    revision = digest.hexdigest()[:16]
    for name, source in assets.items():
        if name.endswith((".html", ".js", ".mjs")):
            source = re.sub(
                r'''((?:href=|src=|from\s+)["'](?:\./)?[\w-]+\.(?:css|m?js|svg))(?=["'])''',
                rf"\1?v={revision}",
                source,
            )
        (out / name).write_text(source, encoding="utf-8")
    regular(out / "index.html")
    shutil.copyfile(regular(ROOT / "LICENSE"), out / "LICENSE.txt")
    shutil.copyfile(regular(ROOT / "NOTICES.md"), out / "NOTICES.txt")


def export_layers(out):
    now = datetime.now(timezone.utc)
    today = now.date().isoformat()
    layers = {}
    for name in ("nav", "procedures", "chart", "obstacles"):
        path = regular(LAYERS / (name + ".json"))
        layers[name] = json.loads(path.read_bytes())
        shutil.copyfile(path, out / path.name)
    nav = layers["nav"]
    layers["special"] = nav["special"]
    for name, layer in layers.items():
        end = layer.get("until")
        expired = datetime.fromisoformat(end) <= now if end else layer["expires"] <= today
        if expired or layer["date"] > today:
            raise ValueError(f"{name} is outside its effective dates. Run update.py.")
    if not nav["points"] or nav["date"] != layers["procedures"]["date"]:
        raise ValueError("Missing navigation points or mismatched procedure cycle")
    for name, pattern in [
        ("chart", r"chicago-\d{4}-\d{2}-\d{2}\.webp"),
        ("obstacles", r"obstacles-\d{4}-\d{2}-\d{2}\.bin"),
    ]:
        filename = layers[name]["file"]
        if not re.fullmatch(pattern, filename):
            raise ValueError(f"Unexpected {name} filename")
        source = regular(LAYERS / filename)
        size = source.stat().st_size
        if not size or (name == "obstacles" and size != layers[name]["records"] * 12):
            raise ValueError(f"Incomplete {name} layer")
        shutil.copyfile(source, out / filename)
    print("FAA cycle", layers["procedures"]["cycle"], "effective", nav["date"])


def grid(target, data, side):
    if len(gzip.decompress(data)) != 2 * side * side:
        raise ValueError(f"Incomplete terrain grid {target.name}")
    target.write_bytes(data)


def export_terrain(out):
    (out / "base").mkdir(parents=True)
    (out / "detail").mkdir()
    uri = regular(relief.BASE).as_uri() + "?mode=ro&immutable=1"
    with closing(sqlite3.connect(uri, uri=True)) as db:
        count = 0
        for number, data in db.execute("SELECT id, data FROM tiles ORDER BY id"):
            if number != count:
                raise ValueError("Missing base terrain tile")
            grid(out / "base" / f"{number}.bin", data, 240)
            count += 1
        if count != 12600:
            raise ValueError("Incomplete base terrain")
    index = relief.index()
    # Never publish an individual's downloaded grids or their location history.
    index["details"] = {code: index["details"][code] for code in relief.DEFAULT_DETAIL}
    for code in index["details"]:
        data = regular(relief.STORE / (code + ".gz")).read_bytes()
        grid(out / "detail" / (code + ".bin"), data, 1200)
    index["encoding"] = "gzip"
    (out / "index.json").write_text(json.dumps(index), encoding="utf-8")


def build():
    OUTPUT.parent.mkdir(exist_ok=True)
    if OUTPUT.is_symlink() or (OUTPUT.exists() and not (OUTPUT / ".waypoint-pages").is_file()):
        raise ValueError(f"Refusing to replace an unmanaged folder: {OUTPUT}")
    with tempfile.TemporaryDirectory(dir=OUTPUT.parent) as stage:
        out = Path(stage) / "site"
        out.mkdir()
        export_app(out)
        export_layers(out)
        export_terrain(out / "terrain")
        (out / ".waypoint-pages").touch()
        size = sum(p.stat().st_size for p in out.rglob("*") if p.is_file())
        if size >= 1_000_000_000:
            raise ValueError("Site exceeds the GitHub Pages size limit")
        if OUTPUT.exists():
            OUTPUT.rename(Path(stage) / "old")
        out.rename(OUTPUT)
        print(OUTPUT, f"({size / 1_000_000:.1f} MB)")


if __name__ == "__main__":
    build()
