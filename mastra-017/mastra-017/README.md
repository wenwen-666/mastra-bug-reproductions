# Mastra 017 • Zod 4 bigint route fixtures

Node 24.24.0, npm, @mastra/core 1.91.0, zod 4.6.7 (zod/v3 and zod/v4), Vitest 4.0.18.
Install from the directory containing package.json. Only dependency installation needs network access.

```sh
npm ci --ignore-scripts
npm run compare
```

The comparison uses a temporary copy of the installed core package and the test sources. It checks the exact failures and writes results.json. Compare this with recorded-results.json. The installed package stays unchanged.

| Variant | Passed | Failed | Failing query and body schemas |
| --- | ---: | ---: | --- |
| Original | 36 | 6 | v4 bigint, v3 nan, v4 nan |
| Fix A | 38 | 4 | v3 nan, v4 nan |
| Fix B | 42 | 0 | None |

Each variant runs the same six synthetic route configurations with seven checks each. Fix A maps bigint and nan to ZodBigInt and ZodNaN. Fix B also generates Number.NaN for ZodNaN. Both are local experiments.

## Inspect individual failures

```sh
npm test
npm run unit
```

Run each command separately. Both intentionally exit with status 1 on the original package. The first runs the 42 route tests. Look for POST /v4/bigint and the error "Invalid input: expected bigint, received undefined". The second runs the original two assertions via a local re-export of @mastra/core/utils. These two assertions are outside the 126 route checks.

## Scope and source

The suite builds JavaScript values and validates them with the supplied schemas. No HTTP server, external model or database is involved. No production route failure has been confirmed. An in-memory 0n fixture passing Zod does not establish JSON transport support.

The two unmodified files [route-test-suite.ts](https://github.com/mastra-ai/mastra/blob/c4bf41145d4849fcc2c06fbcf79417dec81a7db9/server-adapters/server-adapters-test-suite/src/route-test-suite.ts) and [route-test-utils.ts](https://github.com/mastra-ai/mastra/blob/c4bf41145d4849fcc2c06fbcf79417dec81a7db9/server-adapters/server-adapters-test-suite/src/route-test-utils.ts) are from Mastra. See LICENSE.md. Vitest transpiles type-only imports. A monorepo checkout is unnecessary.
