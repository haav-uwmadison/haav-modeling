"""Hand-checked numbers for haav.shaft."""
import pytest

from haav import shaft

SS316 = shaft.MATERIALS["316 stainless"]
D = 6.35e-3   # 1/4"


def test_torsion_3_9_nm_on_a_quarter_inch_shaft_is_77_6_mpa():
    t = shaft.torsion(3.9, D, SS316)
    assert t["tauMPa"] == pytest.approx(77.6, abs=0.5)
    assert t["allowFatigue"] == pytest.approx(137.5, abs=0.1)
    assert t["sfFatigue"] == pytest.approx(1.77, abs=0.02)
    assert shaft.torque_capacity_nm(D, SS316, 1) == pytest.approx(6.9, abs=0.1)


def test_twist_2_2_nm_over_700_mm_is_about_7_degrees():
    assert shaft.twist_deg(2.2, D, 0.7, SS316) == pytest.approx(7.2, abs=0.3)


def test_whirl_quarter_inch_316_on_200_mm_is_near_18400_rpm():
    assert shaft.critical_rpm(D, 0.2, SS316)["rpm"] == pytest.approx(18400, abs=300)
    assert shaft.critical_rpm(D, 0.35, SS316)["rpm"] == pytest.approx(6000, abs=300)
    with_prop = shaft.critical_rpm(D, 0.2, SS316, 0.04, 0.025)["rpm"]
    assert 17000 < with_prop < 18400, "a prop on a short overhang barely moves it"
    assert shaft.max_span_m(D, 9000, SS316) * 1000 == pytest.approx(239, abs=5)


def test_geometry_40_up_700_run_60_down_is_an_8_degree_shaft():
    g = shaft.shaft_line(0.04, 0.7, 0.06)
    assert g["angleDeg"] == pytest.approx(8.13, abs=0.05)
    assert g["lengthM"] == pytest.approx(0.707, abs=0.001)
    assert g["exitFromMotorM"] == pytest.approx(0.28, abs=0.001)
    assert shaft.thrust_factor_vs(g["angleDeg"]) == pytest.approx(0.976, abs=0.002)


def test_the_page_on_its_defaults():
    v = shaft.defaults()
    assert v["tSteady"] > 2 and v["tHump"] > v["tSteady"] and v["tLimit"] == pytest.approx(7.63, abs=0.01)
    p = shaft.page(dict(v=v, unit="mm"))
    assert p["valid"]
    r = p["r"]
    assert abs(r["gap"] - v["spanMm"]) < 10, "the default span is the gap the default geometry gives"
    assert r["whirlRatio"] < shaft.WHIRL_MARGIN
    assert r["mphNone"] > r["mphRigid"] == r["mphThis"] > r["mphFlex"]
    assert set(p["calc"]) >= {"shaft angle", "critical with the prop", "tube end to strut bushing"}
    assert shaft.page(dict(v={**v, "rpmMax": 0}, unit="in"))["r"]["maxSpanMm"] is None
    assert shaft.page(dict(v={**v, "dMm": ""}, unit="mm"))["valid"] is False
