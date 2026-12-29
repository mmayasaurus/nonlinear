#!/usr/bin/env bash
# Only on the branch for trying things out: runs the tests with many connections again and again,
# several at once, and says for each call that got no answer whether its connection was cut.
set -uo pipefail
cd "$(dirname "$0")/.."
at_once="$1" rounds="$2"
cargo test --package nonlinear-server --locked --test sending --no-run 2>&1 | grep -E "^error|Executable"
program="$(ls -t target/debug/build/nonlinear-server/*/out/sending-* | grep -v '\.' | head -1)"
mkdir -p looks
for round in $(seq 1 "$rounds"); do
  for one in $(seq 1 "$at_once"); do
    "$program" more_calls a_flood an_agent_that_hangs every_request fifty whoever_has_no > "looks/$round-$one.txt" 2>&1 &
  done
  wait
done
echo "good: $(cat looks/*.txt | grep -ac '^test result: ok'), not good: $(cat looks/*.txt | grep -ac '^test result: FAILED')"
cat looks/*.txt | grep -a '^test .*FAILED$' | sort | uniq -c
echo "cut with at most 1 answer: $(cat looks/*.txt | grep -ac '^CUT'), of these with something unread: $(cat looks/*.txt | grep -a '^CUT' | grep -c 'there=true')"
cat looks/*.txt | grep -a '^CUT' | grep 'there=true' | head -20
for file in looks/*.txt; do
  grep -a '^LOST' "$file" | while read -r _ server peer rest; do
    echo "$file LOST $server $peer $rest"; grep -a "^CUT $server $peer " "$file" || echo "  its connection was not cut to make room"
  done
done
exit 0
