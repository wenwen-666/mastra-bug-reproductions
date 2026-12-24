import { Mastra } from "@mastra/core/mastra";
import { Agent } from "@mastra/core/agent";
import { Memory } from "@mastra/memory";
import { createMockModel } from "@mastra/core/test-utils/llm-mock";
import { LibSQLStore } from "@mastra/libsql";
import { createScorer } from "@mastra/core/evals";
import {
  scoreTraces,
  scoreTracesWorkflow,
} from "@mastra/core/evals/scoreTraces";
import { Observability, MastraStorageExporter } from "@mastra/observability";
import { DatabaseSync } from "node:sqlite";
import { SCORE_TRACES_ROUTE as route } from "@mastra/server/handlers/observability";
import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
const [entry = "handler", mode = "collision", v = "1", stage = "before"] =
  process.argv.slice(2);
const dir =
  "runs/" + [entry, mode, v, stage, Date.now(), process.pid].join("-");
mkdirSync(dir, { recursive: true });
const file = dir + "/trace.db";
const storage = new LibSQLStore({ id: "local", url: "file:" + file });
await storage.init();
let hits = [],
  calls = 0;
const first = createScorer({
  id: "scorer-a",
  name: mode === "clean" ? "A" : "target-id",
  description: "A",
}).generateScore(() => {
  hits.push("A");
  return 1 - Number(v);
});
const second = createScorer({
  id: "target-id",
  name: "B",
  description: "B",
}).generateScore(() => {
  hits.push("B");
  return Number(v);
});
const tick = () => {
  calls++;
};
const model = createMockModel({
  version: "v2",
  mockText: "done",
  spyGenerate: tick,
  spyStream: tick,
});
const agent = new Agent({
  id: "tester",
  name: "tester",
  instructions: "Reply done",
  model,
  memory: new Memory({ storage }),
  goal: { scorer: "target-id", judge: model, maxRuns: 3 },
});
const observability = new Observability({
  configs: {
    default: { serviceName: "test", exporters: [new MastraStorageExporter()] },
  },
});
const mastra = new Mastra({
  storage,
  observability,
  agents: { tester: agent },
  scorers: mode === "reverse" ? { second, first } : { first, second },
});
mastra.__registerInternalWorkflow(scoreTracesWorkflow);
await mastra.startWorkers();
const threadId = "thread",
  resourceId = "user";
console.log(
  "initial",
  await agent.setObjective("reply done", { threadId, resourceId }),
);
const result = await agent.generate("test", {
  memory: { thread: threadId, resource: resourceId },
});
console.log(
  "goal",
  result.text,
  result.traceId,
  calls,
  hits,
  await agent.getObjective({ threadId }),
);
const goal = await agent.getObjective({ threadId });
const goalHits = hits;
hits = [];
await observability.flush();
const db = new DatabaseSync(file, { readOnly: true });
const targets = [{ traceId: result.traceId }];
const selected = mastra.getScorerById("B").id;
let response;
if (entry === "handler") {
  const data = route.bodySchema.parse({ scorerName: "B", targets });
  response = await route.handler({ mastra, ...data });
  assert.equal(response.status, "success");
} else await scoreTraces({ mastra, scorerId: "target-id", targets });
const query = db.prepare(
  `SELECT s.id,s.scorerId,s.score,s.traceId,s.spanId,a.links FROM mastra_scorers s JOIN mastra_ai_spans a USING(traceId,spanId) WHERE s.traceId=? AND a.spanType='agent_run'`,
);
let row;
for (let i = 0; i < 500; i++) {
  row = query.get(result.traceId);
  if (row?.links && Buffer.from(row.links).includes(row.id)) break;
  await new Promise((r) => setTimeout(r, 30));
}
db.close();
await mastra.shutdown();
assert(
  row?.links && Buffer.from(row.links).includes(row.id),
  "Missing linked SQLite score",
);
const { links, ...saved } = row;
const report = {
  entry,
  mode,
  stage,
  B: Number(v),
  selected,
  response,
  hits,
  saved,
  calls,
  goalHits,
  status: goal.status,
  runsUsed: goal.runsUsed,
};
writeFileSync(dir + "/report.json", JSON.stringify(report, null, 2));
console.log("RESULT " + JSON.stringify(report));
assert.equal(selected, "target-id");
assert.equal(calls, v === "1" ? 1 : 3);
assert.equal(goal.status, v === "1" ? "done" : "paused");
assert.deepEqual(goalHits, Array(calls).fill("B"));
const bug = stage === "before" && mode === "collision";
assert.deepEqual(hits, [bug ? "A" : "B"]);
assert.equal(saved.scorerId, bug ? "scorer-a" : "target-id");
assert.equal(saved.score, bug ? 1 - Number(v) : Number(v));
