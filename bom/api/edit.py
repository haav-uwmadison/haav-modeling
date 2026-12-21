"""/api/edit: passes the website's edits to the Apps Script that writes the sheet.

GET says whether editing is set up. There is no sign-in: anyone who can open the site can edit.
"""
import json
import os
import sys
from http.server import BaseHTTPRequestHandler
from urllib.request import Request, urlopen

MAX_BYTES = 20_000
ACTIONS = ("check", "create", "update", "delete")


def settings():
    return tuple(os.environ.get(name, "").strip() for name in ("BOM_SCRIPT_URL", "BOM_SCRIPT_SECRET"))


def edit(body):
    """Return (HTTP status, reply) for one edit request."""
    url, secret = settings()
    if not (url and secret):
        return 503, {"ok": False, "error": "Editing is not set up yet"}
    try:
        request = json.loads(body)
        if request["action"] not in ACTIONS:
            raise ValueError
    except (ValueError, KeyError, TypeError):
        return 400, {"ok": False, "error": "Bad request"}
    payload = json.dumps({**request, "secret": secret}).encode()
    try:
        # Apps Script answers a POST with a redirect to the result, which urllib follows.
        with urlopen(Request(url, data=payload, headers={"Content-Type": "application/json"}), timeout=45) as response:
            result = json.loads(response.read(MAX_BYTES))
    except Exception as error:
        print(f"BOM edit failed: {type(error).__name__}", file=sys.stderr)
        return 502, {"ok": False, "error": "No answer from the sheet script. The change may or may not have saved; "
                                           "reload before trying again."}
    return (200 if result.get("ok") else 409), result


class handler(BaseHTTPRequestHandler):
    def send(self, status, data):
        body = json.dumps(data).encode()
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Robots-Tag", "noindex")
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        self.send(200, {"enabled": all(settings())})

    def do_POST(self):
        length = int(self.headers.get("Content-Length") or 0)
        # Requiring JSON stops another website from submitting a form here through a visitor.
        if not 0 < length <= MAX_BYTES or not self.headers.get("Content-Type", "").startswith("application/json"):
            return self.send(400, {"ok": False, "error": "Bad request"})
        self.send(*edit(self.rfile.read(length)))
