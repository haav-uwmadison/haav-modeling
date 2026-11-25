"""Speed sweeps and sensitivity reporting; equations come from current-hull.ipynb.

No archive dependency and no copied hydrodynamic formulas. Uses the standard
library; pandas/matplotlib are only needed by the notebook that displays results.
"""
from pathlib import Path
import ast
import copy
import csv
from datetime import datetime, timezone
import hashlib
import json
import math

ROOT = next(p for p in Path(__file__).resolve().parents if (p / 'prop_motor_battery').is_dir())
NOTEBOOK = ROOT / 'hull/hydrodynamics-savitsky/engine/current-hull.ipynb'
DEFAULT_INPUTS = ROOT / 'hull/hydrodynamics-savitsky/engine/current-hull-inputs.json'
FUNCTIONS = ('validate', 'geometry_and_lift', 'forces', 'vertical_balance', 'solve', 'run_sweep')
MPH_TO_M_S = 0.44704
PORPOISING_FILE = Path(__file__).parent / 'engine/porpoising-1964.json'


def porpoising_reference():
    """Approximate Figure 18 readings with provenance, not an analytic fit."""
    return json.loads(PORPOISING_FILE.read_text())


def porpoising_limit(x, deadrise_deg, reference=None):
    """Interpolate critical trim in degrees; return None outside traced data."""
    ref = reference if reference is not None else porpoising_reference()
    grid = ref['x']
    betas = sorted(float(b) for b in ref['curves_deg'])
    if (not all(isinstance(v, (int, float)) and math.isfinite(v)
                for v in (x, deadrise_deg)) or
            not grid[0] <= x <= grid[-1] or
            not betas[0] <= deadrise_deg <= betas[-1]):
        return None

    def interpolate(value, coordinates, values):
        for i in range(1, len(coordinates)):
            if value <= coordinates[i]:
                fraction = (value - coordinates[i-1]) / (coordinates[i] - coordinates[i-1])
                return values[i-1] + fraction * (values[i] - values[i-1])
        return values[-1]

    limits = [interpolate(x, grid, ref['curves_deg'][f'{beta:g}']) for beta in betas]
    return interpolate(deadrise_deg, betas, limits)


def porpoising_point(row, reference=None):
    """Screen one SI solver row without altering the equilibrium solution.

    Use the solved hull lift (cl_deadrise), which accounts for vertical thrust.
    Unsolved/outside-screen rows and untraced chart coordinates are not classified.
    The near-boundary band is a reading aid, not a validated uncertainty interval.
    """
    ref = reference if reference is not None else porpoising_reference()
    result = dict(porpoising_x=None, porpoising_limit_deg=None,
                  porpoising_margin_deg=None, porpoising_status='not_solved')
    cl = row.get('cl_deadrise')
    if (not row.get('solved') or not isinstance(cl, (int, float)) or
            not math.isfinite(cl) or cl < 0):
        return result
    x = math.sqrt(cl / 2)
    result['porpoising_x'] = x
    beta = row.get('input__deadrise_deg')
    limit = porpoising_limit(x, beta, ref)
    result['porpoising_limit_deg'] = limit
    if not row.get('screen_ok'):
        result['porpoising_status'] = 'outside_empirical_screen'
    elif not isinstance(beta, (int, float)) or not math.isfinite(beta) or not 0 <= beta <= 20:
        result['porpoising_status'] = 'outside_deadrise_range'
    elif limit is None:
        result['porpoising_status'] = 'outside_chart_range'
    else:
        margin = limit - row['trim_deg']
        result['porpoising_margin_deg'] = margin
        result['porpoising_status'] = ('near_boundary' if abs(margin) <= ref['reading_tolerance_deg']
                                       else 'below_boundary' if margin > 0 else 'above_boundary')
    return result


