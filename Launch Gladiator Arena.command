#!/bin/zsh
set -eu
cd "${0:A:h}"
export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"
if ! command -v node >/dev/null; then
  echo 'Gladiator Arena phone controls require Node.js 22 or later.'
  echo 'The HTML file can still be played with the keyboard.'
  read -r '?Press Return to close.'
  exit 1
fi
exec node server/arena.cjs --open
