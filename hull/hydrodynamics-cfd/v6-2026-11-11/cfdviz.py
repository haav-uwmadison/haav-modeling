"""Shared loading/rendering helpers for the v6 CFD ramp outputs (used by viewer.py)."""
import csv
import pathlib
import numpy as np
import pyvista as pv
import postprocess

HERE = pathlib.Path(__file__).resolve().parent
CASE = HERE / 'results'   # 0-16 s ramp to 20 mph + 16-24 s continuation to 30 mph (sync_results.sh)
WATERLINE = 0.1608
RHO_WATER, RHO_AIR, G = 998.2, 1.196, 9.81
SIDE_VIEW = [(-2.2, -3.6, 1.4), (0.9, 0, 0.1), (0, 0, 1)]


def read_vtk(path):
    """Read OpenFOAM's legacy ASCII VTK surfaces. (VTK's own reader drops the data arrays when a
    value is below the float32 range, e.g. 1.4e-45, which OpenFOAM writes for near-zero numbers.)"""
    tok = pathlib.Path(path).read_text().split()
    i = tok.index('POINTS'); n = int(tok[i + 1])
    pts = np.array(tok[i + 3:i + 3 + 3 * n], float).reshape(n, 3)
    j = tok.index('POLYGONS'); size = int(tok[j + 2])
    mesh = pv.PolyData(pts, np.array(tok[j + 3:j + 3 + size], int))
    k = tok.index('FIELD') + 3
    for _ in range(int(tok[k - 1])):
        name, ncomp, ntup = tok[k], int(tok[k + 1]), int(tok[k + 2])
        vals = np.array(tok[k + 4:k + 4 + ncomp * ntup], float)
        mesh[name] = vals.reshape(ntup, ncomp) if ncomp > 1 else vals
        k += 4 + ncomp * ntup
    return mesh


def frames(case=CASE):
    anim = case / 'postProcessing' / 'animation'
    fr = sorted((d for d in anim.iterdir() if d.is_dir()), key=lambda d: float(d.name))
    log = postprocess.solver_log(case)
    finished = log is not None and log.read_text(errors='replace').rstrip().endswith('End')
    return fr if finished else fr[:-1]   # newest frame may still be being written


def load_frame(d, window=(-4, 4, -2.5, 0.01)):
    """Whole boat (half model mirrored); hull gauge pressure in kPa, water-surface elevation in mm."""
    hull = read_vtk(d / 'hull.vtk')
    rho = hull['alpha.water'] * RHO_WATER + (1 - hull['alpha.water']) * RHO_AIR
    hull['pressure_kPa'] = (hull['p_rgh'] - rho * G * hull.points[:, 2]) / 1000
    hull = hull.merge(hull.reflect((0, 1, 0), point=(0, 0, 0)))
    fs = read_vtk(d / 'freeSurface.vtk').clip_box([*window, -1, 1], invert=False)
    fs['elevation_mm'] = (fs.points[:, 2] - WATERLINE) * 1000
    fs = fs.merge(fs.reflect((0, 1, 0), point=(0, 0, 0)))
    return hull, fs


INCH = 0.0254
BEAM_IN = 16.0
WETTED_COLUMNS = ['time_s', 'wetted_area_in2', 'bottom_wetted_area_in2', 'keel_wetted_in', 'chine_wetted_in', 'lambda']


def wetted(path):
    """Wetted surface of one half-model hull frame, as whole-boat values in inches.

    A face counts by its water fraction (alpha.water), so the areas include spray and side wetting.
    Bottom faces are those whose normal points up into the hull (the deck and topsides don't).
    Keel and chine wetted lengths run from the transom to the most forward bottom face along the
    keel line and along the chine edge with alpha.water > 0.5. Spray sheets and the ~8 mm interface
    smearing make the CFD chine length read longer than the theoretical spray-root crossing."""
    h = read_vtk(path).compute_normals(cell_normals=True, point_normals=False,
                                       auto_orient_normals=False, consistent_normals=False)
    h = h.compute_cell_sizes(length=False, volume=False)
    c = h.cell_centers().points
    area = h['Area']
    a = h.point_data_to_cell_data()['alpha.water']
    bottom = h['Normals'][:, 2] > 0.5
    pts, wet = c[bottom], a[bottom] > 0.5
    stations = np.round((pts[:, 0] - pts[:, 0].min()) / 0.01).astype(int)   # 10 mm stations
    keel, chine = [], []
    for s in np.unique(stations):
        m = np.where(stations == s)[0]
        half_beam = -pts[m, 1]
        if half_beam.min() < 0.015:
            k = m[half_beam < half_beam.min() + 0.012]
            keel.append((pts[k].mean(axis=0), wet[k].any()))
        k = m[half_beam > half_beam.max() - 0.012]
        chine.append((pts[k].mean(axis=0), wet[k].any()))

    def length(line):   # transom to the most forward wetted point, measured along the line
        line.sort(key=lambda r: r[0][0])
        ahead = [p for p, w in line if w]
        return float(np.linalg.norm(ahead[-1] - line[0][0])) / INCH if ahead else 0.0

    lk, lc = length(keel), length(chine)
    return dict(wetted_area_in2=2 * float(np.sum(area * a)) / INCH**2,
                bottom_wetted_area_in2=2 * float(np.sum(area * a * bottom)) / INCH**2,
                keel_wetted_in=lk, chine_wetted_in=lc, lambda_=(lk + lc) / 2 / BEAM_IN)


def wetted_history(case=CASE):
    """Wetted surface for every animation frame, cached in <case>/wetted.csv (only new frames are read)."""
    cache = case / 'wetted.csv'
    done = {}
    if cache.exists():
        for r in csv.DictReader(open(cache)):
            done[float(r['time_s'])] = r
    for d in frames(case):
        t = float(d.name)
        if t not in done:
            w = wetted(d / 'hull.vtk')
            done[t] = dict(time_s=t, **{k.rstrip('_'): v for k, v in w.items()})
    rows = [done[t] for t in sorted(done)]
    with open(cache, 'w', newline='') as fh:
        wr = csv.DictWriter(fh, fieldnames=WETTED_COLUMNS)
        wr.writeheader(); wr.writerows(rows)
    return {k: np.array([float(r[k]) for r in rows]) for k in WETTED_COLUMNS}


class Labeller:
    def __init__(self, case=CASE):
        self.case = case
        body = postprocess.stitched(case, 'rigidBodyState/*/hull.dat')
        self.t = np.array([r[0] for r in body]); self.trim = np.array([r[5] for r in body])
        self.rise = np.array([(r[3] - postprocess.REST_Z) * 1000 for r in body])

    def __call__(self, d):
        t = float(d.name); k = np.argmin(abs(self.t - t))
        return (f't = {t:5.2f} s    {postprocess.speed_at(self.case, t):5.2f} mph    '
                f'trim {self.trim[k]:4.1f}°    rise {self.rise[k]:+5.1f} mm')
