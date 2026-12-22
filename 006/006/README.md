# cloneWorkflow returns an empty graph and incomplete nested run details

Use Node.js 24.24.0 and npm. Run from this directory.

```sh
npm ci
node run.mjs
```

The runner starts an actual Hono server with Mastra routes on 127.0.0.1 and an ephemeral port. It stops that process, starts a new one against the same SQLite file, then runs extra resume checks against a separate file. No model, credentials or external services are required. Each invocation creates a fresh results directory with HTTP responses (http.jsonl), SQLite data (data.db), step logs (steps), decoded main snapshots (snapshots.jsonl), and an extra directory for the last four runs.

The runner exits successfully if requests, execution and counts match. Inspect emptyCloneDetails to detect the bug. Expect 0 on a corrected build and 14 on the affected build (7 clones checked twice). For parent-copy, compare the history keys before and after restarting with parent. Both return 18, but child.inc and child.twice are missing from the clone's parent history.

| Phase | HTTP requests | Top-level starts | Resumes |
| --- | ---: | ---: | ---: |
| Main including restart | 114 | 20 | 8 |
| Extra nested resume checks | 20 | 4 | 4 |
| Total | 134 | 24 | 12 |

The main database contains 10 original, 10 cloned and 6 child snapshots. The 10 cloned snapshots have empty serialized graphs. The children retain their execution data.

## Small standalone regression test

```sh
node --test unit.mjs
```

On the affected version the control passes and the clone fails with an empty array. This command intentionally exits nonzero when the bug is present.

## Optional source test

functional.test.ts is the original Vitest case for the Mastra monorepo only. Copy it to packages/core/src/workflows/functional.test.ts in a checkout with workspace dependencies and run the core Vitest suite targeting that file. The standalone test above uses the public package exports and needs no checkout.
