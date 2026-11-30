"""The propulsion model: pack -> ESC -> motor -> prop (advance ratio) -> hull. What the /motor page shows.

Grew out of willmarley.ipynb section 8.8 and hump.ipynb. Pure functions on plain dicts. Keys are the ones the
site uses (camelCase) so the same dicts cross to the browser unchanged.

design = {
  motor: {Kv, R, I0, Imax, maxRpm, Vmax, ...catalog row}, nMotors,
  prop:  {D in, pitch in, KT at the design point, eta at the design point},
  pack:  {V, Ah, rating C, derate, burst C, escEff},
  boat:  {lb}, race: {miles, reserve, usable}, drive: {eff, appendageLbf},
}
"""
import math

from . import hull as _hull
from .catalog import MOTORS

RHO = 999.0           # water, kg/m^3
M_PER_IN = 0.0254
N_PER_LBF = 4.4482
MPS_PER_MPH = 0.44704
PITCH_UNITS = 1056    # in/min per mph
SLIP_DESIGN = 0.8     # the prop's design point: 80% of pitch speed
APPENDAGE_REF_MPH = 30  # appendage drag is given at this speed and scales with v^2
NO_DRIVE = {"eff": 1.0, "appendageLbf": 0.0}

# what each limit means, for the page
LIMITS = {
    "pack": {"label": "pack steady amps", "short": "pack amps", "color": "#0071e3"},
    "motor": {"label": "motor current limit", "short": "motor amps", "color": "#ff3b30"},
    "rpm": {"label": "motor max rpm", "short": "rpm", "color": "#af52de"},
    "volts": {"label": "full pack volts", "short": "volts", "color": "#34c759"},
}
CLOSE = 0.85   # a limit using more than this of its headroom is "close"


# ---- drive: flex cable + stuffing tube + strut bushings lose shaft power; strut, stub shaft and rudder add drag ----

def appendage_lbf(drive, v_mph):
    return (drive or NO_DRIVE).get("appendageLbf", 0.0) * (v_mph / APPENDAGE_REF_MPH) ** 2


def prop_with_drive(prop, drive):
    return {**prop, "eta": prop["eta"] * (drive or NO_DRIVE).get("eff", 1.0)}


def thrust_required_lbf(tbl, lb, v_mph, drive=NO_DRIVE):
    return _hull.thrust_required_lbf(tbl, lb, v_mph) + appendage_lbf(drive, v_mph)


def resistance_lbf(tbl, lb, v_mph, drive=NO_DRIVE):
    return _hull.resistance_lbf(tbl, lb, v_mph) + appendage_lbf(drive, v_mph)


# ---- prop: linear K_T(J), K_Q(J) set so the design point has the chosen efficiency ----

def prop_curves(prop):
    """J0 (thrust -> 0 at pitch speed), K_T0 and K_Q0 (the zero-advance intercepts)."""
    J0 = prop["pitch"] / prop["D"]
    Jd = SLIP_DESIGN * J0
    KT0 = prop["KT"] / (1 - Jd / J0)
    KQd = Jd * prop["KT"] / (2 * math.pi * prop["eta"])
    KQ0 = KQd / (1 - Jd / (1.1 * J0))
    return J0, KT0, KQ0


# ---- one motor at ESC volts V and boat speed v: where motor torque meets prop torque ----

