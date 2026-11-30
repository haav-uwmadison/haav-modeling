# v7 rocking CFD — November 28, 2026

Uses the November 24 v7 hull envelope and the current component positions from
`../../hydrostatics/v7-2026-11-24/component-masses.csv`, frozen in `inputs/`.
`inputs/manifest.json` records hashes and the fresh hydrostatic solve.

Full boat: **175.577 lb**, CG in Naval coordinates **(30.211155, -0.003161,
5.649363) inches**. Initial trim 0.028933° bow up, waterline 0.149960 m.
Tiny equilibrium heel (0.032533°) is omitted at initialization; roll is free.
Water density is 998.2 kg/m³, matching hydrostatics.

Same forcing and resolution as the historical v6 roll experiment: 5 mph sin²
side-current pulse from 0.5 to 1.0 s, then free decay through 5 s. Free heave,
roll and pitch; surge, sway and yaw held at the CG. Full inertia tensor retained.
Equipment is represented by point masses; shell own inertia is integrated over
the uncapped exterior surface and recentered on its specified CG.

Cover and sensor tower have blank masses and are excluded. The capped envelope
assumes a dry interior. This held-sway pulse is a comparative disturbance test;
actual drift, waves, downflooding and equipment own inertias are not modeled.

## Run and inspect

```sh
sh launch_roll.sh
ssh server cat OpenFOAM/patrickgrunklee-14/run/hav-v7-roll/STATUS
sh sync_results.sh
python3 postprocess.py summary results
python3 viewer.py
```

The server pipeline checks the mesh, runs a 0.02 s smoke test, and starts the
full run from t=0 only if that passes. It runs in tmux `boat-roll-v7` and writes
`STATUS`; an existing solver run is protected from relaunch. Run results remain
on the server until synced. Summary outputs include peak heel, roll period and
damping estimate. Compare with `../v6-roll-2026-11-18/results/roll-summary.json`.
Changing loading requires a fresh hydrostatic solve and refreshed input snapshot,
trim, waterline, mesh and postprocessing reference heights; do not edit just mass.

## Live notebook

Open `visualize.ipynb` with the Python 3.13 kernel used by the v6 viewer and Run All.
It pulls the latest CFD animation surfaces by default, shows the pressure-colored
hull and free surface from astern and the starboard bow, and renders an MP4.
It also shows server status, motion/force histories and comparison with v6.
Rerun Run All for fresh surfaces; no frames are expected until meshing and preflight finish.
Set FRAME_TIME to pick a moment, OPEN_IN_BROWSER for a rotatable view, or MAKE_MOVIE
False to skip movie rendering. Dependencies match the v6 viewer; listed in
`requirements-viewer.txt`. The hydrostatics-only environment lacks PyVista.

## Mesh repair

`repair-mesh.sh` backs up the existing decomposed mesh in `mesh-before-repair/`
on the server, then tries a snap-only pass without repeating castellation or
adding layers. It reruns checkMesh at the standard limits. On failure it rebuilds
with thinner layers, extra smoothing and buffered layer terminations. Both routes
resume the smoke test and production solve only after checkMesh passes.
Logs: `log.repairSnappyHexMesh`, `log.checkMesh.repair`, and `STATUS`.
The solve pipeline also rechecks reused meshes on every restart.

November 28 repair attempt: snap-only repair retained four skew faces, with
maximum skewness 4.29755 (originally 4.35364), so the standard check still failed.
The pipeline then started the fallback rebuild. Meshing skewness limits are now
3.5 for both internal and boundary faces, below the final check's threshold of 4;
the original boundary limit had been 20. `snappyHexMeshDict` reflects the rebuild.
