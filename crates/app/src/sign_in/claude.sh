#!/bin/sh
# Opened by Nonlinear in Terminal. It starts Claude's own sign-in, and Nonlinear sees none of it.
if ! command -v claude >/dev/null; then
  echo "The command claude isn't on this Mac, or Terminal doesn't find it. Install Claude first."
  exit 1
fi
exec claude auth login
