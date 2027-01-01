#!/usr/bin/env bash
# Runs one part of the browser tests, as GitHub does.
#
#     scripts/browser-part.sh 3/8          the third of eight parts, after `npm run e2e:build` in web/
#
#     WORKERS=2        so many at once, where a test doesn't look at the clock. One without it
#     RETRIES=1        so many more tries for a test that fails. None without it. The list at the end
#                      calls a test "flaky" that needed one
#     NO_TEXTS=true    without the tests of long texts, for a change that can't slow any down
#     NO_GALLERY=true  only the tests with the server
#     NO_EXTRA_LOOKS=true  one color, usual and hardest layouts
#
#     scripts/browser-part.sh --check     after npm ci, without starting a browser
#     gh run view RUN --log | scripts/browser-part.sh --refresh    after npm ci, for a full Linux run on main
#     scripts/browser-part.sh --refresh < web/node_modules/.slow-tests.json
set -euo pipefail
cd "$(dirname "$0")/../web"

part="${1:?Which part? For example 3/8}"
python3 ../scripts/browser-parts.py "$@"
case "$part" in --check|--refresh) exit 0 ;; esac

failed=0
for name in look rest clock; do
  list="node_modules/.browser-${part%/*}-$name"
  [ -s "$list" ] || continue
  workers="${WORKERS:-1}"
  [ "$name" != clock ] || workers=1
  npx --no -- playwright test --test-list "$list" --workers "$workers" --retries "${RETRIES:-0}" --output "test-results/$name" || failed=1
done
exit "$failed"
