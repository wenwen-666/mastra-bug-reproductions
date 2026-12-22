# 002 — CachingPubSub with Redis Streams

A new fan-out subscriber receives retained events when subscription options are omitted, despite the documented live-only behavior of `CachingPubSub.subscribe()`.

## Environment

- OS: Ubuntu 22.04 LTS
- Node.js: 24.24.0
- Redis Server: 6.2.14
- Redis Node.js client: 5.10.0
- Mastra commit: `58b26b1e4272943233759c4fd8d7be6b0df94505`

## Requirements

- Node.js 24
- npm
- Bash
- curl
- sha256sum
- Redis Server

## Reproduction

### 1. Start Redis

Start a disposable local Redis server in a separate terminal.

```bash
redis-server --bind 127.0.0.1 --port 16388 --save '' --appendonly no
```

### 2. Install dependencies and run the experiment

```bash
git clone https://github.com/wenwen-666/mastra-bug-reproductions.git
cd mastra-bug-reproductions/002-caching-pubsub-redis/002-caching-pubsub-redis

npm ci
npm run setup
npm test
```

The setup script retrieves five official Mastra source files from the pinned revision, verifies their SHA-256 checksums, and adjusts module import paths for standalone execution.

Each experiment uses a fresh Redis topic and a new transport instance.

The Redis server and Redis Streams transport are real. The cache is mocked locally. No API key, LLM, or external model service is required.

## Expected behavior

A regular subscription without options should receive only events published after the subscription is established, consistent with the documented live-only behavior.

Explicitly specified starting positions should be honored.

## Actual results

```text
false omitted 0 historical,live
false earliest 0 historical,live
false latest 0 live
true omitted 2 historical,live
true earliest 2 historical,live
true latest 2 live
2 of 6 cases failed
```

| Case | Caching | startFrom | Cache writes | Expected | Actual | Result |
|---|---|---|---:|---|---|---|
| 1 | Disabled | Omitted | 0 | live | historical, live | FAIL |
| 2 | Disabled | earliest | 0 | historical, live | historical, live | PASS |
| 3 | Disabled | latest | 0 | live | live | PASS |
| 4 | Enabled | Omitted | 2 | live | historical, live | FAIL |
| 5 | Enabled | earliest | 2 | historical, live | historical, live | PASS |
| 6 | Enabled | latest | 2 | live | live | PASS |

Four controls pass and two regression cases fail.

The test exits with code `1` when the unexpected historical delivery is reproduced.

Stop the disposable Redis server with Ctrl+C after completing the experiment.

## Additional isolated Vitest test

The included `functional.test.ts` independently reproduces the behavior using a minimal retained transport.

With a separate checkout of the pinned Mastra revision and its workspace dependencies installed, set `MASTRA` to the absolute path of that checkout.

Run the following commands from this reproduction directory:

```bash
cp functional.test.ts "$MASTRA/packages/core/src/events/"
cp functional.vitest.mjs "$MASTRA/"

cd "$MASTRA"

node node_modules/vitest/vitest.mjs run \
  --config functional.vitest.mjs \
  --configLoader runner \
  --no-cache \
  --maxWorkers=1 \
  packages/core/src/events/functional.test.ts
```

Recorded result:

```text
PASS  control
FAIL  regression

AssertionError: expected [ 'historical', 'live' ]
to deeply equal [ 'live' ]
```

## Files

| File | Description |
|---|---|
| `redis.mjs` | Six-case Redis Streams reproduction |
| `setup.sh` | Pinned source retrieval and verification |
| `sources.sha256` | Source file checksums |
| `package.json` | Dependencies and execution scripts |
| `package-lock.json` | Locked dependency versions |
| `functional.test.ts` | Isolated regression test |
| `functional.vitest.mjs` | Vitest configuration |
