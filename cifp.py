"""FAA CIFP18 training subset. Skip routes containing unsupported path terminators."""

import math
import re
from collections import defaultdict


def coord(s):
    sign = -1 if s[0] in "SW" else 1
    return round(sign * (int(s[1:-6]) + int(s[-6:-4]) / 60 + int(s[-4:]) / 360000), 7)


def racetrack(r, variation):
    length = r[74:78]
    timed = length.startswith("T")
    value = int(length[1:] if timed else length) / 10
    if r[43] not in "LR" or not 0 < value <= (5 if timed else 30):
        raise ValueError("Invalid hold")
    return dict(
        inbound=(int(r[70:74]) / 10 + variation) % 360,
        turn=r[43],
        distance=None if timed else value,
        minutes=value if timed else None,
        alt=int(r[84:89]),
    )


def dme_arc(row, centers, start, end):
    """Accept AF only when the named DME and both arc endpoints agree."""
    ident = row[50:54].strip()
    center = centers[ident, row[54:56]]
    radius = int(row[66:70]) / 10
    turn = row[43]
    if not 1 <= radius <= 50 or turn not in ("L", "R"):
        raise ValueError("Invalid DME arc")
    lat, lon = map(math.radians, center)
    bearings = []
    for fix in (start, end):
        y, x = map(math.radians, (fix["lat"], fix["lon"]))
        north = math.cos(lat) * math.sin(y) - math.sin(lat) * math.cos(y) * math.cos(
            x - lon
        )
        east = math.cos(y) * math.sin(x - lon)
        dot = math.sin(lat) * math.sin(y) + math.cos(lat) * math.cos(y) * math.cos(
            x - lon
        )
        dist = math.atan2(math.hypot(north, east), dot) * 3440.065
        if abs(dist - radius) > 0.15:
            raise ValueError("Fix off arc")
        bearings.append(math.degrees(math.atan2(east, north)))
    span = ((bearings[1] - bearings[0]) * (1 if turn == "R" else -1)) % 360
    if not 0.05 < span < 180:
        raise ValueError("Unsupported arc extent")
    return dict(station=ident, center=center, radius=radius, turn=turn)


def offset(fix, course, distance, ident):
    bearing = math.radians(course)
    arc = distance / 3440.065
    lat = math.radians(fix["lat"])
    y = math.asin(
        math.sin(lat) * math.cos(arc)
        + math.cos(lat) * math.sin(arc) * math.cos(bearing)
    )
    x = math.atan2(
        math.sin(bearing) * math.sin(arc) * math.cos(lat),
        math.cos(arc) - math.sin(lat) * math.sin(y),
    )
    return dict(
        id=ident,
        lat=round(math.degrees(y), 7),
        lon=round((fix["lon"] + math.degrees(x) + 180) % 360 - 180, 7),
        role="",
        alt=fix["alt"],
        constraint=fix["constraint"],
        turn="",
    )


def distance_transition(legs, final, fix, variation):
    # Only a positively intersecting FC -> CI -> CF ending at the final's
    # initial fix. Leave other termination sequences out of the menu.
    if [r[47:49] for r in legs] != ["FC", "CI", "CF"] or legs[-1][29:38] != final[0][
        29:38
    ]:
        return None
    first, intercept, end = legs
    source = fix(first)
    d = int(first[74:78]) / 10
    if not 0 < d < 100:
        return None
    out = offset(source, int(first[70:74]) / 10 + variation, d, f"D{d:.1f}")
    dest = fix(end)
    # Solve for a forward intercept with the inbound course extended back
    # from the next fix, in a local plane centered at the FC termination.
    east = (dest["lon"] - out["lon"]) * 60 * math.cos(math.radians(out["lat"]))
    north = (dest["lat"] - out["lat"]) * 60
    a = math.radians(int(intercept[70:74]) / 10 + variation)
    b = math.radians(dest["course"])
    det = math.sin(a - b)
    if abs(det) < 0.05:
        return None
    length = (east * math.cos(b) - north * math.sin(b)) / det
    remainder = (north * math.sin(a) - east * math.cos(a)) / det
    if not 0 < length < 60 or not 0 < remainder < 60:
        return None
    join = offset(out, math.degrees(a), length, "INTCP")
    return [source, out, join]


