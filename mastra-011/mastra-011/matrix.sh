#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
base=$(mktemp -d matrix-XXXXXX)
echo "Writing fresh results under $base"
for v in 1.91.0 1.92.0-alpha.2 1.92.0-alpha.16; do
  mkdir "$base/$v"
  cp test.mjs patch.mjs "$base/$v/"
  (
    cd "$base/$v"
    if [[ "$v" != 1.91.0 ]]; then
      schema=1.5.0-alpha.0
      if [[ "$v" == 1.92.0-alpha.16 ]]; then schema=1.5.0-alpha.4; fi
      for spec in "core@$v" "schema-compat@$schema"; do
        dest="node_modules/@mastra/${spec%@*}"
        mkdir -p "$dest"
        pkg=$(npm pack --silent --ignore-scripts "@mastra/$spec")
        tar -xzf "$pkg" --strip-components=1 -C "$dest"
      done
    fi
    for mode in raw lookup both; do
      options=()
      if [[ "$mode" != raw ]]; then options=(--import ./patch.mjs); fi
      MODE="$mode" node "${options[@]}" test.mjs "$mode" unique clash reverse split static dup >"$mode.log" 2>&1
      grep '^{"tag"' "$mode.log" >"$mode.jsonl"
      test "$(wc -l < "$mode.jsonl")" -eq 6
      echo "$v $mode complete"
    done
  )
done
