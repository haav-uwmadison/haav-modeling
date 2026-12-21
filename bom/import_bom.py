"""Save the live sheet to public/bom.json, the copy the BOM page shows if the sheet can't be read.

    pip install -r requirements.txt
    python import_bom.py
"""
import json
from pathlib import Path

import sheet

data = sheet.parse(sheet.download())
(Path(__file__).parent / "public" / "bom.json").write_text(json.dumps(data, indent=1) + "\n")
print(data["totals"])
