#!/usr/bin/env bash
# Runs the long nightly tests, checks that every named test exists, and reports
# results to one GitHub issue labeled "night".
#
#   scripts/night.sh <part> [count]         run one part (default count: 500)
#   scripts/night.sh --list                 list every part and test
#   scripts/night.sh --check                check that named tests and night.yml match
#   scripts/night.sh report <part=result>... update or close the "night" GitHub issue
#
# Parts: walks, more-walks, chats, stops-server, stops-core, long, store.
# Exit codes: 0 passed, 1 test or check failed, 2 bad arguments.
set -euo pipefail

cd "$(dirname "$0")/.."

PARTS=(walks more-walks chats stops-server stops-core long store)
DEFAULT_COUNT=500
MAX_SNIPPET_LINES=60
REPO_SLUG="mmayasaurus/nonlinear"

# Format: part|package|crate_dir|target_kind|target_name|ignored|env_kind|tests
# tests is "*" for the whole integration test file, or space-separated exact test names.
RUST_SPECS=(
  "walks|nonlinear-core|core|test|undo_walk|no|proptest|*"
  "walks|nonlinear-core|core|test|undo|no|proptest|undo_brings_back_what_was_there"
  "walks|nonlinear-core|core|test|taken_back|no|proptest|whatever_was_changed_goes_back_as_it_was"
  "more-walks|nonlinear-core|core|test|changes|no|proptest|whoever_follows_the_changes_holds_what_is_there"
  "more-walks|nonlinear-core|core|test|rows|no|proptest|a_row_says_the_same_as_the_whole_issue"
  "more-walks|nonlinear-core|core|test|claims|no|proptest|any_order_of_events_keeps_claims_apart_and_busy_agents_working"
  "more-walks|nonlinear-core|core|test|backup|no|proptest|what_is_kept_is_what_the_rule_says"
  "more-walks|nonlinear-core|core|test|let_go|no|proptest_let_go|a_backup_from_before_can_be_put_back_with_all_its_files_after_every_step"
  "chats|nonlinear-core|core|test|walk|no|proptest|nothing_said_in_a_chat_is_lost_or_twice_or_read_by_an_agent"
  "stops-server|nonlinear-server|server|test|cut_off|no|hard_stops|every_start_after_a_hard_stop_goes_on"
  "stops-core|nonlinear-core|core|test|go_back|no|go_back_stops|stopped_hard_in_the_start_after_going_back_the_owner_is_still_told_once stopped_hard_at_any_moment_there_is_one_whole_data_folder_and_the_next_start_says_which"
  "stops-core|nonlinear-core|core|test|trash|no|empty_stops|emptying_that_is_cut_off_is_finished_at_the_next_start"
  "long|nonlinear-proof|proof|test|crash|yes|crash|what_was_answered_is_there_once_after_20_hard_stops"
  "long|nonlinear-proof|proof|test|claims_race|yes|rounds|of_many_who_claim_an_issue_at_once_one_gets_it_50_times"
  "long|nonlinear-linear|linear|test|ask|yes|plain|a_file_can_take_more_than_a_minute"
  "long|nonlinear-carry-kit|carry-kit|test|kit|yes|plain|the_kit_leaves_no_place_for_thirty_days breaks::waiting_ends_after_the_send_even_when_the_send_takes_time"
  "long|nonlinear-carrier|carrier|lib|-|yes|plain|boxes::boxes_tests::an_exchange_with_many_small_frames_already_there"
)

usage() {
  cat >&2 <<'EOF'
Usage:
  scripts/night.sh <part> [count]
  scripts/night.sh --list
  scripts/night.sh --check
  scripts/night.sh report <part=result>...

Parts: walks, more-walks, chats, stops-server, stops-core, long, store
EOF
  exit 2
}

is_positive_int() {
  case "$1" in
    "" | 0 | *[!0-9]*) return 1 ;;
    *) return 0 ;;
  esac
}