def operating_point(m, prop, v_mph, V):
    """rpm, amps, thrust and power of one motor at ESC volts V and boat speed v_mph.

    Motor torque Kt (I - I0) with I = (V - rpm/Kv)/R capped at Imax falls with rpm; prop torque
    K_Q(J) rho n^2 D^5 with K_Q = K_Q0 (1 - J/(1.1 J0)), floored at 2% of K_Q0, rises with it. Both are
    quadratics in n (rev/s), so the crossing is solved in closed form, one case per side of the current
    cap and the K_Q floor.
    """
    Kv, R, I0, Imax = m["Kv"], m["R"], m["I0"], m["Imax"]
    Kt = 60 / (2 * math.pi * Kv)
    Dm = prop["D"] * M_PER_IN
    J0, KT0, KQ0 = prop_curves(prop)
    v = v_mph * MPS_PER_MPH
    a = KQ0 * RHO * Dm ** 5                 # prop torque = a (n^2 - c n), or 0.02 a n^2 below the floor
    c = v / (1.1 * J0 * Dm)
    n_floor = c / 0.98                      # below this n the K_Q floor applies
    A = Kt * (V / R - I0)                   # motor torque = A - B n while I < Imax
    B = Kt * 60 / (Kv * R)
    Qmax = Kt * (Imax - I0)                 # and Qmax above the cap, i.e. for n < n_knee
    n_knee = Kv * (V - Imax * R) / 60
    n = 0.0
    if A > 0 and Qmax > 0:
        k = B - a * c
        n1 = (-k + math.sqrt(k * k + 4 * a * A)) / (2 * a)                 # linear motor, unfloored prop
        if n1 >= n_knee and n1 >= n_floor:
            n = n1
        else:
            n2 = (a * c + math.sqrt(a * a * c * c + 4 * a * Qmax)) / (2 * a)  # capped motor, unfloored prop
            if n2 < n_knee and n2 >= n_floor:
                n = n2
            else:
                n3 = (-B + math.sqrt(B * B + 0.08 * a * A)) / (0.04 * a)      # linear motor, floored prop
                if n3 >= n_knee and n3 < n_floor:
                    n = n3
                else:
                    n4 = math.sqrt(Qmax / (0.02 * a))                         # capped motor, floored prop
                    n = n4 if (n4 < n_knee and n4 < n_floor) else max(n1, 0.0)
    rpm = n * 60
    I = max(min((V - rpm / Kv) / R, Imax), I0)
    J = v / max(n * Dm, 1e-6)
    KT = KT0 * max(1 - J / J0, 0.0)
    thrustN = KT * RHO * n * n * Dm ** 4
    torque = Kt * (I - I0)
    shaftW = torque * rpm * 2 * math.pi / 60
    return dict(rpm=rpm, I=I, V=V, thrustN=thrustN, J=J, torque=torque, shaftW=shaftW, elecW=V * I, eff=shaftW / max(V * I, 1e-9))


# ---- the motor's own power curve at pack volts: what the winding can do, and what the pack lets through ----

def motor_curve(m, pack, n_motors, pack_a, burst_a, points=120):
    """Full volts: I = (V - rpm/Kv)/R capped at Imax, so shaft power climbs at constant torque to the knee at
    rpm = Kv (V - Imax R), then falls to zero at no-load rpm = Kv V. Under a pack limit the ESC lowers the volts
    instead: each motor gets W = packA V escEff / nMotors electrical, and R I^2 + (rpm/Kv) I = W."""
    V = min(pack["V"], m.get("Vmax") or pack["V"])
    Kt = 60 / (2 * math.pi * m["Kv"])
    no_load = m["Kv"] * V
    knee = m["Kv"] * (V - m["Imax"] * m["R"])

    def shaft_w(rpm, I):
        return Kt * max(I - m["I0"], 0.0) * rpm * 2 * math.pi / 60

    def full_i(rpm):
        return min((V - rpm / m["Kv"]) / m["R"], m["Imax"])

    def budget_i(rpm, A):
        W = A * V * pack["escEff"] / n_motors
        b = rpm / m["Kv"]
        return min((-b + math.sqrt(b * b + 4 * m["R"] * W)) / (2 * m["R"]), full_i(rpm), m["Imax"])

    pts = []
    rpm = 0.0
    step = no_load / points
    while rpm <= no_load:
        pts.append(dict(rpm=rpm, fullW=shaft_w(rpm, full_i(rpm)), steadyW=shaft_w(rpm, budget_i(rpm, pack_a)), burstW=shaft_w(rpm, budget_i(rpm, burst_a))))
        rpm += step
    corner = m["Kv"] * (V - (pack_a * pack["escEff"] / n_motors) * m["R"])  # at full volts the budget is packA escEff / nMotors amps
    return dict(V=V, Kt=Kt, noLoadRpm=no_load, kneeRpm=knee, kneeW=shaft_w(knee, m["Imax"]), kneeNm=Kt * (m["Imax"] - m["I0"]),
                steadyCornerRpm=corner, steadyW=shaft_w(corner, budget_i(corner, pack_a)), pts=pts)


