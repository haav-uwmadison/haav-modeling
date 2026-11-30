"""Prop shaft sizing: torsion, whirl (critical speed), twist and the shaft-line geometry. What the /shaft page shows.

SI inside (m, N·m, rad/s); the page's inputs are in mm and converted here.
"""
import math

from . import motor as _motor
from .defaults import motor_design, motor_loads

# UTS and yield in MPa, E and G in GPa, density kg/m^3. Fatigue shear allowable = FATIGUE_SHEAR x UTS
# (Shigley: endurance ~0.5 UTS, shear x0.577, surface and size knock-downs ~0.85): infinite life, not yield.
MATERIALS = {
    "316 stainless": dict(uts=550, yield_=240, E=193, G=77, rho=8000, note="the seawater default; soft, so size up"),
    "303 stainless": dict(uts=620, yield_=240, E=193, G=77, rho=8000, note="free machining, slightly less corrosion resistant"),
    "17-4PH H900": dict(uts=1310, yield_=1170, E=196, G=77, rho=7800, note="RC and marine prop-shaft stainless, 2.4x the strength of 316"),
    "4140 steel, HT": dict(uts=950, yield_=700, E=205, G=80, rho=7850, note="strong, rusts; only with a coating"),
}
FATIGUE_SHEAR = 0.25
RC_FLEX_REF_NM = 1.5      # what a .250" RC flex cable sees behind a 26–30 cc gas engine (~2.5 kW at 16k rpm)
WHIRL_MARGIN = 0.7        # run no higher than this fraction of the first critical speed
DRIVE_EFF = {"rigid": 0.95, "flex": 0.9}
IN = 25.4
DIAMETERS = [dict(mm=5, label="5 mm"), dict(mm=6.35, label='1/4" (6.35)'), dict(mm=8, label="8 mm"), dict(mm=10, label="10 mm")]
GEO_DEFAULTS = dict(hMotorMm=40, runMm=700, hPropMm=60, tubeOutMm=200)
MOTOR_MM = dict(len=115, dia=56)   # SSS 56154, for the side view


def polar_j(d):
    return math.pi * d ** 4 / 32


def area_i(d):
    return math.pi * d ** 4 / 64


# ---- torsion: shear stress tau = T r / J = 16 T / (pi d^3) ----

def torsion(torque_nm, d_m, mat):
    tau = 16 * torque_nm / (math.pi * d_m ** 3) / 1e6     # MPa
    allow_fatigue = FATIGUE_SHEAR * mat["uts"]
    allow_yield = 0.577 * mat["yield_"]
    return dict(tauMPa=tau, allowFatigue=allow_fatigue, allowYield=allow_yield, sfFatigue=allow_fatigue / tau, sfYield=allow_yield / tau)


def torque_capacity_nm(d_m, mat, sf=1):
    """Torque a shaft of diameter d can carry at a given fatigue safety factor."""
    return FATIGUE_SHEAR * mat["uts"] * 1e6 * math.pi * d_m ** 3 / (16 * sf)


def twist_deg(torque_nm, d_m, length_m, mat):
    """theta = T L / (G J), in degrees."""
    return torque_nm * length_m / (mat["G"] * 1e9 * polar_j(d_m)) * 180 / math.pi


# ---- whirl: first critical speed of a uniform shaft between two bushings, plus a prop on an overhang (Dunkerley) ----

def critical_rpm(d_m, span_m, mat, prop_kg=0.0, overhang_m=0.0):
    E, I = mat["E"] * 1e9, area_i(d_m)
    m_per_m = mat["rho"] * math.pi * d_m * d_m / 4
    w_shaft = (math.pi / span_m) ** 2 * math.sqrt(E * I / m_per_m)      # simply supported, rad/s
    w = w_shaft
    if prop_kg > 0 and overhang_m > 0:
        w_prop = math.sqrt(3 * E * I / (prop_kg * overhang_m ** 3))      # cantilevered tip mass
        w = 1 / math.sqrt(1 / (w_shaft * w_shaft) + 1 / (w_prop * w_prop))
    return dict(rpm=w * 60 / (2 * math.pi), shaftOnlyRpm=w_shaft * 60 / (2 * math.pi))