list_specs() {
  local spec part pkg dir kind target ignored env_kind tests
  for spec in "${RUST_SPECS[@]}"; do
    IFS='|' read -r part pkg dir kind target ignored env_kind tests <<<"$spec"
    printf '%s\t%s\t%s:%s\tignored=%s\t%s\n' "$part" "$pkg" "$kind" "$target" "$ignored" "$tests"
  done
  printf 'store\tweb\tscript:web/scripts/random/run.ts\tignored=no\tdefault,--places\n'
}

# Parse total tests run (passed + failed) from cargo test output.
count_ran() {
  awk '
    /^test result: (ok|FAILED)\. / {
      if (match($0, /[0-9]+ passed; [0-9]+ failed;/)) {
        s = substr($0, RSTART, RLENGTH)
        split(s, a, /[ ;]+/)
        total += a[1] + a[3]
      }
    }
    END { print total + 0 }
  ' "$1"
}

# Extract at most MAX_SNIPPET_LINES relevant failing lines from a log file.
extract_snippet() {
  local log="$1"
  awk -v max="$MAX_SNIPPET_LINES" '
    BEGIN { found = 0; n = 0 }
    !found && ( \
      $0 == "failures:" || \
      $0 ~ /^---- .* stdout ----$/ || \
      $0 ~ /^seed [0-9]+,/ || \
      $0 ~ /^Expected [0-9]+ test/ || \
      $0 ~ /^error(\[.*\])?:/ \
    ) { found = 1 }
    found {
      if (n < max) {
        print
        n++
      }
    }
    END {
      if (!found) exit 3
    }
  ' "$log" || tail -n "$MAX_SNIPPET_LINES" "$log"
}

# Pick a backtick fence longer than any backtick sequence in the text.
fence_for() {
  local file="$1"
  if grep -q '````' "$file" 2>/dev/null; then
    printf '~~~~~~'
  elif grep -q '```' "$file" 2>/dev/null; then
    printf '````'
  else
    printf '```'
  fi
}

# List existing proptest regression files under crates/.
find_regressions() {
  if [ -d crates ]; then
    find crates -path '*/proptest-regressions/*' -type f 2>/dev/null | LC_ALL=C sort || true
  fi
}

# Record one failed step into $out_dir/failures/ and print any saved regression seeds.
record_failure() {
  local out_dir="$1"
  local idx="$2"
  local label="$3"
  local log="$4"
  local repro="$5"
  local reg_note="$6"
  local fail_dir="$out_dir/failures"
  local snippet="$out_dir/snippet-$idx.txt"
  local md="$fail_dir/$(printf '%02d' "$idx").md"
  local fence failed_tests seeds

  mkdir -p "$fail_dir"
  extract_snippet "$log" >"$snippet"
  fence="$(fence_for "$snippet")"

  failed_tests="$(
    awk '
      /^test .* \.\.\. FAILED$/ {
        sub(/^test /, "")
        sub(/ \.\.\. FAILED$/, "")
        print
      }
    ' "$log" | LC_ALL=C sort -u || true
  )"

  seeds="$(
    {
      grep -E '^CHANCE=[0-9]+' "$log" || true
      grep -E '^seed [0-9]+,' "$log" || true
      if [ -n "$reg_note" ] && [ -f "$reg_note" ]; then
        grep -E '^cc [0-9a-f]+' "$reg_note" || true
      fi
    } | head -n 10 || true
  )"

  {
    printf '### %s\n\n' "$label"
    if [ -n "$failed_tests" ]; then
      printf 'Failed test(s):\n'
      while IFS= read -r line; do
        [ -n "$line" ] || continue
        printf -- '- `%s`\n' "$line"
      done <<<"$failed_tests"
      printf '\n'
    fi
    if [ -n "$seeds" ]; then
      printf 'Seed(s):\n'
      printf '```\n%s\n```\n\n' "$seeds"
    fi
    if [ -n "$reg_note" ] && [ -f "$reg_note" ]; then
      printf 'Proptest regression file(s) saved with this run:\n'
      printf '```\n'
      head -n 20 "$reg_note"
      printf '```\n\n'
    fi
    printf 'First failing lines (at most %d):\n' "$MAX_SNIPPET_LINES"
    printf '%s\n' "$fence"
    cat "$snippet"
    printf '%s\n\n' "$fence"
    printf 'To see it again on your own computer:\n'
    printf '```sh\n%s\n```\n' "$repro"
  } >"$md"
  rm -f "$snippet"
}

