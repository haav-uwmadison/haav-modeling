"""Cooling: where the heat comes from (copper, iron, ESC switching), the water loop that carries it away, and what a
scoop or a pump can push through that loop. What the /cooling page shows. SI inside; the page converts for display."""
import math

from .defaults import motor_loads

RHO_W = 998          # kg/m³, water at 20 °C
CP_W = 4182          # J/(kg·K)
NU_W = 1.0e-6        # m²/s, kinematic viscosity at 20 °C
G = 9.81
CU_ALPHA = 0.00393   # copper resistance per K above 20 °C
MPS = 0.44704
LPM = 60000          # m³/s -> L/min

# ---- parts we can buy ----

# ESCs. eff and rTh are estimates to replace with measurements; chan is the water passage through the case.
ESCS = [
    dict(name="Hobbywing SeaKing 200A HV V4", cont=200, peak=1000, cells="5–14S", g=386, eff=0.95, rTh=0.35, tMax=100, chanMm=3, chanM=0.25,
         dims="106 × 51 × 31 mm", note="sheet: 200 A continuous, 1000 A peak, 5–14S, 386 g, dual water channel for 3 mm ID tube, IP67; thermal protection cuts power around 100 °C"),
]
ESC_CHAN_K = 2       # entry and exit of each ESC's water passage
# which catalog field fills which input when a motor or an ESC is picked
MOTOR_PICK = dict(Kv="Kv", R="R", I0="I0", Imax="Imax", motorG="g")
ESC_PICK = dict(escEff="eff", escG="g", rEsc="rTh", tEscMax="tMax", escChanMm="chanMm", escChanM="chanM")


def motor_pick(m):
    return {k: m[src] for k, src in MOTOR_PICK.items()}


def esc_pick(e):
    return {k: e[src] for k, src in ESC_PICK.items()}


# ---- heat ----

def motor_loss(m, I, rpm, r_hot=1.0):
    """One motor at I amps and rpm: copper I²R with the winding hot, plus the no-load loss E·I0 (iron, bearings, windage,
    all lumped into I0 on the sheet) where E = rpm / Kv is the back-EMF."""
    E = rpm / m["Kv"]
    Pcu = I * I * m["R"] * r_hot
    Pfe = E * m["I0"]
    return dict(E=E, Pcu=Pcu, Pfe=Pfe, P=Pcu + Pfe)


def esc_loss(V, I, eff):
    """One ESC passing V volts and I amps to its motor at efficiency eff: it draws V·I/eff and the difference is heat."""
    return V * I * (1 / eff - 1)


# ---- hydraulics of the loop ----

def tube_loss(Q, d_m, len_m, K):
    """Head lost pushing Q (m³/s) through one segment: inner diameter d (m), length L (m) and K minor-loss units
    (elbows, barbs, the jackets). Darcy–Weisbach; laminar f = 64/Re, Blasius above 2300."""
    A = math.pi * d_m * d_m / 4
    v = Q / A
    Re = v * d_m / NU_W
    f = 0.0 if Re < 1e-9 else 64 / Re if Re < 2300 else 0.316 / Re ** 0.25
    hM = (f * len_m / d_m + K) * v * v / (2 * G)
    return dict(A=A, v=v, Re=Re, f=f, hM=hM, dpPa=RHO_W * G * hM)


def loop_loss(Q, segs):
    """The whole loop: a list of segments {dM, lenM, K}, losses added up."""
    parts = [dict(s, **tube_loss(Q, s["dM"], s["lenM"], s["K"])) for s in segs]
    hM = sum(p["hM"] for p in parts)
    return dict(hM=hM, dpPa=RHO_W * G * hM, parts=parts)


def loss_head(Q, loop):
    """The loop can be one segment, a list of them, or a function Q -> head (for branches in parallel)."""
    if callable(loop):
        return loop(Q)
    if isinstance(loop, list):
        return loop_loss(Q, loop)["hM"]
    return tube_loss(Q, loop["dM"], loop["lenM"], loop["K"])["hM"]


def flow_for_head(h_avail_m, loop):
    """Flow that balances an available head against the loop's loss: bisection on Q."""
    if h_avail_m <= 0:
        return 0.0
    lo, hi = 0.0, 1e-2    # 600 L/min is plenty of range
    for _ in range(60):
        mid = (lo + hi) / 2
        if loss_head(mid, loop) < h_avail_m:
            lo = mid
        else:
            hi = mid
    return (lo + hi) / 2


