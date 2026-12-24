"""Refresh FAA training layers in the writable cache."""

import csv
import io
import json
import re
import subprocess
import tempfile
import zipfile
from datetime import date, datetime, timedelta, timezone
from pathlib import Path

import numpy as np
import rasterio
import shapefile
from PIL import Image
from rasterio.transform import from_bounds
from rasterio.warp import Resampling, reproject
from shapely.geometry import LineString

import facilities
from paths import CURL, CURL_FLAGS
from paths import LAYERS as root

today = datetime.now(timezone.utc).date()
anchor = date(2026, 11, 26)
cycle = today - timedelta(days=(today - anchor).days % 28)


def get(url, path, limit):
    subprocess.run(
        [
            CURL,
            "-q",
            "--fail",
            "--silent",
            "--show-error",
            "--proto",
            "=https",
            "--connect-timeout",
            "15",
            "--max-time",
            "240",
            "--max-filesize",
            str(limit),
            url,
            "-o",
            str(path),
        ],
        check=True,
        creationflags=CURL_FLAGS,
    )


def member(z, name, limit):
    info = z.getinfo(name)
    if info.file_size > limit:
        raise ValueError(name)
    return z.read(info)


def publish(name, data):
    tmp = root / (name + ".tmp")
    tmp.write_text(json.dumps(data, separators=(",", ":"), allow_nan=False))
    tmp.replace(root / name)


def metadata(name):
    f = root / name
    return json.loads(f.read_text()) if f.exists() else {}


def nav(work):
    current = metadata("nav.json")
    if (
        current.get("date") == str(cycle)
        and current.get("facilities", {}).get("version") == facilities.VERSION
    ):
        return
    path = work / "nav.zip"
    get(
        f"https://nfdc.faa.gov/webContent/28DaySub/28DaySubscription_Effective_{cycle}.zip",
        path,
        500_000_000,
    )
    z = zipfile.ZipFile(path)
    inner = next(n for n in z.namelist() if n.endswith("_CSV.zip"))
    files = zipfile.ZipFile(io.BytesIO(member(z, inner, 60000000)))
    points = {}
    duplicates = {}
    for kind in ["FIX", "NAV", "APT"]:
        for r in csv.DictReader(
            io.StringIO(member(files, kind + "_BASE.csv", 90000000).decode("latin1"))
        ):
            if r["EFF_DATE"] != cycle.strftime("%Y/%m/%d"):
                raise ValueError("Unexpected NASR effective date")
            if kind == "APT" and (
                r["SITE_TYPE_CODE"] not in ("A", "C")
                or r["FACILITY_USE_CODE"] != "PU"
                or r["ARPT_STATUS"] != "O"
            ):
                continue
            if kind == "NAV" and "VOR" not in r["NAV_TYPE"]:
                continue
            key = (
                r.get("ICAO_ID")
                or r.get("ARPT_ID")
                or r.get("NAV_ID")
                or r.get("FIX_ID")
            )
            if (
                not re.fullmatch("[A-Z0-9]{2,5}", key or "")
                or not r["LAT_DECIMAL"]
                or not r["LONG_DECIMAL"]
            ):
                continue
            lat, lon = float(r["LAT_DECIMAL"]), float(r["LONG_DECIMAL"])
            if abs(lat) > 90 or abs(lon) > 180:
                raise ValueError(key)
            if key in points:
                duplicates.setdefault(key, []).append(points[key])
            points[key] = [
                round(lat, 6),
                round(lon, 6),
                kind,
                r.get("ARPT_NAME") or r.get("NAME", ""),
                r.get("FREQ") or r.get("ELEV", ""),
                " ".join(
                    s
                    for s in (
                        r.get("STATE_CODE"),
                        r.get("ICAO_REGION_CODE") or r.get("COUNTRY_CODE"),
                    )
                    if s
                ),
            ]
    areas = []
    for ext in ["shp", "shx", "dbf"]:
        name = "Class_Airspace." + ext
        (work / name).write_bytes(
            member(z, "Additional_Data/Shape_Files/" + name, 550000000)
        )
    with shapefile.Reader(
        str(work / "Class_Airspace.shp"), encoding="latin1"
    ) as reader:
        for i, r in enumerate(reader.iterRecords()):
            if r.CLASS not in ("B", "C", "D"):
                continue
            s = reader.shape(i)
            edges = [*s.parts, len(s.points)]
            for start, stop in zip(edges, edges[1:]):
                ring = s.points[start:stop]
                areas.append(
                    [
                        r.CLASS,
                        [
                            [round(x, 5), round(y, 5)]
                            for x, y in LineString(ring).simplify(0.001).coords
                        ],
                        [
                            r.IDENT,
                            r.NAME,
                            r.LOWER_VAL,
                            r.LOWER_CODE,
                            r.UPPER_VAL,
                            r.UPPER_CODE,
                        ],
                    ]
                )
    if (
        len(points) < 10000
        or len(areas) < 100
        or not {"KARR", "KPWK", "KUGN"}.issubset(points)
    ):
        raise ValueError("Incomplete NASR")
    publish(
        "nav.json",
        dict(
            date=str(cycle),
            expires=str(cycle + timedelta(days=28)),
            points=points,
            special=current.get("special"),
            duplicates=duplicates,
            areas=areas,
            facilities=facilities.facilities(files, points, member),
        ),
    )


