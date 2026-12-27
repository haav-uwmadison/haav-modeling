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
the two panes switch instead of sharing the width. The chart opens on the Week scale at today (or, when the next work starts weeks away, at that work, so it never opens on an empty grid); Month, Week and Day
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

### Linking steps to BOM parts

A step can name the BOM parts (or whole assemblies) it needs, and the page shows whether they are here. In the step editor
("All fields"), **BOM parts this step needs** searches the BOM by name, item number, supplier or part number; pick as many as
you like and remove them with the x. A step with linked parts gets a small sign before its number, "2/3" with a package icon
(green when all are here, amber when the rest are ordered, light red when something isn't ordered, grey when it can't be
told, and always grey on a Done step). Click or tap it for each part with its status, a link to it in the BOM (**BOM**, opens
in a new tab) and, if you can edit, **Edit parts**. The chart says the same beside the bar ("1 of 2 parts here"). A step with no
linked parts shows nothing.

*What "here" means.* It is read from the sheet's **Status** column and nothing else: Received and Fabricated are here;
Ordered (and In progress, for a made part) is on the way; Not ordered, Not started and Purchase from Makerspace are not
ordered; a blank or any other word is unknown. The BOM has no lead time, expected date or order date, so the page can say a
part is ordered but not when it arrives. An assembly is here when its own status says so or every part under it is; otherwise
its worst part decides. The readiness is only as good as the sheet is kept up to date.

*The red sign.* A step that is not Done, starts within 14 days (or has started, or is late) and has a part that is not
ordered (or has vanished from the BOM) gets a solid red sign with a warning mark, a red note on the chart, and appears under
**Status → Parts short** and in the footer ("1 step needs parts ordered"). Parts that are ordered but not here are amber, never red.

*How a link survives changes in the sheet.* A link stores the part's Item ID and its name as they were when linked. The Item
ID is a typed outline number (`1.4.2`); the site never renumbers, but a person can move or retype rows. Each read matches
the link to the BOM again: the same number and name is the part; a name found under another number is the same part, moved
(it is followed, and the list says "Now item 1.5.2"); the number under a different name is **renamed or replaced**, which is
not trusted (shown as "Check", counted as not here) until someone opens the step editor and presses *Use “new name”*; a part that
is gone, or whose name now belongs to several items, is "Not found" and can only be removed. Part numbers are not used: only
a minority of rows have one.

*When the sheet can't be read.* The page never uses a saved or sample copy for part statuses: every sign reads "?" (status
unknown) and the chart says "parts status unknown", nothing is green and nothing alerts, until a read succeeds again. Parts
already linked stay as they are; searching for new ones is off.

*On the BOM page,* an item that open steps need says "Needed by 1.3, 2.4" (links to `/process?step=1.3`, which selects that
step). A link to `/?part=1.2.3` opens the BOM and marks that item for a few seconds. Nothing is shown for an item no step needs.

**Database change.** Links live in one new column, `process_items.parts`, a JSON list of `{ id, name }`. The site is deployed
and works *before* the column exists (reads show no parts, every other edit is unaffected, the editor's parts field is hidden,
and only a change to parts is refused with an explanation), and an older version of the site keeps working *after* it exists
(it ignores the column). So deploying and migrating can happen in either order. The live site never changes its own tables for
this; the change is made by hand, once:

    ALTER TABLE process_items ADD COLUMN IF NOT EXISTS parts jsonb NOT NULL DEFAULT '[]'::jsonb;

The default is a constant, so Postgres adds it without rewriting the table: it takes a moment, holds a brief lock, and every
existing step simply reads as having no parts. It is safe to run twice. To run it:

    DATABASE_URL='<the live connection string>' npm run migrate            # prints the database host and the statement; changes nothing
    DATABASE_URL='<the live connection string>' npm run migrate -- --apply  # runs it

(or paste the statement into the Neon SQL editor). A running site notices the column on its next request, with no redeploy. Local
development, previews and tests add the column themselves, because their databases are throwaway.
*Rollback:* redeploy the previous version; nothing else is needed, because it ignores the column. `ALTER TABLE process_items DROP
COLUMN parts` removes the column, and with it every link, if you want it gone.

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

`npm run dev:api` also serves a made-up BOM at `/api/bom` (`dev/fake-bom.mjs`, with a few parts linked to steps), so the signs have something
to show; a test changes it through `POST /__bom`.

Tests: `npm test` (unit and database tests, using the same throwaway database), `npm run test:py`, and
`npm run test:e2e` (real browser; needs a Chromium: `npx playwright-core install chromium` or set `CHROMIUM_PATH`).
The BOM page's browser tests run the real `api/bom.py` and `api/edit.py` over a made-up in-memory workbook
(`dev/bom_stub.py`, which also imitates the Apps Script); they need a python with `pip install -r requirements.txt`
(set `PYTHON` to it) and skip themselves otherwise.
Do not run `python import_bom.py` and commit the result: it writes the real BOM into `public/bom.json`.

Deploy (from this folder, only to the team's own project):

    vercel deploy --prod --yes --scope <your-vercel-team>

The page is public but asks search engines not to index it. Anything added to the MBOM tab becomes public.
