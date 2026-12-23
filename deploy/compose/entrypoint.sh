#!/bin/sh
set -eu
umask 077
base="$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)"
host="$(node "$base/runtime.mjs" host)"
authority="$(node "$base/runtime.mjs" authority)"
node "$base/runtime.mjs" plugins
set -- --profile web
if [ -f "${DSH_PLUGIN_INPUT:-/plugin-input}/config.patch.yml" ]; then
  set -- "$@" --patch "${DSH_PLUGIN_INPUT:-/plugin-input}/config.patch.yml"
fi
exec dsh "$@" --host "$host" --port "${DSH_LISTEN_PORT:-8080}" --public-url "${DSH_PUBLIC_URL:-http://127.0.0.1:18080/}" --trusted-host "$authority" --no-open
