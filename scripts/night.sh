#!/usr/bin/env bash
# Runs the long nightly tests and checks that every named test and workflow rule
# stays intact. On failure, saves the last 200 lines of each failed step's log
# and any seeds or proptest-regressions files into NIGHT_OUT.
#
#   scripts/night.sh <part> [count]   run one part (default count: 500)
#   scripts/night.sh --list           list every part and test
#   scripts/night.sh --check          check that named tests and night.yml match
#
# Parts: walks, more-walks, chats, stops-server, stops-core, long, store.
# Exit codes: 0 passed, 1 test or check failed, 2 bad arguments.
set -euo pipefail

cd "$(dirname "$0")/.."

PARTS=(walks more-walks chats stops-server stops-core long store)
DEFAULT_COUNT=500
MAX_TAIL_LINES=200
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
  "more-walks|nonlinear-core|core|test|let_go|no|proptest|a_backup_from_before_can_be_put_back_with_all_its_files_after_every_step"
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
  local spec part pkg _dir kind target ignored _env_kind tests
  for spec in "${RUST_SPECS[@]}"; do
    IFS='|' read -r part pkg _dir kind target ignored _env_kind tests <<<"$spec"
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

# List existing proptest regression files under crates/.
find_regressions() {
  if [ -d crates ]; then
    find crates -path '*/proptest-regressions/*' -type f 2>/dev/null | LC_ALL=C sort || true
  fi
}

# Collect newly created proptest-regressions files into $out_dir and note their contents.
collect_regressions() {
  local before_file="$1"
  local work_dir="$2"
  local out_dir="$3"
  local note_file="$4"
  local after_file="$work_dir/.regs-after"
  local file dest

  find_regressions >"$after_file"
  : >"$note_file"
  while IFS= read -r file; do
    [ -n "$file" ] || continue
    mkdir -p "$out_dir"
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

# Save the last 200 lines of a failed step's log and its seeds into $out_dir.
save_failure() {
  local out_dir="$1"
  local slug="$2"
  local label="$3"
  local full_log="$4"
  local repro="$5"
  local reg_note="$6"
  local failed_tests seeds

  mkdir -p "$out_dir"
  tail -n "$MAX_TAIL_LINES" "$full_log" >"$out_dir/$slug.log"

  failed_tests="$(
    awk '
      /^test .* \.\.\. FAILED$/ {
        sub(/^test /, "")
        sub(/ \.\.\. FAILED$/, "")
        print
      }
    ' "$full_log" | LC_ALL=C sort -u || true
  )"

  seeds="$(
    {
      grep -E '^CHANCE=[0-9]+' "$full_log" || true
      grep -E '^seed [0-9]+,' "$full_log" || true
      if [ -n "$reg_note" ] && [ -f "$reg_note" ]; then
        grep -E '^cc [0-9a-f]+' "$reg_note" || true
      fi
    } | head -n 20 || true
  )"

  {
    printf '=== %s ===\n' "$label"
    if [ -n "$failed_tests" ]; then
      printf 'Failed test(s):\n%s\n' "$failed_tests"
    fi
    if [ -n "$seeds" ]; then
      printf 'Seed(s):\n%s\n' "$seeds"
    fi
    if [ -n "$reg_note" ] && [ -f "$reg_note" ]; then
      printf 'Proptest regression file(s):\n'
      cat "$reg_note"
    fi
    printf 'Log tail (last %d lines): %s.log\n' "$MAX_TAIL_LINES" "$slug"
    printf 'To run again locally:\n%s\n\n' "$repro"
  } >>"$out_dir/seeds.txt"
}

run_rust_spec() {
  local spec="$1"
  local count="$2"
  local work_dir="$3"
  local out_dir="$4"
  local idx="$5"
  local part pkg _dir kind target ignored env_kind tests
  local cargo_bin="${NIGHT_CARGO:-cargo}"
  local chance="${CHANCE:-${GITHUB_RUN_ID:-1}}"
  local label slug log before_regs reg_note status ran expected began took
  local cmd=() env_cmd=() test_names=() repro="" rounds t

  IFS='|' read -r part pkg _dir kind target ignored env_kind tests <<<"$spec"

  if [ "$kind" = "lib" ]; then
    label="$part: $pkg --lib"
    slug="$(printf '%02d-%s-lib' "$idx" "$pkg")"
    cmd=("$cargo_bin" test --release --locked --package "$pkg" --lib)
  else
    label="$part: $pkg --test $target"
    slug="$(printf '%02d-%s-%s' "$idx" "$pkg" "$target")"
    cmd=("$cargo_bin" test --release --locked --package "$pkg" --test "$target")
  fi

  if [ "$ignored" = "yes" ] || [ "$tests" != "*" ]; then
    cmd+=(--)
    if [ "$ignored" = "yes" ]; then
      cmd+=(--ignored)
    fi
    if [ "$tests" != "*" ]; then
      cmd+=(--exact)
      read -r -a test_names <<<"$tests"
      for t in "${test_names[@]}"; do
        cmd+=("$t")
      done
    fi
  fi

  case "$env_kind" in
    proptest)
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
      rounds="${ROUNDS:-}"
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
  if [ "$env_kind" = "proptest" ]; then
    repro="$repro
