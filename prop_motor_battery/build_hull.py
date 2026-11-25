"""Build prop_motor_battery/haav/data/hull.json from the hull/ tree.

Runs the Savitsky engine (hull/hydrodynamics-savitsky) for the v4 and v6 hulls at a grid of weights,
and collects the saved v6 sensitivity study, the v6 CFD ramp run and the v6 hydrostatics. Nothing here
re-derives physics: it calls the engine and reads its result files. The haav package and the site read
the file it writes; re-run it after any hull change:

    .venv/bin/python prop_motor_battery/build_hull.py
"""
import csv, json, pathlib, statistics, sys, datetime

ROOT = pathlib.Path(__file__).resolve().parents[1]
OUT = ROOT / "prop_motor_battery/haav/data/hull.json"
sys.path.insert(0, str(ROOT / "hull/hydrodynamics-savitsky"))
import savitsky_sensitivity as ss  # noqa: E402

LB = 0.45359237
WEIGHTS_LB = [80, 100, 125, 153.595, 160, 180, 200]
SPEEDS = list(range(5, 51))

VERSIONS = {
    "v4": dict(label="v4 (2026-10-30)", inputs="hull/hydrodynamics-savitsky/v4-2026-10-30/savitsky-inputs.json",
               dims={"length_in": 72, "beam_in": 14, "deadrise_deg": 20, "thrust_angle_deg": 15}),
    "v6": dict(label="v6 (2026-11-11)", inputs="hull/hydrodynamics-savitsky/v6-2026-11-11/savitsky-inputs.json",
               dims={"length_in": 72, "beam_in": 16, "deadrise_deg": 15, "thrust_angle_deg": 11,
                     "overall_width_in": 20.341, "height_in": 12, "main_v_width_in": 14.0076,
                     "outer_chine_chord_deg": 12.6088, "reverse_chine_in": 1.0, "reverse_chine_deg": -5}),
}


def weight_grid(engine, cfg):
    inputs = cfg["inputs"]
    out = {}
    for lb in WEIGHTS_LB:
        rows = ss.run_curves(engine, dict(inputs, mass_kg=lb * LB), SPEEDS, cfg)
        out[str(lb)] = [[r["speed_mph"], round(r["resistance_n"], 2), round(r["thrust_n"], 2), round(r["trim_deg"], 3)]
                        for r in rows if "trim_deg" in r and "resistance_n" in r]
    return out


def num(x):
    try:
        return float(x)
    except (TypeError, ValueError):
        return None


def study_curves(folder):
    rows = list(csv.DictReader(open(folder / "curves.csv")))
    def pick(r):
        return [num(r["speed_mph"]), num(r["resistance_n"]), num(r["thrust_n"]), num(r["trim_deg"]),
                num(r["porpoising_margin_deg"]), r["status"], r["screen_ok"] == "True"]
    baseline = [pick(r) for r in rows if r["parameter"] == ""]
    params = {}
    for r in rows:
        if r["parameter"] == "":
            continue
        p = params.setdefault(r["parameter"], {"baseline": num(r["parameter_baseline"]), "variants": {}})
        v = p["variants"].setdefault(r["parameter_value"], {"value": num(r["parameter_value"]), "label": r["scenario"], "rows": []})
        v["rows"].append(pick(r))
    for p in params.values():
        p["variants"] = sorted(p["variants"].values(), key=lambda v: v["value"])
    study = json.loads((folder / "study.json").read_text())
    return {"folder": str(folder.relative_to(ROOT)), "created": study.get("created_utc") or study.get("created"),
            "cases": len(params) and sum(len(p["variants"]) for p in params.values()) + 1, "baseline": baseline, "parameters": params}


