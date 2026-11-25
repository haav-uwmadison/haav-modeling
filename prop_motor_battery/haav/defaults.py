"""The default design every page starts from: 2 x SSS 56154-V2 12Y, 3.5" x 6.3" props, 3 x 48 V 30 Ah at 1C, 180 lb, v6 hull.

The shaft and cooling pages take their loads (torque, amps, volts, rpm) from this design evaluated on the motor model.
"""
from functools import lru_cache

from . import motor as _motor
from .catalog import MOTORS, motor_index

DEFAULT_MOTOR = motor_index("SSS 56154-V2 12Y")

DEFAULTS = {
    "packV": 48, "packAh": 90, "packC": 1.0, "derate": 0.8, "burstC": 1.5, "escEff": 0.95,
    "lb": 180, "miles": 2, "reserve": 1.3,
    "nMotors": 2, **_motor.pick(MOTORS[DEFAULT_MOTOR]),
    "D": 3.5, "pitch": 6.3, "KT": 0.127, "eta": 0.7,
    "driveEff": 0.92, "appendage": 3,
    "hull": "v6",
}


def motor_inputs(**changes):
    """The motor page's inputs, with any of them changed: motor_inputs(lb=200, pitch=7)."""
    return dict(v={**DEFAULTS, **changes}, motorIdx=str(DEFAULT_MOTOR))


@lru_cache(maxsize=1)
def motor_design():
    return _motor.to_design(DEFAULTS, MOTORS[DEFAULT_MOTOR], DEFAULTS["hull"])


@lru_cache(maxsize=1)
def motor_result():
    d = motor_design()
    return _motor.evaluate(d, d["hullTable"])


@lru_cache(maxsize=1)
def motor_loads():
    """What the default design asks of the shaft and the cooling: steady at top speed, the hump at 10 mph and burst amps, the motor limit."""
    d, r = motor_design(), motor_result()
    m, prop, n, pack, drive = d["motor"], d["prop"], d["nMotors"], d["pack"], d["drive"]
    hump = _motor.max_thrust(m, _motor.prop_with_drive(prop, drive), n, 10, pack["burst"] * pack["Ah"], pack)
    Kt = 60 / (2 * 3.141592653589793 * m["Kv"])
    op = r["op"]
    return dict(
        tSteady=round(op["torque"], 2), tHump=round(hump["torque"], 2), tLimit=round(Kt * (m["Imax"] - m["I0"]), 2),
        rpmCruise=round(op["rpm"] / 100) * 100, thrustLbf=round(op["thrustLbf"] / n, 1),
        iSteady=round(op["I"], 1), vSteady=round(op["V"], 1), rpmSteady=round(op["rpm"]),
        iHump=round(hump["I"], 1), vHump=round(hump["V"], 1), rpmHump=round(hump["rpm"]),
        mphTop=round(r["top"]["mph"], 1), raceMin=round(r["raceMin"], 1),
        Kv=m["Kv"], R=m["R"], I0=m["I0"], Imax=m["Imax"], motorG=m["g"],
    )
