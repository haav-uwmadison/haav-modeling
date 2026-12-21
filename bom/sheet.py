"""Read the team's HAAV Boat MBOM Google Sheet.

api/bom.py uses this for the live page; import_bom.py uses it to save the fallback copy.
The sheet must stay readable by anyone with the link.
"""
import io
import json
import os
import re
from datetime import datetime, timezone
from pathlib import Path
from urllib.parse import urlsplit, urlunsplit
from urllib.request import urlopen

import openpyxl

# The sheet is named by the BOM_SHEET_ID environment variable (the long ID in the sheet's address), never in the code.
def export_url(env=os.environ):
    sheet_id = env.get("BOM_SHEET_ID", "").strip()
    if not re.fullmatch(r"[A-Za-z0-9_-]{20,}", sheet_id):
        raise RuntimeError("Set BOM_SHEET_ID to the Google Sheet's ID")
    return f"https://docs.google.com/spreadsheets/d/{sheet_id}/export?format=xlsx"


MAX_BYTES = 5_000_000
# Columns of the MBOM tab, found by heading so that inserting a column doesn't break the site.
COLUMNS = {
    "id": "Item ID", "name": "Description", "type": "Type", "onBoat": "On boat", "qtyPer": "Qty per parent",
    "qty": "Qty per boat",
    "uom": "UoM", "unitWt": "Unit wt (lb)", "wtBasis": "Wt basis", "ownWt": "Own wt (lb)",
    "rolledWt": "Rolled wt (lb)", "unitCost": "Unit cost ($)", "ownCost": "Own cost ($)",
    "rolledCost": "Rolled cost ($)", "supplier": "Supplier", "partNumber": "Part no.",
    "link": "Link", "status": "Status",
}
NUMBERS = ("qtyPer", "qty", "unitWt", "ownWt", "rolledWt", "unitCost", "ownCost", "rolledCost")
# Addresses for cells that say "LINK" but hold no link. A real link in the sheet wins.
def load_links(env=os.environ):
    """The BOM_LINKS_JSON variable (a JSON object) wins over links.json, so the real vendor links can be supplied at deploy time."""
    given = env.get("BOM_LINKS_JSON", "").strip()
    links = json.loads(given) if given else json.loads((Path(__file__).parent / "links.json").read_text())
    if not isinstance(links, dict):
        raise ValueError("BOM_LINKS_JSON must be a JSON object of part name -> address")
    return {str(k).lower(): str(v) for k, v in links.items()}


SAVED_LINKS = load_links()


def text(value):
    return str(value).strip() if value is not None else ""


def number(value):
    return value if isinstance(value, (int, float)) and not isinstance(value, bool) else None


def clean_url(url):
    """Keep web links only, and drop Amazon's tracking query."""
    parts = urlsplit(url)
    if parts.scheme not in ("http", "https"):
        return ""
    if "amazon." in parts.netloc:
        return urlunsplit((parts.scheme, parts.netloc, parts.path, "", ""))
    return url


def link_of(cell, formula_cell, name):
    """A cell's link: inserted, typed as =HYPERLINK(...), pasted as an address, or saved."""
    if cell.hyperlink and cell.hyperlink.target:
        return clean_url(cell.hyperlink.target)
    match = re.match(r'=HYPERLINK\("([^"]+)"', text(formula_cell.value), re.IGNORECASE)
    if match:
        return clean_url(match.group(1))
    shown = text(cell.value)
    if shown.lower() == "link":
        return SAVED_LINKS.get(name.lower(), "")
    return clean_url(shown)


def find_columns(sheet):
    for row in sheet.iter_rows(min_row=1, max_row=15):
        found = {text(c.value): c.column for c in row if c.value is not None}
        if COLUMNS["id"] in found:
            missing = [heading for heading in COLUMNS.values() if heading not in found]
            if missing:
                raise ValueError(f"MBOM columns not found: {', '.join(missing)}")
            return row[0].row, {key: found[heading] for key, heading in COLUMNS.items()}
    raise ValueError("MBOM heading row not found")


def read_items(sheet, formulas):
    header, columns = find_columns(sheet)
    items = []
    for row in range(header + 1, sheet.max_row + 1):
        raw = {key: sheet.cell(row, column).value for key, column in columns.items()}
        key, name = text(raw["id"]), text(raw["name"])
        if not key or not name:
            continue
        item = {"id": key, "name": name, "onBoat": raw["onBoat"] is True}
        item.update({k: text(raw[k]) for k in ("type", "uom", "wtBasis", "supplier", "partNumber", "status")})
        item.update({k: number(raw[k]) for k in NUMBERS})
        item["link"] = link_of(sheet.cell(row, columns["link"]), formulas.cell(row, columns["link"]), name)
        items.append(item)
    if not items:
        raise ValueError("the MBOM tab has no parts")
    return items


def choices(sheet):
    """The sheet's dropdown lists, so the website's edit form offers the same ones."""
    header, columns = find_columns(sheet)
    found = {}
    for rule in sheet.data_validations.dataValidation:
        if rule.type != "list" or not (rule.formula1 or "").startswith('"'):
            continue
        for key in ("type", "wtBasis", "status"):
            if any(area.min_col <= columns[key] <= area.max_col for area in rule.sqref.ranges):
                found[key] = [option.strip() for option in rule.formula1.strip('"').split(",")]
    return found


def weight_target(book):
    if "Summary" in book.sheetnames:
        for row in book["Summary"].iter_rows(max_col=2):
            if len(row) == 2 and text(row[0].value).lower().startswith("weight target"):
                return number(row[1].value)
    return None


def summarize(items, target):
    ids = [i["id"] for i in items]
    for item in items:
        item["leaf"] = not any(other.startswith(item["id"] + ".") for other in ids)
        item["missingWt"] = (item["leaf"] and item["onBoat"] and item["unitWt"] is None
                             and item["wtBasis"] not in ("In parent estimate", "Negligible"))
        item["unpriced"] = item["leaf"] and (item["unitCost"] is None or item["qty"] is None)
    top = [i for i in items if "." not in i["id"]]
    boat = next((i for i in items if i["id"] == "1"), None)
    # The sheet computes the roll-ups; an error there must not show up as a zero.
    if boat is None or boat["rolledWt"] is None or any(i["rolledCost"] is None for i in top):
        raise ValueError("the MBOM roll-up columns have errors")
    parts = [i for i in items if i["leaf"]]
    return {
        "boatWeight": round(boat["rolledWt"], 2),
        "weightTarget": target,
        "missingWeight": sum(i["missingWt"] for i in parts),
        "boatCost": round(boat["rolledCost"], 2),
        "allCost": round(sum(i["rolledCost"] for i in top), 2),
        "parts": len(parts),
        "unpriced": sum(i["unpriced"] for i in parts),
        "received": sum(i["status"] == "Received" for i in parts),
    }


def parse(body):
    values = openpyxl.load_workbook(io.BytesIO(body), data_only=True)
    formulas = openpyxl.load_workbook(io.BytesIO(body))
    items = read_items(values["MBOM"], formulas["MBOM"])
    totals = summarize(items, weight_target(values))
    return {"syncedAt": datetime.now(timezone.utc).isoformat(timespec="seconds"), "items": items,
            "totals": totals, "options": choices(formulas["MBOM"])}


def fetch():
    return parse(download())


def download():
    with urlopen(export_url(), timeout=20) as response:
        body = response.read(MAX_BYTES + 1)
    if len(body) > MAX_BYTES or not body.startswith(b"PK"):
        raise ValueError("Google did not return a spreadsheet; check the sheet's link sharing")
    return body
