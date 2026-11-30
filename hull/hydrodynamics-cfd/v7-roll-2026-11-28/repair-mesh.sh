#!/bin/bash
source /opt/openfoam14/etc/bashrc >/dev/null 2>&1
set -eu
cd -- "$(dirname -- "$0")"
status() { echo "$(date -u +%FT%TZ) $*" | tee -a STATUS; }
if pgrep -x foamRun >/dev/null || pgrep -x snappyHexMesh >/dev/null; then
  status "STOPPED: another solver or mesher is active; repair not started"; exit 1
fi
backup=mesh-before-repair
if [ -e "$backup" ]; then status "STOPPED: repair backup already exists; inspect before retrying"; exit 1; fi
mkdir "$backup"
for proc in processor[0-9]*; do
  mkdir -p "$backup/$proc/constant"
  cp -a --reflink=auto "$proc/constant/polyMesh" "$backup/$proc/constant/"
done
cp log.checkMesh "$backup/log.checkMesh.original"
status "trying snap-only repair of existing mesh; original mesh backed up"
mpirun -np 12 snappyHexMesh -parallel -dict system/repairSnappyHexMeshDict > log.repairSnappyHexMesh 2>&1 || true
mpirun -np 12 checkMesh -parallel > log.checkMesh.repair 2>&1 || true
if grep -q 'Mesh OK' log.checkMesh.repair; then
  cp log.checkMesh.repair log.checkMesh
  status "snap-only repair passed checkMesh; resuming smoke test and rocking simulation"
  exec bash run-roll.sh
fi
status "snap-only repair failed quality checks; rebuilding with gentler layer growth"
# Retain the old mesh and repair logs; only regenerate this experiment's mesh.
cp system/snappyHexMeshDict "$backup/snappyHexMeshDict.original"
cp system/rebuildSnappyHexMeshDict system/snappyHexMeshDict
for proc in processor[0-9]*; do rm -rf "$proc/constant/polyMesh"; done
rm -rf constant/polyMesh
for log in log.surfaceTransformPoints log.surfaceFeatures log.blockMesh log.decomposePar log.refineMesh log.snappyHexMesh log.topoSet log.subsetMesh log.renumberMesh log.checkMesh; do
  if [ -f "$log" ]; then mv "$log" "$backup/$(basename "$log").before-rebuild"; fi
done
exec bash run-roll.sh
