"""A stand-in for the Google Sheet and its Apps Script, so the BOM page can be driven end to end without the real ones.

Serves the real api/bom.py and api/edit.py handlers (reading a made-up MBOM workbook held in memory) plus a small
imitation of apps-script/Code.gs at /script. Nothing here talks to Google or to any real service.

    python3 dev/bom_stub.py --port 8793        (needs openpyxl: pip install -r requirements.txt)
"""
import argparse
import io
import json
import os
import sys
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

import openpyxl
from openpyxl.worksheet.datavalidation import DataValidation

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(ROOT / "api"))
import sheet  # noqa: E402

SECRET = "stub-secret"
HEADINGS = list(sheet.COLUMNS.values())
BY_KEY = {key: HEADINGS.index(heading) + 1 for key, heading in sheet.COLUMNS.items()}
TYPED = ("name", "type", "status", "qtyPer", "uom", "unitWt", "wtBasis", "unitCost", "supplier", "partNumber", "onBoat", "link")
NUMERIC = ("qtyPer", "unitWt", "unitCost")
LOCK = threading.Lock()

# (id, name, type, onBoat, qtyPer, qty, uom, unitWt, wtBasis, ownWt, rolledWt, unitCost, ownCost, rolledCost, supplier, partNumber, link, status)
ROWS = [
    ("1", "Sample boat", "Assembly", True, 1, 1, "ea", None, "", 0, 4.5, None, 0, 70, "", "", "", ""),
    ("1.1", "Hull", "Assembly", True, 1, 1, "ea", None, "", 0, 3.0, None, 0, 50, "", "", "", ""),
    ("1.1.1", "Fiberglass cloth", "Raw material", True, 1, 1, "ea", 3.0, "Estimate", 3.0, 3.0, 50, 50, 50, "Example supplier", "CL-1", "LINK", "Ordered"),
    ("1.2", "Motor", "Purchased", True, 1, 1, "ea", 1.5, "Measured", 1.5, 1.5, 20, 20, 20, "Example supplier", "MT-9", "https://example.com/real-motor", "Not ordered"),
]


def workbook():
    book = openpyxl.Workbook()
    tab = book.active
    tab.title = "MBOM"
    tab.append(["Made-up sample bill of materials"])
    tab.append(HEADINGS)
    for row in ROWS:
        tab.append([None] * len(HEADINGS))
        values = dict(zip(("id", "name", "type", "onBoat", "qtyPer", "qty", "uom", "unitWt", "wtBasis", "ownWt", "rolledWt", "unitCost", "ownCost", "rolledCost", "supplier", "partNumber", "link", "status"), row))
        for key, value in values.items():
            tab.cell(tab.max_row, BY_KEY[key]).value = value
    rule = DataValidation(type="list", formula1='"Not ordered,Ordered,Received,Not started,In progress,Fabricated"')
    tab.add_data_validation(rule)
    rule.add(f"{openpyxl.utils.get_column_letter(BY_KEY['status'])}3:{openpyxl.utils.get_column_letter(BY_KEY['status'])}50")
    summary = book.create_sheet("Summary")
    summary.append(["Weight target (lb)", 10])
    return book


BOOK = workbook()


def body():
    out = io.BytesIO()
    BOOK.save(out)
    return out.getvalue()


def rows(tab):
    header = 2
    return [(r, str(tab.cell(r, BY_KEY["id"]).value or "").strip(), str(tab.cell(r, BY_KEY["name"]).value or "").strip()) for r in range(header + 1, tab.max_row + 1) if tab.cell(r, BY_KEY["id"]).value]


def under(row_id, parent):
    return row_id.startswith(parent + ".")


