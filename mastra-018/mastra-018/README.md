# Mastra 018 — Auto observation and custom provider names

Ubuntu 22.04 LTS, x64, Node.js 24.24.0. Use the locked dependencies.

    npm ci --ignore-scripts
    node reproduce.mjs

The main test first uses a local gateway without resolveModel to save a tea preference. It copies this SQLite database twice using the SQLite backup API. With resolveModel configured, it then sends a long coffee preference to the same thread on the original and patched versions. The two copies start with identical activeObservations. Inspect the returned text, finish reason, tripwire reason, resolver keys, model calls and before/after SQLite values in the JSON lines. The test asserts the observed failure on the pinned version, so successful reproduction exits with code 0.

    node reproduce.mjs --all

This runs all nine pairs in 18 isolated processes with 30 total Agent.generate calls. Each run creates a new run-* folder with results.json and file-backed databases. recorded.json is the reference output. No API credentials or remote inference are needed. All text comes from local mock models. The gateway uses handlesModel and resolveLanguageModel. No public provider catalog is required.

- plain uses a short turn followed by a longer turn without resolveModel.
- fresh uses both turns with resolveModel.
- append starts from the original plain database and uses resolveModel for one additional turn.

Automatic observation uses a 200-token threshold with background buffering disabled. No manual observe call is made. scenario.mjs implements the test. fix.mjs uses a Node module hook to add an own-property check in memory only. No installed files are modified. The hook is specific to the pinned build.

Inspect a database with SQLite:

    SELECT activeObservations FROM mastra_observational_memory;

An empty response and no new observation in the affected turn do not establish permanent loss of history.