def scoop_head(u_mps, cp, lift_m):
    """A ram scoop facing forward at boat speed u recovers cp × u²/2g of head, less the height it has to lift to the outlet."""
    return cp * u_mps * u_mps / (2 * G) - lift_m


def scoop_flow(u_mps, cp, lift_m, loop):
    return flow_for_head(scoop_head(u_mps, cp, lift_m), loop)


def pump_point(Q0, H0, loop):
    """A small pump drawn as a straight line from shutoff head H0 (m) to free flow Q0 (m³/s): h = H0 (1 − Q/Q0).
    Its operating point is where that line meets the loop's loss curve."""
    if Q0 <= 0 or H0 <= 0:
        return dict(Q=0.0, hM=0.0)
    lo, hi = 0.0, Q0
    for _ in range(60):
        mid = (lo + hi) / 2
        if loss_head(mid, loop) < H0 * (1 - mid / Q0):
            lo = mid
        else:
            hi = mid
    Q = (lo + hi) / 2
    return dict(Q=Q, hM=H0 * (1 - Q / Q0))


def flow_for_rise(P, dT):
    """Flow (m³/s) that carries P watts away with the water rising dT kelvin: Q = P / (ρ cp ΔT)."""
    return P / (RHO_W * CP_W * dT)


# ---- temperatures ----

def branch_exchange(parts, T, Qb, t_in):
    """Lumped parts in one coolant branch, in flow order. Each part: {P (W, the heat going in now), C (J/K), R (K/W from
    the hot spot to the coolant)}. Water enters at t_in and warms as it passes each part. The heat a part hands to the
    water is q = (T − tEnter) / (R + 1/(2 ṁ cp)); the 1/(2 ṁ cp) is the water's own rise across the part, counted at
    its mean. Returns per-part coolant-in temperatures and q for the given part temperatures."""
    mcp = RHO_W * Qb * CP_W
    out = []
    t_enter = t_in
    for i, p in enumerate(parts):
        r_eff = p["R"] + (1 / (2 * mcp) if mcp > 0 else math.inf)
        q = (T[i] - t_enter) / r_eff if mcp > 0 else 0.0
        out.append(dict(tEnter=t_enter, q=q, Reff=r_eff))
        t_enter += q / mcp if mcp > 0 else 0.0
    return out


def branch_steady(parts, Qb, t_in):
    """Steady state at constant heat: solve part by part down the branch (each part's T only depends on upstream)."""
    mcp = RHO_W * Qb * CP_W
    t_enter = t_in
    rows = []
    for p in parts:
        r_eff = p["R"] + (1 / (2 * mcp) if mcp > 0 else math.inf)
        T = t_enter + p["P"] * r_eff if mcp > 0 else math.inf
        row = dict(tEnter=t_enter, T=T, Reff=r_eff, tau=p["C"] * r_eff, tLeave=t_enter + p["P"] / mcp if mcp > 0 else math.inf)
        t_enter = row["tLeave"]
        rows.append(row)
    return rows


def run_race(parts, Qhump, Qrun, t_in, hump_s, race_s, dt=0.5):
    """The race: hump heat for the first hump_s seconds at flow Qhump, then steady heat at flow Qrun, for race_s in all.
    Parts start at t_in. Also integrates the adiabatic case (no water at all) for the same heat."""
    T = [t_in] * len(parts)
    Ta = [t_in] * len(parts)
    series = []
    every = max(1, round(2 / dt))
    k = 0
    t = 0.0
    while t <= race_s + 1e-9:
        hump = t < hump_s
        now = [dict(p, P=p["Phump"] if hump else p["P"]) for p in parts]
        ex = branch_exchange(now, T, Qhump if hump else Qrun, t_in)
        if k % every == 0 or t + dt > race_s:
            series.append(dict(t=t, T=list(T), Ta=list(Ta), tWater=[e["tEnter"] for e in ex]))
        for i, p in enumerate(parts):
            T[i] += dt * (now[i]["P"] - ex[i]["q"]) / p["C"]
            Ta[i] += dt * now[i]["P"] / p["C"]
        k += 1
        t = k * dt
    return dict(series=series, peak=[max(s["T"][i] for s in series) for i in range(len(parts))], end=series[-1])


