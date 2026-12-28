#!/usr/bin/env bash
# Runs carry-kit against local wrangler dev on 127.0.0.1, with app files and a hard restart.
set -euo pipefail

root="$(cd "$(dirname "$0")/../.." && pwd)"
online="$root/online"
tmp="$(mktemp -d "${TMPDIR:-/tmp}/online-kit.XXXXXX")"
mkdir -p "$tmp/home" "$tmp/state" "$tmp/app/assets" "$tmp/app/.folder" "$tmp/served/assets" "$tmp/served/.folder"

stop_wrangler() {
  if [ -f "$tmp/wrangler.pid" ]; then
    local pid
    pid="$(cat "$tmp/wrangler.pid")"
    # Kill child processes (workerd) first, then wrangler itself.
    pkill -9 -P "$pid" 2>/dev/null || true
    kill -9 "$pid" 2>/dev/null || true
    wait "$pid" 2>/dev/null || true
    rm -f "$tmp/wrangler.pid"
  fi
}

cleanup() {
  stop_wrangler
  rm -rf "${tmp:?}"
}
trap cleanup EXIT

unset CLOUDFLARE_API_TOKEN CLOUDFLARE_API_KEY CLOUDFLARE_EMAIL
export WRANGLER_SEND_METRICS=false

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

wait_up() {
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
}

start_wrangler() {
  (
    cd "$online"
    HOME="$tmp/home" WRANGLER_SEND_METRICS=false \
      ./node_modules/.bin/wrangler dev --local --show-interactive-dev-session=false \
      --ip 127.0.0.1 --port "$port" --inspector-port 0 \
      --persist-to "$tmp/state" --assets "$tmp/served" \
      --var "MAC_DOOR:$fingerprint" >>"$tmp/wrangler.log" 2>&1 &
    echo $! >"$tmp/wrangler.pid"
  )
  wait_up
}

cat >"$tmp/again.sh" <<EOF
#!/usr/bin/env bash
set -euo pipefail
if [ -f "$tmp/wrangler.pid" ]; then
  pid="\$(cat "$tmp/wrangler.pid")"
  pkill -9 -P "\$pid" 2>/dev/null || true
  kill -9 "\$pid" 2>/dev/null || true
  rm -f "$tmp/wrangler.pid"
fi
sleep 0.3
(
  cd "$online"
  HOME="$tmp/home" WRANGLER_SEND_METRICS=false \
    ./node_modules/.bin/wrangler dev --local --show-interactive-dev-session=false \
    --ip 127.0.0.1 --port "$port" --inspector-port 0 \
    --persist-to "$tmp/state" --assets "$tmp/served" \
    --var "MAC_DOOR:$fingerprint" >>"$tmp/wrangler.log" 2>&1 &
  echo \$! >"$tmp/wrangler.pid"
)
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
chmod +x "$tmp/again.sh"

start_wrangler
CARRY_KIT_HOME="$key" "$kit_bin" "http://127.0.0.1:$port" --app "$tmp/app" --again "$tmp/again.sh"