def script(request):
    """What apps-script/Code.gs does, on the in-memory workbook."""
    if request.get("secret") != SECRET:
        return {"ok": False, "error": "The website is not allowed to write: check BOM_SECRET"}
    action = request.get("action")
    if action == "check":
        return {"ok": True}
    tab = BOOK["MBOM"]
    with LOCK:
        found = rows(tab)
        if action == "update":
            match = [r for r, i, _ in found if i == request["id"]]
            if len(match) != 1:
                return {"ok": False, "error": f"Item {request['id']} was not found; reload"}
            row = match[0]
            if str(tab.cell(row, BY_KEY["name"]).value) != request.get("expectName", str(tab.cell(row, BY_KEY["name"]).value)):
                return {"ok": False, "error": "Someone else changed this item; reload and try again"}
            for field, expected in request.get("expect", {}).items():
                actual = tab.cell(row, BY_KEY[field]).value
                if str("" if actual is None else actual) != str(expected):
                    return {"ok": False, "error": f"{field} changed in the sheet since you loaded it; reload and try again"}
            for field, value in request["changes"].items():
                tab.cell(row, BY_KEY[field]).value = convert(field, value)
            return {"ok": True, "id": request["id"]}
        if action == "create":
            parent = request["parentId"]
            kids = [i for _, i, _ in found if i.startswith(parent + ".") and i.count(".") == parent.count(".") + 1]
            new_id = f"{parent}.{max([int(i.rsplit('.', 1)[1]) for i in kids] or [0]) + 1}"
            last = max([r for r, i, _ in found if i == parent or under(i, parent)])
            tab.insert_rows(last + 1)
            values = {"id": new_id, "uom": "ea", "qty": 1, "ownWt": 0, "rolledWt": 0, "ownCost": 0, "rolledCost": 0}
            values.update({k: convert(k, v) for k, v in request["values"].items() if v not in ("", None)})
            for key, value in values.items():
                tab.cell(last + 1, BY_KEY[key]).value = value
            return {"ok": True, "id": new_id}
        if action == "delete":
            match = [(r, i) for r, i, n in found if i == request["id"]]
            if not match:
                return {"ok": False, "error": f"Item {request['id']} was not found; reload"}
            doomed = sorted([r for r, i, _ in found if i == request["id"] or under(i, request["id"])], reverse=True)
            if "count" in request and request["count"] != len(doomed):
                return {"ok": False, "error": "The items under it changed; reload and try again"}
            for r in doomed:
                tab.delete_rows(r, 1)
            return {"ok": True, "id": request["id"]}
    return {"ok": False, "error": "Unknown action"}


def convert(field, value):
    if field == "onBoat":
        return value in (True, "true", "TRUE", "True")
    if field in NUMERIC:
        return float(value) if value not in ("", None) else None
    return value


sheet.download = body  # the real parser reads the in-memory workbook instead of Google's export
import bom as bom_api  # noqa: E402
import edit as edit_api  # noqa: E402


class Router(BaseHTTPRequestHandler):
    send = edit_api.handler.send

    def log_message(self, *args):
        pass

    def path_only(self):
        return self.path.split("?")[0]

    def do_GET(self):
        path = self.path_only()
        if path == "/api/bom":
            return bom_api.handler.do_GET(self)
        if path == "/api/edit":
            return edit_api.handler.do_GET(self)
        self.send_error(404)

    def do_POST(self):
        path = self.path_only()
        if path == "/api/edit":
            return edit_api.handler.do_POST(self)
        if path == "/script":
            raw = self.rfile.read(int(self.headers.get("Content-Length") or 0))
            return self.send(200, script(json.loads(raw)))
        self.send_error(404)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--port", type=int, default=8793)
    args = parser.parse_args()
    for name in ("BOM_SHEET_ID", "BOM_SCRIPT_URL", "BOM_SCRIPT_SECRET", "DATABASE_URL"):
        os.environ.pop(name, None)
    os.environ["BOM_SHEET_ID"] = "stubstubstubstubstubstub"  # never used: the download is replaced
    os.environ["BOM_SCRIPT_URL"] = f"http://127.0.0.1:{args.port}/script"
    os.environ["BOM_SCRIPT_SECRET"] = SECRET
    os.environ.setdefault("BOM_LINKS_JSON", json.dumps({"Fiberglass Cloth": "https://example.com/cloth"}))
    # api/bom.py and api/edit.py read their settings from the environment on each request; the links are read once, here.
    sheet.SAVED_LINKS = sheet.load_links()
    ThreadingHTTPServer(("127.0.0.1", args.port), Router).serve_forever()


if __name__ == "__main__":
    main()
