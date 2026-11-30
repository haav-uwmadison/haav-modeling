"""Read rigid-body motion and hull forces for the v7 roll test (side-current pulse, no forward speed).

Usage:
    python3 postprocess.py watch <case>      # watchdog: exit 1 (and print why) if the run has gone wrong
    python3 postprocess.py summary <case>    # results.csv, results.png and roll-summary.json

Full boat, so forces and moments are whole-boat values (about the rest CG). Frame: x forward from
the transom, y to port, z up. The current flows from starboard (-y) to port (+y).
Roll is positive starboard-side-down (right-handed about +x); pitch positive bow up.
rigidBodyState writes its orientation angles with the opposite sign to its angular velocity (its pitch
is positive bow up, i.e. left-handed about +y), so roll here is minus its x angle.
"""
import csv, json, math, pathlib, sys

REST_Z = 0.143881296956          # m, CG height at the start (static rest attitude)
WATERLINE = 0.149959576601

# watchdog limits
LEVEL_TOL = 0.06           # m; far-field free-surface change that stops the run
Z_BAND = (0.05, 0.40)      # m; CG height
ROLL_LIMIT = 45.0          # deg; past this the boat is going over and the deforming mesh will fail
PITCH_BAND = (-15.0, 20.0) # deg
MIN_DT = 1e-6              # s; time-step collapse = divergence


def rows(path):
    out = []
    for line in open(path):
        if line.startswith('#') or not line.strip():
            continue
        vals = line.replace('(', ' ').replace(')', ' ').split()
        try:
            out.append([float(v) for v in vals])
        except ValueError:
            continue
    return out


def stitched(case, pattern):
    """Rows of one output across restart segments, joined end to end (later segments win)."""
    out = []
    for f in sorted((pathlib.Path(case) / 'postProcessing').glob(pattern), key=lambda p: float(p.parent.name)):
        start = float(f.parent.name)
        out = [r for r in out if r[0] < start] + rows(f)
    return out


def current_at(case, t):
    pts = [(float(r['time_s']), float(r['current_mph'])) for r in csv.DictReader(open(pathlib.Path(case) / 'current-schedule.csv'))]
    for (t0, v0), (t1, v1) in zip(pts, pts[1:]):
        if t0 <= t <= t1:
            return v0 + (v1 - v0) * (t - t0) / (t1 - t0)
    return pts[-1][1]


def pulse_end(case):
    """First schedule time after the pulse at which the current is back to the creep value."""
    pts = [(float(r['time_s']), float(r['current_mph'])) for r in csv.DictReader(open(pathlib.Path(case) / 'current-schedule.csv'))]
    base = pts[0][1]
    last_on = max(i for i, (_, v) in enumerate(pts) if v > base * 1.001)
    return pts[last_on + 1][0]


def load(case):
    case = pathlib.Path(case)
    return case, stitched(case, 'rigidBodyState/*/hull.dat'), stitched(case, 'forces/*/forces.dat')


def table(case):
    case, body, force = load(case)
    fmap = {r[0]: r for r in force}
    out = []
    for r in body:
        f = fmap.get(r[0])
        if f is None:
            continue
        t = r[0]
        out.append(dict(time_s=t, current_mph=current_at(case, t), roll_deg=-r[4], pitch_deg=r[5],
                        heave_mm=(r[3] - REST_Z) * 1000, roll_rate_deg_s=r[10],
                        side_force_N=f[2] + f[5], vertical_force_N=f[3] + f[6],
                        roll_moment_Nm=f[7] + f[10]))
    return case, out


