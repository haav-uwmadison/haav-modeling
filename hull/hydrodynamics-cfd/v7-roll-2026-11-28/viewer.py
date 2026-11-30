"""Interactive 3D playback of the roll test in a desktop window.

    python3 viewer.py            # uses whatever has been synced (run `sh sync_results.sh` first for the latest)
    python3 viewer.py --sync     # sync from the server first
    python3 viewer.py --test     # headless check: renders the first and last frame to results/viewer-test-*.png

Controls: mouse rotate (left drag) / pan (shift+drag) / zoom (scroll), at any time, also while playing.
    space  play / pause          left/right arrows  step one frame
    slider scrub in time         r  stern view (port on the left)    q  starboard-bow quarter view
Frames are cached after first load, so the second pass plays smoothly.
Hull coloured by gauge pressure, water surface by height above the starting waterline.
Roll is positive starboard side down.
"""
import pathlib, subprocess, sys
import numpy as np
import pyvista as pv
import postprocess

HERE = pathlib.Path(__file__).resolve().parent
CASE = HERE / 'results'
WATERLINE = 0.149959576601                   # m, undisturbed free surface
RHO_WATER, RHO_AIR, G = 998.2, 1.196, 9.81
P_MAX = 2.0                          # kPa, fixed colour scale so frames are comparable
H_MAX = 40                           # mm, water-surface colour scale
STERN_VIEW = [(-2.3, 0, 0.42), (0.9, 0, 0.12), (0, 0, 1)]
QUARTER_VIEW = [(3.6, -3.4, 1.4), (0.9, 0, 0.1), (0, 0, 1)]

if '--sync' in sys.argv:
    subprocess.run(['sh', 'sync_results.sh'], cwd=HERE, check=True)

ANIM = CASE / 'postProcessing' / 'animation'
FR = sorted((d for d in ANIM.iterdir() if d.is_dir() and (d / 'hull.vtk').exists()
             and (d / 'freeSurface.vtk').exists()), key=lambda d: float(d.name))
log = CASE / 'log.foamRun'
if not (log.exists() and log.read_bytes()[-200:].rstrip().endswith(b'End')) and len(FR) > 1:
    FR = FR[:-1]                     # newest frame may still have been being written when synced
if not FR:
    sys.exit(f'no animation frames in {ANIM}; run sh sync_results.sh first')

body = postprocess.stitched(CASE, 'rigidBodyState/*/hull.dat')
body_t = np.array([r[0] for r in body])
body_roll = -np.array([r[4] for r in body])          # rigidBodyState angle sign is flipped; + = starboard down
body_pitch = np.array([r[5] for r in body])
body_heave = np.array([(r[3] - postprocess.REST_Z) * 1000 for r in body])


def read_vtk(path):
    """Read OpenFOAM's legacy ASCII VTK surfaces. (VTK's own reader drops the data arrays when a
    value is below the float32 range, e.g. 1.4e-45, which OpenFOAM writes for near-zero numbers.)"""
    tok = path.read_text().split()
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


def load_frame(d, window=(-2, 4, -3, 3)):
    hull = read_vtk(d / 'hull.vtk')
    rho = hull['alpha.water'] * RHO_WATER + (1 - hull['alpha.water']) * RHO_AIR
    hull['pressure_kPa'] = (hull['p_rgh'] - rho * G * hull.points[:, 2]) / 1000
    fs = read_vtk(d / 'freeSurface.vtk').clip_box([*window, -1, 1], invert=False)
    fs['elevation_mm'] = (fs.points[:, 2] - WATERLINE) * 1000
    return hull, fs


def label(d):
    t = float(d.name)
    if not len(body_t):
        return f't = {t:4.2f} s'
    k = int(np.argmin(abs(body_t - t)))
    return (f't = {t:4.2f} s   current {postprocess.current_at(CASE, t):4.1f} mph   roll {body_roll[k]:+5.1f}°'
            f'   heave {body_heave[k]:+5.1f} mm   pitch {body_pitch[k]:4.2f}°')


cache = {}
state = dict(i=0, playing=False)


def get(i):
    if i not in cache:
        cache[i] = load_frame(FR[i])
    return cache[i]


p = pv.Plotter(window_size=(1400, 820), title='v7 hull — roll test (5 mph side-current pulse)',
               off_screen='--test' in sys.argv)


def show(i):
    state['i'] = i
    hull, fs = get(i)
    p.add_mesh(fs, name='water', scalars='elevation_mm', cmap='RdBu_r', clim=(-H_MAX, H_MAX), opacity=0.85,
               scalar_bar_args=dict(title='water surface (mm)', position_x=0.05, position_y=0.05, width=0.3))
    p.add_mesh(hull, name='hull', scalars='pressure_kPa', cmap='viridis', clim=(0, P_MAX),
               scalar_bar_args=dict(title='hull pressure (kPa)', position_x=0.62, position_y=0.05, width=0.3))
    p.add_text(label(FR[i]) + ('   ▶' if state['playing'] else ''), name='label', font_size=12)
    p.render()


def on_slider(value):
    i = int(round(value))
    if i != state['i']:
        show(i)


spacing = (float(FR[-1].name) - float(FR[0].name)) / max(1, len(FR) - 1)
slider = p.add_slider_widget(on_slider, [0, len(FR) - 1], value=0, title=f'frame ({spacing:.3f} s apart)',
                             pointa=(0.3, 0.86), pointb=(0.95, 0.86), style='modern', fmt='%.0f')


def step(k):
    i = (state['i'] + k) % len(FR)
    slider.GetRepresentation().SetValue(i)
    show(i)


def toggle():
    state['playing'] = not state['playing']
    show(state['i'])


def view(cam):
    p.camera_position = cam
    p.render()


def tick(_step):
    if state['playing']:
        step(1)


p.add_key_event('space', toggle)
p.add_key_event('Right', lambda: step(1))
p.add_key_event('Left', lambda: step(-1))
p.add_key_event('r', lambda: view(STERN_VIEW))
p.add_key_event('q', lambda: view(QUARTER_VIEW))

show(0)
p.camera_position = STERN_VIEW

if '--test' in sys.argv:
    for i in (0, len(FR) - 1):
        slider.GetRepresentation().SetValue(i); show(i); p.screenshot(str(CASE / f'viewer-test-{i}.png'))
    print('rendered', len(FR), 'frames available')
    sys.exit(0)

p.add_timer_event(max_steps=10**9, duration=50, callback=tick)   # ~20 frames/s when playing (frames 0.025 s apart)
print(f'{len(FR)} frames, t = {FR[0].name} … {FR[-1].name} s.  '
      'Space = play/pause, arrows = step, r = stern view, q = quarter view.')
p.show()
