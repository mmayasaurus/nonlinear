#!/bin/sh
# Opened by Nonlinear in Terminal. It starts GitHub's own sign-in, and Nonlinear sees none of it.
if ! command -v gh >/dev/null; then
  echo "The command gh isn't on this Mac, or Terminal doesn't find it. Install GitHub's command first."
  exit 1
fi
exec gh auth login