def max_span_m(d_m, rpm, mat):
    """The longest span that keeps rpm under WHIRL_MARGIN x critical (shaft only)."""
    E, I = mat["E"] * 1e9, area_i(d_m)
    m_per_m = mat["rho"] * math.pi * d_m * d_m / 4
    w_need = (rpm * 2 * math.pi / 60) / WHIRL_MARGIN
    return math.pi * math.sqrt(math.sqrt(E * I / m_per_m) / w_need)


# ---- geometry: motor shaft height above the hull bottom, horizontal run to the strut bushing, prop depth below the bottom ----

def shaft_line(h_motor_m, run_m, h_prop_m):
    drop = h_motor_m + h_prop_m
    angle = math.atan2(drop, run_m)
    return dict(angleDeg=angle * 180 / math.pi, lengthM=math.hypot(drop, run_m),
                exitFromMotorM=run_m * h_motor_m / drop if drop > 0 else 0.0,   # where the line crosses the hull bottom
                axialFraction=math.cos(angle), downFraction=math.sin(angle))


def thrust_factor_vs(angle_deg, ref_deg=15):
    """Required thrust along the shaft, relative to a run that assumed ref_deg (angle only; trim coupling ignored)."""
    return math.cos(ref_deg * math.pi / 180) / math.cos(angle_deg * math.pi / 180)


def bushing_gap_mm(v, g):
    """The span between the tube's outboard bushing and the strut bushing, along the shaft."""
    return float(v["runMm"]) / g["axialFraction"] - (g["exitFromMotorM"] * 1000 / g["axialFraction"] + float(v["tubeOutMm"]))


# ---- the page ----

def defaults():
    """The shaft page's starting inputs: a 1/4" 17-4PH rigid shaft on the default design's loads."""
    gap = bushing_gap_mm(GEO_DEFAULTS, shaft_line(GEO_DEFAULTS["hMotorMm"] / 1000, GEO_DEFAULTS["runMm"] / 1000, GEO_DEFAULTS["hPropMm"] / 1000))
    L = motor_loads()
    return dict(type="rigid", material="17-4PH H900", dMm=6.35, spanMm=round(gap / 10) * 10, overhangMm=25, propG=40,
                **GEO_DEFAULTS, rpmMax=9000, driveEff=DRIVE_EFF["rigid"],
                tSteady=L["tSteady"], tHump=L["tHump"], tLimit=L["tLimit"], rpmCruise=L["rpmCruise"], thrustLbf=L["thrustLbf"])


def fmt(x, d=1):
    return f"{x:.{d}f}" if math.isfinite(x) else "–"


def make_L(unit):
    return lambda mm, d=0: f"{fmt(mm, d)} mm" if unit == "mm" else f"{fmt(mm / IN, 2 if d == 0 else 3)} in"


def _num(v, k):
    try:
        return float(v[k])
    except (KeyError, TypeError, ValueError):
        return float("nan")


def solve(v, mat):
    n = lambda k: _num(v, k)
    d = n("dMm") / 1000
    g = shaft_line(n("hMotorMm") / 1000, n("runMm") / 1000, n("hPropMm") / 1000)
    tor = dict(steady=torsion(n("tSteady"), d, mat), hump=torsion(n("tHump"), d, mat), limit=torsion(n("tLimit"), d, mat))
    crit = critical_rpm(d, n("spanMm") / 1000, mat, n("propG") / 1000, n("overhangMm") / 1000)
    md = motor_design()

    def speed(eff):
        return _motor.top_speed(md["motor"], md["prop"], md["nMotors"], _motor.steady_amps(md["pack"]), md["pack"], md["hullTable"], md["boat"]["lb"], {**md["drive"], "eff": eff})["mph"]

    return dict(
        g=g, gap=bushing_gap_mm(v, g), tor=tor, crit=crit, twist=twist_deg(n("tSteady"), d, g["lengthM"], mat),
        maxSpanMm=max_span_m(d, n("rpmMax"), mat) * 1000 if n("rpmMax") > 0 else None,
        whirlRatio=n("rpmMax") / crit["rpm"], flexRatio=n("tSteady") / RC_FLEX_REF_NM, flexRatioHump=n("tHump") / RC_FLEX_REF_NM,
        mphThis=speed(n("driveEff")), mphNone=speed(1.0), mphRigid=speed(DRIVE_EFF["rigid"]), mphFlex=speed(DRIVE_EFF["flex"]),
        downLbf=n("thrustLbf") * g["downFraction"], thrustVs15=thrust_factor_vs(g["angleDeg"]),
        capacitySf2=torque_capacity_nm(d, mat, 2),
    )


