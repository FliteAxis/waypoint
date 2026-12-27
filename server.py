"""Local trainer server. Only named, validated assets are served by the browser."""

import argparse
import io
import json
import os
import re
import signal
import subprocess
import sys
import threading
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from socketserver import TCPServer
from typing import ClassVar

import relief
import traffic
from paths import DATA, FROZEN, LAYERS, STATIC, prepare

HOSTS = {"127.0.0.1:8430", "localhost:8430"}
PUBLIC = re.compile(
    r"/(walkthrough\.(?:html|css|js)|(?:index|guide|legal|safety)\.html|robots\.txt|mark\.svg|(?:style|panel|notices)\.css|app\.js|(?:pages|patterns|guidance|cdi|controls|receiver|planning|utilities|routes|terrain|traffic|lcd|airport-display|flight-display)\.mjs|(?:water|land)\.json)?"
)
LAYER = re.compile(
    r"/(?:(?:procedures|nav|chart|obstacles)\.json|obstacles-\d{4}-\d\d-\d\d\.bin|chicago-\d{4}-\d\d-\d\d\.webp)"
)
DETAIL = re.compile(r"/terrain/detail/(n[0-9]{2}w[0-9]{3})")
installing = threading.Lock()
nearby = traffic.Nearby()
feeds = {name: traffic.KeyedFeed(name) for name in traffic.HOSTS}


class TrainerServer(ThreadingHTTPServer):
    # Browsers fetch the instrument modules and map assets in parallel at startup.
    request_queue_size = 32
    updates = None

    def server_bind(self):
        # HTTPServer normally resolves the listener's FQDN. A local trainer
        # has no use for reverse DNS, which can stall launch on macOS.
        TCPServer.server_bind(self)
        self.server_name, self.server_port = self.server_address[:2]

    def status(self):
        return {
            "nav": (LAYERS / "nav.json").is_file(),
            "procedures": (LAYERS / "procedures.json").is_file(),
            "chart": (LAYERS / "chart.json").is_file(),
            "obstacles": (LAYERS / "obstacles.json").is_file(),
            "terrain": relief.BASE.is_file(),
            "updates": self.updates.status.copy() if self.updates else {},
        }


class Handler(SimpleHTTPRequestHandler):
    extensions_map: ClassVar[dict[str, str]] = {
        **SimpleHTTPRequestHandler.extensions_map,
        ".mjs": "text/javascript",
        ".js": "text/javascript",
        ".css": "text/css",
    }

    def __init__(self, *args):
        super().__init__(*args, directory=str(STATIC))

    def payload(self, data, zipped=False):
        self.send_response(200)
        self.send_header(
            "Content-Type", "application/octet-stream" if zipped else "application/json"
        )
        if zipped:
            self.send_header("Content-Encoding", "gzip")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        return io.BytesIO(data)

    def send_head(self):
        if self.headers.get("Host") not in HOSTS:
            return self.send_error(404)
        if self.path == "/status.json":
            return self.payload(json.dumps(self.server.status()).encode())
        if self.path == "/terrain/index.json":
            return self.payload(json.dumps(relief.index()).encode())
        if m := re.fullmatch(r"/terrain/base/([0-9]{1,5})", self.path):
            number = int(m[1])
            if number < 12600 and relief.BASE.is_file():
                data = relief.read_base(number)
                if data:
                    return self.payload(data, True)
        if m := DETAIL.fullmatch(self.path):
            path = relief.STORE / (m[1] + ".gz")
            if relief.supported(m[1]) and path.is_file():
                return self.payload(path.read_bytes(), True)
        # Only data files can be served from the writable volume. Never serve
        # scripts, styles, or the index from a shared cache.
        if LAYER.fullmatch(self.path):
            self.directory = str(LAYERS)
        elif not PUBLIC.fullmatch(self.path):
            return self.send_error(404)
        else:
            self.directory = str(STATIC)
        if self.path == "/":
            self.path = "/index.html"
        asset = Path(self.directory) / self.path[1:]
        if asset.is_symlink() or not asset.is_file():
            return self.send_error(404)
        return super().send_head()

    def do_POST(self):
        # The two keyed feeds alone accept a small same-origin JSON body.
        paid = traffic.KEYED_ROUTE.fullmatch(self.path)
        area = traffic.ROUTE.fullmatch(self.path)
        action = (
            "read-keyed-traffic"
            if paid
            else "read-traffic"
            if area
            else "install-terrain"
        )
        host = self.headers.get("Host")
        if (
            host not in HOSTS
            or self.headers.get("Origin") != "http://" + host
            or self.headers.get("X-Trainer-Action") != action
            or (not paid and self.headers.get("Content-Length", "0") != "0")
            or len(self.headers.get_all("Content-Length", [])) > 1
            or "Transfer-Encoding" in self.headers
        ):
            return self.send_error(403)
        if paid:
            self.close_connection = True
            provider, *values = paid.groups()
            lat, lon, radius = map(int, values)
            size = self.headers.get("Content-Length", "")
            if (
                self.headers.get_content_type() != "application/json"
                or not re.fullmatch("[0-9]{1,4}", size)
                or not 0 < int(size) <= traffic.MAX_KEY_BODY
                or abs(lat) > 900
                or abs(lon) > 1800
            ):
                return self.send_error(400)
            self.connection.settimeout(5)
            try:
                key = traffic.parse_key(self.rfile.read(int(size)))
            except (ValueError, RecursionError, OSError):
                return self.send_error(400)
            result = feeds[provider].read(key, lat, lon, radius)
            data = json.dumps(result, allow_nan=False).encode()
            self.wfile.write(self.payload(data).getvalue())
            return
        if area:
            lat, lon = map(int, area.groups())
            if abs(lat) > 900 or abs(lon) > 1800:
                return self.send_error(400)
            data = json.dumps(nearby.read(lat, lon), allow_nan=False).encode()
            self.wfile.write(self.payload(data).getvalue())
            return
        m = DETAIL.fullmatch(self.path)
        if not m or not relief.supported(m[1]):
            return self.send_error(404)
        if not installing.acquire(blocking=False):
            return self.send_error(409)
        try:
            installed = relief.tile_dates()
            if m[1] not in installed:
                if len(installed) >= 128:
                    return self.send_error(507)
                try:
                    relief.build_detail(m[1])
                except (ValueError, OSError, subprocess.SubprocessError):
                    return self.send_error(502, "Grid unavailable")
            data = json.dumps(relief.index()).encode()
            self.wfile.write(self.payload(data).getvalue())
        finally:
            installing.release()

    def log_request(self, code="-", size="-"):
        if not getattr(self, "path", "").startswith("/traffic/"):
            super().log_request(code, size)

    def end_headers(self):
        self.send_header(
            "Content-Security-Policy",
            "default-src 'self'; object-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
        )
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Cross-Origin-Resource-Policy", "same-origin")
        self.send_header(
            "Cache-Control",
            "no-store"
            if getattr(self, "path", "").startswith("/traffic/")
            else "no-cache",
        )
        super().end_headers()