# ARINC 424 approach route type. Use the final segment type, since
# circling identifiers can use L for several localizer-based procedures.
LOCALIZER = {"L": "LOC", "B": "LOC BC", "X": "LDA", "U": "SDF"}
APPROACH_TYPES = "RILVSDBXU"


def parse(data):
    positions, mag, localizers, paths = {}, {}, {}, {}
    lpv, lp = set(), set()
    path_ids, channels = {}, {}
    stations, centers = {}, {}
    terminal = {}
    groups = defaultdict(lambda: defaultdict(list))
    for r in data.decode("ascii").splitlines():
        if len(r) != 132 or r[0] != "S":
            continue
        airport = r[6:10].strip()
        kind = r[4] + r[12] if r[4] == "P" else r[4:6]
        name = r[13:19].strip()
        if kind in ("PG", "PC", "EA", "D ") and re.fullmatch(
            "[NS][0-9]{8}[EW][0-9]{9}", r[32:51]
        ):
            key = (kind, airport if kind == "PG" else r[19:21], r[13:18].strip())
            positions[key] = [coord(r[32:41]), coord(r[41:51])]
        if kind == "D " and r[22:27].isdigit():
            stations[r[13:17].strip(), r[19:21]] = int(r[22:27]) * 10
            if re.fullmatch("[NS][0-9]{8}[EW][0-9]{9}", r[55:74]):
                centers[r[13:17].strip(), r[19:21]] = [coord(r[55:64]), coord(r[64:74])]
        if kind in ("PD", "PE") and r[38] in "01" and r[19] in "123456TV":
            # Keep the runway, common and enroute branches separate. Non-fix
            # legs must be represented explicitly, never bridged silently.
            is_dep = kind == "PD"
            branch = {
                "1": "runway" if is_dep else "transition",
                "2": "common",
                "3": "transition" if is_dep else "runway",
            }
            key = branch.get(
                str((int(r[19]) - 1) % 3 + 1) if r[19].isdigit() else "", "common"
            )
            proc = (
                terminal.setdefault(airport, {})
                .setdefault("departure" if is_dep else "arrival", {})
                .setdefault(name, {})
            )
            part = proc.setdefault(key, {}).setdefault(r[20:25].strip() or "ALL", [])
            part.append(
                [r[47:49], r[29:34].strip(), r[82:89].strip(), r[70:74].strip()]
            )
        if kind == "PA" and re.fullmatch("[EW][0-9]{4}", r[51:56]):
            mag[airport] = int(r[52:56]) * 0.1 * (-1 if r[51] == "W" else 1)
        if (
            kind == "PI"
            and r[22:27].isdigit()
            and (r[87:90].isdigit() or not r[87:90].strip())
        ):
            ident = r[13:17].strip()
            localizers[airport, ident, r[27:32].strip()] = dict(
                ident=ident,
                frequency=int(r[22:27]) * 10,
                angle=int(r[87:90].strip() or 0) / 100,
            )
        if kind == "PP":
            key = (airport, name, r[19:24].strip())
            if r[26] == "1" and r[66:70].isdigit():
                paths[key] = int(r[66:70]) / 100
                if re.fullmatch("W[A-Z0-9]{3}", r[32:36]):
                    path_ids[key] = r[32:36]
            if r[26] == "2":
                # Path point continuation pairs the approach identifier with
                # its five-digit WAAS channel. Keep service level independent.
                if r[46:49] == "LPV":
                    lpv.add(key)
                elif r[46:49] == "LP ":
                    lp.add(key)
                if re.fullmatch("[4-9][0-9]{4}", r[56:61]):
                    channels[key] = r[56:61]
        if kind == "PF" and r[13] in APPROACH_TYPES and r[38] in "01":
            groups[airport, name][r[19:25].strip()].append(r)
    result = defaultdict(list)

    def fix(r):
        ident = r[29:34].strip()
        kind = r[36:38]
        lat, lon = positions[kind, airport if kind == "PG" else r[34:36], ident]
        l = dict(
            id=ident,
            lat=lat,
            lon=lon,
            role=r[42].strip(),
            alt=int(r[84:89].strip() or 0),
            constraint=r[82].strip(),
            turn=r[43].strip(),
        )
        if r[47:49] == "CF":
            l["course"] = (int(r[70:74]) / 10 + mag[airport]) % 360
        return l

    for (airport, name), parts in sorted(
        groups.items(),
        key=lambda item: (item[0][0], APPROACH_TYPES.index(item[0][1][0]), item[0][1]),
    ):
        ils = name.startswith("I")
        rows = parts.get(name[0], []) or next(
            (v for k, v in parts.items() if k in ("S", "D", "V", "B", "X", "U")), []
        )
        if len(rows) < 4 or airport not in mag:
            continue
        try:
            variation = mag[airport]
            route_type = rows[0][19]
            end = next(
                i
                for i, r in enumerate(rows)
                if r[42] == "M" and (r[36:38] == "PG" or route_type in "LVSDUBX")
            )
            final, missed = rows[: end + 1], rows[end + 1 :]
            if sum(r[42] == "F" for r in final) != 1 or any(
                r[47:49] not in ("IF", "TF", "CF") for r in final
            ):
                continue
            faf = next(r for r in final if r[42] == "F")
            runway = final[-1][29:34].strip()
            vertical = None
            radio = None
            if route_type in "LVSDUBX":
                ident = faf[50:54].strip()
                if route_type in LOCALIZER:
                    station = next(
                        (
                            p
                            for (a, i, _), p in localizers.items()
                            if a == airport and i == ident
                        ),
                        None,
                    )
                    if not station:
                        continue
                    channel = station["frequency"]
                else:
                    channel = stations[ident, faf[54:56]]
                if not 108000 <= channel < 118000:
                    continue
                radio = dict(
                    ident=ident,
                    frequency=channel,
                    service=LOCALIZER.get(route_type, "VOR"),
                )

            if ils:
                loc = localizers[airport, faf[50:54].strip(), runway]
                if not 108000 <= loc["frequency"] < 112000:
                    continue
                vertical = dict(service="ILS", **loc)
            elif (airport, name, runway) in lpv:
                vertical = dict(service="LPV", angle=paths[airport, name, runway])
            if vertical and not 2 <= vertical["angle"] <= 6:
                continue
            if len(missed) < 2 or missed[-1][47:49] != "HM":
                continue
            hold = missed.pop()
            if hold[29:34] != missed[-1][29:34]:
                continue
            h = racetrack(hold, variation)
            climb = None
            if missed[0][47:49] == "CA":
                ca = missed.pop(0)
                climb = dict(course=int(ca[70:74]) / 10 + variation, alt=int(ca[84:89]))
            elif (
                len(missed) >= 3
                and missed[1][47:49] == "FA"
                and missed[0][29:38] == missed[1][29:38]
            ):
                ca = missed.pop(1)
                climb = dict(
                    course=(int(ca[70:74]) / 10 + variation) % 360,
                    alt=int(ca[84:89]),
                    after=1,
                )
            if not missed or any(r[47:49] not in ("DF", "TF", "CF") for r in missed):
                continue
            transitions = {}
            reversals, entry_arcs = {}, {}
            for k, legs in parts.items():
                if not k.startswith("A"):
                    continue
                label = k[1:].strip()
                last = legs[-1]
                try:
                    if legs[0][47:49] == "FC":
                        path = distance_transition(legs, final, fix, variation)
                        if path:
                            transitions[label] = path
                    elif last[47:49] in ("PI", "HF"):
                        if any(r[47:49] not in ("IF", "TF", "CF") for r in legs[:-1]):
                            continue
                        join = next(
                            i for i, r in enumerate(final) if r[29:34] == last[29:34]
                        )
                        if final[join][42] not in "IF":
                            continue
                        if last[47:49] == "PI":
                            if last[43] not in "LR" or final[join][42] != "F":
                                continue
                            spec = dict(
                                type="PI",
                                turn=last[43],
                                away=int(last[70:74]) / 10 + variation,
                                alt=int(last[84:89]),
                                limit=int(last[74:78]) / 10,
                            )
                        else:
                            spec = dict(type="HF", **racetrack(last, variation))
                        prefix = [fix(r) for r in legs[:-1]]
                        if prefix and prefix[-1]["id"] == last[29:34].strip():
                            prefix.pop()
                        spec["join"] = join
                        reversals[label] = spec
                        transitions[label] = prefix
                    elif (
                        last[29:34] == final[0][29:34]
                        and legs[0][47:49] == "IF"
                        and all(r[47:49] in ("TF", "CF", "AF") for r in legs[1:])
                    ):
                        prefix = [fix(r) for r in legs[:-1]]
                        # The last transition fix is shared with the final.
                        # Store its incoming arc separately so vectors and
                        # other transitions still fly their own entry path.
                        for i, leg in enumerate(legs[1:], 1):
                            if leg[47:49] != "AF":
                                continue
                            join = i == len(prefix)
                            endpoint = fix(final[0]) if join else prefix[i]
                            arc = dme_arc(leg, centers, prefix[i - 1], endpoint)
                            if join:
                                entry_arcs[label] = arc
                            else:
                                endpoint["arc"] = arc
                        transitions[label] = prefix
                except (ValueError, KeyError, StopIteration):
                    continue
            # Keep straight transitions first, followed by course reversals.
            transitions = dict(
                sorted(transitions.items(), key=lambda item: item[0] in reversals)
            )
            path_key = (airport, name, runway)
            # The missed approach point may precede the threshold by miles.
            # Only use an actual airport runway record for terrain inhibition.
            rw = re.match(r"^[A-Z](\d{2}[LRC]?)", name)
            threshold_id = (
                runway if final[-1][36:38] == "PG" else ("RW" + rw[1] if rw else "")
            )
            threshold = positions.get(("PG", airport, threshold_id))
            result[airport].append(
                dict(
                    name=name,
                    threshold=threshold,
                    transitions=transitions,
                    reversals=reversals,
                    **({"entryArcs": entry_arcs} if entry_arcs else {}),
                    vertical=vertical,
                    **({"lateral": "LP"} if path_key in lp else {}),
                    **(
                        {
                            "waas": dict(
                                ident=path_ids[path_key], channel=channels[path_key]
                            )
                        }
                        if path_key in channels and path_key in path_ids
                        else {}
                    ),
                    **({"radio": radio} if radio else {}),
                    final=list(map(fix, final)),
                    climb=climb,
                    missed=list(map(fix, missed)),
                    hold=h,
                )
            )
        except (ValueError, KeyError, StopIteration):
            continue
    return result, terminal, mag


def altitude_grid(data):
    """ARINC AS rows start at the SW corner and extend 30 cells east."""
    grid = {}
    for raw in data.splitlines():
        if raw[4:6] != b"AS" or len(raw) != 132:
            continue
        row = raw.decode("ascii")
        if not re.fullmatch(r"[NS]\d{2}[EW]\d{3}", row[13:20]):
            raise ValueError("Malformed grid location")
        lat = int(row[14:16]) * (-1 if row[13] == "S" else 1)
        west = int(row[17:20]) * (-1 if row[16] == "W" else 1)
        for i in range(30):
            value = row[30 + i * 3 : 33 + i * 3]
            if value.isdigit() and 0 < int(value) <= 600:
                grid[f"{lat},{(west + i + 180) % 360 - 180}"] = 100 * int(value)
    if len(grid) < 600:
        raise ValueError("Incomplete altitude grid")
    return grid
