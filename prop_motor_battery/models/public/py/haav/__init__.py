"""Haav propulsion models: the calculations behind https://sim.haav.build and the notebooks beside this package.

Every page of the site calls one function here through Pyodide in the browser (`haav.api`), and the notebook for
that page calls the same function. Nothing is computed in JavaScript. Modules:

- `catalog`  the SSS motor sheet (data/sss_motors.csv)
- `hull`     the Savitsky tables for both hulls (data/hull.json, built by ../build_hull.py)
- `motor`    pack -> ESC -> motor -> prop -> hull: top speed, hump margin, prop sweeps, the catalog ranking
- `shaft`    prop-shaft torsion, whirl, twist and the shaft-line geometry
- `cooling`  motor and ESC heat, the water loop, scoop and pump flow, temperatures through the race
- `defaults` the default design every page starts from
- `api`      the JSON entry points the site calls
"""
