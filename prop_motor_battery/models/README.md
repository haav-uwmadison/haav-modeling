# Haav sim (web)

Live: **https://sim.haav.build** (also https://haav-motor-model.vercel.app)

Four pages behind a homepage:

- **`/motor`** — the propulsion model: pick a pack, boat weight, SSS motor (or custom numbers) and prop;
  read top speed, operating point, pack draw and hump margin; rank the whole catalog. The model is
  `../haav/motor.py`, the one `../hump.ipynb` uses.
- **`/shaft`** — prop-shaft sizing for that drive: rigid shaft or flex cable, material, torsional stress and
  fatigue safety factor at steady / hump / motor-limit torque, whirl (critical speed) vs span between
  bushings, twist, and the shaft angle the motor position forces. Loads default to the motor page's
  default design.
- **`/hull`** — the hull by the numbers, from `../../hull/`: Savitsky resistance, required thrust and
  running trim at any weight (v4 and v6), the porpoising limit, a sensitivity chart from the saved v6
  study, the CFD ramp run against the Savitsky line, v6 hydrostatics and the loading table.
- **`/cooling`** — heat from the two motors (I²R hot, plus no-load current × back-EMF) and the two ESCs at the
  motor page's steady and hump loads; the water loop's friction; what a ram scoop pushes at each boat speed
  and where a small pump settles in the same loop; lumped temperatures of each part in flow order, steady
  state and through the race, against the no-water case.

```sh
npm install
npm run dev     # http://localhost:3000 (first copies the haav package in: scripts/sync-python.mjs)
npm test        # the browser copy of haav matches ../haav; defaults and versions agree
npm run build   # production build
```

## How it computes

Nothing is calculated in JavaScript. The model is the Python package `../haav/` (motor, shaft, cooling,
hull, defaults; tests in `../tests`, `make test` at the repo root). The site runs it in the browser:

- `public/py/worker.js` — a web worker that loads Pyodide (CPython in WebAssembly, from the jsDelivr CDN),
  writes the package into its file system and answers `{ fn, args }` with `haav.api.call_json(fn, args)`.
- `public/py/haav/` — a copy of `../haav/`, made by `scripts/sync-python.mjs` before `dev`, `build` and
  `test` (Vercel builds only this folder, so the copy is committed; `npm test` fails if it drifts).
  `public/py/manifest.json` lists the files.
- `lib/py.js` — `callPy(fn, args)` and the `usePy` hook: one worker per tab, one call in flight, the latest
  inputs win; the previous result stays on screen (dimmed) while the next computes. `app/py-status.js`
  starts the worker on page load and shows "Python 3.14 · haav x.y.z" in the header.
- `lib/model-data.json` — the static data the input panels need before Python has run (defaults, the
  SSS catalog, ESCs, shaft materials), exported by `python -m haav.api site-data` in the same sync script.
  `lib/hull.json` is the package's hull tables, copied for the hull page's static tables.
- `lib/data.js` — those two files as imports.
- `app/motor/page.js`, `app/shaft/page.js`, `app/hull/page.js`, `app/cooling/page.js` — inputs, the
  `usePy("motor.page", inputs)` call, and SVG charts drawn from what comes back; `app/ui.js` the shared
  inputs, tables, tooltips and chart frame; `app/page.js` the homepage.
- `components/ui/` — shadcn/ui components (JavaScript; add more with `npx shadcn@latest add <name>`);
  Tailwind v4 via `postcss.config.mjs`, theme in `app/globals.css`.

Timings in the browser: Pyodide loads in 1–5 s on first visit (about 10 MB, cached after), the motor
page's headline answers in about 50 ms after an input change, its prop sweeps in 0.3 s, the catalog
ranking in a few seconds. The package must stay pure Python with no dependencies for this to work.

The notebooks behind the pages are in `../notebooks/`: `motor.ipynb` calls `haav.motor.page` with the
same defaults the site starts from, and so on for shaft, cooling and hull.

## Versions

The header shows the repo version from `../../VERSION` (copied into `lib/versions.json` by
`scripts/sync-version.mjs`, which runs before `npm run build` and `npm test`). Each model has its own
version and log in `lib/versions.json`; bump it, with a log line, when that page's physics, inputs or
outputs change. The test suite checks both.

## Database

Saved setups (the Setups menu in the header) live in a Postgres database, **Neon** through the Vercel
marketplace: resource `haav-sim-db`, connected to the `haav-motor-model` project, which gives the
deployment `DATABASE_URL`. One table, `setups` (`scripts/db-schema.sql`); the API at `app/api/setups/route.js`
creates it on first use. Locally, `vercel env pull .env.local` fetches the connection string (`.env.local`
is gitignored). The API has no authentication: anyone who can open the site can save or delete a setup.
Which setup loads on open is a per-browser preference, not in the database.

## Deploying

The Vercel project is `haav-motor-model` on the `marmar888s-projects` team, with the domain
`sim.haav.build` attached (Vercel DNS, same team). It's deployed from this folder with the CLI (not from git). After a change:

```sh
vercel deploy --prod --yes --scope marmar888s-projects
```

`vercel link` creates `.vercel/` and `.env.local` here; both are gitignored.

## Drive inputs

The Savitsky hull tables are bare hull and the notebooks send shaft power straight to the prop. The
**Drive** block covers what's in between:

- **Drive efficiency** multiplies the prop's design efficiency. 0.92 is a greased 1/4" flex cable in a
  Teflon-lined stuffing tube with a gentle bend, two strut bushings and a thrust washer. 1 turns it off.
- **Appendage drag** is the drag of the strut, the exposed stub shaft and the rudder, in lbf at 30 mph,
  scaled with speed squared. A faired strut with under 10 mm of exposed shaft and a thin rudder is about
  3 lbf for twins; a long exposed shaft can double that. 0 turns it off.

Both apply to the main result, the thrust chart, the rating chart and the catalog ranking.
