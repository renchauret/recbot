#!/usr/bin/env bash
set -uo pipefail

pr="${1:?usage: wait-for-merge.sh <pr-number>}"
interval="${RECBOT_POLL_SECONDS:-60}"
max_failures=30
failures=0

while true; do
    if state=$(gh pr view "$pr" --json state --jq .state 2>&1); then
        failures=0
        case "$state" in
            MERGED)
                echo "PR #$pr MERGED"
                exit 0
                ;;
            CLOSED)
                echo "PR #$pr CLOSED without merging"
                exit 2
                ;;
        esac
    else
        failures=$((failures + 1))
        if [ "$failures" -ge "$max_failures" ]; then
            echo "Gave up on PR #$pr after $failures failed checks in a row: $state"
            exit 3
        fi
    fi
    sleep "$interval"
done
