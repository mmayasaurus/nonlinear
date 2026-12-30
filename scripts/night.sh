#!/usr/bin/env bash
# .github/workflows/night.yml runs each part once a night.
# Exit codes: 0 passed, 1 a test failed or did not run, 2 bad arguments.
set -euo pipefail
cd "$(dirname "$0")/.."

part="${1:-}" count="${2-500}"
if [ "$#" -gt 2 ] || ! [[ "$count" =~ ^[1-9][0-9]{0,5}$ ]]; then
  echo "Use scripts/night.sh PART with a count from 1 to 999999." >&2
  exit 2
fi
seed="${SEED:-${GITHUB_RUN_ID:-$RANDOM}}"
if ! [[ "$seed" =~ ^(0|[1-9][0-9]{0,14})$ ]]; then
  echo "Use a seed of up to 15 digits without leading zeros." >&2
  exit 2
fi
echo "To repeat this on a Mac, run SEED=$seed scripts/night.sh $part $count"
# Cap slow walks and hard stops to leave half the time for a busy disk.
export PROPTEST_CASES="$count"
export EMPTY_STOPS=$((count < 400 ? count : 400))
export HARD_STOPS=$((count < 100 ? count : 100))
export GO_BACK_STOPS=$((count < 60 ? count : 60))
export PROPTEST_RNG_SEED="$seed" CHANCE="$seed"
# Leave time to print a failing case even when shrinking it takes whole walks.
export PROPTEST_MAX_SHRINK_TIME=30000
log="$(mktemp "${TMPDIR:-/tmp}/night.XXXXXX")"
trap 'rm -f "$log"' EXIT
failed=0

# Cargo succeeds even when a name matches no test.
run() {
  local least="$1" crate="$2" target="$3" passed
  shift 3
  cargo test --release --locked -p "nonlinear-$crate" --test "$target" -- --exact "$@" 2>&1 |
    tee "$log" || { failed=1; return; }
  passed="$(sed -n 's/^test result: ok\. \([0-9]*\) passed.*/\1/p' "$log")"
  if [ "${passed:-0}" -lt "$least" ]; then
    echo "Expected at least $least passing tests in $target. Check the names in scripts/night.sh." >&2
    failed=1
  fi
}

case "$part" in
  walks)
    export PROPTEST_CASES=$((count < 200 ? count : 200))
    run 17 core undo_walk
    run 1 core undo undo_brings_back_what_was_there
    run 1 core taken_back whatever_was_changed_goes_back_as_it_was
    ;;
  more-walks)
    run 1 core changes whoever_follows_the_changes_holds_what_is_there
    run 1 core rows a_row_says_the_same_as_the_whole_issue
    export PROPTEST_CASES=$((count < 20 ? count : 20))
    run 1 core let_go a_backup_from_before_can_be_put_back_with_all_its_files_after_every_step
    ;;
  chats)
    run 1 core walk nothing_said_in_a_chat_is_lost_or_twice_or_read_by_an_agent
    ;;
  stops-server)
    run 1 server cut_off every_start_after_a_hard_stop_goes_on
    ;;
  stops-core)
    run 2 core go_back stopped_hard_in_the_start_after_going_back_the_owner_is_still_told_once \
      stopped_hard_at_any_moment_there_is_one_whole_data_folder_and_the_next_start_says_which
    run 1 core trash emptying_that_is_cut_off_is_finished_at_the_next_start
    ;;
  long)
    export ROUNDS=$((count < 50 ? count : 50))
    run 1 proof crash --ignored what_was_answered_is_there_once_after_20_hard_stops
    run 1 proof claims_race --ignored of_many_who_claim_an_issue_at_once_one_gets_it_50_times
    run 1 linear ask --ignored a_file_can_take_more_than_a_minute
    run 5 carry-kit kit --ignored \
      breaks::the_next_turn_can_come_before_the_kit_sends_again \
      breaks::a_slow_reply_to_the_close_is_not_a_slow_reader \
      breaks::waiting_ends_after_the_door_changes \
      breaks::an_empty_answer_can_come_before_a_late_change \
      breaks::waiting_ends_after_the_send_even_when_the_send_takes_time
    ;;
  store)
    cd web
    for mode in '' --places; do
      node scripts/random/run.ts --seeds "$seed-$((seed + count - 1))" --steps 150 ${mode:+"$mode"} 2>&1 |
        tee "$log" || { failed=1; continue; }
      if ! grep -Fxq "$count courses of 150 steps." "$log"; then
        echo "Expected $count courses. Check the store test log." >&2
        failed=1
      fi
    done
    # The unit tests with random pages, layouts, themes and typed days try a few on a pull request.
    npm ci --no-audit --no-fund && NIGHT=1 npx --no -- vitest run src/theme/fix.test.ts src/parts/typed-day.chance.test.ts \
      src/screens/chats/layout.test.ts src/screens/chats/keeping.test.ts || failed=1
    ;;
  *)
    echo "Choose walks, more-walks, chats, stops-server, stops-core, long or store." >&2
    exit 2
    ;;
esac
exit "$failed"
