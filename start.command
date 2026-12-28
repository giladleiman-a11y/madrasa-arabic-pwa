#!/bin/zsh
set -e
cd "${0:A:h}"
export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH:$HOME/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/bin"
nodebin="$(command -v node || true)"
if [[ -z "$nodebin" ]]; then
  for candidate in "$HOME"/.nvm/versions/node/*/bin/node(NOn) "$HOME"/.volta/bin/node; do
    if [[ -x "$candidate" ]]; then nodebin="$candidate"; break; fi
  done
fi
if [[ -z "$nodebin" ]]; then
  echo "נדרשת התקנה של Node.js 24"
  exit 1
fi
if [[ ! -f public/data/curriculum.js || curriculum-spec.json -nt public/data/curriculum.js ]]; then
  "$nodebin" build.mjs
fi
url="http://localhost:4173"
if curl -fsS "$url/manifest.json" 2>/dev/null | grep -q 'מדרסה'; then
  open "$url"
  exit 0
fi
(
  for attempt in {1..40}; do
    if curl -fsS "$url/manifest.json" 2>/dev/null | grep -q 'מדרסה'; then
      open "$url"
      break
    fi
    sleep 0.2
  done
) &
exec "$nodebin" server.mjs
