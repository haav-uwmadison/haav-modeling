#!/bin/bash
# Server pipeline for the v7 roll test (run inside tmux session "boat-roll-v7" by launch_roll.sh):
#   1. wait until no other foamRun is running (e.g. the 30 mph continuation)
#   2. mesh (Allmesh: blockMesh, refineMesh, snappyHexMesh, checkMesh), decompose fields
#   3. run foamRun on 12 ranks with the watchdog every 30 s (postprocess.py watch)
#   4. write results.csv, results.png and roll-summary.json; reconstruct fields for ParaView
#
#   ./run-roll.sh            full run (5 s)
#   ./run-roll.sh --test     mesh, then a 0.02 s smoke test; leaves the mesh in place
# Status lines go to STATUS in this folder.
source /opt/openfoam14/etc/bashrc >/dev/null 2>&1   # before set -u: the OpenFOAM bashrc uses unset variables
set -u
cd -- "$(dirname -- "$0")" || exit 1
NP=12
status() { echo "$(date -u +%FT%TZ) $*" | tee -a STATUS; }
TEST=no; [ "${1:-}" = "--test" ] && TEST=yes

if pgrep -x foamRun >/dev/null; then
  status "waiting for the running foamRun job to finish"
  while pgrep -x foamRun >/dev/null; do sleep 60; done
fi

if [ ! -d processor0/constant/polyMesh ]; then
  status "meshing"
  ./Allmesh > log.Allmesh 2>&1 || { status "STOPPED: meshing failed (see log.Allmesh, log.snappyHexMesh)"; exit 1; }
  cells=$(grep -m1 -E '^\s+cells:' log.checkMesh | awk '{print $2}')
  grep -q 'Mesh OK' log.checkMesh && status "mesh OK, $cells cells" \
    || { status "STOPPED: checkMesh reported problems ($cells cells); see log.checkMesh"; exit 1; }
fi

# Recheck reused/repaired meshes too; an existing mesh may have failed previously.
mpirun -np $NP checkMesh -parallel > log.checkMesh 2>&1 || { status "STOPPED: checkMesh failed"; exit 1; }
grep -q 'Mesh OK' log.checkMesh || { status "STOPPED: reused mesh failed quality checks"; exit 1; }
status "mesh quality verified before solve"

end=$(foamDictionary -entry endTime -value system/controlDict)
if [ $TEST = yes ]; then
  foamDictionary -entry endTime -set 0.02 system/controlDict >/dev/null
fi
rm -rf processor*/0 processor*/[1-9]* processor*/0.* postProcessing log.foamRun log.decomposePar
decomposePar -fields -copyZero > log.decomposePar 2>&1 || { status "STOPPED: decomposePar failed"; exit 1; }

if [ "$TEST" = no ]; then
  status "preflight: 0.02 s smoke test"
  foamDictionary -entry endTime -set 0.02 system/controlDict >/dev/null
  mpirun -np $NP foamRun -parallel > log.smoke 2>&1
  smoke_rc=$?
  foamDictionary -entry endTime -set "$end" system/controlDict >/dev/null
  if [ $smoke_rc -ne 0 ] || ! tail -5 log.smoke | grep -q '^End'; then
    status "STOPPED: smoke test failed (see log.smoke)"; exit 1
  fi
  status "smoke test passed; restarting at t=0 for full pulse"
  rm -rf processor*/0 processor*/[1-9]* processor*/0.* postProcessing
  decomposePar -fields -copyZero > log.decomposePar 2>&1 || exit 1
fi

status "run started ($( [ $TEST = yes ] && echo '0.02 s smoke test' || echo "to $end s"))"
mpirun -np $NP foamRun -parallel > log.foamRun 2>&1 &
SOLVER=$!
trap 'kill -TERM $SOLVER 2>/dev/null' INT TERM
while kill -0 $SOLVER 2>/dev/null; do
  sleep 30
  if ! why=$(python3 postprocess.py watch . 2>&1); then
    status "WATCHDOG: $why"
    kill -TERM $SOLVER 2>/dev/null; wait $SOLVER
    status "STOPPED by watchdog"
    python3 postprocess.py summary . > log.summary 2>&1
    exit 1
  fi
done
wait $SOLVER; rc=$?
[ $TEST = yes ] && foamDictionary -entry endTime -set "$end" system/controlDict >/dev/null
last=$(grep -a '^Time = ' log.foamRun | tail -1)
if [ $rc -ne 0 ] || ! tail -5 log.foamRun | grep -q '^End'; then
  status "STOPPED: run ended abnormally (exit $rc, $last)"
  exit 1
fi
status "run finished ($last)"
[ $TEST = yes ] && { status "smoke test done"; exit 0; }

python3 postprocess.py summary . > log.summary 2>&1 && status "summary written: results.csv, results.png, roll-summary.json" \
  || status "summary failed (see log.summary)"
reconstructPar > log.reconstructPar 2>&1 && status "fields reconstructed for ParaView" \
  || status "reconstructPar failed (processor data still complete)"
status "pipeline done"