# Collect newly created proptest-regressions files into $out_dir and note their contents.
collect_regressions() {
  local before_file="$1"
  local out_dir="$2"
  local note_file="$3"
  local after_file="$out_dir/.regs-after"
  local file dest

  find_regressions >"$after_file"
  : >"$note_file"
  while IFS= read -r file; do
    [ -n "$file" ] || continue
    dest="$out_dir/proptest-regressions/$file"
    mkdir -p "$(dirname "$dest")"
    cp "$file" "$dest"
    {
      printf '# %s\n' "$file"
      cat "$file"
    } >>"$note_file"
    printf '\n=== Saved proptest regression file: %s ===\n' "$file"
    cat "$file"
    if [ -z "${NIGHT_KEEP_REGRESSIONS:-}" ] && ! grep -qxF "$file" "$before_file"; then
      rm -f "$file"
      rmdir "$(dirname "$file")" 2>/dev/null || true
      rmdir "$(dirname "$(dirname "$file")")" 2>/dev/null || true
    fi
  done <"$after_file"
  rm -f "$after_file"
  if [ ! -s "$note_file" ]; then
    rm -f "$note_file"
  fi
}

run_rust_spec() {
  local spec="$1"
  local count="$2"
  local out_dir="$3"
  local idx="$4"
  local part pkg dir kind target ignored env_kind tests
  local cargo_bin="${NIGHT_CARGO:-cargo}"
  local chance="${CHANCE:-${GITHUB_RUN_ID:-1}}"
  local label log before_regs reg_note status ran expected
  local cmd=() env_cmd=() test_names=() repro="" t

  IFS='|' read -r part pkg dir kind target ignored env_kind tests <<<"$spec"

  if [ "$kind" = "lib" ]; then
    label="$part: $pkg --lib"
    cmd=("$cargo_bin" test --release --locked --package "$pkg" --lib)
  else
    label="$part: $pkg --test $target"
    cmd=("$cargo_bin" test --release --locked --package "$pkg" --test "$target")
  fi

  if [ "$ignored" = "yes" ] || [ "$tests" != "*" ]; then
    cmd+=(--)
    if [ "$ignored" = "yes" ]; then
      cmd+=(--ignored)
    fi
    if [ "$tests" != "*" ]; then
      cmd+=(--exact)
      # Intentional word splitting: test names never contain spaces.
      for t in $tests; do
        test_names+=("$t")
        cmd+=("$t")
      done
    fi
  fi

  case "$env_kind" in
    proptest)
      env_cmd=(env "PROPTEST_CASES=$count" "PROPTEST_PERSIST=1")
      repro="PROPTEST_CASES=$count cargo test --release --locked -p $pkg"
      ;;
    proptest_let_go)
      env_cmd=(env "PROPTEST_CASES=$count" "PROPTEST_PERSIST=1")
      repro="PROPTEST_CASES=$count cargo test --release --locked -p $pkg"
      ;;
    hard_stops)
      env_cmd=(env "HARD_STOPS=$count" "CHANCE=$chance")
      repro="HARD_STOPS=$count CHANCE=$chance cargo test --release --locked -p $pkg"
      ;;
    go_back_stops)
      env_cmd=(env "GO_BACK_STOPS=$count")
      repro="GO_BACK_STOPS=$count cargo test --release --locked -p $pkg"
      ;;
    empty_stops)
      env_cmd=(env "EMPTY_STOPS=$count")
      repro="EMPTY_STOPS=$count cargo test --release --locked -p $pkg"
      ;;
    crash)
      env_cmd=(env "CHANCE=$chance")
      repro="CHANCE=$chance cargo test --release --locked -p $pkg"
      ;;
    rounds)
      local rounds="${ROUNDS:-}"
      if [ -z "$rounds" ]; then
        if [ "$count" -lt 50 ]; then
          rounds="$count"
        else
          rounds=50
        fi
      fi
      env_cmd=(env "ROUNDS=$rounds")
      repro="ROUNDS=$rounds cargo test --release --locked -p $pkg"
      ;;
    plain)
      env_cmd=()
      repro="cargo test --release --locked -p $pkg"
      ;;
    *)
      echo "Unknown env kind: $env_kind" >&2
      exit 2
      ;;
  esac

  if [ "$kind" = "lib" ]; then
    repro="$repro --lib"
  else
    repro="$repro --test $target"
  fi
  if [ "$ignored" = "yes" ] || [ "$tests" != "*" ]; then
    repro="$repro --"
    [ "$ignored" = "yes" ] && repro="$repro --ignored"
    if [ "$tests" != "*" ]; then
      repro="$repro --exact $tests"
    fi
  fi
  if [ "$env_kind" = "proptest" ] || [ "$env_kind" = "proptest_let_go" ]; then
    repro="$repro
