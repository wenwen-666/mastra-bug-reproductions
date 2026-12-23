import { Mastra } from "@mastra/core/mastra";
import { Agent } from "@mastra/core/agent";
import { AgentController } from "@mastra/core/agent-controller";
import { LibSQLStore } from "@mastra/libsql";
import { MastraServer } from "@mastra/hono";
import { Hono } from "hono";
import { serve } from "@hono/node-server";
import { once } from "node:events";
const [old, phase] = process.argv.slice(2);
const key = phase === "create" ? old : "code",
  id = "real",
  sid = "s1";
const storage = new LibSQLStore({ id: "db", url: "file:./" + sid + ".db" });
await storage.init();
let calls = 0;
const model = {
  specificationVersion: "v2",
  provider: "local",
  modelId: "fixture",
  supportedUrls: {},
  async doGenerate() {
    calls++;
    return {
      content: [{ type: "text", text: "mock reply" }],
      finishReason: "stop",
      usage: { inputTokens: 2, outputTokens: 2, totalTokens: 4 },
      warnings: [],
    };
  },
  async doStream() {
    calls++;
    return {
      stream: new ReadableStream({
        start(c) {
          for (const p of [
            { type: "stream-start", warnings: [] },
            { type: "text-start", id: "t" },
            { type: "text-delta", id: "t", delta: "mock reply" },
            { type: "text-end", id: "t" },
            {
              type: "finish",
              finishReason: "stop",
              usage: { inputTokens: 2, outputTokens: 2, totalTokens: 4 },
            },
          ])
            c.enqueue(p);
          c.close();
        },
      }),
    };
  },
};
const agent = new Agent({
  id: "local",
  name: "local",
  instructions: "test",
  model,
});
const ctrl = new AgentController({
  id,
  agent,
  storage,
  modes: [
    { id: "plan", name: "Plan" },
    { id: "build", name: "Build" },
  ],
  defaultModeId: "plan",
});
const mastra = new Mastra({
  logger: false,
  workers: false,
  storage,
  agentControllers: { [key]: ctrl },
});
let trace = [];
for (const f of ["getAgentController", "getAgentControllerById"]) {
  const orig = mastra[f].bind(mastra);
  mastra[f] = (...a) => {
    trace.push([f, a[0]]);
    return orig(...a);
  };
}
const app = new Hono();
const server = new MastraServer({ mastra, app });
await server.init();
const s = serve({ fetch: app.fetch, port: 0, hostname: "127.0.0.1" });
await once(s, "listening");
async function req(path, b) {
  trace = [];
  const r = await fetch(
    "http://127.0.0.1:" + s.address().port + "/api/agent-controller" + path,
    b
      ? {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(b),
        }
      : {},
  );
  const raw = await r.text();
  const body = JSON.parse(raw);
  logs.push({ path, b, status: r.status, body, trace });
  return body;
}
import assert from "node:assert/strict";
import { writeFileSync, readFileSync } from "node:fs";
const logs = [];
const stale = "/" + old + "/sessions";
const active = "/" + key + "/sessions";
const lookup = [
  typeof mastra.getAgentControllerById(old),
  typeof mastra.getAgentController(old),
];
assert.equal(mastra.getAgentControllerById(id), ctrl);
assert.equal(mastra.getAgentController(key), ctrl);
try {
  if (phase === "create") {
    const start = await req(active, { sessionId: sid, resourceId: "demo" });
    assert.ok(start.threadId);
    await req(active + "/" + sid + "/mode", { modeId: "build" });
    await req(active + "/" + sid + "/messages", { message: "hello" });
    for (let i = 0; i < 100 && !calls; i++)
      await new Promise((r) => setTimeout(r, 100));
    assert.ok(calls > 0);
    await new Promise((r) => setTimeout(r, 500));
    const state = await req(active + "/" + sid);
    assert.equal(state.modeId, "build");
    assert.equal(state.running, false);
    assert.equal(state.threadId, start.threadId);
    assert.ok(logs.every((x) => x.status === 200));
    writeFileSync("thread", start.threadId);
  } else {
    await req(stale, { sessionId: sid });
    await req("/" + old + "/modes");
    await req(stale, { sessionId: sid, resourceId: "demo" });
    await req(stale + "/" + sid);
    await req(stale + "/" + sid + "/mode", { modeId: "build" });
    await req(stale + "/" + sid + "/messages", { message: "hello" });
    await req(stale + "/" + sid);
    assert.equal(calls, 0);
    const saved = readFileSync("thread", "utf8");
    const resumed = await req(active, { sessionId: sid, resourceId: 'demo' });
    const state = await req(active + "/" + sid);
    assert.equal(resumed.threadId, saved);
    assert.equal(state.threadId, saved);
    assert.equal(state.modeId, "build");
  }
  writeFileSync(
    phase + ".json",
    JSON.stringify({ pid: process.pid, lookup, calls, logs }, null, 2),
  );
} finally {
  s.close();
}
process.exit(0);
