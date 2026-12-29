#!/usr/bin/env bash
# Only on the branch for trying things out. look.sh AT-ONCE ROUNDS: with 0 at once the queue of new
# connections by itself, with a number all tests of `sending`, with a negative one only those with
# many connections. Says what came of it, and with which words a connection broke.
set -uo pipefail
cd "$(dirname "$0")/.."
at_once="$1" rounds="$2"
cargo test --package nonlinear-server --locked --test sending --test queue_try --no-run 2>&1 | grep -E "^error|Executable"
newest() { ls -t target/debug/build/nonlinear-server/*/out/"$1"-* | grep -v '\.' | head -1; }
if [ "$at_once" -eq 0 ]; then
  for _ in $(seq 1 "$rounds"); do "$(newest queue_try)" --nocapture 2>&1 | grep -aE "QUEUE|panicked|test result"; done
  exit 0
fi
[ -n "${LENGTH:-}" ] && export QUEUE="$LENGTH"
only=()
[ "$at_once" -lt 0 ] && only=(more_calls a_flood an_agent_that_hangs every_request fifty whoever_has_no)
program="$(newest sending)"
mkdir -p looks
for round in $(seq 1 "$rounds"); do
  for one in $(seq 1 "${at_once#-}"); do
    "$program" ${only[@]+"${only[@]}"} > "looks/$round-$one.txt" 2>&1 &
  done
  wait
done
echo "good: $(cat looks/*.txt | grep -ac '^test result: ok'), not good: $(cat looks/*.txt | grep -ac '^test result: FAILED')"
cat looks/*.txt | grep -a '^test .*FAILED$' | sort | uniq -c
echo "cut with at most 1 answer: $(cat looks/*.txt | grep -ac '^CUT'), of these with something unread: $(cat looks/*.txt | grep -a '^CUT' | grep -c 'there=true')"
echo "lost: $(cat looks/*.txt | grep -ac '^LOST'), of these before they sent their call: $(cat looks/*.txt | grep -a '^LOST' | grep -c 'after 0ns')"
echo "what they said:"
cat looks/*.txt | grep -a -A1 "panicked at" | grep -av "panicked at\|^--" | cut -c1-160 | sort | uniq -c | sort -rn | head -14
grep -h -E "^(TcpExt|TcpExt:)" /proc/net/netstat | awk 'NR==1{split($0,n," ")} NR==2{split($0,v," "); for(i in n) if(n[i] ~ /ListenOverflows|ListenDrops|ReqQFull|Syncookies|EmbryonicRsts/) print n[i], v[i]}'
exit 0
