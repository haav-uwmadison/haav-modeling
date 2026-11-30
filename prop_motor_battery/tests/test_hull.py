"""haav.hull: the tables and their interpolation."""
import pytest

from haav import hull


def test_both_hulls_have_a_180_lb_table_and_the_rows_are_sane():
    for key in ("v4", "v6"):
        t = hull.table(key)
        assert hull.weights(t) == [80, 100, 125, 153.595, 160, 180, 200]
        for lb, rows in t.items():
            assert [r[0] for r in rows] == list(range(5, 51)), (key, lb)
            assert all(r[2] >= r[1] > 0 for r in rows), "required thrust along the shaft line is above the resistance"
    assert hull.HULL["study"]["baseline"] and len(hull.HULL["cfd"]["rows"]) > 20 and len(hull.HULL["hydrostatics"]["components"]) == 7


def test_interpolation_in_speed_and_weight():
    t = hull.table("v6")
    assert hull.thrust_required_lbf(t, 180, 30) == pytest.approx(t["180"][25][2] / hull.N_PER_LBF)
    mid = hull.thrust_required_lbf(t, 170, 30)
    assert min(hull.thrust_required_lbf(t, 160, 30), hull.thrust_required_lbf(t, 180, 30)) < mid < max(hull.thrust_required_lbf(t, 160, 30), hull.thrust_required_lbf(t, 180, 30))
    assert hull.thrust_required_lbf(t, 180, 2.5) == pytest.approx(0.5 * t["180"][0][2] / hull.N_PER_LBF), "ramped from zero below 5 mph"
    assert hull.thrust_required_lbf(t, 50, 30) == hull.thrust_required_lbf(t, 80, 30), "clamped at the lightest table"
    assert hull.trim_deg(t, 180, 30) == pytest.approx(t["180"][25][3])
    assert hull.trim_deg(t, 180, 1) == t["180"][0][3]


def test_the_page():
    p = hull.page(dict(v=dict(version="v6", lb=180)))
    assert p["valid"] and len(p["curve"]) == 91 and p["curve"][60]["v"] == 30 and len(p["trim"]) == 81
    assert hull.page(dict(v=dict(version="nope", lb="")))["valid"] is False
