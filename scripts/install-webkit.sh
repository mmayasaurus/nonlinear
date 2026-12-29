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

hosted=false
if [ -n "${INSTALL_WEBKIT_CMD:-}" ]; then
  cmd=("$INSTALL_WEBKIT_CMD" "${args[@]}")
else
  cmd=(npx playwright "${args[@]}")
  if [ "$os" = Linux ] && [ "${GITHUB_ACTIONS:-}" = true ] && [ "${RUNNER_ENVIRONMENT:-}" = github-hosted ]; then
    hosted=true
    archives=/var/cache/apt/archives
    mirrors=/etc/apt/apt-mirrors.txt
    cache="$RUNNER_TEMP/webkit-debs"
    restored=0
    if [ -d "$cache" ]; then
      # APT checks partial downloads against the hashes in the signed index.
      # In the finished folder it can take a file by size alone.
      sudo mkdir -p "$archives/partial"
      restored=$(find "$cache" -maxdepth 1 -type f -name '*.deb' \
        -exec sudo install -p -m 644 -o _apt -t "$archives/partial" {} + -print | wc -l)
      mv "$cache" "$cache-restored"
    fi
    printf 'Restored %d packages for APT to check.\n' "$restored"
  fi
fi

run_with_limit() {
  if "$hosted"; then
    # Playwright runs as us, but starts apt-get as root. Let systemd stop the
    # whole group, even if Playwright exits before apt-get lets go of the lock.
    # Start npx with the runner's PATH and count any repair against this try.
    sudo systemd-run --wait --pipe --collect --uid="$(id -u)" --same-dir \
      --setenv="PATH=$PATH" --setenv=CI=true --expand-environment=no \
      ${PLAYWRIGHT_BROWSERS_PATH+"--setenv=PLAYWRIGHT_BROWSERS_PATH=$PLAYWRIGHT_BROWSERS_PATH"} \
      ${XDG_CACHE_HOME+"--setenv=XDG_CACHE_HOME=$XDG_CACHE_HOME"} \
      --property=RuntimeMaxSec="$limit" --property=TimeoutStopSec="$grace" -- /bin/bash -ec '
        if [ "$1" -gt 1 ]; then
          echo "Finishing any interrupted package installs."
          sudo dpkg --configure -a || true
          sudo apt-get install --fix-broken --no-remove -y
        fi
        shift
        exec "$@"
      ' bash "$try" "$@"
    return $?
  fi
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
  if "$hosted" && [ "$try" -gt 1 ]; then
    # APT takes the lowest priority number first, whatever the order of the lines.
    if [ -f "$mirrors" ]; then
      sudo sed -i -e 's/priority:1$/priority:2/' -e t -e 's/priority:2$/priority:1/' "$mirrors"
      echo "Trying these package servers in order of priority:"
      cat "$mirrors"
    fi
  fi
  if run_with_limit "${cmd[@]}"; then
    if "$hosted"; then
      mkdir -p "$cache"
      # APT uses the server's date for If-Range when resuming a download.
      find "$archives" -maxdepth 1 -type f -name '*.deb' -exec cp -p {} "$cache/" \;
    fi
    exit 0
  fi
  if [ "$try" -lt "$tries" ]; then
    echo "WebKit installation attempt $try of $tries failed. Trying again." >&2
    [ "$pause" -gt 0 ] && sleep "$pause"
  fi
  try=$((try + 1))
done

if [ "$limit" -ge 60 ] && [ "$((limit % 60))" -eq 0 ]; then
  span="$((limit / 60)) minutes"
else
  span="$limit seconds"
fi
echo "Could not install WebKit after $tries tries ($span each). The browser tests have not run." >&2
exit 1