def cfd_ramp(case):
    rows = list(csv.DictReader(open(case / "results-ramp20/results.csv")))
    bins = {}
    for r in rows:
        t = float(r["time_s"])
        if t < 1.0:          # the first second is the rest test
            continue
        b = round(float(r["speed_mph"]) * 2) / 2
        bins.setdefault(b, []).append(r)
    out = []
    for b in sorted(bins):
        g = bins[b]
        med = lambda k: round(statistics.median(float(x[k]) for x in g), 3)
        out.append([b, med("drag_N"), med("trim_deg"), med("rise_mm"), med("lift_N"), med("pressure_drag_N"), med("friction_drag_N")])
    return {"case": str(case.relative_to(ROOT)), "columns": ["mph", "drag_N", "trim_deg", "rise_mm", "lift_N", "pressure_drag_N", "friction_drag_N"],
            "note": "Trial 1 ramp to 20 mph, free heave and pitch, whole-boat forces (half model doubled). Transient: the boat is still accelerating at every point, so drag runs high of a steady value.",
            "rows": out}


def hydrostatics(folder):
    h = next(csv.DictReader(open(folder / "hydrostatics.csv")))
    study = json.loads((folder / "study.json").read_text())
    comps = [{"id": c["component_id"], "label": c["label"].split(" (")[0], "lb": c["mass_lbs"], "x_in": c["cg_x_in"], "y_in": c["cg_y_in"], "z_in": c["cg_z_in"]}
             for c in study["included_components"]]
    excluded = [c for c in csv.DictReader(open(ROOT / "hull/hydrostatics/v6-2026-11-11/component-masses.csv")) if not c["mass_lbs"]]
    return {"folder": str(folder.relative_to(ROOT)), "mass_lb": float(h["mass_lb"]), "draft_aft_in": float(h["draft_aft_in"]),
            "draft_mid_in": float(h["draft_midship_in"]), "draft_fwd_in": float(h["draft_forward_in"]), "trim_deg": float(h["trim_bow_down_deg"]),
            "freeboard_min_in": float(h["freeboard_min_in"]), "waterline_in": float(h["waterline_length_in"]), "wetted_area_in2": float(h["wetted_area_in2"]),
            "gm_in": float(h["gm_transverse_in"]), "cg_in": study["cg_cad_in"], "components": comps, "excluded": [c["component"] for c in excluded]}


def sections():
    return [{k: float(v) for k, v in r.items()} for r in csv.DictReader(open(ROOT / "hull/hydrodynamics-savitsky/v6-2026-11-11/sections.csv"))]


def main():
    engine, fingerprint = ss.load_engine()
    versions = {}
    for key, v in VERSIONS.items():
        cfg, _ = ss.load_baseline(ROOT / v["inputs"])
        i = cfg["inputs"]
        versions[key] = {"label": v["label"], "inputs": v["inputs"], "dims": v["dims"],
                         "baseline": {"mass_lb": round(i["mass_kg"] / LB, 3), "lcg_in": round(i["lcg_m"] / 0.0254, 3), "vcg_in": round(i["vcg_m"] / 0.0254, 3),
                                      "thrust_angle_deg": i["thrust_angle_deg"]},
                         "geometry_warning": cfg.get("geometry_warning", ""), "weights": weight_grid(engine, cfg)}
    studies = sorted((ROOT / "hull/hydrodynamics-savitsky/v6-2026-11-11/results/sensitivity").glob("study-*"))
    out = {
        "generated": datetime.datetime.now(datetime.timezone.utc).isoformat(timespec="seconds"),
        "engine_fingerprint": fingerprint,
        "versions": versions,
        "study": study_curves(studies[-1]),
        "cfd": cfd_ramp(ROOT / "hull/hydrodynamics-cfd/v6-2026-11-11"),
        "hydrostatics": hydrostatics(sorted((ROOT / "hull/hydrostatics/v6-2026-11-11/results").glob("navaltoolbox-*"))[-1]),
        "sections": sections(),
    }
    OUT.write_text(json.dumps(out, separators=(",", ":")))
    print(f"wrote {OUT.relative_to(ROOT)}: {OUT.stat().st_size // 1024} kB; v6 160 lb 30 mph:", [r for r in versions['v6']['weights']['160'] if r[0] == 30], "cfd bins", len(out['cfd']['rows']))


if __name__ == "__main__":
    main()
