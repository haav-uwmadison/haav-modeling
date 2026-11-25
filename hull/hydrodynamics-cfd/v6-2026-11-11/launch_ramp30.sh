#!/bin/bash
# Run from this Mac. Upload only the continuation tooling; checkpoint stays on server.
set -euo pipefail
cd -- "$(dirname -- "$0")"
ssh -o BatchMode=yes -o ConnectTimeout=10 server 'mkdir -p "$HOME/OpenFOAM/ramp30-tools"'
scp continue_ramp30.py postprocess.py server:OpenFOAM/ramp30-tools/
ssh -o BatchMode=yes server 'bash -s' <<'REMOTE'
set -euo pipefail
run="$HOME/OpenFOAM/patrickgrunklee-14/run"
command -v tmux >/dev/null
test -f /opt/openfoam14/etc/bashrc
python3 "$HOME/OpenFOAM/ramp30-tools/continue_ramp30.py" "$run/hav-v6-ramp20" "$run/hav-v6-ramp30"
tmux new-session -d -s boat-ramp30 "bash '$run/hav-v6-ramp30/run-continuation.sh' > '$run/hav-v6-ramp30/log.launcher' 2>&1"
echo "Launched in tmux session boat-ramp30. Case: $run/hav-v6-ramp30"
REMOTE
