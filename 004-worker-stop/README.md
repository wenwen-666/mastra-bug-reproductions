# 004 — New orders execute after a successful worker stop

The consumer and producer are separate Mastra instances in one Node.js process. They share InMemoryStore and use separate clients on a real local Redis server. Only the consumer has an OrchestrationWorker. The write-order step appends to a local file. No model or external API is called during execution.

## Reproduce

Use Linux with Node 24, npm and redis-server on PATH. Tested on Ubuntu 22.04 LTS with Node 24.24.0, Redis 6.2.14, @mastra/core 1.91.0 and @mastra/redis-streams 0.11.1. In this directory run

    npm ci --ignore-scripts
    npm test

The runner starts its own disposable Redis on a loopback port. It injects one local rejection before the real workflows unsubscribe. It then retries stop, restarts, finishes ten orders, stops successfully and submits three new orders. The initial warm-up order brings the total to 14. No invalid option is used in this case.

Expected: no new orders are written before the recovery start. Observed: three orders succeed and are written while isRunning is false. Exit 1 flags unexpected writes, exit 2 indicates an execution or validation error. The runner prints its new output directory.

## Ten scenarios

    npm run matrix

The same script runs 10 scenarios of 14 orders each. The disconnect control closes blocked XREADGROUP clients only on the disposable server after verifying its process ID. The invalid control calls worker.stop directly with drainTimeout -1. The early and late scenarios inject a single rejection before or after real removal. The other scenarios use ordinary lifecycle calls.

| Scenario | New orders written while stopped | Workflow stream length before recovery |
| --- | ---: | ---: |
| control | 0 | 3 |
| zero | 0 | 3 |
| short | 0 | 3 |
| repeat | 0 | 3 |
| parallel | 0 | 3 |
| race | 0 | 3 |
| disconnect | 0 | 3 |
| early | 3 | 0 |
| late | 0 | 3 |
| invalid | 3 | 0 |

Each case waits up to 1.3 s for the three new runs, then another 200 ms before taking a snapshot. A recovery start lets queued work finish. All 140 runs finished once. See recorded/orders.jsonl for writes and recorded/runs.jsonl for snapshots before and after recovery. No duplicate writes were observed.

## Standalone example

The shorter example uses a separate disposable Redis on port 16389. Start it in another terminal.

    redis-server --bind 127.0.0.1 --port 16389 --save '' --appendonly no

After npm ci, run

    node minimal.mjs

The printed order should remain pending until recovery. On the affected version it prints running false and success before recovery. Stop this separate Redis server with Ctrl+C afterward.

## Optional isolated Vitest test

Use a fresh Mastra checkout at 58b26b1e4272943233759c4fd8d7be6b0df94505 with workspace dependencies installed. Set MASTRA to its absolute path. From this directory run

    cp functional.test.ts "$MASTRA/packages/core/src/worker/workers/"
    cp functional.vitest.mjs "$MASTRA/"
    cd "$MASTRA"
    node node_modules/vitest/vitest.mjs run --config functional.vitest.mjs --configLoader runner --no-cache --maxWorkers=1 packages/core/src/worker/workers/functional.test.ts

The original recorded control passes. After a failed unsubscribe the callback count is two instead of one.
