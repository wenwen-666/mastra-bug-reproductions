# File-based schedules with overlapping agent IDs

Use Node 24.24.0, npm 11 and a fresh extraction. No API keys or external model calls.
From this directory run:

    npm ci
    npm run repro

The first command downloads dependencies. The second runs locally with a real file-backed LibSQLStore, scheduler and agent worker. Wait for the next five-second cron boundary and the observation interval. Each invocation prints a fresh run directory. The test assembles file-based entries in memory, registers them via new Mastra({agents, storage, ...}) and starts workers. It does not test CLI directory discovery. The generate wrapper records arguments and delegates to the real method. Only the language model is a local stub returning OK, including for a system-only request.

Read the JSON lines. In clash, second alone declares beta but the unpatched events start with ["generate","first",""] with no handler event. In static, first receives STATIC. Inspect the databases using:

    SELECT id, status, owner_id FROM mastra_schedules;
    SELECT schedule_id, outcome, error, trigger_kind FROM mastra_schedule_triggers;

## Full comparison

    npm run matrix

Requires Bash, tar and npm access for two additional published core packages and their schema-compat dependencies. The alpha runs use the same underlying dependency installation as the stable test with local core and schema-compat overrides. See matrix.sh for exact versions. Each version directory contains logs, JSON lines and fresh SQLite files. If the machine is overloaded and the trigger count check fails, inspect the log and retry.

- raw runs the published code.
- lookup applies a local in-memory handler lookup change.
- both also selects the agent declaring the parsed schedule key. The experimental hooks in patch.mjs target these specific bundled versions and leave installed files unchanged.

Cases: unique uses distinct IDs. clash uses a shared ID and only second declares beta. reverse changes registration order. split adds alpha to first. static replaces the handler with a stored prompt. dup declares beta twice and preserves first-wins behavior.

The recorded comparison in evidence/results.csv and evidence/runs.json has 54 cases and 63 scheduled fires. Each split case has two fires. The JSON contains captured call events, trigger rows and selected persisted schedule columns. Empty model inputs may behave differently with other providers. The application-level impact beyond this local fixture is unverified.