# ---- the most thrust the drive can make at a speed, within pack and motor limits ----

def max_thrust(m, prop, n_motors, v_mph, pack_limit_a, pack, iters=20):
    """Raise the ESC voltage until the pack limit or the motor's max rpm stops it; report which wall it hit."""
    vcap = min(pack["V"], m.get("Vmax") or pack["V"])

    def pack_amps(V):
        op = operating_point(m, prop, v_mph, V)
        return n_motors * V * op["I"] / (pack["escEff"] * pack["V"]), op

    def ok(a, op):
        return a <= pack_limit_a and op["rpm"] <= m["maxRpm"]

    lo, hi = 4.0, vcap
    a, op = pack_amps(hi)
    if not ok(a, op):
        for _ in range(iters):
            mid = (lo + hi) / 2
            am, opm = pack_amps(mid)
            if ok(am, opm):
                lo = mid
            else:
                hi = mid
        a, op = pack_amps(lo)
    limit = ("pack" if a >= pack_limit_a * 0.999 else "rpm" if op["rpm"] >= m["maxRpm"] * 0.999
             else "motor" if op["I"] >= m["Imax"] * 0.999 else "volts")
    use = dict(pack=a / pack_limit_a, motor=op["I"] / m["Imax"], rpm=op["rpm"] / m["maxRpm"], volts=op["V"] / vcap)
    return dict(op, packAmps=a, thrustLbf=n_motors * op["thrustN"] / N_PER_LBF, nMotors=n_motors, limit=limit, use=use)


# ---- top speed: where thrust at the steady limit meets the hull's required thrust ----

def top_speed(m, prop, n_motors, pack_limit_a, pack, tbl, lb, drive=NO_DRIVE, iters=16):
    prop_d = prop_with_drive(prop, drive)

    def margin(v):
        return max_thrust(m, prop_d, n_motors, v, pack_limit_a, pack)["thrustLbf"] - thrust_required_lbf(tbl, lb, v, drive)

    v_max = 50.0
    if margin(v_max) > 0:
        return dict(mph=v_max, beyondTable=True)
    lo, hi = 5.0, v_max
    if margin(lo) <= 0:
        return dict(mph=0.0, beyondTable=False)
    for _ in range(iters):
        mid = (lo + hi) / 2
        if margin(mid) > 0:
            lo = mid
        else:
            hi = mid
    return dict(mph=lo, beyondTable=False)


# ---- everything the page shows for one design ----

def steady_amps(pack):
    return pack["rating"] * pack["Ah"] * pack["derate"]


