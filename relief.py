"""Local training terrain. The USGS maximum grid and 3DEP have independent releases."""

import argparse
import datetime as dt
import gzip
import hashlib
import json
import re
import shutil
import sqlite3
import subprocess
import tempfile
import zipfile
from contextlib import closing
from pathlib import Path

import numpy as np
import rasterio
from rasterio.windows import Window

from paths import CURL, CURL_FLAGS
from paths import TERRAIN as STORE

BASE = STORE / "gmted2010.sqlite3"
ARCHIVE = "https://edcintl.cr.usgs.gov/downloads/sciweb1/shared/topo/downloads/GMTED/Grid_ZipFiles/mx30_grd.zip"
ARCHIVE_DIGEST = "b38b007f8a547433b65f3a525e19d4dc4130ab056a0e97241f6e7dbc2837d533"
ARCHIVE_SIZE = 248593143
DETAILED = "https://prd-tnm.s3.amazonaws.com/StagedProducts/Elevation/1/TIFF/current"
TILE_ID = re.compile(r"([ns])([0-9]{2})([we])([0-9]{3})")
VOID = -32768
# The 30" maximum grid starts one half arc-second southwest of integral degrees.
SHIFT = 1 / 7200
DEFAULT_DETAIL = (
    "n42w089",
    "n42w088",
    "n43w088",
    "n43w089",
    "n40w107",
    "n40w108",
    "n44w111",
    "n44w112",
    "n39w120",
    "n39w121",
)


def date():
    return dt.datetime.now(dt.timezone.utc).date()


def fetch(url, destination, limit, byte_range=None):
    args = [
        CURL,
        "-q",
        "--fail",
        "--silent",
        "--show-error",
        "--proto",
        "=https",
        "--connect-timeout",
        "12",
        "--retry",
        "1",
        "--max-time",
        "180",
        "--max-filesize",
        str(limit),
    ]
    if byte_range:
        args.extend(["--range", byte_range])
    subprocess.run(
        [*args, url, "-o", str(destination)], check=True, creationflags=CURL_FLAGS
    )


def download_archive(work):
    path = work / "base.zip"
    block = work / "part"
    with path.open("wb") as out:
        for start in range(0, ARCHIVE_SIZE, 25000000):
            end = min(start + 25000000, ARCHIVE_SIZE)
            fetch(ARCHIVE, block, end - start, f"{start}-{end - 1}")
            if block.stat().st_size != end - start:
                raise ValueError("Short GMTED2010 transfer")
            with block.open("rb") as src:
                shutil.copyfileobj(src, out)
    return path


def encode(metres):
    # Keep missing terrain distinct from sea level. Store heights as feet MSL.
    values = np.asarray(metres)
    valid = np.isfinite(values) & (values >= -1000) & (values <= 9200)
    if not np.all(valid | (values == VOID)):
        raise ValueError("Unexpected terrain elevation")
    return np.where(valid, np.rint(values / 0.3048), VOID).astype("<i2")


def build_base(archive=None):
    STORE.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(dir=STORE) as folder:
        work = Path(folder)
        source = archive or download_archive(work)
        with source.open("rb") as src:
            if hashlib.file_digest(src, "sha256").hexdigest() != ARCHIVE_DIGEST:
                raise ValueError("Unexpected GMTED2010 archive")
        # Read only the grid files. GDAL can then seek without decompressing the
        # same portion of the large ZIP for every block.
        with zipfile.ZipFile(source) as z:
            for entry in z.infolist():
                if not re.fullmatch("mx30_grd/[a-z0-9]+[.]adf", entry.filename):
                    continue
                with (
                    z.open(entry) as src,
                    (work / Path(entry.filename).name).open("wb") as out,
                ):
                    shutil.copyfileobj(src, out)
        temp = work / "terrain.sqlite3"
        con = sqlite3.connect(temp)
        try:
            con.execute(
                "create table tiles (id integer primary key, data blob not null)"
            )
            with rasterio.open(work / "hdr.adf") as dem:
                if (
                    dem.shape != (16800, 43200)
                    or dem.crs.to_epsg() != 4326
                    or not np.allclose(
                        dem.bounds,
                        [-180 - SHIFT, -56 - SHIFT, 180 - SHIFT, 84 - SHIFT],
                        rtol=0,
                        atol=1e-7,
                    )
                    or dem.nodata != VOID
                ):
                    raise ValueError("Unexpected GMTED grid")
                # 2 by 2 degrees, row-major from north to south.
                for y in range(70):
                    band = encode(dem.read(1, window=Window(0, 240 * y, 43200, 240)))
                    for x in range(180):
                        area = band[:, 240 * x : 240 * (x + 1)]
                        packed = gzip.compress(area.tobytes(), compresslevel=2, mtime=0)
                        con.execute(
                            "insert into tiles values(?,?)", (y * 180 + x, packed)
                        )
            con.commit()
            if con.execute("pragma quick_check").fetchone() != ("ok",):
                raise ValueError("Invalid terrain database")
        finally:
            con.close()
        temp.replace(BASE)
    print(f"GMTED2010 installed, {BASE.stat().st_size // 1000000} MB", flush=True)


