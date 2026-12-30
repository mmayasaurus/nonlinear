#!/usr/bin/env bash
# Runs one part of the browser tests, as GitHub does.
#
#     scripts/browser-part.sh 3/8          the third of eight parts, after `npm run e2e:build` in web/
#
#     WORKERS=2        so many at once, where a test doesn't look at the clock. One without it
#     RETRIES=1        so many more tries for a test that fails. None without it. The list at the end
#                      calls a test "flaky" that needed one
#     NO_TEXTS=true    without the tests of long texts, for a change that can't slow any down
#
# Playwright cuts its list of tests once for each run, so each of these three is cut by itself:
# the tests of the look take longest and stand one after the other, and those that look at the
# clock have the whole computer. What a failed test left is in a folder for each run.
set -uo pipefail
cd "$(dirname "$0")/../web" || exit 1

part="${1:?Which part? For example 3/8}"
# They measure time, or something in them happens in a moment that a busy computer can miss. In
# another file a test that measures has the tag `@clock`, or "ms" or "5,000" in its name.
timed='@clock|[0-9] ms|5,000|(^|[ /])(press|real-clock|long-files|chat-places|timeline|map|parts|issue)\.spec'
alone="$timed|(^|[ /])texts\\.spec"
clock="$alone"
[ "${NO_TEXTS:-}" = true ] && clock="$timed"

failed=0
run() {
  local name="$1"
  shift
  npx --no -- playwright test "$@" --shard="$part" --retries "${RETRIES:-0}" --pass-with-no-tests --output "test-results/$name" || failed=1
}
run look --grep 'look\.spec' --workers "${WORKERS:-1}"
run rest --grep-invert "look\\.spec|$alone" --workers "${WORKERS:-1}"
run clock --grep "$clock" --workers 1
exit "$failed"