def evaluate(design, tbl):
    """Top speed, the operating point there, the thrust curves and the hump margins of one design on one hull table."""
    m, prop, n, pack, boat, race = design["motor"], design["prop"], design["nMotors"], design["pack"], design["boat"], design["race"]
    drive = design.get("drive") or NO_DRIVE
    prop_d = prop_with_drive(prop, drive)
    steady_a = steady_amps(pack)
    burst_a = pack["burst"] * pack["Ah"]
    lb = boat["lb"]
    top = top_speed(m, prop, n, steady_a, pack, tbl, lb, drive)
    op = max_thrust(m, prop_d, n, top["mph"], steady_a, pack)
    need = thrust_required_lbf(tbl, lb, top["mph"], drive)
    curve = []
    for k in range(0, 91):
        v = k / 2
        st = max_thrust(m, prop_d, n, v, steady_a, pack)
        bu = max_thrust(m, prop_d, n, v, burst_a, pack)
        curve.append(dict(v=v, need=thrust_required_lbf(tbl, lb, v, drive), res=resistance_lbf(tbl, lb, v, drive),
                          steady=st["thrustLbf"], burst=bu["thrustLbf"], steadyLimit=st["limit"], burstLimit=bu["limit"], steadyUse=st["use"]))
    hump = [p for p in curve if 5 <= p["v"] <= 15]
    hump_need = max(p["need"] for p in hump)
    hump_steady = min(p["steady"] - p["need"] for p in hump)
    hump_burst = min(p["burst"] - p["need"] for p in hump)
    pitch_from_speed = top["mph"] * PITCH_UNITS / (op["rpm"] * SLIP_DESIGN) if op["rpm"] > 0 else 0.0
    race_h = race["miles"] / max(top["mph"], 1)
    ah_race = op["packAmps"] * race_h * race["reserve"] / race["usable"]
    vcap = min(pack["V"], m.get("Vmax") or pack["V"])
    warnings = []
    if top["mph"] == 0:
        warnings.append("The props can't reach the hull's required thrust at any speed above 5 mph.")
    if top["beyondTable"]:
        warnings.append("Top speed is beyond the 50 mph hull table; the number shown is capped.")
    if op["I"] >= m["Imax"] * 0.999:
        warnings.append(f"Motor at its {m['Imax']:g} A current limit.")
    if op["packAmps"] >= steady_a * 0.999:
        warnings.append(f"Pack at its {steady_a:.0f} A steady limit ({pack['rating']:g}C × {pack['Ah']:g} Ah × {pack['derate']:g}).")
    if op["rpm"] >= m["maxRpm"] * 0.999:
        warnings.append(f"Motor at its {m['maxRpm']:g} rpm limit.")
    if m.get("Pcont") and op["elecW"] > m["Pcont"]:
        warnings.append(f"Motor over its {m['Pcont']:g} W continuous rating.")
    if op["V"] >= vcap * 0.999:
        warnings.append("Motor at full pack voltage: the ESC has nothing left to give.")
    if hump_burst < 0:
        warnings.append("Props can't clear the hump even at the burst limit (as far as this model can tell).")
    if ah_race > pack["Ah"]:
        warnings.append(f"The race needs {ah_race:.0f} Ah with reserve; the pack is {pack['Ah']:g} Ah.")
    if prop["pitch"] / prop["D"] < 0.8 or prop["pitch"] / prop["D"] > 2.2:
        warnings.append("Pitch/diameter outside 0.8–2.2: an unusual prop.")
    if m.get("flag"):
        warnings.append(f"Catalog note: {m['flag']}")
    return dict(
        top=top, op=op, need=need, resistance=resistance_lbf(tbl, lb, top["mph"], drive), appendage=appendage_lbf(drive, top["mph"]), drive=drive,
        curve=curve, humpNeed=hump_need, humpMarginSteady=hump_steady, humpMarginBurst=hump_burst,
        steadyA=steady_a, burstA=burst_a, pitchFromSpeed=pitch_from_speed, raceMin=race_h * 60, ahRace=ah_race,
        runtimeMin=60 * race["usable"] * pack["Ah"] / max(op["packAmps"], 1e-6),
        packKw=op["packAmps"] * pack["V"] / 1000, shaftKw=n * op["shaftW"] / 1000, warnings=warnings,
    )


# ---- rank the catalog: best prop (coarse grid) for every winding ----

def rank_catalog(design, tbl, motors=MOTORS, progress=None):
    """Every winding that can take the pack voltage, at its fastest prop on a coarse grid, sorted by top speed."""
    Ds, PDs = [3.0, 3.5, 4.0, 4.5, 5.0], [1.3, 1.6, 1.9]   # pitch >= 4 in, as the notebook's pitch floor
    steady_a = steady_amps(design["pack"])
    drive = design.get("drive") or NO_DRIVE
    out = []
    for i, m in enumerate(motors):
        if m.get("Vmax") and m["Vmax"] < design["pack"]["V"] * 0.6:   # can't take even a reduced pack voltage usefully
            continue
        best = None
        for D in Ds:
            for pd in PDs:
                prop = {**design["prop"], "D": D, "pitch": D * pd}
                t = top_speed(m, prop, design["nMotors"], steady_a, design["pack"], tbl, design["boat"]["lb"], drive, iters=10)
                if t["mph"] > 0 and (best is None or t["mph"] > best["mph"]):
                    best = dict(mph=t["mph"], prop=prop)
        if best:
            op = max_thrust(m, prop_with_drive(best["prop"], drive), design["nMotors"], best["mph"], steady_a, design["pack"])
            out.append(dict(idx=i, motor=m, prop=best["prop"], mph=best["mph"], op=op))
        if progress and (i % 8 == 7 or i == len(motors) - 1):
            progress((i + 1) / len(motors))
    out.sort(key=lambda r: (-r["mph"], -r["op"]["eff"]))
    return out


