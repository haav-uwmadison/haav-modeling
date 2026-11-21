# Haav modeling

Design-space models for [Haav](https://github.com/MarMar888/hav), a 4-foot autonomous RIB built for
the PEP race. Split out of hav's `optimization/` folder with its full git history (MarMar888/hav#98).

## Models

| Model | Status |
|---|---|
| [`prop_motor_battery/willmarley.ipynb`](prop_motor_battery/willmarley.ipynb) — pick motors, a propeller and a battery: inputs with bounds, the model, the fastest design inside the bounds, the SSS catalog run through the same search, and a shopping list | **Active** |
| [`prop_motor_battery/hump.ipynb`](prop_motor_battery/hump.ipynb) — can the boat get on plane: prop thrust vs boat speed (advance ratio), the 1.5C burst, run-up time through the hump, for the 8.8 candidates | **Active** |
| [`prop_motor_battery/models/`](prop_motor_battery/models/README.md) — the models as a web site (Next.js). `/motor`: pick a pack, boat weight, SSS motor (or custom) and prop, read top speed, hump margin and pack draw, rank the whole catalog; drive efficiency and appendage drag inputs. `/shaft`: prop-shaft sizing — torsion, whirl, twist and the shaft angle the motor position forces, rigid vs flex. `/hull`: the v4 and v6 hulls from `hull/` — Savitsky resistance and trim at any weight, sensitivity, the CFD ramp run, hydrostatics and loading. `/cooling`: motor and ESC heat, the water loop, scoop and pump flow, temperatures through the race. Live at [sim.haav.build](https://sim.haav.build); `make site` runs it locally | **Active** |
| [`hull/`](hull/README.md) — hull geometry (STEP by revision, v3–v6), hydrostatics, Savitsky resistance and sensitivity studies, and the v6 CFD case with its first ramp run. Current hull is v6 (2026-11-11), 72 in | Analysis |
| Everything in [`archive/`](archive/) — an earlier SciPy joint optimizer, the `explore.ipynb` model and its LaTeX write-up, planning notes, diagrams, a Savitsky calculator | Archived: kept for reference, frozen |

## Run the notebook

Needs Python 3.10+. One command builds `.venv` with everything the notebook uses (`requirements.txt`:
`numpy`, `matplotlib`, `jupyterlab`) and opens it:

```sh
make setup      # create .venv and install requirements.txt
make notebook   # open prop_motor_battery/willmarley.ipynb in JupyterLab (hump.ipynb sits beside it)
make site       # run the web model at http://localhost:3000 (needs node)
make clean      # delete .venv
```

`make setup PYTHON=python3.12` picks a different interpreter. Any other Jupyter works too, as long as
its kernel has `numpy` and `matplotlib`. The notebook reads `sss_motors.csv` from beside itself, so
run it from where it lives.

In VS Code: open the notebook, Select Kernel → Python Environments → `.venv` (or any Python 3.10+),
then Run All. Every input has a low/high range near the top of its section — edit, re-run, and the
charts, requirements and shopping lists recompute.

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
