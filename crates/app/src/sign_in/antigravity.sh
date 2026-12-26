#!/bin/sh
# Opened by Nonlinear in Terminal. It starts Antigravity's own sign-in, and Nonlinear sees none of it.
if ! command -v agy >/dev/null; then
  echo "The command agy isn't on this Mac, or Terminal doesn't find it. Install Antigravity first."
  exit 1
fi
exec agy login
