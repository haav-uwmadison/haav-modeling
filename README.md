# Haav modeling

Design-space models for [Haav](https://github.com/MarMar888/hav), a 4-foot autonomous RIB built for
the PEP race. Split out of hav's `optimization/` folder with its full git history (MarMar888/hav#98).

## Models

| Model | Status |
|---|---|
| [`prop_motor_battery/haav/`](prop_motor_battery/haav/) — **the model, as a Python package.** `motor.py`: pack → ESC → motor → prop (advance ratio) → hull, top speed, hump margin, prop sweeps, the SSS catalog ranking. `shaft.py`: prop-shaft torsion, whirl, twist, geometry. `cooling.py`: motor and ESC heat, the water loop, scoop and pump, temperatures through the race. `hull.py`: the Savitsky tables for both hulls at 80–200 lb (`data/hull.json`, built by `build_hull.py` from `hull/`). `defaults.py`: the boat we're building (2 × SSS 56154-V2 12Y, 3.5" × 6.3", 3 × 48 V 30 Ah at 1C, **180 lb**, v6). Tests in `prop_motor_battery/tests/` (`make test`) | **Active** |
| [`prop_motor_battery/notebooks/`](prop_motor_battery/notebooks/) — one notebook per page of the site (`motor`, `shaft`, `cooling`, `hull`), each calling the same `haav` function the page calls, printing the same numbers, drawing the same charts, then playing with the inputs | **Active** |
| [`prop_motor_battery/models/`](prop_motor_battery/models/README.md) — the site (Next.js) at [sim.haav.build](https://sim.haav.build). The four pages run the `haav` package **in the browser** (Pyodide): the JavaScript holds inputs and draws charts, every number comes from Python. `make site` runs it locally | **Active** |
| [`prop_motor_battery/willmarley.ipynb`](prop_motor_battery/willmarley.ipynb) — the design search: inputs with bounds, the fastest design inside them, the SSS catalog run through the same search, a shopping list; its section 8.8 is the boat we're building at 180 lb on the v6 table | **Active** |
| [`prop_motor_battery/hump.ipynb`](prop_motor_battery/hump.ipynb) — can the boat get on plane: prop thrust vs boat speed, the 1.5C burst, run-up time through the hump, with the `haav.motor` functions | **Active** |
| [`hull/`](hull/README.md) — hull geometry (STEP by revision, v3–v6), hydrostatics, Savitsky resistance and sensitivity studies, and the v6 CFD case with its first ramp run. Current hull is v6 (2026-11-11), 72 in | Analysis |
| [`bom/`](bom/README.md) — the team's bill of materials and fabrication-process site at [bom.haav.build](https://bom.haav.build) (React, Vercel). `/` is the BOM, read from the team's Google Sheet; `/process` is the build plan as a split view, step table beside the Gantt chart, kept in a database. Not part of the model; it has its own `VERSION`, `CHANGELOG.md` and tests | **Active** |
| Everything in [`archive/`](archive/) — an earlier SciPy joint optimizer, the `explore.ipynb` model and its LaTeX write-up, planning notes, diagrams, a Savitsky calculator | Archived: kept for reference, frozen |

## Run the model

Needs Python 3.10+. One command builds `.venv` with everything the package and notebooks use
(`requirements.txt`: `numpy`, `matplotlib`, `jupyterlab`, `pytest`):

```sh
make setup      # create .venv and install requirements.txt
make test       # the haav package against the notebooks' numbers and hand checks
make notebook   # JupyterLab on prop_motor_battery/: notebooks/motor.ipynb and friends, willmarley.ipynb, hump.ipynb
make site       # run the site at http://localhost:3000 (needs node); it loads the same package in the browser
make clean      # delete .venv
```

`make setup PYTHON=python3.12` picks a different interpreter. Any other Jupyter works too, as long as
its kernel has `numpy` and `matplotlib`. The notebooks import `haav` from `prop_motor_battery/`, so run
them from where they live. Or skip the notebooks:

```python
import sys; sys.path.insert(0, "prop_motor_battery")
from haav import motor, defaults
motor.page(defaults.motor_inputs(lb=200, pitch=7.0))["r"]["top"]["mph"]
```

In VS Code: open a notebook, Select Kernel → Python Environments → `.venv` (or any Python 3.10+), then
Run All. Change an input, re-run, and the numbers and charts recompute; the site does the same thing
with the same code.

The package is pure Python with no dependencies, because the browser runs it too: keep `haav/` free of
numpy. Data lives beside it in `haav/data/` (the SSS sheet, the hull tables); `build_hull.py` rebuilds
the hull tables from `hull/` after a hull change, and the site's `npm test`/`npm run build` copy the
package into the site (`models/scripts/sync-python.mjs`).

## Run the hull analysis

For how hull changes move resistance, trim and power across speed, open the
[v6 Savitsky sensitivity notebook](hull/hydrodynamics-savitsky/v6-2026-11-11/) (the v4 study sits beside it):
edit its baseline, speed grid and parameter values, then Run All. It needs pandas on top of the root
requirements: `.venv/bin/pip install -r hull/hydrodynamics-savitsky/engine/requirements-notebook.txt`.
The equations live in [`hull/hydrodynamics-savitsky/engine/current-hull.ipynb`](hull/hydrodynamics-savitsky/engine/current-hull.ipynb).
Regression checks: `python3 -m unittest discover -s hull/hydrodynamics-savitsky -p 'test_*.py'`.

For static draft and freeboard, open the [v6 hydrostatics notebook](hull/hydrostatics/v6-2026-11-11/);
see [`hull/README.md`](hull/README.md) for setup. The CFD case and its results are under
[`hull/hydrodynamics-cfd/`](hull/hydrodynamics-cfd/README.md).

Versions and changes: [`VERSION`](VERSION) + [`CHANGELOG.md`](CHANGELOG.md), kept per
[`VERSIONING.md`](VERSIONING.md).
