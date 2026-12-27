#!/bin/sh
# Opened by Nonlinear in Terminal. It starts Codex's own sign-in, and Nonlinear sees none of it.
if ! command -v codex >/dev/null; then
  echo "The command codex isn't on this Mac, or Terminal doesn't find it. Install Codex first."
  exit 1
fi
exec codex login