# ---- the page ----

def defaults():
    """The cooling page's starting inputs: the default design's loads, the SeaKing ESC, 6 mm tube, a small pump."""
    return dict(
        **motor_loads(),
        rHot=1.25, motorC=460, rMotor=0.2, tMotorMax=100,
        **esc_pick(ESCS[0]), escC=900,
        loop="series", tIn=20, dT=10, tubeMm=6, tubeM=2.5, K=10, liftCm=10,
        scoopCp=0.7, pumpQ=4, pumpH=3, humpS=15,
    )


REQUIRED = ["iSteady", "vSteady", "rpmSteady", "iHump", "vHump", "rpmHump", "Kv", "R", "motorG", "motorC", "rMotor", "escG", "escC", "rEsc", "escChanMm", "escChanM", "dT", "tubeMm", "tubeM", "raceMin", "mphTop"]


def _num(v, k):
    try:
        return float(v[k])
    except (KeyError, TypeError, ValueError):
        return float("nan")


def solve(v):
    n = lambda k: _num(v, k)
    m = dict(Kv=n("Kv"), R=n("R"), I0=n("I0"))
    steady = motor_loss(m, n("iSteady"), n("rpmSteady"), n("rHot"))
    hump = motor_loss(m, n("iHump"), n("rpmHump"), n("rHot"))
    limit = motor_loss(m, n("Imax"), n("rpmSteady"), n("rHot"))
    escS = esc_loss(n("vSteady"), n("iSteady"), n("escEff"))
    escH = esc_loss(n("vHump"), n("iHump"), n("escEff"))
    totalS, totalH = 2 * steady["P"] + 2 * escS, 2 * hump["P"] + 2 * escH
    series = v.get("loop", "series") == "series"
    branch = 1.0 if series else 0.5    # parallel: each side's branch sees half the flow
    chan = dict(name="ESC passage", dM=n("escChanMm") / 1000, lenM=n("escChanM"), K=ESC_CHAN_K)
    segs = [dict(name="tube", dM=n("tubeMm") / 1000, lenM=n("tubeM"), K=n("K")), chan] + ([dict(chan, name="ESC passage 2")] if series else [])
    loop = lambda Q: loop_loss(Q * branch, segs)["hM"]    # head the whole loop costs at total flow Q
    loss_at = lambda Q: loop_loss(Q * branch, segs)
    lift = n("liftCm") / 100
    Qreq = flow_for_rise(totalS, n("dT"))
    pump = pump_point(n("pumpQ") / LPM, n("pumpH"), loop)
    u_hump, u_top = 10 * MPS, n("mphTop") * MPS
    scoop_hump, scoop_top = scoop_flow(u_hump, n("scoopCp"), lift, loop), scoop_flow(u_top, n("scoopCp"), lift, loop)
    Qhump, Qrun = max(pump["Q"], scoop_hump), max(pump["Q"], scoop_top)
    esc = dict(name="ESC", P=escS, Phump=escH, C=n("escG") / 1000 * n("escC"), R=n("rEsc"))
    motor = dict(name="motor", P=steady["P"], Phump=hump["P"], C=n("motorG") / 1000 * n("motorC"), R=n("rMotor"))
    parts = [esc, dict(esc, name="ESC 2"), motor, dict(motor, name="motor 2")] if series else [esc, motor]
    ss = branch_steady(parts, Qrun * branch, n("tIn"))
    race = run_race(parts, Qhump * branch, Qrun * branch, n("tIn"), n("humpS"), n("raceMin") * 60)
    i_esc, i_motor = (1, 3) if series else (0, 1)    # the hottest of each kind: last in the line
    scoop_curve = [[mph, scoop_flow(mph * MPS, n("scoopCp"), lift, loop) * LPM] for mph in range(0, 46)]
    return dict(m=m, steady=steady, hump=hump, limit=limit, escS=escS, escH=escH, totalS=totalS, totalH=totalH, segs=segs, lossAt=loss_at,
                lift=lift, Qreq=Qreq, reqLoss=loss_at(Qreq), pump=pump, uHump=u_hump, uTop=u_top, scoopHump=scoop_hump, scoopTop=scoop_top,
                Qhump=Qhump, Qrun=Qrun, parts=parts, branch=branch, ss=ss, race=race, iEsc=i_esc, iMotor=i_motor, scoopCurve=scoop_curve, series=series,
                motorPeak=race["peak"][i_motor], escPeak=race["peak"][i_esc], waterRise=totalS / (RHO_W * Qrun * CP_W) if Qrun > 0 else math.inf)


