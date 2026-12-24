#!/bin/bash
set -eu
node reproduce.mjs
target=$(grep -l 'observeStream() {' node_modules/@mastra/core/dist/agent-*.js | head -1)
backup=$(mktemp)
cp "$target" "$backup"
trap 'cp "$backup" "$target"; rm -f "$backup"' EXIT
sed -i '/observeStream() {/,/return this.streamOutput.fullStream;/ { /cancel(controller) {/,/}/d; }' "$target"
node reproduce.mjs
