# Optimization changelog

See [`VERSIONING.md`](VERSIONING.md) for how this file and `VERSION` are kept. This repo was split out
of [`MarMar888/hav`](https://github.com/MarMar888/hav)'s `optimization/` folder with its full history
(MarMar888/hav#98) and keeps the same version line.

## 0.20.4 — 2026-12-21

Added `bom/`, the BOM and fabrication-process site (bom.haav.build), imported as source: the BOM page, which reads
the team's Google Sheet, and `/process`, now a split view with the step table beside the schedule chart, sharing
rows, scroll, selection and filters. No change to the model. `bom/` keeps its own `VERSION` (0.2.0) and
`CHANGELOG.md`, because it deploys on its own and its changes have nothing to do with the model's numbers; this
file and `VERSION` record only that it arrived. The sheet and the plan database are named by settings in the
deployment, not in the code, and the sample data is made up. Merging doesn't deploy it.

## 0.20.3 — 2026-11-29

Added a concise section 6 to the v6 Savitsky sensitivity notebook showing the
an editable Python bottom-loading calculation for 160 lb and the advisor's
recommended range. The estimated projected bottom area is defined alongside it.

## 0.20.2 — 2026-11-29

Added a separate v7 rocking CFD experiment using the latest hull envelope and
175.577 lb component-position snapshot. Recomputed flotation, full-boat CG and
inertia, matched water density, and retained the v6 side-current pulse for comparison.
The server pipeline gates the production run on mesh checks and a short smoke test.
Added a live CFD viewer notebook that pulls animation surfaces by default,
displays hull pressure and free-surface views, renders MP4 playback, and includes
server status, motion plots and comparison with the previous v6 rocking results.
Added backed-up snap-only mesh repair with a gentler-layer rebuild fallback,
and required quality checks when reusing an existing mesh.

Merged the November 28 CFD work with the upstream 0.20.1 model update, preserving both
histories and continuing the shared version line.

## 0.20.1 — 2026-11-29

Merged `origin/master` (hull work through 0.7.16): v7 hull hydrostatics and Savitsky notebooks, CFD
restart and continuation results, the November 25 sensitivity study, and a water-cooling estimate
notebook. No model change on this side; `VERSION`, this file and `willmarley.ipynb` were the only
conflicts, and the notebook keeps the 0.20.0 version that runs on the `haav` package. Master's entries
again reused numbers from the propulsion line (0.7.8–0.7.16); they are kept below under their own
numbers, and the version line continues from here.

## 0.20.0 — 2026-11-25

The model is now a Python package, `prop_motor_battery/haav/`, and it is the only place anything is
computed. `motor.py`, `shaft.py`, `cooling.py` and `hull.py` are ports of the site's JavaScript models,
checked against them to four decimals on the old test cases and on the new defaults; the motor–prop
balance is now solved in closed form (both sides are quadratics in rev/s) instead of by bisection, and
the catalog ranking runs the same code. The site loads the package in the browser (Pyodide, a web worker)
and every page calls one function of it (`haav/api.py`); the JavaScript keeps the inputs and draws the
charts. The header shows the Python version and package version it is running. `lib/model.js`,
`lib/shaft.js`, `lib/cooling.js` and their tests are gone; the physics tests are Python
(`prop_motor_battery/tests`, `make test`), and `npm test` checks the browser copy of the package matches
the source.

Each page has a notebook behind it in `prop_motor_battery/notebooks/` (`motor`, `shaft`, `cooling`,
`hull`) that calls the same function, prints the same numbers, draws the same charts and plays with the
inputs. `willmarley.ipynb` and `hump.ipynb` read the catalog and hull tables from the package, and
`hump.ipynb` uses its motor functions.

The default all-up weight is **180 lb** everywhere: the site's defaults, the shaft and cooling loads
derived from them, `willmarley.ipynb` 8.8 (now on the v6 table) and `hump.ipynb`. The hull tables gained
a 180 lb row (`build_hull.py`, moved to `prop_motor_battery/`). The SSS sheet moved to
`haav/data/sss_motors.csv` and the hull tables to `haav/data/hull.json`. Motor model 2.0.0, shaft 1.4.0,
hull 1.1.0, cooling 1.2.0.

## 0.19.0 — 2026-11-20

Cooling page picks parts: a motor dropdown over the SSS catalog and an ESC dropdown with the Hobbywing
SeaKing 200A HV V4 (200 A continuous, 1000 A peak, 5–14S, 386 g, water passages for 3 mm tube), each
with a custom option; editing a filled field flips the picker to custom. The ESCs' 3 mm passages are now
their own segments in the loop loss, so the scoop and pump flows drop to what the real plumbing allows
(cooling model 1.1.0).

## 0.18.0 — 2026-11-20

New Cooling tab at `/cooling` (cooling model 1.0.0, `lib/cooling.js` with tests). Heat from the two
motors (I²R with the winding hot, plus no-load current × back-EMF) and the two ESCs (efficiency gap) at
the motor page's steady and hump loads; a water loop with tube friction and fittings; the flow a ram
scoop pushes at each boat speed and the operating point of a small pump in the same loop; lumped
temperatures of each part in flow order, steady state and through the race, against the no-water case.
Every number carries its arithmetic on hover. Home card and nav link added.
Shaft page default loads now evaluate on the v6 hull like the motor page (shaft model 1.3.1).

## 0.17.0 — 2026-11-20

Motor page: the motor's own power curve at pack volts, drawn from the catalog constants (Kv, R, I0,
I_max). Black is the winding at full volts: constant torque up to the knee at Kv (V − I_max R), then
falling to zero at no-load rpm. Blue is what the pack lets through at steady and burst amps. The knee
rpm, power and current are a new row in the Motor table with the arithmetic on hover. `motorCurve` in
`lib/model.js`, with a test. Sidebar selects now sit full width under their labels (motor model 1.6.0).

## 0.16.0 — 2026-11-18

The site moves to Tailwind v4 and shadcn/ui (JavaScript components under `components/ui/`): buttons,
inputs, sliders, selects, checkbox, tooltips (the hover arithmetic), the Setups dropdown and the home
cards are shadcn; the charts stay hand-drawn SVG. Header mark is plain "Haav Simulation", no dot. The
neutral palette from 0.14.4 is now the shadcn theme in `app/globals.css`. No model changes.

## 0.15.0 — 2026-11-18

Saved setups move from the browser to a Postgres database (Neon, provisioned through the Vercel
marketplace and connected to the site). The Setups menu lists, saves, overwrites and deletes rows in
one `setups` table through `app/api/setups`, so a setup saved on one machine shows up on every other.
The default-on-open choice stays a per-browser preference. No authentication on the API yet.
`@neondatabase/serverless` added; pnpm lockfile updated.

## 0.14.4 — 2026-11-18

Site restyle: neutral palette (near-black text, grey panel, one blue accent, teal for the second series,
system font, pill buttons, rounded inputs), the old warm beige and terracotta are gone from the pages
and every chart. The SIM mark with a blue dot sits at the right of the header. No model changes.

## 0.14.3 — 2026-11-18

Saved setups move to the header and cover all three tabs at once: one name saves the motor, shaft and
hull inputs together, loading restores all three, and a default loads on open. Inputs now also carry
across tabs while you move around (an in-memory store in `lib/store.js`), so switching to Shaft and back
no longer resets the motor page.

## 0.14.2 — 2026-11-18

Versions on the site. The header shows the repo version (this file's line), copied from `VERSION` into
`lib/versions.json` by `scripts/sync-version.mjs` before every build and test. Each model (tab) carries
its own version in `lib/versions.json` with a short log, shown next to the headline and on the homepage
cards; hovering the badge lists the model's changes. Model versions move when that model's physics,
inputs or outputs change; the repo version moves with any change, as before.

## 0.14.1 — 2026-11-18

Every number in the result tables and the headline of each page shows its arithmetic on hover or
keyboard focus: the formula with the current values substituted, and where a value is read from a
file rather than computed (hydrostatics, measured geometry) it says which file. Saved setups can be
made the default a page opens with (star in the list, "make default" next to it).

## 0.14.0 — 2026-11-18

**Hull page** at `/hull` on sim.haav.build, fed by `hull/`: Savitsky resistance, required thrust and
running trim at any weight for the v4 and v6 hulls, the porpoising limit from the v6 study, a
sensitivity chart (mass, CG, beam, deadrise, thrust angle, length) from the saved v6 study, the trial-1
CFD ramp run overlaid on the Savitsky line, v6 hydrostatics and the loading table. The motor page gets
a hull selector (v6 at 11° is the default; v4 at 15° stays available) and every result follows it.

`prop_motor_battery/models/scripts/build_hull.py` builds `lib/hull.json` by calling the Savitsky engine
in `hull/hydrodynamics-savitsky` for both hulls at 80/100/125/153.6/160/200 lb (5–50 mph) and reading the
saved study, CFD summary and hydrostatics results; it reproduces the old v4 tables to the rounding, which
a test now checks. Re-run it when the hull, loading or study changes.

## 0.13.0 — 2026-11-18

Merged `origin/master` (hull work through 0.7.7): the `hull/` tree is now Patrick's layout — `geometry/`
(STEP by revision, v3–v6), `hydrostatics/` (v3–v6 notebooks and runs), `hydrodynamics-savitsky/` (engine,
sensitivity script, v4 and v6 studies, porpoising screen) and `hydrodynamics-cfd/` (the v6 OpenFOAM case
and the trial-1 ramp run). The copies this branch had made at `hull/savitsky/` and `hull/stepfiles/` are
gone in favour of those. The site, notebooks, Makefile (`make site`) and README are this branch's.
Master's hull entries reused the numbers 0.7.2–0.7.7 that the propulsion line had already used; they are
kept below under their own numbers, and the version line continues from here.

## 0.12.0 — 2026-11-18

Site work on `prop_motor_battery/models/`, all live at sim.haav.build:

- **Shaft page:** a to-scale side view (motor tilted to the shaft line, stuffing tube, hull bottom, strut,
  prop, bushings) that redraws with the geometry; a "tube beyond the hull" input, with the span input
  defaulting to the real gap between the tube's outboard bushing and the strut; a mm / in switch for every
  length input, output and chart axis; rpm sliders down to 0.
- **Motor page:** the thrust curves are coloured by the limit that binds at each speed (pack amps, motor
  current, max rpm, full volts), the top-speed point is ringed in that colour and any other limit within
  15% of its wall is called out; a headroom chart of all four limits along the steady line; pitch and
  diameter sweeps, a pitch-ratio × diameter top-speed grid with hump and planing marks, and the prop's
  own K_T / K_Q / efficiency curves with the operating point.
- **Both pages:** named saved setups in the browser's local storage, with load, overwrite and delete.
- `lib/model.js` reports `limit` and `use` (share of each limit) from `maxThrust`; `propCurves` exported;
  one new test. Minor bump: new capability on both pages, same physics.

## 0.11.0 — 2026-11-17

The site becomes two pages behind a homepage. `/` picks a page; `/motor` is the motor model as before;
`/shaft` is new: prop-shaft sizing for the drive the motor page assumes. Rigid shaft or flex cable;
material (316, 303, 17-4PH, 4140); torsional shear and infinite-life fatigue safety factor at the steady,
hump and motor-limit torques (pulled from the motor page defaults: 2.2 / 4.7 / 7.5 N·m per motor); first
critical (whirl) speed from the span between bushings with the prop on its overhang by Dunkerley; the
longest span for the chosen rpm at 70% of critical; twist; and the shaft line from motor height, horizontal
run and prop depth (angle, length, where the tube exits, down-thrust, required thrust vs the hull run's 15°
thrust line, angle only). Flex shows steady and hump torque against the ~1.5 N·m a .250" RC cable normally
carries. A rigid-vs-flex table at the bottom. `lib/shaft.js` holds the formulas, `lib/shaft.test.js`
checks them by hand (1/4" 316 on 200 mm: 18,400 rpm critical; 3.9 N·m: 77.6 MPa). Shared inputs, tables
and the chart frame move to `app/ui.js`; the default design to `lib/defaults.js`. Minor bump: a new page.

## 0.10.1 — 2026-11-17

The web model gets a **Drive** block: drive efficiency (default 0.92: flex cable in a Teflon-lined stuffing
tube, strut bushings, thrust washer) and appendage drag (default 3 lbf at 30 mph, scaling with v², for the
strut, the exposed stub shaft and the rudder). Neither was in the model: the Savitsky tables are bare hull,
and shaft power went to the prop untouched. Drive efficiency multiplies the prop's design efficiency;
appendage drag is added to resistance and required thrust at every speed, including the catalog ranking
and the rating chart. With the defaults the 2 × SSS 56154-V2 12Y, 3.5" × 6.3" case drops from 31.4 to
28.6 mph; hump margin from +19.4 to +15.2 lbf. Set both to 1 and 0 to get the old numbers back.
`npm test` gains a check for both effects.

## 0.10.0 — 2026-11-11

The web model moves from a static `site/` to a Next.js app at `prop_motor_battery/models/` (App Router,
JavaScript, no Tailwind). `lib/model.js` is the same model as an ES module, `lib/data.json` the catalog
and hull tables, `app/page.js` one client component with the inputs, sliders, charts (plain SVG) and the
catalog ranking. `npm test` runs the notebook checks with node's test runner; `npm run build` passes;
`make site` starts the dev server. `site/` is removed. Minor bump: same physics, new packaging.

## 0.9.1 — 2026-11-11

Race distance defaults to 2 miles (the PEP course) instead of 5: `RACE["miles"]` in `willmarley.ipynb`,
the site's default, and the site test. In the fixed-pack case study (§8) only race time and Ah used
change (33.1 mph, 3.6 min, 7 Ah of 90). In the race-sized-pack sections (3–6) the 10C pack cap, which is
`C_RATE_MAX × miles × reserve`, drops from 65 to 26 mph, so those sections now report a 26 mph ceiling
set by the pack-rating rule rather than by physics; raise `C_RATE_MAX` or treat §8 as the answer.

Site: sliders under pack capacity, continuous rating, Kv, max rpm, prop diameter, pitch, K_T and
efficiency, paired with the number inputs (either moves the other). Dragging Kv or max rpm switches the
motor to "custom", as typing does.

## 0.9.0 — 2026-11-11

New `site/`: the model as a web page. `site/model.js` ports §8.8 and `hump.ipynb` to JavaScript (pack →
ESC → motor → prop with advance ratio → v4 hull Savitsky drag; `node site/test.js` checks it against the
notebooks to 0.3 mph), `site/data.js` carries the SSS catalog and Savitsky tables of the v4 hull at 80,
100, 125, 160 and 200 lb (interpolated by weight, 5–50 mph, baseline CG), and `site/index.html` is the
page: inputs for pack, boat, race, motor (catalog or custom) and prop; top speed, operating point, pack
draw, hump margin at steady and burst current, warnings for every limit hit; a thrust-vs-speed chart, a
speed-vs-pack-rating chart, and a button that ranks every winding with a coarse prop search. Static files,
no build or server. The torque balance is solved by bisection rather than the notebooks' fixed-point
loop, which doesn't converge for tiny high-rpm props. Minor bump: a new tool, same physics.

## 0.8.0 — 2026-11-06

New notebook `prop_motor_battery/hump.ipynb`: can the 160 lb boat get on plane. Same packs, hull table
and SSS motors as `willmarley.ipynb` 8.8, with two additions the main model can't make: the pack is
allowed a 1.5C burst (135 A, unconfirmed) for the seconds the hump lasts, and prop thrust varies with
boat speed through the advance ratio, `K_T(J)` linear to zero at pitch speed and `K_Q(J)` set so the
design point is 70% efficient (the main model's independent `K_T`/`K_Q`/`η_p` picks imply an efficiency
above 1, so `K_Q` is derived here instead of copied). It plots available vs required thrust across
speed at burst and steady current, integrates the run-up from rest, and scales `K_T` down to see when
the hump stops clearing. Both 8.8 candidates clear the 40.8 lbf hump with 16–18 lbf to spare at steady
current and about 50 lbf at burst, and reach plane in about 2 s. 0–5 mph has no model (Savitsky is
planing-only); the ramp from zero there is a placeholder. Minor bump: a new question, not a change to
the speed model.

## 0.7.6 — 2026-11-06

Case study gets 8.8, the boat we're building: three 48 V / 30 Ah packs in parallel (90 Ah, 1C = 90 A),
160 lb all-up as given, steady draw held to the section 1 `DISCHARGE_DERATE` of 80% (72 A), ESC at 95%,
assumed on plane. The `LD0 / (1 + (v/26)²)` drag curve was audited against Patrick's Savitsky run of the
v4 hull and has the wrong shape (28% too little drag at 10 mph, 40% too much at 30), so 8.8 uses a
Savitsky table of the v4 hull at 160 lb (v4 inputs and CG, 5–45 mph, from `hull/savitsky_sensitivity.py`,
embedded). Speed is solved on the table; thrust is checked against Savitsky's required thrust along the
15° shaft line, not the horizontal resistance. The required thrust at the hump is printed but not
enforced. The prop is searched as a continuous diameter and pitch; the pick prints the coefficients it
assumes and its speed at 60% prop efficiency. Result: 33.1 mph, 2 × SSS 56123-V1 12Y at 37 V / 44 A,
3.3 in × 5.5 in prop, 18 Ah used of 90; six windings tie within 0.1 mph.

## 0.7.5 — 2026-11-02

Case study gets 8.7: fastest boat with the fixed pack at 60 A and at 90 A, no target speed, motor from
the SSS sheet, prop free (we'll make it), all-up dry weight pinned to `W_CASE` (100 lb at 60 A, 160 lb at 90 A)
and hull L/D to `LD0_CASE` (8) instead of a hull weight the search picks. Pitch must be between 0.8× and 2× the diameter and still ≥ 4 in; without the floor
the search runs to 2.8 in props at 14,000 rpm because constant `K_T` rewards tiny fast props, which is
the model's known gap. Result: 30.9 mph at 60 A / 100 lb (2 × 56104-V2 9Y, with five other windings
within 0.1 mph) and 29.9 mph at 90 A / 160 lb (2 × 56123-V1 11Y), both on a 3.3 in prop with pitch
4.4–5.4 in; the extra 60 lb eats the extra 1.4 kW.

## 0.7.4 — 2026-11-02

Case study gets 8.6: each motor held at a constant 30 A by the ESC instead of letting the ESC trade
volts for amps. With current pinned, full power needs full pack voltage, so rpm ≈ 48·Kv and Kv sets
the pitch directly; only the two lowest-Kv windings on the sheet (56154-V2 11Y and 12Y) keep a buyable
pitch. Same ~30 mph as 8.2, but a much narrower motor choice. One chart (catalog scatter plus the
Kv-to-pitch curve) and the pick's numbers.

## 0.7.3 — 2026-11-02

`willmarley.ipynb` drops SSS 56133-V2 11Y from the catalog (an `EXCLUDE` dict in the catalog cell, with
the reason printed): the sheet lists its winding resistance as 3.9 mΩ while the rest of the family runs
23–45 mΩ and resistance rises with turns everywhere else, so it's a typo, and it was the only reason that
winding won every search. With it gone the shopping list is 56154-V2 10Y / 9Y / 8Y, and the 1C case
study picks 56133-V2 9Y (29.8 mph, 0.91 efficient) with 56154-V2 8Y within 0.1 mph.

*The five entries below were written on `master` for the hull work and reused 0.7.2–0.7.7; the
propulsion entries above with the same numbers are different changes.*
## 0.7.16 — 2026-11-25

Connected the November 24 hull STEP to v7 hydrostatics and Savitsky notebooks,
with checked flotation geometry and exact CAD dimensions. Preserved sensitivity
controls, refreshed component loading from CSV on each run, and displayed static
trim positive bow up while retaining the native sign in saved data. Saved updated
v6/v7 studies and loading edits. Added CFD restart support for the 20–30 mph ramp,
combined results and visualization updates; heavy animation fields and solver logs
remain local under the renamed results folder.

## 0.7.15 — 2026-11-20

Filled the cooling model with explicit trial assumptions for the selected SSS
56154-V2 10Y motor and two ESCs. Added low/baseline/high heat cases varying motor
current, resistance correction, other losses, ESC current, and efficiency across
the temperature-rise sweep. Flags energy-inconsistent cases and suppresses their
flow results; scenario values are not presented as ratings or confidence bounds.

## 0.7.14 — 2026-11-20

Added two SEAKING 200A HV V4 ESCs to the cooling estimate using explicit DC input
voltage/current, operating efficiency, and heat fraction to water. The 5–40°F
sensitivity now reports motor, ESC, and combined flow contributions in US gpm.
ESC efficiency and operating inputs remain unset because the listing omits them.

## 0.7.13 — 2026-11-20

Simplified the cooling notebook to one input cell and one calculation cell with
short explanations. Retains the conservative wye/per-winding copper-loss case,
explicit unknown thermal inputs, and the 5–40°F sensitivity in US gpm; resistance
is entered directly from the catalog instead of using automatic motor selection.

## 0.7.12 — 2026-11-20

Added a water-temperature-rise sensitivity from 5°F to 40°F in 5°F increments,
converting temperature differences to kelvin and reporting required US gpm and
L/min. The sweep uses the selected heat-load method independently of the optional
single-point rise and keeps missing thermal inputs unset.

## 0.7.11 — 2026-11-20

Extended the water-cooling notebook with catalog motor selection and motor copper-loss
estimates comparing per-winding and terminal resistance for wye and delta connections.
Selects the largest supported resistance case and requires explicit current, hot
resistance correction, other losses, motor count, and water heat allocation before
estimating flow. Pump-rating entries require installed-flow confirmation for comparison.

## 0.7.10 — 2026-11-20

Added an initial water-cooling heat-balance notebook with explicit, unset thermal
inputs and required flow in US gallons per minute. Includes a sourced SEAFLO pump
rating screen and an optional comparison against confirmed installed flow, without
assuming motor losses, coolant properties, temperature rise, or circuit losses.

## 0.7.9 — 2026-11-19

Hydrostatics now display signed trim with positive angles meaning bow up, matching
the planing model. Saved results retain the native bow-down-positive field and add
a bow-up-positive field. The v6 notebook compares loading CG with the level-hull
center of buoyancy and refreshes its outputs for the current component weights.

## 0.7.8 — 2026-11-17

The current v6 Savitsky sensitivity notebook now refreshes total mass and CG from
component-masses.csv before solving, so component weight/position edits do not
leave stale loading inputs or stop at the old CSV hash. Invalid loading rows still
fail explicitly, blank masses remain excluded, and saved studies retain their
original loading. Refreshed the current loading snapshot and notebook charts.

## 0.7.7 — 2026-11-17

Added an approximate Savitsky Figure 18 porpoising screen to sensitivity studies
and section 4 of the current v6 notebook. The chart overlays selected operating
curves, labels baseline speeds, and shows trim margin against each case's own
deadrise boundary. Manual chart readings and interpolation provenance are saved
with exports; unsupported chart/deadrise ranges and solver points remain unassessed.
Equilibrium equations and existing hull geometry flags are unchanged.

## 0.7.6 — 2026-11-16

Added tooling to continue the completed v6 CFD case from its 16-second checkpoint,
with a five-second ramp from 20 to 30 mph and a three-second hold. The continuation
copies the decomposed flow, moving mesh and rigid-body state into a separate case,
updates all three speed schedules, and retains the original run. Preparation and
launch require the server checkpoint; no new solver results are included.
Accept both inline input tables and dictionary-style Function1 checkpoint tables.
The 0–16 s and 16–24 s runs now form one experiment: `sync_results.sh` pulls both into
`results/` (renamed from `results-ramp20/`), the postprocessing joins restart segments end to
end, and `visualize.ipynb` plots the full 0–24 s history with both steady holds and the restart marked.
The notebook also measures wetted surface from every hull frame (total and bottom wetted area,
keel and chine wetted lengths, λ), cached in `results/wetted.csv`, and compares it with Savitsky.
Added a v6 roll-test CFD case (`hull/hydrodynamics-cfd/v6-roll-2026-11-18`): full boat at rest with
heave, roll and pitch free, hit by a 0.5 s, 5 mph side-current pulse and left to rock for 4 s, with a
roll-limit watchdog and a summary of peak heel, roll period and damping ratio. Its
`visualize.ipynb` plots the run and `viewer.py` plays it back in 3D.

## 0.7.5 — 2026-11-11

Added a November 11 v6 Savitsky sensitivity notebook reusing the existing engine,
sensitivity calculations and inch-based charts, with direct references to the v6
hydrostatics STEP and component loading. Exact CAD-edge measurements and a transom
drawing support the user-confirmed 72-inch length, 16-inch outer chine beam and
15-degree main-panel deadrise. The user specified an 11-degree shaft/thrust angle,
retaining two propellers and the previous thrust-line reference point.

Ran 26 cases across 0–30 mph and saved the executed notebook, plots, curves and
sensitivities. Included the 12.608842-degree outer-chine-chord approximation as a
separate comparison. Geometry and loading hashes prevent stale source reuse;
partial loading, reverse-chine/rocker limitations and empirical-screen flags remain
explicit. Historical notebooks, user edits and equation definitions are preserved.

## 0.7.4 — 2026-11-11

Added a v6 hydrostatics notebook, geometry inspection and reviewed flotation mesh
for the supplied November 11 STEP. Rebuilt the invalid rim face as a fresh cap over
the valid exterior faces. Extracted the v5 component-loading solve, analytical-box,
buoyancy/CG checks and timestamped reports into a reusable runner, preserving
historical notebooks and results. Added an install-only environment setup option.

Ran the supplied v6 loading: seven filled rows totaling 153.595 lb, with thirteen
blank weights excluded as authorized. Saved the executed notebook, input snapshot,
excluded rows and results: midship draft 5.19 in, minimum rim freeboard 5.56 in and
initial transverse GM 3.74 in. Analytical-box, buoyancy-balance and loading-CG
checks passed; results describe the supplied partial loading. Added a simple
notebook side view with horizontal water and the hull at the calculated trim,
using equal scales and explicitly omitting heel.

## 0.7.3 — 2026-11-05

Added a dedicated v5 hydrostatics notebook for the November 5 STEP and component
loading. The v5 flotation envelope uses reviewed exterior faces and a dry-interior
rim cap, with watertightness, winding and exact STEP volume checks. The notebook
preserves all three CG coordinates, lists excluded blank loading rows explicitly,
checks an analytical box and buoyancy balance, and saves each run with its input
snapshot, report, CSV and figure. The supplied-row loading deliberately excludes
blank weights as requested, and includes all three filled battery rows.

## 0.7.2 — 2026-11-03

Merged upstream 0.7.1 setup and propulsion notebook changes with local hull work.
Removed the website and unrelated project folders as upstream intended; retained
the revision-based hull geometry, hydrostatics and Savitsky analyses, and reconciled
active paths. CFD files remain local and are excluded from this update.

Added a compact v4 displacement calculator and a NavalToolbox setup, notebook,
analytical-box benchmark and weight-sweep runner, with a validated full-scale
flotation mesh. Verified NavalToolbox 0.9.3 against the analytical box and six v4
mass cases and saved the report, CSV and graphs. Preserved existing notebook
controls, loading edits, geometry and historical analysis results.

## 0.7.2 — 2026-11-02

`willmarley.ipynb` gets section 8, a case study for the battery we may actually have: two 48 V 30 Ah
LiFePO4 forklift packs in parallel at 1C. The pack is fixed instead of searched, motor voltage becomes a
free input (the ESC sets it), and the 1C limit is a check on pack amps. `fastest()` takes a `solve_fn` /
`ok_fn` pair so the same search runs the fixed-pack model. Four charts walk it through: discharge rating
vs speed, the SSS sheet at 1C, the pick's operating point under the pack-power curve, and the prop
diameter sweep that shows the 60 A wall. The pitch floor is 4 in in this section (small props on a
4 ft boat). Finding: at 1C the pack is the ceiling at ~31 mph; low-Kv windings (56133-V2 11Y) win on
efficiency, not speed.

## 0.7.1 — 2026-11-01

Merged Patrick's hull work from master (0.6.3–0.6.8 below) and put it where this repo keeps modeling:
the Savitsky engine, `current-hull.ipynb` and the 1964 paper audit now live in `hull/savitsky/` (was
`optimization/savitsky/`), the hull STEP exports in `hull/stepfiles/` (was `cad/stepfiles/`), and every
path in `hull/`, `outputs/` and the notebooks is repointed. The rest of the hav project tree that came in
with that merge — `dashboard/`, `cad/`, `optimization/`, `docs/`, `PEP*TeamExtractions/`, `diagrams/` (a
copy of `archive/diagrams/`), `archive/hull/`, `archive/thinking/`, `.claude/skills/`, `package.json`, the
Next.js block in `AGENTS.md` — is dropped again, as 0.6.2 did. Our 0.6.3 and 0.6.4 entries are renumbered
0.6.9 and 0.6.10 because master had already used those numbers for the hull work.

## 0.7.0 — 2026-10-30

`willmarley.ipynb` cut down and reorganized: inputs with bounds, the model, then the fastest design
the bounds allow. The solve now maximizes speed (random search over the bounds plus a hill-climb,
numpy only) instead of sampling the space and reporting percentiles; the SSS catalog is run through
the same search per winding, sorted by best speed with ties going to the more forgiving winding. One
`ok()` check replaces the two copies of the validity rules. Dropped: the per-section explainer charts,
the correlation matrix, the valid-space bar charts. The inputs → steps → outputs map stays, redrawn
with the middle nodes named after the functions. Added: an amp-hours vs runtime
chart for the three picks, and a printed note that the 10C pack cap is a speed cap
(`C_RATE_MAX × miles × reserve` = 65 mph) because the pack is sized to the race. Minor bump: the
notebook answers a different question (the best design, not the shape of the space).

## 0.6.10 — 2026-10-30

`willmarley.ipynb` rewritten to read more plainly, no model change. The prose is shorter and drops
the figurative phrasing; the equations are unchanged. In the code, `steady_state` is split into
`motor_prop_balance` and `speed_from_power` (the cubic, with its derivation in the docstring), unit
conversions and the pack-sizing loop settings are named constants, imports and chart helpers sit in
one setup cell, and the long cells are split in two. Every printed line and every chart is identical
to 0.6.3 (checked by running both and comparing the outputs, chart images included).

## 0.6.9 — 2026-10-30

Environment setup, no model change. A root `requirements.txt` (`numpy`, `matplotlib`, `jupyterlab` — what
`willmarley.ipynb` uses) and a `Makefile`: `make setup` builds `.venv` and installs it (re-running only when
`requirements.txt` changes), `make notebook` opens the active model, `make clean` removes `.venv`. The README's
run instructions now point at these. The frozen `archive/` requirements files are untouched.

## 0.6.8 — 2026-10-30

The hull sensitivity workspace displays lengths in inches, areas in square
inches and moments in N·in, including input tables, curve legends and sensitivity
slopes. Length overrides accept inch-based names and CSV exports use explicit
inch-based columns. Equations and reloadable study JSON remain SI, with percent
changes and normalized sensitivities preserved.

## 0.6.7 — 2026-10-30

The sensitivity notebook reloads its Python helper before each study, so a
running kernel picks up updates without retaining an old solve path. This fixes
the NoneType error when a cached helper sent v4's unestablished uniform aft
length into the original numeric-only sweep function. User adjustment lists
and physical inputs are preserved.

## 0.6.6 — 2026-10-30

Added the verified v4 hull baseline with a 14-inch outer chine beam, supplied
component loading and a 0–30 mph Savitsky sweep comparing main-panel and
outer-chine-chord deadrise approximations. The sensitivity workspace now starts
from v4. A missing uniform aft length is kept explicit and flags every solved
point as an equivalent-hull approximation; no previous hull geometry threshold
is reused. Hydrodynamic equations are unchanged.

## 0.6.5 — 2026-10-30

Added a reusable Savitsky sensitivity notebook in `hull/`, linked from the active
propulsion model, with editable baselines and speed grids, one-input variations and coupled
scenarios, physical-output curves, percentage changes and normalized finite-change
sensitivity across speed. CSV/JSON exports retain inputs, equation fingerprints,
intermediates and applicability flags; unavailable points remain gaps. The
existing current-hull equations and propulsion calculations are unchanged.

## 0.6.4 — 2026-10-30

`outputs/hydrostatics/hydrostatics.ipynb` adds a standalone hydrostatics
walkthrough: component mass/CG inputs, offset interpolation, submerged-cell
volumes and buoyancy centers, and visible draft/trim/heel iterations translated
from DBB. Executed tables and plots show how the water plane reaches equilibrium.
Both loading cases are compared against a hash-recorded reference from the
original DBB core; the prior propulsion-model cells and input files are unchanged.

## 0.6.3 — 2026-10-30

The local DBB viewer now defaults to a water-horizontal camera reference, so the
boat shows its calculated trim and heel against level water. A Level water toggle
restores the original hull-horizontal view. This changes the view only; the DBB
calculation core, project coordinates and loading inputs are unchanged.

## 0.6.2 — 2026-10-30

The flat root becomes two folders (#1), no model change. `prop_motor_battery/` holds the one active
model, `willmarley.ipynb`, with the `sss_motors.csv` it reads beside it. Everything else — the SciPy
optimizer (now a package named `optimizer`, run from `archive/`), `explore.ipynb` with its LaTeX
write-up, the planning notes, the dependency diagrams and the Savitsky calculator — is frozen under
`archive/`, each with a line in `archive/README.md` saying what it was. The root README now just lists
the models and how to run the notebook, and `explore.ipynb`'s GitHub fallback and write-up links point
at this repo instead of hav.

## 0.6.1 — 2026-10-30

Split into its own repo, `Haav-modeling`, from `MarMar888/hav` (MarMar888/hav#98). No model change. The
`opt-*` variable-dependency diagrams moved in under `diagrams/`, `VERSIONING.md` is now a local copy of
the versioning rules, and links that used to climb out of `optimization/` (diagrams, PEP rules) were
repointed — the PEP race rules stay in hav and are linked by URL.

## 0.6.0 — 2026-10-28

`willmarley.ipynb`: three more inputs stop being decision variables (#85), minor bump because the solve's structure
changes. (1) **Capacity** is solved, not sampled: `C = amps · (course/speed) · reserve / usable`, iterated with weight
and speed to a fixed point inside `steady_state` (the pack weighs on the boat, the heavier boat races slower and needs
more pack); the race-finish check disappears — it holds by construction — and `RACE` moves to the battery section.
(2) **Pitch** is derived at a fixed 80% slip target (`pitch = speed·1056/(rpm·0.8)`), replacing the pitch input, the
zero-slip cap and the slip sanity check with one buyable-thread check (6–14 in). (3) **Usable fraction** is a fixed 0.8
policy constant. Inputs drop to 14 (13 ranges + the motor count); the battery section's charts become
capacity-the-race-demands and pack weight; the prop section's right chart becomes pitch-to-buy vs rpm; the D×pitch map
becomes a diameter × voltage speed map; the MC scatter becomes speed vs pack demanded; shopping lists grow explicit
"to BUY" rows (capacity, pack weight, C-rating, pitch). Noted in the results: the C-rating requirement reduces to
`speed / (course · reserve)`, so the 10C buyability ceiling caps a 5-mile race near 65 mph — the fastest valid catalog
combo lands at 64.7 mph (twin 56154-V2), and all three picks choose 43–48 V packs sized within amp-hours of their need.

## 0.5.2 — 2026-10-28

`willmarley.ipynb`: the pack's discharge rating is no longer a sampled input to optimize — it's a requirement the
design writes on the shopping list (#85). `C_rate` leaves the battery bounds (and the map, sweeps, heatmap and
pressure chart); the solve outputs `C_rate_needed = amps / (0.8·C)` instead, printed per pick as "pack rating NEEDED",
with one fixed buyability ceiling (`C_RATE_MAX = 10`) as a validity check. The current cap in the solve reverts to the
motor's `I_max` alone. Downstream effect worth noting: freed from sampling pack ratings, the ideal set now presses
pack voltage against its upper bound (median ~45 V) — higher volts cut amps and the C-rating the pack must carry —
independently confirming the 48 V-class recommendation; the 20–50 V bound reads as "buy the bound", since ~50 V is a
real touch-safe/rules threshold rather than a guess.

## 0.5.1 — 2026-10-26

`willmarley.ipynb`: the K_T thrust ceiling is in (#85, "level 1"). New prop input `K_T` (0.05–0.15, the disk's grip);
after the solve, a design is valid only if `n_motors · K_T·ρ·n²·D⁴` covers `R_water` at the solved speed. It is the
single toughest check (14% lone pass rate); the valid space tightens to ~0.3%, the magic tiny-prop sprint rigs die
(fastest valid drops 62 → 58 mph, now on 3.6 in props with real thrust headroom), and the catalog ideal set moves back
to mid-size diameters. The shopping lists print "push available vs needed (lbf)" per pick; the map gains the K_T node.
Bounds pressure now sits on C_rate, LD0 (both high) and bare hull weight (low) — all buy-the-bound items. Missing-list
item 1 updated: the constant-K_T ceiling is in; the full K_T(J)/K_Q(J) curves remain the next step.

## 0.5.0 — 2026-10-24

`willmarley.ipynb`: lift-to-drag is now a function of speed (#85) — `L/D(v) = LD0 / (1 + (v/26)²)`, one hull-quality
knob (`LD0`, 5–10, replacing the constant `LD` input) and one fixed shape constant (26 mph, where friction has doubled
the push-back), both calibrated against the Savitsky cross-check. The power balance becomes a cubic in speed with one
real root (solved in closed form), the 45 mph sanity wall is removed — going fast now gets expensive for the real
reason — and with it the ballast loophole: valid designs no longer benefit from carrying surplus battery to stay under
a cap, so packs shrink to their binding need (every current pick carries within a few Ah of max(energy, amps) need).
Section 4's charts now draw L/D-vs-speed and the upward-bending towing bill; the solve reports the operating L/D, shown
as a new shopping-list row. The catalog ideal set becomes the 50 fastest valid combos (the 5% band collapsed once speed
stopped saturating). Fastest valid now reaches ~62 mph on twin 56133-V2 5Y at operating L/D ~1.5 — flagged in the
deliberately-missing list: constant `η_p` lets tiny props claim unlimited thrust, so a `K_T` thrust cap is the next
fidelity step and will pull the top end down. Bounds pressure moved to `LD0` and `C_rate` (both hugged high: the fast
designs want the best hull and the most discharge-capable pack).

## 0.4.12 — 2026-10-24

`willmarley.ipynb`: the shopping-list table closes with a new "if you just keep driving at this speed" block (#85) —
full runtime on the chosen battery (`60·usable·C / I_pack`) and the distance that covers, replacing the runtime row
that sat mid-table. At current picks: the fastest ideal cruises 59 min / 44 mi on its 164 Ah pack; the lightest-battery
pick, 13 min / 10 mi on its 9 lb pack — the race plus reserve and little more, by design.

## 0.4.11 — 2026-10-24

`willmarley.ipynb`: propeller diameter upper bound widened from 5 to 7 inches after the fastest ideal designs were
found hugging the old lid (#85). Verdict from the re-run: the pressure came off — ideal designs settle around
4.3–4.4 in ("leans low" in the new range, both edges clear), preferring a mid-size prop with more pitch and higher
efficiency over 5-plus-inch props, so the physics, not the bound, is now choosing the diameter. The fastest ideal
becomes a single 56154-V2 10Y (4.4 in × 13 in prop, 32 V, 45 mph at 0.84 efficiency); the lightest-battery pick drops
to a 9 lb, 40 Ah pack (pack-limited); twins still take 71% of the ideal set.

## 0.4.10 — 2026-10-24

`willmarley.ipynb`: the motor count is a design choice (#85). New discrete input `n_motors` (1 or 2, sampled in the
Monte-Carlo and catalog sections; sweeps and example charts hold it at one): twins multiply shaft power and motor
weight by two, the pack draw doubles (`I_pack = n·I`, runtime and the amp-feed capacity scale with it), and each motor
gets half the pack's discharge ceiling. The map gains the node; the valid-space and ideal-set cells print the
single-vs-twin split; the shopping lists show the count, pack-level current, and per-motor ceiling. At the shipped
ranges twins win: 58% of valid designs and 72% of the ideal set are twin-motor — the fastest ideal is now a pair of
56154-V2 9Y, while the lightest-battery and most-efficient picks stay single.

## 0.4.9 — 2026-10-24

`willmarley.ipynb`: the pack's continuous-discharge limit is in the solve (#85). New battery input `C_rate` (1–10, the
pack's discharge rating); the steady-state current cap is now the smaller of the motor's `I_max` and 80% of
`C_rate · C` (`DISCHARGE_DERATE = 0.8`, printed in section 3), so a pack sized only for the race's energy can be too
small to feed the current — amp-hours buy amps, not just minutes. The map gains the `C_rate` node (and `C`) feeding the
torque balance; the shopping lists add "capacity needed to feed amps" and a "current ceiling" row naming which limit —
motor or pack — binds each pick. The lightest-battery pick now carries ~50 Ah at a high C-rating; at a gentler-rated
pack the same current would force the capacity up, which is the oversizing this models.

## 0.4.8 — 2026-10-24

`willmarley.ipynb`: runtime is no longer a goal, only a race-finish requirement (#85). A new editable `RACE` constant
(course miles + energy reserve; placeholder 5 mi + 30% — set to the real course) replaces the flat minimum-runtime
requirement: a design is valid if its carried runtime clears `60·miles/speed·reserve`, which is drawn as the dashed
hyperbola on section 8's chart — anything far above it is battery towed for nothing. Ideal is now simply the fastest
valid (at constant drive, race time = course/speed): section 8 prints the top three by speed, section 10's pooled ideal
set becomes "within 5% of the fastest valid," and the shopping lists repick as fastest / lightest battery / most
efficient, with new computed rows: race time, battery used in the race, and the capacity actually needed with reserve —
making pack oversizing visible (the lightest-battery pick races 5 mi at ~43 mph on an 11 lb, 46 Ah pack sized within
1 Ah of its need).

## 0.4.7 — 2026-10-24

`willmarley.ipynb`: the motor section now explains, in plain words, how many volts a motor actually needs (#85) — the
speed equation flipped into `V_needed = rpm/Kv + I·R` (push-back plus winding loss), with the points that the propeller
load sets the rpm, that volts beyond `V_needed` only shove more current (heat), and that a winding's `v_max` is a
ceiling (`max_rpm/Kv`, the no-load spin limit), not a requirement. A new chart draws `V_needed` versus rpm for low/mid/
high Kv at the full mid-range current, and the section-10 shopping lists print a computed "volts actually needed" row
next to each ideal design's chosen pack — the knee and longest picks sized their packs to within a tenth of a volt of
it.

## 0.4.6 — 2026-10-24

`willmarley.ipynb`: the weight build-up is now the real one (#85): `W = W_hull + W_batt + W_motor + payload + margin`,
where `W_hull` is the bare hull (range narrowed to 30–90 lb), `W_motor` is a new motor input (0.4–5 lb as a range;
taken from the sheet's `weight_g` column in the catalog sections), and payload (30 lb) and safety margin (5 lb) are
fixed constants printed in section 4 and drawn on the map. Every downstream result reflects the heavier boat: median
all-up weight rises to ~152 lb, the random valid space tightens to ~0.6%, 174 of 263 sheet windings have no valid
combo, and the ideal picks shift (fastest: 56133-V2 6Y at ~45 mph; knee: 56154-V2 11Y at ~28 mph with ~3 h). No bound
is pressed. The deliberately-missing list now notes only the sheet's power ratings as uncounted.

## 0.4.5 — 2026-10-24

`willmarley.ipynb`: section 9's text now defines a combo (one winding + one sampled prop/battery/hull) and says plainly
that its table ranks *forgiveness* — the share of combos that stay valid — not top performance, which is section 10's
job (#85). After section 10's bounds chart, a new shopping-list cell prints three complete ideal designs — fastest,
balanced knee, longest — each as a buyable SSS winding (name, Kv, I_max, v_max) plus the full propeller, battery and
hull parameters and what you get (speed, runtime, amps, battery weight, all-up weight, efficiency, solved slip). At the
shipped ranges all three picks are 56154-V2 windings: the 5Y for 45 mph / 26 min, the 12Y for 28 mph / ~200 min at the
knee.

## 0.4.4 — 2026-10-24

`willmarley.ipynb`: new section 10, "Are the ideal designs pressed against our bounds?" (#85). Section 9 now pools
every valid (winding, prop, battery, hull) combo across the whole SSS sheet; the ideal set is the 5%-tolerance Pareto
front of that pool — real, buyable motors only (~490 designs, dominated by 56154-V2 windings). For each non-motor
input, a range bar shows where the ideal designs sit (p10–p90 and median) with a computed verdict: pressed at the
upper/lower bound, leans high/low, or comfortably interior; pressed verdicts print a widen-it-or-buy-the-bound line.
At the shipped ranges nothing is pressed against a bound — lift-to-drag leans high and pitch and hull weight lean low,
everything else sits interior — so the ranges are wide enough that the physics, not the bounds, is choosing.

## 0.4.3 — 2026-10-24

`willmarley.ipynb`: new section 9, "What's actually out there: the SSS catalog" (#85). Every winding of every SSS
motor on the supplier sheet (`sss_motors.csv`, 263 windings) runs through the same model and the same section-8
validity checks, with the motor's four numbers off the sheet, pack voltage clamped to the winding's `v_max`, and
`max_rpm` enforced. Output: a ranked table of windings by valid share of the prop/battery/hull space, a Kv-vs-valid
chart of the whole sheet (the room collapses above Kv ≈ 400, matching section 8's shop-low-Kv verdict; 164 of 263
windings have no valid combo at all), and the best winding's own cloud and Pareto front. At the shipped requirements
the sheet's winner is the 56133-V2 11Y (Kv 200), with ~15% of the sampled space valid — fifteen times the room of a
random motor from the section-1 ranges. The deliberately-missing list notes the sheet columns not yet enforced
(power ratings, motor weight).

## 0.4.2 — 2026-10-24

`willmarley.ipynb`: new section 8, "Conclusions: the valid space and the ideal space" (#85), and the Monte-Carlo
sample grows to 20,000 solves. Valid = editable requirements (min speed, min runtime, max weight) plus sanity bounds
where the model's own assumptions hold (motor efficiency ≥ 0.5, solved slip ≥ 0.5, and speed ≤ 45 mph — past which the
constant-L/D planing assumption is fiction); each criterion's lone pass-rate and the combined valid fraction are
printed. A per-input chart shows where valid designs sit inside each range (full range in gray, valid p10–p90 in blue,
median dotted), sorted most-decisive first with computed shop-low/shop-high verdicts. Ideal = the speed-runtime Pareto
front among valid designs, drawn over the sampled cloud with three picks — fastest, balanced knee, longest — printed
as full input/output columns. At the shipped bounds ~1% of the space is valid; the decisive directions are low Kv, low
pack voltage and low pitch.

## 0.4.1 — 2026-10-24

`willmarley.ipynb`: the map (section 5) now names every node in plain words with the short symbol in parentheses —
"pack voltage (V)", "speed constant (Kv)", "weight before battery (W_hull)", and so on — so the ontology reads without
having to remember the symbols (#85). Chart-only change; the model is untouched.

## 0.4.0 — 2026-10-24

`willmarley.ipynb`: the loop is closed — minor bump because speed is now a different (honest) quantity (#85). The water
is in the solve: speed comes from power balance (`speed = η_p · P_shaft / R_water`) with the zero-slip ceiling
(`rpm · pitch / 1056`) as a cap, so slip is an output, not a guessed input (`slip` and the old speed-section inputs are
gone; `η_p`, prop efficiency 0.5–0.7, replaces them). The battery's weight counts against the boat: new `e_batt`
(Wh/lb) input, `W_batt = C·V/e_batt`, `W = W_hull + W_batt`, `R_water = W/(L/D)` with `W_hull` and `L/D` as ranged
inputs — so volts and amp-hours each live double lives (power and weight). The midpoint headline table, reality check,
and "mid of every range" markers are removed (sweeps still hold other inputs mid-range, stated as such). Two new
sections: "The map" draws the model's ontology — every input, grouped by component, with an arrow per equation into
the intermediate quantities and the outputs — and "How the variables move together" samples every input range uniformly
(4000 whole-model solves), prints p10/median/p90 for speed, runtime, amps and weight, and charts an input×output
correlation heatmap plus a speed-vs-runtime scatter of every sampled design. Median speed across the whole space is
~16 mph, which is what the 0.3.1 reality check predicted once the water got a vote.

## 0.3.1 — 2026-10-24

`willmarley.ipynb`: new section 5, "How big should R_water be?", ahead of the combined solve (#85). On plane,
resistance ≈ weight / (L/D); for the assumed 130 lb all-up boat the section computes the expected band — roughly
20 lbf just on plane (L/D ~6.5), ~26 lbf planing pretty well (L/D 5, the starting number), up to ~52 lbf driven hard
(L/D ~2.5, cross-checked against the Savitsky model in explore's library) — and charts both R vs L/D and the towing
power it implies (P = R × speed). The combined solve (now section 6) gains a computed reality check comparing the
towing power band at its solved speed against the shaft power delivered, stating dynamically whether the headline mph
is optimistic, conservative, or consistent; at the midpoint of every range it is optimistic (the slip stand-in still
hides the hull physics until R_water is fed into the solve).

## 0.3.0 — 2026-10-24

`willmarley.ipynb`: rebuilt from scratch for followability (#85) — minor bump because the notebook's structure is new,
not an increment on the old one. One section per purchase choice, each with its raw equations and a low/high range on
every input (nothing picked): 1 the motor, 2 the propeller, 3 the battery, and 4 the water — the hull's planing
resistance `R_water`, deliberately declared as the one still-undefined input, with the slip range standing in for it
until it's defined. Section 5 brings them together (motor torque = prop torque, a quadratic in rpm with the current
limit as the one special case) and shows the solve three ways: the torque-balance chart, per-input speed sweeps, and a
diameter × pitch speed map. The SSS catalog chart, the separate runtime/speed sections, and the efficiency charts from
0.1.6–0.2.8 are removed; battery runtime now falls out of the combined solve instead.

## 0.2.8 — 2026-10-23

`willmarley.ipynb`: three explanatory charts added to the "Super simple model" (#85). The torque balance itself — the
motor's available-torque line (flat at the current cap, falling once the voltage runs out) against propeller parabolas
for three diameters, crossings marked with their rpm; an efficiency row of the same per-input sweeps, which shows what
the speed view hides (when current-limited, more supply voltage buys no speed while efficiency falls as 1/V); and a
diameter × pitch map of steady-state speed with mph contours, covering the two numbers printed on a propeller.

## 0.2.7 — 2026-10-23

`willmarley.ipynb`: the "Super simple model" no longer assumes a picked motor (#85). Every input — the five motor
numbers (`Kv`, `R`, `I0`, `I_max`, `V`) and the prop/speed inputs (`K_Q`, diameter, pitch, slip) — gets a lower and an
upper bound roughly bracketing the SSS sheet, with the midpoint as baseline, and each input is swept alone against the
steady-state speed (orange marks where the motor is held at its current limit). At the midpoints the solve is
current-limited, which the sweeps make visible: supply voltage and winding resistance are flat lines there, while
`I_max`, `Kv`, `K_Q`, diameter and pitch carry all the leverage.

## 0.2.6 — 2026-10-23

`willmarley.ipynb`: the "Super simple model" section is now the full computation, self-contained — motor, propeller and
speed at steady-state planing, with the battery/runtime piece removed from it (#85). One cell holds every input (the
56154-V2 5Y row typed in, supply voltage, `K_Q`, diameter, pitch, slip) and the whole solve: the motor-torque =
prop-torque balance reduces to one quadratic in rpm (closed form, no solver), the current limit handled as the one
special case, then speed = rpm × pitch × slip / 1056, with shaft power, electrical power and motor efficiency falling
out at the end. The result reproduces the catalog-based crossing from the earlier section (11.8k rpm, 7.56 N·m) with
nothing imported from it.

## 0.2.5 — 2026-10-23

`willmarley.ipynb`: added a closing "Super simple model" section (#85) — the four one-line pieces (battery runtime,
motor, propeller torque, speed) on one screen, one shared `INPUTS` dict, and the outputs computed together: speed,
runtime, and `range = speed × runtime`, checked against the 2-mile course. `rpm` and `P` stay free inputs, with the
later one-line connections (crossing picks the rpm, motor draw becomes `P`, constraints return) listed in the notes.

## 0.2.4 — 2026-10-23

`willmarley.ipynb`: simplified the speed section again, per direction — the motor catalog is out of the chain for now
(#85). Speed is one equation with three inputs, `speed = rpm × pitch × slip / 1056`, where rpm is just an input
(whatever the motor ends up turning) and slip stands in for all the hull physics. Bounds and per-input sweeps as
everywhere else; midpoint lands at 28.2 mph. The per-winding speed bar chart is removed; the motor torque/speed chart
and the propeller-load crossing remain as their own earlier sections, ready to pick the rpm later.

## 0.2.3 — 2026-10-23

`willmarley.ipynb`: simplified the speed section to the bare chain, per discussion — start simple, make sense of it,
then add constraints back (#85). The on-plane drag check, the tip-speed cap and their inputs (`eta_p`, weight, L/D) are
removed; what remains is two lines on top of the motor–prop crossing: the crossing fixes the rpm, and
`speed = rpm × pitch × slip / 1056`. The notes say plainly that all the hull physics hides inside `slip` for now, so
the absolute speeds are the drive's, not the boat's. Sweeps cover `K_Q`, diameter (2–5 in), pitch and slip; the
per-winding bar chart loses its runnability graying. Subject motor back to the 56154-V2 5Y.

## 0.2.2 — 2026-10-23

`willmarley.ipynb`: closed the loop to boat speed with an idealized on-plane chain (#85): drag = weight / (L/D)
(speed-independent planing drag), speed = rpm × pitch × slip / 1056, rpm from the motor–propeller crossing, runnable only
if propeller thrust (`eta_p × power / speed`) covers the drag **and** the blade tip stays under 150 ft/s. Each input
(`K_Q`, diameter, pitch, slip, `eta_p`, weight, L/D) gets bounds and a sweep against the speed we can run, with
off-plane / cavitating points marked, plus a per-winding bar chart of on-plane speed. Propeller diameter bounds set to
2–5 in throughout. The sweeps' subject is the 56133-V2 5Y — at the midpoint prop it is the only winding that both planes
and keeps its tip under the cap (bigger motors overspeed, smaller ones can't make the thrust). The notes say plainly that
the absolute speeds are what the idealization believes; the shapes and crossovers are the useful part. Still numpy +
matplotlib only; no change to `explore.ipynb` or its model/write-up.

## 0.2.1 — 2026-10-23

`willmarley.ipynb`: added the propeller torque equation (`Q = K_Q * rho * n^2 * D^5`) in the notebook's own style — one
equation, bounds on each input (`K_Q`, diameter, rpm), a sweep of each input alone — then the load curve overlaid on the
5Y motor torque/speed chart, with each winding's operating point (the crossing) marked and tabulated: operating rpm,
torque, shaft power, and that power against the sheet's continuous rating. The `K_Q` range is sanity-checked against
`explore.ipynb`'s baseline (5.3 N·m at 2640 rpm, 6 in ⇒ `K_Q ≈ 0.033`). Still numpy + matplotlib only; no change to
`explore.ipynb` or its model/write-up (#85).

## 0.2.0 — 2026-10-23

`explore.ipynb`: real hydrostatics and visibility work (#87).

Model changes: the closed-form prism hydrostatics and the guessed prismatic coefficient (0.85) are replaced by mesh
hydrostatics from [navaltoolbox](https://github.com/NavalToolbox/navaltoolbox-lib) on a watertight hull mesh the notebook
generates (V-bottom, vertical sides, the chine beam tapering linearly to the stem over a new placeholder `Fixed.bow_fraction`,
0.25). Draft, freeboard, the metacentric height GM and the at-rest trim all come from that mesh (level trim in `evaluate()`,
cached per design; free trim in the charts), and the hull skin mass is now the mesh area times the laminate weight. One new
margin, `stability` (GM at rest ≥ new placeholder `Fixed.min_gmt_m`, 0.05 m), makes twenty-four margins; a hull too narrow to
stand up is now infeasible instead of merely unwise. A new Modes cell in section 2 collects the explicit switches —
`MOTOR_LIMITS` ("sheet" caps the motor by the spec sheet's max current/voltage as before; "theoretical" derives caps from the
DC model: back-EMF at the rpm ceiling and the current carrying the continuous power), `ENFORCE_VALIDITY`, `INCLUDE_SUSPECT_R`,
`COURSE_MODE` — and `BOUNDS` moved beside the inputs. Baseline top speed moves from 21.38 to 21.25 mph (the mesh floats the
real bow, so draft and hull mass change slightly).

Visibility (no further model changes): a problem card in section 9 — modes, every decision variable against its bounds, every
margin sorted tightest-first, the at-rest equilibrium — all computed live, and reprinted for the search winner; section 10
redrawn so the first constraint to cross zero is named at its crossing; the section 14 search now records every candidate
(`SEARCH_LOG`) and charts its own convergence, feasible share and which constraint killed the infeasible candidates; a
relaxation chart prices each limit (fastest feasible speed gained if that limit alone were loosened 10%); the interactive
sliders follow `BOUNDS`; the Assumptions lens sweeps the new placeholders instead of the removed prismatic coefficient.

Updated `explore-model.tex` and rebuilt `explore-model.pdf`: the mesh/navaltoolbox hydrostatics, the stability margin
(twenty-four margins), the motor limit modes, the changed constants, and the worked example recomputed from
`fastest_feasible(DESIGN, FIXED)`. `requirements-notebook.txt` adds `navaltoolbox`, which ships wheels for
CPython 3.9–3.13 only; the setup cell now says so on a newer kernel instead of failing into a Rust compile log.

## 0.1.7 — 2026-10-22

`explore.ipynb`: the placeholder motor is replaced by the real SSS motors from the supplier spec sheet (`sss_motors.csv`, 27 motors, 263 windings; weights added to the file).
The motor is now one integer decision, `motor`, an index into the catalog (smallest motor first), replacing the two continuous variables `motor_kw` and `motor_eff`, so there are
eleven decision variables. The winding's Kv, max current, max voltage, resistance, no-load current, continuous power and weight come from the sheet; motor mass is the listed weight.
Motor efficiency and current are no longer fixed numbers: a DC motor model (`motor_point`) gives the torque, current, voltage needed and efficiency at the propeller's rpm, and bus power
now includes a placeholder speed controller efficiency (`Fixed.drive_eff`, 0.97). `Fixed.motor_max_voltage_v` is gone. Three margins now read the sheet (`motor_max_voltage`, `shaft_power`,
`motor_current`) and one is new, `motor_voltage` (loaded pack voltage must cover the back-voltage plus the winding drop), so there are twenty-three margins. The 33 windings with a
doubtful resistance entry on the sheet are left out of the catalog by default. The baseline top speed moves from 22.56 to 21.38 mph because the real motor is lighter than the old placeholder.
Charts and sweeps that used `motor_kw` and `motor_eff` now use the catalog.
Added a "Why the search chose this design" cell after the search (which constraints bind, how hard the motor is working against its own and the strongest winding's torque ceiling,
and what every other winding would do for the same boat), and fixed the interactive panel, whose callback broke after Part II rebound the global name `out`.

Updated `explore-model.tex` and rebuilt `explore-model.pdf`: eleven choices, the motor data and DC motor model, twenty-three margins, the changed constants, and the worked example tables recomputed from
`fastest_feasible(DESIGN, FIXED)`. Tracking issue: #86.

## 0.1.6 — 2026-10-22

Added `willmarley.ipynb`: a standalone battery runtime notebook built on one equation,
`0.8 * Capacity (Ah) * Voltage (V) * battery efficiency / (load power * motor efficiency) * 60`, with bounds on each
input and a sweep of each input on its own, plus a torque vs speed graph of the 5Y winding of every SSS motor on the supplier
spec sheet, highlighting the motors earlier PEP teams used (27 models, 263 windings, data in `sss_motors.csv`)
(#85). No changes to `explore.ipynb` or its model/write-up.

## 0.1.5 — 2026-10-21

Added a standalone local Savitsky sample calculator in `savitsky/`, with editable
SI inputs, a speed sweep starting at zero, trim and effective-power plots, CSV
export and dependency-free Node JSON reports. Low-speed displacement resistance
is explicitly unavailable; extrapolations and geometry violations are flagged.
The calm-water engine adapts OpenPlaning equations and is checked against its
published worked example. No changes to `explore.ipynb` or its model/write-up.

## 0.1.4 — 2026-10-02

`explore.ipynb`: added a propeller model, so pitch and diameter now change the answer. Efficiency comes from ideal
actuator-disk theory (a bigger diameter is more efficient at the same thrust) with placeholder blade losses and a
pitch/diameter penalty, replacing the constant 0.65 (the default design lands at about 0.66, so its top speed is
unchanged). Propeller mass scales with diameter cubed and moves the center of gravity aft. Two new constraints bring
the total to twenty-two: `prop_fits` (diameter no more than the hull depth, geometry) and `tip_speed` (blade tip speed
at most 150 ft/s, limit). `pitch_in` and `prop_diam_in` are now searched, so there are twelve decision variables.
`Fixed.prop_efficiency` and `prop_mass_lb` became `prop_blade_eff`, `prop_pd_opt`, `prop_pd_penalty`,
`prop_mass_ref_lb`, `prop_ref_diam_in` and `max_tip_speed_fps`. Added an eleven-chart overview of how the model
operates after section 7 (including how propeller, thrust, motor drive and force relate), and rebuilt Part II as a set
of exploration lenses (several search approaches, three objectives, parameter and assumption sweeps).

Updated `explore-model.tex` and rebuilt `explore-model.pdf`: twelve choices, the propeller model, twenty-two margins,
and the worked example tables recomputed from `fastest_feasible(DESIGN, FIXED)`.

## 0.1.3 — 2026-10-01

`explore.ipynb`: added a second sweep grid (series count, thrust angle and height, payload, fixed
equipment, voltage limit, rating fraction, freeboard rule, gyradius) beside the first; `sweep` now
accepts `Fixed` fields as well as `Design` fields. Added Part II (the model as a data story). The setup
cell now prints the model version (`VERSION` plus git commit and a dirty flag) on every run, so a
saved chart or result can be traced to the code that made it. Widened the search `BOUNDS` (length 3-10 ft,
beam 10-40 in, depth 8-20 in).

`explore.ipynb` now runs in Google Colab: a first code cell installs `openplaning` (with `setuptools<81`, which
it needs for `pkg_resources`), and the intro links to an open-in-Colab URL.

Added `explore-model.tex` and `explore-model.pdf`, a plain-English write-up of the explore model (decision
variables, calculated values, the twenty constraints and the objective), linked from the notebook's first
cell. Added `AGENTS.md`: whenever the model in `explore.ipynb` changes, the write-up must be updated and
rebuilt, and the version bumped, in the same change.

## 0.1.2 — 2026-10-01

Added three variable-dependency diagrams under `diagrams/` (decisions → mass/balance, mass/speed →
power → objective, and the constraint margins), traced directly from `model.py`/`continuous.py`. Found
and documented that `system_voltage_v`/`drive_voltage_v` don't depend on any decision variable - they're
a fixed catalog-compatibility check once a drive/battery pair is chosen, not a real optimization tradeoff.

## 0.1.1 — 2026-10-01

Added `openplaning-reference.ipynb`: a reference notebook for the `PlaningBoat` class itself (hull vs
propulsion inputs/outputs), built on the openplaning README's own documented Savitsky '76 example rather
than this project's hull. Separate from `explore.ipynb`, which models this project's actual hull.

## 0.1.0 — 2026-10-01

First version tracked here. A continuous multistart SLSQP search (`continuous.py`) over hull geometry,
battery capacity, placement and speed, plus a discrete drive/propeller choice, feeding a single
finalops selection model. Objective: minimize time over the PEP27 2-mile course (see
[`docs/PEP-Rules/` in hav](https://github.com/MarMar888/hav/tree/master/docs/PEP-Rules)). Component catalog, prices, and resistance model are
synthetic fixtures — every result carries `build_ready: false`. `/optimization` on the dashboard reads
completed runs and compares candidates. See [`README.md`](README.md) for the full model and its limits.
