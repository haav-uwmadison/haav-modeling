# Haav sim (web)

Live: **https://sim.haav.build** (also https://haav-motor-model.vercel.app)

Four pages behind a homepage:

- **`/motor`** — the propulsion model: pick a pack, boat weight, SSS motor (or custom numbers) and prop;
  read top speed, operating point, pack draw and hump margin; rank the whole catalog. Same physics as
  `../willmarley.ipynb` §8.8 and `../hump.ipynb`.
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
npm run dev     # http://localhost:3000
npm test        # lib/model.js against the notebooks; lib/shaft.js and lib/cooling.js against hand calcs
npm run build   # production build
```

- `lib/model.js` — the model: pack → ESC → motor → prop (advance ratio) → v4 hull Savitsky drag. Pure functions.
- `lib/data.json` — the SSS catalog (and the v4 hull tables the tests pin). Generated from `../sss_motors.csv`.
- `lib/hull.json` — both hulls' Savitsky tables at 80/100/125/153.6/160/200 lb, the saved v6 sensitivity
  study, the CFD ramp summary, v6 hydrostatics and sections. Built by `scripts/build_hull.py`, which calls
  the engine in `../../hull/hydrodynamics-savitsky` and reads the result folders; re-run it after any hull change:
  `.venv/bin/python prop_motor_battery/models/scripts/build_hull.py` from the repo root.
- `lib/shaft.js` — torsion, torque capacity, twist, critical speed (simply supported + Dunkerley for the prop),
  max span, shaft-line geometry. Pure functions.
- `lib/cooling.js` — motor and ESC losses, tube loss (Darcy–Weisbach), scoop and pump flow, lumped temperatures in
  flow order, steady state and the race run. Pure functions.
- `lib/defaults.js` — the default design both pages start from, and the input-state → design mapping.
- `components/ui/` — shadcn/ui components (JavaScript; add more with `npx shadcn@latest add <name>`); Tailwind v4 via `postcss.config.mjs`, theme in `app/globals.css`.
- `app/page.js` — the homepage; `app/motor/page.js`, `app/shaft/page.js`, `app/hull/page.js` and `app/cooling/page.js` the client pages;
  `app/ui.js` the shared inputs, tables and SVG chart frame.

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