def calcs(v, r, mat, unit):
    L = make_L(unit)
    f = lambda x, k=2: f"{float(x):.{k}f}"
    g = lambda x: f"{float(x):g}"
    d, span = float(v["dMm"]) / 1000, float(v["spanMm"]) / 1000
    J, I, m_per_m = math.pi * d ** 4 / 32, math.pi * d ** 4 / 64, mat["rho"] * math.pi * d * d / 4
    E = mat["E"] * 1e9
    shear = lambda T: f"τ = 16 T / (π d³) = 16 × {f(T)} / (π × {f(d * 1000, 2)}e-3³) = {f(16 * T / (math.pi * d ** 3) / 1e6, 0)} MPa\nSF = {f(0.25 * mat['uts'], 0)} / {f(16 * T / (math.pi * d ** 3) / 1e6, 0)}"
    w_shaft = (math.pi / span) ** 2 * math.sqrt(E * I / m_per_m)
    hM, run, hP = float(v["hMotorMm"]), float(v["runMm"]), float(v["hPropMm"])
    gg = r["g"]
    max_span = L(r["maxSpanMm"]) if r["maxSpanMm"] is not None else "–"
    return {
        "shaft angle": f"angle = atan((motor height + prop depth) / run)\n      = atan(({g(hM)} + {g(hP)}) / {g(run)}) mm = {f(gg['angleDeg'], 2)}°",
        "shear at steady": shear(float(v["tSteady"])),
        "shear at hump": shear(float(v["tHump"])),
        "shear at motor limit": shear(float(v["tLimit"])),
        "fatigue allowable": f"0.25 × UTS = 0.25 × {mat['uts']} MPa = {f(0.25 * mat['uts'], 0)} MPa\n(endurance ≈ 0.5 UTS, × 0.577 for shear, × ~0.85 surface and size)",
        "yield in shear": f"0.577 × yield = 0.577 × {mat['yield_']} = {f(0.577 * mat['yield_'], 0)} MPa",
        "twist at steady, whole shaft": f"θ = T L / (G J),  J = π d⁴ / 32 = {J:.3e} m⁴\n  = {g(v['tSteady'])} × {f(gg['lengthM'], 3)} / ({mat['G']}e9 × {J:.3e}) = {f(r['twist'] * math.pi / 180, 3)} rad = {f(r['twist'])}°",
        "critical, shaft only": f"ω = (π / L)² √(E I / m)   simply supported, first mode\n  I = π d⁴/64 = {I:.3e} m⁴, m = ρ π d²/4 = {f(m_per_m, 3)} kg/m\n  = (π / {f(span, 3)})² × √({mat['E']}e9 × {I:.3e} / {f(m_per_m, 3)}) = {f(w_shaft, 0)} rad/s\nrpm = ω × 60 / 2π = {f(r['crit']['shaftOnlyRpm'], 0)}",
        "critical with the prop": f"prop as a tip mass on the overhang: ω_p = √(3 E I / (m a³)), m = {g(v['propG'])} g, a = {g(v['overhangMm'])} mm\nDunkerley: 1/ω² = 1/ω_shaft² + 1/ω_prop² → {f(r['crit']['rpm'], 0)} rpm",
        "your max rpm": f"{g(v['rpmMax'])} / {f(r['crit']['rpm'], 0)} = {f(r['whirlRatio'] * 100, 0)}% of critical; design rule: stay under {WHIRL_MARGIN * 100:g}%",
        "longest span at this rpm": f"solve ω = (π/L)² √(EI/m) for L with ω = {g(v['rpmMax'])} rpm / {WHIRL_MARGIN}\nL = π √(√(EI/m) / ω) = {max_span}",
        "span now": f"the span input; the gap the geometry gives is {L(r['gap'])}",
        "shaft length": f"√(run² + drop²) = √({g(run)}² + {g(hM + hP)}²) = {L(gg['lengthM'] * 1000)}",
        "tube exit, aft of coupling": f"run × motor height / (motor height + prop depth) = {g(run)} × {g(hM)} / {g(hM + hP)} = {L(gg['exitFromMotorM'] * 1000)}",
        "tube exit to strut": f"run − exit = {g(run)} − {f(gg['exitFromMotorM'] * 1000, 0)} mm",
        "tube end to strut bushing": f"run / cos(angle) − (exit / cos(angle) + tube beyond hull)\n= {g(run)} / cos {f(gg['angleDeg'], 1)}° − ({f(gg['exitFromMotorM'] * 1000, 0)} / cos {f(gg['angleDeg'], 1)}° + {g(v['tubeOutMm'])}) = {L(r['gap'])}",
        "thrust pushing down": f"T × sin(angle) = {g(v['thrustLbf'])} × sin {f(gg['angleDeg'], 1)}° = {f(r['downLbf'])} lbf",
        "thrust needed vs the 15° run": f"cos 15° / cos {f(gg['angleDeg'], 1)}° = {f(r['thrustVs15'], 4)} → {f((r['thrustVs15'] - 1) * 100)}%  (thrust along the shaft for the same horizontal push; trim coupling not re-run)",
        "efficiency used": f"drive efficiency input = {g(v['driveEff'])}; multiplies the prop's design efficiency in the motor model",
        "top speed, motor page defaults": f"motor model run with the motor page defaults and prop η × {g(v['driveEff'])}",
        "with no drive loss": "same run with drive efficiency 1",
        "rigid 0.95 vs flex 0.90": "same run at 0.95 and at 0.90",
        "your steady torque": f"{g(v['tSteady'])} / {RC_FLEX_REF_NM} = {f(r['flexRatio'])}×",
        "your hump torque": f"{g(v['tHump'])} / {RC_FLEX_REF_NM} = {f(r['flexRatioHump'])}×",
    }


