"""haav.motor against numbers from the notebooks (willmarley.ipynb §8.8, hump.ipynb) and hand checks. Run: make test"""
import json
import time

import pytest

from haav import api, defaults, hull, motor
from haav.catalog import MOTORS, motor as mot

PACK = dict(V=48, Ah=90, rating=1.0, derate=0.8, burst=1.5, escEff=0.95)
RACE = dict(miles=2, reserve=1.3, usable=0.8)
V4 = hull.table("v4")
V6 = hull.table("v6")


def design(name, D, pitch, KT, lb=160, drive=None):
    return dict(motor=mot(name), prop=dict(D=D, pitch=pitch, KT=KT, eta=0.7), nMotors=2, pack=PACK, boat=dict(lb=lb), race=RACE, drive=drive)


@pytest.mark.parametrize("name, D, pitch, KT, mph, hump_steady, hump_burst", [
    # hump.ipynb: 2 x 56123-V1 12Y, 3.28 x 5.5, K_T 0.099 -> steady top 32.0-32.5 mph (the notebook reads 32.5 off a 0.5 mph grid), hump +16.5 / +47.7
    ("SSS 56123-V1 12Y", 3.28, 5.5, 0.099, 32.25, 16.5, 47.7),
    # prop grid for 56154-V2 12Y (consistent model): 3.5 x 6.3 -> 31.4, 3.0 x 6.0 -> 32.2, 4.0 x 8.0 -> 30.7
    ("SSS 56154-V2 12Y", 3.5, 6.3, 0.127, 31.4, None, None),
    ("SSS 56154-V2 12Y", 3.0, 6.0, 0.127, 32.2, None, None),
    ("SSS 56154-V2 12Y", 4.0, 8.0, 0.127, 30.7, None, None),
])
def test_matches_the_notebooks_on_the_v4_hull_at_160_lb(name, D, pitch, KT, mph, hump_steady, hump_burst):
    r = motor.evaluate(design(name, D, pitch, KT), V4)
    assert abs(r["top"]["mph"] - mph) <= 0.3
    if hump_steady is not None:
        assert abs(r["humpMarginSteady"] - hump_steady) <= 0.3
        assert abs(r["humpMarginBurst"] - hump_burst) <= 0.3


def test_operating_point_closed_form_equals_the_torque_balance():
    """The closed form must sit where motor torque equals prop torque, on both sides of the current cap and the K_Q floor."""
    m = mot("SSS 56154-V2 12Y")
    prop = dict(D=3.5, pitch=6.3, KT=0.127, eta=0.7)
    J0, KT0, KQ0 = motor.prop_curves(prop)
    Dm = prop["D"] * motor.M_PER_IN
    for v_mph, V in [(0, 48), (10, 20), (25, 40), (40, 48), (30, 6), (0, 48), (2, 48)]:
        op = motor.operating_point(m, prop, v_mph, V)
        n = op["rpm"] / 60
        J = v_mph * motor.MPS_PER_MPH / max(n * Dm, 1e-6)
        prop_q = KQ0 * max(1 - J / (1.1 * J0), 0.02) * motor.RHO * n * n * Dm ** 5
        assert abs(op["torque"] - prop_q) < 1e-6 * max(1, prop_q), (v_mph, V)
        assert m["I0"] <= op["I"] <= m["Imax"] + 1e-9
    # at 0 mph and full volts a 3.5" prop pins the 56154 at its 133 A limit
    assert motor.operating_point(m, prop, 0, 48)["I"] == pytest.approx(133)


def test_drive_loss_and_appendage_drag_take_speed_off_the_top():
    none = motor.evaluate(design("SSS 56154-V2 12Y", 3.5, 6.3, 0.127), V4)["top"]["mph"]
    eff92 = motor.evaluate(design("SSS 56154-V2 12Y", 3.5, 6.3, 0.127, drive=dict(eff=0.92, appendageLbf=0)), V4)
    app5 = motor.evaluate(design("SSS 56154-V2 12Y", 3.5, 6.3, 0.127, drive=dict(eff=0.92, appendageLbf=5)), V4)
    assert abs(none - 31.4) <= 0.3
    assert abs(eff92["top"]["mph"] - 30.0) <= 0.3
    assert abs(app5["top"]["mph"] - 27.8) <= 0.3
    assert app5["appendage"] == pytest.approx(5 * (app5["top"]["mph"] / 30) ** 2)
    assert app5["humpMarginSteady"] < eff92["humpMarginSteady"] < 19.4


