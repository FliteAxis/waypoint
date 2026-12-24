"""Opt-in nearby traffic. Only the public, keyless feed has a shared cache."""

import http.client
import json
import math
import re
import ssl
import subprocess
import threading
import time
from datetime import datetime
from urllib.parse import urlencode

import certifi

from paths import CURL, CURL_FLAGS

INTERVAL = 15
MAX_AGE = 30
ENDPOINT = "https://api.adsb.lol/v2/point"
ROUTE = re.compile(r"/traffic/(-?[0-9]{1,3})/(-?[0-9]{1,4})")


def number(v, low, high):
    return type(v) in (int, float) and low <= v <= high and math.isfinite(v)


def track_sample(lat, lon, altitude, stamp, now, gs, course, rate):
    if not (
        number(lat, -90, 90)
        and number(lon, -180, 180)
        and number(altitude, -1500, 70000)
        and -5 <= now - stamp < MAX_AGE
    ):
        return None
    motion = number(gs, 0, 1400) and number(course, 0, 360)
    return dict(
        pos=[lat, lon],
        alt=altitude,
        track=course if motion else None,
        speed=gs if motion else 0,
        vs=rate if number(rate, -12000, 12000) else 0,
        at=round(stamp * 1000),
    )


def normalize(data, now):
    stamp = data.get("now")
    if not number(stamp, 1, 1e14) or not isinstance(data.get("ac"), list):
        raise ValueError("Invalid feed")
    stamp = stamp / 1000 if stamp > 1e11 else stamp
    if not -5 <= now - stamp < MAX_AGE:
        raise ValueError("Stale snapshot")
    tracks = []
    for ac in data["ac"]:
        if not isinstance(ac, dict):
            continue
        lat, lon, altitude, age = (
            ac.get(k) for k in ("lat", "lon", "alt_baro", "seen_pos")
        )
        if not number(age, 0, MAX_AGE):
            continue
        track = track_sample(
            lat,
            lon,
            altitude,
            stamp - age,
            now,
            ac.get("gs"),
            ac.get("track"),
            ac.get("baro_rate"),
        )
        if track:
            tracks.append(track)
    return dict(at=round(stamp * 1000), tracks=tracks)


def request_snapshot(lat, lon):
    # A numeric center and fixed radius are the only URL inputs. Do not follow redirects.
    url = f"{ENDPOINT}/{lat / 10:.1f}/{lon / 10:.1f}/50"
    res = subprocess.run(
        [
            CURL,
            "-q",
            "--silent",
            "--show-error",
            "--proto",
            "=https",
            "--max-time",
            "8",
            "--connect-timeout",
            "4",
            "--max-filesize",
            "3000000",
            "--user-agent",
            "Waypoint-GNS-Trainer/1.0 (local training)",
            "--write-out",
            "\n%{response_code}|%header{retry-after}|%header{x-ratelimit-remaining}",
            url,
        ],
        stdout=subprocess.PIPE,
        stderr=subprocess.DEVNULL,
        check=True,
        creationflags=CURL_FLAGS,
        timeout=10,
    )
    body, _, tail = res.stdout.rpartition(b"\n")
    code, delay, remaining = tail.decode("ascii").split("|")
    if code == "429":
        return {
            "error": "quota",
            "retry": max(15, int(delay) if delay.isdigit() else 3600),
        }
    if code != "200":
        raise ValueError("Feed unavailable")
    data = json.loads(body)
    if not isinstance(data, dict):
        raise ValueError("Invalid response")
    result = normalize(data, time.time())
    if remaining.isdigit():
        result["remaining"] = int(remaining)
    return result


class Nearby:
    def __init__(self):
        self.lock = threading.Lock()
        self.until = 0
        self.cached = None
        self.area = None

    def read(self, lat, lon):
        if not self.lock.acquire(blocking=False):
            return {"error": "busy", "retry": 2}
        try:
            wait = math.ceil(self.until - time.monotonic())
            if wait > 0:
                if self.area == (lat, lon) or self.cached.get("error") == "quota":
                    return {**self.cached, "retry": wait}
                return {"error": "busy", "retry": wait}
            try:
                result = request_snapshot(lat, lon)
            except (
                ValueError,
                RecursionError,
                OverflowError,
                OSError,
                subprocess.SubprocessError,
            ):
                result = {"error": "unavailable", "retry": 45}
            self.cached = result
            self.area = (lat, lon)
            self.until = time.monotonic() + result.get("retry", INTERVAL)
            return result
        finally:
            self.lock.release()


# Fixed providers only. Coordinates are tenths of a degree, as on the free feed.
KEYED_ROUTE = re.compile(
    r"/traffic/(fr24|flightaware)/(-?[0-9]{1,3})/(-?[0-9]{1,4})/(1|2|6|12|24|40)"
)
HOSTS = {"fr24": "fr24api.flightradar24.com", "flightaware": "aeroapi.flightaware.com"}
FR_LIMIT = 20
MAX_BYTES = 3_000_000
MAX_KEY_BODY = 4096


def parse_key(raw):
    payload = json.loads(raw.decode("utf-8"))
    if not isinstance(payload, dict) or set(payload) != {"key"}:
        raise ValueError("Invalid credentials")
    key = payload["key"]
    if not isinstance(key, str) or not re.fullmatch(r"[!-~]{1,2048}", key):
        raise ValueError("Invalid credentials")
    return key