# To replay a saved cc <seed> line from proptest-regressions:
# put it into the named file under crates/core/proptest-regressions/ and run
# PROPTEST_PERSIST=1 PROPTEST_CASES=1 cargo test --release --locked -p $pkg --test $target"
  fi

  log="$work_dir/$slug.log"
  before_regs="$work_dir/.regs-before"
  reg_note="$work_dir/regs-$idx.txt"
  find_regressions >"$before_regs"

  printf '\n==> %s\n' "$label"
  began=$SECONDS
  status=0
  if [ "${#env_cmd[@]}" -gt 0 ]; then
    "${env_cmd[@]}" "${cmd[@]}" 2>&1 | tee "$log" || status=$?
  else
    "${cmd[@]}" 2>&1 | tee "$log" || status=$?
  fi
  took=$((SECONDS - began))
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

  collect_regressions "$before_regs" "$work_dir" "$out_dir" "$reg_note"
  rm -f "$before_regs"

  if [ "$status" -ne 0 ]; then
    save_failure "$out_dir" "$slug" "$label" "$log" "$repro" "$reg_note"
    return 1
  fi
  return 0
}

run_store() {
  local count="$1"
  local work_dir="$2"
  local out_dir="$3"
  local node_bin="${NIGHT_NODE:-node}"
  local failed=0 idx=0 mode extra label slug log status repro began took

  for mode in default places; do
    idx=$((idx + 1))
    slug="$(printf '%02d-store-%s' "$idx" "$mode")"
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
    log="$work_dir/$slug.log"
    printf '\n==> %s\n' "$label"
    began=$SECONDS
    status=0
    (cd web && "$node_bin" scripts/random/run.ts --seeds "1-$count" --steps 150 ${extra[@]+"${extra[@]}"}) \
      2>&1 | tee "$log" || status=$?
    took=$((SECONDS - began))
    printf 'Finished %s in %ds (exit %d)\n' "$label" "$took" "$status"
    if [ "$status" -eq 0 ] && ! grep -qE "^$count courses of 150 steps\." "$log"; then
      printf 'Expected %d store courses to run for %s, but output did not confirm it.\n' \
        "$count" "$label" | tee -a "$log" >&2
      status=1
    fi
    if [ "$status" -ne 0 ]; then
      save_failure "$out_dir" "$slug" "$label" "$log" "$repro" ""
      failed=1
    fi
  done
  return "$failed"
}

run_part() {
  local want_part="$1"
  local count="$2"
  local known=0 part work_dir out_dir own_out=0 failed=0 idx=0 spec sp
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

  work_dir="$(mktemp -d "${TMPDIR:-/tmp}/night-work-$want_part.XXXXXX")"
  if [ -n "${NIGHT_OUT:-}" ]; then
    out_dir="$NIGHT_OUT"
  else
    out_dir="$(mktemp -d "${TMPDIR:-/tmp}/night-$want_part.XXXXXX")"
    own_out=1
  fi

  if [ "$want_part" = "store" ]; then
    run_store "$count" "$work_dir" "$out_dir" || failed=1
  else
    for spec in "${RUST_SPECS[@]}"; do
      IFS='|' read -r sp _ <<<"$spec"
      [ "$sp" = "$want_part" ] || continue
      idx=$((idx + 1))
      run_rust_spec "$spec" "$count" "$work_dir" "$out_dir" "$idx" || failed=1
    done
    if [ "$idx" -eq 0 ]; then
      rm -rf "${work_dir:?}"
      [ "$own_out" -eq 1 ] && rm -rf "${out_dir:?}"
      echo "No tests configured for part: $want_part" >&2
      exit 1
    fi
  fi

  rm -rf "${work_dir:?}"

  if [ "$failed" -ne 0 ]; then
    if [ -n "${GITHUB_STEP_SUMMARY:-}" ] && [ -f "$out_dir/seeds.txt" ]; then
      {
        printf '```\n'
        cat "$out_dir/seeds.txt"
        printf '```\n'
      } >>"$GITHUB_STEP_SUMMARY"
    fi
    if [ "$own_out" -eq 1 ]; then
      echo "Failure log tails and seeds were saved in: $out_dir" >&2
    fi
    exit 1
  fi

  if [ "$own_out" -eq 1 ]; then
    rm -rf "${out_dir:?}"
  fi
}

