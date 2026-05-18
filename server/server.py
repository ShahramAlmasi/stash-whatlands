import json
import os
import signal
import sys
import threading
import time
import urllib.parse
from http.server import BaseHTTPRequestHandler, HTTPServer

VERSION = "0.1.0"
PLUGIN_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
sys.path.insert(0, PLUGIN_DIR)
from server import db, stats

DATA_DIR = os.path.join(PLUGIN_DIR, "data")
SETTINGS_PATH = os.path.join(DATA_DIR, "settings.json")
DB_PATH = os.path.join(DATA_DIR, "whatlands.db")

DEFAULT_SETTINGS = {
    "auto_context_hour": 17,
    "auto_context_timezone": "America/Toronto",
    "land_threshold": 80,
    "skip_threshold": 20,
    "skip_max_seconds": 60,
    "min_watches_for_stats": 3,
    "stash_graphql_url": "http://192.168.8.40:9999/graphql",
    "stash_api_key": "",
    "server_port": 8747,
}

server_instance = None
server_thread = None
stash_connection = None
SHOULD_STOP = threading.Event()


def ensure_data_dir():
    os.makedirs(DATA_DIR, exist_ok=True)


def load_settings(extra_settings=None):
    ensure_data_dir()
    settings_data = dict(DEFAULT_SETTINGS)
    if os.path.exists(SETTINGS_PATH):
        try:
            with open(SETTINGS_PATH, "r", encoding="utf-8") as handle:
                existing = json.load(handle)
            if isinstance(existing, dict):
                settings_data.update(existing)
        except (OSError, json.JSONDecodeError):
            pass
    if isinstance(extra_settings, dict):
        settings_data.update(extra_settings)
    save_settings(settings_data)
    return settings_data


def save_settings(settings_data):
    ensure_data_dir()
    merged = dict(DEFAULT_SETTINGS)
    merged.update(settings_data or {})
    with open(SETTINGS_PATH, "w", encoding="utf-8") as handle:
        json.dump(merged, handle, indent=2, sort_keys=True)
    return merged


def read_startup_payload():
    if sys.stdin is None:
        return {}
    try:
        if sys.stdin.isatty():
            return {}
        line = sys.stdin.readline()
        if not line:
            return {}
        return json.loads(line)
    except Exception:
        return {}


def parse_int(value, default):
    try:
        return int(value)
    except (TypeError, ValueError):
        return default


class WhatLandsHandler(BaseHTTPRequestHandler):
    def log_message(self, format, *args):
        sys.stderr.write("WhatLands: " + (format % args) + "\n")

    def _cors(self):
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type, Authorization, ApiKey")
        self.send_header("Access-Control-Max-Age", "86400")

    def _json(self, status, payload):
        body = json.dumps(payload).encode("utf-8")
        self.send_response(status)
        self._cors()
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def _error(self, status, message):
        self._json(status, {"error": message})

    def _body(self):
        length = parse_int(self.headers.get("Content-Length"), 0)
        if length <= 0:
            return {}
        raw = self.rfile.read(length).decode("utf-8")
        return json.loads(raw) if raw else {}

    def _query(self):
        parsed = urllib.parse.urlparse(self.path)
        return parsed.path, urllib.parse.parse_qs(parsed.query)

    def _conn(self):
        return db.connect(DB_PATH)

    def do_OPTIONS(self):
        self.send_response(204)
        self._cors()
        self.end_headers()

    def do_GET(self):
        path, query = self._query()
        settings_data = load_settings()
        try:
            if path == "/api/health":
                self._json(200, {"status": "ok", "version": VERSION})
            elif path == "/api/settings":
                self._json(200, settings_data)
            elif path == "/api/sessions/recent":
                with self._conn() as conn:
                    self._json(200, {"sessions": db.get_recent_sessions(conn, parse_int(first(query, "limit"), 20))})
            elif path == "/api/stats/summary":
                with self._conn() as conn:
                    self._json(200, stats.summary(conn, settings_data))
            elif path in ("/api/stats/studios", "/api/stats/performers", "/api/stats/tags"):
                group_by = {"/api/stats/studios": "studio", "/api/stats/performers": "performer", "/api/stats/tags": "tag"}[path]
                with self._conn() as conn:
                    self._json(200, {"groups": stats.aggregate(conn, group_by, settings_data, first(query, "sort") or "land_rate", first(query, "order") or "desc", parse_int(first(query, "min_watches"), settings_data.get("min_watches_for_stats", 3)))})
            elif path == "/api/stats/red-flags":
                with self._conn() as conn:
                    self._json(200, {"red_flags": stats.red_flags(conn, settings_data)})
            elif path == "/api/export":
                with self._conn() as conn:
                    self._json(200, db.export_all(conn))
            else:
                self._error(404, "Not found")
        except Exception as exc:
            self._error(500, str(exc))

    def do_POST(self):
        path, _query = self._query()
        settings_data = load_settings()
        try:
            payload = self._body()
            if path == "/api/sessions":
                if not payload.get("scene_id") or not payload.get("started_at"):
                    self._error(400, "scene_id and started_at are required")
                    return
                with self._conn() as conn:
                    self._json(201, {"session": db.insert_session(conn, payload, settings_data)})
            elif path == "/api/settings":
                self._json(200, save_settings(payload))
            elif path == "/api/import":
                sessions = payload.get("watch_sessions") if isinstance(payload, dict) else payload
                with self._conn() as conn:
                    self._json(200, db.import_sessions(conn, sessions))
            elif path == "/api/enrich":
                with self._conn() as conn:
                    self._json(200, stats.enrich_unenriched_sessions(conn, settings_data, stash_connection, parse_int(payload.get("limit"), 100)))
            else:
                self._error(404, "Not found")
        except json.JSONDecodeError:
            self._error(400, "Invalid JSON")
        except Exception as exc:
            self._error(500, str(exc))


def first(query, key):
    values = query.get(key) or []
    return values[0] if values else None


def start_server(port):
    global server_instance, server_thread
    if server_instance:
        return
    server_instance = HTTPServer(("0.0.0.0", int(port)), WhatLandsHandler)
    server_thread = threading.Thread(target=server_instance.serve_forever, name="whatlands-http", daemon=True)
    server_thread.start()


def stop_server():
    global server_instance
    SHOULD_STOP.set()
    if server_instance:
        server_instance.shutdown()
        server_instance.server_close()
        server_instance = None


def handle_signal(_signum, _frame):
    stop_server()


def main():
    global stash_connection
    signal.signal(signal.SIGTERM, handle_signal)
    signal.signal(signal.SIGINT, handle_signal)
    payload = read_startup_payload()
    stash_connection = payload.get("server_connection") if isinstance(payload, dict) else None
    settings_from_stash = payload.get("settings") if isinstance(payload, dict) else None
    mode = payload.get("args", {}).get("mode") if isinstance(payload.get("args"), dict) else payload.get("mode") if isinstance(payload, dict) else "start_server"
    ensure_data_dir()
    db.init_db(DB_PATH)
    settings_data = load_settings(settings_from_stash)
    if mode == "stop_server":
        stop_server()
        return
    start_server(settings_data.get("server_port", 8747))
    while not SHOULD_STOP.is_set():
        time.sleep(0.5)


if __name__ == "__main__":
    main()