def calcs(v, r):
    n = lambda k: _num(v, k)
    f = lambda x, k=1: f"{float(x):.{k}f}"
    g = lambda x: f"{float(x):g}"
    mcp = lambda Q: RHO_W * Q * CP_W
    loss = lambda name, l, I, rpm: f"{name}: E = rpm / Kv = {g(rpm)} / {g(v['Kv'])} = {f(l['E'])} V back-EMF\ncopper = I² R × hot = {g(I)}² × {g(v['R'])} × {g(v['rHot'])} = {f(l['Pcu'], 0)} W\niron etc = E × I0 = {f(l['E'])} × {g(v['I0'])} = {f(l['Pfe'], 0)} W\ntotal {f(l['P'], 0)} W per motor"
    esc_calc = lambda V, I, P: f"ESC draws V I / η and passes V I: heat = V I (1/η − 1)\n= {g(V)} × {g(I)} × (1/{g(v['escEff'])} − 1) = {f(P, 0)} W per ESC"

    def head(l, Q):
        lines = [f"{'' if r['series'] else 'each branch carries half: '}{f(Q * r['branch'] * 1e6, 1)} mL/s through, in order:"]
        for t in l["parts"]:
            lines.append(f"{t['name']}: v = Q/A = {f(t['v'], 2)} m/s, Re = v d/ν = {f(t['Re'], 0)} → f = {'64/Re' if t['Re'] < 2300 else '0.316/Re^0.25'} = {f(t['f'], 4)}\n  h = (f L/d + K) v²/2g = ({f(t['f'], 4)} × {g(t['lenM'])}/{g(t['dM'])} + {g(t['K'])}) × {f(t['v'], 2)}²/19.62 = {f(t['hM'], 2)} m")
        lines.append(f"total {f(l['hM'], 2)} m = {f(l['dpPa'] / 1000, 1)} kPa")
        return "\n".join(lines)

    scoop = lambda mph, u, Q: f"head = cp u²/2g − lift = {g(v['scoopCp'])} × {f(u, 2)}²/19.62 − {f(r['lift'], 2)} = {f(scoop_head(u, n('scoopCp'), r['lift']), 2)} m at {g(mph)} mph\nflow where the loop's loss equals that head (bisection) = {f(Q * LPM, 2)} L/min"

    def part(i):
        s, p = r["ss"][i], r["parts"][i]
        return f"{p['name']}: water enters at {f(s['tEnter'])} °C (inlet {g(v['tIn'])} + heat upstream / ṁ cp)\nR_eff = R + 1/(2 ṁ cp) = {g(p['R'])} + 1/(2 × {f(mcp(r['Qrun'] * r['branch']), 1)}) = {f(s['Reff'], 3)} K/W\nT = {f(s['tEnter'])} + {f(p['P'], 0)} W × {f(s['Reff'], 3)} = {f(s['T'])} °C\nτ = C R_eff = {f(p['C'], 0)} J/K × {f(s['Reff'], 3)} = {f(s['tau'], 0)} s"

    run = (f"Euler, 0.5 s steps, parts start at {g(v['tIn'])} °C\nfirst {g(v['humpS'])} s: hump heat, flow {f(r['Qhump'] * LPM, 2)} L/min (pump {f(r['pump']['Q'] * LPM, 2)} or scoop at 10 mph {f(r['scoopHump'] * LPM, 2)}, whichever is more)\n"
           f"then {f(n('raceMin') * 60 - n('humpS'), 0)} s: steady heat, flow {f(r['Qrun'] * LPM, 2)} L/min (pump or scoop at {g(v['mphTop'])} mph {f(r['scoopTop'] * LPM, 2)})\n"
           f"{'series: water passes ESC, ESC, motor, motor' if r['series'] else 'parallel: each side' + chr(39) + 's ESC then motor on half the flow'}\ndT/dt = (P − (T − T_water_in)/R_eff) / C")
    adia = lambda i: f"no water: C dT/dt = P\nΔT = ({f(r['parts'][i]['Phump'], 0)} × {g(v['humpS'])} + {f(r['parts'][i]['P'], 0)} × {f(n('raceMin') * 60 - n('humpS'), 0)}) / {f(r['parts'][i]['C'], 0)} = {f(r['race']['end']['Ta'][i] - n('tIn'))} K"
    return {
        "steady heat": f"2 motors × {f(r['steady']['P'], 0)} + 2 ESCs × {f(r['escS'], 0)} = {f(r['totalS'], 0)} W at {g(v['iSteady'])} A, {g(v['vSteady'])} V, {g(v['rpmSteady'])} rpm per motor",
        "copper, per motor": loss("steady", r["steady"], v["iSteady"], v["rpmSteady"]),
        "iron and no-load, per motor": loss("steady", r["steady"], v["iSteady"], v["rpmSteady"]),
        "per ESC": esc_calc(v["vSteady"], v["iSteady"], r["escS"]),
        "total, steady": f"2 × {f(r['steady']['P'], 0)} + 2 × {f(r['escS'], 0)} = {f(r['totalS'], 0)} W",
        "total, hump": f"{loss('hump', r['hump'], v['iHump'], v['rpmHump'])}\n{esc_calc(v['vHump'], v['iHump'], r['escH'])}\n2 × {f(r['hump']['P'], 0)} + 2 × {f(r['escH'], 0)} = {f(r['totalH'], 0)} W",
        "if the ESC let I_max through": loss("motor limit", r["limit"], v["Imax"], v["rpmSteady"]),
        "flow for the rise": f"Q = P / (ρ cp ΔT) = {f(r['totalS'], 0)} / ({RHO_W} × {CP_W} × {g(v['dT'])}) = {f(r['Qreq'] * 1e6, 1)} mL/s = {f(r['Qreq'] * LPM, 2)} L/min",
        "loop loss at that flow": head(r["reqLoss"], r["Qreq"]),
        "scoop at the hump, 10 mph": scoop(10, r["uHump"], r["scoopHump"]),
        "scoop at top speed": scoop(v["mphTop"], r["uTop"], r["scoopTop"]),
        "pump, where its line meets the loop": f"pump line h = H0 (1 − Q/Q0) = {g(v['pumpH'])} × (1 − Q/{g(v['pumpQ'])} L/min)\nloop loss at {f(r['pump']['Q'] * LPM, 2)} L/min:\n{head(r['lossAt'](r['pump']['Q']), r['pump']['Q'])}\nboth {f(r['pump']['hM'], 2)} m there",
        "used in the race run": run,
        "water rise, steady": f"ΔT = P / (ṁ cp) = {f(r['totalS'], 0)} / ({f(mcp(r['Qrun']), 1)}) = {f(r['waterRise'])} K at {f(r['Qrun'] * LPM, 2)} L/min",
        "ESC, steady state": part(r["iEsc"]),
        "motor, steady state": part(r["iMotor"]),
        "ESC time constant": part(r["iEsc"]),
        "motor time constant": part(r["iMotor"]),
        "ESC, peak in the race": run,
        "motor, peak in the race": run,
        "ESC with no water": adia(r["iEsc"]),
        "motor with no water": adia(r["iMotor"]),
        "pump the loop needs": f"the flow for a {g(v['dT'])} K rise, {f(r['Qreq'] * LPM, 2)} L/min, at the head the loop costs there, {f(r['reqLoss']['hM'], 2)} m\n(pumps are sold by free flow and shutoff head; this is the point the curve has to pass above)",
    }


def page(inputs):
    """What the /cooling page shows for its inputs {v}."""
    v = inputs.get("v", {})
    n = lambda k: _num(v, k)
    ok = all(n(k) > 0 for k in REQUIRED) and 0 < n("escEff") <= 1 and n("K") >= 0 and n("humpS") >= 0 and n("pumpQ") >= 0 and n("pumpH") >= 0 \
        and all(n(k) == n(k) for k in ("I0", "Imax", "rHot", "tIn", "liftCm", "scoopCp", "tMotorMax", "tEscMax"))
    if not ok:
        return dict(valid=False)
    r = solve(v)
    calc = calcs(v, r)
    r = {k: x for k, x in r.items() if k != "lossAt"}
    return dict(valid=True, r=r, calc=calc)