class Updates:
    """Run the importers in fresh processes so each check uses a new UTC date."""

    def __init__(self):
        self.stopped = threading.Event()
        self.status = {"faa": "checking", "terrain": "checking"}
        self.threads = [
            threading.Thread(target=self.run, args=(name,), daemon=True)
            for name in self.status
        ]

    def start(self):
        for thread in self.threads:
            thread.start()

    def close(self):
        self.stopped.set()
        for thread in self.threads:
            thread.join(timeout=5)

    def run(self, name):
        cmd = [sys.executable]
        if not FROZEN:
            cmd.append(str(Path(__file__).resolve()))
        while not self.stopped.is_set():
            self.status[name] = "checking"
            try:
                with subprocess.Popen([*cmd, "--job", name]) as child:
                    while child.poll() is None:
                        if self.stopped.wait(0.5):
                            child.terminate()
                            try:
                                child.wait(3)
                            except subprocess.TimeoutExpired:
                                child.kill()
                            return
                    self.status[name] = "incomplete" if child.returncode else "done"
            except OSError as exc:
                print(name, exc, file=sys.stderr)
                self.status[name] = "incomplete"
            # Retry an empty installation sooner than the usual six-hour check.
            missing = (
                not all((LAYERS / f).exists() for f in ("nav.json", "procedures.json"))
                if name == "faa"
                else not relief.BASE.exists()
            )
            self.stopped.wait(300 if missing else 21600)


def serve(args, desktop):
    prepare()
    host = "0.0.0.0" if args.container else "127.0.0.1"
    with TrainerServer((host, 8430), Handler) as server:
        if not args.no_refresh:
            server.updates = Updates()
            server.updates.start()
        try:
            if desktop:
                from launcher import run

                run(server)
            else:
                print("Waypoint GNS Trainer • http://127.0.0.1:8430/", flush=True)
                server.serve_forever()
        finally:
            if server.updates:
                server.updates.close()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument(
        "--container", action="store_true", help="Docker internal listener"
    )
    mode.add_argument("--serve", action="store_true", help="Run without the launcher")
    mode.add_argument(
        "--desktop", action="store_true", help="Open the desktop launcher"
    )
    mode.add_argument("--job", choices=["faa", "terrain"], help=argparse.SUPPRESS)
    parser.add_argument(
        "--no-refresh", action="store_true", help="Skip scheduled downloads"
    )
    args = parser.parse_args()
    if FROZEN:
        # GUI builds have no terminal. Never put request bodies or secrets in logs.
        if sys.stdout is None or sys.stderr is None:
            sys.stdout = sys.stderr = open(os.devnull, "w")  # noqa: SIM115 - process lifetime
        if sys.platform == "darwin":
            os.environ["PATH"] = "/usr/bin:/bin:/usr/sbin:/sbin"
    if args.job:
        # Let temporary directories and active curl processes unwind on quit.
        signal.signal(signal.SIGTERM, signal.default_int_handler)
        try:
            if args.job == "faa":
                import update

                return update.refresh()
            relief.refresh()
        except KeyboardInterrupt:
            pass
        return 0
    desktop = args.desktop or (FROZEN and not args.serve and not args.container)
    if not desktop:
        signal.signal(signal.SIGTERM, signal.default_int_handler)
    try:
        serve(args, desktop)
    except KeyboardInterrupt:
        pass
    except OSError as exc:
        if not desktop:
            raise
        from tkinter import messagebox

        messagebox.showerror(
            "Waypoint GNS Trainer",
            "Unable to start the trainer. Close any other trainer or Docker "
            "instance using port 8430 and check the data folder.\n\n"
            f"{DATA}\n{exc}",
        )
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
