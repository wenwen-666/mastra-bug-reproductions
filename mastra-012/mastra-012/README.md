# Mastra run scope lifecycle

Use Node.js 24 and npm. From the directory containing package.json, run

```sh
npm ci --ignore-scripts --no-audit --no-fund
npm test
```

Installation needs npm registry access or a populated cache. Tests run locally without a database, model, credentials, or a Mastra source checkout.

Both cases check the identity of a separately held scope before and after unregistering a workflow/run pair that was never registered. Only the workflow ID passed to unregister changes. Each case uses a fresh Mastra instance and releases its hold in finally.

| Test | Expected | Observed on @mastra/core 1.91.0 |
| --- | --- | --- |
| control | Same scope | Same scope |
| regression | Same scope | undefined |

The regression assertion intentionally checks the expected behavior. On the affected release, npm test exits with status 1. Both tests should pass after a fix.

Tested with Node.js 24.24.0, npm 11.21.3 and Zod 4.6.7 on Debian GNU/Linux 13. The test calls internal methods directly. It commits a workflow without starting a run. It makes no claims about public execution paths, persistence, or other registry entries.
