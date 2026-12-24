#!/usr/bin/env bash
set -eu
cd "$(dirname "$0")"
base=$PWD
d=$(mktemp -d "$base/run-XXXXXX")
echo "New databases and logs in $d"
cd "$d"
port=$(node -e 'const s=require("net").createServer();s.listen(0,"127.0.0.1",()=>{console.log(s.address().port);s.close()})')
export LOCAL_REDIS="redis://127.0.0.1:$port"
redis-server --bind 127.0.0.1 --port "$port" --save "" --appendonly no --daemonize no >redis.log 2>&1 &
server=$!
trap 'kill "$server" 2>/dev/null || true' EXIT
sleep 0.5
kill -0 "$server" || { cat redis.log; exit 1; }
if [[ "$1" == repro ]]; then
  timeout 100 node "$base/lifecycle.mjs" sync raw stream
  exit
fi
timeout 45 node "$base/component.mjs" >component.log 2>&1
cat component.log
pids=()
for entry in start stream; do
  for mode in normal reject sync; do
    for variant in raw fixed; do
      timeout 110 node "$base/lifecycle.mjs" "$mode" "$variant" "$entry" >"$entry-$mode-$variant.log" 2>&1 &
      pids+=("$!")
    done
  done
  for pid in "${pids[@]}"; do wait "$pid" || { echo "Inspect $d/*.log"; exit 1; }; done
  pids=()
  grep '^RESULT' "$entry"-*.log
done
