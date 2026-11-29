# November 24, 2026 — v7 Savitsky hydrodynamics

[Notebook](sensitivity-analysis.ipynb) · [Input configuration](savitsky-inputs.json) · [Measured geometry](geometry-review.json) · [Sections](sections.csv) · [Shared loading](../../hydrostatics/v7-2026-11-24/component-masses.csv)

The uploaded November 24 STEP is connected and measured. This setup preserves the current v6 sensitivity lists, scenarios, speed grid, porpoising screen, plots and export controls. The geometry source and measured dimensions now refer to today's model. Historical runs remain untouched.

## Rerun

Use the hydrostatics `.venv` interpreter, or install `../engine/requirements-notebook.txt`. Open the notebook, review the controls and Run All. Each export creates a fresh timestamped folder under `results/sensitivity/` with study JSON, curve/sensitivity CSVs and plots. The notebook refreshes mass and CG from today's hydrostatics loading CSV each run. Geometry hashes are checked before solving.

Measured values are **72-inch overall length**, **16-inch outer transom chine beam**, **15° main-panel deadrise**, and **12.608842° outer-chine chord angle** for the comparison approximation. The overall 20.340614-inch width is not the Savitsky beam. `measure_geometry.py` uses reviewed v7 bottom/chine/transom boundaries; run it in the CAD environment with `--plot` to regenerate the measured sections and drawing. CAD dependencies are in `../../hydrostatics/requirements-geometry.txt`.

The **160.577 lb loading and CG**, **two propellers**, **11° thrust angle**, and thrust-line point **4.824 inches aft of transom / 1.292 inches below aft keel** carry forward from the previous experiment. These are inherited assumptions, not values established by the new CAD. Update the loading CSV and input JSON if equipment or thrust geometry changed. Blank masses remain excluded and documented as partial loading.

The shared equation engine, sensitivity helper, display units and porpoising reference remain current. Savitsky uses an equivalent-V hull; reverse chines and varying sections are not explicitly resolved. No uniform aft length is assigned. Static trim is not imposed as running trim. Effective power is towing power, not battery or motor power; displacement/transition resistance, appendages, waves and propeller interaction remain outside this model. A CAD match does not physically validate predictions.

## Verification run

All notebook code cells executed successfully with the uploaded model. [Saved verification run](results/sensitivity/study-20261125T045341290490Z/study.json). Notebook outputs remain cleared so your next Run All starts a fresh experiment. Result folder names use UTC; the experiment folder uses the November 24 local date.