def special(work):
    """FAA AIS eight-week SUA edition. Keep working NASR data on feed failure."""
    data = metadata("nav.json")
    if not data.get("points"):
        raise ValueError("Waiting for the navigation layer")
    now = datetime.now(timezone.utc)
    current = data.get("special") or {}
    if current.get("version") == 2 and current.get("until", "") > now.isoformat():
        return
    item = "dd0d1b726e504137ab3c41b21835d05b"
    path = work / "item"
    get(
        f"https://www.arcgis.com/sharing/rest/content/items/{item}?f=json", path, 500000
    )
    meta = json.loads(path.read_bytes())
    if (
        meta.get("id") != item
        or meta.get("owner") != "AeronauticalInformationServices_FAA"
    ):
        raise ValueError("Unexpected SUA publisher")
    dates = re.findall(r"0901Z (\d{1,2} [A-Za-z]{3} \d{4})", meta["description"])
    start, end = [
        datetime.strptime(x, "%d %b %Y").replace(hour=9, minute=1, tzinfo=timezone.utc)
        for x in dates[:2]
    ]
    if not start <= now < end or end - start != timedelta(days=56):
        raise ValueError("Unexpected SUA edition")
    path = work / "sua.json"
    get(
        "https://services6.arcgis.com/ssFJjBXIUyZDrSYZ/arcgis/rest/services/Special_Use_Airspace/FeatureServer/0/query?where=1%3D1&outFields=*&outSR=4326&f=geojson",
        path,
        65_000_000,
    )
    raw = json.loads(path.read_bytes())
    if (
        raw.get("exceededTransferLimit")
        or raw.get("type") != "FeatureCollection"
        or len(raw["features"]) < 1200
    ):
        raise ValueError("Incomplete SUA")

    def ring(coords):
        if (
            len(coords) < 4
            or coords[0] != coords[-1]
            or any(not (-180 <= x <= 180 and -90 <= y <= 90) for x, y in coords)
        ):
            raise ValueError("Invalid SUA ring")
        return [
            [round(x, 5), round(y, 5)]
            for x, y in LineString(coords).simplify(0.0005).coords
        ]

    def bound(p, key):
        code = p[key + "_CODE"]
        if code == "UNLTD":
            return [None, "UNL"]
        n = int(p[key + "_VAL"])
        if not 0 <= n <= 100000:
            raise ValueError("Invalid SUA altitude")
        if code == "STD" and p[key + "_UOM"] == "FL":
            return [100 * n, "FL"]
        if p[key + "_UOM"] != "FT":
            raise ValueError("Invalid SUA units")
        return [n, ("AGL" if n else "SFC") if code == "SFC" else code or "?"]

    areas = []
    for entry in raw["features"]:
        p = entry["properties"]
        kind = p["TYPE_CODE"]
        if (
            kind not in ("P", "R", "MOA", "A", "W", "D")
            or entry["geometry"]["type"] != "Polygon"
        ):
            raise ValueError("Unknown SUA type")
        outer, *holes = map(ring, entry["geometry"]["coordinates"])
        name = p["NAME"][:60]
        areas.append(
            [
                "S" + kind,
                outer,
                [
                    name,
                    name,
                    *bound(p, "LOWER"),
                    *bound(p, "UPPER"),
                    (p["CONT_AGENT"] or "")[:90],
                    p["EXCLUSION"] == "1",
                    p["UPPER_DESC"] == "TNI",
                    (p.get("COMM_NAME") or "")[:100],
                    (p.get("TIMESOFUSE") or "")[:350],
                ],
                holes,
            ]
        )
    data["special"] = dict(
        version=2,
        date=str(start.date()),
        expires=str(end.date()),
        until=end.isoformat(),
        areas=areas,
    )
    publish("nav.json", data)


