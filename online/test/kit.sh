#!/usr/bin/env bash
# Runs carry-kit against local wrangler dev on 127.0.0.1, with app files and a hard restart.
set -euo pipefail

root="$(cd "$(dirname "$0")/../.." && pwd)"
online="$root/online"
tmp="$(mktemp -d "${TMPDIR:-/tmp}/online-kit.XXXXXX")"
mkdir -p "$tmp/home" "$tmp/mf" "$tmp/state" "$tmp/app/assets" "$tmp/app/.folder"
mkdir -p "$tmp/served/assets" "$tmp/served/.folder"

unset CLOUDFLARE_API_TOKEN CLOUDFLARE_API_KEY CLOUDFLARE_EMAIL
export WRANGLER_SEND_METRICS=false
export CLOUDFLARE_CF_FETCH_ENABLED=false
export MINIFLARE_CACHE_DIR="$tmp/mf"

stop_group() {
  local pgid="$1"
  kill -9 -- "-$pgid" 2>/dev/null || true
  for _ in $(seq 1 50); do
    if ! kill -0 -- "-$pgid" 2>/dev/null; then
      return 0
    fi
    sleep 0.1
  done
  echo "Process group $pgid is still running after SIGKILL." >&2
  return 1
}

stop_wrangler() {
  if [ -f "$tmp/wrangler.pgid" ]; then
    local pgid
    pgid="$(cat "$tmp/wrangler.pgid")"
    rm -f "$tmp/wrangler.pgid"
    stop_group "$pgid"
  fi
}

assert_no_leftovers() {
  local leftovers
  leftovers="$(ps axww -o pid=,args= | grep -F "$tmp/state" | grep -v grep || true)"
  if [ -n "$leftovers" ]; then
    echo "Leftover wrangler/workerd process found:" >&2
    printf '%s\n' "$leftovers" >&2
    return 1
  fi
}

cleanup() {
  local status=$?
  stop_wrangler || status=1
  assert_no_leftovers || status=1
  rm -rf "${tmp:?}"
  exit "$status"
}
trap cleanup EXIT

kit_bin="${CARRY_KIT_BIN:-}"
if [ -z "$kit_bin" ]; then
  (cd "$root" && cargo build -p nonlinear-carry-kit --bin carry-kit --locked >/dev/null)
  kit_bin="${CARGO_TARGET_DIR:-$root/target}/debug/carry-kit"
fi

keys="$("$kit_bin" key)"
key="$(printf '%s\n' "$keys" | awk '$1 == "key" { print $2 }')"
fingerprint="$(printf '%s\n' "$keys" | awk '$1 == "fingerprint" { print $2 }')"

# Sample phone app files, plus dotfiles and a symlink that must return 404.
printf '<h1>\xc3\xa9</h1>' >"$tmp/app/index.html"
printf 'export {};\n' >"$tmp/app/assets/index-a1.js"
printf 'body{}\n' >"$tmp/app/assets/index-a1.css"
printf '{}\n' >"$tmp/app/manifest.webmanifest"
printf 'private' >"$tmp/app/.hidden"
printf 'private' >"$tmp/app/.folder/index.html"
printf 'private' >"$tmp/app/assets/.hidden"
ln -s index.html "$tmp/app/link.txt"

# Stage regular files (skipping symlinks, keeping dotfiles so .assetsignore is tested) with headers.
cp "$tmp/app/index.html" "$tmp/served/index.html"
cp "$tmp/app/assets/index-a1.js" "$tmp/served/assets/index-a1.js"
cp "$tmp/app/assets/index-a1.css" "$tmp/served/assets/index-a1.css"
cp "$tmp/app/manifest.webmanifest" "$tmp/served/manifest.webmanifest"
cp "$tmp/app/.hidden" "$tmp/served/.hidden"
cp "$tmp/app/.folder/index.html" "$tmp/served/.folder/index.html"
cp "$tmp/app/assets/.hidden" "$tmp/served/assets/.hidden"
cp "$online/public/_headers" "$online/public/_redirects" "$online/public/.assetsignore" "$tmp/served/"

port="$(node -e '
const net = require("net");
const s = net.createServer();
s.listen(0, "127.0.0.1", () => { console.log(s.address().port); s.close(); });
')"

cat >"$tmp/start.sh" <<EOF
#!/usr/bin/env bash
set -euo pipefail
pgid="\$(HOME="$tmp/home" WRANGLER_SEND_METRICS=false \
  CLOUDFLARE_CF_FETCH_ENABLED=false MINIFLARE_CACHE_DIR="$tmp/mf" \
  node -e '
const fs = require("fs");
const { spawn } = require("child_process");
const log = fs.openSync(process.argv[1], "a");
const child = spawn(process.argv[2], process.argv.slice(3), {
  cwd: "$online",
  detached: true,
  stdio: ["ignore", log, log],
});
console.log(child.pid);
child.unref();
' "$tmp/wrangler.log" ./node_modules/.bin/wrangler dev --local \
  --show-interactive-dev-session=false --ip 127.0.0.1 --port "$port" \
  --inspector-port 0 --persist-to "$tmp/state" --assets "$tmp/served" \
  --var "MAC_DOOR:$fingerprint")"
printf '%s\n' "\$pgid" >"$tmp/wrangler.pgid"
node -e '
const http = require("http");
const port = Number(process.argv[1]);
const end = Date.now() + 30000;
function check() {
  const req = http.get({ host: "127.0.0.1", port, path: "/v1/nothing" }, (res) => {
    res.resume();
    if (res.headers.nonlinear === "1") process.exit(0);
    retry();
  });
  req.on("error", retry);
}
function retry() {
  if (Date.now() > end) process.exit(1);
  setTimeout(check, 100);
}
check();
' "$port"
EOF
chmod +x "$tmp/start.sh"

cat >"$tmp/again.sh" <<EOF
#!/usr/bin/env bash
set -euo pipefail
if [ -f "$tmp/wrangler.pgid" ]; then
  pgid="\$(cat "$tmp/wrangler.pgid")"
  rm -f "$tmp/wrangler.pgid"
  kill -9 -- "-\$pgid" 2>/dev/null || true
  for _ in \$(seq 1 50); do
    if ! kill -0 -- "-\$pgid" 2>/dev/null; then
      break
    fi
    sleep 0.1
  done
  if kill -0 -- "-\$pgid" 2>/dev/null; then
    echo "Process group \$pgid did not stop during hard restart." >&2
    exit 1
  fi
fi
leftovers="\$(ps axww -o pid=,args= | grep -F "$tmp/state" | grep -v grep || true)"
if [ -n "\$leftovers" ]; then
  echo "Leftover wrangler/workerd process during hard restart:" >&2
  printf '%s\n' "\$leftovers" >&2
  exit 1
fi
exec "$tmp/start.sh"
EOF
chmod +x "$tmp/again.sh"

"$tmp/start.sh"
# 2 says that nothing was wrong and that something wasn't looked at. That is always so here: this
# program has no live lines, no rooms and no logs.
seen=0
CARRY_KIT_HOME="$key" "$kit_bin" "http://127.0.0.1:$port" --app "$tmp/app" --again "$tmp/again.sh" || seen=$?
[ "$seen" = 0 ] || [ "$seen" = 2 ] || exit "$seen"
stop_wrangler
assert_no_leftovers

for cf_file in "$tmp/mf/cf.json" "$online/node_modules/.mf/cf.json" "$online/.wrangler/cache/cf.json"; do
  if [ -e "$cf_file" ]; then
    echo "Found $cf_file; a request to Cloudflare may have been made." >&2
    exit 1
  fi
done
