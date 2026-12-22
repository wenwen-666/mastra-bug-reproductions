import { spawn } from "node:child_process";
import { once } from "node:events";
import { createInterface } from "node:readline";
import { appendFileSync, mkdtempSync, mkdirSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { resolve, join } from "node:path";
import assert from "node:assert/strict";
import { LibSQLStore } from "@mastra/libsql";
import { DatabaseSync } from "node:sqlite";
const dir = mkdtempSync(resolve("results-"));
console.log(dir);
let port,
  pid,
  requests = 0,
  starts = 0,
  resumes = 0,
  checks = 0;
async function server(folder, work) {
  const child = spawn(process.execPath, [resolve("server.mjs")], {
    cwd: folder,
    stdio: ["ignore", "pipe", "inherit"],
  });
  pid = child.pid;
  const done = once(child, "exit");
  try {
    const lines = createInterface({ input: child.stdout });
    const [line] = await Promise.race([
      once(lines, "line"),
      done.then(() => {
        throw Error("Server exited");
      }),
    ]);
    assert.match(line, /^READY /);
    port = line.split(" ")[1];
    console.log("Server", pid, port);
    await work();
  } finally {
    child.kill();
    await done;
  }
}
async function api(path, body) {
  const r = await fetch(
    "http://127.0.0.1:" + port + "/api/workflows" + path,
    body
      ? {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        }
      : {},
  );
  const x = await r.json();
  requests++;
  appendFileSync(
    join(dir, "http.jsonl"),
    JSON.stringify({ pid, path, body, status: r.status, response: x }) + "\n",
  );
  assert.equal(r.status, 200);
  return x;
}
const history = (n, id) => api("/" + n + "/runs/" + id);
async function start(n, inputData = { value: 3 }) {
  const id = randomUUID();
  const x = await api("/" + n + "/start-async?runId=" + id, { inputData });
  starts++;
  assert.equal(x.status, /pause/i.test(n) ? "suspended" : "success");
  const h = await history(n, id);
  assert.equal(h.status, x.status);
  if (x.status === "success") assert.deepEqual(x.result, h.result);
  return id;
}
async function resume(n, id, step) {
  const x = await api("/" + n + "/resume-async?runId=" + id, {
    resumeData: { ok: true },
    step,
  });
  resumes++;
  assert.equal(x.status, "success");
  assert.deepEqual(x.result, { value: n.startsWith("parent") ? 18 : 8 });
  const h = await history(n, id);
  assert.deepEqual(h.result, x.result);
  console.log("Resumed", n, Object.keys(h.steps));
}
const pathFor = (n) =>
  n.startsWith("parent") ? ["childPause", "approval"] : "approval";
async function detail(n, list) {
  const d = await api("/" + n);
  console.log(
    n,
    list[n].stepCount,
    Object.keys(d.steps),
    Object.keys(d.allSteps),
    d.stepGraph.length,
  );
  if (
    n.endsWith("-copy") &&
    list[n].stepCount === 0 &&
    !Object.keys(d.steps).length &&
    !Object.keys(d.allSteps).length &&
    !d.stepGraph.length
  )
    checks++;
}
const ids = {};
await server(dir, async () => {
  const list = await api("?partial=true");
  for (const n of Object.keys(list)) {
    await detail(n, list);
    ids[n] = await start(
      n,
      n.startsWith("each") ? [1, 2, 3].map((value) => ({ value })) : undefined,
    );
    if (n.startsWith("branch")) await start(n, { value: -3 });
    if (/pause/i.test(n)) await resume(n, await start(n), pathFor(n));
  }
});
await server(dir, async () => {
  const list = await api("?partial=true");
  for (const [n, id] of Object.entries(ids)) {
    await detail(n, list);
    const { runs } = await api("/" + n + "/runs");
    const h = await history(n, id);
    console.log(
      "After restart",
      n,
      runs.map((r) => r.snapshot.serializedStepGraph.length),
      h.serializedStepGraph.length,
      Object.entries(h.steps).map(([k, v]) => [k, v.status]),
      h.result,
    );
    if (/pause/i.test(n)) await resume(n, id, pathFor(n));
  }
});
const dbPath = join(dir, "data.db");
const db = new DatabaseSync(dbPath, { readOnly: true });
const rows = db
  .prepare(
    "SELECT workflow_name AS workflowName, run_id AS runId FROM mastra_workflow_snapshot",
  )
  .all();
db.close();
const store = new LibSQLStore({ id: "readback", url: "file:" + dbPath });
await store.init();
const w = await store.getStore("workflows");
for (const row of rows) {
  const x = await w.loadWorkflowSnapshot(row);
  assert.equal(x.status, "success");
  appendFileSync(
    join(dir, "snapshots.jsonl"),
    JSON.stringify({
      ...row,
      graph: x.serializedStepGraph,
      context: x.context,
      result: x.result,
    }) + "\n",
  );
}
assert.equal(rows.length, 26);
const extra = join(dir, "extra");
mkdirSync(extra);
await server(extra, async () => {
  for (const n of ["parentPause", "parentPause-copy"]) {
    for (const mode of ["observed", "auto"]) {
      const id = await start(n);
      const x = await history(n, id);
      const key = Object.keys(x.steps).find(
        (k) => x.steps[k].status === "suspended",
      );
      await resume(n, id, mode === "auto" ? undefined : key.split("."));
    }
  }
});
console.log({
  requests,
  starts,
  resumes,
  emptyCloneDetails: checks,
  mainSnapshots: rows.length,
});
assert.deepEqual([requests, starts, resumes], [134, 24, 12]);
