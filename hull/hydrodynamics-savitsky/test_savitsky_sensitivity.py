"""Run: python3 -m unittest discover -s hull -p 'test_*.py'."""
import csv
import json
import math
from pathlib import Path
import tempfile
import unittest

from savitsky_sensitivity import (ROOT, load_engine, load_baseline, study, export_study,
                                  porpoising_limit, porpoising_point, refresh_component_loading)


class SensitivityTests(unittest.TestCase):
    def setUp(self):
        self.config, _ = load_baseline()

    def test_component_loading_refresh_and_frozen_study_reload(self):
        with tempfile.TemporaryDirectory() as temp:
            source = Path(temp) / 'masses.csv'
            source.write_text('component_id,mass_lbs,cg_x_in,cg_y_in,cg_z_in\n'
                              'hull,20,0,10,2\nbattery,40,0,40,5\nmissing,,,,\n')
            self.config['loading_source'] = {'path': str(source), 'sha256': 'old'}
            before = dict(self.config['inputs'])
            current = refresh_component_loading(self.config)
            self.assertEqual(self.config['inputs'], before)
            self.assertAlmostEqual(current['inputs']['mass_kg'], 60 * .45359237)
            self.assertAlmostEqual(current['inputs']['lcg_m'], 30 * .0254)
            self.assertAlmostEqual(current['inputs']['vcg_m'], 4 * .0254)
            self.assertEqual(current['loading_source']['excluded_blank_rows'], ['missing'])
            self.assertEqual(current['inputs']['thrust_x_m'], before['thrust_x_m'])
            run = study(current, [20], {})
            folder = export_study(run, Path(temp) / 'saved')
            source.write_text(source.read_text().replace('battery,40', 'battery,80'))
            self.assertNotEqual(refresh_component_loading(current)['inputs']['mass_kg'],
                                current['inputs']['mass_kg'])
            restored, _ = load_baseline(folder / 'study.json')
            self.assertEqual(restored['inputs'], current['inputs'])

    def test_component_loading_rejects_incomplete_or_invalid_rows(self):
        with tempfile.TemporaryDirectory() as temp:
            source = Path(temp) / 'masses.csv'
            self.config['loading_source'] = {'path': str(source)}
            for row in ['item,10,0,,2', 'item,-1,0,10,2', 'item,nan,0,10,2', 'item,,0,10,2']:
                source.write_text('component_id,mass_lbs,cg_x_in,cg_y_in,cg_z_in\n' + row + '\n')
                with self.subTest(row=row), self.assertRaises(ValueError):
                    refresh_component_loading(self.config)

    def test_porpoising_chart_interpolation_and_no_extrapolation(self):
        # Independent visual checks against the original Figure 18 grid lines.
        self.assertAlmostEqual(porpoising_limit(.20, 0), 3.8)
        self.assertAlmostEqual(porpoising_limit(.25, 20), 8.0)
        self.assertAlmostEqual(porpoising_limit(.20, 15), 5.4)
        for x, beta in [(.10, 15), (.31, 15), (.2, -1), (.2, 25), (float('nan'), 15)]:
            self.assertIsNone(porpoising_limit(x, beta))

    def test_porpoising_uses_solved_lift_and_preserves_missing_assessments(self):
        row = dict(solved=True, screen_ok=True, cl_deadrise=.08,
                   cl_zero_deadrise=.18, input__deadrise_deg=15, trim_deg=5.0)
        point = porpoising_point(row)
        self.assertAlmostEqual(point['porpoising_x'], .2)
        self.assertAlmostEqual(point['porpoising_margin_deg'], .4)
        self.assertEqual(point['porpoising_status'], 'below_boundary')
        self.assertEqual(porpoising_point({**row, 'trim_deg': 6})['porpoising_status'], 'above_boundary')
        self.assertEqual(porpoising_point({**row, 'trim_deg': 5.4})['porpoising_status'], 'near_boundary')
        for changes, status in [({'solved': False}, 'not_solved'),
                                ({'screen_ok': False}, 'outside_empirical_screen'),
                                ({'cl_deadrise': .5}, 'outside_chart_range'),
                                ({'input__deadrise_deg': 25}, 'outside_deadrise_range')]:
            result = porpoising_point({**row, **changes})
            self.assertEqual(result['porpoising_status'], status)
            self.assertIsNone(result['porpoising_margin_deg'])

    def test_original_engine_matches_all_saved_points(self):
        saved = json.loads((ROOT/'hull/hydrodynamics-savitsky/legacy-2026-10-21/results/results.json').read_text())
        engine, _ = load_engine()
        rows = engine['run_sweep'](saved['inputs'], [r['speed_mph'] for r in saved['results']], .9652, 2)
        for old, new in zip(saved['results'], rows):
            self.assertEqual(old['status'], new['status'])
            for key, value in old.items():
                if isinstance(value, (int, float)):
                    self.assertTrue(math.isclose(new[key], value, rel_tol=1e-8, abs_tol=1e-9), (key, old['speed_mph']))

    def test_sensitivity_gaps_geometry_and_normalization(self):
        m = self.config['inputs']['mass_kg']
        run = study(self.config, [0, 2, 22], {'mass_kg': [m, m*1.1]})
        self.assertEqual(len(run['results']), 6)  # baseline is not repeated as a variant
        low = [r for r in run['results'] if r['speed_mph'] == 2]
        self.assertTrue(all('resistance_n' not in r for r in low))
        points = [r for r in run['sensitivities'] if r['metric'] == 'effective_power_kw']
        self.assertTrue(all(r['elasticity'] is None for r in points if r['speed_mph'] != 22))
        point = next(r for r in points if r['speed_mph'] == 22)
        self.assertAlmostEqual(point['elasticity'], point['percent_change']/10)
        self.assertFalse(point['baseline_geometry_ok'])
        strict = study(self.config, [22], {'mass_kg': [m*1.1]}, require_uniform_aft=True)
        self.assertTrue(all(not r['eligible'] and r['elasticity'] is None for r in strict['sensitivities']))

    def test_zero_baseline_input_and_coupled_scenarios(self):
        run = study(self.config, [22], {'roughness_m': [1e-5]},
                    {'equipment move': {'lcg_m': .62, 'vcg_m': .14}})
        self.assertTrue(all(r['elasticity'] is None for r in run['sensitivities']))
        self.assertTrue(any(r['slope'] is not None for r in run['sensitivities']))
        self.assertTrue(all(r['parameter'] == 'roughness_m' for r in run['sensitivities']))
        self.assertEqual(len(run['results']), 3)

    def test_export_roundtrip_and_refuse_overwrite(self):
        m = self.config['inputs']['mass_kg']
        run = study(self.config, [0, 2, 22], {'mass_kg': [m*1.1]})
        with tempfile.TemporaryDirectory() as temp:
            folder = export_study(run, Path(temp)/'study')
            config, speeds = load_baseline(folder/'study.json')
            self.assertEqual(speeds, [0, 2, 22])
            self.assertEqual(config['inputs'], self.config['inputs'])
            with (folder/'curves.csv').open() as f:
                rows = list(csv.DictReader(f))
            self.assertEqual(len(rows), 6)
            self.assertEqual(next(r for r in rows if r['speed_mph'] == '2')['resistance_n'], '')
            self.assertEqual(next(r for r in rows if r['speed_mph'] == '2')['porpoising_margin_deg'], '')
            saved = json.loads((folder/'study.json').read_text())
            self.assertEqual(len(saved['sensitivities']), 30)
            self.assertIn('data_sha256', saved['porpoising_reference'])
            self.assertTrue(all('porpoising_status' in r for r in saved['results']))
            with self.assertRaises(FileExistsError):
                export_study(run, folder)

    def test_unknown_uniform_aft_length_is_always_flagged(self):
        self.config['uniform_aft_length_m'] = None
        self.config['geometry_warning'] = 'Reverse chine / varying sections; equivalent hull only.'
        m = self.config['inputs']['mass_kg']
        run = study(self.config, [0, 2, 22], {'mass_kg': [m*1.1]}, require_uniform_aft=True)
        solved = [r for r in run['results'] if r['solved']]
        self.assertTrue(solved)
        self.assertTrue(all(not r['geometry_ok'] and r['forebody_approximation'] for r in solved))
        self.assertTrue(all(r['geometry_warning'] == self.config['geometry_warning'] for r in solved))
        self.assertTrue(all(not r['eligible'] for r in run['sensitivities']))
        original = study(load_baseline()[0], [22], {})['results'][0]
        self.assertAlmostEqual(solved[0]['resistance_n'], original['resistance_n'])

    def test_notebook_refreshes_a_stale_import_before_study(self):
        import importlib
        import savitsky_sensitivity as helper
        notebook = json.loads((ROOT/'hull/hydrodynamics-savitsky/v4-2026-10-30/sensitivity-analysis.ipynb').read_text())
        source = next(''.join(c['source']) for c in notebook['cells']
                      if c['cell_type'] == 'code' and 'payload = study(config,' in ''.join(c['source']))
        refresh = source.split('# Refresh the helper', 1)[1].split('# Load the baseline', 1)[0]
        refresh = '# Refresh the helper' + refresh

        def stale_study(*args, **kwargs):
            raise TypeError('must be real number, not NoneType')

        namespace = {'study': stale_study}
        helper.study = stale_study  # simulate a module cached in an existing kernel
        try:
            exec(compile(refresh, '<notebook helper refresh>', 'exec'), namespace)
            config, _ = namespace['load_baseline'](ROOT/'hull/hydrodynamics-savitsky/v4-2026-10-30/savitsky-inputs.json')
            self.assertIsNone(config['uniform_aft_length_m'])
            run = namespace['study'](config, [22], {})
            self.assertTrue(run['results'][0]['solved'])
            self.assertFalse(run['results'][0]['geometry_ok'])
        finally:
            importlib.reload(helper)

    def test_invalid_inputs_are_not_silently_dropped(self):
        for speeds, changes in [([22, 22], {}), ([22, 2], {}), ([float('nan')], {}),
                                ([22], {'beam_typo': [.3]}), ([22], {'mass_kg': [-1]}),
                                ([22], {'flap_angle_deg': [2]})]:
            with self.subTest(speeds=speeds, changes=changes), self.assertRaises(ValueError):
                study(self.config, speeds, changes)


if __name__ == '__main__':
    unittest.main()
