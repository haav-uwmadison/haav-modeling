"""GET /api/bom: the BOM as it is in the Google Sheet, cached by Vercel for 15 seconds."""
import json
import sys
from http.server import BaseHTTPRequestHandler
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
import sheet  # noqa: E402


class handler(BaseHTTPRequestHandler):
    def do_GET(self):
        try:
            status, data = 200, sheet.fetch()
        except Exception as error:  # the page falls back to its saved copy
            print(f"BOM sync failed: {error!r}", file=sys.stderr)
            status, data = 502, {"error": "Could not read the spreadsheet"}
        body = json.dumps(data).encode()
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("X-Robots-Tag", "noindex")
        if status == 200:
            self.send_header("Cache-Control", "public, max-age=0, must-revalidate")
            self.send_header("Vercel-CDN-Cache-Control", "max-age=15")
        else:
            self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)
