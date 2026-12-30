#!/usr/bin/env bash
# Cargo runs each test program from its own package. Give it the same targets every time,
# but start the real windows only when asked, one after another.
set -euo pipefail

part=$1
shift
case "$part:$PWD/${1##*/}" in
  windows:*/crates/app/tries-*) exec "$@" ;;
  windows:*|rust:*/crates/app/tries-*) exit 0 ;;
  # --lib selects all libraries. Only these two parts of the core need a Mac.
  rust:*/crates/core/nonlinear_core-*) set -- "$@" backup_keep before_start ;;
  # --test rules also matches two suites that run on Linux.
  rust:*/crates/non/rules-*|rust:*/crates/server/rules-*) exit 0 ;;
esac
exec "$@"
