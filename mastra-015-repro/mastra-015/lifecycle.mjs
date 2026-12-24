import { RedisStreamsPubSub } from "@mastra/redis-streams";
import { CachingPubSub } from "@mastra/core/events";
import { InMemoryServerCache } from "@mastra/core/cache";
import { createClient } from "redis";
import { DatabaseSync } from "node:sqlite";
import { Mastra } from "@mastra/core/mastra";
import { Agent } from "@mastra/core/agent";
import { createStep, createEventedWorkflow } from "@mastra/core/workflows";
import { LibSQLStore } from "@mastra/libsql";
import { z } from "zod";
import { setTimeout as sleep } from "node:timers/promises";
const [mode, fix] = process.argv.slice(2),
  url = process.env.LOCAL_REDIS,
  prefix = process.argv[4] + mode + fix,
  id = crypto.randomUUID(),
  inner = new RedisStreamsPubSub({ url, keyPrefix: prefix, blockMs: 100 }),
  r = createClient({ url });
await r.connect();
const sql = new DatabaseSync(id + ".sqlite");
sql.exec("create table kv(k text primary key, n integer)");
class Adapter extends InMemoryServerCache {
  async listPushIndexed(k, ck, ...a) {
    const n = await super.listPushIndexed(k, ck, ...a);
    sql.prepare("insert or replace into kv values(?,?)").run(ck, n);
    return n;
  }
  delete(k) {
    if (k.endsWith(":counter")) {
      try {
        sql.prepare("delete from kv where k=?").run(k);
      } catch (e) {
        console.log("DBERR", k, e.message);
        if (mode === "reject") return Promise.reject(e);
        throw e;
      }
    }
    return super.delete(k);
  }
}
const cache = mode === "normal" ? new InMemoryServerCache() : new Adapter();
const bus = new CachingPubSub(inner, cache, {
  logger: { error: (m) => console.log("LOG", m) },
});
if (fix === "fixed")
  bus.clearTopic = async function (t) {
    this.undeliveredIndices.delete(t);
    const results = await Promise.allSettled(
      [
        async () => this.cache.delete(this.getCacheKey(t)),
        async () => this.cache.delete(this.getCounterKey(t)),
        async () => this.inner.clearTopic(t),
      ].map((f) => f()),
    );
    for (const item of results)
      if (item.status === "rejected") this.logError("clear", item.reason);
  };
for (const [obj, name] of [
  [bus, "outer"],
  [inner, "inner"],
]) {
  let fn = obj.clearTopic.bind(obj);
  obj.clearTopic = (t) => {
    console.log("CLEAR", name, t, Date.now());
    return fn(t);
  };
}
const model = {
  specificationVersion: "v2",
  provider: "local",
  modelId: "test",
  supportedUrls: {},
  async doStream() {
    return {
      stream: new ReadableStream({
        start(c) {
          for (const e of [
            { type: "text-start", id: "1" },
            { type: "text-delta", id: "1", delta: "OK" },
            { type: "text-end", id: "1" },
            {
              type: "finish",
              finishReason: "stop",
              usage: { inputTokens: 2, outputTokens: 1, totalTokens: 3 },
            },
          ])
            c.enqueue(e);
          c.close();
        },
      }),
    };
  },
  async doGenerate() {
    throw Error("not streaming");
  },
};
const agent = new Agent({
  id: "simple",
  name: "simple",
  instructions: "reply ok",
  model,
  durable: { pubsub: bus, cleanupTimeoutMs: 3500 },
});
const schema = z.object({ n: z.number() });
const step = createStep({
  id: "inc",
  inputSchema: schema,
  outputSchema: schema,
  execute: async ({ inputData }) => ({ n: inputData.n + 1 }),
});
const wf = createEventedWorkflow({
  id: "calc",
  inputSchema: schema,
  outputSchema: schema,
})
  .then(step)
  .commit();
const m = new Mastra({
  pubsub: bus,
  cache,
  agents: { agent },
  workflows: { wf },
  storage: new LibSQLStore({ id: "store", url: "file:" + id + ".db" }),
});
await m.startWorkers();
const pub = inner.publish.bind(inner);
inner.publish = (t, e, o) => {
  if (t.startsWith("workflow.events")) console.log("PUBLISH", t, o?.localOnly);
  return pub(t, e, o);
};
const run = await wf.createRun();
console.log("RUN", run.runId);
let result;
if (process.argv[4] === "start") {
  result = await run.start({ inputData: { n: 1 } });
} else {
  let resultStream = run.stream({ inputData: { n: 1 } });
  for await (const chunk of resultStream.fullStream) {
  }
  result = await resultStream.result;
}
console.log("workflow", result.status, result.result, Date.now());
const out = await agent.stream("hello");
for await (const _ of out.fullStream) {
}
console.log("agent", out.runId, await out.text, Date.now());
async function dump(label) {
  for (const k of await r.keys(prefix + ":*"))
    if ((await r.type(k)) === "stream")
      console.log(label, k, await r.xLen(k), await r.ttl(k));
}
await dump("before");
console.log("keys", sql.prepare("select * from kv").all());
sql.exec("pragma query_only=on");
await sleep(4900);
await dump("short");
await sleep(27500);
await dump("after");
for (const topic of [
  "agent.stream." + out.runId,
  "workflow.events.v2." + run.runId,
]) {
  const key = inner.streamKey(topic);
  console.log(
    "RESULT",
    prefix,
    topic,
    await r.exists(key),
    await r.xLen(key),
    await r.ttl(key),
  );
}
await m.stopWorkers();
await inner.close();
r.destroy();
process.exit();