def whirl_chart(v, mat):
    """First critical speed against span, one line per stock diameter, and the point for this shaft with its prop."""
    spans = list(range(50, 601, 10))
    series = [[[s, critical_rpm(d["mm"] / 1000, s / 1000, mat)["rpm"]] for s in spans] for d in DIAMETERS]
    cur = critical_rpm(float(v["dMm"]) / 1000, float(v["spanMm"]) / 1000, mat, float(v["propG"]) / 1000, float(v["overhangMm"]) / 1000)["rpm"]
    return dict(spans=spans, series=series, cur=cur)


def torque_chart(v, mat):
    """Torque a shaft can carry against diameter at SF 1 and SF 2, N·m, 4 to 12 mm."""
    ds = [4 + k * 0.25 for k in range(33)]
    return dict(sf1=[[d, torque_capacity_nm(d / 1000, mat, 1)] for d in ds], sf2=[[d, torque_capacity_nm(d / 1000, mat, 2)] for d in ds])


def page(inputs):
    """What the /shaft page shows for its inputs {v, unit}."""
    v, unit = inputs.get("v", {}), inputs.get("unit", "mm")
    mat = MATERIALS.get(v.get("material"), MATERIALS["17-4PH H900"])
    n = lambda k: _num(v, k)
    ok = all(n(k) > 0 for k in ("dMm", "spanMm", "runMm", "tSteady", "tHump", "tLimit")) and n("rpmMax") >= 0 \
        and all(n(k) == n(k) for k in ("hMotorMm", "hPropMm", "tubeOutMm", "overhangMm", "propG", "driveEff", "thrustLbf"))
    if not ok:
        return dict(valid=False)
    r = solve(v, mat)
    return dict(valid=True, r=r, calc=calcs(v, r, mat, unit), whirl=whirl_chart(v, mat), torque=torque_chart(v, mat), mat=mat,
                propDiaMm=motor_design()["prop"]["D"] * IN, motorMm=MOTOR_MM)
