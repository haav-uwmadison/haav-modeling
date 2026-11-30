"""Hand-checked numbers for haav.cooling."""
import pytest

from haav import cooling
from haav.cooling import CP_W, RHO_W

M = dict(Kv=165, R=0.0712, I0=1.2)
TUBE = dict(dM=0.006, lenM=2.5, K=10)


def test_heat_42_a_at_5893_rpm():
    """With the winding 25% hotter: 157 W copper + 43 W iron; the ESC adds 86 W."""
    l = cooling.motor_loss(M, 42, 5893, 1.25)
    assert l["Pcu"] == pytest.approx(42 * 42 * 0.0712 * 1.25, abs=0.01)
    assert l["Pfe"] == pytest.approx((5893 / 165) * 1.2, abs=0.01)
    assert l["P"] == pytest.approx(199.9, abs=0.1)
    assert cooling.esc_loss(38.7, 42, 0.95) == pytest.approx(38.7 * 42 * (1 / 0.95 - 1), abs=0.01)


def test_loop_0_82_lpm_carries_571_w_at_a_10_k_rise():
    Q = cooling.flow_for_rise(571, 10)
    assert Q * 60000 == pytest.approx(571 / (RHO_W * CP_W * 10) * 60000, abs=1e-6)
    assert Q * 60000 == pytest.approx(0.82, abs=0.01)
    t = cooling.tube_loss(Q, TUBE["dM"], TUBE["lenM"], TUBE["K"])
    assert t["v"] == pytest.approx(0.484, abs=0.002)
    assert t["hM"] == pytest.approx(0.333, abs=0.005)


def test_scoop_and_pump():
    """More speed pushes more water; a 4 L/min, 3 m pump settles near 1.9 L/min in this loop."""
    u10, u28 = 10 * 0.44704, 28.3 * 0.44704
    assert cooling.scoop_head(u28, 0.7, 0.1) == pytest.approx(0.7 * u28 * u28 / (2 * 9.81) - 0.1)
    assert cooling.scoop_flow(u28, 0.7, 0.1, TUBE) > 3 * cooling.scoop_flow(u10, 0.7, 0.1, TUBE)
    assert cooling.scoop_flow(0, 0.7, 0.1, TUBE) == 0
    p = cooling.pump_point(4 / 60000, 3, TUBE)
    assert p["Q"] * 60000 == pytest.approx(1.9, abs=0.05)
    assert cooling.tube_loss(p["Q"], TUBE["dM"], TUBE["lenM"], TUBE["K"])["hM"] == pytest.approx(p["hM"], abs=1e-6)


def test_temperatures_in_series_and_through_the_race():
    parts = [dict(P=85.5, Phump=126, C=225, R=0.35), dict(P=85.5, Phump=126, C=225, R=0.35), dict(P=200, Phump=600, C=819, R=0.2), dict(P=200, Phump=600, C=819, R=0.2)]
    Q = 0.82 / 60000
    ss = cooling.branch_steady(parts, Q, 20)
    assert ss[1]["tEnter"] > ss[0]["tEnter"] and ss[3]["tEnter"] > ss[2]["tEnter"], "the water warms past each part"
    assert ss[0]["T"] == pytest.approx(20 + 85.5 * (0.35 + 1 / (2 * RHO_W * Q * CP_W)))
    race = cooling.run_race(parts, 1.2 / 60000, 3.7 / 60000, 20, 15, 252)
    for i in range(4):
        assert race["peak"][i] < ss[i]["T"] + 1, "the run never beats the steady state at the lower flow"
        assert race["end"]["Ta"][i] > race["end"]["T"][i], "water helps"
    assert race["end"]["Ta"][2] == pytest.approx(20 + (600 * 15 + 200 * 237) / 819, abs=1.5)   # adiabatic: ∫P dt / C


def test_loop_of_segments():
    """Two 3 mm ESC passages cost far more than the 6 mm tube around them, and the total is the sum."""
    Q = 1.5 / 60000
    segs = [TUBE, dict(dM=0.003, lenM=0.25, K=2), dict(dM=0.003, lenM=0.25, K=2)]
    l = cooling.loop_loss(Q, segs)
    assert l["hM"] == pytest.approx(sum(p["hM"] for p in l["parts"]))
    assert l["parts"][1]["hM"] > l["parts"][0]["hM"]
    u = 28 * 0.44704
    assert cooling.scoop_flow(u, 0.7, 0.1, segs) < cooling.scoop_flow(u, 0.7, 0.1, TUBE)
    assert cooling.scoop_flow(u, 0.7, 0.1, lambda Q: cooling.loop_loss(Q, segs)["hM"]) == pytest.approx(cooling.scoop_flow(u, 0.7, 0.1, segs), abs=1e-12)


def test_the_page_on_its_defaults():
    v = cooling.defaults()
    assert v["escChanMm"] == 3 and v["iSteady"] > 30
    p = cooling.page(dict(v=v))
    assert p["valid"]
    r = p["r"]
    assert 500 < r["totalS"] < 700 and r["totalH"] > 2 * r["totalS"]
    assert r["motorPeak"] < v["tMotorMax"] and r["escPeak"] < v["tEscMax"]
    assert r["Qrun"] >= r["pump"]["Q"] and len(r["scoopCurve"]) == 46 and "lossAt" not in r
    assert cooling.page(dict(v={**v, "loop": "parallel"}))["r"]["iMotor"] == 1
    assert cooling.page(dict(v={**v, "tubeMm": 0}))["valid"] is False
