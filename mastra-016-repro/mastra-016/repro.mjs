import { DatabaseSync } from "node:sqlite";
import { Mastra } from "@mastra/core/mastra";
import { Agent } from "@mastra/core/agent";
import { createTool } from "@mastra/core/tools";
import { LibSQLStore } from "@mastra/libsql";
import { z } from "zod";
const storage = new LibSQLStore({
  id: "store",
  url:
    "file:" +
    process.cwd() +
    "/" +
    process.argv[3] +
    "/" +
    process.argv[2] +
    ".db",
});
await storage.init();
for (let rep = 0; rep < 3; rep++)
  for (const name of ["lookup", "toString", "constructor"])
    for (const remove of [false, true]) {
      let calls = [],
        modelCalls = [],
        phase = 0;
      let x = { name, remove, calls, modelCalls };
      try {
        let tool = createTool({
          id: name,
          description: "Get status",
          inputSchema: z.object({}),
          execute: async (_, ctx) => {
            calls.push(phase);
            if (!ctx.agent.resumeData)
              return await ctx.agent.suspend({ waiting: true });
            return "DONE";
          },
        });
        const model = {
          specificationVersion: "v2",
          provider: "local",
          modelId: "mock",
          supportedUrls: {},
          async doGenerate(o) {
            let first = modelCalls.length === 0;
            modelCalls.push({
              prompt: o.prompt,
              names: o.tools?.map((t) => t.name),
              results: o.prompt.filter((t) => t.role === "tool"),
            });
            return {
              content: first
                ? [
                    {
                      type: "tool-call",
                      toolCallId: "c1",
                      toolName: name,
                      input: "{}",
                    },
                  ]
                : [
                    {
                      type: "text",
                      text: o.prompt.some((t) => t.role === "tool")
                        ? "RESULT_SEEN"
                        : "NO_RESULT",
                    },
                  ],
              finishReason: first ? "tool-calls" : "stop",
              usage: { inputTokens: 2, outputTokens: 1, totalTokens: 3 },
              warnings: [],
            };
          },
        };
        const agent = new Agent({
          id: "agent",
          name: "Agent",
          instructions: "get status",
          model,
          tools: () => (phase && remove ? {} : { [name]: tool }),
        });
        const m = new Mastra({
          agents: { agent },
          storage,
          logger: false,
          workers: false,
        });
        let r = await agent.generate("get status");
        x.run = r.runId;
        x.before = r.finishReason;
        x.suspend = !!r.suspendPayload;
        x.err0 = r.error?.message;
        const db = new DatabaseSync(
          process.argv[3] + "/" + process.argv[2] + ".db",
          { readOnly: true },
        );
        x.snapshot = db
          .prepare(
            "select workflow_name,json_extract(snapshot,'$.status') status from mastra_workflow_snapshot where run_id=?",
          )
          .all(x.run);
        x.tables = db
          .prepare("select name from sqlite_master where type='table'")
          .all()
          .map(({ name }) => [
            name,
            db.prepare("select count(*) as n from " + name).get().n,
          ])
          .filter((t) => t[1]);
        db.close();
        phase = 1;
        let b = await agent.resumeGenerate(
          { confirmed: true },
          { runId: r.runId },
        );
        x.after = b.finishReason;
        x.text = b.text;
        x.err = b.error?.message;
        x.results = b.toolResults;
      } catch (e) {
        x.thrown = e.message;
        x.trace = e.stack?.split("\n").slice(1, 3);
      }
      console.log(JSON.stringify(x));
    }
process.exitCode = 0;
