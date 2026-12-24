"""Local tests. No traffic quota is used."""

from datetime import datetime, timezone
import http.client
import io
import json
import threading
from contextlib import redirect_stderr
from urllib.parse import parse_qs, urlsplit
from unittest import TestCase
from unittest.mock import patch
import traffic
import server

NOW = 1797951937
SAMPLE = {
    "seen_pos": 1.5,
    "lat": 41.9,
    "lon": -88,
    "alt_baro": 3500,
    "gs": 140,
    "track": 179,
    "baro_rate": -800,
    "flight": "TEST123",
    "hex": "abcd12",
}


class TestTraffic(TestCase):
    def test_clean(self):
        records = [
            SAMPLE,
            None,
            {},
            *[
                {**SAMPLE, **invalid}
                for invalid in (
                    {"seen_pos": 33},
                    {"alt_baro": "ground"},
                    {"lat": 92},
                    {"lon": float("nan")},
                    {"alt_baro": None},
                    {"seen_pos": -1},
                )
            ],
        ]
        data = traffic.normalize({"now": NOW * 1000, "ac": records}, NOW)
        self.assertEqual(
            data["tracks"],
            [
                dict(
                    pos=[41.9, -88],
                    alt=3500,
                    vs=-800,
                    track=179,
                    speed=140,
                    at=NOW * 1000 - 1500,
                )
            ],
        )
        self.assertEqual(
            traffic.normalize({"now": NOW - 29, "ac": [SAMPLE]}, NOW)["tracks"], []
        )
        for bad in (NOW - 30, NOW + 10, True, None, "bad"):
            with self.assertRaises(ValueError):
                traffic.normalize({"now": bad, "ac": []}, NOW)

    @patch("traffic.request_snapshot")
    def test_cache(self, request):
        service = traffic.Nearby()
        request.return_value = {"at": NOW, "tracks": []}
        service.read(418, -882)
        self.assertEqual(service.read(418, -882)["at"], NOW)
        self.assertEqual(service.read(100, 200)["error"], "busy")
        request.assert_called_once()

    @patch("traffic.subprocess.run")
    def test_throttle(self, run):
        service = traffic.Nearby()
        run.return_value.stdout = b"{}\n429|900|0"
        for area in ((400, -900), (450, -800)):
            result = service.read(*area)
            self.assertEqual(result["error"], "quota")
            self.assertGreater(result["retry"], 890)
        run.assert_called_once()

    @patch("traffic.request_snapshot", side_effect=ValueError)
    def test_offline(self, request):
        self.assertEqual(traffic.Nearby().read(418, -882)["error"], "unavailable")


def stamp(seconds):
    return (
        datetime.fromtimestamp(seconds, timezone.utc).isoformat().replace("+00:00", "Z")
    )


