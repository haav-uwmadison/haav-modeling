# Haav modeling

The active model is the Python package `prop_motor_battery/haav/`; that's where new modeling work goes.
All calculations live there, in plain Python with no dependencies (the site runs the same files in the
browser under Pyodide, so keep numpy out of the package). Each page of the site calls one function in
it (`haav/api.py` lists them) and has a notebook in `prop_motor_battery/notebooks/` that calls the same
function; keep the three in step: change the package, re-run the notebook, and the site follows.
Tests are in `prop_motor_battery/tests/` (`make test`). `prop_motor_battery/willmarley.ipynb` and
`hump.ipynb` are the design-search notebooks and import the package's catalog, hull tables and motor
functions.

Everything in `archive/` is frozen — don't update it, and don't make new work depend on it
(`archive/AGENTS.md` only applied while `explore.ipynb` was the active model).

Version bumps and `CHANGELOG.md` entries follow [`VERSIONING.md`](VERSIONING.md): same commit as the
change, patch by default, no bump for typo or path fixes.