def plot_porpoising(rows, *, labels=None, colors=None, baseline_deadrise_deg=15):
    """Return Figure 18 overlay and speed-margin plot for selected SI study rows.

    Matplotlib is imported only for plotting. Dashed operating paths mark solver
    points outside its empirical screen. Margin gaps mean no supported estimate.
    """
    import matplotlib.pyplot as plt
    ref = porpoising_reference()
    labels, colors = labels or {}, colors or {}
    fig, (chart, margins) = plt.subplots(1, 2, figsize=(14, 5.5), constrained_layout=True)
    grid = ref['x']
    for beta, values in ref['curves_deg'].items():
        chart.plot(grid, values, color='0.5', linewidth=1.2)
        chart.annotate(f'{beta}°', (grid[-1], values[-1]), xytext=(5, 0),
                       textcoords='offset points', fontsize=9, color='0.4')
    limits = [porpoising_limit(x, baseline_deadrise_deg, ref) for x in grid]
    if all(v is not None for v in limits):
        chart.plot(grid, limits, color='0.5', linewidth=1.2,
                   label=f'{baseline_deadrise_deg:g}° boundary (interpolated)')
    groups = {}
    for row in rows:
        groups.setdefault(row['scenario'], []).append({**row, **porpoising_point(row, ref)})
    for name, points in groups.items():
        points.sort(key=lambda r: r['speed_mph'])
        label = labels.get(name, name)
        color = colors.get(name, 'black' if name == 'baseline' else None)
        width = 2.5 if name == 'baseline' else 1.2
        # NaNs preserve gaps: never join across missing/unsupported speed points.
        path = [r['porpoising_x'] if r['porpoising_x'] is not None and
                grid[0] <= r['porpoising_x'] <= grid[-1] else math.nan for r in points]
        trim = [r.get('trim_deg', math.nan) if r.get('screen_ok') else math.nan for r in points]
        line, = chart.plot(path, trim, color=color, linewidth=width, label=label)
        color = line.get_color()
        chart.plot(path, [r.get('trim_deg', math.nan) if not r.get('screen_ok') else math.nan
                          for r in points], '--', color=color, alpha=.5)
        margins.plot([r['speed_mph'] for r in points],
                     [r['porpoising_margin_deg'] if r['porpoising_margin_deg'] is not None
                      else math.nan for r in points], color=color, linewidth=width, label=label)
        if name == 'baseline':
            for row, x in zip(points, path):
                if math.isfinite(x) and row.get('screen_ok') and row['speed_mph'] % 5 == 0:
                    chart.scatter([x], [row['trim_deg']], color=color, s=22, zorder=5)
                    chart.annotate(f"{row['speed_mph']:g} mph", (x, row['trim_deg']),
                                   xytext=(6, -15), textcoords='offset points', fontsize=8)
    chart.set(xlim=(.10, .35), ylim=(0, 12), xlabel=r'$\sqrt{C_L/2}$',
              ylabel='Running trim / limiting trim (deg)', title='Savitsky 1964 · Figure 18')
    chart.text(.105, 11.5, 'Above your deadrise boundary: porpoising predicted', fontsize=8)
    chart.text(.105, .35, 'Below your deadrise boundary: stable side of empirical limit', fontsize=8)
    margins.axhline(0, color='0.4', linewidth=1)
    margins.axhspan(-ref['reading_tolerance_deg'], ref['reading_tolerance_deg'],
                    color='0.5', alpha=.1)
    margins.set(xlabel='Speed (mph)', ylabel='Limiting trim − running trim (deg)',
                title='Trim margin · positive is below boundary')
    margins.margins(y=.18)
    margins.text(.02, .98, 'Gaps: unsolved, outside solver screen, or outside traced chart/deadrise range.\n'
                 'Each variant uses its own deadrise boundary.', transform=margins.transAxes,
                 va='top', fontsize=8)
    for ax in (chart, margins):
        ax.grid(alpha=.2)
    chart.legend(fontsize=8, loc='upper left', bbox_to_anchor=(0, .91))
    fig.suptitle('Approximate chart readings · prismatic hull screen; reverse chines / rocker unresolved', fontsize=11)
    return fig


def load_engine():
    """Load only named function definitions, never notebook top-level code."""
    notebook = json.loads(NOTEBOOK.read_text())
    definitions = {}
    sources = []
    for cell in notebook['cells']:
        if cell['cell_type'] != 'code':
            continue
        source = ''.join(cell['source'])
        for node in ast.parse(source).body:
            if isinstance(node, ast.FunctionDef) and node.name in FUNCTIONS:
                if node.name in definitions:
                    raise ValueError(f'Duplicate engine function: {node.name}')
                definitions[node.name] = node
                sources.append(ast.get_source_segment(source, node))
    if set(definitions) != set(FUNCTIONS):
        raise ValueError('Notebook engine functions have changed; review the adapter.')
    config = json.loads(DEFAULT_INPUTS.read_text())
    namespace = {'math': math, 'config': config, 'G': 9.8066,
                 'MPH_TO_M_S': MPH_TO_M_S, 'IN_TO_M': .0254,
                 'N_PER_LBF': 4.4482216152605}
    for name in FUNCTIONS:
        exec(compile(ast.Module(body=[definitions[name]], type_ignores=[]),
                     str(NOTEBOOK), 'exec'), namespace)
    return namespace, hashlib.sha256('\n'.join(sources).encode()).hexdigest()


