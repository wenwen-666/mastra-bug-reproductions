import { Mastra } from "@mastra/core/mastra";
import { LibSQLStore } from "@mastra/libsql";
import {
  createStep,
  createWorkflow,
  cloneWorkflow,
} from "@mastra/core/workflows";
import { z } from "zod/v4";
import { Hono } from "hono";
import { serve } from "@hono/node-server";
import { MastraServer } from "@mastra/hono";
import { appendFileSync } from "node:fs";
const schema = z.object({ value: z.number() });
const wf = (id, inputSchema = schema, outputSchema = schema) =>
  createWorkflow({ id, inputSchema, outputSchema });
const log = (id, x) =>
  appendFileSync(
    "steps",
    JSON.stringify([process.pid, id, x.runId, x.inputData, x.resumeData]) +
      "\n",
  );
const step = (id, fn) =>
  createStep({
    id,
    inputSchema: schema,
    outputSchema: schema,
    execute: async (x) => {
      log(id, x);
      return { value: fn(x.inputData.value) };
    },
  });
const add = () => step("first", (x) => x + 1),
  double = () => step("second", (x) => x * 2);
const gate = () =>
  createStep({
    id: "approval",
    inputSchema: schema,
    outputSchema: schema,
    resumeSchema: z.object({ ok: z.boolean() }),
    suspendSchema: schema,
    execute: async (x) => {
      log("approval", x);
      if (!x.resumeData?.ok) return x.suspend(x.inputData);
      return { value: x.inputData.value + 1 };
    },
  });
const workflows = {};
const pair = (w) => {
  workflows[w.id] = w;
  const id = w.id + "-copy";
  workflows[id] = cloneWorkflow(w, { id });
};
pair(wf("seq").then(add()).then(double()).commit());
pair(wf("pause").then(gate()).then(double()).commit());
pair(
  wf("parallel", schema, z.object({ first: schema, second: schema }))
    .parallel([add(), double()])
    .commit(),
);
pair(
  wf(
    "branch",
    schema,
    z.object({ first: schema.optional(), second: schema.optional() }),
  )
    .branch([
      [async ({ inputData }) => inputData.value > 0, add()],
      [async ({ inputData }) => inputData.value <= 0, double()],
    ])
    .commit(),
);
pair(
  wf("each", z.array(schema), z.array(schema))
    .foreach(double(), { concurrency: 2 })
    .commit(),
);
const child = wf("child")
  .then(step("inc", (x) => x + 1))
  .then(step("twice", (x) => x * 2))
  .commit();
pair(
  wf("parent")
    .then(child)
    .then(step("third", (x) => x + 10))
    .commit(),
);
const childPause = wf("childPause").then(gate()).then(double()).commit();
pair(
  wf("parentPause")
    .then(childPause)
    .then(step("third", (x) => x + 10))
    .commit(),
);
const storage = new LibSQLStore({ id: "db", url: "file:./data.db" });
await storage.init();
const mastra = new Mastra({
  logger: false,
  workers: false,
  workflows,
  storage,
});
const app = new Hono();
const server = new MastraServer({ mastra, app });
await server.init();
const s = serve({ fetch: app.fetch, port: 0, hostname: "127.0.0.1" }, (info) =>
  console.log("READY", info.port),
);
