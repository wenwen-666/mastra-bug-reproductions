# Missing tool history after Agent resume

Run from this folder with Node 24.24.0 and npm. The lockfile pins @mastra/core 1.91.0, @mastra/libsql 1.35.1 and zod 4.6.7. Installation needs npm access. The runs use local SQLite and a deterministic in-process model. No API key or external model is needed.

```sh
npm ci --ignore-scripts
npm start
npm run compare
```

The first command after installation runs the unmodified package. The comparison runs all three variants in separate processes. Each uses three repetitions of six cases. The runner prints MISSING PAIR for the defect and exits successfully when the observed counts match the recorded baseline. New databases and logs are under runs/. The loader changes only the in-memory copy of refreshStepToolsForCaller for the two local variants. Installed files are unchanged.

## How to inspect a run

In repro.mjs, a local V2 model requests c1. The tool suspends. A separate read-only SQLite connection checks both snapshots by run ID before resumeGenerate runs in the same process. The dynamic tool provider either retains the tool or returns an empty object. The model records its actual second prompt before emitting a diagnostic marker. Inspect modelCalls[1].prompt in the JSONL files. The marker only indicates whether there was a tool message. The runner separately checks the call ID, tool name and output. Calls [0] means only the initial invocation. Calls [0,1] includes a resumed invocation.

## Recorded observations

| Name | Action | unchanged | own | nullmap |
|---|---|---:|---:|---:|
| lookup | keep | 3/3 | 3/3 | 3/3 |
| lookup | remove | 3/3 | 3/3 | 3/3 |
| toString | keep | 3/3 | 3/3 | 3/3 |
| toString | remove | 0/3 | 0/3 | 3/3 |
| constructor | keep | 3/3 | 3/3 | 3/3 |
| constructor | remove | 0/3 | 0/3 | 3/3 |
| Total | | 12/18 | 12/18 | 18/18 |

Each pass means the next prompt includes c1 and either DONE or a matching missing-tool error. All 54 runs finished with stop. No removed tool ran again. The own variant checks Object.hasOwn only. The nullmap variant also builds the output with Object.create(null). The recorded/ folder contains the 54 original observations. The two variants are experimental local changes. Cross-process recovery and live model responses were outside the experiment.

## Supplementary unit check

Run npm run unit on the installed package. Expect the lookup control to pass and the toString regression to fail with an extra key and exit code 1. The original Vitest source in functional.test.ts is for packages/core/src/ in a Mastra checkout at 58b26b1e4272943233759c4fd8d7be6b0df94505. The standalone Node test uses the same inputs and assertion without requiring a monorepo checkout.
