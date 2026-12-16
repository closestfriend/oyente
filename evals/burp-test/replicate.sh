#!/bin/bash
# Reproduce the headline numbers from scratch. Run from anywhere:
#
#   evals/burp-test/replicate.sh              # free: rebuild tasks, check the verifier, show the cost estimate
#   evals/burp-test/replicate.sh run          # paid: send everything to every model, then score it
#   evals/burp-test/replicate.sh run oyente   # same, with Oyente's own system prompt
#
# Stimuli are only rebuilt if stimuli/audio/ is missing (needs network, ffmpeg and macOS `say`).
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
root="$(cd "$here/../.." && pwd)"
system="${2:-neutral}"
run="$(date +%Y-%m-%d)-$system"

[ -d "$here/stimuli/audio" ] || python3 "$here/stimuli/build_stimuli.py"
python3 "$here/build_tasks.py"
python3 "$here/harness/baselines.py"

cd "$root"
if [ "${1:-}" = "run" ]; then
  npx tsx evals/burp-test/harness/run.ts --run "$run" --system "$system" --yes
  python3 "$here/report.py" "$here/results/$run" --sounds
else
  npx tsx evals/burp-test/harness/run.ts --system "$system" --dry-run
  echo
  echo "Nothing was sent. Add 'run' to send it for real."
fi
