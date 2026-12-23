# 010 · getLastBrowserState() returns the wrong snapshot for a thread with no saved state

With `scope: 'thread'`, only `thread-a` has a synthetic tab. After `close()`,
`getLastBrowserState('thread-b')` should return `undefined`. It returns the
snapshot for `thread-a` even though the thread manager has no state for `thread-b`.

## Run

Use Node.js 24 and npm. From the repository root, enter this example's directory.

```sh
cd 010
```

Run each command separately. The first test is expected to fail.

```sh
npm ci --ignore-scripts
npm test
npm run test:fixed
```

With the published package, the final assertion in [repro.mjs](./repro.mjs) fails with exit code 1.
The comparison exits with code 0. It uses a local subclass that returns
the thread manager's lookup result directly for an explicit ID in thread
scope. It leaves the installed package unchanged.

## Results

| Lookup | Stock @mastra/core 1.91.0 | Local override |
| --- | --- | --- |
| B before close | undefined | undefined |
| A after close | A's snapshot | A's snapshot |
| B in ThreadManager after close | undefined | undefined |
| B via getLastBrowserState after close | A's snapshot | undefined |

The fixture uses the package's launch, close and state storage logic.
The URL is a literal string. No browser process, model, credentials or external
services are required to run the tests.

## Environment

- Runtime libraries from Ubuntu 22.04 LTS
- Node.js 24.24.0
- npm 11.21.3
- @mastra/core 1.91.0
- zod 4.6.7
