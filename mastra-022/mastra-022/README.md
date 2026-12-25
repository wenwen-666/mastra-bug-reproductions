# 022 — cloneStep and step request context validation

Tested on Ubuntu 22.04 LTS, x64, Node.js 24.24.0. No mocks, model calls or API keys.

    npm ci --ignore-scripts
    node reproduce.mjs

The default demo runs case 1 with three variants. Inspect the JSON lines on stdout. Expected validation failures may print stack traces on stderr. Exit code 0 means the observed behavior was reproduced, including the unexpected successful clone run.

    node reproduce.mjs --all

The full matrix includes the demo and runs 9 cases × 3 variants. Each invocation writes a fresh run-* directory containing results.json and locale.db. recorded.json and recorded.db are reference outputs for the full matrix.

- source uses the original step.
- clone uses cloneStep(source, { id: 'copy' }).
- restored copies only requestContextSchema back onto the clone. This is a local comparison on the same published package.

Cases 1–3 omit validation options, 4–6 use validateInputs=true and 7–9 use false. Each set tests missing locale, numeric 123 and string zh-CN. There is no workflow-level request context schema.

The step inserts one row on execution. For missing locale it explicitly binds SQL NULL. The locale column has no type affinity. In the JSON output [] means no row and [null] means one row with a SQL NULL.

    SELECT caseId, variant, quote(locale), typeof(locale)
    FROM writes ORDER BY caseId, variant;

Cases 1, 2, 4 and 5 each have a row only for the unmodified clone. The full matrix contains 19 rows across 27 executions.
