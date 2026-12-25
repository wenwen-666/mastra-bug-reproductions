import { register } from "node:module";
import { inspect } from "node:util";
import { Agent } from "@mastra/core/agent";
import { Mastra } from "@mastra/core/mastra";
import { createTool } from "@mastra/core/tools";
import { LibSQLStore } from "@mastra/libsql";
import {
  Observability,
  MastraStorageExporter,
  TestExporter,
} from "@mastra/observability";

import { parse } from "node:querystring";
import { z } from "zod";
const [label, mode = "auto"] = process.argv.slice(2);
const file = process.cwd() + "/" + label + ".db";
const store = new LibSQLStore({ id: "db", url: "file:" + file });
await store.init();
const exp = new TestExporter();
const obs =
  mode === "off"
    ? undefined
    : new Observability({
        configs: {
          default: {
            serviceName: "lookup",
            exporters: [exp, new MastraStorageExporter({ strategy: mode })],
          },
        },
      });
let n = 0,
  x = {},
  reason;
const tool = createTool({
  id: "lookup",
  description: "lookup",
  inputSchema: z.object({}),
  execute: async (_, ctx) => {
    try {
      return await ctx.observe.span(x.id, async () => {
        if (x.id.startsWith("inner-loader")) {
          const p = import("./invalid.mts?case=" + x.id);
          p.catch((e) => {
            reason = e;
            x.proto = Object.getPrototypeOf(e) === null;
            x.raw = inspect(e).includes("TS2322");
          });
          return p;
        }
        throw reason;
      });
    } catch (e) {
      x.same = e === reason;
      x.err = e?.message;
      x.code = e?.code;
      x.diagnostic = inspect(e).includes("TS2322");
      if (x.id.startsWith("inner-loader"))
        return x.diagnostic ? "TYPE_ERROR" : "UNEXPECTED";
      return e?.code === "NOT_FOUND" ? "FALLBACK" : "UNEXPECTED";
    }
  },
});
const model = {
  specificationVersion: "v2",
  provider: "local",
  modelId: "mock",
  supportedUrls: {},
  async doGenerate(o) {
    const first = !n++;
    let answer = o.prompt.find((t) => t.role === "tool")?.content[0]?.output
      ?.value;
    return {
      content: first
        ? [
            {
              type: "tool-call",
              toolCallId: "c1",
              toolName: "lookup",
              input: "{}",
            },
          ]
        : [{ type: "text", text: String(answer) }],
      finishReason: first ? "tool-calls" : "stop",
      usage: { inputTokens: 2, outputTokens: 1, totalTokens: 3 },
      warnings: [],
    };
  },
};
const agent = new Agent({
  id: "local",
  name: "local",
  instructions: "lookup",
  model,
  tools: { lookup: tool },
});
const m = new Mastra({
  agents: { agent },
  storage: store,
  logger: false,
  workers: false,
  ...(mode === "off" ? {} : { observability: obs }),
});
register("ts-node/esm", import.meta.url);
for (let rep = 1; rep <= 3; rep++)
  for (const [id, r] of Object.entries({
    regular: Object.assign(new Error("missing"), { code: "NOT_FOUND" }),
    plain: { code: "NOT_FOUND" },
    query: parse("code=NOT_FOUND"),
    loader: null,
  })) {
    reason = r;
    n = 0;
    x = { id: "inner-" + id + rep };
    let res = await agent.generate("lookup", { maxSteps: 3 });
    x.text = res.text;
    x.finish = res.finishReason;
    x.model = n;
    if (mode !== "off") await obs.flush();
    console.log(JSON.stringify(x));
  }
if (mode !== "off") {
  await obs.flush();

  await obs.shutdown();
}
console.log(
  JSON.stringify({
    events: exp.events
      .map((e) => [e.type, e.exportedSpan?.name])
      .filter((a) => a[1]?.startsWith("inner-")),
    incomplete: exp.getStatistics().incompleteSpans,
  }),
);
