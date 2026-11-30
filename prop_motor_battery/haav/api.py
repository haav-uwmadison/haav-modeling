"""The entry points the site calls. In the browser, Pyodide loads this package and a web worker calls `call_json`
with the page's inputs; the notebooks call the same page functions directly.

    python -m haav.api site-data > prop_motor_battery/models/lib/model-data.json   # the static data the site's inputs need
"""
import json
import math
import sys

from . import cooling, defaults, hull, motor, shaft
from .catalog import MOTORS

FUNCTIONS = {
    "motor.page": motor.page,
    "motor.sweeps": motor.sweeps_page,
    "motor.rank": motor.rank_page,
    "shaft.page": shaft.page,
    "cooling.page": cooling.page,
    "hull.page": hull.page,
}


def call(name, args, progress=None):
    """Run one page function on a dict of inputs. `progress(fraction)` is called by the catalog ranking as it goes."""
    fn = FUNCTIONS[name]
    return fn(args, progress) if name == "motor.rank" else fn(args)


def clean(x):
    """JSON has no inf or nan: they become null."""
    if isinstance(x, float):
        return x if math.isfinite(x) else None
    if isinstance(x, dict):
        return {k: clean(v) for k, v in x.items()}
    if isinstance(x, (list, tuple)):
        return [clean(v) for v in x]
    return x


def call_json(name, args_json, progress=None):
    return json.dumps(clean(call(name, json.loads(args_json), progress)), allow_nan=False)


def site_data():
    """Everything the site's input panels need before the model has run: defaults, the catalogs, the materials."""
    return dict(
        motor=dict(defaults=defaults.DEFAULTS, defaultMotor=defaults.DEFAULT_MOTOR, fields=motor.MOTOR_FIELDS, limits=motor.LIMITS, close=motor.CLOSE,
                   hulls={k: v["label"] for k, v in hull.HULL["versions"].items()}),
        motors=MOTORS,
        shaft=dict(defaults=shaft.defaults(), materials=shaft.MATERIALS, driveEff=shaft.DRIVE_EFF, diameters=shaft.DIAMETERS,
                   whirlMargin=shaft.WHIRL_MARGIN, rcFlexRefNm=shaft.RC_FLEX_REF_NM, inch=shaft.IN),
        cooling=dict(defaults=cooling.defaults(), escs=cooling.ESCS, motorPick=cooling.MOTOR_PICK, escPick=cooling.ESC_PICK, lpm=cooling.LPM, rhoW=cooling.RHO_W, cpW=cooling.CP_W),
        hull=dict(defaults=dict(version=hull.DEFAULT_VERSION, lb=defaults.DEFAULTS["lb"], param="mass_kg", cfd=True)),
    )


if __name__ == "__main__":
    if sys.argv[1:] == ["site-data"]:
        json.dump(clean(site_data()), sys.stdout, indent=1, allow_nan=False)
        print()
    else:
        print(__doc__)
