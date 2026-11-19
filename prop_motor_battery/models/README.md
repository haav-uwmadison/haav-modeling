# Haav sim (web)

Live: **https://sim.haav.build** (also https://haav-motor-model.vercel.app)

Two pages behind a homepage:

- **`/motor`** — the propulsion model: pick a pack, boat weight, SSS motor (or custom numbers) and prop;
  read top speed, operating point, pack draw and hump margin; rank the whole catalog. Same physics as
  `../willmarley.ipynb` §8.8 and `../hump.ipynb`.
- **`/shaft`** — prop-shaft sizing for that drive: rigid shaft or flex cable, material, torsional stress and
  fatigue safety factor at steady / hump / motor-limit torque, whirl (critical speed) vs span between
  bushings, twist, and the shaft angle the motor position forces. Loads default to the motor page's
  default design.

```sh
npm install
npm run dev     # http://localhost:3000
npm test        # lib/model.js against the notebooks; lib/shaft.js against hand calcs
npm run build   # production build
```

- `lib/model.js` — the model: pack → ESC → motor → prop (advance ratio) → v4 hull Savitsky drag. Pure functions.
- `lib/data.json` — the SSS catalog and the v4 hull's Savitsky tables at 80/100/125/160/200 lb. Generated
  from `../sss_motors.csv` and `../../hull/savitsky_sensitivity.py`; regenerate if the hull, CG or sheet changes.
- `lib/shaft.js` — torsion, torque capacity, twist, critical speed (simply supported + Dunkerley for the prop),
  max span, shaft-line geometry. Pure functions.
- `lib/defaults.js` — the default design both pages start from, and the input-state → design mapping.
- `app/page.js` — the homepage; `app/motor/page.js` and `app/shaft/page.js` the two client pages;
  `app/ui.js` the shared inputs, tables and SVG chart frame.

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
