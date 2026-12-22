# 002 — CachingPubSub with Redis Streams

A new fan-out subscriber receives retained events when options are omitted, even though the wrapper documents live-only delivery.

Use Linux, Node.js 24.24.0, npm, Bash, curl, sha256sum and a disposable local Redis server (tested with 6.2.14). In one terminal run

    redis-server --bind 127.0.0.1 --port 16388 --save '' --appendonly no

In another terminal, from the repository root run

    cd 002-caching-pubsub-redis
    npm ci
    npm run setup
    npm test

Setup retrieves five source files at Mastra revision 58b26b1e4272943233759c4fd8d7be6b0df94505, checks their SHA-256 hashes and adjusts module imports for standalone execution. Each test uses a fresh topic. Only the cache is mocked. No LLM or external service is called during the test. Stop the disposable Redis process with Ctrl+C afterward.

## Results

The live-only expectation applies to omitted options. Explicit earliest should return both events and latest should return only live. The two omitted cases fail and npm test exits with code 1.

    cacheOn startFrom writes received
    false omitted 0 historical,live
    false earliest 0 historical,live
    false latest 0 live
    true omitted 2 historical,live
    true earliest 2 historical,live
    true latest 2 live
    2 of 6 cases failed

## Optional isolated Vitest test

From this directory, with a separate checkout of the pinned Mastra revision and its workspace dependencies installed, set MASTRA to that checkout's absolute path. Use a fresh checkout to avoid overwriting local work.

    cp functional.test.ts "$MASTRA/packages/core/src/events/"
    cp functional.vitest.mjs "$MASTRA/"
    cd "$MASTRA"
    node node_modules/vitest/vitest.mjs run --config functional.vitest.mjs --configLoader runner --no-cache --maxWorkers=1 packages/core/src/events/functional.test.ts

The explicit latest control passes and the default subscription fails the live-only assertion.
