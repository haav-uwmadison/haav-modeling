#!/bin/sh
# Pull the ramp-run outputs from the server into one local experiment folder, results/,
# and write ParaView time-series files. Safe to run at any time; it only reads from the server.
#
#   0-16 s   hav-v6-ramp20   0 -> 20 mph, held (finished)
#   16-24 s  hav-v6-ramp30   restarted from the 16 s checkpoint: 20 -> 30 mph, held
#
# The continuation's motion/force data lands beside the original's under its start time
# (postProcessing/rigidBodyState/0 and /16, ...), the way OpenFOAM lays out a restart;
# postprocess.py joins the segments end to end.
#
#   sh sync_results.sh            # motion, forces, water level, animation surfaces
#   sh sync_results.sh --fields   # also the full 3D fields (large: ~110 MB per 0.5 s)
#
# Then:  python3 postprocess.py summary results   -> results.csv / results.png
#        open results/animation/*.vtk.series in ParaView
set -e
cd "$(dirname "$0")"
RUN=server:OpenFOAM/patrickgrunklee-14/run
OUT=results
RESTART=16   # continuation start time; its first frames repeat the 20 mph run's last ones
mkdir -p "$OUT/postProcessing"
rsync -a "$RUN/hav-v6-ramp20/postProcessing/" "$OUT/postProcessing/"
rsync -a "$RUN/hav-v6-ramp20/log.foamRun" "$OUT/" 2>/dev/null || true
if ssh server test -d OpenFOAM/patrickgrunklee-14/run/hav-v6-ramp30/postProcessing; then
  rsync -a --exclude="/animation/$RESTART/" --exclude="/waterLevel/$RESTART/" \
        "$RUN/hav-v6-ramp30/postProcessing/" "$OUT/postProcessing/"
  rsync -a "$RUN/hav-v6-ramp30/log.foamRun" "$OUT/log.foamRun-ramp30" 2>/dev/null || true
  rsync -a "$RUN/hav-v6-ramp30/speed-schedule.csv" "$OUT/"   # same as the original through 16 s
else
  cp speed-schedule.csv "$OUT/"
fi
if [ "${1:-}" = "--fields" ]; then
  for c in hav-v6-ramp20 hav-v6-ramp30; do   # one decomposed case; the continuation's system/ wins
    rsync -a --include='processor*/' --include='processor*/[0-9]*/***' --include='processor*/constant/***' \
          --include='system/***' --include='constant/***' --exclude='*' "$RUN/$c/" "$OUT/case/" || true
  done
  touch "$OUT/case/case.foam"
  echo "Full fields: open $OUT/case/case.foam in ParaView and set Case Type = Decomposed Case"
fi
python3 - "$OUT" <<'EOF'
import json, pathlib, sys
out = pathlib.Path(sys.argv[1])
anim = out / 'postProcessing' / 'animation'
dest = out / 'animation'; dest.mkdir(exist_ok=True)
times = sorted((d for d in anim.iterdir() if d.is_dir()), key=lambda d: float(d.name))
for name in ('freeSurface', 'hull'):
    files = [dict(name=str((d / f'{name}.vtk').resolve()), time=float(d.name))
             for d in times if (d / f'{name}.vtk').exists()]
    (dest / f'{name}.vtk.series').write_text(json.dumps({'file-series-version': '1.0', 'files': files}, indent=1))
    print(f'{name}: {len(files)} frames, t = {files[0]["time"]}..{files[-1]["time"]} s')
EOF