def test_the_binding_limit_is_reported():
    base = design("SSS 56154-V2 12Y", 3.5, 6.3, 0.127)
    r1 = motor.evaluate(base, V4)
    assert r1["op"]["limit"] == "pack"
    assert all(p["steadyLimit"] in motor.LIMITS for p in r1["curve"])
    r2 = motor.evaluate({**base, "pack": {**PACK, "Ah": 900}}, V4)
    assert r2["op"]["limit"] != "pack"


def test_motor_power_curve_at_48_v():
    """Knee at Kv (V - Imax R); the pack budget is flat below its corner."""
    c = motor.motor_curve(mot("SSS 56154-V2 12Y"), PACK, 2, 72, 135)
    assert c["kneeRpm"] == pytest.approx(165 * (48 - 133 * 0.0712))      # 6358 rpm
    assert c["kneeW"] / 1000 == pytest.approx(5.08, abs=0.02)           # 7.63 N·m at 6358 rpm
    assert c["kneeNm"] == pytest.approx(7.63, abs=0.01)
    at = lambda rpm: min(c["pts"], key=lambda p: abs(p["rpm"] - rpm))
    assert at(3000)["steadyW"] < at(5000)["steadyW"] * 1.02 and 1400 < at(5000)["steadyW"] < 1650   # ~1.5 kW per motor, nearly flat
    assert at(3000)["steadyW"] < at(3000)["fullW"]
    assert 7000 < c["steadyCornerRpm"] < c["noLoadRpm"]
    assert at(c["noLoadRpm"])["fullW"] < 1e-6


def test_the_default_design_is_180_lb_on_the_v6_hull():
    """The site's defaults: 2 x 56154-V2 12Y, 3.5 x 6.3, 72 A steady, 180 lb, v6, 92% drive + 3 lbf appendages."""
    assert defaults.DEFAULTS["lb"] == 180 and defaults.DEFAULTS["hull"] == "v6"
    assert "180" in V6 and "180" in V4
    d, r = defaults.motor_design(), defaults.motor_result()
    assert d["boat"]["lb"] == 180 and d["motor"]["name"] == "SSS 56154-V2 12Y"
    assert 24 < r["top"]["mph"] < 30
    assert r["op"]["limit"] == "pack" and abs(r["op"]["packAmps"] - 72) < 0.1
    # 180 lb needs more thrust and goes slower than 160 lb on the same hull
    r160 = motor.evaluate({**d, "boat": dict(lb=160)}, V6)
    assert r160["top"]["mph"] > r["top"]["mph"] and r160["humpMarginSteady"] > r["humpMarginSteady"]
    # the v6 hump is easier than v4's
    assert r["humpMarginSteady"] > motor.evaluate(d, V4)["humpMarginSteady"]


def test_ranking_the_catalog_is_sane_and_quick():
    t0 = time.time()
    d = motor.design_from_inputs(defaults.motor_inputs())
    ranked = motor.rank_catalog(d, d["hullTable"])
    assert len(ranked) > 100
    assert 25 < ranked[0]["mph"] < 35
    assert all(a["mph"] >= b["mph"] for a, b in zip(ranked, ranked[1:]))
    assert time.time() - t0 < 10


def test_page_functions_round_trip_as_json():
    for name in api.FUNCTIONS:
        args = {"shaft.page": dict(v=api.site_data()["shaft"]["defaults"], unit="in"), "cooling.page": dict(v=api.site_data()["cooling"]["defaults"]),
                "hull.page": dict(v=dict(version="v6", lb=180))}.get(name, defaults.motor_inputs())
        out = json.loads(api.call_json(name, json.dumps(args), lambda frac: None))
        assert out["valid"], name
    # a blank input is reported, not raised
    assert motor.page(dict(v={**defaults.DEFAULTS, "D": ""}, motorIdx="0"))["valid"] is False
    assert len(MOTORS) == 263 and json.loads(json.dumps(api.site_data()))["motor"]["defaults"]["lb"] == 180
