set -euo pipefail
rev=58b26b1e4272943233759c4fd8d7be6b0df94505
mkdir -p .source
while read -r hash path; do
  mkdir -p ".source/$(dirname "$path")"
  if [[ ! -f ".source/$path" ]]; then
    curl -fsSL --retry 2 "https://raw.githubusercontent.com/mastra-ai/mastra/$rev/$path" -o ".source/$path.tmp"
    mv ".source/$path.tmp" ".source/$path"
  fi
done < sources.sha256
(cd .source && sha256sum -c ../sources.sha256)
set -- .source
src="$1/packages/core/src"
cp "$src/events/pubsub.ts" .
cp "$src/stream/strip-model-snapshots.ts" strip.ts
sed 's|../stream/strip-model-snapshots|./strip.ts|' "$src/events/topics.ts" > topics.ts
sed "s|'./pubsub'|'./pubsub.ts'|g;s|'./topics'|'./topics.ts'|g" "$src/events/caching-pubsub.ts" > caching-pubsub.ts
sed "1c import { PubSub } from './pubsub.ts'; import { streamTopicIdleTtlMs } from './topics.ts';" "$1/pubsub/redis-streams/src/index.ts" > transport.ts
