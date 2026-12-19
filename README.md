# Mastra bug reproductions

Each numbered directory contains a standalone example, setup instructions, and the expected and observed results.

| Example | Package | Reproduction |
| --- | --- | --- |
| [001 — HTML title parsing](./001-html-title-parsing/) | `@mastra/code-sdk` | A quoted `>` in the opening `<title>` tag changes the diagnostic returned for an HTTP 503 response. |

## Run example 001

From the repository root on Linux, with Node.js 24, npm, Bash, curl, and sha256sum installed, run the following commands.

```sh
cd 001-html-title-parsing
npm ci
npm run setup
npm test
```

The test starts a local HTTP server. On the pinned revision, two controls pass and the two cases containing a literal `>` fail. No API key is needed.
