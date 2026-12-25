# ToolObserve.span can mask ts-node diagnostics

Use Node.js 24.24.0 and npm. Run from the folder containing package.json. Only installation needs network access. No API keys are needed.

```sh
npm ci --ignore-scripts
npm start
npm run compare
```

The quick run uses the unmodified package and auto storage (12 calls to Agent.generate). The comparison independently runs 72 calls across six processes. A zero exit means the observations match the recorded reproduction, including the expected failures on the original version. Each invocation writes under a fresh runs/session-* directory. Compare results.json there with recorded-results.json. The SQLite files remain in that directory for inspection.

## Reading the results

The model is a deterministic local mock. It requests lookup, then echoes the tool result. The real tool uses ctx.observe.span. The inner-loader case dynamically imports invalid.mts through ts-node/esm. The file intentionally fails TypeScript checking. A passive catch on the import records the raw diagnostic and object identity. The original import promise is returned unchanged. The tool maps a visible TS2322 to TYPE_ERROR. For the other cases it maps code NOT_FOUND to FALLBACK. Anything else returns UNEXPECTED.

The inner-query case deliberately throws the object returned by node:querystring.parse. The parser itself does not throw it. The other controls throw an Error or a plain object. Each case runs three times per configuration. TestExporter monitors real lifecycle events. MastraStorageExporter writes to a file-backed LibSQLStore. The parent process queries SQLite after flush, shutdown and child process exit.

| Variant | Mode | Identity preserved | Ended child spans | Child rows | Rows with errors |
|---|---|---:|---:|---:|---:|
| Original | off | 12/12 | n/a | 0 | 0 |
| Original | auto | 6/12 | 6 | 12 | 6 |
| Original | insert-only | 6/12 | 6 | 6 | 6 |
| Fixed | off | 12/12 | n/a | 0 | 0 |
| Fixed | auto | 12/12 | 12 | 12 | 12 |
| Fixed | insert-only | 12/12 | 12 | 12 | 12 |

Optional SQL for each generated database

```sql
SELECT name, startedAt, endedAt, error IS NOT NULL AS has_error
FROM mastra_ai_spans WHERE name LIKE 'inner-%' ORDER BY name;
```

agent.mjs contains the complete tool, model and tracing setup. compare.mjs verifies the results. fix.mjs applies a process-local loader hook only to the pinned tool implementation. It guards String(error) with a generic fallback and leaves installed files unchanged. This preserves the original object in the tool catch block. The stored generic error does not preserve the full compiler diagnostic. No real model response or external tracing service was tested.