# ---- the page: sweeps, the size grid, the rating curve, and the arithmetic behind each number ----

def frange(a, b, step):
    out, x, k = [], a, 0
    while x <= b + 1e-9:
        out.append(round(x, 4))
        k += 1
        x = a + k * step
    return out


def quick_prop(d, prop):
    """Top speed, steady hump margin and the operating point with one prop swapped into design d."""
    steady_a = steady_amps(d["pack"])
    drive = d.get("drive") or NO_DRIVE
    prop_d = prop_with_drive(prop, drive)
    tbl, lb = d["hullTable"], d["boat"]["lb"]
    t = top_speed(d["motor"], prop, d["nMotors"], steady_a, d["pack"], tbl, lb, drive, iters=12)
    hump = min(max_thrust(d["motor"], prop_d, d["nMotors"], v, steady_a, d["pack"])["thrustLbf"] - thrust_required_lbf(tbl, lb, v, drive) for v in range(5, 16))
    op = max_thrust(d["motor"], prop_d, d["nMotors"], t["mph"], steady_a, d["pack"]) if t["mph"] > 0 else None
    return dict(mph=t["mph"], hump=hump, rpm=op["rpm"] if op else 0.0, I=op["I"] if op else 0.0)


def prop_sweeps(d):
    """The same drive with one prop dimension moved: pitch at this diameter, diameter at this pitch/diameter."""
    pitches, diams = frange(3, 10, 0.25), frange(2.5, 5.5, 0.125)
    pd = d["prop"]["pitch"] / d["prop"]["D"]
    by_pitch = [quick_prop(d, {**d["prop"], "pitch": p}) for p in pitches]
    by_diam = [quick_prop(d, {**d["prop"], "D": D, "pitch": D * pd}) for D in diams]
    cur_p = next((p for p in pitches if abs(p - d["prop"]["pitch"]) < 0.125), d["prop"]["pitch"])
    cur_d = next((D for D in diams if abs(D - d["prop"]["D"]) < 0.0625), d["prop"]["D"])
    return dict(pitches=pitches, byPitch=by_pitch, diams=diams, byDiam=by_diam, curP=cur_p, curD=cur_d, pd=pd)


def prop_map(d):
    """Top speed over the whole pitch x diameter grid; cells that can't clear the hump carry hump < 0."""
    Ds, PDs = frange(2.5, 5.5, 0.25), frange(1.0, 2.4, 0.1)
    cells = [[quick_prop(d, {**d["prop"], "D": D, "pitch": D * pd}) for D in Ds] for pd in PDs]
    return dict(Ds=Ds, PDs=PDs, cells=cells)


def rating_curve(d):
    """Top speed against the pack's continuous rating, same motor and prop, same derate."""
    Cs = [0.5, 0.75, 1, 1.25, 1.5, 2, 2.5, 3]
    return [[C, top_speed(d["motor"], d["prop"], d["nMotors"], C * d["pack"]["Ah"] * d["pack"]["derate"], {**d["pack"], "rating": C}, d["hullTable"], d["boat"]["lb"], d.get("drive") or NO_DRIVE)["mph"]] for C in Cs]


def prop_chart(d, r):
    """The prop's own curves against advance ratio: K_T, K_Q and efficiency, the design point and where the prop runs."""
    p = d["prop"]
    J0, KT0, KQ0 = prop_curves(p)
    KT = lambda J: KT0 * max(1 - J / J0, 0.0)
    KQ = lambda J: KQ0 * max(1 - J / (1.1 * J0), 0.02)
    eta = lambda J: J * KT(J) / (2 * math.pi * KQ(J))
    Js = [J0 * k / 60 for k in range(61)]
    Jop = r["op"]["J"]
    peak = max(Js, key=eta)
    return dict(J0=J0, KT0=KT0, KQ0=KQ0, pts=[dict(J=J, KT=KT(J), KQ=KQ(J), eta=eta(J)) for J in Js], Jd=SLIP_DESIGN * J0,
                Jop=Jop, etaOp=eta(Jop), slipOp=(1 - Jop / J0) * 100, Jpeak=peak, etaPeak=eta(peak))