class TestProviders(TestCase):
    def test_positions(self):
        fr = dict(
            lat=41.9,
            lon=-88,
            alt=3500,
            gspeed=140,
            track=179,
            vspeed=-800,
            timestamp=stamp(NOW - 1.5),
            source="ADSB",
            callsign="PRIVATE",
        )
        rows = [
            fr,
            None,
            *[
                {**fr, **change}
                for change in [
                    {"timestamp": stamp(NOW - 30)},
                    {"timestamp": stamp(NOW + 7)},
                    {"timestamp": "?"},
                    {"alt": 0},
                    {"gspeed": 4},
                    {"source": "ESTIMATED"},
                    {"alt": True},
                    {"lat": 95},
                ]
            ],
        ]
        result = traffic.normalize_provider("fr24", {"data": rows}, NOW)
        self.assertEqual(
            result["tracks"],
            traffic.normalize({"now": NOW, "ac": [SAMPLE]}, NOW)["tracks"],
        )
        self.assertFalse(result["partial"])
        fa = dict(
            latitude=41.9,
            longitude=-88,
            altitude=35,
            groundspeed=140,
            heading=179,
            timestamp=stamp(NOW - 1.5),
            altitude_change="D",
            update_type="A",
        )
        rows = [
            {"ident": "PRIVATE", "last_position": row}
            for row in [
                fa,
                None,
                {**fa, "update_type": "X"},
                {**fa, "update_type": "P"},
                {**fa, "altitude": None},
            ]
        ]
        result = traffic.normalize_provider(
            "flightaware", {"flights": rows, "links": {"next": "ignore"}}, NOW
        )
        self.assertTrue(result["partial"])
        self.assertEqual(
            result["tracks"],
            [
                dict(
                    pos=[41.9, -88],
                    alt=3500,
                    track=179,
                    speed=140,
                    vs=0,
                    at=NOW * 1000 - 1500,
                )
            ],
        )
        self.assertTrue(
            traffic.normalize_provider(
                "fr24", {"data": [{**fr, "timestamp": stamp(NOW - 120)}]}, NOW
            )["stale"]
        )

    @patch("traffic.http.client.HTTPSConnection")
    def test_headers_bounds_and_limits(self, tls):
        response = tls.return_value.getresponse.return_value
        response.status = 200
        for provider in ("fr24", "flightaware"):
            response.read.return_value = b'{"data":[],"flights":[]}'
            key = "example-test-key"
            result = traffic.fetch_provider(provider, key, 420, -880, 6)
            self.assertEqual(result["tracks"], [])
            self.assertNotIn(key, json.dumps(result))
            request = tls.return_value.request.call_args
            path = request.args[1]
            self.assertNotIn(key, path)
            query = parse_qs(urlsplit(path).query)
            self.assertEqual(tls.call_args.args[0], traffic.HOSTS[provider])
            public_headers = request.kwargs["headers"]
            if provider == "fr24":
                self.assertEqual(public_headers["Authorization"], "Bearer " + key)
                self.assertEqual(public_headers["Accept-Version"], "v1")
                self.assertNotIn("x-apikey", public_headers)
                self.assertEqual(query["limit"], ["20"])
                self.assertEqual(query["bounds"], ["42.183,41.817,-88.247,-87.753"])
            else:
                self.assertEqual(public_headers["x-apikey"], key)
                self.assertNotIn("Authorization", public_headers)
                self.assertEqual(query["max_pages"], ["1"])
                self.assertEqual(
                    query["query"], ['-latlong "41.817 -88.247 42.183 -87.753"']
                )
        self.assertEqual(tls.return_value.close.call_count, 2)

    @patch("traffic.http.client.HTTPSConnection")
    def test_errors_do_not_leak_or_retry(self, tls):
        response = tls.return_value.getresponse.return_value
        response.getheader.return_value = "90"
        response.read.return_value = b'{"private":"canary"}'
        for code, error in [
            (401, "auth"),
            (403, "access"),
            (402, "credits"),
            (429, "quota"),
            (302, "unavailable"),
            (500, "unavailable"),
            (200, "unavailable"),
        ]:
            response.status = code
            feed = traffic.KeyedFeed("fr24")
            reply = feed.read("canary", 420, -880, 6)
            self.assertEqual(reply["error"], error)
            self.assertNotIn("canary", str(reply))
            self.assertNotIn("canary", str(vars(feed)))
            if code == 429:
                self.assertEqual(reply["retry"], 90)
                self.assertEqual(feed.read("other", 420, -880, 6)["error"], "busy")
        self.assertEqual(tls.return_value.request.call_count, 7)
        self.assertEqual(response.read.call_count, 1)

    @patch("traffic.fetch_provider")
    def test_local_boundary(self, fetch):
        # Exercise the actual loopback handler with the external boundary mocked.
        fetch.return_value = {"at": NOW * 1000, "tracks": []}
        with server.TrainerServer(("127.0.0.1", 0), server.Handler) as httpd:
            thread = threading.Thread(target=httpd.serve_forever, daemon=True)
            thread.start()
            self.addCleanup(httpd.server_close)

            def request(body, extra=None, provider="fr24"):
                client = http.client.HTTPConnection(
                    "127.0.0.1", httpd.server_port, timeout=3
                )
                headers = {
                    "Host": "127.0.0.1:8430",
                    "Origin": "http://127.0.0.1:8430",
                    "Content-Type": "application/json",
                    "X-Trainer-Action": "read-keyed-traffic",
                }
                headers.update(extra or {})
                try:
                    client.request(
                        "POST", f"/traffic/{provider}/420/-880/6", body, headers
                    )
                    response = client.getresponse()
                    self.assertEqual(response.getheader("Cache-Control"), "no-store")
                    self.assertNotIn(b"canary", response.read())
                    return response.status
                finally:
                    client.close()

            log = io.StringIO()
            try:
                with redirect_stderr(log):
                    body = b'{"key":"canary"}'
                    for invalid in (
                        b"",
                        b"[]",
                        b"{}",
                        b'{"key":true}',
                        b'{"key":"canary\\r\\nfoo"}',
                        b'{"key":"canary","url":"no"}',
                        b"x" * 4097,
                    ):
                        self.assertEqual(request(invalid), 400)
                    for extra in (
                        {"Origin": "https://not-this-page.example"},
                        {"Host": "wrong"},
                        {"X-Trainer-Action": "read-traffic"},
                    ):
                        self.assertEqual(request(body, extra), 403)
                    self.assertEqual(request(body, {"Content-Type": "text/plain"}), 400)
                    self.assertEqual(request(body, provider="custom"), 403)
                    fetch.assert_not_called()
                    self.assertEqual(request(body), 200)
                    fetch.assert_called_once_with("fr24", "canary", 420, -880, 6)
                    self.assertEqual(request(body, provider="flightaware"), 200)
                    self.assertEqual(fetch.call_count, 2)
                self.assertNotIn("canary", log.getvalue())
            finally:
                httpd.shutdown()
                thread.join()