def chart(work):
    page = work / "catalog"
    get(
        "https://www.faa.gov/air_traffic/flight_info/aeronav/digital_products/vfr/",
        page,
        5000000,
    )
    dates = sorted(
        {
            datetime.strptime(s, "%m-%d-%Y").date()
            for s in re.findall(
                r"https://aeronav.faa.gov/visual/([0-9-]+)/sectional-files/Chicago.zip",
                page.read_text(),
            )
        }
    )
    start = max(d for d in dates if d <= today)
    end = min([d for d in dates if d > today], default=start + timedelta(days=56))
    name = f"chicago-{start}.webp"
    if metadata("chart.json").get("date") == str(start) and (root / name).exists():
        return
    get(
        f"https://aeronav.faa.gov/visual/{start:%m-%d-%Y}/sectional-files/Chicago.zip",
        work / "chart.zip",
        200000000,
    )
    tif = work / "chart.tif"
    tif.write_bytes(
        member(zipfile.ZipFile(work / "chart.zip"), "Chicago SEC.tif", 300000000)
    )
    bounds = [-90, 40.55, -86.5, 43.65]
    with rasterio.open(tif) as src:
        dst = np.zeros((7440, 6300), dtype="uint8")
        reproject(
            rasterio.band(src, 1),
            dst,
            dst_transform=from_bounds(*bounds, 6300, 7440),
            dst_crs="EPSG:4326",
            resampling=Resampling.nearest,
        )
        if dst.std() < 2:
            raise ValueError("Empty chart")
        Image.fromarray(
            np.array(list(src.colormap(1).values()), dtype="uint8")[dst][:, :, :3]
        ).save(work / "out.webp", quality=86)
    (work / "out.webp").replace(root / name)
    publish(
        "chart.json", dict(date=str(start), expires=str(end), bounds=bounds, file=name)
    )


def procedures(work):
    from cifp import altitude_grid, parse

    cached = metadata("procedures.json")
    if cached.get("date") == str(cycle) and cached.get("schema") == 9:
        return
    path = work / "cifp.zip"
    get(
        f"https://aeronav.faa.gov/Upload_313-d/cifp/CIFP_{cycle:%y%m%d}.zip",
        path,
        65_000_000,
    )
    data = member(zipfile.ZipFile(path), "FAACIFP18", 120_000_000)
    if not data.startswith(b"HDR01FAACIFP18"):
        raise ValueError("Missing CIFP header")
    first = cycle - timedelta(days=28 * ((cycle.timetuple().tm_yday - 1) // 28))
    expected = f"{cycle:%y}{(cycle - first).days // 28 + 1:02}"
    if data[35:39].decode() != expected:
        raise ValueError("Unexpected CIFP cycle")
    airports, terminal, variation = parse(data)
    if len(airports) < 100 or not airports.get("KUGN"):
        raise ValueError("Incomplete CIFP")
    publish(
        "procedures.json",
        dict(
            schema=9,
            mora=altitude_grid(data),
            cycle=expected,
            terminal=terminal,
            variation=variation,
            date=str(cycle),
            expires=str(cycle + timedelta(days=28)),
            airports=airports,
        ),
    )


def obstacles(work):
    """Index FAA DOF by latitude. The product is normally released on Tuesday."""
    anchor = date(2026, 11, 22)
    edition = today - timedelta(days=2)
    edition -= timedelta(days=(edition - anchor).days % 56)
    if metadata("obstacles.json").get("date") == str(edition):
        return
    path = work / "dof.zip"
    get(f"https://aeronav.faa.gov/Obst_Data/DOF_{edition:%y%m%d}.zip", path, 80_000_000)
    with zipfile.ZipFile(path) as z:
        data = io.BytesIO(member(z, "DOF.DAT", 150_000_000))
    if edition.strftime("%m/%d/%y").encode() not in data.readline():
        raise ValueError("DOF edition")

    def angle(field):
        deg, minutes, sec = field[:-1].split()
        return round(
            (int(deg) + int(minutes) / 60 + float(sec) / 3600)
            * (-100000 if field[-1:] in (b"S", b"W") else 100000)
        )

    records = []
    for line in data:
        if len(line) < 94 or line[12:14] != b"US":
            continue
        try:
            lat, lon = angle(line[35:47]), angle(line[48:61])
            above, msl = int(line[83:88]), int(line[89:94])
            if (
                -9000000 <= lat <= 9000000
                and -18000000 <= lon <= 18000000
                and 0 < above < 32767
                and -2000 < msl < 32767
            ):
                records.append((lat, lon, above, msl))
        except ValueError:
            continue
    if len(records) < 100000:
        raise ValueError("Incomplete DOF")
    filename = f"obstacles-{edition}.bin"
    import struct

    temp = root / (filename + ".tmp")
    with temp.open("wb") as out:
        for r in sorted(records):
            out.write(struct.pack("<iihh", *r))
    temp.replace(root / filename)
    publish(
        "obstacles.json",
        dict(
            file=filename,
            date=str(edition),
            expires=str(edition + timedelta(days=58)),
            records=len(records),
        ),
    )


def refresh():
    failed = False
    root.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(dir=root) as d:
        for task in [procedures, nav, special, chart, obstacles]:
            try:
                task(Path(d))
            except Exception as e:
                failed = True
                print(task.__name__, e, flush=True)
    return int(failed)


if __name__ == "__main__":
    raise SystemExit(refresh())