# To replay a saved cc <seed> line from proptest-regressions:
# put it into the named file under crates/core/proptest-regressions/ and run
# PROPTEST_PERSIST=1 PROPTEST_CASES=1 cargo test --release --locked -p $pkg --test $target"
  fi

  log="$out_dir/step-$(printf '%02d' "$idx")-$pkg-$target.log"
  before_regs="$out_dir/.regs-before"
  reg_note="$out_dir/regs-$(printf '%02d' "$idx").txt"
  find_regressions >"$before_regs"

  printf '\n==> %s\n' "$label"
  local began=$SECONDS
  status=0
  if [ "${#env_cmd[@]}" -gt 0 ]; then
    "${env_cmd[@]}" "${cmd[@]}" 2>&1 | tee "$log" || status=$?
  else
    "${cmd[@]}" 2>&1 | tee "$log" || status=$?
  fi
  local took=$((SECONDS - began))
  printf 'Finished %s in %ds (exit %d)\n' "$label" "$took" "$status"

  ran="$(count_ran "$log")"
  if [ "$tests" = "*" ]; then
    expected=1
    if [ "$status" -eq 0 ] && [ "$ran" -lt "$expected" ]; then
      printf 'Expected at least %d test(s) to run for %s, but %d ran. A test may have been removed.\n' \
        "$expected" "$label" "$ran" | tee -a "$log" >&2
      status=1
    fi
  else
    expected="${#test_names[@]}"
    if [ "$status" -eq 0 ] && [ "$ran" -ne "$expected" ]; then
      printf 'Expected %d test(s) to run for %s, but %d ran. A test may have been renamed.\n' \
        "$expected" "$label" "$ran" | tee -a "$log" >&2
      status=1
    fi
  fi

  collect_regressions "$before_regs" "$out_dir" "$reg_note"
  rm -f "$before_regs"

  if [ "$status" -ne 0 ]; then
    record_failure "$out_dir" "$idx" "$label" "$log" "$repro" "$reg_note"
    return 1
  fi
  return 0
}