def f(x, k=2):
    return f"{float(x):.{k}f}"


def calcs(d, r):
    """The arithmetic behind each number on the page, keyed by the row label it sits on."""
    m, p, pk, op, n = d["motor"], d["prop"], d["pack"], r["op"], d["nMotors"]
    drive = d.get("drive") or NO_DRIVE
    Kt = 60 / (2 * math.pi * m["Kv"])
    eta_eff = p["eta"] * drive["eff"]
    J0, KT0, KQ0 = prop_curves({**p, "eta": eta_eff})
    Dm, rps, vms = p["D"] * M_PER_IN, op["rpm"] / 60, r["top"]["mph"] * MPS_PER_MPH
    KT, KQ = KT0 * max(1 - op["J"] / J0, 0), KQ0 * max(1 - op["J"] / (1.1 * J0), 0.02)
    vcap = min(pk["V"], m.get("Vmax") or pk["V"])
    race_h = d["race"]["miles"] / max(r["top"]["mph"], 1)
    hull_need = r["need"] - r["appendage"]
    c = motor_curve(m, pk, n, r["steadyA"], r["burstA"])
    g = lambda x: f"{x:g}"
    return {
        "top speed": f"top speed = the speed where thrust made = thrust required\n{f(op['thrustLbf'], 1)} lbf made = {f(r['need'], 1)} lbf required at {f(r['top']['mph'], 1)} mph\n(bisection on speed, 5 to 50 mph; thrust made is the most the drive can give at {f(r['steadyA'], 0)} A)",
        "limited by": f"at this speed the ESC voltage is raised until one limit is hit:\npack {f(op['use']['pack'] * 100, 0)}%  motor amps {f(op['use']['motor'] * 100, 0)}%  rpm {f(op['use']['rpm'] * 100, 0)}%  volts {f(op['use']['volts'] * 100, 0)}%",
        "ESC volts": f"highest V ≤ {f(vcap, 0)} V with pack A ≤ {f(r['steadyA'], 0)} and rpm ≤ {g(m['maxRpm'])}\n→ V = {f(op['V'], 1)} V (bisection on V)",
        "amps per motor": f"I = (V − rpm/Kv) / R\n  = ({f(op['V'], 1)} − {f(op['rpm'], 0)}/{g(m['Kv'])}) / {g(m['R'])}\n  = {f(op['I'], 1)} A   (limit {g(m['Imax'])} A)",
        "rpm": f"rpm where motor torque = prop torque\nmotor: Q = Kt (I − I0), Kt = 60/(2π·Kv) = 60/(2π·{g(m['Kv'])}) = {f(Kt, 4)} N·m/A\nprop:  Q = K_Q ρ n² D⁵, K_Q(J) = K_Q0 (1 − J/(1.1·J0)) = {f(KQ0, 4)}×(1 − {f(op['J'])}/(1.1×{f(J0)})) = {f(KQ, 4)}\n       = {f(KQ, 4)} × 999 × {f(rps, 1)}² × {f(Dm, 4)}⁵ = {f(op['torque'])} N·m\n→ n = {f(rps, 1)} rev/s = {f(op['rpm'], 0)} rpm (motor line and prop curve are both quadratics in n: solved in closed form)",
        "knee at pack volts": f"at full {f(c['V'], 0)} V the current is I = (V − rpm/Kv)/R until it hits Imax = {g(m['Imax'])} A:\nknee rpm = Kv (V − Imax R) = {g(m['Kv'])} × ({f(c['V'], 0)} − {g(m['Imax'])} × {g(m['R'])}) = {f(c['kneeRpm'], 0)} rpm\ntorque there = Kt (Imax − I0) = {f(Kt, 4)} × ({g(m['Imax'])} − {g(m['I0'])}) = {f(c['kneeNm'])} N·m\npower = {f(c['kneeNm'])} × 2π × {f(c['kneeRpm'], 0)}/60 = {f(c['kneeW'] / 1000)} kW per motor, needs {g(m['Imax'])} × {n} = {g(m['Imax'] * n)} A from the pack\nno-load rpm = Kv V = {f(c['noLoadRpm'], 0)}",
        "torque": f"Q = Kt (I − I0) = {f(Kt, 4)} × ({f(op['I'], 1)} − {g(m['I0'])}) = {f(op['torque'])} N·m",
        "shaft power": f"P = Q × 2π × rpm/60 × {n}\n  = {f(op['torque'])} × 2π × {f(op['rpm'], 0)}/60 × {n} = {f(r['shaftKw'] * 1000, 0)} W",
        "motor efficiency": f"η = shaft W / (V × I) = {f(op['shaftW'], 0)} / ({f(op['V'], 1)} × {f(op['I'], 1)}) = {f(op['eff'])}",
        "advance ratio J": f"J = v / (n × D) = {f(vms)} m/s / ({f(rps, 1)} rev/s × {f(Dm, 4)} m) = {f(op['J'])}\nJ0 = pitch / D = {g(p['pitch'])} / {g(p['D'])} = {f(J0)}  (thrust is zero there)",
        "steady limit": f"{g(pk['rating'])} C × {g(pk['Ah'])} Ah × {g(pk['derate'])} = {f(r['steadyA'], 1)} A",
        "draw at top speed": f"pack A = {n} × V × I / (η_esc × V_pack)\n       = {n} × {f(op['V'], 1)} × {f(op['I'], 1)} / ({g(pk['escEff'])} × {g(pk['V'])}) = {f(op['packAmps'], 1)} A\nkW = {f(op['packAmps'], 1)} × {g(pk['V'])} / 1000 = {f(r['packKw'])}",
        "burst limit": f"{g(pk['burst'])} C × {g(pk['Ah'])} Ah = {f(r['burstA'], 0)} A",
        "race uses": f"hours = {g(d['race']['miles'])} mi / {f(r['top']['mph'], 1)} mph = {f(race_h, 3)} h\nAh = pack A × hours × reserve / usable\n   = {f(op['packAmps'], 1)} × {f(race_h, 3)} × {g(d['race']['reserve'])} / 0.8 = {f(r['ahRace'], 1)} Ah",
        "full pack at this speed": f"min = 60 × 0.8 usable × {g(pk['Ah'])} Ah / {f(op['packAmps'], 1)} A = {f(r['runtimeMin'], 0)} min",
        "thrust made": f"K_T(J) = K_T0 (1 − J/J0) = {f(KT0, 4)} × (1 − {f(op['J'])}/{f(J0)}) = {f(KT, 4)}\n  K_T0 = K_T at design / (1 − 0.8) = {g(p['KT'])} / 0.2 = {f(KT0, 4)}\nT = K_T ρ n² D⁴ = {f(KT, 4)} × 999 × {f(rps, 1)}² × {f(Dm, 4)}⁴ = {f(op['thrustN'], 1)} N per prop\n× {n} props / 4.448 = {f(op['thrustLbf'], 1)} lbf",
        "thrust required at speed": f"hull table ({d['hull']}, Savitsky, {g(d['boat']['lb'])} lb, {f(r['top']['mph'], 1)} mph): {f(hull_need, 1)} lbf along the shaft line\n+ appendages {g(drive['appendageLbf'])} × ({f(r['top']['mph'], 1)}/30)² = {f(r['appendage'], 1)} lbf\n= {f(r['need'], 1)} lbf   (resistance row: same with the hull's resistance column)",
        "drive loss": f"prop η used = η × drive = {g(p['eta'])} × {g(drive['eff'])} = {f(eta_eff, 3)}\nK_Q is set from η, so lower η means more torque per lbf of thrust",
        "hump: required": f"max over 5–15 mph of the hull's required thrust (+ appendages) = {f(r['humpNeed'], 1)} lbf",
        "hump margin, steady": f"min over 5–15 mph of (thrust at {f(r['steadyA'], 0)} A − required) = {f(r['humpMarginSteady'], 1)} lbf",
        "hump margin, burst": f"min over 5–15 mph of (thrust at {f(r['burstA'], 0)} A − required) = {f(r['humpMarginBurst'], 1)} lbf",
        "pitch the speed implies": f"pitch = mph × 1056 / (rpm × 0.8)\n      = {f(r['top']['mph'], 1)} × 1056 / ({f(op['rpm'], 0)} × 0.8) = {f(r['pitchFromSpeed'])} in   (1056 in/min per mph, 20% slip)",
    }


