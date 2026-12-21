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
drag on the chart from moving it. The chart is DHTMLX Gantt (community edition, MIT): phases as bands, steps as
bars, milestones as diamonds with a thin line down every row, today marked; drag a bar or diamond to change dates,
double-click to open the editor. Owners and dependencies are picked from dropdowns (anyone already named in the plan, plus the optional `PLAN_PEOPLE` list); dates use the browser's date picker. The chart opens on the Month scale in a box about
half the screen tall (Full screen makes the chart alone cover the window, Escape or the button brings it back;
Hide chart puts it away, remembered per browser). The chart groups by phase or by person (a row per owner with
their steps under it, named beside their bars; a step with several owners appears under each); dependency arrows are off unless the Arrows
box is ticked; both are remembered per browser. A drag moves by whole days on every scale, and on the Month scale
it only moves (resize on Week or Day, or edit the dates); the chart stays where it was after an edit. The diamonds on the closed Milestones row drag too, unless locked. Milestones start unlocked; the lock on a
row stops drags from moving it. Row actions (+, lock, pencil) appear on hover
or keyboard focus.

## Code changes

The page is React with [shadcn/ui](https://ui.shadcn.com) components, built by Vite: sources in `src/`,
`npm install` once, then `npm run build` (output in `dist/`). `npm run dev` serves the page but not `/api`.

Run `node --test tests/*.test.mjs` for the script's tests. After changing code, from this folder:

    pip install -r requirements.txt
    python import_bom.py        # refresh the saved copy
    vercel deploy --prod --yes --scope <your-vercel-team>

The page is public but asks search engines not to index it. Anything added to the MBOM tab becomes public.