run_store() {
  local count="$1"
  local out_dir="$2"
  local node_bin="${NIGHT_NODE:-node}"
  local failed=0 idx=0 mode extra label log status repro

  for mode in default places; do
    idx=$((idx + 1))
    if [ "$mode" = "default" ]; then
      extra=()
      label="store: random courses (1-$count)"
      repro="cd web && node scripts/random/run.ts --seeds 1-$count --steps 150
# For one failing seed N:
cd web && node scripts/random/run.ts --seed N --steps 150 --small"
    else
      extra=(--places)
      label="store: random courses with card drags (1-$count)"
      repro="cd web && node scripts/random/run.ts --seeds 1-$count --steps 150 --places
# For one failing seed N:
cd web && node scripts/random/run.ts --seed N --steps 150 --places --small"
    fi
    log="$out_dir/step-$(printf '%02d' "$idx")-store-$mode.log"
    printf '\n==> %s\n' "$label"
    local began=$SECONDS
    status=0
    (cd web && "$node_bin" scripts/random/run.ts --seeds "1-$count" --steps 150 ${extra[@]+"${extra[@]}"}) \
      2>&1 | tee "$log" || status=$?
    local took=$((SECONDS - began))
    printf 'Finished %s in %ds (exit %d)\n' "$label" "$took" "$status"
    if [ "$status" -eq 0 ] && ! grep -qE "^$count courses of 150 steps\." "$log"; then
      printf 'Expected %d store courses to run for %s, but output did not confirm it.\n' \
        "$count" "$label" | tee -a "$log" >&2
      status=1
    fi
    if [ "$status" -ne 0 ]; then
      record_failure "$out_dir" "$idx" "$label" "$log" "$repro" ""
      failed=1
    fi
  done
  return "$failed"
}

