"""Prepare an isolated 16..24 s continuation; never change the source case.

Run on the OpenFOAM server, then execute the generated run-continuation.sh.
"""
import argparse
import csv
import math
import pathlib
import re
import shutil


HERE = pathlib.Path(__file__).resolve().parent


def replace_table(data, key, table):
    # Work on bytes: checkpoint U has binary internal/boundary arrays which must
    # survive exactly. Only the two ASCII Function1 tables are replaced.
    pattern = rb'\b' + key.encode() + rb'\s+(?:table\s*\(|\{)'
    matches = list(re.finditer(pattern, data))
    if len(matches) != 1:
        raise ValueError(f'Expected one {key} table, found {len(matches)}')
    match = matches[0]
    if data[match.end() - 1:match.end()] == b'{':
        # OpenFOAM 14 writes Function1 entries as dictionaries in checkpoints:
        # uniformValue { type table; values (...); }
        # Keep interpolation/outOfBounds settings and replace only values.
        depth, end = 1, match.end()
        while depth and end < len(data):
            if data[end:end + 1] == b'{':
                depth += 1
            elif data[end:end + 1] == b'}':
                depth -= 1
            end += 1
        if depth:
            raise ValueError(f'Unclosed {key} dictionary')
        body = data[match.end():end - 1]
        if not re.search(rb'\btype\s+table\s*;', body):
            raise ValueError(f'{key} dictionary is not a table function')
        # Reuse the inline parser for the values list, including an optional
        # list-size prefix emitted by OpenFOAM's List writer.
        values = list(re.finditer(rb'\bvalues\s+(?:\d+\s*)?\(', body))
        if len(values) != 1:
            raise ValueError(f'Expected one embedded values list in {key}')
        v = values[0]
        inline = b'values table (' + body[v.end():]
        patched = replace_table(inline, 'values', table)
        patched = patched.replace(b'values table', b'values', 1)
        return data[:match.end()] + body[:v.start()] + patched + data[end - 1:]
    depth, end = 1, match.end()
    while depth and end < len(data):
        if data[end:end + 1] == b'(':
            depth += 1
        elif data[end:end + 1] == b')':
            depth -= 1
        end += 1
    if depth or not re.match(rb'\s*;', data[end:]):
        raise ValueError(f'Malformed {key} table')
    return data[:match.start()] + key.encode() + b' table\n(\n' + table + b'\n)' + data[end:]