def refresh_component_loading(config):
    """Return current mass/CG from the referenced CSV; never change saved studies implicitly.

    CAD axes: X transverse, Y forward of transom, Z above aft keel; CSV uses
    pounds and inches. Blank masses retain the existing partial-loading policy.
    Geometry and the separately reviewed shaft/thrust line are unchanged.
    """
    updated = copy.deepcopy(config)
    source = ROOT / updated['loading_source']['path']
    included, excluded = [], []
    with source.open(newline='') as stream:
        for line, row in enumerate(csv.DictReader(stream), 2):
            fields = ['mass_lbs', 'cg_x_in', 'cg_y_in', 'cg_z_in']
            if not (row.get('mass_lbs') or '').strip():
                if any((row.get(k) or '').strip() for k in fields[1:]):
                    raise ValueError(f'{source.name}:{line}: CG supplied without mass.')
                excluded.append(dict(csv_line=line, **row))
                continue
            try:
                values = [float(row[k]) for k in fields]
            except (ValueError, TypeError, KeyError) as exc:
                raise ValueError(f'{source.name}:{line}: supply mass and all three CG coordinates.') from exc
            if values[0] <= 0 or not all(math.isfinite(v) for v in values):
                raise ValueError(f'{source.name}:{line}: mass must be positive and coordinates finite.')
            included.append((row['component_id'], values))
    total = sum(values[0] for _, values in included)
    if total <= 0:
        raise ValueError('Component loading must contain at least one positive mass.')
    cg = [sum(v[0] * v[i] for _, v in included) / total for i in (1, 2, 3)]
    updated['inputs'].update(mass_kg=total * .45359237,
                             lcg_m=cg[1] * .0254, vcg_m=cg[2] * .0254)
    digest = hashlib.sha256(source.read_bytes()).hexdigest()
    updated['loading_source'].update(sha256=digest,
        excluded_blank_rows=[r['component_id'] for r in excluded])
    updated['component_loading'] = dict(total_mass_lb=total, total_mass_kg=total * .45359237,
        cg_xyz_in=cg, included_components=[name for name, _ in included],
        blank_mass_rows_excluded=excluded, source_sha256=digest)
    notes = updated.get('input_notes', {})
    for key, meaning in {
        'mass_kg': f'{total:.6f} lb from the current component-masses.csv; blank masses excluded.',
        'lcg_m': f'{cg[1]:.8f} in forward of transom, mass-weighted from current component loading.',
        'vcg_m': f'{cg[2]:.8f} in above aft keel, mass-weighted from current component loading.',
    }.items():
        if key in notes:
            notes[key]['meaning'] = meaning
    return updated


def load_baseline(path=DEFAULT_INPUTS, *, uniform_aft_length_m=None, propeller_count=None):
    """Read the input JSON, a prior study JSON or a historical/notebook run JSON.

    Reloading a study starts from its baseline configuration, not its variants.
    Exported curves supply a default speed grid; variants are always re-solved.
    CSV is for external analysis; JSON retains the metadata needed to restart.
    Older run files need explicit uniform_aft_length_m / propeller_count overrides
    if those assumptions were not saved; they are never guessed.
    A null uniform_aft_length_m explicitly means no uniform region established.
    """
    path = Path(path).resolve()
    data = json.loads(path.read_text())
    if data.get('schema') == 'haav.savitsky-sensitivity.v1':
        config = copy.deepcopy(data['baseline_config'])
        speeds = data['speeds_mph']
    else:
        config = copy.deepcopy(data)
        if 'inputs' not in config:
            raise ValueError('Baseline JSON must contain an inputs object.')
        speeds = [r['speed_mph'] for r in data.get('results', [])]
    if uniform_aft_length_m is not None:
        config['uniform_aft_length_m'] = uniform_aft_length_m
    if propeller_count is not None:
        config['propeller_count'] = propeller_count
    if 'uniform_aft_length_m' not in config or 'propeller_count' not in config:
        raise ValueError('Baseline needs uniform_aft_length_m and propeller_count; '
                         'supply the physical assumptions rather than guessing them.')
    config['source'] = {'path': str(path), 'sha256': hashlib.sha256(path.read_bytes()).hexdigest()}
    return config, speeds



