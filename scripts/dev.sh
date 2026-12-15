#!/usr/bin/env bash
# Gets a checkout ready and starts the app: the web packages, the latest data from R2, the wasm,
# then the dev server on http://localhost:5173.
#
#   scripts/dev.sh

set -euo pipefail

repo="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"

if [ ! -d "$repo/web/node_modules" ]; then
  npm --prefix "$repo/web" ci
fi
"$repo/scripts/pull-data.sh"
npm --prefix "$repo/web" run dev
