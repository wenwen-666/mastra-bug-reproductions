# Mastra Code SDK — quoted attributes in HTML error titles

A 503 error page with `<title data-note="x > y">Unavailable</title>` should produce
`Unavailable` in summary mode. The diagnostic instead contains `y">Unavailable`.

## Run

Use Node.js 24.16.0, npm 11, Bash, curl and sha256sum on Linux.

```sh
npm ci
npm run setup
npm test
```

Setup downloads two unmodified Mastra source files from
[709d7fde9182](https://github.com/mastra-ai/mastra/tree/709d7fde91825000578313a171efd5a47014bbed/mastracode/sdk/src)
and checks their SHA-256 hashes. The code under test is the repository source of
`@mastra/code-sdk` 1.24.2-alpha.0. The test uses Vitest 5.1.2 and a local HTTP
server bound to 127.0.0.1. No provider account or API key is needed.

## Observed results

Two tests pass and two fail (exit code 1). All eight GET requests to
`/v1/models` return HTTP 503. The attribute values below are the only change.

| Attribute | Summary | Default |
| --- | --- | --- |
| `data-note="x and y"` | `Unavailable` | `Unavailable: Retry later` |
| `data-note="x &gt; y"` | `Unavailable` | `Unavailable: Retry later` |
| `data-note="x > y"` | `y">Unavailable` | `y">Unavailable: Retry later` |
| `data-note='x > y'` | `y'>Unavailable` | `y'>Unavailable: Retry later` |

All four rows should match the first row. The upstream title and body text are identical.
