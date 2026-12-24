import { Mastra } from "@mastra/core/mastra";
import { InMemoryStore } from "@mastra/core/storage";
import { createWorkflow, createStep } from "@mastra/core/workflows";
import { RequestContext } from "@mastra/core/request-context";
import { OBSERVE_STREAM_WORKFLOW_ROUTE as route } from "@mastra/server/handlers/workflows";
import { z } from "zod";
const schema = z.object({}),
  io = { inputSchema: schema, outputSchema: schema };
let entered, gate;
const wf = createWorkflow({ id: "demo", ...io })
  .then(
    createStep({
      id: "noop",
      ...io,
      execute: async () => {
        if (entered) {
          entered.resolve();
          await gate.promise;
        }
        return {};
      },
    }),
  )
  .commit();
const mastra = new Mastra({
  workflows: { demo: wf },
  storage: new InMemoryStore({ id: "mem" }),
  logger: false,
});
const workflow = mastra.getWorkflow("demo");
const observe = (run) =>
  route.handler({
    mastra,
    workflowId: "demo",
    runId: run.runId,
    requestContext: new RequestContext(),
  });
const counts = {};
async function check(name, fn) {
  let key = name;
  try {
    key += " " + String(await fn());
  } catch (e) {
    key += " " + String(e);
  }
  counts[key] = (counts[key] ?? 0) + 1;
}
for (let i = 0; i < 10; i++) {
  entered = Promise.withResolvers();
  gate = Promise.withResolvers();
  const r = await workflow.createRun();
  const result = r.start({ inputData: {} });
  await entered.promise;
  await check("active", () => r.observeStream().cancel());
  await check("awaited", async () => (await r.observeStream()).cancel());
  await check("route", async () => (await observe(r)).cancel());
  gate.resolve();
  await check("status", async () => (await result).status);
}
import http from "node:http";
import { once } from "node:events";
import assert from "node:assert/strict";
entered = null;
async function disconnect(mode) {
  const ready = Promise.withResolvers(),
    done = Promise.withResolvers();
  const server = http.createServer(async (req, res) => {
    try {
      const abort = new AbortController();
      const closed = once(res, "close");
      let run, stream, out;
      if (mode === "after" || mode === "live") {
        run = await workflow.createRun();
        if (mode === "live") {
          entered = Promise.withResolvers();
          gate = Promise.withResolvers();
          out = run.stream({ inputData: {} });
          stream = run.observeStream();
          await entered.promise;
        } else stream = run.observeStream();
      }
      ready.resolve();
      await closed;
      assert(res.destroyed && !res.writableEnded);
      abort.abort();
      run ??= await workflow.createRun();
      if (mode === "handler") stream = await observe(run);
      stream ??= run.observeStream();
      await check("HTTP " + mode, () => stream.cancel(abort.signal.reason));
      if (out) {
        gate.resolve();
        assert.equal((await out.result).status, "success");
        entered = null;
      } else
        assert.equal(
          (await workflow.getWorkflowRunById(run.runId)).status,
          "pending",
        );
      done.resolve();
    } catch (e) {
      ready.resolve();
      done.reject(e);
    }
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const req = http.request({
    host: "127.0.0.1",
    port: server.address().port,
    path: "/workflows/demo/observe",
    method: "POST",
    agent: false,
  });
  req.on("error", () => {});
  req.end();
  await ready.promise;
  req.destroy();
  try {
    await done.promise;
  } finally {
    server.close();
  }
}
for (let i = 0; i < 10; i++) {
  const run = await workflow.createRun();
  await check("pending", () => run.observeStream().cancel());
  await check("reader", () => run.observeStream().getReader().cancel());
  await check("reason", () => run.observeStream().cancel("stop"));
  await check("pipe", () =>
    run
      .observeStream()
      .pipeTo(new WritableStream(), { signal: AbortSignal.abort() }),
  );
  const s = run.observeStream();
  await Promise.resolve();
  await check("delay", () => s.cancel());
  const b = await observe(run);
  await check("route pending", () => b.cancel());
  const out = run.stream({ inputData: {} });
  const events = [];
  for await (const ch of run.observeStream()) events.push(ch.type);
  assert.equal(events.at(-1), "workflow-finish");
  assert.equal((await out.result).status, "success");
  await check("listen", () => events.join(","));
  for (const mode of ["before", "after", "handler", "live"])
    await disconnect(mode);
  const idle = await workflow.createRun();
  await idle.cancel();
  await check(
    "cancel run",
    async () => (await workflow.getWorkflowRunById(idle.runId)).status,
  );
}
console.log(JSON.stringify(counts, null, 2));