def roll_analysis(case, out):
    """Peak heel, and period and damping of the free rocking after the pulse (from roll zero crossings)."""
    t_free = pulse_end(case)
    t = [o['time_s'] for o in out]; phi = [o['roll_deg'] for o in out]
    res = dict(pulse_end_s=t_free, t_end_s=t[-1] if t else None)
    if not out:
        return res
    k = max(range(len(phi)), key=lambda i: abs(phi[i]))
    res.update(peak_heel_deg=phi[k], peak_heel_time_s=t[k])
    free = [(ti, p) for ti, p in zip(t, phi) if ti >= t_free]
    if len(free) < 10:
        return res
    mean = sum(p for _, p in free[len(free) // 2:]) / (len(free) - len(free) // 2)   # settled offset (off-centre CG)
    ups = [free[i][0] + (free[i + 1][0] - free[i][0]) * (mean - free[i][1]) / (free[i + 1][1] - free[i][1])
           for i in range(len(free) - 1) if free[i][1] < mean <= free[i + 1][1]]
    peaks = []          # successive extremes between crossings
    cross = [i for i in range(len(free) - 1) if (free[i][1] - mean) * (free[i + 1][1] - mean) < 0]
    for a, b in zip(cross, cross[1:]):
        seg = free[a + 1:b + 1]
        if seg:
            peaks.append(max(seg, key=lambda x: abs(x[1] - mean)))
    res['settled_roll_deg'] = mean
    res['peaks'] = [dict(time_s=round(ti, 4), roll_deg=round(p, 3)) for ti, p in peaks]
    if len(ups) >= 2:
        res['roll_period_s'] = (ups[-1] - ups[0]) / (len(ups) - 1)
    amps = [abs(p - mean) for _, p in peaks]
    decs = [math.log(a0 / a1) for a0, a1 in zip(amps, amps[2:]) if a0 > 0 and a1 > 0]   # same-side peaks, one period apart
    if decs:
        d = sum(decs) / len(decs)
        res['log_decrement'] = d
        res['damping_ratio'] = d / math.sqrt(4 * math.pi ** 2 + d * d)
    return res


def summary(case):
    case, out = table(case)
    if not out:
        raise ValueError('No matched body/force samples available yet.')
    with open(case / 'results.csv', 'w', newline='') as fh:
        w = csv.DictWriter(fh, fieldnames=list(out[0]))
        w.writeheader(); w.writerows(out)
    res = roll_analysis(case, out)
    (case / 'roll-summary.json').write_text(json.dumps(res, indent=2))
    try:
        import matplotlib; matplotlib.use('Agg')
        import matplotlib.pyplot as plt
        t = [o['time_s'] for o in out]
        fig, ax = plt.subplots(4, 1, figsize=(9, 11), sharex=True)
        ax[0].plot(t, [o['current_mph'] for o in out]); ax[0].set_ylabel('Side current (mph)')
        ax[1].plot(t, [o['roll_deg'] for o in out]); ax[1].set_ylabel('Roll, stbd down (deg)')
        ax[2].plot(t, [o['heave_mm'] for o in out], label='heave (mm)')
        ax[2].plot(t, [o['pitch_deg'] * 10 for o in out], label='pitch x10 (deg)'); ax[2].legend()
        ax[3].plot(t, [o['side_force_N'] for o in out], label='side force (N)')
        ax[3].plot(t, [o['roll_moment_Nm'] * 10 for o in out], label='roll moment x10 (N m)'); ax[3].legend()
        for a in ax:
            a.grid(alpha=.3); a.axvline(res['pulse_end_s'], color='k', ls=':', lw=.8)
        ax[-1].set_xlabel('Simulated time (s)')
        fig.suptitle('v7 hull roll test: side-current pulse, no forward speed (OpenFOAM 14, full boat)')
        fig.tight_layout(); fig.savefig(case / 'results.png', dpi=130)
    except Exception as e:  # plots are optional; CSV is the record
        print('plotting skipped:', e)
    print(json.dumps({k: v for k, v in res.items() if k != 'peaks'}, indent=1))
    print(f'wrote {case / "results.csv"} ({len(out)} rows)')
    return 0


def surface_height(path):
    pts = []
    for line in open(path):
        v = line.split()
        if len(v) >= 2 and not line.startswith('#'):
            pts.append((float(v[0]), float(v[1])))
    pts.sort()
    for (z0, a0), (z1, a1) in zip(pts[::-1][1:], pts[::-1]):   # scan downward from the top
        if a0 >= 0.5 > a1:
            return z0 + (z1 - z0) * (a0 - 0.5) / (a0 - a1)
    return None


def watch(case):
    """Return non-zero (and print why) if the running case has gone wrong."""
    case = pathlib.Path(case)
    problems = []
    wl = case / 'postProcessing' / 'waterLevel'
    if wl.exists():
        times = sorted((d for d in wl.iterdir() if d.is_dir()), key=lambda d: float(d.name))
        if times:
            latest = times[-1]
            for name in ('upstream', 'downstream'):
                f = next(latest.glob(f'{name}*.xy'), None)
                h = surface_height(f) if f else None
                if h is not None and abs(h - WATERLINE) > LEVEL_TOL:
                    problems.append(f'{name} water level {h:.3f} m at t={latest.name} '
                                    f'(start {WATERLINE}, limit +/-{LEVEL_TOL})')
    body = stitched(case, 'rigidBodyState/*/hull.dat')
    if body:
        t, z, roll, pitch = body[-1][0], body[-1][3], -body[-1][4], body[-1][5]
        if not Z_BAND[0] < z < Z_BAND[1]:
            problems.append(f'CG height {z:.3f} m at t={t:.3f} outside {Z_BAND}')
        if abs(roll) > ROLL_LIMIT:
            problems.append(f'roll {roll:.1f} deg at t={t:.3f} beyond +/-{ROLL_LIMIT} (going over)')
        if not PITCH_BAND[0] < pitch < PITCH_BAND[1]:
            problems.append(f'pitch {pitch:.2f} deg at t={t:.3f} outside {PITCH_BAND}')
    log = case / 'log.foamRun'
    if log.exists():
        with open(log, 'rb') as fh:
            fh.seek(0, 2); fh.seek(max(0, fh.tell() - 200000))
            dts = [l for l in fh.read().decode(errors='replace').splitlines() if l.startswith('deltaT')]
        if dts and float(dts[-1].split('=')[1]) < MIN_DT:
            problems.append(f'time step collapsed to {dts[-1].split("=")[1].strip()} s')
    for p in problems:
        print(p)
    return 1 if problems else 0


if __name__ == '__main__':
    mode, case = sys.argv[1], sys.argv[2]
    sys.exit({'summary': summary, 'watch': watch}[mode](case))
