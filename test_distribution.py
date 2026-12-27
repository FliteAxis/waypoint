"""Offline checks for a clean installation and application/data separation."""

import http.client
import json
import os
import re
import tempfile
import threading
from pathlib import Path
from unittest import TestCase, mock

import paths
import server
import update
from packaging_tools import pages


class Distribution(TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory(prefix="Waypoint Test ")
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)
        self.layers = self.root / "public"
        self.layers.mkdir()
        override = mock.patch.object(server, "LAYERS", self.layers)
        override.start()
        self.addCleanup(override.stop)
        with mock.patch("socket.getfqdn", side_effect=AssertionError("reverse DNS")):
            self.http = server.TrainerServer(("127.0.0.1", 0), server.Handler)
        thread = threading.Thread(
            target=self.http.serve_forever, args=(0.02,), daemon=True
        )
        thread.start()
        self.addCleanup(self.http.server_close)
        self.addCleanup(thread.join)
        self.addCleanup(self.http.shutdown)

    def get(self, path, host="127.0.0.1:8430", status=200):
        conn = http.client.HTTPConnection("127.0.0.1", self.http.server_port, timeout=3)
        try:
            conn.request("GET", path, headers={"Host": host})
            response = conn.getresponse()
            self.assertEqual(response.status, status, path)
            self.assertIn(
                "default-src 'self'", response.headers["Content-Security-Policy"]
            )
            return response.read()
        finally:
            conn.close()

    def test_empty_cache_and_first_import(self):
        self.assertFalse(json.loads(self.get("/status.json"))["nav"])
        # A source checkout may already have files. Do not use them as a fallback.
        self.get("/nav.json", status=404)
        with mock.patch.object(update, "root", self.layers):
            with self.assertRaisesRegex(ValueError, "Waiting for"):
                update.special(self.root)
            self.assertFalse((self.layers / "nav.json").exists())
            update.publish("nav.json", {"points": {"TEST": [0, 0]}})
        self.assertTrue(json.loads(self.get("/status.json"))["nav"])
        self.assertIn("TEST", json.loads(self.get("/nav.json"))["points"])

    def test_data_never_overrides_code(self):
        for name in (
            "app.js",
            "index.html",
            "style.css",
            "guide.html",
            "safety.html",
            "legal.html",
            "notices.css",
            "guidance.mjs",
            "water.json",
            "robots.txt",
        ):
            (self.layers / name).write_text("unexpected")
            self.assertEqual(self.get("/" + name), (paths.STATIC / name).read_bytes())
        self.assertEqual(self.get("/"), (paths.STATIC / "index.html").read_bytes())
        self.get("/status.json", host="example.org:8430", status=404)
        for path in (
            "/server.py",
            "/nav.json.tmp",
            "/.env",
            "/../paths.py",
            "/public/",
        ):
            self.get(path, status=404)
        if os.name != "nt":
            (self.layers / "chart.json").symlink_to(paths.ROOT / "server.py")
            self.get("/chart.json", status=404)

    def test_pages_revision_tracks_styles_and_imports(self):
        # Browsers can keep earlier styles and scripts after fetching fresh HTML.
        site = self.root / "site"
        site.mkdir()
        for name in ("index.html", "style.css", "app.js", "receiver.mjs"):
            (self.layers / name).write_bytes((paths.STATIC / name).read_bytes())

        def release():
            with mock.patch.object(pages, "STATIC", self.layers):
                pages.export_app(site)
            html = (site / "index.html").read_text(encoding="utf-8")
            version = re.search(r"style\.css(\?v=[0-9a-f]+)", html)[1]
            self.assertIn("app.js" + version, html)
            script = (site / "app.js").read_text(encoding="utf-8")
            self.assertIn("receiver.mjs" + version, script)
            self.assertIn("190-00357-00_K.pdf\"", html)
            return version

        first = release()
        self.assertEqual(first, release())
        (self.layers / "style.css").write_text("body { color: teal }")
        second = release()
        self.assertNotEqual(first, second)
        (self.layers / "receiver.mjs").write_text("export const selected = 0")
        self.assertNotEqual(second, release())

    def test_analytics_is_an_opt_in_pages_export(self):
        site = self.root / "site"
        site.mkdir()
        token = "ab" * 16
        pages.export_app(site, token)
        trainer = (site / "index.html").read_text(encoding="utf-8")
        self.assertEqual(trainer.count("data-cf-beacon"), 1)
        self.assertIn(json.dumps({"token": token}), trainer)
        self.assertIn(f"script-src 'self' {pages.BEACON}", trainer)
        self.assertIn(f"connect-src 'self' {pages.REPORTS}", trainer)
        self.assertIn("Web analytics", (site / "legal.html").read_text(encoding="utf-8"))
        for page in site.glob("*.html"):
            if page.name != "index.html":
                self.assertNotIn("cloudflareinsights.com", page.read_text(encoding="utf-8"))
        # Rebuilding with no site token should remove the integration entirely.
        pages.export_app(site)
        for page in site.glob("*.html"):
            self.assertNotIn("cloudflareinsights.com", page.read_text(encoding="utf-8"))
        self.assertNotIn(b"cloudflareinsights.com", self.get("/"))
        with self.assertRaises(ValueError):
            pages.export_app(site, token + "'")

    def test_explicit_cache(self):
        with mock.patch.dict(os.environ, {"WAYPOINT_DATA_DIR": str(self.root)}):
            self.assertEqual(paths.data_dir(), self.root.resolve())
        with (
            mock.patch.dict(os.environ, {"WAYPOINT_DATA_DIR": "."}),
            self.assertRaisesRegex(ValueError, "absolute"),
        ):
            paths.data_dir()
