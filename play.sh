#!/usr/bin/env sh
set -e
cd "$(dirname "$0")"

if ! command -v node >/dev/null 2>&1; then
  echo "Node.js 18+ is required: https://nodejs.org/"
  exit 1
fi

node server.js &
SERVER_PID=$!
sleep 1
if command -v xdg-open >/dev/null 2>&1; then
  xdg-open http://localhost:4173 >/dev/null 2>&1 || true
elif command -v open >/dev/null 2>&1; then
  open http://localhost:4173 >/dev/null 2>&1 || true
fi
wait "$SERVER_PID"