def coordinates(code):
    m = TILE_ID.fullmatch(code)
    if not m:
        raise ValueError("Invalid tile name")
    ns, lat, ew, lon = m.groups()
    return int(lat) * (-1 if ns == "s" else 1), int(lon) * (-1 if ew == "w" else 1)


def supported(code):
    n, w = coordinates(code)
    return code == f"n{n:02d}w{-w:03d}" and (
        (25 <= n <= 50 and -126 <= w <= -67) or (51 <= n <= 72 and -180 <= w <= -130)
    )


def build_detail(code, source=None):
    if not supported(code):
        raise ValueError("Detailed grid outside supported region")
    north, west = coordinates(code)
    STORE.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(dir=STORE) as folder:
        work = Path(folder)
        if source is None:
            source = work / "tile.tif"
            fetch(f"{DETAILED}/{code}/USGS_1_{code}.tif", source, 85_000_000)
        with rasterio.open(source, driver="GTiff") as dem:
            pad = 6 / 3600
            if (
                dem.shape != (3612, 3612)
                or dem.count != 1
                or dem.crs.to_epsg() not in (4269, 4326)
                or not np.allclose(
                    dem.bounds,
                    [west - pad, north - 1 - pad, west + 1 + pad, north + pad],
                    rtol=0,
                    atol=1e-6,
                )
                or dem.transform.b
                or dem.transform.d
                or dem.transform.e >= 0
            ):
                raise ValueError("Unexpected 3DEP tile geometry")
            # Discard the six-sample border, then retain peaks at 3" spacing.
            heights = dem.read(1, window=Window(6, 6, 3600, 3600), masked=True).filled(
                VOID
            )
            if not np.any(heights != VOID):
                raise ValueError("Empty 3DEP tile")
            cells = encode(heights.reshape(1200, 3, 1200, 3).max(axis=(1, 3)))
        temp = work / "height.gz"
        temp.write_bytes(gzip.compress(cells.tobytes(), compresslevel=4, mtime=0))
        temp.replace(STORE / (code + ".gz"))
    print(f"USGS 3DEP installed for {code}", flush=True)


def tile_dates():
    return {
        p.stem: dt.datetime.fromtimestamp(p.stat().st_mtime, dt.timezone.utc).date()
        for p in STORE.glob("*.gz")
        if TILE_ID.fullmatch(p.stem) and supported(p.stem)
    }


def index():
    return {
        "base": BASE.is_file(),
        "shift": SHIFT,
        "details": {k: str(v) for k, v in tile_dates().items()},
    }


def read_base(number):
    with closing(
        sqlite3.connect(BASE.as_uri() + "?mode=ro&immutable=1", uri=True)
    ) as con:
        result = con.execute("select data from tiles where id=?", (number,)).fetchone()
        return result[0] if result else None


def refresh():
    if not BASE.exists():
        build_base()
    installed = tile_dates()
    for code in sorted(set(DEFAULT_DETAIL) | installed.keys()):
        if code in installed and (date() - installed[code]).days < 30:
            continue
        try:
            build_detail(code)
        except (ValueError, OSError, subprocess.SubprocessError) as exc:
            print("Keeping existing terrain", code, exc, flush=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--archive", type=Path, help="Rebuild using the official mx30_grd.zip"
    )
    parser.add_argument("--detail", nargs="+", help="USGS grid names, e.g. n40w107")
    parser.add_argument("--refresh", action="store_true")
    args = parser.parse_args()
    if args.archive:
        build_base(args.archive)
    if args.detail:
        for code in args.detail:
            build_detail(code)
    if args.refresh or (not args.archive and not args.detail):
        refresh()
    print(json.dumps(index()))
