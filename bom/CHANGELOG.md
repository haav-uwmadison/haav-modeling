# BOM site changelog

`VERSION` holds the current version; each change adds an entry here, newest first.

## 0.2.0 — 2026-12-21

The process page is a split view.

- Step table on the left, schedule chart on the right: same rows at the same heights, vertical scroll in sync,
  hover and selection highlighted on both sides, one set of filters, grouping and collapsed phases. Draggable divider,
  either side collapses to full width, and the panes switch on narrow screens.
- Readable names and dates (one line per row, sticky headers), a today marker, Month / Week / Day scales (opens on
  Week at today), late steps marked in red on both sides, dependency conflicts flagged, dependency arrows for the
  selected step, keyboard navigation, touch-friendly row actions.
- Kept: the edit guard, queued saves, locked rows, the 30-second refresh (now leaves an open edit, the selection and
  scroll alone), owner grouping, the Arrows toggle, full screen and the closed-milestone strip.
- The live site never shows the made-up samples: with no sheet, database or real saved copy it shows an error;
  samples appear only in development and previews, labelled. Previews do not use the live database
  (`PLAN_PREVIEW_DATABASE_URL`). `BOM_LINKS_JSON` supplies the vendor links.
- The table keeps Depends on and Notes at any width: scroll it sideways (the name column stays pinned; a hint and a
  shaded edge show there is more). Names use the full column: the lock and + buttons overlay the end of the name on
  hover or selection instead of reserving room, and the full name is the hover title.
- Touch: the chart scrolls with a swipe (DHTMLX's touch mode is forced on), lock and + show on the tapped row, and
  buttons are 32px. Switching a narrow screen to the chart keeps the row you were at (it used to jump to the top).
- Tests: unit, database (throwaway PGlite), Python, and browser tests (split view, adding, editing and deleting steps
  and phases, touch, dark setting, the BOM page over a stubbed sheet).

## 0.1.0 — 2026-12-21

The source of bom.haav.build (the BOM page and the `/process` fabrication plan), imported from the deployed code so it
can be developed in the open. Cleaned on the way in: the Google Sheet is named by the `BOM_SHEET_ID` environment variable
(and a `SHEET_ID` Apps Script property) instead of in the code, the seed plan and tests use made-up owner names, and
`public/bom.json` and `public/plan.json` (the offline fallback copies) are small made-up samples. The real plan and BOM
live only in the database and the sheet.
