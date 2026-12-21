# bom.haav.build

Two pages: the bill of materials at `/` (from the team's Google Sheet) and the fabrication process at `/process`
(a Gantt chart and step table, kept in a small Postgres table rather than a spreadsheet).

The team bill of materials (Vercel project `haav-bom`), read from the team's MBOM Google Sheet. The sheet is named by the
`BOM_SHEET_ID` environment variable (the long ID in the sheet's address); it is never written in the code.

- `api/bom.py` reads the sheet's **MBOM** tab and the weight target on **Summary**. Vercel caches the
  answer for 15 seconds and the open page re-reads every 30, so sheet edits show within a minute.
- The tree comes from the **Item ID** column; weight and cost roll-ups come from the sheet's own columns.
- The sheet must stay readable by anyone with the link, and the column headings must keep their names.
- `links.json` holds addresses for cells that say `LINK` but contain no link. A real link in the sheet wins.
- `public/bom.json` is a saved copy, shown with a warning if the sheet can't be read.

## Editing from the website

There is no sign-in: anyone who can open the site can add, change and delete items.
**+ Add item** (or the **+** beside an assembly) opens a form for a new item. Click a value in the
table to change it in place; the pencil on a row opens every field, with **Delete**.
The **Edit** button appears once these two Vercel production variables are set:
`BOM_SCRIPT_SECRET` (a key shared with the script, never typed by users) and
`BOM_SCRIPT_URL` (the script's web app address). A change goes page → `api/edit.py` →
`apps-script/Code.gs` → sheet. Only the typed columns are written; the formula columns are left alone.

To set up the script, with an account that can edit the sheet:

1. At [script.google.com](https://script.google.com) create a **New project** and paste in `apps-script/Code.gs`.
   Don't create it from the sheet's Extensions menu: other sheet editors could then read the secret.
2. **Project Settings → Script Properties**: add `BOM_SECRET` with the value of `BOM_SCRIPT_SECRET`, and `SHEET_ID` with the sheet's ID.
3. In the editor, run the `test` function once and approve access.
4. **Deploy → New deployment → Web app**, execute as **Me**, access **Anyone**. Copy the `/exec` URL.
5. `vercel env add BOM_SCRIPT_URL production`, paste the URL, then deploy.

After changing `Code.gs`, paste it in again and use **Deploy → Manage deployments → Edit → New version**.
Mistakes can be undone from the sheet's **File → Version history**.

## The process page

`api/plan.js` (Node) reads and writes the `process_items` table in the Neon Postgres database that the sim
site also uses (`DATABASE_URL` in Vercel). Items are numbered like the MBOM: phases 1 to 5, steps 1.1, 1.2
and so on; a phase's dates and status roll up from its steps. The table is created, and filled from
`server/seed.mjs`, the first time the page is opened against an empty database. The seed is a made-up plan (invented
names, dates and notes): phase 1 has fixed dates; everything after it has placeholder dates, one week per step group,
until someone sets them on the page.
Milestones are items like any other with `kind = milestone` and one date (group 0 holds the plan's
milestones; the Add step dialog's Kind field makes more anywhere in the tree). An item can be locked, which keeps a
drag on the chart from moving it. The page is a split view: the step table on the left and the schedule chart (DHTMLX Gantt, community edition, MIT)
on the right, with the same rows at the same heights, vertical scroll in sync and one set of filters, grouping,
collapsed phases and selection driving both. Hovering or selecting a step highlights it on both sides (and its
dependencies: steps it waits on and steps waiting on it). An edit on either side shows on the other straight away;
drag a bar or diamond to change dates (by whole days; locked steps stay put), double-click or press Enter to open the
editor. The divider drags (or use the arrow keys when it has focus; Home/End collapse a side, Enter resets it) and
either side collapses to full width with the buttons on it, or the Table / Split / Chart switch. Under 880px wide
the two panes switch instead of sharing the width. The chart opens on the Week scale at today; Month, Week and Day
are in the toolbar, along with Today, Arrows (dependency arrows; the selected step's are always drawn), Group by
phase or person, Expand/Collapse all, the Phase / Owner / Status filters (Status also has Late and Happening now)
and Full screen (Escape returns). Late steps are red in both panes ("13d late" on the bar), and a step that starts
before something it waits on has finished is marked. Owners and dependencies are picked from dropdowns (anyone
already named in the plan, plus the optional `PLAN_PEOPLE` list); dates use the browser's date picker. Milestones
live on group 0 (closed by default; its diamonds are drawn along the top and drag unless locked). Choices (scale,
grouping, collapsed phases, split position and mode, arrows) are remembered per browser. The page re-reads the plan
every 30 seconds, but not while an edit is open, and it keeps the selection and scroll positions.

The table is wider than its half of the screen: Owner, Start, End and Status come first, and Depends on and Notes are
a sideways scroll away (the name column stays pinned). A "Depends on, Notes" button and a shaded edge at the right say
there is more; the button scrolls it into view. A step's lock and + buttons sit over the end of its name only while
you hover (or select) the row, so names get the full width otherwise; the full name is the hover title. On a touch
screen tapping a row brings them up, the chart scrolls with a swipe, and the buttons are at least 32px.

Keyboard: arrow keys move through the table, Left/Right collapse and expand a phase, Enter opens the editor,
Escape clears the selection. Row actions (+, lock, pencil) show on hover or focus, and always on touch screens.

### Real values, sample data, and previews

The repository holds only made-up data. The real plan lives in the database and the BOM in the sheet.

- **Live (`VERCEL_ENV=production`, or unset):** `public/bom.json` and `public/plan.json` are removed from the build
  (`scripts/finish-build.mjs`; they carry `"sample": true`). If the sheet or database can't be read the page shows
  "Can't read …" with a Try again button (or the browser's own last good copy), never the samples. An empty
  database is not filled from the seed. A missing `BOM_SHEET_ID` is the same error.
- **Local development and previews:** the samples are shown, labelled "Sample data".
- **Real fallback copies:** to ship a real saved copy, put real `public/bom.json` / `public/plan.json` (without
  `"sample": true`) in before a CLI deploy. Never commit them.
- **Vendor links:** `links.json` is `{}` in git. Supply the real one as the `BOM_LINKS_JSON` environment variable (a
  JSON object of lower-cased part name to address) or drop the real `links.json` in before a CLI deploy.
- **Previews never use the live database:** a preview without `PLAN_PREVIEW_DATABASE_URL` has no database
  (reads and writes are refused); with it, only that database is used. Production, development and local runs
  are unchanged. Set `PLAN_PREVIEW_DATABASE_URL` to a separate Neon branch, never to the live URL.

## Code changes

The page is React with [shadcn/ui](https://ui.shadcn.com) components, built by Vite: sources in `src/`,
`npm install` once, then `npm run build` (output in `dist/`).

Run it locally against a throwaway in-memory database (never the live one; the script clears any real database
variables first and fills the table with made-up data):

    npm run dev:api        # API on :8791, PGlite database, ~47 made-up steps  (--fixture long for ~200 rows)
    npm run dev            # the site on :5173, proxying /api to it

Tests: `npm test` (unit and database tests, using the same throwaway database), `npm run test:py`, and
`npm run test:e2e` (real browser; needs a Chromium: `npx playwright-core install chromium` or set `CHROMIUM_PATH`).
The BOM page's browser tests run the real `api/bom.py` and `api/edit.py` over a made-up in-memory workbook
(`dev/bom_stub.py`, which also imitates the Apps Script); they need a python with `pip install -r requirements.txt`
(set `PYTHON` to it) and skip themselves otherwise.
Do not run `python import_bom.py` and commit the result: it writes the real BOM into `public/bom.json`.

Deploy (from this folder, only to the team's own project):

    vercel deploy --prod --yes --scope <your-vercel-team>

The page is public but asks search engines not to index it. Anything added to the MBOM tab becomes public.
