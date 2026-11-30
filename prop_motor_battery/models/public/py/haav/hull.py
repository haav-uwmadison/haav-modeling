"""The hulls by the numbers: Savitsky tables at fixed weights (data/hull.json), interpolated in speed and weight.

hull.json is built by ../build_hull.py from the engine in hull/hydrodynamics-savitsky. Each table row is
[mph, resistance N, required thrust N along the shaft line, trim deg], 5 to 50 mph.
"""
import json
import pathlib

HULL = json.load(open(pathlib.Path(__file__).parent / "data" / "hull.json"))
N_PER_LBF = 4.4482
DEFAULT_VERSION = "v6"


def table(version=DEFAULT_VERSION):
    """The weight -> rows table of one hull version."""
    return HULL["versions"][version]["weights"]


def weights(tbl):
    return sorted(float(w) for w in tbl)


def table_at(tbl, lb):
    """Which two weight tables bracket lb, and how far between them (0 = the lower one)."""
    ws = weights(tbl)
    if lb <= ws[0]:
        return ws[0], ws[0], 0.0
    if lb >= ws[-1]:
        return ws[-1], ws[-1], 0.0
    for a, b in zip(ws, ws[1:]):
        if lb == a:
            return a, a, 0.0
        if a < lb < b:
            return a, b, (lb - a) / (b - a)
    return ws[-1], ws[-1], 0.0


def _key(tbl, w):
    for k in tbl:
        if float(k) == w:
            return k
    raise KeyError(w)


def interp(xs, ys, x):
    if x <= xs[0]:
        return ys[0]
    if x >= xs[-1]:
        return ys[-1]
    i = 0
    while xs[i + 1] < x:
        i += 1
    t = (x - xs[i]) / (xs[i + 1] - xs[i])
    return ys[i] + t * (ys[i + 1] - ys[i])


def hull_value(tbl, lb, v_mph, col):
    """Column col (1 resistance N, 2 required thrust N) at a weight and speed. Below 5 mph the table is ramped from zero: no model there."""
    lo, hi, f = table_at(tbl, lb)

    def one(w):
        t = tbl[_key(tbl, w)]
        return interp([0.0] + [p[0] for p in t], [0.0] + [p[col] for p in t], v_mph)

    return one(lo) if f == 0 else (1 - f) * one(lo) + f * one(hi)


def thrust_required_lbf(tbl, lb, v_mph):
    return hull_value(tbl, lb, v_mph, 2) / N_PER_LBF


def resistance_lbf(tbl, lb, v_mph):
    return hull_value(tbl, lb, v_mph, 1) / N_PER_LBF


def trim_deg(tbl, lb, v_mph):
    """Running trim, interpolated inside the table (held at the 5 mph value below it)."""
    lo, hi, f = table_at(tbl, lb)

    def one(w):
        t = tbl[_key(tbl, w)]
        return interp([p[0] for p in t], [p[3] for p in t], v_mph)

    return one(lo) if f == 0 else (1 - f) * one(lo) + f * one(hi)


def curves(tbl, lb):
    """Resistance and required thrust, lbf, every 0.5 mph from 0 to 45."""
    return [dict(v=v / 2, res=resistance_lbf(tbl, lb, v / 2), need=thrust_required_lbf(tbl, lb, v / 2)) for v in range(0, 91)]


def at_weight(version, lb):
    """The numbers the /hull page headlines at 25 mph and over the hump, and the arithmetic behind them."""
    ver = HULL["versions"][version]
    tbl = ver["weights"]
    need25, res25, trim25 = thrust_required_lbf(tbl, lb, 25), resistance_lbf(tbl, lb, 25), trim_deg(tbl, lb, 25)
    hump = max(thrust_required_lbf(tbl, lb, s) for s in range(5, 16))
    lo, hi, t = table_at(tbl, lb)
    row = lambda w: next(q for q in tbl[_key(tbl, w)] if q[0] == 25)
    a, b = row(lo), row(hi)
    g = lambda x: f"{x:g}"

    def interp_text(col, name):
        if lo == hi:
            return f"{name} = table({g(lo)} lb) at 25 mph = {a[col]}"
        return (f"{name} = table({g(lo)} lb) + (table({g(hi)} lb) − table({g(lo)} lb)) × ({g(lb)} − {g(lo)}) / ({g(hi)} − {g(lo)})\n"
                f"   = {a[col]} + ({b[col]} − {a[col]}) × {t:.3f} = {a[col] + (b[col] - a[col]) * t:.2f}")

    hy = HULL["hydrostatics"]
    src = f"tables: {ver['inputs']} run through hull/hydrodynamics-savitsky at {'/'.join(g(w) for w in weights(tbl))} lb, 5–50 mph, CG held at the baseline"
    hyd = f"read from {hy['folder']}/hydrostatics.csv (NavalToolbox 0.9.3), not computed here"
    geo = "measured from the v6 STEP by measure_geometry.py (geometry-review.json); user-confirmed"
    calc = {
        "thrust at 25": f"{interp_text(2, 'thrust N')} N / 4.448 = {need25:.1f} lbf\n{src}",
        "resistance at 25 mph": f"{interp_text(1, 'resistance N')} N / 4.448 = {res25:.1f} lbf\n{src}",
        "thrust required at 25 mph": f"{interp_text(2, 'thrust N')} N / 4.448 = {need25:.1f} lbf\nthrust_n is the engine's thrust along the {ver['dims']['thrust_angle_deg']}° shaft line that balances resistance and trim",
        "running trim at 25 mph": f"{interp_text(3, 'trim °')}°",
        "hump, peak thrust 5–15 mph": f"max of the interpolated thrust column at 5, 6 … 15 mph = {hump:.1f} lbf",
        "baseline CG": "mass-weighted from the loading table; the weight slider scales mass only",
        "length": geo, "chine beam at transom": geo, "deadrise": geo, "thrust line": "v4's thrust-line point reused; angle user-confirmed", "overall width": geo, "height": geo, "reverse chines": geo,
        "loading": f"sum of the component table = {hy['mass_lb']:.3f} lb", "draft, midship": hyd, "static trim": hyd, "minimum freeboard": hyd, "waterline length": hyd, "transverse GM": hyd,
        "CG": "Σ(m × position) / Σm over the component table",
    }
    return dict(res25=res25, need25=need25, trim25=trim25, hump=hump), calc


def page(inputs):
    """What the /hull page computes: the curves, trim and headline numbers at the chosen hull version and weight."""
    v = inputs.get("v", {})
    version = v.get("version") if v.get("version") in HULL["versions"] else DEFAULT_VERSION
    try:
        lb = float(v.get("lb", 180))
    except (TypeError, ValueError):
        lb = float("nan")
    if not lb > 0:
        return dict(valid=False, version=version)
    tbl = table(version)
    trim = [[s / 2, trim_deg(tbl, lb, s / 2)] for s in range(10, 91)]
    at, calc = at_weight(version, lb)
    return dict(valid=True, version=version, lb=lb, curve=curves(tbl, lb), trim=trim, at=at, calc=calc)
