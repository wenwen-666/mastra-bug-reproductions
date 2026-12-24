# 014 — Trace scoring selects a different scorer after resolving B

Tested on Ubuntu 22.04 LTS, x64, Node.js 24.24.0. Use the pinned dependencies.

    npm ci --ignore-scripts
    node reproduce.mjs

The default case directly invokes the official SCORE_TRACES_ROUTE handler with the unique name B. The harness registers the built-in scoreTracesWorkflow and starts Mastra workers. It uses a real file-backed LibSQLStore, a real Agent trace, local createMockModel and deterministic scorer functions. No API keys, external inference, HTTP listener or Studio required.

Look for RESULT. selected is the independent lookup of B. hits records which scorer actually ran after the goal checks. saved is read with node:sqlite from the joined score and agent span. The program verifies that the span links contain the score record ID. On 1.91.0 expect selected=target-id but hits=["A"] and saved.scorerId=scorer-a, saved.score=0. Expected behavior is B with score 1. The script asserts the observed baseline and exits successfully when reproduced. The exporter may warn about unsupported batch telemetry. The verdict depends on SQLite rows.

## Compare

    node --import ./fix.mjs reproduce.mjs handler collision 1 after
    node compare.mjs

The second command runs 12 pairs in fresh processes with separate databases. It saves comparison.json and runs/<case>/trace.db and report.json. recorded.json contains the original 24 observations. fix.mjs adds an exact-ID pass before the existing lookup in memory only. It checks that one module was changed. The installed dependency files stay intact.

Arguments in order:
- handler passes scorerName B. direct passes scorerId target-id to scoreTraces.
- collision registers A first with name target-id. reverse registers B first. clean renames A to A.
- 1 or 0 sets B's score. A returns its complement.
- before or after selects the expected result. Use the import flag for after.

Agent Goal uses target-id in every case. A score of 1 finishes in one model call. A score of 0 pauses at the three-run limit. The goal and trace scorer call logs are separate.

Inspect a database using SQLite:

    SELECT s.scorerId,s.score,s.traceId,s.spanId,a.spanType
    FROM mastra_scorers s JOIN mastra_ai_spans a USING(traceId,spanId);
