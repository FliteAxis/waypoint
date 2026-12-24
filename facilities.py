"""Index NASR facility records alongside the points from the same cycle."""

import csv, io, re

VERSION = 4
RADIOS = {
    "ATIS": "ATIS",
    "AWOS": "AWOS",
    "ASOS": "ASOS",
    "CD": "Clearance",
    "GND": "Ground",
    "LCL": "Tower",
    "CTAF": "CTAF",
    "UNICOM": "Unicom",
    "APCH": "Approach",
    "DEP": "Departure",
}


def facilities(files, points, member):
    def rows(name):
        data = member(files, name + ".csv", 90_000_000).decode("latin1")
        return csv.DictReader(io.StringIO(data))

    def coords(row):
        if row["LAT_DECIMAL"] and row["LONG_DECIMAL"]:
            lat, lon = float(row["LAT_DECIMAL"]), float(row["LONG_DECIMAL"])
            if abs(lat) <= 90 and abs(lon) <= 180:
                return [round(lat, 6), round(lon, 6)]

    airports = {}
    sites = {}
    ids = {}
    for r in rows("APT_BASE"):
        k = r["ICAO_ID"] or r["ARPT_ID"]
        if points.get(k, [None, None, None])[2] != "APT" or r["SITE_TYPE_CODE"] not in (
            "A",
            "C",
        ):
            continue
        ids[r["ARPT_ID"]] = k
        sites[r["SITE_NO"]] = k
        airports[k] = dict(
            site=r["SITE_TYPE_CODE"],
            city=r["CITY"] + ", " + r["STATE_CODE"],
            fuel=r["FUEL_TYPES"],
            center=r["RESP_ARTCC_ID"],
            fss=r["FSS_ID"],
            runways=[],
            radio=[],
            arrivals=[],
            departures=[],
        )
    runway = {}
    for r in rows("APT_RWY"):
        k = sites.get(r["SITE_NO"])
        if k:
            item = [
                r["RWY_ID"],
                int(r["RWY_LEN"] or 0),
                int(r["RWY_WIDTH"] or 0),
                r["SURFACE_TYPE_CODE"],
                r["RWY_LGT_CODE"],
                [],
            ]
            airports[k]["runways"].append(item)
            runway[k, r["RWY_ID"]] = item[-1]
    for r in rows("APT_RWY_END"):
        key = sites.get(r["SITE_NO"]), r["RWY_ID"]
        if key in runway and (xy := coords(r)):
            runway[key].append([*xy, r["RWY_END_ID"]])
    for name, field in [("STAR", "arrivals"), ("DP", "departures")]:
        for r in rows(name + "_APT"):
            k = ids.get(r["ARPT_ID"], r["ARPT_ID"])
            if k in airports:
                proc = r[name + "_COMPUTER_CODE"]
                if proc and proc not in airports[k][field]:
                    airports[k][field].append(proc)
    ndb = {}
    for r in rows("NAV_BASE"):
        k = r["NAV_ID"]
        if (
            "NDB" in r["NAV_TYPE"]
            and re.fullmatch("[A-Z0-9]{2,5}", k)
            and (xy := coords(r))
        ):
            ndb[k] = [
                *xy,
                "NDB",
                r["NAME"],
                r["FREQ"],
                r["STATE_CODE"] + " " + r["COUNTRY_CODE"],
            ]
            points.setdefault(k, ndb[k])
    remote = {"RCAG": {}, "RCO": {}}
    sectors = {}
    pairs = {}
    # The R suffix denotes reception at the ground station. The aircraft
    # transmits on COM and monitors the associated VOR for replies.
    for r in rows("FRQ"):
        if r["FACILITY_TYPE"] == "NAVAID" and re.search(r"\bVOR", r["FREQ_USE"]):
            value = r["FREQ"].partition("/")[0]
            if re.fullmatch(r"1(?:0[89]|1[0-7])(?:\.\d+)?", value):
                pairs[r["FACILITY"]] = round(float(value) * 1000)
    for r in rows("FRQ"):
        try:
            raw = r["FREQ"]
            freq = round(float(raw.rstrip("RT")) * 1000)
        except ValueError:
            continue
        if (
            not (118000 <= freq <= 136975 and freq % 25 == 0)
            or r["FREQ_USE"] == "EMERG"
        ):
            continue
        t = r["FACILITY_TYPE"]
        if t in remote and (xy := coords(r)):
            key = (*xy, r["ARTCC_OR_FSS_ID"], r["FAC_NAME"])
            station = remote[t].setdefault(key, [])
            info = r["SECTORIZATION"].strip()
            if raw.endswith("R"):
                info = "TX " + info
            elif raw.endswith("T"):
                info = "RX " + info
            if [freq, info] not in station:
                station.append([freq, info])
            if t == "RCO" and raw.endswith("R") and r["FACILITY"] in pairs:
                duplex = [pairs[r["FACILITY"]], "RX " + r["FACILITY"] + " VOR"]
                if duplex not in station:
                    station.append(duplex)
        k = ids.get(r["SERVICED_FACILITY"])
        if k and r["SERVICED_SITE_TYPE"] == "AIRPORT":
            code = re.sub(r"/[PS]\b", "", r["FREQ_USE"])
            label = " / ".join(RADIOS.get(s, s) for s in code.split()) or "COM"
            if r["SECTORIZATION"]:
                sectors.setdefault((k, label, freq), set()).add(
                    r["SECTORIZATION"].strip()
                )
            pair = [label, freq]
            if pair not in airports[k]["radio"]:
                airports[k]["radio"].append(pair)
    for (key, label, freq), notes in sectors.items():
        item = next(f for f in airports[key]["radio"] if f[:2] == [label, freq])
        item.append(sorted(notes))
    for a in airports.values():
        a["runways"].sort(key=lambda rw: -rw[1])
        order = list(RADIOS.values())
        a["radio"].sort(
            key=lambda f: order.index(f[0]) if f[0] in order else len(order)
        )
    if len(runway) < 4000 or not airports["KUGN"]["radio"]:
        raise ValueError("Incomplete facility data")
    grouped = {
        t: [[*key, *freqs[0], freqs] for key, freqs in sites.items()]
        for t, sites in remote.items()
    }
    return dict(version=VERSION, airports=airports, ndb=ndb, **grouped)
