# BOM site changelog

`VERSION` holds the current version; each change adds an entry here, newest first.

## 0.3.1 — 2026-12-27

Design review fixes: what each page shows first, on small screens, and in the table.

- **The chart opens where the work is.** It still opens at today, but when the next step that isn't Done starts more than about half a
  pane away, that step leads instead. A plan that begins three weeks out used to open on an empty grid with the first bars cut off
  at the right edge. Today and the Today button are unchanged.
- **Phones: summary tiles take less room.** The process page's five tiles are one swipeable row under 1024px wide (stacked they took
  about 250px of a phone's first screen, and at tablet width the fifth wrapped on its own and its text was cut off), and the BOM page's four tiles sit two across. Wider screens are unchanged.
- **The warning triangle explains itself.** The triangle before a start date that comes before a step it waits on has finished now says
  which step and when it finishes when you hover the date (the chart's tooltip already did).
- **Quieter status pickers.** A status picker with no colour (Not started, Not ordered, blank) is now plain text and a chevron instead
  of a grey pill, so on a plan that hasn't started, or a BOM that is mostly not ordered, the rows that have moved on stand out.
  It still opens on click and shows its background on hover or focus; coloured statuses are unchanged.
- **BOM page: the item name stays put when the table scrolls sideways.** On a tablet (640px and up) the table is wider than the screen
  and the page scrolls sideways; the Item column now stays pinned at the left, as the process table's name column does, so you always
  know which row you are reading (assembly rows keep their tint under it). Phones and desktop are unchanged.
- **Process toolbar: two clear groups.** The second row of the toolbar had everything crowded to the right with an empty left side; it is now
  what the rows show (Expand all, Collapse all, By phase) at the left and the schedule and layout controls (scale, Today, Arrows,
  Table / Split / Chart, Full screen, Add step) at the right. The permanent hint under the chart is shorter ("Drag a bar to reschedule
  it; double-click a step to edit.").
- **Smallest type is 12px.** Item numbers, the chart's date and today labels, bar text and the parts sign used 11px; they are 12px now.
- **BOM page: the Link column says where it goes.** The bare "open" link now has an external-link mark and a tooltip naming the site
  ("Opens example.com in a new tab").
- **A tab icon.** Both pages had none (the browser asked for `/favicon.ico` and got a 404 on every first visit), so the tab showed a blank
  globe among the team's other tabs. They now have a small dark "H" mark (`public/favicon.svg`). This also clears the 404 that made the
  first browser test of each file fail on a console error.

## 0.3.0 — 2026-12-21

Steps can be linked to the BOM parts they need, and the process page shows whether those parts are here.

- **Linking.** The step editor has a "BOM parts this step needs" search (name, item number, supplier, part number) that adds parts
  or whole assemblies, and an x to remove them. A link keeps the part's Item ID and its name; a renumbered part is followed by its
  name, a renamed or replaced one is flagged until accepted in the editor, a deleted one is "Not found".
- **Readiness.** A step with linked parts gets a sign ("2/3", coloured by how ready they are) in the table and a note beside its bar
  on the chart; click or tap it for each part, its status from the sheet's Status column, and a link to it in the BOM. A step starting
  within 14 days (or started, or late) with a part that isn't ordered gets a red sign, a Status filter "Parts short" and a footer
  count. If the BOM can't be read every sign says unknown: no saved copy is used, nothing shows as ready, nothing alerts. Steps with
  no parts show nothing. The BOM records Not ordered / Ordered / Received (Fabricated for made parts) but no lead time or expected date.
- **BOM page.** An item that open steps need says "Needed by 1.3, 2.4"; `/?part=1.2.3` opens the BOM at that item and
  `/process?step=1.3` opens the process page at that step.
- **Database.** One additive column, `process_items.parts` (jsonb, default `[]`), added by hand with `npm run migrate -- --apply`;
  see the README. The site works before it is added and the previous version works after it, so either order of release is safe.
  The live site never runs it; development, previews and tests do.
- **Fixed: "4 past due" against "8 late".** The summary tile counted only steps with both dates whose end had passed, while the
  footer counted milestones too (and steps with only an end date). Both now use one rule, `isLate`: a step or milestone whose last day has
  passed and that isn't Done. The tile says "N late" (hover for the steps and milestones), the footer says "N late", or "n of N late"
  when filters are on. The server's own `overdue` total uses the same rule. The day is the viewer's, not the server's UTC day.
- Tests: readiness and link resolution (renamed, renumbered, deleted, unreadable, assemblies), the parts column before and after
  the migration and an old version's statements against it, the edit guard on parts, the 30-second refresh, touch, and the BOM page.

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
