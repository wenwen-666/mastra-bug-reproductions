# 003 — Mastra skips a registered toString input processor

Tested with Node.js 24.24.0 on Ubuntu 22.04 LTS. The Mastra instance, Agent and text processor are real. The model is a local echo mock. No account, API key, external model or server is needed. npm needs registry access during dependency installation.

## Minimal reproduction

From the directory containing this README and minimal.mjs, run

    npm ci --ignore-scripts
    npm test

The test runs @mastra/core 1.91.0. The formatText processor runs once, producing Order A17 x 2. With toString, getProcessor returns a different object and the mock receives the raw JSON. The script sets exit code 1 after printing both results. Agent generation itself succeeds.

## Full comparison

After the first install, run

    npm ci --ignore-scripts --prefix alpha
    npm run matrix

The runner uses temporary copies of the installed packages. It changes only the processor registry initializer from {} to Object.create(null) in each comparison copy. The installed files remain unchanged. The runner writes results.jsonl. The original run is included as recorded.jsonl.

Each version and variant has 48 cases. The registration modes are constructor, dynamic addProcessor using the ID, and constructor alias with a separate internal ID (format-order). The keys are formatText and toString. Input processors come from direct references, Object.values(listProcessors()), getProcessor(key) or getProcessorById(id). Agent modes are generate and stream. The mock records the text received before echoing it. Both modes consume the final output.

| Version | Variant | Converted | Skipped | Lookup error |
|---|---|---:|---:|---:|
| 1.91.0 | Original | 30 | 16 | 2 |
| 1.91.0 | Local patch | 48 | 0 | 0 |
| 1.92.0-alpha.2 | Original | 30 | 16 | 2 |
| 1.92.0-alpha.2 | Local patch | 48 | 0 | 0 |

Only the alias plus ID lookup fails before the model call. Direct instance controls convert text even when the registry is empty. The converted count measures execution, not registration success.

## Optional isolated test

Use a fresh Mastra checkout of 58b26b1e4272943233759c4fd8d7be6b0df94505 with workspace dependencies installed. Set MASTRA to the absolute checkout path and run from this directory.

    cp functional.test.ts "$MASTRA/packages/core/src/mastra/"
    cp functional.vitest.mjs "$MASTRA/"
    cd "$MASTRA"
    node node_modules/vitest/vitest.mjs run --config functional.vitest.mjs --configLoader runner --no-cache --maxWorkers=1 packages/core/src/mastra/functional.test.ts

The original recorded result is a passing validator control and a failing hasOwnProperty case with an empty list.
