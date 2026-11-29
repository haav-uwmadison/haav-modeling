"""Local restart-preparation checks; no OpenFOAM installation required."""
import csv
import pathlib
import shutil
import tempfile
import unittest

import continue_ramp30 as ramp


class ContinuationTests(unittest.TestCase):
    def test_dictionary_settings_and_surrounding_binary_are_preserved(self):
        prefix = b'\x00\xff\x80 opaque internalField\n'
        suffix = b'\nvalue nonuniform \x00\xfe\xff;'
        for count in (b'', b'2\n'):
            original = (prefix + b'uniformValue\n{\ntype table;\n'
                        b'outOfBounds clamp;\ninterpolationScheme linear;\nvalues '
                        + count + b'((0 (0 0 0)) (16 (-8.9408 0 0)));\n}\n' + suffix)
            result = ramp.replace_table(original, 'uniformValue', b'(16 (-8.9408 0 0))\n(24 (-13.4112 0 0))')
            self.assertTrue(result.startswith(prefix))
            self.assertTrue(result.endswith(suffix))
            self.assertIn(b'outOfBounds clamp;', result)
            self.assertIn(b'interpolationScheme linear;', result)
            self.assertIn(b'(24 (-13.4112 0 0))', result)
            self.assertNotIn(b'values table', result)
            self.assertNotIn(b'(0 (0 0 0))', result)

    def test_prepare_mixed_checkpoint_formats(self):
        with tempfile.TemporaryDirectory(prefix='boat-continuation-') as tmp:
            source = pathlib.Path(tmp) / 'source'
            dest = pathlib.Path(tmp) / 'dest'
            for name in ('0', 'constant', 'system'):
                shutil.copytree(ramp.HERE / name, source / name)
            shutil.copy2(ramp.HERE / 'speed-schedule.csv', source / 'speed-schedule.csv')
            (source / 'log.foamRun').write_text('\nEnd\n')
            payload = b'\x00\xff\x80opaque checkpoint bytes'
            for i in range(2):
                proc = source / f'processor{i}'
                (proc / 'constant/polyMesh').mkdir(parents=True)
                (proc / '16/polyMesh').mkdir(parents=True)
                (proc / '16/polyMesh/points').write_bytes(payload)
                (proc / '16/uniform').mkdir()
                (proc / '16/uniform/rigidBodyMotionState').write_bytes(payload)
                for field in ('alpha.water', 'p_rgh', 'k', 'omega'):
                    (proc / '16' / field).write_bytes(payload)
                if i == 0:
                    velocity = (source / '0/U').read_bytes()
                else:
                    velocity = (b'boundaryField { inlet { uniformValue { type table; '
                                b'values ((0 (-0.01 0 0)) (16 (-8.9408 0 0))); } } '
                                b'outlet { UnMean { type table; values 2((0 0.01) (16 8.9408)); } } }')
                (proc / '16/U').write_bytes(payload + b'\n' + velocity)
            snapshot = {p.relative_to(source): p.read_bytes() for p in source.rglob('*') if p.is_file()}
            ramp.prepare(source, dest)
            self.assertEqual(snapshot, {p.relative_to(source): p.read_bytes() for p in source.rglob('*') if p.is_file()})
            for i in range(2):
                self.assertTrue((dest / f'processor{i}/16/U').read_bytes().startswith(payload))
                self.assertIn(b'13.411200', (dest / f'processor{i}/16/U').read_bytes())
                self.assertEqual(payload, (dest / f'processor{i}/16/polyMesh/points').read_bytes())
                self.assertEqual(payload, (dest / f'processor{i}/16/uniform/rigidBodyMotionState').read_bytes())
            with (dest / 'speed-schedule.csv').open() as f:
                rows = list(csv.DictReader(f))
            self.assertEqual([(r['time_s'], r['speed_m_s']) for r in rows[-2:]],
                             [('21', '13.411200'), ('24', '13.411200')])
            self.assertIn('startTime 16;', (dest / 'system/controlDict').read_text())
            with self.assertRaises(ValueError):
                ramp.prepare(source, dest)

    def test_unknown_function_is_rejected(self):
        with self.assertRaises(ValueError):
            ramp.replace_table(b'uniformValue { type constant; value (0 0 0); }', 'uniformValue', b'')


if __name__ == '__main__':
    unittest.main()
