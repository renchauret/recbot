#!/usr/bin/env bash
set -euo pipefail

export PATH="$HOME/.n/bin:$PATH"

fail() {
    echo "DEPLOY FAILED: $*" >&2
    exit 1
}

script_dir=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
root=$(dirname "$(git -C "$script_dir" rev-parse --path-format=absolute --git-common-dir)")
state="${XDG_STATE_HOME:-$HOME/.local/state}/recbot"
log="$state/recbot.log"
ready_timeout="${RECBOT_READY_TIMEOUT:-60}"

mkdir -p "$state"
cd "$root"

exec 9> "$state/deploy.lock"
flock -n 9 || fail "another deploy is in progress"

find_bot() {
    local dir args
    for dir in /proc/[0-9]*; do
        [ "$(readlink "$dir/cwd" 2>/dev/null)" = "$root" ] || continue
        args=()
        mapfile -d '' -t args 2>/dev/null < "$dir/cmdline" || continue
        if [ "${args[1]:-}" = "--experimental-strip-types" ] && [ "${args[2]:-}" = "index.ts" ]; then
            echo "${dir#/proc/}"
        fi
    done
}

[ "$(git branch --show-current)" = "main" ] || fail "$root is not on main"
[ -z "$(git status --porcelain --untracked-files=no)" ] || fail "$root has uncommitted changes"

git pull --ff-only origin main || fail "could not fast-forward main"

lock_hash=$(sha256sum package-lock.json | cut -d ' ' -f 1)
if [ "$(cat "$state/installed-lock" 2>/dev/null)" != "$lock_hash" ]; then
    rm -f "$state/installed-lock"
    npm ci || fail "npm ci failed, the old bot was not stopped"
    echo "$lock_hash" > "$state/installed-lock"
fi

npm run typecheck > "$state/typecheck.log" 2>&1 &
typecheck=$!
npm test > "$state/test.log" 2>&1 &
tests=$!
checks_ok=1
wait "$typecheck" || { checks_ok=0; tail -n 40 "$state/typecheck.log"; }
wait "$tests" || { checks_ok=0; tail -n 80 "$state/test.log"; }
[ "$checks_ok" = 1 ] || fail "checks failed, the old bot was not stopped"

old=$(find_bot)
if [ -n "$old" ]; then
    echo "Stopping recbot:" $old
    touch "$state/stopping"
    kill $old 2>/dev/null || true
    for _ in $(seq 75); do
        [ -n "$(find_bot)" ] || break
        sleep 0.2
    done
    [ -z "$(find_bot)" ] || fail "the old bot did not stop, so no new one was started"
    sleep 1
fi
rm -f "$state/stopping"

[ ! -f "$log" ] || mv "$log" "$state/recbot.previous.log"
: > "$log"

export DISPLAY="${DISPLAY:-:0}"
setsid lxterminal --no-remote --title=recbot --working-directory="$root" \
    --command="bash $script_dir/run-bot.sh" > /dev/null 2>&1 < /dev/null 9>&- &

for _ in $(seq "$ready_timeout"); do
    if grep -q 'Ready! Logged in as' "$log" && [ -n "$(find_bot)" ]; then
        echo "DEPLOYED $(git log -1 --format='%h %s')"
        echo "PID: $(find_bot | xargs)"
        echo "Log: $log"
        exit 0
    fi
    sleep 1
done

tail -n 40 "$log"
if [ -n "$(find_bot)" ]; then
    fail "recbot is running but did not log in within ${ready_timeout}s, see $log"
fi
fail "recbot is not running, see $log"
