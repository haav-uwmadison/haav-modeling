"""The BOM page's sheet settings: the sheet comes from BOM_SHEET_ID, vendor links from BOM_LINKS_JSON. Run: npm run test:py"""
import json
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
import sheet  # noqa: E402


class SheetSettings(unittest.TestCase):
    def test_no_sheet_id_is_an_error_not_a_default(self):
        with self.assertRaises(RuntimeError):
            sheet.export_url({})

    def test_a_malformed_sheet_id_is_refused(self):
        with self.assertRaises(RuntimeError):
            sheet.export_url({"BOM_SHEET_ID": "not an id/../x"})

    def test_the_sheet_id_makes_the_export_address(self):
        sheet_id = "a" * 20 + "-_" + "B" * 22
        self.assertEqual(sheet.export_url({"BOM_SHEET_ID": f" {sheet_id} "}), f"https://docs.google.com/spreadsheets/d/{sheet_id}/export?format=xlsx")

    def test_links_come_from_the_variable_first(self):
        links = sheet.load_links({"BOM_LINKS_JSON": json.dumps({"Water Pump": "https://example.com/pump"})})
        self.assertEqual(links, {"water pump": "https://example.com/pump"})

    def test_without_the_variable_links_come_from_the_file(self):
        self.assertIsInstance(sheet.load_links({}), dict)

    def test_links_must_be_an_object(self):
        with self.assertRaises(ValueError):
            sheet.load_links({"BOM_LINKS_JSON": "[1, 2]"})

    def test_fetch_fails_loudly_without_a_sheet_id(self):
        # api/bom.py turns this into a 502, and the page shows its error state (never sample data on the live site).
        import os
        before = os.environ.pop("BOM_SHEET_ID", None)
        try:
            with self.assertRaises(RuntimeError):
                sheet.fetch()
        finally:
            if before is not None:
                os.environ["BOM_SHEET_ID"] = before


if __name__ == "__main__":
    unittest.main()
