#!/bin/sh
# Pull the roll-test outputs (live or finished) from the server into results/ and write ParaView
# time-series files. Safe to run at any time; it only reads from the server.
#
#   sh sync_results.sh            # motion, forces, water level, animation surfaces, summary
# Then:  python3 postprocess.py summary results   -> results.csv / results.png / roll-summary.json
#        open results/animation/*.vtk.series in ParaView
set -e
cd "$(dirname "$0")"
REMOTE=server:OpenFOAM/patrickgrunklee-14/run/hav-v7-roll
OUT=results
mkdir -p "$OUT/postProcessing"
rsync -a "$REMOTE/postProcessing/" "$OUT/postProcessing/"
rsync -a "$REMOTE/log.foamRun" "$REMOTE/STATUS" "$OUT/" 2>/dev/null || true
cp current-schedule.csv "$OUT/"
python3 - "$OUT" <<'EOF'
import json, pathlib, sys
out = pathlib.Path(sys.argv[1])
anim = out / 'postProcessing' / 'animation'
if anim.exists():
    dest = out / 'animation'; dest.mkdir(exist_ok=True)
    times = sorted((d for d in anim.iterdir() if d.is_dir()), key=lambda d: float(d.name))
    for name in ('freeSurface', 'hull'):
        files = [dict(name=str((d / f'{name}.vtk').resolve()), time=float(d.name))
                 for d in times if (d / f'{name}.vtk').exists()]
        (dest / f'{name}.vtk.series').write_text(json.dumps({'file-series-version': '1.0', 'files': files}, indent=1))
        if files:
            print(f'{name}: {len(files)} frames, t = {files[0]["time"]}..{files[-1]["time"]} s')
EOF