MOTOR_FIELDS = ["Kv", "R", "I0", "Imax", "maxRpm", "Vmax"]


def pick(m):
    """The six numbers the motor inputs carry, from a catalog row."""
    return {k: m[k] for k in MOTOR_FIELDS}


def _num(v, k):
    try:
        return float(v[k])
    except (KeyError, TypeError, ValueError):
        return float("nan")


def to_design(v, base, hull_key=None):
    """The page's inputs (strings and numbers keyed like the sidebar) -> the design dict evaluate() takes."""
    n = lambda k: _num(v, k)
    key = hull_key if hull_key in _hull.HULL["versions"] else _hull.DEFAULT_VERSION
    return dict(
        motor={**base, "Kv": n("Kv"), "R": n("R"), "I0": n("I0"), "Imax": n("Imax"), "maxRpm": n("maxRpm"), "Vmax": n("Vmax")},
        nMotors=int(n("nMotors")) if n("nMotors") == n("nMotors") else 0,
        prop=dict(D=n("D"), pitch=n("pitch"), KT=n("KT"), eta=n("eta")),
        pack=dict(V=n("packV"), Ah=n("packAh"), rating=n("packC"), derate=n("derate"), burst=n("burstC"), escEff=n("escEff")),
        boat=dict(lb=n("lb")), race=dict(miles=n("miles"), reserve=n("reserve"), usable=0.8),
        drive=dict(eff=n("driveEff"), appendageLbf=n("appendage")),
        hull=key, hullTable=_hull.table(key),
    )


