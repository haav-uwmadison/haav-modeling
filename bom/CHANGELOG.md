# BOM site changelog

`VERSION` holds the current version; each change adds an entry here, newest first.

## 0.1.0 — 2026-12-21

The source of bom.haav.build (the BOM page and the `/process` fabrication plan), imported from the deployed code so it
can be developed in the open. Cleaned on the way in: the Google Sheet is named by the `BOM_SHEET_ID` environment variable
(and a `SHEET_ID` Apps Script property) instead of in the code, the seed plan and tests use made-up owner names, and
`public/bom.json` and `public/plan.json` (the offline fallback copies) are small made-up samples. The real plan and BOM
live only in the database and the sheet.
