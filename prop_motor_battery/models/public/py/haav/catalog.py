"""The SSS motor sheet, read from data/sss_motors.csv. One dict per winding."""
import csv
import pathlib

DATA = pathlib.Path(__file__).parent / "data"

# notes on rows that look wrong on the sheet
FLAGS = {"SSS 56133-V2 11Y": "R on the sheet is 3.9 mOhm; family is 23-45, likely a typo"}


def load_motors(path=DATA / "sss_motors.csv"):
    out = []
    with open(path, newline="") as f:
        for r in csv.DictReader(f):
            name = f"{r['motor']} {r['winding']}"
            out.append(dict(name=name, Kv=float(r["kv_rpm_per_v"]), R=float(r["r_ohm"]), I0=float(r["i0_a_at_11v"]),
                            Imax=float(r["i_max_a"]), Vmax=float(r["v_max_v"]), maxRpm=float(r["max_rpm"]),
                            g=float(r["weight_g"]), Pcont=float(r["p_cont_w"]), Pmax=float(r["p_max_w"]), flag=FLAGS.get(name, "")))
    return out


MOTORS = load_motors()


def motor(name):
    """The catalog row for a winding, e.g. motor("SSS 56154-V2 12Y")."""
    for m in MOTORS:
        if m["name"] == name:
            return m
    raise KeyError(name)


def motor_index(name):
    return next(i for i, m in enumerate(MOTORS) if m["name"] == name)
