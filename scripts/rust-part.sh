#!/usr/bin/env bash
# Runs one of the seven Linux Rust test parts, or checks that all seven together
# cover every non-app crate and integration test file exactly once.
# Used by .github/workflows/ci.yml and .github/workflows/try.yml.
# Exit codes: 0 passed, 1 test or coverage check failed, 2 bad arguments.
set -euo pipefail

cd "$(dirname "$0")/.."

PARTS=(core-1 core-2 server-1 server-2 non proof rest)
CRATES=(carrier carry-kit core import linear non proof server wire)

list_files() {
  local dir="$1" file
  for file in "$dir"/*.rs; do
    [ -e "$file" ] || continue
    printf '%s\n' "$file"
  done | LC_ALL=C sort
}

half_files() {
  local dir="$1" rem="$2" i=0 file
  while IFS= read -r file; do
    [ -n "$file" ] || continue
    if [ $((i % 2)) -eq "$rem" ]; then
      printf '%s\n' "$file"
    fi
    i=$((i + 1))
  done < <(list_files "$dir")
}

part_files() {
  local dir
  case "$1" in
    core-1)   half_files crates/core/tests 0 ;;
    core-2)   half_files crates/core/tests 1 ;;
    server-1) half_files crates/server/tests 0 ;;
    server-2) half_files crates/server/tests 1 ;;
    non)      list_files crates/non/tests ;;
    proof)    list_files crates/proof/tests ;;
    rest)
      for dir in crates/wire/tests crates/import/tests crates/linear/tests crates/carrier/tests crates/carry-kit/tests; do
        list_files "$dir"
      done
      ;;
    *) echo "Unknown Rust part: $1" >&2; exit 2 ;;
  esac
}

run_half() {
  local pkg="$1" dir="$2" rem="$3" file
  local args=()
  while IFS= read -r file; do
    [ -n "$file" ] || continue
    args+=(--test "$(basename "$file" .rs)")
  done < <(half_files "$dir" "$rem")
  if [ "$rem" -eq 0 ]; then
    cargo test --package "$pkg" --locked --lib ${args[@]+"${args[@]}"}
    cargo test --package "$pkg" --locked --doc
  elif [ "${#args[@]}" -gt 0 ]; then
    cargo test --package "$pkg" --locked "${args[@]}"
  fi
}

check_parts() {
  local want_crates got_crates want_tests got_tests dir part wf joined matrix
  want_crates="$(
    for dir in crates/*/Cargo.toml; do
      [ -e "$dir" ] || continue
      dir="$(basename "$(dirname "$dir")")"
      [ "$dir" = app ] || printf '%s\n' "$dir"
    done | LC_ALL=C sort
  )"
  got_crates="$(printf '%s\n' "${CRATES[@]}" | LC_ALL=C sort)"
  if [ "$want_crates" != "$got_crates" ]; then
    echo "The seven Rust parts do not match the crates under crates/." >&2
    diff -u <(printf '%s\n' "$want_crates") <(printf '%s\n' "$got_crates") >&2 || true
    exit 1
  fi

  want_tests="$(
    for dir in crates/*/tests; do
      [ -d "$dir" ] || continue
      [ "$dir" = crates/app/tests ] && continue
      list_files "$dir"
    done | LC_ALL=C sort
  )"
  got_tests="$(
    for part in "${PARTS[@]}"; do
      part_files "$part"
    done | LC_ALL=C sort
  )"
  if [ "$want_tests" != "$got_tests" ]; then
    echo "The seven Rust parts do not cover every test file once." >&2
    diff -u <(printf '%s\n' "$want_tests") <(printf '%s\n' "$got_tests") >&2 || true
    exit 1
  fi

  joined=""
  for part in "${PARTS[@]}"; do
    joined="${joined:+$joined, }$part"
  done
  matrix="part: [$joined]"
  for wf in .github/workflows/ci.yml .github/workflows/try.yml; do
    if [ -f "$wf" ] && ! grep -qF "$matrix" "$wf"; then
      echo "$wf does not list the seven Rust parts: $matrix" >&2
      exit 1
    fi
  done
}

if [ $# -ne 1 ]; then
  echo "Usage: rust-part.sh <part|--check|--list>" >&2
  exit 2
fi

case "$1" in
  --check)
    check_parts
    ;;
  --list)
    for part in "${PARTS[@]}"; do
      while IFS= read -r file; do
        [ -n "$file" ] || continue
        printf '%s\t%s\n' "$part" "$file"
      done < <(part_files "$part")
    done
    ;;
  core-1)   run_half nonlinear-core crates/core/tests 0 ;;
  core-2)   run_half nonlinear-core crates/core/tests 1 ;;
  # Check each program once, where the integration tests already build it.
  server-1)
    run_half nonlinear-server crates/server/tests 0
    scripts/check-addresses.sh "${CARGO_TARGET_DIR:-target}/debug/nonlinear-server"
    ;;
  server-2) run_half nonlinear-server crates/server/tests 1 ;;
  non)
    cargo test --package non --locked
    scripts/check-addresses.sh "${CARGO_TARGET_DIR:-target}/debug/non"
    ;;
  proof)    cargo test --package nonlinear-proof --locked ;;
  rest)
    cargo fmt --check
    cargo clippy --workspace --exclude nonlinear-app --all-targets --locked --keep-going -- -D warnings
    cargo test \
      --package nonlinear-wire \
      --package nonlinear-import \
      --package nonlinear-linear \
      --package nonlinear-carrier \
      --package nonlinear-carry-kit \
      --locked
    scripts/check-addresses.sh "${CARGO_TARGET_DIR:-target}/debug/kit-carrier"
    ;;
  *)
    echo "Unknown Rust part: $1" >&2
    exit 2
    ;;
esac
