# November 24, 2026 — v7 hydrostatics

[Notebook](navaltoolbox.ipynb) · [Editable loading](component-masses.csv) · [Uploaded geometry and inspection](../../geometry/v7-2026-11-24/README.md) · [Hydrodynamics](../../hydrodynamics-savitsky/v7-2026-11-24/README.md)

The uploaded `V5 MAIN - hull.step` is connected directly from today's geometry folder; no duplicate CAD source is required. The checked flotation envelope is ready in `geometry/`. The notebook's current loading and plotting controls are preserved from v6. Historical experiments remain untouched.

## Rerun

From the `hav` repository root, run `sh hull/hydrostatics/setup.sh --install-only` if dependencies are needed. Open `navaltoolbox.ipynb` with `hull/hydrostatics/.venv/bin/python`, review the controls, then Run All. Each run creates a fresh `results/navaltoolbox-<UTC timestamp>/` containing the report, CSV, JSON, loading snapshots and plots, including the level-water side view.

The carried-forward loading is **160.577 lb**, with CAD CG X = **0.000423 in**, Y = **28.480606 in** forward of transom and Z = **6.070142 in** above aft keel. It is an inherited equipment/loading case, not a mass inferred from the new CAD. Update `component-masses.csv` if shell mass, equipment or positions changed. Inputs use pounds and inches; blank weights are excluded under the inherited partial-loading policy and listed in every report. Set `ALLOW_BLANK_MASSES = False` to require complete loading. Freshwater density remains 998.2 kg/m³.

The shared `../study.py` runner checks source/mesh hashes, the analytical box, CG coordinates and buoyancy balance. The new geometry has a valid solid, watertight mesh and consistent winding, with a 0.007574% mesh/CAD envelope volume difference. Regeneration uses `prepare_geometry.py` with the CAD dependencies in `../requirements-geometry.txt`.

The dry-interior cap is at the 12-inch rim. Confirm physical axes, actual openings and sealed volumes before interpreting results; rim immersion invalidates the cap assumption. Numerical checks establish consistency, not physical validation.

## Verification run

All notebook code cells executed successfully with the uploaded model. [Saved verification run](results/navaltoolbox-20261125T045324034144Z/REPORT.md). Notebook outputs remain cleared so your next Run All starts a fresh experiment. Result folder names use UTC; the experiment folder uses the November 24 local date.
