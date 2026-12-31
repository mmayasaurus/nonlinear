#!/usr/bin/env bash
# Builds Nonlinear.app for this Mac, with its page, `non` and all licenses inside, and says
# where it is. It installs nothing, starts nothing and sends nothing anywhere. The app is
# signed "ad hoc", so without an account.
#
#   scripts/build-app.sh           the app that the owner uses, with the everyday data folder
#   scripts/build-app.sh --trial   the same under another identifier, to try the finished app
#                                  out with HOME set to a folder for tests
#
# Exit codes: 0 built, 1 something failed, 2 a tool is missing.
set -euo pipefail

tauri_cli=2.13.1
cargo_about=0.9.3
target=aarch64-apple-darwin

cd "$(dirname "$0")/.."
top="$PWD"

settings=(--config "$top/crates/app/bundle.conf.json")
case "${1-}" in
  "") ;;
  --trial) settings+=(--config '{"identifier":"io.github.mmayasaurus.nonlinear.trial-app"}') ;;
  *)
    echo "The only option for build-app.sh is --trial." >&2
    exit 2
    ;;
esac

if [ "$(uname -sm)" != "Darwin arm64" ]; then
  echo "The app requires a Mac with Apple silicon." >&2
  exit 2
fi
# need <what> <version> <what it says> <options to install it with...>
need() {
  local what="$1" version="$2" says="$3"
  shift 3
  if [ "$says" != "$version" ]; then
    echo "This needs $what $version. Run: cargo install $what@$version --locked$*" >&2
    exit 2
  fi
}
version() { "$@" --version 2>/dev/null | awk '{ print $NF }' || true; }
need tauri-cli "$tauri_cli" "$(version cargo tauri)"
# Its program is only made with this feature. Without it, nothing is installed and nothing fails.
need cargo-about "$cargo_about" "$(version cargo about)" " --features cli"

# With these, Tauri would sign with an account and send the app to Apple.
unset APPLE_ID APPLE_PASSWORD APPLE_TEAM_ID APPLE_API_KEY APPLE_API_ISSUER APPLE_API_KEY_PATH \
  APPLE_CERTIFICATE APPLE_CERTIFICATE_PASSWORD APPLE_SIGNING_IDENTITY

out="$(cargo metadata --format-version 1 --no-deps --locked |
  node -p 'JSON.parse(require("fs").readFileSync(0, "utf8")).target_directory')"
lists="$out/licenses"
mkdir -p "$lists" crates/app/binaries

echo "The page"
(cd web && npm ci --no-audit --no-fund && npm run licenses)

echo "non"
cargo build --release --locked --target "$target" --package non --features everyday
cp "$out/$target/release/non" "crates/app/binaries/non-$target"

echo "The licenses"
# All packages, also those for other computers: cargo-about looks at the whole list first.
cargo fetch --locked
: >"$lists/ships.txt"
for part in app non; do
  # `--offline`: every text comes from the packages, and nobody is asked about them.
  cargo about generate --fail --locked --offline --features everyday --format json \
    --config crates/app/licenses/about.toml --manifest-path "crates/$part/Cargo.toml" \
    --output-file "$lists/$part.json" 2>"$lists/$part.log" || {
    cat "$lists/$part.log" >&2
    exit 1
  }
  # What only helps to build is in no program.
  cargo tree --locked --manifest-path "crates/$part/Cargo.toml" --features everyday \
    --edges normal,no-proc-macro --target "$target" --prefix none --format '{p}' \
    >>"$lists/ships.txt"
done
node web/scripts/make-licenses-page.ts crates/app/pages/licenses.html \
  "$(rustc --print sysroot)/share/doc/rust/COPYRIGHT-library.html" \
  "$lists/ships.txt" "$lists/app.json" "$lists/non.json"

echo "The app"
(cd crates/app && cargo tauri build --ci --target "$target" --bundles app \
  --features everyday "${settings[@]}" -- --locked)

app="$out/$target/release/bundle/macos/Nonlinear.app"
codesign --verify --deep --strict "$app"
# Whoever gets the app learns nothing about the folders of the one who built it. Cargo leaves them
# out: see `trim-paths` in Cargo.toml.
if told="$(grep -rlF -e "/Users/" -e "$HOME/" -e "$top/" "$app")"; then
  printf 'These files contain local folder paths:\n%s\n' "$told" >&2
  exit 1
fi
echo "$app"
