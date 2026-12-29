#!/usr/bin/env bash
# Only on the branch for trying things out: runs the tests of `sending` again and again, and says
# which connections were cut, and whether a whole call lay there unread.
set -uo pipefail
cd "$(dirname "$0")/.."
at_once="$1" rounds="$2"
nproc; uname -r; cat /proc/sys/net/core/somaxconn; ulimit -n
cargo test --package nonlinear-server --locked --lib --test sending --no-run 2>&1 | tail -3
cargo test --package nonlinear-server --locked --lib listen_tests 2>&1 | grep -E "^test |panicked|called|test result"
program="$(ls -t target/debug/build/nonlinear-server/*/out/sending-* target/debug/deps/sending-* 2>/dev/null | grep -v '\.' | head -1)"
echo "program: $program"
mkdir -p looks
for round in $(seq 1 "$rounds"); do
  for one in $(seq 1 "$at_once"); do
    "$program" > "looks/$round-$one.txt" 2>&1 &
  done
  wait
done
for file in looks/*.txt; do
  server="$(grep -ao 'SENT server=[0-9]*' "$file" | cut -d= -f2)"
  cut="$(grep -ac "^CUT server=$server " "$file")"
  unread="$(grep -a "^CUT server=$server " "$file" | grep -c 'there=Ok([1-9]')"
  slow="$(grep -ac "^SLOW server=$server " "$file")"
  echo "$file $(grep -a '^DONE' "$file" | cut -d' ' -f3-) cut=$cut unread=$unread slow=$slow $(grep -a '^test result' "$file" | cut -c1-60) failed: $(grep -a '^test .*FAILED' "$file" | cut -d' ' -f2 | tr '\n' ' ')"
  grep -a "^CUT server=$server " "$file" | head -40
  grep -a "^SLOW server=$server " "$file" | head -40
done
exit 0
