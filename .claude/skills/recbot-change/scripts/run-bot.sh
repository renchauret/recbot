#!/usr/bin/env bash
set -uo pipefail

export PATH="$HOME/.n/bin:$PATH"

script_dir=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
state="${XDG_STATE_HOME:-$HOME/.local/state}/recbot"

mkdir -p "$state"
cd "$(dirname "$(git -C "$script_dir" rev-parse --path-format=absolute --git-common-dir)")" || exit 1

trap : INT
npm start 2>&1 | tee -i -a "$state/recbot.log"

[ ! -f "$state/stopping" ] || exit 0
echo "recbot exited. Log: $state/recbot.log"
read -r -p "Press Enter to close this window."