def run_curves(engine, inputs, speeds, config):
    """Keep an unestablished uniform aft length explicit, rather than inventing one."""
    aft = config['uniform_aft_length_m']
    count = config['propeller_count']
    if not isinstance(count, int) or isinstance(count, bool) or count < 1:
        raise ValueError('Propeller count must be a positive integer.')
    if aft is not None:
        return engine['run_sweep'](inputs, speeds, aft, count)
    caveat = config.get('geometry_warning', 'No uniform aft length established; equivalent-hull approximation.')
    rows = []
    for mph in speeds:
        row = engine['solve'](inputs, mph * MPH_TO_M_S)
        solved = 'trim_deg' in row
        row.update(speed_mph=mph, forebody_approximation=solved,
                   geometry_warning=caveat if solved else '')
        if 'thrust_n' in row:
            row['total_thrust_lbf'] = row['thrust_n'] / 4.4482216152605
            row['per_prop_thrust_lbf'] = row['total_thrust_lbf'] / count
            row['keel_wetted_in'] = row['keel_wetted_m'] / 0.0254
        rows.append(row)
    return rows


def study(config, speeds_mph, variations, scenarios=None, require_uniform_aft=False):
    """Re-solve baseline, one-input variants, and optional coupled scenarios.

    variations maps an input name to absolute SI values (angles in degrees).
    Sensitivity = fractional output change / fractional input change, not an
    analytic derivative or a global variance-based sensitivity measure.
    """
    engine, digest = load_engine()
    p = copy.deepcopy(config['inputs'])
    engine['validate'](p)
    speeds = list(speeds_mph)
    if not speeds or any(isinstance(v, bool) or not isinstance(v, (float, int)) or
                         not math.isfinite(v) or v < 0 for v in speeds):
        raise ValueError('Speeds must be finite nonnegative mph values.')
    if len(set(speeds)) != len(speeds) or speeds != sorted(speeds):
        raise ValueError('Speeds must be unique and increasing.')
    choices = [('baseline', None, None, p)]
    for key, values in variations.items():
        if key not in p:
            raise ValueError(f'Unknown input: {key}')
        if key in {'wetted_lengths_type', 'flap_chord_m', 'flap_span_ratio', 'flap_angle_deg'}:
            raise ValueError(f'{key} is not a supported design sweep in this engine.')
        seen = set()
        for value in values:
            if not isinstance(value, (float, int)) or isinstance(value, bool) or not math.isfinite(value):
                raise ValueError(f'{key}: sweep values must be finite numbers.')
            if value == p[key] or value in seen:
                continue
            seen.add(value)
            q = {**p, key: value}
            engine['validate'](q)
            choices.append((f'{key}={value:.12g}', key, value, q))
    for name, changes in (scenarios or {}).items():
        if not name or not changes or set(changes) - set(p):
            raise ValueError('Coupled scenarios need a name and known input changes.')
        q = {**p, **changes}
        engine['validate'](q)
        choices.append((f'scenario:{name}', None, None, q))
    if len({name for name, *_ in choices}) != len(choices):
        raise ValueError('Scenario labels must be unique; use less closely spaced values.')
    rows = []
    porpoising_ref = porpoising_reference()
    for name, key, value, q in choices:
        result = run_curves(engine, q, speeds, config)
        for row in result:
            solved = 'trim_deg' in row
            row.update(scenario=name, parameter=key, parameter_value=value,
                       parameter_baseline=p[key] if key else None,
                       solved=solved,
                       screen_ok=solved and row['status'] == 'within_screen',
                       geometry_ok=solved and not row['forebody_approximation'])
            row.update({f'input__{k}': v for k, v in q.items()})
            row.update(porpoising_point(row, porpoising_ref))
            rows.append(row)
    baseline = {r['speed_mph']: r for r in rows if r['scenario'] == 'baseline'}
    metrics = ['resistance_n', 'effective_power_kw', 'trim_deg', 'keel_wetted_m',
               'wetted_area_m2', 'reynolds_number', 'pressure_drag_n', 'friction_drag_n', 'thrust_n','chine_wetted_m']
    sensitivity = []
    for row in rows:
        if row['parameter'] is None:
            continue  # coupled scenarios have no single-input elasticity
        old = baseline[row['speed_mph']]
        dx = row['parameter_value'] - row['parameter_baseline']
        eligible = row['screen_ok'] and old['screen_ok']
        if require_uniform_aft:
            eligible = eligible and row['geometry_ok'] and old['geometry_ok']
        for metric in metrics:
            reason = ('ok' if eligible else 'Not both within empirical screen / required geometry')
            y, y0 = row.get(metric), old.get(metric)
            change = slope = percent = elasticity = None
            if eligible and y is not None and y0 is not None:
                change = y - y0
                slope = change / dx
                if y0 != 0:
                    percent = 100 * change / y0
                    if row['parameter_baseline'] != 0:
                        elasticity = (change/y0) / (dx/row['parameter_baseline'])
                    else:
                        reason = 'Zero baseline input: normalized sensitivity undefined; use slope'
                else:
                    reason = 'Zero baseline output: percent and normalized sensitivity undefined'
            sensitivity.append(dict(scenario=row['scenario'], speed_mph=row['speed_mph'],
                                    parameter=row['parameter'], parameter_value=row['parameter_value'],
                                    parameter_baseline=row['parameter_baseline'], metric=metric,
                                    eligible=eligible, reason=reason, change=change, slope=slope,
                                    percent_change=percent, elasticity=elasticity,
                                    variant_status=row['status'], baseline_status=old['status'],
                                    variant_geometry_ok=row['geometry_ok'], baseline_geometry_ok=old['geometry_ok']))
    return dict(schema='haav.savitsky-sensitivity.v1', created_utc=datetime.now(timezone.utc).isoformat(),
                model='current-hull.ipynb: Savitsky 1964, no flap',
                engine_source=str(NOTEBOOK.relative_to(ROOT)), engine_functions_sha256=digest,
                repository_version=(ROOT/'VERSION').read_text().strip(),
                baseline_config=copy.deepcopy(config), speeds_mph=speeds,
                variations=copy.deepcopy(variations), scenarios=copy.deepcopy(scenarios or {}),
                porpoising_reference={**porpoising_ref,
                    'data_sha256': hashlib.sha256(PORPOISING_FILE.read_bytes()).hexdigest()},
                require_uniform_aft=require_uniform_aft, results=rows, sensitivities=sensitivity,
                units={'speed_mph': 'mph', 'speed_m_s': 'm/s', 'resistance_n': 'N',
                       'effective_power_kw': 'kW (effective, not electrical)', 'trim_deg': 'deg',
                       'keel_wetted_m': 'm', 'wetted_area_m2': 'm²', 'reynolds_number': 'dimensionless',
                       'pressure_drag_n': 'N', 'friction_drag_n': 'N', 'thrust_n': 'N (along shafts)',
                       'elasticity': '(fractional output change)/(fractional input change)',
                       'porpoising_x': 'dimensionless sqrt(C_L/2)',
                       'porpoising_limit_deg': 'deg (approximate Figure 18 reading)',
                       'porpoising_margin_deg': 'deg (limit minus running trim)',
                       'slope': 'output SI unit / input SI unit (angles in degrees)'})