run_part() {
  local want_part="$1"
  local count="$2"
  local known=0 part out_dir own_tmp=0 failed=0 idx=0 spec sp
  for part in "${PARTS[@]}"; do
    [ "$part" = "$want_part" ] && known=1
  done
  if [ "$known" -ne 1 ]; then
    echo "Unknown night part: $want_part" >&2
    exit 2
  fi
  if ! is_positive_int "$count"; then
    echo "Count must be a positive whole number, got: $count" >&2
    exit 2
  fi

  if [ -n "${NIGHT_OUT:-}" ]; then
    out_dir="$NIGHT_OUT"
    mkdir -p "$out_dir"
  else
    out_dir="$(mktemp -d "${TMPDIR:-/tmp}/night-$want_part.XXXXXX")"
    own_tmp=1
  fi

  if [ "$want_part" = "store" ]; then
    run_store "$count" "$out_dir" || failed=1
  else
    for spec in "${RUST_SPECS[@]}"; do
      IFS='|' read -r sp _ <<<"$spec"
      [ "$sp" = "$want_part" ] || continue
      idx=$((idx + 1))
      run_rust_spec "$spec" "$count" "$out_dir" "$idx" || failed=1
    done
    if [ "$idx" -eq 0 ]; then
      echo "No tests configured for part: $want_part" >&2
      exit 1
    fi
  fi

  if [ "$failed" -ne 0 ]; then
    if [ -n "${GITHUB_STEP_SUMMARY:-}" ]; then
      local md
      for md in "$out_dir"/failures/*.md; do
        [ -f "$md" ] || continue
        cat "$md" >>"$GITHUB_STEP_SUMMARY"
        printf '\n' >>"$GITHUB_STEP_SUMMARY"
      done
    fi
    if [ "$own_tmp" -eq 1 ]; then
      echo "Failure logs and any regression files were saved in: $out_dir" >&2
    fi
    exit 1
  fi

  if [ "$own_tmp" -eq 1 ]; then
    rm -rf "${out_dir:?}"
  fi
}

# Static check that every named test function exists with the expected #[ignore] state,
# and that .github/workflows/night.yml matches scripts/night.sh and follows workflow rules.
check_all() {
  local errors=0 spec part pkg dir kind target ignored env_kind tests t bare files file found_ign
  local wf=".github/workflows/night.yml"

  for spec in "${RUST_SPECS[@]}"; do
    IFS='|' read -r part pkg dir kind target ignored env_kind tests <<<"$spec"
    if [ ! -f "crates/$dir/Cargo.toml" ]; then
      echo "Missing crate manifest: crates/$dir/Cargo.toml" >&2
      errors=1
      continue
    fi
    files=()
    if [ "$kind" = "test" ]; then
      if [ ! -f "crates/$dir/tests/$target.rs" ]; then
        echo "Missing integration test file: crates/$dir/tests/$target.rs" >&2
        errors=1
        continue
      fi
      files+=("crates/$dir/tests/$target.rs")
      if [ -d "crates/$dir/tests/$target" ]; then
        while IFS= read -r file; do
          [ -n "$file" ] && files+=("$file")
        done < <(find "crates/$dir/tests/$target" -name '*.rs' -type f | LC_ALL=C sort)
      fi
    elif [ "$kind" = "lib" ]; then
      if [ ! -d "crates/$dir/src" ]; then
        echo "Missing library source directory: crates/$dir/src" >&2
        errors=1
        continue
      fi
      while IFS= read -r file; do
        [ -n "$file" ] && files+=("$file")
      done < <(find "crates/$dir/src" -name '*.rs' -type f | LC_ALL=C sort)
    else
      echo "Unknown target kind: $kind" >&2
      errors=1
      continue
    fi

    if [ "$tests" != "*" ]; then
      for t in $tests; do
        bare="${t##*::}"
        # If the test path names module(s) (mod::fn), verify each module exists too.
        if [ "$t" != "$bare" ]; then
          local prefix="${t%::*}" mod_part
          local old_ifs="$IFS"
          IFS=':'
          for mod_part in $prefix; do
            [ -n "$mod_part" ] || continue
            if ! grep -qE "^[[:space:]]*(pub(\([^)]*\))?[[:space:]]+)?mod[[:space:]]+$mod_part([[:space:]]|[;{]|$)" "${files[@]}"; then
              echo "Module '$mod_part' for test '$t' not found in $pkg ($kind $target)" >&2
              errors=1
            fi
          done
          IFS="$old_ifs"
        fi
        # Check the attribute block directly above `fn <bare>(` in the target's files.
        found_ign="$(
          awk -v name="$bare" '
            FNR == 1 { has_test = 0; has_ignore = 0 }
            /^[[:space:]]*#\[test\]/ { has_test = 1; next }
            /^[[:space:]]*#\[ignore/ { has_ignore = 1; next }
            /^[[:space:]]*#\[/ || /^[[:space:]]*\/\// || /^[[:space:]]*$/ { next }
            {
              if (match($0, "^[[:space:]]*(pub[[:space:]]+)?(async[[:space:]]+)?fn[[:space:]]+" name "([[:space:]]*\\(|$)")) {
                if (has_test) {
                  print has_ignore ? "ignored" : "normal"
                  found = 1
                  exit
                }
              }
              has_test = 0
              has_ignore = 0
            }
            END { if (!found) print "missing" }
          ' "${files[@]}"
        )"
        case "$found_ign" in
          missing)
            echo "Named test not found in $pkg ($kind $target): $t" >&2
            errors=1
            ;;
          ignored)
            if [ "$ignored" != "yes" ]; then
              echo "Test $t in $pkg is #[ignore] but night.sh runs it without --ignored." >&2
              errors=1
            fi
            ;;
          normal)
            if [ "$ignored" = "yes" ]; then
              echo "Test $t in $pkg is not #[ignore] but night.sh runs it with --ignored." >&2
              errors=1
            fi
            ;;
        esac
      done
    fi
  done

  if [ ! -f "web/scripts/random/run.ts" ]; then
    echo "Missing store random test script: web/scripts/random/run.ts" >&2
    errors=1
  fi

  if [ ! -f "$wf" ]; then
    echo "Missing workflow: $wf" >&2
    exit 1
  fi

  for part in "${PARTS[@]}"; do
    if ! grep -qE "scripts/night\\.sh[[:space:]]+$part([[:space:]]|\$)" "$wf"; then
      echo "$wf does not run night part: $part" >&2
      errors=1
    fi
    if ! grep -qF "$part=" "$wf"; then
      echo "$wf report job does not pass result for part: $part" >&2
      errors=1
    fi
  done

  if ! grep -qF "scripts/night.sh report" "$wf"; then
    echo "$wf does not call scripts/night.sh report" >&2
    errors=1
  fi

  local bad_uses
  bad_uses="$(grep -E '^[[:space:]]*-?[[:space:]]*uses:' "$wf" | grep -vE '@[0-9a-f]{40}([[:space:]]|#|$)' || true)"
  if [ -n "$bad_uses" ]; then
    echo "$wf has unpinned action(s):" >&2
    echo "$bad_uses" >&2
    errors=1
  fi

  if ! grep -qF "github.repository == '$REPO_SLUG'" "$wf"; then
    echo "$wf must restrict runs to $REPO_SLUG" >&2
    errors=1
  fi

  local issues_write_count
  issues_write_count="$(grep -cE '^[[:space:]]*issues:[[:space:]]*write' "$wf" || true)"
  if [ "$issues_write_count" -ne 1 ]; then
    echo "$wf must grant issues: write in the report job only (found $issues_write_count)" >&2
    errors=1
  fi
  if awk '/^jobs:/{exit} /issues:[[:space:]]*write/{found=1} END{exit !found}' "$wf"; then
    echo "$wf must not grant issues: write at top level" >&2
    errors=1
  fi

  # Every job under jobs: must declare timeout-minutes and restrict to REPO_SLUG.
  local missing_job_guards
  missing_job_guards="$(
    awk -v repo="$REPO_SLUG" -v sq="'" '
      function check_job() {
        if (job == "") return
        if (!has_timeout) print job " (missing timeout-minutes)"
        if (!has_repo) print job " (missing repository guard)"
      }
      /^jobs:[[:space:]]*$/ { in_jobs = 1; next }
      in_jobs && /^[^[:space:]#]/ { check_job(); job = ""; in_jobs = 0 }
      in_jobs && /^  [A-Za-z0-9_-]+:[[:space:]]*$/ {
        check_job()
        job = $1
        sub(/:$/, "", job)
        has_timeout = 0
        has_repo = 0
        next
      }
      in_jobs && /^    timeout-minutes:[[:space:]]*[0-9]+/ { has_timeout = 1 }
      in_jobs && /^    if:/ && index($0, "github.repository == " sq repo sq) > 0 { has_repo = 1 }
      END { check_job() }
    ' "$wf"
  )"
  if [ -n "$missing_job_guards" ]; then
    echo "$wf job guard(s) missing:" >&2
    echo "$missing_job_guards" >&2
    errors=1
  fi

  # Every action used in night.yml must already be pinned in ci.yml (when ci.yml is present).
  if [ -f ".github/workflows/ci.yml" ]; then
    local act ci_acts
    ci_acts="$(grep -E '^[[:space:]]*-?[[:space:]]*uses:' .github/workflows/ci.yml | sed -E 's/^[[:space:]]*-?[[:space:]]*uses:[[:space:]]*([^[:space:]#]+).*/\1/' | LC_ALL=C sort -u)"
    while IFS= read -r act; do
      [ -n "$act" ] || continue
      if ! grep -qxF "$act" <<<"$ci_acts"; then
        echo "$wf uses an action not pinned in ci.yml: $act" >&2
        errors=1
      fi
    done < <(grep -E '^[[:space:]]*-?[[:space:]]*uses:' "$wf" | sed -E 's/^[[:space:]]*-?[[:space:]]*uses:[[:space:]]*([^[:space:]#]+).*/\1/' | LC_ALL=C sort -u)
  fi

  [ "$errors" -eq 0 ]
}