def prepare(source, dest):
    source, dest = source.resolve(), dest.resolve()
    if dest == source or source in dest.parents or dest in source.parents:
        raise ValueError('Source and destination must be separate case directories')
    if dest.exists():
        raise ValueError(f'Destination already exists: {dest}')
    processors = sorted(source.glob('processor[0-9]*'), key=lambda p: int(p.name[9:]))
    if not processors or [p.name for p in processors] != [f'processor{i}' for i in range(len(processors))]:
        raise ValueError('A complete, consecutively numbered decomposed case is required')
    if b'\nEnd\n' not in (source / 'log.foamRun').read_bytes()[-4096:]:
        raise ValueError('Source solver log does not show a completed run')
    for proc in processors:
        for entry in ('constant/polyMesh', '16/U', '16/alpha.water', '16/p_rgh',
                      '16/k', '16/omega', '16/polyMesh/points'):
            if not (proc / entry).exists():
                raise ValueError(f'Missing checkpoint component: {proc / entry}')
        states = list((proc / '16/uniform').glob('*'))
        if not any('rigidbody' in p.name.lower() and 'state' in p.name.lower() for p in states):
            raise ValueError(f'Missing rigid-body restart state in {proc}/16/uniform')

    with (source / 'speed-schedule.csv').open() as f:
        old = list(csv.DictReader(f))
    times = [float(r['time_s']) for r in old]
    if times != sorted(set(times)) or times[-1] != 16:
        raise ValueError('Expected the original schedule ending at 16 s')
    pts = [(float(r['time_s']), float(r['speed_m_s'])) for r in old]
    if abs(pts[-1][1] - 8.9408) > 1e-6:
        raise ValueError('Checkpoint schedule must end at 20 mph')
    for k in range(1, 21):
        t = 16 + k * 0.25
        u = 8.9408 + (13.4112 - 8.9408) * (1 - math.cos(math.pi * (t - 16) / 5)) / 2
        pts.append((t, u))
    pts.append((24, 13.4112))
    vec = '\n'.join(f'    ({t:g} (-{u:.6f} 0 0))' for t, u in pts).encode()
    scalar = '\n'.join(f'    ({t:g} {u:.6f})' for t, u in pts).encode()
    # Validate and prepare patches before copying any large checkpoint files.
    updates = {}
    for rel in [pathlib.Path('0/U')] + [p.relative_to(source) / '16/U' for p in processors]:
        data = (source / rel).read_bytes()
        try:
            updates[rel] = replace_table(replace_table(data, 'uniformValue', vec), 'UnMean', scalar)
        except ValueError as exc:
            raise ValueError(f'{source / rel}: {exc}') from exc
    updates[pathlib.Path('constant/fvModels')] = replace_table(
        (source / 'constant/fvModels').read_bytes(), 'velocity', vec)
    control = (source / 'system/controlDict').read_text()
    for key, value in [('startFrom', 'startTime'), ('startTime', '16'), ('endTime', '24')]:
        control, n = re.subn(r'\b' + key + r'\s+[^;]+;', f'{key} {value};', control)
        if n != 1:
            raise ValueError(f'Expected one {key} in controlDict')
    updates[pathlib.Path('system/controlDict')] = control.encode()

    dest.mkdir()
    for name in ('0', 'constant', 'system'):
        shutil.copytree(source / name, dest / name)
    for proc in processors:
        for name in ('constant', '16'):
            shutil.copytree(proc / name, dest / proc.name / name)
    for rel, data in updates.items():
        (dest / rel).write_bytes(data)
    with (dest / 'speed-schedule.csv').open('w', newline='') as f:
        writer = csv.writer(f)
        writer.writerow(['time_s', 'speed_m_s', 'speed_mph'])
        writer.writerows((f'{t:g}', f'{u:.6f}', f'{u / 0.44704:.6f}') for t, u in pts)
    shutil.copy2(HERE / 'postprocess.py', dest / 'postprocess.py')
    (dest / 'CONTINUATION.txt').write_text(
        f'Source: {source}\nRestart: 16 s (all processor fields, moving mesh and body state)\n'
        '20 to 30 mph: 16..21 s half-cosine ramp; hold: 21..24 s.\n'
        'Source case is unchanged. Outputs here cover only the continuation.\n')
    runner = dest / 'run-continuation.sh'
    runner.write_text('''#!/bin/bash
set -eo pipefail
source /opt/openfoam14/etc/bashrc
cd -- "$(dirname -- "$0")"
mkdir .continuation-lock || { echo "Continuation already started; inspect the case before restarting"; exit 1; }
test ! -e log.foamRun || { echo "Solver log already exists; refusing to overwrite"; exit 1; }
mpirun -np ''' + str(len(processors)) + ''' foamRun -parallel > log.foamRun 2>&1 &
solver=$!
trap 'kill -TERM "$solver" 2>/dev/null || true' INT TERM EXIT
while kill -0 "$solver" 2>/dev/null; do
    sleep 30
    if ! python3 postprocess.py watch . >> log.watch 2>&1; then
        kill -TERM "$solver" 2>/dev/null || true
        wait "$solver" || true
        echo "Stopped by watchdog; see log.watch"
        exit 1
    fi
done
wait "$solver"
trap - INT TERM EXIT
tail -8 log.foamRun | grep -q '^End' || { echo "Solver did not finish normally"; exit 1; }
python3 postprocess.py summary . > log.summary 2>&1
echo "Continuation finished; see results.csv and log.foamRun"
''')
    runner.chmod(0o755)
    print(f'Prepared {dest}: {len(processors)} ranks, restart 16 s, ramp to 30 mph at 21 s, hold to 24 s')
    print(f'Run: {runner}')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('source', type=pathlib.Path)
    parser.add_argument('destination', type=pathlib.Path)
    args = parser.parse_args()
    prepare(args.source, args.destination)