def design_from_inputs(inputs):
    v = inputs.get("v", {})
    idx = inputs.get("motorIdx", "custom")
    base = {"name": "custom", "flag": ""} if idx == "custom" else dict(MOTORS[int(idx)])
    return to_design(v, base, v.get("hull"))


def valid(d):
    vals = [d["motor"]["Kv"], d["motor"]["R"], d["prop"]["D"], d["prop"]["pitch"], d["pack"]["V"], d["pack"]["Ah"]]
    others = [d["motor"]["I0"], d["motor"]["Imax"], d["motor"]["maxRpm"], d["prop"]["KT"], d["prop"]["eta"], d["pack"]["rating"], d["pack"]["derate"], d["pack"]["burst"], d["pack"]["escEff"],
              d["boat"]["lb"], d["race"]["miles"], d["race"]["reserve"], d["drive"]["eff"], d["drive"]["appendageLbf"]]
    return all(x > 0 for x in vals) and all(x == x for x in others) and d["nMotors"] > 0


def page(inputs):
    """What the /motor page shows: the evaluation, the motor curve, the rating curve and the arithmetic. Fast part."""
    d = design_from_inputs(inputs)
    if not valid(d):
        return dict(valid=False)
    r = evaluate(d, d["hullTable"])
    return dict(valid=True, design={k: v for k, v in d.items() if k != "hullTable"}, r=r,
                motorCurve=motor_curve(d["motor"], d["pack"], d["nMotors"], r["steadyA"], r["burstA"]),
                propChart=prop_chart(d, r), rating=rating_curve(d), calc=calcs(d, r))


def sweeps_page(inputs):
    """The slow charts of the /motor page: the pitch and diameter sweeps and the size grid."""
    d = design_from_inputs(inputs)
    if not valid(d):
        return dict(valid=False)
    return dict(valid=True, sweeps=prop_sweeps(d), map=prop_map(d))


def rank_page(inputs, progress=None):
    """Rank the whole catalog for the page's pack, boat and drive; the page applies a row with one click."""
    d = design_from_inputs(inputs)
    if not valid(d):
        return dict(valid=False)
    rows = rank_catalog(d, d["hullTable"], progress=progress)
    return dict(valid=True, rows=[dict(idx=x["idx"], name=x["motor"]["name"], Kv=x["motor"]["Kv"], Imax=x["motor"]["Imax"], g=x["motor"]["g"], prop=x["prop"], mph=x["mph"], op=x["op"]) for x in rows])
