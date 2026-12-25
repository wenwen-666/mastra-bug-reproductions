import { registerHooks } from "node:module";
import { setTimeout as sleep } from "node:timers/promises";
import { DatabaseSync } from "node:sqlite";
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";

const [, , variant = "original", scenario = "blocked"] = process.argv;
assert(["original", "memory", "bridge", "both"].includes(variant));
assert(["normal", "blocked"].includes(scenario));
// In-memory changes only. The original variant installs no loader hook.
const edits = [];
if (["memory", "both"].includes(variant))
  edits.push([
    "src-0b522d12.js",
    "async function waitWithAbort(work, signal) {",
    "$& if(signal) signal=AbortSignal.any([signal]);",
  ]);
if (["bridge", "both"].includes(variant))
  edits.push([
    "agent-17926e14.js",
    "const upstreamAbortSignal = options.abortSignal;",
    "const upstreamAbortSignal = options.abortSignal ? AbortSignal.any([options.abortSignal]) : undefined;",
  ]);
const patched = new Set();
if (edits.length)
  registerHooks({
    load(url, context, next) {
      const loaded = next(url, context);
      for (const [file, from, to] of edits)
        if (url.endsWith("/" + file)) {
          const source = String(loaded.source);
          assert.equal(source.split(from).length, 2);
          patched.add(file);
          return { ...loaded, source: source.replace(from, to) };
        }
      return loaded;
    },
  });
const { Agent } = await import("@mastra/core/agent");
const { Mastra } = await import("@mastra/core/mastra");
const { LibSQLStore } = await import("@mastra/libsql");
const { Memory } = await import("@mastra/memory");
const gate = Promise.withResolvers(),
  entered = Promise.withResolvers();
const trace = [];
let start = Date.now();
function record(event) {
  trace.push([event, Date.now() - start]);
}
mkdirSync("runs", { recursive: true });
let calls = 0;
function model(id) {
  return {
    specificationVersion: "v2",
    provider: "local",
    modelId: id,
    supportedUrls: {},
    async doStream(opts) {
      let text = "OK";
      if (id === "observer") {
        console.log("observer");
        entered.resolve();
        await gate.promise;
        text =
          "<observations>\nDate: Dec 24, 2026\n* User likes the color green.\n</observations>";
      } else {
        calls++;
        record("actor call " + calls);
      }
      return {
        stream: new ReadableStream({
          start(c) {
            for (const e of [
              { type: "text-start", id: "1" },
              { type: "text-delta", id: "1", delta: text },
              { type: "text-end", id: "1" },
              {
                type: "finish",
                finishReason: "stop",
                usage: { inputTokens: 300, outputTokens: 10, totalTokens: 310 },
              },
            ])
              c.enqueue(e);
            c.close();
          },
        }),
      };
    },
    async doGenerate(opts) {
      assert.equal(id, "observer");
      entered.resolve();
      await gate.promise;
      return {
        content: [
          {
            type: "text",
            text: "<observations>\nDate: Dec 24, 2026\n* User likes the color green.\n</observations>",
          },
        ],
        finishReason: "stop",
        usage: { inputTokens: 300, outputTokens: 10, totalTokens: 310 },
        warnings: [],
      };
    },
  };
}
const db = "runs/" + crypto.randomUUID() + ".db",
  storage = new LibSQLStore({ id: "test", url: "file:" + db });
const memory = new Memory({
  storage,
  options: {
    observationalMemory: {
      model: model("observer"),
      observation: { messageTokens: 1200, bufferTokens: 100, blockAfter: 2000 },
    },
  },
});
const agent = new Agent({
  id: "actor",
  name: "actor",
  instructions: "ok",
  model: model("actor"),
  memory,
});
const m = new Mastra({ storage, agents: { agent } });
await storage.init();
const om = await memory.omEngine;
assert.equal(patched.size, edits.length);
const run = async (text, abortSignal) => {
  const out = await agent.stream(text, {
    memory: { thread: "t", resource: "r" },
    abortSignal,
  });
  const events = [];
  for await (const ch of out.fullStream) events.push(ch.type);
  return {
    text: await out.text,
    finishReason: await out.finishReason,
    events: events.slice(-4),
  };
};
setTimeout(() => {
  console.error("Timed out waiting for the fixture");
  process.exit(2);
}, 20000).unref();
const first = await run("I like the color green. ".repeat(55));
await entered.promise;
await sleep(200);
assert.equal(first.text, "OK");
const sql = new DatabaseSync(db, { readOnly: true });
const messages = () =>
  sql
    .prepare("SELECT role, content FROM mastra_messages")
    .all()
    .map((row) => [
      row.role,
      JSON.parse(row.content)
        .parts.filter((x) => x.type === "text")
        .map((x) => x.text)
        .join("")
        .slice(0, 20),
    ]);
assert.equal(
  sql
    .prepare(
      "SELECT isBufferingObservation AS active FROM mastra_observational_memory",
    )
    .get().active,
  1,
);
assert.equal(messages().length, 2);
// Separate controllers for the supplementary memory check and the Agent run.
function controller() {
  const c = new AbortController();
  if (scenario === "blocked")
    c.signal.addEventListener("abort", (e) => e.stopImmediatePropagation(), {
      once: true,
    });
  return c;
}
const probe = controller(),
  reason = new Error("cancel wait");
const t = Date.now();
const waiting = om.waitForBuffering("t", "r", 200, probe.signal).then(
  () => "resolved",
  (err) => {
    assert.equal(err, reason);
    return "rejected with reason";
  },
);
probe.abort(reason);
const waitResult = await waiting,
  waitMs = Date.now() - t;
trace.length = 0;
start = Date.now();
const c = controller();
const pending = run("Provide a new answer. ".repeat(450), c.signal).then(
  (x) => {
    record("stream finished");
    return x;
  },
);
await sleep(120);
assert.equal(calls, 1);
record("abort requested");
c.abort(new Error("cancel turn 2"));
await sleep(550);
record("observer released");
gate.resolve();
const second = await pending;
await sleep(700);
const rows = messages();
sql.close();
const result = {
  variant,
  scenario,
  db,
  waitResult,
  waitMs,
  aborted: c.signal.aborted,
  second,
  trace,
  calls,
  assistants: rows.filter(([role]) => role === "assistant").length,
  rows,
};
console.log("RESULT " + JSON.stringify(result));
process.exit(0);
