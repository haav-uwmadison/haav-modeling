#!/bin/sh
# Upload the roll-test case to the server and start its pipeline in tmux session "boat-roll-v7".
# The pipeline waits for any running foamRun (e.g. the 30 mph continuation) before meshing.
#
#   sh launch_roll.sh            full run
#   sh launch_roll.sh --test     mesh + 0.02 s smoke test only
set -e
cd "$(dirname "$0")"
DEST=OpenFOAM/patrickgrunklee-14/run/hav-v7-roll
python3 setup_roll.py
# Refuse to replace an existing solver run.
if ssh server "test -e $DEST/log.foamRun"; then
  echo "server case $DEST already has a run; inspect it before relaunching"; exit 1
fi
ssh server "mkdir -p $DEST"
rsync -a --exclude results --exclude __pycache__ --exclude '*.ipynb' ./ "server:$DEST/"
ssh server "tmux has-session -t boat-roll-v7 2>/dev/null && ! pgrep -x foamRun >/dev/null && tmux kill-session -t boat-roll-v7; true"
ssh server "chmod +x $DEST/Allmesh $DEST/run-roll.sh && tmux new-session -d -s boat-roll-v7 'cd $DEST && ./run-roll.sh ${1:-}; exec bash'"
echo "started in tmux session boat-roll-v7 on the server; progress: ssh server cat $DEST/STATUS"
