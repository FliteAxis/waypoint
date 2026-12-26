"""Export a self-contained GitHub Pages site from an isolated trainer cache."""

import gzip
import hashlib
import json
import os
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
POLICY = "default-src 'self'; object-src 'none'; base-uri 'none'; form-action 'none'"
BEACON = "https://static.cloudflareinsights.com/beacon.min.js"
REPORTS = "https://cloudflareinsights.com/cdn-cgi/rum"


def regular(path):
    if not path.is_file() or path.is_symlink():
        raise ValueError(f"Missing file or unexpected link: {path.name}")
    return path


def web_html(source, name, analytics_token):
    policy = POLICY + "; connect-src 'self'"
    if analytics_token and name == "index.html":
        policy += f" {REPORTS}; script-src 'self' {BEACON}"
        config = json.dumps({"token": analytics_token})
        snippet = f"""<script type="module" src="{BEACON}" data-cf-beacon='{config}'></script>"""
        source = source.replace("</body>", f"  {snippet}\n  </body>")
    if analytics_token and name == "legal.html":
        source = source.replace(
            "</main>",
            """  <h2>Web analytics</h2>
      <p>The hosted trainer uses <a href="https://developers.cloudflare.com/web-analytics/data-metrics/data-origin-and-collection/"
        target="_blank" rel="noopener noreferrer">Cloudflare Web Analytics</a>
        to measure visits and page performance. Waypoint does not send
        flight plans, control inputs or checklist notes to analytics.
        The local, desktop and Docker editions omit the analytics script.</p>
    </main>""",
        )
    html = re.sub(r"<!-- local:start -->.*?<!-- local:end -->", "", source, flags=re.S)
    html = re.sub(r"data-web-only\s+hidden\b", "data-web-only", html)
    html = html.replace('<html lang="en">', '<html lang="en" data-hosting="pages">')
    html = html.replace(
        '<meta charset="utf-8" />',
        f'<meta charset="utf-8" />\n    <meta http-equiv="Content-Security-Policy" content="{policy}" />',
    )
    if (
        "local:" in html
        or 'data-hosting="pages"' not in html
        or policy not in html
        or 'type="password"' in html
        or 'id="trafficKey"' in html
    ):
        raise ValueError("Check static HTML markers and credential controls")
    return html


def export_app(out, analytics_token=""):
    if analytics_token and not re.fullmatch(r"[0-9a-f]{32}", analytics_token):
        raise ValueError("Expected a public Cloudflare Web Analytics site token")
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
        if path.suffix == ".html":
            source = web_html(source, path.name, analytics_token)
        assets[path.name] = source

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
    titles = {
        "nav": "Airports and navaids",
        "procedures": "Instrument procedures",
        "chart": "Chicago sectional",
        "obstacles": "Digital obstacles",
        "special": "Special use airspace",
    }
    report = [
        "### Validated FAA editions",
        "",
        "| Map layer | Effective | Expires |",
        "| --- | --- | --- |",
    ]
    for name, layer in layers.items():
        expiration = layer.get("until") or layer["expires"]
        report.append(f"| {titles[name]} | {layer['date']} | {expiration} |")
    summary = os.environ.get("GITHUB_STEP_SUMMARY")
    if summary:
        with Path(summary).open("a", encoding="utf-8") as out_summary:
            out_summary.write("\n".join(report) + "\n")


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
        export_app(out, os.environ.get("WAYPOINT_WEB_ANALYTICS_TOKEN", ""))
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