report_run() {
  local gh_bin="${NIGHT_GH:-gh}"
  local repo="${NIGHT_REPO:-${GITHUB_REPOSITORY:-}}"
  local sha="${NIGHT_SHA:-${GITHUB_SHA:-unknown}}"
  local short_sha="${sha:0:7}"
  local run_url="${NIGHT_RUN_URL:-}"
  local out_dir="${NIGHT_OUT:-}"
  local failed_parts=() skipped_parts=() passed_parts=()
  local pair part res issue body md

  if [ -z "$run_url" ] && [ -n "${GITHUB_SERVER_URL:-}" ] && [ -n "$repo" ] && [ -n "${GITHUB_RUN_ID:-}" ]; then
    run_url="$GITHUB_SERVER_URL/$repo/actions/runs/$GITHUB_RUN_ID"
  fi
  if [ -z "$repo" ]; then
    echo "NIGHT_REPO or GITHUB_REPOSITORY must be set." >&2
    exit 2
  fi
  if [ $# -lt 1 ]; then
    echo "Usage: scripts/night.sh report <part=result>..." >&2
    exit 2
  fi

  for pair in "$@"; do
    case "$pair" in
      *=*)
        part="${pair%%=*}"
        res="${pair#*=}"
        ;;
      *)
        echo "Bad result argument (expected part=result): $pair" >&2
        exit 2
        ;;
    esac
    case "$res" in
      success) passed_parts+=("$part") ;;
      skipped) skipped_parts+=("$part") ;;
      *)       failed_parts+=("$part") ;;
    esac
  done

  issue="$("$gh_bin" issue list --repo "$repo" --label night --state open --limit 1 --json number --jq '.[0].number // empty')"
  body="$(mktemp "${TMPDIR:-/tmp}/night-report.XXXXXX")"

  if [ "${#failed_parts[@]}" -gt 0 ]; then
    local joined=""
    for part in "${failed_parts[@]}"; do
      joined="${joined:+$joined, }$part"
    done
    {
      printf 'Nightly tests failed on `%s`.\n\n' "$short_sha"
      if [ -n "$run_url" ]; then
        printf 'Run: %s\n\n' "$run_url"
      fi
      printf 'Failed part(s): %s.\n\n' "$joined"
      for part in "${failed_parts[@]}"; do
        local any=0
        if [ -n "$out_dir" ] && [ -d "$out_dir/$part/failures" ]; then
          for md in "$out_dir/$part/failures"/*.md; do
            [ -f "$md" ] || continue
            cat "$md"
            printf '\n'
            any=1
          done
        fi
        if [ "$any" -eq 0 ]; then
          printf '### %s\n\n' "$part"
          printf 'This job failed, timed out, or was stopped before saving a failure log. Open the run link above to read the log.\n\n'
          printf 'To run this part on your own computer:\n'
          printf '```sh\nscripts/night.sh %s\n```\n\n' "$part"
        fi
      done
    } >"$body"

    if [ -n "${GITHUB_STEP_SUMMARY:-}" ]; then
      cat "$body" >>"$GITHUB_STEP_SUMMARY"
    fi

    if [ -n "$issue" ]; then
      "$gh_bin" issue comment "$issue" --repo "$repo" --body-file "$body"
    else
      if ! "$gh_bin" label list --repo "$repo" --search night --json name --jq '.[].name' | grep -qxF "night"; then
        "$gh_bin" label create night --repo "$repo" --description "Nightly long test runs" --color B60205
      fi
      "$gh_bin" issue create --repo "$repo" --label night --title "Nightly tests failed" --body-file "$body"
    fi
  elif [ "${#skipped_parts[@]}" -eq 0 ] && [ "${#passed_parts[@]}" -gt 0 ]; then
    if [ -n "$issue" ]; then
      {
        printf 'All nightly tests passed on `%s`.\n' "$short_sha"
        if [ -n "$run_url" ]; then
          printf '\nRun: %s\n' "$run_url"
        fi
      } >"$body"
      if [ -n "${GITHUB_STEP_SUMMARY:-}" ]; then
        cat "$body" >>"$GITHUB_STEP_SUMMARY"
      fi
      "$gh_bin" issue comment "$issue" --repo "$repo" --body-file "$body"
      "$gh_bin" issue close "$issue" --repo "$repo"
    fi
  fi
  rm -f "$body"
}

[ $# -ge 1 ] || usage

case "$1" in
  --list)
    [ $# -eq 1 ] || usage
    list_specs
    ;;
  --check)
    [ $# -eq 1 ] || usage
    check_all
    ;;
  report)
    shift
    report_run "$@"
    ;;
  -*)
    usage
    ;;
  *)
    [ $# -le 2 ] || usage
    run_part "$1" "${2:-$DEFAULT_COUNT}"
    ;;
esac
