"""Build static U.S. map detail from Natural Earth's public domain cultural data."""

from pathlib import Path
import tempfile
import shapefile
from shapely.geometry import LineString
from update import get, publish


def build(work):
    roads, towns = [], []
    lines = []
    for layer in [
        "roads",
        "populated_places",
        "railroads",
        "admin_1_states_provinces_lines",
        "rivers_lake_centerlines",
        "lakes",
    ]:
        folder = (
            "physical" if layer in ("rivers_lake_centerlines", "lakes") else "cultural"
        )
        path = work / (layer + ".zip")
        get(
            f"https://naturalearth.s3.amazonaws.com/10m_{folder}/ne_10m_{layer}.zip",
            path,
            80000000,
        )
        with shapefile.Reader(
            str(path), encoding="utf-8", encodingErrors="replace"
        ) as shp:
            for i, r in enumerate(shp.iterRecords()):
                if layer == "roads":
                    if r.sov_a3 != "USA" or r.type in ("Ferry Route", "Road"):
                        continue
                    s = shp.shape(i)
                    ends = [*s.parts, len(s.points)]
                    for a, b in zip(ends, ends[1:]):
                        if b - a < 2:
                            continue
                        line = LineString(s.points[a:b]).simplify(0.004)
                        roads.append(
                            [
                                int(r.type == "Secondary Highway"),
                                [[round(x, 4), round(y, 4)] for x, y in line.coords],
                                (r.name or r.routeraw or "")[:32],
                            ]
                        )
                elif layer != "populated_places":
                    if layer.startswith("admin") and r.ADM0_A3 != "USA":
                        continue
                    s = shp.shape(i)
                    if not s.points:
                        continue
                    left, bottom, right, top = s.bbox
                    if top < 18 or bottom > 72 or left > -65 or right < -180:
                        continue
                    if not (
                        (left < -66 and right > -126 and top >= 24 and bottom <= 50)
                        or (left < -130 and top > 50)
                        or (right < -153 and bottom <= 23)
                    ):
                        continue
                    kind = {
                        "railroads": "rail",
                        "admin_1_states_provinces_lines": "state",
                        "rivers_lake_centerlines": "river",
                        "lakes": "lake",
                    }[layer]
                    attrs = r.as_dict()
                    title = attrs.get("name_en") or attrs.get("name") or ""
                    if kind in ("lake", "river") and not title:
                        continue
                    ends = [*s.parts, len(s.points)]
                    for a, b in zip(ends, ends[1:]):
                        if b - a < 2:
                            continue
                        line = LineString(s.points[a:b]).simplify(0.005)
                        lines.append(
                            [
                                kind,
                                title[:44],
                                [[round(x, 4), round(y, 4)] for x, y in line.coords],
                            ]
                        )
                elif r.ADM0_A3 == "USA":
                    towns.append(
                        [
                            round(r.LATITUDE, 4),
                            round(r.LONGITUDE, 4),
                            r.NAMEASCII,
                            r.POP_MAX,
                        ]
                    )
    if len(roads) < 1000 or len(towns) < 100:
        raise ValueError("Incomplete land data")
    publish(
        "land.json",
        dict(roads=roads, lines=lines, towns=sorted(towns, key=lambda row: -row[3])),
    )


if __name__ == "__main__":
    with tempfile.TemporaryDirectory() as d:
        build(Path(d))
