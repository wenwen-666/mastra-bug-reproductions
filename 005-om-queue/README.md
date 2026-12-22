# 005 — Observational Memory queue collision

Two distinct thread IDs share a queue if one is the other plus the literal suffix `:buffering-flag`. The IDs are supplied by the application. All tests use real file-backed SQLite via LibSQLStore and local mock models. Only the delay before a storage call on thread B is injected. The deadline belongs to the caller.

## Quick start

Tested with Ubuntu 22.04 LTS and Node.js 24.24.0. Use Node 24 for the SQLite reader and module hooks. From this directory run

    npm ci --ignore-scripts
    node minimal.mjs

The standalone example uses a 900 ms delay and a 250 ms caller deadline. The normal suffix returns OK. With the colliding suffix the original package returns an empty response with finishReason aborted. The script creates a fresh om-*.db in the current directory. No server or API key is needed.

## Detailed comparison

    npm test
    npm run matrix

Run the commands separately. npm test runs a two-case regression test and intentionally exits 1 when it observes the bug. npm run matrix runs 16 original cases and 16 local comparison cases in separate processes and writes runs.jsonl plus two SQLite databases in a new results-* directory. The matrix is a measurement script. A zero exit means collection completed. The optional patch.mjs hook changes only the computed flag key at module load and verifies one substitution. Installed files are untouched.

The two directions are:

- tokens: A uses the base ID, B uses base plus suffix. Delay B's setPendingMessageTokens. A waits on its flag barrier after saving its own count.
- flag: B uses the base ID, A uses base plus suffix. A longer message on B triggers buffering. Delay B's setBufferingObservationFlag(true). A's ordinary token write queues behind it.

Each thread has a distinct resource ID. Both are warmed up. A starts after B reaches the delayed call. A uses generate or consumes the full textStream. The 250 ms timer is cleared on completion. A deadline of 0 indicates no timer. After both calls settle, the script reads pendingMessageTokens and messages from SQLite using a separate read-only connection, then sends a follow-up on A.

The recorded directory contains the 32 original comparison measurements and a CSV summary. Times are single observations and will vary. Columns prev, current and after represent A's pending count before the measured request, after both requests and after the follow-up. Calls counts only A's foreground model invocations for the measured request. The original comparison has four aborted requests and two unchanged counts. The patched comparison has no aborted requests or unchanged counts.

## Optional nested queue test

With a separate Mastra checkout at 58b26b1e4272943233759c4fd8d7be6b0df94505 and its workspace dependencies installed, set MASTRA to its absolute path. From here run

    cp functional.test.ts "$MASTRA/packages/memory/src/processors/observational-memory/"
    cp functional.vitest.mjs "$MASTRA/"
    cd "$MASTRA"
    node node_modules/vitest/vitest.mjs run --config functional.vitest.mjs --configLoader runner --no-cache --maxWorkers=1 packages/memory/src/processors/observational-memory/functional.test.ts

The nested case rejects as re-entrant. The independent Agent calls demonstrate queue contention without a nested call.