def export_study(payload, folder):
    """Write SI JSON and two inch-based CSV tables into a new directory; never overwrite."""
    folder = Path(folder)
    from display_units import curve_rows_in_inches, sensitivity_rows_in_inches
    serialized = json.dumps({**payload, 'csv_display_units':
        'inches, square inches, cubic inches; N·in; in/s; viscosity in²/s; density kg/in³; other units unchanged'},
        indent=2, allow_nan=False) + '\n'
    folder.mkdir(parents=True, exist_ok=False)
    (folder/'study.json').write_text(serialized)
    for filename, rows in [('curves.csv', curve_rows_in_inches(payload['results'])),
                           ('sensitivities.csv', sensitivity_rows_in_inches(payload['sensitivities']))]:
        fields = sorted({key for row in rows for key in row}) or [
            'scenario', 'speed_mph', 'parameter', 'parameter_value', 'parameter_baseline',
            'metric', 'eligible', 'reason', 'change', 'slope', 'percent_change', 'elasticity']
        with (folder/filename).open('w', newline='') as stream:
            writer = csv.DictWriter(stream, fieldnames=fields)
            writer.writeheader()
            for row in rows:
                writer.writerow({k: json.dumps(v) if isinstance(v, (list, dict)) else v for k, v in row.items()})
    return folder