# Static check that every named test function exists with the expected #[ignore] state,
# and that .github/workflows/night.yml matches scripts/night.sh and follows workflow rules.
check_all() {
  local errors=0 spec part pkg dir kind target ignored _env_kind tests t bare file found_ign
  local files=() test_names=() mod_parts=()
  local wf=".github/workflows/night.yml"

  for spec in "${RUST_SPECS[@]}"; do
    IFS='|' read -r part pkg dir kind target ignored _env_kind tests <<<"$spec"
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
      read -r -a test_names <<<"$tests"
      for t in "${test_names[@]}"; do
        bare="${t##*::}"
        # If the test path names module(s) (mod::fn), verify each module exists too.
        if [ "$t" != "$bare" ]; then
          local prefix="${t%::*}" mod_part
          IFS=':' read -r -a mod_parts <<<"$prefix"
          for mod_part in "${mod_parts[@]}"; do
            [ -n "$mod_part" ] || continue
            if ! grep -qE "^[[:space:]]*(pub(\([^)]*\))?[[:space:]]+)?mod[[:space:]]+$mod_part([[:space:]]|[;{]|$)" "${files[@]}"; then
              echo "Module '$mod_part' for test '$t' not found in $pkg ($kind $target)" >&2
              errors=1
            fi
          done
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

  # shellcheck disable=SC2016
  if ! grep -qF 'scripts/night.sh "${{ matrix.part }}"' "$wf"; then
    echo "$wf does not run scripts/night.sh with matrix.part" >&2
    errors=1
  fi

  # Check that the matrix lists every part in PARTS with a numeric minutes limit.
  local matrix_parts matrix_bad
  matrix_parts="$(
    awk '
      /^[[:space:]]*-[[:space:]]*part:[[:space:]]*/ {
        p = $0
        sub(/^[[:space:]]*-[[:space:]]*part:[[:space:]]*/, "", p)
        sub(/[[:space:]]*(#.*)?$/, "", p)
        print p
      }
    ' "$wf" | LC_ALL=C sort
  )"
  local want_parts
  want_parts="$(printf '%s\n' "${PARTS[@]}" | LC_ALL=C sort)"
  if [ "$matrix_parts" != "$want_parts" ]; then
    echo "$wf matrix parts do not match scripts/night.sh." >&2
    diff -u <(printf '%s\n' "$want_parts") <(printf '%s\n' "$matrix_parts") >&2 || true
    errors=1
  fi

  matrix_bad="$(
    awk '
      function check_item() {
        if (part != "" && !has_min) print part
      }
      /^[[:space:]]*-[[:space:]]*part:[[:space:]]*/ {
        check_item()
        part = $0
        sub(/^[[:space:]]*-[[:space:]]*part:[[:space:]]*/, "", part)
        sub(/[[:space:]]*(#.*)?$/, "", part)
        has_min = 0
        next
      }
      part != "" && /^[[:space:]]*minutes:[[:space:]]*[1-9][0-9]*([[:space:]]*(#.*)?)?$/ {
        has_min = 1
        next
      }
      part != "" && !/^[[:space:]]*#/ && !/^[[:space:]]*$/ && !/^[[:space:]]{10,}/ {
        check_item()
        part = ""
      }
      END { check_item() }
    ' "$wf"
  )"
  if [ -n "$matrix_bad" ]; then
    echo "$wf matrix entry missing numeric minutes: $matrix_bad" >&2
    errors=1
  fi

  local bad_uses
  bad_uses="$(grep -E '^[[:space:]]*-?[[:space:]]*uses:' "$wf" | grep -vE '@[0-9a-f]{40}([[:space:]]|#|$)' || true)"
  if [ -n "$bad_uses" ]; then
    echo "$wf has unpinned action(s):" >&2
    echo "$bad_uses" >&2
    errors=1
  fi

  # Nothing in this repository writes to GitHub by itself.
  if grep -qE '^[[:space:]]*[a-z-]+:[[:space:]]*write([[:space:]]|#|$)' "$wf"; then
    echo "$wf must not request any write permission." >&2
    errors=1
  fi
  if ! grep -qE '^[[:space:]]*contents:[[:space:]]*read([[:space:]]|#|$)' "$wf"; then
    echo "$wf must declare contents: read permission." >&2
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
      in_jobs && /^    timeout-minutes:[[:space:]]*([1-9][0-9]*|\$\{\{[[:space:]]*matrix\.minutes[[:space:]]*\}\})/ {
        has_timeout = 1
      }
      in_jobs && /^    if:/ && index($0, "github.repository == " sq repo sq) > 0 {
        has_repo = 1
      }
      END { check_job() }
    ' "$wf"
  )"
  if [ -n "$missing_job_guards" ]; then
    echo "$wf job guard(s) missing:" >&2
    echo "$missing_job_guards" >&2
    errors=1
  fi

  # Must upload failure logs and seeds with 14-day retention.
  if ! grep -qE '^[[:space:]]*-?[[:space:]]*uses:[[:space:]]*actions/upload-artifact@[0-9a-f]{40}' "$wf" ||
     ! grep -qE '^[[:space:]]*retention-days:[[:space:]]*14([[:space:]]|#|$)' "$wf"; then
    echo "$wf must upload failure artifacts with actions/upload-artifact and retention-days: 14." >&2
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
  -*)
    usage
    ;;
  *)
    [ $# -le 2 ] || usage
    run_part "$1" "${2:-$DEFAULT_COUNT}"
    ;;
esac
