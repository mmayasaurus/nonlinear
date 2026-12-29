#!/usr/bin/env bash
# Only on the branch for trying things out: runs one test program again and again, several at once,
# and says what came of it.
set -uo pipefail
cd "$(dirname "$0")/.."
what="$1" at_once="$2" rounds="$3"
cargo test --package nonlinear-server --locked --lib --test sending --test sending_before --no-run 2>&1 | grep -E "^error|Executable"
newest() { ls -t target/debug/build/nonlinear-server/*/out/"$1"-* | grep -v '\.' | head -1; }
case "$what" in
  before) program="$(newest sending_before)"; only=() ;;
  after) program="$(newest sending)"; only=() ;;
  watch) program="$(newest nonlinear_server)"; only=(watch_tests listen_tests) ;;
esac
echo "program: $program"
mkdir -p looks
for round in $(seq 1 "$rounds"); do
  for one in $(seq 1 "$at_once"); do
    "$program" ${only[@]+"${only[@]}"} > "looks/$round-$one.txt" 2>&1 &
  done
  wait
done
echo "good: $(cat looks/*.txt | grep -ac '^test result: ok'), not good: $(cat looks/*.txt | grep -ac '^test result: FAILED')"
cat looks/*.txt | grep -a '^test .*FAILED$' | sort | uniq -c
for file in looks/*.txt; do
  if grep -aq '^test result: FAILED' "$file"; then
    echo "== $file"; grep -aE '^HELD|^DONE|panicked|waited too long|^test .*FAILED$' "$file" | cut -c1-600 | tail -30
  fi
done
exit 0
