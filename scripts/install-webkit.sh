#!/usr/bin/env bash
# Downloads WebKit for Playwright, with a per-try time limit and retries so a
# slow package mirror does not hang a job or look like a test failure.
# Used by .github/workflows/ci.yml and .github/workflows/try.yml.
set -euo pipefail

cd "$(dirname "$0")/../web"

tries="${INSTALL_WEBKIT_TRIES:-3}"
limit="${INSTALL_WEBKIT_SECONDS:-300}"
grace="${INSTALL_WEBKIT_GRACE:-15}"
pause="${INSTALL_WEBKIT_WAIT:-5}"
os="${RUNNER_OS:-$(uname -s)}"

if [ "$os" = Linux ]; then
  args=(install --with-deps webkit)
else
  args=(install webkit)
fi

if [ -n "${INSTALL_WEBKIT_CMD:-}" ]; then
  cmd=("$INSTALL_WEBKIT_CMD" "${args[@]}")
else
  # A try that ran out of time leaves `apt-get` going: it runs as root, and we can't end it.
  # The next try waits for it then, or it would be refused at once. Only on GitHub's own
  # computers, because this is a setting of the whole computer.
  if [ "$os" = Linux ] && [ "${GITHUB_ACTIONS:-}" = true ]; then
    echo "DPkg::Lock::Timeout \"$((limit * 4 / 5))\";" | sudo tee /etc/apt/apt.conf.d/90-wait-for-lock
  fi
  cmd=(npx playwright "${args[@]}")
fi

run_with_limit() {
  if command -v timeout >/dev/null 2>&1; then
    timeout -k "$grace" "$limit" "$@"
    return $?
  fi
  # In a group of its own, so that everything it started ends with it.
  set -m
  "$@" </dev/null &
  local cmd_pid=$!
  set +m
  (
    spid=""
    trap '[ -n "$spid" ] && kill "$spid" 2>/dev/null || true; exit 0' TERM
    sleep "$limit" &
    spid=$!
    wait "$spid" || exit 0
    kill -TERM -- "-$cmd_pid" 2>/dev/null || true
    sleep "$grace" &
    spid=$!
    wait "$spid" || exit 0
    kill -KILL -- "-$cmd_pid" 2>/dev/null || true
  ) </dev/null >/dev/null 2>&1 &
  local timer_pid=$!
  local rc=0
  wait "$cmd_pid" || rc=$?
  kill -TERM "$timer_pid" 2>/dev/null || true
  wait "$timer_pid" 2>/dev/null || true
  return "$rc"
}

try=1
while [ "$try" -le "$tries" ]; do
  if run_with_limit "${cmd[@]}"; then
    exit 0
  fi
  if [ "$try" -lt "$tries" ]; then
    echo "WebKit download attempt $try of $tries failed; trying again." >&2
    [ "$pause" -gt 0 ] && sleep "$pause"
  fi
  try=$((try + 1))
done

if [ "$limit" -ge 60 ] && [ "$((limit % 60))" -eq 0 ]; then
  span="$((limit / 60)) minutes"
else
  span="$limit seconds"
fi
echo "Could not download WebKit after $tries tries ($span each). The download failed, not the tests." >&2
exit 1