def query(provider, lat, lon, radius):
    # Include the error from rounding ownship. Clip at the date line instead
    # of silently spending a second request or searching a much larger box.
    lat, lon = lat / 10, lon / 10
    half = (radius + 5) / 60
    width = half / max(0.12, math.cos(math.radians(lat)))
    north, south = min(90, lat + half), max(-90, lat - half)
    west, east = max(-180, lon - width), min(180, lon + width)
    if provider == "fr24":
        return "/api/live/flight-positions/light?" + urlencode(
            {
                "bounds": f"{north:.3f},{south:.3f},{west:.3f},{east:.3f}",
                "gspeed": "35-1400",
                "data_sources": "ADSB,MLAT,UAT",
                "limit": FR_LIMIT,
            }
        )
    if provider == "flightaware":
        return "/aeroapi/flights/search?" + urlencode(
            {
                "query": f'-latlong "{south:.3f} {west:.3f} {north:.3f} {east:.3f}"',
                "max_pages": 1,
            }
        )
    raise ValueError("Unknown provider")


def position_time(value):
    if not isinstance(value, str) or len(value) > 48:
        return None
    try:
        ts = datetime.fromisoformat(value.replace("Z", "+00:00"))
        return ts.timestamp() if ts.tzinfo else None
    except (ValueError, OverflowError, OSError):
        return None


def normalize_provider(provider, data, now):
    fr = provider == "fr24"
    rows = data.get("data" if fr else "flights") if isinstance(data, dict) else None
    if not isinstance(rows, list):
        raise ValueError("Invalid flight data")
    tracks = []
    stale = False
    for row in rows:
        if not isinstance(row, dict):
            continue
        pos = row if fr else row.get("last_position")
        if not isinstance(pos, dict):
            continue
        stamp = position_time(pos.get("timestamp"))
        if stamp is None:
            continue
        if now - stamp >= MAX_AGE:
            stale = True
            continue
        if fr:
            # Light has no airborne flag. Exclude slow / zero-altitude reports.
            if (
                pos.get("source") == "ESTIMATED"
                or not number(pos.get("gspeed"), 35, 1400)
                or pos.get("alt") == 0
            ):
                continue
            track = track_sample(
                pos.get("lat"),
                pos.get("lon"),
                pos.get("alt"),
                stamp,
                now,
                pos.get("gspeed"),
                pos.get("track"),
                pos.get("vspeed"),
            )
        else:
            # AeroAPI reports hundreds of feet and a trend, not a climb rate.
            # Do not manufacture a vertical speed or extrapolate altitude.
            alt = pos.get("altitude")
            if not number(alt, -15, 700) or pos.get("update_type") in ("P", "X"):
                continue
            track = track_sample(
                pos.get("latitude"),
                pos.get("longitude"),
                alt * 100,
                stamp,
                now,
                pos.get("groundspeed"),
                pos.get("heading"),
                None,
            )
        if track:
            tracks.append(track)
    links = data.get("links")
    partial = (
        len(rows) >= FR_LIMIT
        if fr
        else bool(isinstance(links, dict) and links.get("next"))
    )
    return {
        "at": round(now * 1000),
        "tracks": tracks,
        "partial": partial,
        "stale": stale and not tracks,
    }


def fetch_provider(provider, key, lat, lon, radius):
    # Never put a key in a URL, shell argument, cache, returned error or log.
    # http.client makes exactly one TLS request and never follows redirects.
    path = query(provider, lat, lon, radius)
    headers = {"Accept": "application/json", "User-Agent": "Waypoint-GNS-Trainer/1.0"}
    if provider == "fr24":
        headers.update({"Authorization": "Bearer " + key, "Accept-Version": "v1"})
    else:
        headers["x-apikey"] = key
    conn = http.client.HTTPSConnection(
        HOSTS[provider],
        timeout=8,
        context=ssl.create_default_context(cafile=certifi.where()),
    )
    try:
        conn.request("GET", path, headers=headers)
        response = conn.getresponse()
        if response.status == 429:
            delay = response.getheader("Retry-After", "")
            retry = int(delay) if delay.isdigit() and len(delay) <= 7 else 60
            return {"error": "quota", "retry": max(INTERVAL, retry)}
        if response.status != 200:
            return {
                "error": {
                    401: "auth",
                    402: "credits",
                    403: "access",
                    400: "query",
                    422: "query",
                }.get(response.status, "unavailable")
            }
        body = response.read(MAX_BYTES + 1)
        if len(body) > MAX_BYTES:
            raise ValueError("Response too large")
        return normalize_provider(provider, json.loads(body), time.time())
    finally:
        conn.close()


class KeyedFeed:
    """Only a per-provider throttle is shared across tabs, never keys or results."""

    def __init__(self, provider):
        self.provider = provider
        self.lock = threading.Lock()
        self.until = 0

    def read(self, key, lat, lon, radius):
        if not self.lock.acquire(blocking=False):
            return {"error": "busy", "retry": INTERVAL}
        try:
            wait = math.ceil(self.until - time.monotonic())
            if wait > 0:
                return {"error": "busy", "retry": wait}
            try:
                result = fetch_provider(self.provider, key, lat, lon, radius)
            except (
                ValueError,
                RecursionError,
                OverflowError,
                OSError,
                http.client.HTTPException,
            ):
                result = {"error": "unavailable"}
            if result.get("error") not in ("auth", "access", "credits", "query"):
                self.until = time.monotonic() + result.get("retry", INTERVAL)
            return result
        finally:
            self.lock.release()
